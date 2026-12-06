import { BALANCE_CONFIG } from '../../config/balanceConfig';
import { WorldGenV6Config } from '../../config/worldGenV6Config';
import {
  clamp01,
  SeededNoise2D,
  SeededWorley2D,
  smoothstep,
} from '../../math/Noise';
import {
  hashCoordsFloat,
  SeedManager,
  V6_STREAMS,
  V6MacroArchetype,
} from '../../math/SeedManager';
import { BiomeId, LandformKind, ResourceNodeKind } from '../types';

/**
 * 8 Geological Strata Regions driven by Worley Voronoi cells + domain warping + elevation/slope rules.
 */
export enum GeoRegionId {
  GraniteShield = 0,
  LimestoneKarst = 1,
  SlateHighlands = 2,
  IronCopperLode = 3,
  SandstoneMesa = 4,
  BasaltTrap = 5,
  QuartzCrystalVein = 6,
  PreciousIntrusion = 7,
}

export interface V6GeologyResult {
  readonly geoRegion: Uint8Array; // 0..7 across 1024x1024
  readonly resourceDepositField: Uint8Array; // 0..255 cluster density
  readonly debugRasters: {
    readonly geologicalRegion: Uint8Array;
    readonly resourceDeposit: Uint8Array;
  };
}

export function generateV6Geology(
  size: number,
  elevation: Float32Array,
  slopeMap: Float32Array,
  landformMap: Uint8Array,
  volcanicHeat: Uint8Array,
  biome: Uint8Array,
  seedManager: SeedManager,
  cfg: WorldGenV6Config,
  archetype: V6MacroArchetype
): V6GeologyResult {
  const n = size * size;
  const geoRegion = new Uint8Array(n);
  const resourceDepositField = new Uint8Array(n);

  const worley = new SeededWorley2D(seedManager.getStreamSeed(`${V6_STREAMS.GEOLOGY}_strata`), 0.84);
  const warpX = new SeededNoise2D(seedManager.getStreamSeed(`${V6_STREAMS.GEOLOGY}_wx`));
  const warpY = new SeededNoise2D(seedManager.getStreamSeed(`${V6_STREAMS.GEOLOGY}_wy`));
  const clusterMacro = new SeededNoise2D(seedManager.getStreamSeed(`${V6_STREAMS.RESOURCES}_macro`));
  const clusterMicro = new SeededNoise2D(seedManager.getStreamSeed(`${V6_STREAMS.RESOURCES}_micro`));

  const geoScale = 0.0044 / Math.max(0.5, cfg.geology.regionSize);
  const depScale = 0.015 / Math.max(0.5, cfg.geology.depositSize);

  const dDim = 256;
  const dN = dDim * dDim;
  const rGeoRegion = new Uint8Array(dN);
  const rResourceDeposit = new Uint8Array(dN);

  for (let y = 0; y < size; y++) {
    const row = y * size;
    const isDebugRow = (y & 3) === 0;
    const dRow = (y >> 2) * dDim;

    for (let x = 0; x < size; x++) {
      const idx = row + x;
      const [wx, wy] = warpX.warp(x, y, warpY, 0.0052, 46);
      const cell = worley.sample(wx, wy, geoScale);
      const cellPick = cell.cellId % 8;

      const b = biome[idx] as BiomeId;
      const lf = landformMap[idx] as LandformKind;
      const vh = volcanicHeat[idx];
      const e = elevation[idx];
      const sl = slopeMap[idx];

      let region: GeoRegionId = cellPick as GeoRegionId;

      // Geological rules harmonize parent strata with actual geomorphology
      if (vh > 100 || b === BiomeId.Volcanic) {
        region = cellPick % 3 === 0 ? GeoRegionId.PreciousIntrusion : GeoRegionId.BasaltTrap;
      } else if (b === BiomeId.Desert) {
        region =
          cellPick % 4 === 0 ? GeoRegionId.QuartzCrystalVein : GeoRegionId.SandstoneMesa;
      } else if (lf === 6 || lf === 5) {
        // Mountains & Plateaus
        if (cellPick === 0 || cellPick === 2) region = GeoRegionId.GraniteShield;
        else if (cellPick === 1 || cellPick === 3) region = GeoRegionId.SlateHighlands;
        else if (cellPick === 6) region = GeoRegionId.QuartzCrystalVein;
        else if (cellPick === 7 && e > 0.62) region = GeoRegionId.PreciousIntrusion;
        else region = GeoRegionId.IronCopperLode;
      } else {
        if (region === GeoRegionId.BasaltTrap || region === GeoRegionId.SandstoneMesa) {
          region = cellPick % 2 === 0 ? GeoRegionId.LimestoneKarst : GeoRegionId.IronCopperLode;
        }
      }
      geoRegion[idx] = region;

      // Clustered multi-scale resource deposit field boosted by slope exposure & vein interiors
      const macroC = clusterMacro.fbm(wx, wy, { frequency: depScale, octaves: 3, persistence: 0.55 });
      const microC = clusterMicro.ridged(x, y, { frequency: depScale * 2.2, octaves: 2 });
      const slopeExposure = smoothstep(0.010, 0.042, sl) * 0.25 + (lf === 6 || lf === 5 ? 0.16 : 0);
      const edgeVein = (1 - smoothstep(0.02, 0.22, cell.edgeDist)) * 0.18;

      const depositVal = clamp01(
        (macroC * 0.52 + microC * 0.32 + slopeExposure + edgeVein) * archetype.geoRichnessBias
      );
      resourceDepositField[idx] = Math.round(depositVal * 255);

      if (isDebugRow && (x & 3) === 0) {
        const dIdx = dRow + (x >> 2);
        rGeoRegion[dIdx] = Math.round((region / 7) * 255);
        rResourceDeposit[dIdx] = resourceDepositField[idx];
      }
    }
  }

  return {
    geoRegion,
    resourceDepositField,
    debugRasters: {
      geologicalRegion: rGeoRegion,
      resourceDeposit: rResourceDeposit,
    },
  };
}

