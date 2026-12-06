import { BALANCE_CONFIG } from '../config/balanceConfig';
import { WORLD_CONFIG } from '../config/worldConfig';
import {
  flattenV6ConfigSummary,
  PartialWorldGenV6Config,
  sanitizeV6Config,
} from '../config/worldGenV6Config';
import { clamp01 } from '../math/Noise';
import {
  generateRandomSeedString,
  normalizeSeedString,
  SeedManager,
  V6_STREAMS,
} from '../math/SeedManager';
import { generateLegacyWorldAsync } from './legacy/LegacyWorldGeneratorV5';
import { generatePathsClearingsAndLandmarks } from './PathAndLandmarkGenerator';
import {
  BiomeCoverageStats,
  BiomeId,
  GenerationStageCallback,
  SpawnPoint,
  TileFlag,
  V6ArchetypeSummary,
  V6StageTiming,
  V6WorldMetadata,
  WaterType,
  WorldData,
} from './types';
import { generateV6ClimateAndBiomes } from './v6/ClimateAndBiomeEngine';
import { generateV6ForestFields } from './v6/ForestAndPlantEngine';
import { generateV6Geology } from './v6/GeologyEngine';
import { generateV6Terrain } from './v6/TerrainEngine';
import {
  applyV6FrozenWaterFlags,
  enforceV6ElevationTransitions,
  fillDepressionsPriorityFloodV6,
  generateV6Hydrology,
  generateV6VolcanicLava,
} from './v6/WaterEngine';
import { validateAndRepairV6World } from './v6/WorldValidator';

export interface WorldGenerationOptions {
  readonly worldGenVersion?: number;
  readonly v6Config?: PartialWorldGenV6Config;
}

function nowMs(): number {
  return typeof performance !== 'undefined' ? performance.now() : Date.now();
}

function yieldToBrowser(): Promise<void> {
  return new Promise((resolve) => {
    if (typeof requestAnimationFrame === 'function') {
      requestAnimationFrame(() => resolve());
    } else {
      setTimeout(resolve, 0);
    }
  });
}

/**
 * Select a validated, scenic, walkable V6 starter location inside habitable Forest / Meadow / FruitGrove terrain
 * with safe flat ground, accessible starter forest trees, stone/mineral access, and water within exploration reach.
 */
