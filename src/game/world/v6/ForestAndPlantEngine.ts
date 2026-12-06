import { BALANCE_CONFIG } from '../../config/balanceConfig';
import { WorldGenV6Config } from '../../config/worldGenV6Config';
import { WORLD_CONFIG } from '../../config/worldConfig';
import { clamp01, SeededNoise2D, smoothstep } from '../../math/Noise';
import {
  hashCoordsFloat,
  hashCoordsUint32,
  SeedManager,
  V6_STREAMS,
  V6MacroArchetype,
} from '../../math/SeedManager';
import {
  BiomeId,
  FlatlandSubtype,
  LandformKind,
  ResourceNodeKind,
  TileFlag,
  TreeVariant,
  VegetationInstance,
  WaterType,
  WorldData,
} from '../types';
import { GeoRegionId, pickV6GeologyRock } from './GeologyEngine';
import { TREE_FOOTPRINTS } from '../TreeFootprints';

export interface V6ForestFieldResult {
  readonly vegDensity: Uint8Array;
  readonly forestDensityClass: Uint8Array; // 0..6 (7 tiers)
  readonly autumnField: Uint8Array;
  readonly debugRasters: {
    readonly treeDensity: Uint8Array;
    readonly vegetationDensity: Uint8Array;
    readonly objectPlacement: Uint8Array;
  };
}

/**
 * Generate multi-scale Forest Density Fields (7 explicit density tiers: 0..6),
 * herbaceous vegetation density, autumn grove accents, and inspector rasters.
 */
export function generateV6ForestFields(
  size: number,
  elevation: Float32Array,
  slopeMap: Float32Array,
  moisture: Float32Array,
  temperature: Float32Array,
  landformMap: Uint8Array,
  flatlandType: Uint8Array,
  biome: Uint8Array,
  waterType: Uint8Array,
  waterDistMap: Uint8Array,
  geoRegion: Uint8Array,
  resourceDepositField: Uint8Array,
  seedManager: SeedManager,
  cfg: WorldGenV6Config,
  archetype: V6MacroArchetype
): V6ForestFieldResult {
  const n = size * size;
  const vegDensity = new Uint8Array(n);
  const forestDensityClass = new Uint8Array(n);
  const autumnField = new Uint8Array(n);

  const macroForest = new SeededNoise2D(seedManager.getStreamSeed(`${V6_STREAMS.VEGETATION}_macro`));
  const mesoForest = new SeededNoise2D(seedManager.getStreamSeed(`${V6_STREAMS.VEGETATION}_meso`));
  const microVeg = new SeededNoise2D(seedManager.getStreamSeed(`${V6_STREAMS.VEGETATION}_micro`));
  const autumnNoise = new SeededNoise2D(seedManager.getStreamSeed(`${V6_STREAMS.VEGETATION}_autumn`));

  const dDim = 256;
  const dN = dDim * dDim;
  const rTreeDensity = new Uint8Array(dN);
  const rVegDensity = new Uint8Array(dN);
  const rObjPlacement = new Uint8Array(dN);

  const densityScale = cfg.ecology.forestDensity;

  for (let y = 0; y < size; y++) {
    const row = y * size;
    const isDebugRow = (y & 3) === 0;
    const dRow = (y >> 2) * dDim;

    for (let x = 0; x < size; x++) {
      const idx = row + x;
      const b = biome[idx] as BiomeId;
      const e = elevation[idx];
      const sl = slopeMap[idx];
      const m = moisture[idx];
      const t = temperature[idx];
      const lf = landformMap[idx] as LandformKind;
      const fSub = flatlandType[idx] as FlatlandSubtype;

      const macroF = macroForest.fbm(x, y, { frequency: 0.0046, octaves: 3, persistence: 0.52 });
      const mesoF = mesoForest.fbm(x, y, { frequency: 0.016, octaves: 3, persistence: 0.55 });
      const microV = microVeg.noise2D(x * 0.062, y * 0.062) * 0.5 + 0.5;

      // Multi-scale forest potential combining macro climate + mesoscale clusters
      let rawF = (macroF * 0.58 + mesoF * 0.30 + microV * 0.12 - 0.5) * archetype.forestContrast + 0.5;
      rawF += archetype.globalForestBias + (m - 0.5) * 0.25;

      // Biome & Landform shaping of forest tier
      if (b === BiomeId.Jungle) rawF += 0.26;
      else if (b === BiomeId.Forest) rawF += 0.14;
      else if (b === BiomeId.FruitGrove) rawF += 0.08;
      else if (b === BiomeId.Swamp) rawF -= 0.04;
      else if (b === BiomeId.Meadow) rawF -= 0.24;
      else if (b === BiomeId.SnowyMountains) rawF -= 0.14;
      else if (b === BiomeId.RockyHighlands) rawF -= 0.28;
      else if (b === BiomeId.Desert) rawF -= 0.44;
      else if (b === BiomeId.Volcanic) rawF -= 0.48;

      if (fSub === 1 || fSub === 3) rawF -= 0.34; // Open plains & interior clearings open canopy cleanly for base-building
      else if (fSub === 2) rawF -= 0.16; // Grassland flats stay invitingly open with scattered groves
      // V8: Carve subtle natural small & medium glades inside dense forests & jungles for navigation & landmarks
      const gladeVal = mesoForest.noise2D(x * 0.032 + 91.3, y * 0.032 - 47.1) * 0.5 + 0.5;
      if (gladeVal > 0.80 && (b === BiomeId.Forest || b === BiomeId.FruitGrove || b === BiomeId.Meadow)) {
        rawF -= 0.38 * smoothstep(0.80, 0.91, gladeVal);
      }
      if (lf === 6 && e > 0.78) rawF -= 0.30; // High alpine rock faces
      if (sl > 0.032) rawF -= 0.18;
      if (waterDistMap[idx] >= 2 && waterDistMap[idx] <= 8 && t > 0.26) rawF += 0.08;

      const scaledTreeField = clamp01(smoothstep(0.14, 0.86, rawF) * densityScale);

      // Classify into 7 distinct Forest Density Levels (0..6)
      let fClass = 0;
      if (waterType[idx] !== WaterType.None || e > 0.90) fClass = 0;
      else if (scaledTreeField > 0.80) fClass = 6; // Dense Jungle / Old-Growth Canopy
      else if (scaledTreeField > 0.66) fClass = 5; // Dense Forest
      else if (scaledTreeField > 0.52) fClass = 4; // Normal Forest
      else if (scaledTreeField > 0.38) fClass = 3; // Open Woodland
      else if (scaledTreeField > 0.24) fClass = 2; // Sparse Woodland / Grove
      else if (scaledTreeField > 0.12) fClass = 1; // Frontier / Open Flatland Edge
      else fClass = 0; // Treeless Open Flatland / Clearing

      forestDensityClass[idx] = fClass;

      const herbaceous = clamp01(
        (mesoF * 0.62 + microV * 0.26 + (m * 0.24)) *
          cfg.ecology.plantDensity *
          (b === BiomeId.Desert || b === BiomeId.Volcanic ? 0.35 : 1.0)
      );
      vegDensity[idx] = Math.round(herbaceous * 255);

      const aut = autumnNoise.fbm(x, y, { frequency: 0.011, octaves: 3, persistence: 0.5 });
      autumnField[idx] = Math.round(aut * 255);

      if (isDebugRow && (x & 3) === 0) {
        const dIdx = dRow + (x >> 2);
        rTreeDensity[dIdx] = Math.round((fClass / 6) * 255);
        rVegDensity[dIdx] = vegDensity[idx];
        const rockBias = resourceDepositField[idx] * 0.35 + (geoRegion[idx] === 5 ? 25 : 0);
        rObjPlacement[dIdx] =
          waterType[idx] !== WaterType.None
            ? 0
            : Math.min(255, Math.round(scaledTreeField * 165 + herbaceous * 65 + rockBias * 0.25));
      }
    }
  }

  return {
    vegDensity,
    forestDensityClass,
    autumnField,
    debugRasters: {
      treeDensity: rTreeDensity,
      vegetationDensity: rVegDensity,
      objectPlacement: rObjPlacement,
    },
  };
}