export interface V6RockSelection {
  readonly resourceKind: ResourceNodeKind;
  readonly textureKey: string;
  readonly dropItemId?: string;
  readonly maxHp: number;
  readonly isRareNode: boolean;
}

/**
 * Rule-based Geological Rock & Mineral Selector using ONLY the independent RESOURCES stream.
 * Every dropItemId matches an authentic ItemDefinition inside ItemRegistry / v5Items.
 */
export function pickV6GeologyRock(
  gx: number,
  gy: number,
  dominant: BiomeId,
  elev: number,
  geoRegion: GeoRegionId,
  depositStrength: number, // [0..1]
  resourceRarityMult: number,
  resourceSeed: number,
  variantIdx: number
): V6RockSelection {
  const ic = BALANCE_CONFIG.INTERACTION;
  const rockStyle =
    dominant === BiomeId.Desert
      ? 'desert'
      : dominant === BiomeId.SnowyMountains
        ? 'snow'
        : dominant === BiomeId.Volcanic
          ? 'volcanic'
          : 'normal';

  const rRoll = hashCoordsFloat(resourceSeed, gx, gy, 101);
  const subRoll = hashCoordsFloat(resourceSeed, gx, gy, 102);

  // Higher deposit strength + calibrated resourceRarityMult governs mineral & ore richness
  const oreThreshold = clamp01((0.18 + depositStrength * 0.54) / Math.max(0.5, resourceRarityMult));

  if (rRoll < oreThreshold * 0.10 && (geoRegion === GeoRegionId.QuartzCrystalVein || dominant === BiomeId.SnowyMountains || dominant === BiomeId.RockyHighlands)) {
    const dropItemId =
      dominant === BiomeId.Volcanic
        ? 'ruby_crystal'
        : dominant === BiomeId.SnowyMountains
          ? subRoll < 0.5
            ? 'sapphire_crystal'
            : 'crystal_shard'
          : dominant === BiomeId.Jungle
            ? 'emerald_crystal'
            : subRoll < 0.55
              ? 'amethyst_crystal'
              : 'crystal_shard';
    return {
      resourceKind: 'crystal_rock',
      textureKey: `rock_crystal_${variantIdx}`,
      dropItemId,
      maxHp: ic.COAL_ROCK_HP + 1,
      isRareNode: true,
    };
  }

  if (
    rRoll < oreThreshold * 0.20 &&
    (geoRegion === GeoRegionId.PreciousIntrusion || dominant === BiomeId.Volcanic || dominant === BiomeId.RockyHighlands || dominant === BiomeId.Desert)
  ) {
    return {
      resourceKind: 'gold_rock',
      textureKey: `rock_gold_${variantIdx}`,
      dropItemId: 'gold_ore',
      maxHp: ic.COAL_ROCK_HP + 1,
      isRareNode: true,
    };
  }

  if (
    rRoll < oreThreshold * 0.30 &&
    (geoRegion === GeoRegionId.PreciousIntrusion || geoRegion === GeoRegionId.SlateHighlands || dominant === BiomeId.SnowyMountains || dominant === BiomeId.RockyHighlands)
  ) {
    return {
      resourceKind: 'silver_rock',
      textureKey: `rock_silver_${variantIdx}`,
      dropItemId: 'silver_ore',
      maxHp: ic.COAL_ROCK_HP,
      isRareNode: true,
    };
  }

  if (
    rRoll < oreThreshold * 0.52 &&
    (geoRegion === GeoRegionId.IronCopperLode || geoRegion === GeoRegionId.SlateHighlands || elev > 0.44 || dominant === BiomeId.Volcanic || dominant === BiomeId.RockyHighlands)
  ) {
    return {
      resourceKind: 'iron_rock',
      textureKey: `rock_iron_${variantIdx}`,
      dropItemId: 'iron_ore',
      maxHp: ic.COAL_ROCK_HP,
      isRareNode: false,
    };
  }

  if (rRoll < oreThreshold * 0.75) {
    return {
      resourceKind: 'copper_rock',
      textureKey: `rock_copper_${variantIdx}`,
      dropItemId: 'copper_ore',
      maxHp: ic.ROCK_HP + 1,
      isRareNode: false,
    };
  }

  if (rRoll < oreThreshold * 0.88 && (elev > 0.38 || geoRegion === GeoRegionId.SlateHighlands || geoRegion === GeoRegionId.GraniteShield)) {
    return {
      resourceKind: 'tin_rock',
      textureKey: `rock_tin_${variantIdx}`,
      dropItemId: 'tin_ore',
      maxHp: ic.ROCK_HP + 1,
      isRareNode: false,
    };
  }

  // Distinct mineral & stone variety rocks per geological region (all 100% valid ItemRegistry IDs!)
  const minRoll = hashCoordsFloat(resourceSeed, gx, gy, 103);
  if (minRoll < 0.30 + depositStrength * 0.16) {
    let dropItemId = 'limestone';
    if (geoRegion === GeoRegionId.BasaltTrap || dominant === BiomeId.Volcanic) {
      dropItemId = subRoll < 0.35 ? 'obsidian' : subRoll < 0.65 ? 'sulfur' : 'basalt';
    } else if (geoRegion === GeoRegionId.GraniteShield) {
      dropItemId = subRoll < 0.25 ? 'marble' : 'granite';
    } else if (geoRegion === GeoRegionId.SlateHighlands) {
      dropItemId = subRoll < 0.22 ? 'marble' : 'slate';
    } else if (geoRegion === GeoRegionId.SandstoneMesa || dominant === BiomeId.Desert) {
      dropItemId = subRoll < 0.24 ? 'salt_crystal' : 'sandstone';
    } else if (geoRegion === GeoRegionId.QuartzCrystalVein) {
      dropItemId = 'quartz';
    } else if (geoRegion === GeoRegionId.LimestoneKarst) {
      dropItemId = subRoll < 0.20 ? 'flint' : 'limestone';
    }
    return {
      resourceKind: 'mineral_rock',
      textureKey: `rock_mineral_${variantIdx}`,
      dropItemId,
      maxHp: ic.ROCK_HP,
      isRareNode: dropItemId === 'marble' || dropItemId === 'obsidian',
    };
  }

  // Coal deposits in non-arid sedimentary/highland strata
  const coalRoll = hashCoordsFloat(resourceSeed, gx, gy, 104);
  const coalProb =
    rockStyle !== 'desert' && rockStyle !== 'volcanic'
      ? clamp01(0.20 + depositStrength * 0.24 + (elev > 0.50 ? 0.12 : 0))
      : 0;
  if (coalRoll < coalProb) {
    return {
      resourceKind: 'coal_rock',
      textureKey: `rock_coal_${variantIdx}`,
      maxHp: ic.COAL_ROCK_HP,
      isRareNode: false,
    };
  }

  return {
    resourceKind: 'rock',
    textureKey: `rock_${rockStyle}_${variantIdx}`,
    maxHp: ic.ROCK_HP,
    isRareNode: false,
  };
}