function findValidV6Spawn(
  size: number,
  elevation: Float32Array,
  elevTier: Uint8Array,
  slopeMap: Float32Array,
  biome: Uint8Array,
  secondaryBlend: Uint8Array,
  waterType: Uint8Array,
  waterDistMap: Uint8Array,
  tileFlags: Uint8Array,
  forestDensityClass: Uint8Array,
  globalMainWaterTier: number,
  seedManager: SeedManager
): SpawnPoint {
  const margin = WORLD_CONFIG.PLAYER.spawnEdgeMargin;
  const center = size * 0.5;
  let bestScore = -Infinity;
  let bestX = Math.floor(center);
  let bestY = Math.floor(center);

  const rng = seedManager.createStream(V6_STREAMS.SPAWN);
  const stride = 6;
  const minSpawnTier = Math.max(1, globalMainWaterTier);

  for (let y = margin; y < size - margin; y += stride) {
    for (let x = margin; x < size - margin; x += stride) {
      const idx = y * size + x;
      const b = biome[idx] as BiomeId;
      if (b !== BiomeId.Forest && b !== BiomeId.Meadow && b !== BiomeId.FruitGrove) continue;
      if (secondaryBlend[idx] > 56) continue;
      if (waterType[idx] !== WaterType.None) continue;
      if ((tileFlags[idx] & TileFlag.Lava) !== 0) continue;

      const t0 = elevTier[idx];
      if (t0 < minSpawnTier || t0 > 5) continue;
      if (slopeMap[idx] > 0.022) continue;

      let clearPad = true;
      let flatScore = 0;
      for (let dy = -2; dy <= 2 && clearPad; dy++) {
        for (let dx = -2; dx <= 2; dx++) {
          const nIdx = (y + dy) * size + (x + dx);
          if (waterType[nIdx] !== WaterType.None || (tileFlags[nIdx] & TileFlag.Lava) !== 0) {
            clearPad = false;
            break;
          }
          const diff = Math.abs(elevTier[nIdx] - t0);
          if (diff > 1) {
            clearPad = false;
            break;
          }
          if (diff === 0) flatScore++;
        }
      }
      if (!clearPad) continue;

      let habitableNeighbors = 0;
      let nearbyForestScore = 0;
      let trailBonus = 0;
      for (let oy = -18; oy <= 18; oy += 6) {
        for (let ox = -18; ox <= 18; ox += 6) {
          const nIdx = (y + oy) * size + (x + ox);
          const nb = biome[nIdx] as BiomeId;
          if (nb === BiomeId.Forest || nb === BiomeId.Meadow || nb === BiomeId.FruitGrove) {
            habitableNeighbors++;
          }
          if (forestDensityClass[nIdx] >= 2) {
            nearbyForestScore += forestDensityClass[nIdx];
          }
          if ((tileFlags[nIdx] & (TileFlag.Path | TileFlag.Clearing)) !== 0) {
            trailBonus = Math.max(trailBonus, 6);
          }
        }
      }

      const wd = waterDistMap[idx];
      const waterReachBonus = wd >= 7 && wd <= 28 ? 15 : wd > 28 && wd <= 52 ? 7 : 0;

      const fClass = forestDensityClass[idx];
      const canopyComfort = 10 - Math.abs(fClass - 3) * 2.1;
      const distCenter = Math.hypot(x - center, y - center) / (size * 0.5);
      const centerScore = (1 - distCenter) * 14;
      const slopeScore = Math.max(0, 9 - slopeMap[idx] * 260);
      const lowAltBonus = elevation[idx] < 0.55 ? 4 : 0;

      const score =
        (b === BiomeId.Forest ? 7 : b === BiomeId.Meadow ? 5 : 4) +
        flatScore * 0.9 +
        habitableNeighbors * 0.35 +
        Math.min(18, nearbyForestScore * 0.25) +
        waterReachBonus +
        trailBonus +
        canopyComfort +
        centerScore +
        slopeScore +
        lowAltBonus +
        rng() * 0.5;

      if (score > bestScore) {
        bestScore = score;
        bestX = x;
        bestY = y;
      }
    }
  }

  if (bestScore === -Infinity) {
    for (let r = 0; r < size / 2 - 12; r += 2) {
      for (let a = 0; a < 16; a++) {
        const ang = (a / 16) * Math.PI * 2;
        const tx = Math.floor(center + Math.cos(ang) * r);
        const ty = Math.floor(center + Math.sin(ang) * r);
        const idx = ty * size + tx;
        if (waterType[idx] === WaterType.None && (tileFlags[idx] & TileFlag.Lava) === 0) {
          return { tileX: tx + 0.5, tileY: ty + 0.5, elevTier: elevTier[idx] };
        }
      }
    }
  }

  return {
    tileX: bestX + 0.5,
    tileY: bestY + 0.5,
    elevTier: elevTier[bestY * size + bestX],
  };
}