// ---------------------------------------------------------------------------
// Deterministic Chunk-Level V6 Placement (Poisson / Blue Noise / Clustering)
// Strictly uses independent V6 stream hashes for Trees, Plants, EnvObjects & Resources.
// ---------------------------------------------------------------------------

interface V6TreeCandidate {
  readonly tileX: number;
  readonly tileY: number;
  readonly priority: number;
  readonly minDist: number;
  readonly valid: boolean;
}

// V8 Compact Poisson spacing tables (scaled per species footprint & density tier)
// Balanced for lush close woodland/jungle clusters without excessive overlapping sprite bloat
const DENSITY_TREE_PROB = [0.015, 0.09, 0.21, 0.37, 0.56, 0.72, 0.84] as const;
const DENSITY_MIN_DIST = [3.2, 2.65, 2.2, 1.88, 1.64, 1.44, 1.28] as const;

function evalV6TreeCandidate(
  world: WorldData,
  treeSeed: number,
  cellX: number,
  cellY: number,
  cellSize: number,
  spacingMult: number,
  clusterWeight: number
): V6TreeCandidate {
  const baseX = cellX * cellSize;
  const baseY = cellY * cellSize;

  const jx = hashCoordsFloat(treeSeed, cellX, cellY, 1) * (cellSize - 0.14) + 0.07;
  const jy = hashCoordsFloat(treeSeed, cellX, cellY, 2) * (cellSize - 0.14) + 0.07;
  const tileX = baseX + jx;
  const tileY = baseY + jy;
  const gx = Math.floor(tileX);
  const gy = Math.floor(tileY);

  const invalid: V6TreeCandidate = {
    tileX,
    tileY,
    priority: -1,
    minDist: 1.6,
    valid: false,
  };

  if (gx < 3 || gy < 3 || gx >= world.size - 3 || gy >= world.size - 3) {
    return invalid;
  }

  const idx = gy * world.size + gx;
  if (world.waterType[idx] !== WaterType.None) return invalid;

  const flags = world.tileFlags[idx];
  if (
    (flags &
      (TileFlag.Lava |
        TileFlag.Path |
        TileFlag.MountainTrail |
        TileFlag.PassRamp |
        TileFlag.Landmark |
        TileFlag.Clearing)) !==
    0
  ) {
    return invalid;
  }

  const sdx = tileX - world.spawn.tileX;
  const sdy = tileY - world.spawn.tileY;
  if (sdx * sdx + sdy * sdy < 8.5) return invalid;

  const t0 = world.elevTier[idx];
  const steepCliff =
    Math.abs(t0 - world.elevTier[idx + 1]) >= 2 ||
    Math.abs(t0 - world.elevTier[idx - 1]) >= 2 ||
    Math.abs(t0 - world.elevTier[idx + world.size]) >= 2 ||
    Math.abs(t0 - world.elevTier[idx - world.size]) >= 2;
  if (steepCliff) return invalid;

  const b = world.biome[idx] as BiomeId;
  const v6 = world.v6Data;
  const fClass = v6 ? v6.forestDensityClass[idx] : 3;

  // V8: Winding natural navigable corridors through dense forests & jungles
  // using deterministic trigonometric ridge lines so dense vegetation never traps the player
  if (fClass >= 4) {
    const phase = (world.rootSeed & 1023) * 0.017;
    const trailWaveA = Math.sin(tileX * 0.11 + Math.cos(tileY * 0.08 + phase) * 2.1);
    const trailWaveB = Math.cos(tileY * 0.105 - Math.sin(tileX * 0.075 - phase) * 1.9);
    if (Math.abs(trailWaveA) < 0.11 || Math.abs(trailWaveB) < 0.095) {
      return invalid;
    }
  }

  const baseProb = DENSITY_TREE_PROB[fClass] ?? 0.38;

  // Thomas-process natural clustering: tight tree groves paired with open breathing pockets
  const clusterMacro = hashCoordsFloat(treeSeed, cellX >> 2, cellY >> 2, 77);
  const clusterLocal = hashCoordsFloat(treeSeed, cellX >> 1, cellY >> 1, 79);
  const clusterAffinity = clusterMacro * 0.65 + clusterLocal * 0.35;
  const clusterBoost = 1 + (clusterAffinity - 0.46) * 0.72 * clusterWeight;

  const nearWater =
    world.waterType[idx - 1] !== WaterType.None ||
    world.waterType[idx + 1] !== WaterType.None ||
    world.waterType[idx - world.size] !== WaterType.None ||
    world.waterType[idx + world.size] !== WaterType.None;
  if (nearWater && hashCoordsFloat(treeSeed, cellX, cellY, 9) < 0.40) {
    return invalid;
  }

  const prob = clamp01(baseProb * clusterBoost * (nearWater ? 1.12 : 1.0));
  if (hashCoordsFloat(treeSeed, cellX, cellY, 3) > prob) return invalid;

  // Species-dependent spacing preview so narrow birch/pine/jungle stand closer than broad oaks
  const previewRollA = hashCoordsFloat(treeSeed, cellX, cellY, 5);
  const previewRollB = hashCoordsFloat(treeSeed, cellX, cellY, 6);
  const { variant } = pickV6TreeVariant(world, idx, previewRollA, previewRollB);
  const speciesMult = (TREE_FOOTPRINTS[variant]?.placementRadiusTiles ?? 1.5) / 1.5;

  const biomeMinDistBias =
    b === BiomeId.Desert || b === BiomeId.Volcanic
      ? 1.32
      : b === BiomeId.Jungle
        ? 0.86
        : b === BiomeId.Meadow
          ? 1.16
          : 1.0;

  return {
    tileX,
    tileY,
    priority: hashCoordsFloat(treeSeed, cellX, cellY, 4),
    minDist: Math.max(
      0.95,
      (DENSITY_MIN_DIST[fClass] ?? 1.72) * spacingMult * biomeMinDistBias * speciesMult
    ),
    valid: true,
  };
}