function computeStats(
  biome: Uint8Array,
  waterType: Uint8Array,
  waterfallMask: Uint8Array,
  tileFlags: Uint8Array,
  landmarkCount: number
): BiomeCoverageStats {
  const n = biome.length;
  const counts = new Int32Array(9);
  let water = 0;
  let frozen = 0;
  let lava = 0;
  let riverTiles = 0;
  let lakeTiles = 0;
  let pondTiles = 0;
  let waterfallTiles = 0;
  let pathTiles = 0;

  for (let i = 0; i < n; i++) {
    counts[biome[i]]++;
    const wt = waterType[i];
    if (wt !== WaterType.None) {
      water++;
      if (wt === WaterType.River) riverTiles++;
      else if (wt === WaterType.Lake) lakeTiles++;
      else if (wt === WaterType.Pond) pondTiles++;
      if ((tileFlags[i] & TileFlag.FrozenWater) !== 0) frozen++;
    }
    if (waterfallMask[i] !== 0) waterfallTiles++;
    if ((tileFlags[i] & TileFlag.Lava) !== 0) lava++;
    if ((tileFlags[i] & (TileFlag.Path | TileFlag.MountainTrail)) !== 0) pathTiles++;
  }

  const toPct = (v: number) => Math.round((v / n) * 1000) / 10;
  return {
    forestPct: toPct(counts[BiomeId.Forest]),
    desertPct: toPct(counts[BiomeId.Desert]),
    snowPct: toPct(counts[BiomeId.SnowyMountains]),
    meadowPct: toPct(counts[BiomeId.Meadow]),
    fruitGrovePct: toPct(counts[BiomeId.FruitGrove]),
    junglePct: toPct(counts[BiomeId.Jungle]),
    swampPct: toPct(counts[BiomeId.Swamp]),
    rockyPct: toPct(counts[BiomeId.RockyHighlands]),
    volcanicPct: toPct(counts[BiomeId.Volcanic]),
    waterPct: toPct(water),
    frozenWaterPct: toPct(frozen),
    lavaPct: toPct(lava),
    riverTiles,
    lakeTiles,
    pondTiles,
    waterfallTiles,
    pathTiles,
    landmarkCount,
  };
}

function buildFinalElevationRaster(elevation: Float32Array, size: number): Uint8Array {
  const dDim = 256;
  const out = new Uint8Array(dDim * dDim);
  for (let dy = 0; dy < dDim; dy++) {
    const row = dy * 4 * size;
    const dRow = dy * dDim;
    for (let dx = 0; dx < dDim; dx++) {
      out[dRow + dx] = Math.round(clamp01(elevation[row + dx * 4]) * 255);
    }
  }
  return out;
}

function refreshPostRepairHydroDebugRasters(
  waterType: Uint8Array,
  size: number,
  rMainWater: Uint8Array,
  rIsoPond: Uint8Array,
  rWaterConn: Uint8Array
): void {
  const dDim = 256;
  for (let dy = 0; dy < dDim; dy++) {
    const row = dy * 4 * size;
    const dRow = dy * dDim;
    for (let dx = 0; dx < dDim; dx++) {
      const idx = row + dx * 4;
      const dIdx = dRow + dx;
      const wt = waterType[idx];
      if (wt === WaterType.None) {
        rMainWater[dIdx] = 0;
        rIsoPond[dIdx] = 0;
        rWaterConn[dIdx] = 0;
      }
    }
  }
}

/**
 * Unified world generator entry point:
 * - Preserves legacy V3-V5 save determinism when `options.worldGenVersion < 6`.
 * - Runs the full EIGHT V6 hybrid 12-subsystem procedural architecture for all new worlds.
 */