function pickV6TreeVariant(
  world: WorldData,
  idx: number,
  rollA: number,
  rollB: number
): { variant: TreeVariant; activeBiome: BiomeId } {
  const b1 = world.biome[idx] as BiomeId;
  const b2 = world.secondaryBiome[idx] as BiomeId;
  const w2 = world.secondaryBlend[idx] / 255;
  const activeBiome = rollA < w2 ? b2 : b1;
  const autumn = world.autumnField[idx] / 255;
  const temp = world.temperature[idx];
  const elev = world.elevation[idx];

  switch (activeBiome) {
    case BiomeId.Jungle:
      if (rollB < 0.58) return { variant: 'jungle_canopy', activeBiome };
      if (rollB < 0.84) return { variant: 'normal_deep', activeBiome };
      return { variant: 'oak', activeBiome };
    case BiomeId.FruitGrove:
      if (rollB < 0.56) return { variant: 'normal_green', activeBiome };
      if (rollB < 0.82) return { variant: 'oak', activeBiome };
      return { variant: 'birch', activeBiome };
    case BiomeId.Meadow:
      if (rollB < 0.45) return { variant: 'birch', activeBiome };
      if (rollB < 0.78) return { variant: 'oak', activeBiome };
      return { variant: 'normal_green', activeBiome };
    case BiomeId.Swamp:
      if (rollB < 0.66) return { variant: 'swamp_willow', activeBiome };
      if (rollB < 0.86) return { variant: 'normal_deep', activeBiome };
      return { variant: 'winter_bare', activeBiome };
    case BiomeId.Desert:
      return { variant: rollB < 0.55 ? 'desert_dry' : 'desert_sparse', activeBiome };
    case BiomeId.SnowyMountains:
      if (rollB < 0.56) return { variant: 'pine_snow', activeBiome };
      return { variant: rollB < (temp < 0.18 ? 0.86 : 0.74) ? 'winter_bare' : 'snow_frosted', activeBiome };
    case BiomeId.RockyHighlands:
      if (rollB < 0.58) return { variant: 'pine', activeBiome };
      if (rollB < 0.84) return { variant: 'birch', activeBiome };
      return { variant: 'winter_bare', activeBiome };
    case BiomeId.Volcanic:
      return { variant: rollB < 0.72 ? 'volcanic_scorched' : 'winter_bare', activeBiome };
    case BiomeId.Forest:
    default:
      if ((temp < 0.43 || elev > 0.58) && rollB < 0.36) return { variant: 'pine', activeBiome };
      if (autumn > 0.64 && rollB < (autumn - 0.56) * 2.1) {
        return { variant: rollB < 0.38 ? 'autumn_orange' : 'autumn_yellow', activeBiome };
      }
      if (rollB < 0.34) return { variant: 'normal_green', activeBiome };
      if (rollB < 0.58) return { variant: 'oak', activeBiome };
      if (rollB < 0.80) return { variant: 'birch', activeBiome };
      return { variant: 'normal_deep', activeBiome };
  }
}

// Verified 100% against ItemRegistry / v5Items.ts (V8 adds fig & pomegranate so 100% of recipes work)
const V6_WILD_FRUITS_BY_BIOME: Record<number, ReadonlyArray<{ id: string; label: string; isTree: boolean }>> = {
  [BiomeId.FruitGrove]: [
    { id: 'pear', label: 'Pick Pears', isTree: true },
    { id: 'peach', label: 'Pick Peaches', isTree: true },
    { id: 'plum', label: 'Pick Plums', isTree: true },
    { id: 'cherry', label: 'Pick Cherries', isTree: true },
    { id: 'orange', label: 'Pick Oranges', isTree: true },
    { id: 'lemon', label: 'Pick Lemons', isTree: true },
    { id: 'fig', label: 'Pick Figs', isTree: true },
    { id: 'pomegranate', label: 'Pick Pomegranates', isTree: true },
    { id: 'strawberry', label: 'Pick Strawberries', isTree: false },
    { id: 'blueberry', label: 'Pick Blueberries', isTree: false },
    { id: 'raspberry', label: 'Pick Raspberries', isTree: false },
    { id: 'grapes', label: 'Pick Grapes', isTree: false },
  ],
  [BiomeId.Forest]: [
    { id: 'pear', label: 'Pick Pears', isTree: true },
    { id: 'fig', label: 'Pick Figs', isTree: true },
    { id: 'blackberry', label: 'Pick Blackberries', isTree: false },
    { id: 'blueberry', label: 'Pick Blueberries', isTree: false },
    { id: 'strawberry', label: 'Pick Strawberries', isTree: false },
  ],
  [BiomeId.Meadow]: [
    { id: 'pomegranate', label: 'Pick Pomegranates', isTree: true },
    { id: 'strawberry', label: 'Pick Strawberries', isTree: false },
    { id: 'raspberry', label: 'Pick Raspberries', isTree: false },
    { id: 'watermelon', label: 'Pick Watermelon', isTree: false },
    { id: 'melon', label: 'Pick Melon', isTree: false },
  ],
  [BiomeId.Desert]: [
    { id: 'fig', label: 'Pick Oasis Figs', isTree: true },
    { id: 'pomegranate', label: 'Pick Pomegranates', isTree: true },
  ],
  [BiomeId.Jungle]: [
    { id: 'mango', label: 'Pick Mangoes', isTree: true },
    { id: 'papaya', label: 'Pick Papayas', isTree: true },
    { id: 'guava', label: 'Pick Guavas', isTree: true },
    { id: 'lime', label: 'Pick Limes', isTree: true },
    { id: 'avocado', label: 'Pick Avocados', isTree: true },
    { id: 'pineapple', label: 'Pick Pineapple', isTree: false },
  ],
  [BiomeId.Swamp]: [{ id: 'blackberry', label: 'Pick Blackberries', isTree: false }],
};

const V6_WILD_VEGS_BY_BIOME: Record<number, ReadonlyArray<{ id: string; label: string }>> = {
  [BiomeId.Meadow]: [
    { id: 'broccoli', label: 'Pick Broccoli' },
    { id: 'cauliflower', label: 'Pick Cauliflower' },
    { id: 'lettuce', label: 'Cut Lettuce' },
    { id: 'spinach', label: 'Pick Spinach' },
    { id: 'peas', label: 'Pick Peas' },
    { id: 'beans', label: 'Pick Beans' },
    { id: 'pumpkin', label: 'Pick Pumpkin' },
  ],
  [BiomeId.FruitGrove]: [
    { id: 'cucumber', label: 'Pick Cucumber' },
    { id: 'bell_pepper', label: 'Pick Bell Pepper' },
    { id: 'eggplant', label: 'Pick Eggplant' },
    { id: 'radish', label: 'Pull Radish' },
  ],
  [BiomeId.Forest]: [
    { id: 'garlic', label: 'Pull Garlic' },
    { id: 'beetroot', label: 'Pull Beetroot' },
    { id: 'turnip', label: 'Pull Turnip' },
    { id: 'leek', label: 'Pull Leek' },
  ],
  [BiomeId.Jungle]: [
    { id: 'chili_pepper', label: 'Pick Chili Pepper' },
    { id: 'sweet_potato', label: 'Dig Sweet Potato' },
  ],
  [BiomeId.Swamp]: [
    { id: 'spinach', label: 'Pick Spinach' },
    { id: 'garlic', label: 'Pull Garlic' },
  ],
};

// Strictly verified real ItemRegistry IDs
const V6_MAGIC_FLORA_BY_BIOME: Record<number, ReadonlyArray<{ id: string; label: string }>> = {
  [BiomeId.Forest]: [
    { id: 'moonpetal', label: 'Pick Moonpetal' },
    { id: 'starlight_moss', label: 'Gather Starlight Moss' },
  ],
  [BiomeId.Meadow]: [{ id: 'sunblossom', label: 'Pick Sunblossom' }],
  [BiomeId.FruitGrove]: [
    { id: 'sunblossom', label: 'Pick Sunblossom' },
    { id: 'starlight_moss', label: 'Gather Starlight Moss' },
  ],
  [BiomeId.Desert]: [{ id: 'desert_sage', label: 'Pick Desert Sage' }],
  [BiomeId.SnowyMountains]: [
    { id: 'frostleaf', label: 'Pick Frostleaf' },
    { id: 'mountain_edelweiss', label: 'Pick Edelweiss' },
  ],
  [BiomeId.RockyHighlands]: [
    { id: 'crystal_bloom', label: 'Pick Crystal Bloom' },
    { id: 'starlight_moss', label: 'Gather Starlight Moss' },
  ],
  [BiomeId.Swamp]: [
    { id: 'glowcap_mushroom', label: 'Pick Glowcap' },
    { id: 'swamp_lotus', label: 'Pick Swamp Lotus' },
  ],
  [BiomeId.Jungle]: [
    { id: 'sea_kelp', label: 'Gather Jungle Kelp' },
    { id: 'glowcap_mushroom', label: 'Pick Glowcap' },
  ],
  [BiomeId.Volcanic]: [{ id: 'ember_root', label: 'Dig Ember Root' }],
};