export async function generateWorldAsync(
  seedInput?: string,
  onProgress?: GenerationStageCallback,
  abortSignal?: { cancelled: boolean },
  options?: WorldGenerationOptions
): Promise<WorldData> {
  const requestedVersion = options?.worldGenVersion ?? BALANCE_CONFIG.WORLD_GEN_VERSION;
  if (requestedVersion < 6) {
    return generateLegacyWorldAsync(seedInput, onProgress, abortSignal);
  }

  const totalStart = nowMs();
  const size = WORLD_CONFIG.WORLD_SIZE;
  const n = size * size;
  const requestedConfig =
    requestedVersion >= 8
      ? {
          ...options?.v6Config,
          terrain: {
            flatlandFrequency: 1.2,
            flatlandSize: 1.16,
            ...options?.v6Config?.terrain,
          },
        }
      : options?.v6Config;
  const cfg = sanitizeV6Config(requestedConfig);
  const canonicalSeed = seedInput ? normalizeSeedString(seedInput) : generateRandomSeedString();

  const report = async (stage: string, pct: number) => {
    onProgress?.(stage, pct);
    await yieldToBrowser();
    if (abortSignal?.cancelled) {
      throw new Error('WORLD_GEN_CANCELLED');
    }
  };

  const MAX_ATTEMPTS = 3;
  let lastWorld: WorldData | null = null;

  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
    const stageTimings: V6StageTiming[] = [];
    const versionSalt = attempt === 0 ? 'EIGHT_V6' : `EIGHT_V6_R${attempt}`;
    const seedManager = new SeedManager(canonicalSeed, versionSalt);

    await report('Deriving macro world archetype', 5);
    let t0 = nowMs();
    const macroArchetype = seedManager.deriveV6MacroArchetype(size, cfg.terrain.volcanicFrequency);
    const archetypeSummary: V6ArchetypeSummary = {
      landmassStyle: macroArchetype.landmassStyle,
      mountainStyle: macroArchetype.mountainStyle,
      hydrologyStyle: macroArchetype.hydrologyStyle,
      forestStyle: macroArchetype.forestStyle,
      volcanoCount: macroArchetype.volcanoCount,
      mountainRanges: macroArchetype.mountainRanges.length,
      globalMainWaterTier: cfg.globalMainWaterTier,
    };
    stageTimings.push({ stage: 'Macro Archetype & Streams', ms: Math.round(nowMs() - t0) });

    await report('Sculpting 5-layer terrain & erosion', 16);
    t0 = nowMs();
    const terrain = generateV6Terrain(size, seedManager, cfg, macroArchetype);
    stageTimings.push({ stage: '5-Layer Terrain + Erosion', ms: Math.round(nowMs() - t0) });

    await report('Priority-Flood basin analysis', 30);
    t0 = nowMs();
    const filledElevation = fillDepressionsPriorityFloodV6(terrain.elevation, size);
    stageTimings.push({ stage: 'Priority-Flood Depressions', ms: Math.round(nowMs() - t0) });

    await report('Simulating unified-level water & ponds', 44);
    t0 = nowMs();
    const hydro = generateV6Hydrology(
      terrain.elevation,
      filledElevation,
      terrain.slopeMap,
      terrain.flatlandMask,
      terrain.volcanicHeat,
      terrain.elevTier,
      size,
      seedManager,
      cfg,
      macroArchetype
    );
    const tileFlags = new Uint8Array(n);
    generateV6VolcanicLava(
      size,
      terrain.volcanicCenters,
      terrain.elevation,
      terrain.elevTier,
      hydro.waterType,
      tileFlags,
      seedManager
    );
    applyV6FrozenWaterFlags(size, terrain.elevation, terrain.elevTier, hydro.waterType, tileFlags);
    stageTimings.push({ stage: 'Global Water & Isolated Ponds', ms: Math.round(nowMs() - t0) });

    await report('Classifying climate & 9 smoothed biomes', 58);
    t0 = nowMs();
    const climate = generateV6ClimateAndBiomes(
      size,
      terrain.elevation,
      terrain.slopeMap,
      terrain.landformMap,
      terrain.volcanicHeat,
      hydro.waterType,
      hydro.waterDistMap,
      tileFlags,
      seedManager,
      cfg,
      macroArchetype
    );
    // Re-apply frozen water flags accurately with final computed temperature
    for (let i = 0; i < n; i++) tileFlags[i] &= ~TileFlag.FrozenWater;
    applyV6FrozenWaterFlags(size, climate.temperature, terrain.elevTier, hydro.waterType, tileFlags);
    stageTimings.push({ stage: 'Climate & 9 Biomes + Markov', ms: Math.round(nowMs() - t0) });

    await report('Forming geological regions & ore lodes', 70);
    t0 = nowMs();
    const geology = generateV6Geology(
      size,
      terrain.elevation,
      terrain.slopeMap,
      terrain.landformMap,
      terrain.volcanicHeat,
      climate.biome,
      seedManager,
      cfg,
      macroArchetype
    );
    stageTimings.push({ stage: 'Worley Geology & Deposits', ms: Math.round(nowMs() - t0) });

    await report('Carving trails, passes & landmarks', 80);
    t0 = nowMs();
    const pathResult = generatePathsClearingsAndLandmarks(
      size,
      terrain.elevation,
      terrain.elevTier,
      climate.biome,
      hydro.waterType,
      hydro.waterfallMask,
      tileFlags,
      terrain.volcanicCenters,
      seedManager
    );
    enforceV6ElevationTransitions(
      size,
      terrain.elevTier,
      hydro.waterType,
      hydro.waterfallMask,
      tileFlags,
      terrain.volcanicCenters,
      cfg.globalMainWaterTier
    );
    for (let i = 0; i < pathResult.landmarks.length; i++) {
      const lm = pathResult.landmarks[i];
      lm.elevTier = terrain.elevTier[lm.tileY * size + lm.tileX];
    }
    stageTimings.push({ stage: 'Trails, Landmarks & Slope Lock', ms: Math.round(nowMs() - t0) });

    await report('Seeding 7-tier forests & ecological fields', 90);
    t0 = nowMs();
    const forest = generateV6ForestFields(
      size,
      terrain.elevation,
      terrain.slopeMap,
      climate.moisture,
      climate.temperature,
      terrain.landformMap,
      terrain.flatlandType,
      climate.biome,
      hydro.waterType,
      hydro.waterDistMap,
      geology.geoRegion,
      geology.resourceDepositField,
      seedManager,
      cfg,
      macroArchetype
    );
    stageTimings.push({ stage: '7-Tier Forest & Veg Fields', ms: Math.round(nowMs() - t0) });

    await report('Validating spawn, water invariants & resources', 96);
    t0 = nowMs();
    const spawn = findValidV6Spawn(
      size,
      terrain.elevation,
      terrain.elevTier,
      terrain.slopeMap,
      climate.biome,
      climate.secondaryBlend,
      hydro.waterType,
      hydro.waterDistMap,
      tileFlags,
      forest.forestDensityClass,
      cfg.globalMainWaterTier,
      seedManager
    );

    // Clear 5x5 starter pad around spawn cleanly
    const sx = Math.floor(spawn.tileX);
    const sy = Math.floor(spawn.tileY);
    for (let dy = -2; dy <= 2; dy++) {
      for (let dx = -2; dx <= 2; dx++) {
        const px = sx + dx;
        const py = sy + dy;
        if (px < 1 || px >= size - 1 || py < 1 || py >= size - 1) continue;
        const pIdx = py * size + px;
        if (hydro.waterType[pIdx] === WaterType.None) {
          tileFlags[pIdx] = (tileFlags[pIdx] & ~TileFlag.Lava) | TileFlag.Clearing;
          if (Math.abs(terrain.elevTier[pIdx] - spawn.elevTier) > 1) {
            terrain.elevTier[pIdx] = spawn.elevTier;
          }
        }
      }
    }

    const finalElevRaster = buildFinalElevationRaster(terrain.elevation, size);

    const provisionalV6: V6WorldMetadata = {
      version: 6,
      globalMainWaterTier: cfg.globalMainWaterTier,
      config: cfg,
      configSummary: flattenV6ConfigSummary(cfg),
      archetype: archetypeSummary,
      stageTimings,
      validation: {
        passed: true,
        qualityScore: 100,
        checks: [],
        warnings: [],
        errors: [],
        repairActions: [],
        mainWaterTier: cfg.globalMainWaterTier,
        mainWaterViolations: hydro.mainWaterViolationsRepaired,
        isolatedPondCount: hydro.isolatedPondCount,
        pondConnectivityViolations: hydro.pondViolationsRemoved,
        steepCliffTilePct: 0,
        biomeFragmentationPct: climate.fragmentationPct,
      },
      debugLayerSize: 256,
      debugLayers: {
        landmass: terrain.debugRasters.landmass,
        continental: terrain.debugRasters.continental,
        regional: terrain.debugRasters.regional,
        final_elevation: finalElevRaster,
        slope: terrain.debugRasters.slope,
        flatland: terrain.debugRasters.flatland,
        mountain: terrain.debugRasters.mountain,
        valley: terrain.debugRasters.valley,
        plateau: terrain.debugRasters.plateau,
        volcanic: terrain.debugRasters.volcanic,
        main_water: hydro.debugRasters.mainWater,
        isolated_pond: hydro.debugRasters.isolatedPond,
        water_connectivity: hydro.debugRasters.waterConnectivity,
        temperature: climate.debugRasters.temperature,
        moisture: climate.debugRasters.moisture,
        biome: climate.debugRasters.biome,
        tree_density: forest.debugRasters.treeDensity,
        vegetation_density: forest.debugRasters.vegetationDensity,
        geological_region: geology.debugRasters.geologicalRegion,
        resource_deposit: geology.debugRasters.resourceDeposit,
        object_placement: forest.debugRasters.objectPlacement,
      },
      slopeMap: terrain.slopeMap,
      landformMap: terrain.landformMap,
      flatlandMask: terrain.flatlandMask,
      flatlandType: terrain.flatlandType,
      forestDensityClass: forest.forestDensityClass,
      geoRegion: geology.geoRegion,
      resourceDepositField: geology.resourceDepositField,
    };

    const statsPre = computeStats(
      climate.biome,
      hydro.waterType,
      hydro.waterfallMask,
      tileFlags,
      pathResult.landmarks.length
    );

    const world: WorldData = {
      seed: canonicalSeed,
      rootSeed: seedManager.rootSeed,
      worldGenVersion: requestedVersion,
      size,
      chunkSize: WORLD_CONFIG.CHUNK_SIZE,
      chunksPerSide: WORLD_CONFIG.CHUNKS_PER_SIDE,
      elevation: terrain.elevation,
      elevTier: terrain.elevTier,
      temperature: climate.temperature,
      moisture: climate.moisture,
      volcanicHeat: terrain.volcanicHeat,
      biome: climate.biome,
      secondaryBiome: climate.secondaryBiome,
      secondaryBlend: climate.secondaryBlend,
      tileFlags,
      waterType: hydro.waterType,
      waterDepth: hydro.waterDepth,
      waterfallMask: hydro.waterfallMask,
      flowAccum: hydro.flowAccum,
      flowDir: hydro.flowDir,
      vegDensity: forest.vegDensity,
      autumnField: forest.autumnField,
      landmarks: pathResult.landmarks,
      spawn,
      generationMs: 0,
      stats: statsPre,
      v6Data: provisionalV6,
    };

    const validation = validateAndRepairV6World(
      world,
      cfg.globalMainWaterTier,
      cfg.hydrology.pondTilesMax
    );
    if (validation.pondConnectivityViolations > 0) {
      refreshPostRepairHydroDebugRasters(
        world.waterType,
        size,
        provisionalV6.debugLayers.main_water,
        provisionalV6.debugLayers.isolated_pond,
        provisionalV6.debugLayers.water_connectivity
      );
    }

    stageTimings.push({ stage: 'Spawn & World Validation', ms: Math.round(nowMs() - t0) });
    const finalStats = computeStats(
      world.biome,
      world.waterType,
      world.waterfallMask,
      world.tileFlags,
      world.landmarks.length
    );
    const totalMs = Math.round(nowMs() - totalStart);

    const finalWorld: WorldData = {
      ...world,
      generationMs: totalMs,
      stats: finalStats,
      v6Data: {
        ...provisionalV6,
        stageTimings,
        validation,
      },
    };

    lastWorld = finalWorld;
    if (validation.passed) {
      onProgress?.('World ready', 100);
      return finalWorld;
    }
  }

  onProgress?.('World ready', 100);
  return lastWorld!;
}