// Strictly verified real ItemRegistry relic pools (V8 covers 100% of spell Tier-3 relic ingredients)
const V6_RELICS_BY_BIOME: Record<number, readonly string[]> = {
  [BiomeId.Forest]: ['amber_fossil', 'forest_emblem'],
  [BiomeId.Meadow]: ['moon_charm', 'broken_compass'],
  [BiomeId.FruitGrove]: ['golden_acorn', 'forest_emblem'],
  [BiomeId.Desert]: ['sun_medallion', 'broken_compass'],
  [BiomeId.SnowyMountains]: ['star_relic', 'broken_compass'],
  [BiomeId.RockyHighlands]: ['crystal_geode', 'dragon_scale'],
  [BiomeId.Swamp]: ['jade_idol', 'sea_pearl'],
  [BiomeId.Jungle]: ['ancient_coin', 'emerald_beetle', 'sea_pearl'],
  [BiomeId.Volcanic]: ['obsidian_totem', 'dragon_scale'],
};

/**
 * Deterministic V6 chunk vegetation, geology, and environmental object generator.
 * Separates streams for Trees, Plants, Resources (rocks/ores), and EnvObjects (cairns/logs/ground).
 */
export function generateV6ChunkVegetation(
  world: WorldData,
  chunkX: number,
  chunkY: number,
  cfg: WorldGenV6Config
): VegetationInstance[] {
  const cs = world.chunkSize;
  const startX = chunkX * cs;
  const startY = chunkY * cs;
  const endX = startX + cs;
  const endY = startY + cs;

  // Strictly isolated deterministic sub-seeds
  const treeSeed = hashCoordsUint32(world.rootSeed, 101, 1, 0);
  const bushSeed = hashCoordsUint32(world.rootSeed, 202, 2, 0);
  const plantSeed = hashCoordsUint32(world.rootSeed, 303, 3, 0);
  const resourceSeed = hashCoordsUint32(world.rootSeed, 404, 4, 0);
  const envObjSeed = hashCoordsUint32(world.rootSeed, 505, 5, 0);

  const ic = BALANCE_CONFIG.INTERACTION;
  const v6 = world.v6Data;
  const instances: VegetationInstance[] = [];
  const treePositions: Array<[number, number]> = [];

  // 1. Primary Trees via Spatial Cell Poisson-Disc Priority Evaluation
  // V8 uses tighter 2-tile cell grid for closer natural clusters & dense navigable forests
  const cellSize = (world.worldGenVersion ?? 6) >= 8 ? 2 : WORLD_CONFIG.VEGETATION.treeCellSize;
  const minCellX = Math.floor(startX / cellSize) - 1;
  const maxCellX = Math.floor((endX - 1) / cellSize) + 1;
  const minCellY = Math.floor(startY / cellSize) - 1;
  const maxCellY = Math.floor((endY - 1) / cellSize) + 1;

  const cw = maxCellX - minCellX + 1;
  const ch = maxCellY - minCellY + 1;
  const cands = new Array<V6TreeCandidate>(cw * ch);

  for (let cy = minCellY; cy <= maxCellY; cy++) {
    for (let cx = minCellX; cx <= maxCellX; cx++) {
      cands[(cy - minCellY) * cw + (cx - minCellX)] = evalV6TreeCandidate(
        world,
        treeSeed,
        cx,
        cy,
        cellSize,
        cfg.ecology.treeSpacing,
        cfg.ecology.treeClustering
      );
    }
  }

  for (let cy = minCellY; cy <= maxCellY; cy++) {
    for (let cx = minCellX; cx <= maxCellX; cx++) {
      const c = cands[(cy - minCellY) * cw + (cx - minCellX)];
      if (!c.valid) continue;

      let suppressed = false;
      for (let ny = cy - 1; ny <= cy + 1 && !suppressed; ny++) {
        if (ny < minCellY || ny > maxCellY) continue;
        for (let nx = cx - 1; nx <= cx + 1; nx++) {
          if (nx < minCellX || nx > maxCellX || (nx === cx && ny === cy)) continue;
          const other = cands[(ny - minCellY) * cw + (nx - minCellX)];
          if (!other.valid) continue;
          const dx = c.tileX - other.tileX;
          const dy = c.tileY - other.tileY;
          const req = Math.max(c.minDist, other.minDist);
          if (dx * dx + dy * dy < req * req) {
            if (
              other.priority > c.priority ||
              (other.priority === c.priority && (ny < cy || (ny === cy && nx < cx)))
            ) {
              suppressed = true;
              break;
            }
          }
        }
      }
      if (suppressed) continue;
      if (c.tileX < startX || c.tileX >= endX || c.tileY < startY || c.tileY >= endY) {
        continue;
      }

      const gx = Math.floor(c.tileX);
      const gy = Math.floor(c.tileY);
      const idx = gy * world.size + gx;
      const t0 = world.elevTier[idx];
      const fClass = v6 ? v6.forestDensityClass[idx] : 3;

      const rollA = hashCoordsFloat(treeSeed, cx, cy, 5);
      const rollB = hashCoordsFloat(treeSeed, cx, cy, 6);
      const rollSil = hashCoordsUint32(treeSeed, cx, cy, 7) % 4;
      const scaleRoll = hashCoordsFloat(treeSeed, cx, cy, 8);
      const flip = (hashCoordsUint32(treeSeed, cx, cy, 10) & 1) === 1;
      const nearWater =
        world.waterType[idx - 1] !== WaterType.None ||
        world.waterType[idx + 1] !== WaterType.None ||
        world.waterType[idx - world.size] !== WaterType.None ||
        world.waterType[idx + world.size] !== WaterType.None;

      const { variant, activeBiome } = pickV6TreeVariant(world, idx, rollA, rollB);
      let texKey = `tree_${variant}_${rollSil}`;
      let emptyTex: string | undefined;
      let resourceKind: ResourceNodeKind = 'tree';
      let shadowKey =
        variant === 'desert_sparse' || variant === 'winter_bare' || variant === 'volcanic_scorched'
          ? 'shadow_tree_sparse'
          : variant === 'birch' || variant === 'pine' || variant === 'pine_snow'
            ? 'shadow_tree_narrow'
            : 'shadow_tree';
      let regen: number | undefined;

      if (activeBiome === BiomeId.Desert && nearWater && world.moisture[idx] > 0.34) {
        texKey = 'tree_coconut_ready';
        emptyTex = 'tree_coconut_empty';
        resourceKind = 'coconut_palm';
        shadowKey = 'shadow_tree_sparse';
        regen = ic.FRUIT_REGEN_GAME_MIN;
      } else if (
        activeBiome === BiomeId.Jungle &&
        hashCoordsFloat(treeSeed, cx, cy, 16) < 0.22
      ) {
        texKey = 'tree_banana_ready';
        emptyTex = 'tree_banana_empty';
        resourceKind = 'banana_tree';
        shadowKey = 'shadow_tree_narrow';
        regen = ic.FRUIT_REGEN_GAME_MIN;
      } else {
        const fruitThreshold =
          activeBiome === BiomeId.FruitGrove
            ? 0.44
            : activeBiome === BiomeId.Forest
              ? 0.08
              : activeBiome === BiomeId.Meadow
                ? 0.14
                : 0;
        if (
          fruitThreshold > 0 &&
          (variant === 'normal_green' || variant === 'oak') &&
          hashCoordsFloat(treeSeed, cx, cy, 15) < fruitThreshold
        ) {
          texKey = `tree_apple_${rollSil}`;
          emptyTex = `tree_normal_green_${rollSil}`;
          resourceKind = 'fruit_tree';
          regen = ic.FRUIT_REGEN_GAME_MIN;
        }
      }

      const fpKey =
        resourceKind === 'banana_tree'
          ? 'banana'
          : resourceKind === 'coconut_palm'
            ? 'coconut'
            : resourceKind === 'fruit_tree'
              ? 'apple'
              : variant;
      const fp = TREE_FOOTPRINTS[fpKey] ?? TREE_FOOTPRINTS.normal_green;

      const scaleBase = fClass >= 5 ? 0.92 : 0.86;
      const scale = scaleBase + scaleRoll * 0.22;
      // Independent tight trunk collision footprint so player can walk freely under/between canopies
      const colRadius = fp.collisionRadiusTiles;

      treePositions.push([c.tileX, c.tileY]);
      instances.push({
        id: hashCoordsUint32(treeSeed, cx, cy, 11),
        nodeId: `tr_${gx}_${gy}`,
        kind: 'tree',
        resourceKind,
        treeVariant: variant,
        textureKey: texKey,
        emptyTextureKey: emptyTex,
        shadowKey,
        tileX: c.tileX,
        tileY: c.tileY,
        elevTier: t0,
        scale,
        flipX: flip,
        collisionRadius: colRadius,
        shadowScale: scale * fp.shadowScale,
        maxHp: resourceKind === 'fruit_tree' ? ic.TREE_HP + 1 : ic.TREE_HP,
        regenGameMin: regen,
      });
    }
  }

  const tooCloseToTree = (tx: number, ty: number, minDist = 0.85): boolean => {
    const rSq = minDist * minDist;
    for (let i = 0; i < treePositions.length; i++) {
      const dx = tx - treePositions[i][0];
      const dy = ty - treePositions[i][1];
      if (dx * dx + dy * dy < rSq) return true;
    }
    return false;
  };

  // 2. Per-Tile Rocks, Geology, Plants, Bushes, Env Objects & Ground Pickups
  const envMult = cfg.ecology.envObjectDensity;
  const plantMult = cfg.ecology.plantDensity;

  for (let gy = startY; gy < endY; gy++) {
    const row = gy * world.size;
    for (let gx = startX; gx < endX; gx++) {
      if (gx < 2 || gy < 2 || gx >= world.size - 2 || gy >= world.size - 2) continue;
      const idx = row + gx;
      if (world.waterType[idx] !== WaterType.None) continue;

      const flags = world.tileFlags[idx];
      if ((flags & TileFlag.Lava) !== 0) continue;

      const dominant = world.biome[idx] as BiomeId;
      const density = world.vegDensity[idx] / 255;
      const t0 = world.elevTier[idx];
      const slope = v6 ? v6.slopeMap[idx] : 0.01;
      const lf = v6 ? (v6.landformMap[idx] as LandformKind) : 1;
      const geoReg = v6 ? (v6.geoRegion[idx] as GeoRegionId) : GeoRegionId.GraniteShield;
      const depStrength = v6 ? v6.resourceDepositField[idx] / 255 : 0.35;

      const onCliff =
        Math.abs(t0 - world.elevTier[idx + 1]) >= 2 ||
        Math.abs(t0 - world.elevTier[idx - 1]) >= 2 ||
        Math.abs(t0 - world.elevTier[idx + world.size]) >= 2 ||
        Math.abs(t0 - world.elevTier[idx - world.size]) >= 2;

      const sdx = gx + 0.5 - world.spawn.tileX;
      const sdy = gy + 0.5 - world.spawn.tileY;
      const spawnDistSq = sdx * sdx + sdy * sdy;
      if (spawnDistSq < 4.5) continue;

      const elev = world.elevation[idx];
      const onTrail = (flags & (TileFlag.Path | TileFlag.MountainTrail | TileFlag.PassRamp)) !== 0;
      if (onTrail) continue;

      // Landmark stone cairn on monument plazas
      if ((flags & TileFlag.Landmark) !== 0) {
        if (!onCliff && hashCoordsFloat(envObjSeed, gx, gy, 99) < 0.08) {
          instances.push({
            id: hashCoordsUint32(envObjSeed, gx, gy, 98),
            nodeId: `lm_cairn_${gx}_${gy}`,
            kind: 'rock',
            resourceKind: 'decor',
            textureKey: 'prop_cairn',
            shadowKey: 'shadow_small',
            tileX: gx + 0.5,
            tileY: gy + 0.5,
            elevTier: t0,
            scale: 1.0,
            flipX: false,
            collisionRadius: 0.25,
            shadowScale: 0.9,
          });
        }
        continue;
      }

      // --- Geological Rocks, Ores, Coal & Mineral Veins (Independent RESOURCES stream) ---
      let rockChance = 0.008 + depStrength * 0.016;
      if (dominant === BiomeId.RockyHighlands || lf === 6) rockChance = 0.036 + depStrength * 0.032;
      else if (dominant === BiomeId.Volcanic) rockChance = 0.032 + depStrength * 0.022;
      else if (dominant === BiomeId.Desert) rockChance = 0.014 + depStrength * 0.014;
      else if (dominant === BiomeId.SnowyMountains) rockChance = 0.020 + depStrength * 0.018;
      else if (dominant === BiomeId.Meadow || dominant === BiomeId.FruitGrove) rockChance = 0.006 + depStrength * 0.008;
      if (slope > 0.024) rockChance *= 1.35;

      if (!onCliff && (flags & TileFlag.Clearing) === 0 && hashCoordsFloat(resourceSeed, gx, gy, 1) < rockChance) {
        const tx = gx + 0.24 + hashCoordsFloat(resourceSeed, gx, gy, 2) * 0.52;
        const ty = gy + 0.24 + hashCoordsFloat(resourceSeed, gx, gy, 3) * 0.52;
        if (!tooCloseToTree(tx, ty, 0.94)) {
          const v = hashCoordsUint32(resourceSeed, gx, gy, 4) % 3;
          const isLarge = v === 0;

          if (dominant === BiomeId.SnowyMountains && hashCoordsFloat(resourceSeed, gx, gy, 19) < 0.26) {
            const iv = hashCoordsUint32(resourceSeed, gx, gy, 20) % 2;
            instances.push({
              id: hashCoordsUint32(resourceSeed, gx, gy, 5),
              nodeId: `rk_${gx}_${gy}`,
              kind: 'rock',
              resourceKind: 'rock',
              textureKey: `prop_ice_${iv}`,
              shadowKey: 'shadow_med',
              tileX: tx,
              tileY: ty,
              elevTier: t0,
              scale: 0.95 + hashCoordsFloat(resourceSeed, gx, gy, 6) * 0.18,
              flipX: (hashCoordsUint32(resourceSeed, gx, gy, 7) & 1) === 1,
              collisionRadius: 0.30,
              shadowScale: 0.95,
              maxHp: ic.ROCK_HP,
            });
            continue;
          }

          const geoRock = pickV6GeologyRock(
            gx,
            gy,
            dominant,
            elev,
            geoReg,
            depStrength,
            cfg.geology.resourceRarity,
            resourceSeed,
            v
          );

          instances.push({
            id: hashCoordsUint32(resourceSeed, gx, gy, 5),
            nodeId: `rk_${gx}_${gy}`,
            kind: 'rock',
            resourceKind: geoRock.resourceKind,
            textureKey: geoRock.textureKey,
            shadowKey: isLarge ? 'shadow_med' : 'shadow_small',
            tileX: tx,
            tileY: ty,
            elevTier: t0,
            scale: 0.92 + hashCoordsFloat(resourceSeed, gx, gy, 6) * 0.18,
            flipX: (hashCoordsUint32(resourceSeed, gx, gy, 7) & 1) === 1,
            collisionRadius: isLarge ? 0.36 : 0.22,
            shadowScale: 1,
            maxHp: geoRock.maxHp,
            dropItemId: geoRock.dropItemId,
            isRareNode: geoRock.isRareNode,
          });
          continue;
        }
      }

      // --- Desert Cacti ---
      if (
        !onCliff &&
        dominant === BiomeId.Desert &&
        world.moisture[idx] < 0.38 &&
        hashCoordsFloat(bushSeed, gx, gy, 21) < 0.022 * plantMult
      ) {
        const tx = gx + 0.25 + hashCoordsFloat(bushSeed, gx, gy, 22) * 0.5;
        const ty = gy + 0.25 + hashCoordsFloat(bushSeed, gx, gy, 23) * 0.5;
        if (!tooCloseToTree(tx, ty, 0.9)) {
          const cv = hashCoordsUint32(bushSeed, gx, gy, 24) % 3;
          instances.push({
            id: hashCoordsUint32(bushSeed, gx, gy, 25),
            nodeId: `bs_${gx}_${gy}`,
            kind: 'bush',
            resourceKind: 'decor',
            textureKey: `prop_cactus_${cv}`,
            shadowKey: 'shadow_small',
            tileX: tx,
            tileY: ty,
            elevTier: t0,
            scale: 0.95 + hashCoordsFloat(bushSeed, gx, gy, 26) * 0.18,
            flipX: (hashCoordsUint32(bushSeed, gx, gy, 27) & 1) === 1,
            collisionRadius: 0.20,
            shadowScale: 0.85,
          });
          continue;
        }
      }

      // --- Shoreline Cattails, Jungle Bamboo & Riverbank Clay Deposits ---
      if (!onCliff) {
        const adjWater =
          world.waterType[idx - 1] !== WaterType.None ||
          world.waterType[idx + 1] !== WaterType.None ||
          world.waterType[idx - world.size] !== WaterType.None ||
          world.waterType[idx + world.size] !== WaterType.None;
        if (adjWater && (dominant === BiomeId.Swamp || dominant === BiomeId.Jungle)) {
          const shoreRoll = hashCoordsFloat(plantSeed, gx, gy, 33);
          if (shoreRoll < 0.20 * plantMult) {
            const tv = hashCoordsUint32(plantSeed, gx, gy, 34) % 2;
            instances.push({
              id: hashCoordsUint32(plantSeed, gx, gy, 35),
              nodeId: `ct_${gx}_${gy}`,
              kind: 'plant',
              resourceKind: 'fiber',
              textureKey: `prop_cattail_${tv}`,
              emptyTextureKey: 'prop_cattail_empty',
              shadowKey: 'shadow_small',
              tileX: gx + 0.25 + hashCoordsFloat(plantSeed, gx, gy, 36) * 0.5,
              tileY: gy + 0.25 + hashCoordsFloat(plantSeed, gx, gy, 37) * 0.5,
              elevTier: t0,
              scale: 1.0,
              flipX: (hashCoordsUint32(plantSeed, gx, gy, 38) & 1) === 1,
              collisionRadius: 0,
              shadowScale: 0.55,
              regenGameMin: ic.GROUND_REGEN_GAME_MIN,
            });
            continue;
          }
          if (dominant === BiomeId.Jungle && shoreRoll >= 0.20 * plantMult && shoreRoll < 0.34 * plantMult) {
            instances.push({
              id: hashCoordsUint32(plantSeed, gx, gy, 45),
              nodeId: `bm_${gx}_${gy}`,
              kind: 'plant',
              resourceKind: 'fiber',
              textureKey: 'v5_plant_bamboo_stalk_ready',
              emptyTextureKey: 'v5_plant_bamboo_stalk_empty',
              shadowKey: 'shadow_small',
              tileX: gx + 0.25 + hashCoordsFloat(plantSeed, gx, gy, 46) * 0.5,
              tileY: gy + 0.25 + hashCoordsFloat(plantSeed, gx, gy, 47) * 0.5,
              elevTier: t0,
              scale: 1.05,
              flipX: (hashCoordsUint32(plantSeed, gx, gy, 48) & 1) === 1,
              collisionRadius: 0.1,
              shadowScale: 0.58,
              dropItemId: 'bamboo_stalk',
              harvestLabel: 'Cut Bamboo',
              regenGameMin: ic.VEG_REGEN_GAME_MIN,
            });
            continue;
          }
        }
        // V8 Riverbank & Swamp Clay deposits (renewable-safe mining/gathering node for clay bricks)
        if (
          adjWater &&
          (dominant === BiomeId.Swamp ||
            dominant === BiomeId.Forest ||
            dominant === BiomeId.Meadow ||
            dominant === BiomeId.FruitGrove ||
            dominant === BiomeId.Jungle) &&
          hashCoordsFloat(resourceSeed, gx, gy, 61) < 0.085
        ) {
          instances.push({
            id: hashCoordsUint32(resourceSeed, gx, gy, 62),
            nodeId: `rk_${gx}_${gy}`,
            kind: 'rock',
            resourceKind: 'rock',
            textureKey: 'rock_normal_2',
            shadowKey: 'shadow_small',
            tileX: gx + 0.28 + hashCoordsFloat(resourceSeed, gx, gy, 63) * 0.44,
            tileY: gy + 0.28 + hashCoordsFloat(resourceSeed, gx, gy, 64) * 0.44,
            elevTier: t0,
            scale: 0.88,
            flipX: (hashCoordsUint32(resourceSeed, gx, gy, 65) & 1) === 1,
            collisionRadius: 0.18,
            shadowScale: 0.65,
            maxHp: 2,
            dropItemId: 'clay',
            harvestLabel: 'Dig Clay',
          });
          continue;
        }
        // V8 Coastal Sea Pearl pickup (non-renewable rare shoreline treasure)
        if (
          adjWater &&
          (dominant === BiomeId.Desert || dominant === BiomeId.Meadow || dominant === BiomeId.Jungle) &&
          hashCoordsFloat(envObjSeed, gx, gy, 96) < 0.0042 * envMult
        ) {
          instances.push({
            id: hashCoordsUint32(envObjSeed, gx, gy, 97),
            nodeId: `v5r_${gx}_${gy}`,
            kind: 'ground',
            resourceKind: 'relic_pickup',
            textureKey: 'v5_plant_sea_pearl_ready',
            shadowKey: 'shadow_small',
            tileX: gx + 0.3 + hashCoordsFloat(envObjSeed, gx, gy, 98) * 0.4,
            tileY: gy + 0.3 + hashCoordsFloat(envObjSeed, gx, gy, 99) * 0.4,
            elevTier: t0,
            scale: 0.9,
            flipX: false,
            collisionRadius: 0,
            shadowScale: 0.4,
            dropItemId: 'sea_pearl',
            isRareNode: true,
            harvestLabel: 'Collect Sea Pearl',
          });
          continue;
        }
      }

      // --- Bushes & Harvestable Berry Bushes ---
      let bushChance = 0.02 + density * 0.042;
      if (dominant === BiomeId.FruitGrove) bushChance = 0.045 + density * 0.048;
      else if (dominant === BiomeId.Jungle) bushChance = 0.048 + density * 0.052;
      else if (dominant === BiomeId.Meadow) bushChance = 0.028 + density * 0.032;
      else if (dominant === BiomeId.Desert || dominant === BiomeId.Volcanic) bushChance = 0.009 + density * 0.012;
      else if (dominant === BiomeId.SnowyMountains || dominant === BiomeId.RockyHighlands) bushChance = 0.011 + density * 0.018;
      bushChance *= plantMult;

      if (!onCliff && (flags & TileFlag.Clearing) === 0 && hashCoordsFloat(bushSeed, gx, gy, 1) < bushChance) {
        const tx = gx + 0.2 + hashCoordsFloat(bushSeed, gx, gy, 2) * 0.6;
        const ty = gy + 0.2 + hashCoordsFloat(bushSeed, gx, gy, 3) * 0.6;
        if (!tooCloseToTree(tx, ty, 0.84)) {
          let key = 'bush_green_0';
          let resKind: ResourceNodeKind = 'decor';
          let emptyKey: string | undefined;
          let nodeId = `bs_${gx}_${gy}`;
          let regen: number | undefined;
          const sub = hashCoordsFloat(bushSeed, gx, gy, 5);

          if (dominant === BiomeId.Desert || dominant === BiomeId.Volcanic) {
            key = `bush_desert_${sub < 0.5 ? 0 : 1}`;
          } else if (dominant === BiomeId.SnowyMountains || dominant === BiomeId.RockyHighlands) {
            key = `bush_snow_${sub < 0.5 ? 0 : 1}`;
          } else {
            const berryThresh = dominant === BiomeId.FruitGrove ? 0.42 : 0.68;
            if (sub >= berryThresh) {
              key = 'bush_berry';
              resKind = 'berry_bush';
              emptyKey = 'bush_berry_empty';
              nodeId = `bb_${gx}_${gy}`;
              regen = ic.BERRY_REGEN_GAME_MIN;
            } else if (sub < (dominant === BiomeId.Meadow ? 0.48 : 0.28)) {
              key = 'bush_flower';
            } else if (sub < 0.52) {
              key = 'bush_green_0';
            } else {
              key = 'bush_green_1';
            }
          }

          instances.push({
            id: hashCoordsUint32(bushSeed, gx, gy, 6),
            nodeId,
            kind: 'bush',
            resourceKind: resKind,
            textureKey: key,
            emptyTextureKey: emptyKey,
            shadowKey: 'shadow_small',
            tileX: tx,
            tileY: ty,
            elevTier: t0,
            scale: 0.9 + hashCoordsFloat(bushSeed, gx, gy, 7) * 0.2,
            flipX: (hashCoordsUint32(bushSeed, gx, gy, 8) & 1) === 1,
            collisionRadius: 0.16,
            shadowScale: 0.95,
            regenGameMin: regen,
          });
          continue;
        }
      }

      // --- Fallen Hollow Logs (Independent ENV_OBJECTS stream) ---
      if (
        !onCliff &&
        (dominant === BiomeId.Forest || dominant === BiomeId.Jungle || dominant === BiomeId.Swamp) &&
        density > 0.44 &&
        hashCoordsFloat(envObjSeed, gx, gy, 1) < 0.0052 * envMult
      ) {
        const tx = gx + 0.3 + hashCoordsFloat(envObjSeed, gx, gy, 2) * 0.4;
        const ty = gy + 0.3 + hashCoordsFloat(envObjSeed, gx, gy, 3) * 0.4;
        if (!tooCloseToTree(tx, ty, 1.15)) {
          instances.push({
            id: hashCoordsUint32(envObjSeed, gx, gy, 4),
            nodeId: `lg_${gx}_${gy}`,
            kind: 'log',
            resourceKind: 'tree',
            textureKey: 'prop_log_0',
            shadowKey: 'shadow_med',
            tileX: tx,
            tileY: ty,
            elevTier: t0,
            scale: 1,
            flipX: (hashCoordsUint32(envObjSeed, gx, gy, 5) & 1) === 1,
            collisionRadius: 0.28,
            shadowScale: 0.95,
            maxHp: 2,
          });
          continue;
        }
      }

      if (onCliff) continue;

      // --- Wild Vegetables, Mushrooms, Magic Flora, Fruits & Relics (PLANTS & ENV_OBJECTS streams) ---
      const spawnBonus = spawnDistSq < 225 ? 1.8 : 1.0;
      const vegBiomeMult =
        dominant === BiomeId.FruitGrove
          ? 1.9
          : dominant === BiomeId.Meadow
            ? 1.35
            : dominant === BiomeId.Forest || dominant === BiomeId.Jungle
              ? 1.0
              : dominant === BiomeId.Swamp
                ? 0.65
                : 0;

      if (vegBiomeMult > 0 && hashCoordsFloat(plantSeed, gx, gy, 1) < 0.022 * vegBiomeMult * spawnBonus * plantMult) {
        const tx = gx + 0.28 + hashCoordsFloat(plantSeed, gx, gy, 2) * 0.44;
        const ty = gy + 0.28 + hashCoordsFloat(plantSeed, gx, gy, 3) * 0.44;
        if (!tooCloseToTree(tx, ty, 0.72)) {
          const pick = hashCoordsFloat(plantSeed, gx, gy, 4);
          const idHash = hashCoordsUint32(plantSeed, gx, gy, 5);
          const flipX = (hashCoordsUint32(plantSeed, gx, gy, 6) & 1) === 1;

          if (dominant === BiomeId.Swamp || pick >= 0.88) {
            instances.push({
              id: idHash,
              nodeId: `gr_m_${gx}_${gy}`,
              kind: 'plant',
              resourceKind: 'mushroom',
              textureKey: 'plant_mushroom_ready',
              shadowKey: 'shadow_small',
              tileX: tx,
              tileY: ty,
              elevTier: t0,
              scale: 0.95,
              flipX,
              collisionRadius: 0,
              shadowScale: 0.45,
              regenGameMin: ic.VEG_REGEN_GAME_MIN,
            });
          } else {
            const cropKinds = [
              { prefix: 'vg_c', kind: 'carrot' as const, tex: 'carrot', scale: 0.96, sh: 0.55 },
              { prefix: 'vg_p', kind: 'potato' as const, tex: 'potato', scale: 0.96, sh: 0.55 },
              { prefix: 'vg_t', kind: 'tomato' as const, tex: 'tomato', scale: 0.98, sh: 0.58 },
              { prefix: 'vg_b', kind: 'cabbage' as const, tex: 'cabbage', scale: 0.96, sh: 0.56 },
              { prefix: 'vg_n', kind: 'corn' as const, tex: 'corn', scale: 1.04, sh: 0.58 },
              { prefix: 'vg_o', kind: 'onion' as const, tex: 'onion', scale: 0.92, sh: 0.52 },
            ];
            const choice = cropKinds[Math.min(cropKinds.length - 1, Math.floor((pick / 0.88) * cropKinds.length))];
            instances.push({
              id: idHash,
              nodeId: `${choice.prefix}_${gx}_${gy}`,
              kind: 'plant',
              resourceKind: choice.kind,
              textureKey: `plant_${choice.tex}_ready`,
              emptyTextureKey: `plant_${choice.tex}_empty`,
              shadowKey: 'shadow_small',
              tileX: tx,
              tileY: ty,
              elevTier: t0,
              scale: choice.scale,
              flipX,
              collisionRadius: 0,
              shadowScale: choice.sh,
              regenGameMin: ic.VEG_REGEN_GAME_MIN,
            });
          }
          continue;
        }
      }

      const v5Roll = hashCoordsFloat(plantSeed, gx, gy, 71);
      const magicList = V6_MAGIC_FLORA_BY_BIOME[dominant];
      if (magicList && v5Roll < 0.0046 * plantMult) {
        const tx = gx + 0.28 + hashCoordsFloat(plantSeed, gx, gy, 72) * 0.44;
        const ty = gy + 0.28 + hashCoordsFloat(plantSeed, gx, gy, 73) * 0.44;
        if (!tooCloseToTree(tx, ty, 0.72)) {
          const item = magicList[hashCoordsUint32(plantSeed, gx, gy, 74) % magicList.length];
          instances.push({
            id: hashCoordsUint32(plantSeed, gx, gy, 75),
            nodeId: `v5m_${gx}_${gy}`,
            kind: 'plant',
            resourceKind: 'magic_flora',
            textureKey: `v5_plant_${item.id}_ready`,
            emptyTextureKey: `v5_plant_${item.id}_empty`,
            shadowKey: 'shadow_small',
            tileX: tx,
            tileY: ty,
            elevTier: t0,
            scale: 0.96,
            flipX: (hashCoordsUint32(plantSeed, gx, gy, 76) & 1) === 1,
            collisionRadius: 0,
            shadowScale: 0.5,
            regenGameMin: ic.GROUND_REGEN_GAME_MIN,
            dropItemId: item.id,
            isRareNode: true,
            harvestLabel: item.label,
          });
          continue;
        }
      }

      const wildFruitList = V6_WILD_FRUITS_BY_BIOME[dominant];
      if (wildFruitList && v5Roll >= 0.0046 && v5Roll < 0.0046 + 0.0069 * plantMult) {
        const tx = gx + 0.28 + hashCoordsFloat(plantSeed, gx, gy, 77) * 0.44;
        const ty = gy + 0.28 + hashCoordsFloat(plantSeed, gx, gy, 78) * 0.44;
        const fruit = wildFruitList[hashCoordsUint32(plantSeed, gx, gy, 79) % wildFruitList.length];
        if (!tooCloseToTree(tx, ty, fruit.isTree ? 1.25 : 0.75)) {
          if (fruit.isTree) treePositions.push([tx, ty]);
          instances.push({
            id: hashCoordsUint32(plantSeed, gx, gy, 80),
            nodeId: `${fruit.isTree ? 'v5t_' : 'v5f_'}${gx}_${gy}`,
            kind: fruit.isTree ? 'tree' : 'bush',
            resourceKind: 'wild_fruit',
            textureKey: `v5_plant_${fruit.id}_ready`,
            emptyTextureKey: `v5_plant_${fruit.id}_empty`,
            shadowKey: fruit.isTree ? 'shadow_tree_sparse' : 'shadow_small',
            tileX: tx,
            tileY: ty,
            elevTier: t0,
            scale: fruit.isTree ? 0.95 : 0.96,
            flipX: (hashCoordsUint32(plantSeed, gx, gy, 81) & 1) === 1,
            collisionRadius: fruit.isTree ? 0.17 : 0.14,
            shadowScale: fruit.isTree ? 0.72 : 0.72,
            regenGameMin: fruit.isTree ? ic.FRUIT_REGEN_GAME_MIN : ic.BERRY_REGEN_GAME_MIN,
            dropItemId: fruit.id,
            seedItemId: `${fruit.id}_seed`,
            harvestLabel: fruit.label,
          });
          continue;
        }
      }

      const wildVegList = V6_WILD_VEGS_BY_BIOME[dominant];
      if (wildVegList && v5Roll >= 0.0115 && v5Roll < 0.0115 + 0.007 * plantMult) {
        const tx = gx + 0.28 + hashCoordsFloat(plantSeed, gx, gy, 82) * 0.44;
        const ty = gy + 0.28 + hashCoordsFloat(plantSeed, gx, gy, 83) * 0.44;
        if (!tooCloseToTree(tx, ty, 0.72)) {
          const veg = wildVegList[hashCoordsUint32(plantSeed, gx, gy, 84) % wildVegList.length];
          instances.push({
            id: hashCoordsUint32(plantSeed, gx, gy, 85),
            nodeId: `v5v_${gx}_${gy}`,
            kind: 'plant',
            resourceKind: 'wild_crop',
            textureKey: `v5_plant_${veg.id}_ready`,
            emptyTextureKey: `v5_plant_${veg.id}_empty`,
            shadowKey: 'shadow_small',
            tileX: tx,
            tileY: ty,
            elevTier: t0,
            scale: 0.95,
            flipX: (hashCoordsUint32(plantSeed, gx, gy, 86) & 1) === 1,
            collisionRadius: 0,
            shadowScale: 0.55,
            regenGameMin: ic.VEG_REGEN_GAME_MIN,
            dropItemId: veg.id,
            seedItemId: `${veg.id}_seed`,
            harvestLabel: veg.label,
          });
          continue;
        }
      }

      // Relics (ENV_OBJECTS stream — non-renewable one-time collectibles)
      if (hashCoordsFloat(envObjSeed, gx, gy, 91) < 0.0018 * envMult) {
        const pool = V6_RELICS_BY_BIOME[dominant] ?? ['amber_fossil'];
        const relicId = pool[hashCoordsUint32(envObjSeed, gx, gy, 92) % pool.length];
        const tx = gx + 0.3 + hashCoordsFloat(envObjSeed, gx, gy, 87) * 0.4;
        const ty = gy + 0.3 + hashCoordsFloat(envObjSeed, gx, gy, 88) * 0.4;
        if (!tooCloseToTree(tx, ty, 0.7)) {
          instances.push({
            id: hashCoordsUint32(envObjSeed, gx, gy, 89),
            nodeId: `v5r_${gx}_${gy}`,
            kind: 'ground',
            resourceKind: 'relic_pickup',
            textureKey: `v5_plant_${relicId}_ready`,
            shadowKey: 'shadow_small',
            tileX: tx,
            tileY: ty,
            elevTier: t0,
            scale: 0.95,
            flipX: false,
            collisionRadius: 0,
            shadowScale: 0.45,
            dropItemId: relicId,
            isRareNode: true,
            harvestLabel: 'Collect Relic',
          });
          continue;
        }
      }

      // Ground collectible branches, stones, fiber & herbs (ENV_OBJECTS stream)
      const isAridOrHigh =
        dominant === BiomeId.Desert ||
        dominant === BiomeId.Volcanic ||
        dominant === BiomeId.RockyHighlands ||
        dominant === BiomeId.SnowyMountains;
      const groundChance = (isAridOrHigh ? 0.015 : 0.025) * spawnBonus * envMult;

      if (hashCoordsFloat(envObjSeed, gx, gy, 10) < groundChance) {
        const tx = gx + 0.25 + hashCoordsFloat(envObjSeed, gx, gy, 11) * 0.5;
        const ty = gy + 0.25 + hashCoordsFloat(envObjSeed, gx, gy, 12) * 0.5;
        if (!tooCloseToTree(tx, ty, 0.65)) {
          const gPick = hashCoordsFloat(envObjSeed, gx, gy, 13);
          let resKind: ResourceNodeKind = 'branch';
          let texKey = 'ground_branch';
          let prefix = 'gr_b';
          if (isAridOrHigh) {
            if (gPick < 0.62) {
              resKind = 'stone_pickup';
              texKey = 'ground_stone';
              prefix = 'gr_s';
            }
          } else if (gPick < 0.34) {
            resKind = 'branch';
            texKey = 'ground_branch';
            prefix = 'gr_b';
          } else if (gPick < 0.62) {
            resKind = 'stone_pickup';
            texKey = 'ground_stone';
            prefix = 'gr_s';
          } else if (gPick < 0.84) {
            resKind = 'fiber';
            texKey = 'ground_fiber';
            prefix = 'gr_f';
          } else {
            resKind = 'herb';
            texKey = 'ground_herb';
            prefix = 'gr_h';
          }

          instances.push({
            id: hashCoordsUint32(envObjSeed, gx, gy, 14),
            nodeId: `${prefix}_${gx}_${gy}`,
            kind: 'ground',
            resourceKind: resKind,
            textureKey: texKey,
            shadowKey: 'shadow_small',
            tileX: tx,
            tileY: ty,
            elevTier: t0,
            scale: 0.94,
            flipX: (hashCoordsUint32(envObjSeed, gx, gy, 15) & 1) === 1,
            collisionRadius: 0,
            shadowScale: 0.42,
            regenGameMin: ic.GROUND_REGEN_GAME_MIN,
          });
        }
      }
    }
  }

  return instances;
}
