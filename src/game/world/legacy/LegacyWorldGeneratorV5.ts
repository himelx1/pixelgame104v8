import { WORLD_CONFIG } from '../../config/worldConfig';
import {
  clamp01,
  lerp,
  normalizeFieldPercentile,
  SeededNoise2D,
  smoothstep,
} from '../../math/Noise';
import { SeedManager } from '../../math/SeedManager';
import { classifyWorldBiomes } from './LegacyBiomeClassifierV5';
import { generatePathsClearingsAndLandmarks } from './LegacyPathAndLandmarkGeneratorV5';
import {
  BiomeCoverageStats,
  BiomeId,
  GenerationStageCallback,
  SpawnPoint,
  TileFlag,
  WaterType,
  WorldData,
} from '../types';
import {
  applyFrozenWaterFlags,
  enforceNaturalElevationTransitions,
  fillDepressionsPriorityFlood,
  generateHydrology,
  generateVolcanicLava,
  VolcanicCenter,
} from './LegacyWaterGeneratorV5';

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
 * Convert continuous normalized elevation [0, 1] into 13 discrete isometric elevation tiers (0..12).
 * Gradual spacing distributes lowlands (0..3), rolling foothills (4..5), highland plateaus (6..8),
 * and dramatic alpine/volcanic peaks (9..12) smoothly without flat-plateau cliff jumps.
 */
function elevationToTier(e: number): number {
  if (e < 0.16) return 0;
  if (e < 0.24) return 1;
  if (e < 0.32) return 2;
  if (e < 0.40) return 3;
  if (e < 0.48) return 4;
  if (e < 0.56) return 5;
  if (e < 0.64) return 6;
  if (e < 0.72) return 7;
  if (e < 0.79) return 8;
  if (e < 0.85) return 9;
  if (e < 0.90) return 10;
  if (e < 0.95) return 11;
  return 12;
}

/**
 * Place 2..4 distinct volcanic centers away from the immediate central spawn zone
 * so volcanic formations feel like dramatic geographic destinations.
 */
function createVolcanicCenters(size: number, seedManager: SeedManager): VolcanicCenter[] {
  const rng = seedManager.createStream('volcano_centers');
  const countRange =
    WORLD_CONFIG.ELEVATION.volcanicCountMax - WORLD_CONFIG.ELEVATION.volcanicCountMin + 1;
  const targetCount = WORLD_CONFIG.ELEVATION.volcanicCountMin + Math.floor(rng() * countRange);
  const centers: VolcanicCenter[] = [];
  const half = size * 0.5;

  for (let attempt = 0; attempt < 240 && centers.length < targetCount; attempt++) {
    const angle = rng() * Math.PI * 2;
    const dist = size * (0.24 + rng() * 0.19); // Mid-outer continents away from exact spawn center
    const tx = Math.round(half + Math.cos(angle) * dist);
    const ty = Math.round(half + Math.sin(angle) * dist);
    if (tx < 120 || tx >= size - 120 || ty < 120 || ty >= size - 120) continue;

    let tooClose = false;
    for (let i = 0; i < centers.length; i++) {
      const dx = centers[i].tileX - tx;
      const dy = centers[i].tileY - ty;
      if (dx * dx + dy * dy < 260 * 260) {
        tooClose = true;
        break;
      }
    }
    if (tooClose) continue;

    centers.push({
      tileX: tx,
      tileY: ty,
      radius: 56 + rng() * 26,
      craterRadius: 4.5 + rng() * 3.5,
    });
  }

  return centers;
}

/**
 * Select a validated, scenic starting location inside habitable temperate terrain (Forest or Meadow):
 * - Walkable dry terrain (not water, lava, or steep cliff)
 * - Flat 5x5 landing pad
 * - Safely away from world borders & volcanic zones
 * - Scenic water within comfortable walking exploration range
 */
function findValidForestSpawn(
  size: number,
  elevation: Float32Array,
  elevTier: Uint8Array,
  biome: Uint8Array,
  secondaryBlend: Uint8Array,
  waterType: Uint8Array,
  tileFlags: Uint8Array,
  vegDensity: Uint8Array,
  seedManager: SeedManager
): SpawnPoint {
  const margin = WORLD_CONFIG.PLAYER.spawnEdgeMargin;
  const center = size * 0.5;
  let bestScore = -Infinity;
  let bestX = Math.floor(center);
  let bestY = Math.floor(center);

  const rng = seedManager.createStream('spawn_jitter');
  const stride = 6;
  for (let y = margin; y < size - margin; y += stride) {
    for (let x = margin; x < size - margin; x += stride) {
      const idx = y * size + x;
      const b = biome[idx] as BiomeId;
      if (b !== BiomeId.Forest && b !== BiomeId.Meadow) continue;
      if (secondaryBlend[idx] > 48) continue;
      if (waterType[idx] !== WaterType.None) continue;
      if ((tileFlags[idx] & TileFlag.Lava) !== 0) continue;

      const t0 = elevTier[idx];
      if (t0 < 1 || t0 > 5) continue;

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
      let scenicWaterBonus = 0;
      let trailBonus = 0;
      for (let oy = -20; oy <= 20; oy += 5) {
        for (let ox = -20; ox <= 20; ox += 5) {
          const nIdx = (y + oy) * size + (x + ox);
          const nb = biome[nIdx] as BiomeId;
          if (nb === BiomeId.Forest || nb === BiomeId.Meadow || nb === BiomeId.FruitGrove) {
            habitableNeighbors++;
          }
          if ((tileFlags[nIdx] & TileFlag.Lava) === 0 && waterType[nIdx] !== WaterType.None) {
            const d = Math.hypot(ox, oy);
            if (d >= 7 && d <= 22) scenicWaterBonus = Math.max(scenicWaterBonus, 14);
          }
          if ((tileFlags[nIdx] & (TileFlag.Path | TileFlag.Clearing)) !== 0) {
            trailBonus = Math.max(trailBonus, 6);
          }
        }
      }

      const dens = vegDensity[idx] / 255;
      const densScore = 10 * (1 - Math.abs(dens - 0.52) * 1.7);
      const distCenter = Math.hypot(x - center, y - center) / (size * 0.5);
      const centerScore = (1 - distCenter) * 16;

      const slope =
        Math.abs(elevation[idx + 1] - elevation[idx - 1]) +
        Math.abs(elevation[idx + size] - elevation[idx - size]);
      const slopeScore = Math.max(0, 8 - slope * 220);

      const score =
        (b === BiomeId.Forest ? 6 : 3) +
        flatScore * 0.9 +
        habitableNeighbors * 0.4 +
        scenicWaterBonus +
        trailBonus +
        densScore +
        centerScore +
        slopeScore +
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

/**
 * Compute summary coverage metrics across all 9 biomes, water, ice, lava, waterfalls, paths & landmarks.
 */
function computeStats(
  biome: Uint8Array,
  waterType: Uint8Array,
  tileFlags: Uint8Array,
  riverTiles: number,
  lakeTiles: number,
  pondTiles: number,
  waterfallTiles: number,
  pathTiles: number,
  landmarkCount: number
): BiomeCoverageStats {
  const n = biome.length;
  const counts = new Int32Array(9);
  let water = 0;
  let frozen = 0;
  let lava = 0;

  for (let i = 0; i < n; i++) {
    counts[biome[i]]++;
    if (waterType[i] !== WaterType.None) {
      water++;
      if ((tileFlags[i] & TileFlag.FrozenWater) !== 0) frozen++;
    }
    if ((tileFlags[i] & TileFlag.Lava) !== 0) lava++;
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

/**
 * Post-generation validation check ensuring world consistency & safe spawn pad.
 */
function validateGeneratedWorld(world: WorldData): void {
  const sx = Math.floor(world.spawn.tileX);
  const sy = Math.floor(world.spawn.tileY);
  const sIdx = sy * world.size + sx;
  if (world.waterType[sIdx] !== WaterType.None || (world.tileFlags[sIdx] & TileFlag.Lava) !== 0) {
    throw new Error('WORLD_VALIDATION_SPAWN_INVALID');
  }
}

/**
 * Full deterministic asynchronous 1024 x 1024 V3 procedural world generator.
 * Yields between heavy passes so mobile browsers stay responsive with zero UI stalls.
 */
export async function generateLegacyWorldAsync(
  seedInput?: string,
  onProgress?: GenerationStageCallback,
  abortSignal?: { cancelled: boolean }
): Promise<WorldData> {
  const tStart = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const size = WORLD_CONFIG.WORLD_SIZE;
  const n = size * size;
  const seedManager = new SeedManager(seedInput);

  const report = async (stage: string, pct: number) => {
    onProgress?.(stage, pct);
    await yieldToBrowser();
    if (abortSignal?.cancelled) {
      throw new Error('WORLD_GEN_CANCELLED');
    }
  };

  await report('Forming continents & ranges', 8);

  // --- Stage 1: Multi-Scale Geographical Foundation (Valleys, Hills, Ranges, Passes, Plateaus & Smooth Volcanoes) ---
  const eCfg = WORLD_CONFIG.ELEVATION;
  const elevContinent = new SeededNoise2D(seedManager.getStreamSeed('elev_continent'));
  const elevWarpX = new SeededNoise2D(seedManager.getStreamSeed('elev_warp_x'));
  const elevWarpY = new SeededNoise2D(seedManager.getStreamSeed('elev_warp_y'));
  const elevValley = new SeededNoise2D(seedManager.getStreamSeed('elev_valley'));
  const elevHill = new SeededNoise2D(seedManager.getStreamSeed('elev_hill'));
  const elevRidge = new SeededNoise2D(seedManager.getStreamSeed('elev_ridge'));
  const elevPass = new SeededNoise2D(seedManager.getStreamSeed('elev_pass'));
  const elevPlateau = new SeededNoise2D(seedManager.getStreamSeed('elev_plateau'));
  const elevDetail = new SeededNoise2D(seedManager.getStreamSeed('elev_detail'));
  const volcanicCenters = createVolcanicCenters(size, seedManager);

  const elevation = new Float32Array(n);
  const volcanicHeat = new Uint8Array(n);

  for (let y = 0; y < size; y++) {
    const row = y * size;
    const nyEdge = (y / (size - 1)) * 2 - 1;
    for (let x = 0; x < size; x++) {
      const idx = row + x;
      const nxEdge = (x / (size - 1)) * 2 - 1;
      const [wx, wy] = elevWarpX.warp(x, y, elevWarpY, eCfg.warpFreq, eCfg.warpAmp);

      const cont = elevContinent.fbm(wx, wy, {
        frequency: eCfg.continentFreq,
        octaves: eCfg.continentOctaves,
        persistence: eCfg.continentPersistence,
        lacunarity: eCfg.continentLacunarity,
      });
      const valleyField = elevValley.fbm(wx * 0.85, wy * 0.85, {
        frequency: eCfg.valleyFreq,
        octaves: 3,
        persistence: 0.5,
      });
      const hills = elevHill.fbm(x, y, {
        frequency: eCfg.hillFreq,
        octaves: eCfg.hillOctaves,
        persistence: 0.46,
        lacunarity: 2.0,
      });
      const ridges = elevRidge.ridged(wx * 0.88, wy * 0.88, {
        frequency: eCfg.ridgeFreq,
        octaves: eCfg.ridgeOctaves,
        persistence: 0.48,
        lacunarity: 2.05,
      });
      const passCorridor = elevPass.ridged(wx * 0.65 + 41, wy * 0.65 - 19, {
        frequency: eCfg.passFreq,
        octaves: 2,
        persistence: 0.5,
      });
      const plateauNoise = elevPlateau.fbm(wx * 0.72, wy * 0.72, {
        frequency: eCfg.plateauFreq,
        octaves: 2,
        persistence: 0.5,
      });
      const detail =
        elevDetail.noise2D(x * eCfg.detailFreq, y * eCfg.detailFreq) * 0.5 + 0.5;

      // Connected mountain chains modulated by natural lower mountain passes & broad valleys
      const ridgeBelt = smoothstep(0.45, 0.78, cont);
      const passReduction = smoothstep(0.66, 0.90, passCorridor) * 0.55;
      const mountainGain = ridges * ridgeBelt * (1 - passReduction) * 0.30;

      // Gently sloped highland plateaus (smoothstep ramp avoids abrupt wall cliffs)
      const terracePlateau =
        smoothstep(0.56, 0.73, plateauNoise) * smoothstep(0.42, 0.68, cont) * 0.13;

      // Broad lowland valleys & depressed river corridors outside high peaks
      const valleyDip = smoothstep(0.54, 0.82, valleyField) * (1 - ridgeBelt * 0.75) * 0.095;

      let e =
        cont * 0.55 +
        hills * 0.19 +
        mountainGain +
        terracePlateau -
        valleyDip +
        detail * eCfg.detailAmp;

      // Smoothly blended volcanic cones with gradual radial outer slopes, high caldera rims & crater basins
      let vHeat = 0;
      for (let c = 0; c < volcanicCenters.length; c++) {
        const vc = volcanicCenters[c];
        const dx = x - vc.tileX;
        const dy = y - vc.tileY;
        const dist = Math.hypot(dx, dy);
        if (dist < vc.radius) {
          const wob = (detail - 0.5) * 4.2;
          const effDist = Math.max(0, dist + wob);
          const distNorm = Math.min(1, effDist / vc.radius);
          const craterRimNorm = Math.min(0.42, (vc.craterRadius * 1.35) / vc.radius);

          // Seamless blend factor = 0 at outer boundary vc.radius -> 1 toward upper cone/rim
          const skirtBlend = smoothstep(1.0, 0.24, distNorm);

          let volcProfile: number;
          if (distNorm <= craterRimNorm) {
            // Inside rim: smooth descent from elevated rim crest into crater basin
            const tIn = distNorm / craterRimNorm;
            const rimElev = 0.88;
            const bowlElev = 0.58;
            volcProfile = lerp(bowlElev, rimElev, smoothstep(0.15, 1.0, tIn));
          } else {
            // Outer slope: graceful concave volcanic cone slope rising toward crater rim
            const tOut = 1 - (distNorm - craterRimNorm) / Math.max(1e-4, 1 - craterRimNorm);
            volcProfile = lerp(e, 0.88, Math.pow(Math.max(0, tOut), 1.45));
          }

          e = lerp(e, Math.max(e, volcProfile), skirtBlend);
          if (distNorm <= craterRimNorm) {
            // Allow crater depression to dip cleanly inside already-high terrain
            e = lerp(e, volcProfile, smoothstep(craterRimNorm * 1.05, craterRimNorm * 0.4, distNorm));
          }

          const heatU = Math.max(0, 1 - distNorm);
          vHeat = Math.max(vHeat, Math.pow(heatU, 1.15));
        }
      }
      volcanicHeat[idx] = Math.round(clamp01(vHeat) * 255);

      const edgeDist = Math.max(Math.abs(nxEdge), Math.abs(nyEdge));
      if (edgeDist > 0.90) {
        const taper = smoothstep(0.90, 1.0, edgeDist);
        e -= taper * 0.16;
      }

      elevation[idx] = e;
    }
    if (y === 512) {
      await report('Sculpting mountains & plateaus', 18);
    }
  }

  normalizeFieldPercentile(elevation, 0.015, 0.988);

  const elevTier = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    elevTier[i] = elevationToTier(elevation[i]);
  }

  await report('Generating climate & rainshadows', 28);

  // --- Stage 2: Regional Climate, Latitude Gradient & Orographic Moisture ---
  const tCfg = WORLD_CONFIG.TEMPERATURE;
  const mCfg = WORLD_CONFIG.MOISTURE;

  const tempReg = new SeededNoise2D(seedManager.getStreamSeed('temp_regional'));
  const tempWarpX = new SeededNoise2D(seedManager.getStreamSeed('temp_warp_x'));
  const tempWarpY = new SeededNoise2D(seedManager.getStreamSeed('temp_warp_y'));
  const tempLocal = new SeededNoise2D(seedManager.getStreamSeed('temp_local'));

  const moistReg = new SeededNoise2D(seedManager.getStreamSeed('moist_regional'));
  const moistWarpX = new SeededNoise2D(seedManager.getStreamSeed('moist_warp_x'));
  const moistWarpY = new SeededNoise2D(seedManager.getStreamSeed('moist_warp_y'));
  const moistMed = new SeededNoise2D(seedManager.getStreamSeed('moist_medium'));
  const moistLocal = new SeededNoise2D(seedManager.getStreamSeed('moist_local'));

  const axisRng = seedManager.createStream('climate_axis');
  const tempAngle = axisRng() * Math.PI * 2;
  const tCos = Math.cos(tempAngle);
  const tSin = Math.sin(tempAngle);

  // Prevailing wind direction for simple orographic rainshadow effects
  const windAngle = axisRng() * Math.PI * 2;
  const windDx = Math.round(Math.cos(windAngle) * 14);
  const windDy = Math.round(Math.sin(windAngle) * 14);

  const temperature = new Float32Array(n);
  const moisture = new Float32Array(n);
  const invSize = 1 / size;

  for (let y = 0; y < size; y++) {
    const row = y * size;
    const ny = y * invSize - 0.5;
    for (let x = 0; x < size; x++) {
      const idx = row + x;
      const nx = x * invSize - 0.5;

      const [twx, twy] = tempWarpX.warp(x, y, tempWarpY, tCfg.warpFreq, tCfg.warpAmp);
      const tRegional = tempReg.fbm(twx, twy, {
        frequency: tCfg.regionalFreq,
        octaves: tCfg.regionalOctaves,
        persistence: tCfg.regionalPersistence,
        lacunarity: tCfg.regionalLacunarity,
      });
      const tLocal =
        tempLocal.noise2D(x * tCfg.localFreq, y * tCfg.localFreq) * tCfg.localAmp;
      const latBand = clamp01(0.5 + (nx * tCos + ny * tSin) * 1.12);
      temperature[idx] =
        tRegional * (1 - tCfg.latitudeStrength) + latBand * tCfg.latitudeStrength + tLocal;

      const [mwx, mwy] = moistWarpX.warp(x, y, moistWarpY, mCfg.warpFreq, mCfg.warpAmp);
      const mRegional = moistReg.fbm(mwx, mwy, {
        frequency: mCfg.regionalFreq,
        octaves: mCfg.regionalOctaves,
        persistence: mCfg.regionalPersistence,
        lacunarity: mCfg.regionalLacunarity,
      });
      const mMed = moistMed.fbm(x, y, {
        frequency: mCfg.mediumFreq,
        octaves: 3,
        persistence: 0.5,
      });
      const mLoc =
        moistLocal.noise2D(x * mCfg.localFreq, y * mCfg.localFreq) * mCfg.localAmp;

      // Windward slopes collect moisture; leeward side behind high peaks gets drier rainshadow
      const upX = Math.max(0, Math.min(size - 1, x - windDx));
      const upY = Math.max(0, Math.min(size - 1, y - windDy));
      const upElev = elevation[upY * size + upX];
      const orographic = (elevation[idx] - upElev) * mCfg.orographicGain;

      moisture[idx] = mRegional * 0.78 + mMed * mCfg.mediumAmp + mLoc + orographic;
    }
    if (y === 512) {
      await report('Balancing climate zones', 38);
    }
  }

  normalizeFieldPercentile(temperature, 0.02, 0.98);
  normalizeFieldPercentile(moisture, 0.02, 0.98);

  // Altitude cooling + volcanic geothermal warming
  for (let i = 0; i < n; i++) {
    const e = elevation[i];
    if (e > tCfg.elevationCoolingStart) {
      const cool = (e - tCfg.elevationCoolingStart) * tCfg.elevationCoolingRate;
      temperature[i] = clamp01(temperature[i] - cool);
    }
    const vh = volcanicHeat[i] / 255;
    if (vh > 0.15) {
      temperature[i] = clamp01(temperature[i] + vh * 0.45);
      moisture[i] = clamp01(moisture[i] - vh * 0.25);
    }
  }

  await report('Filling drainage basins', 48);

  // --- Stage 3: Priority-Flood Depression Filling ---
  const filledElevation = fillDepressionsPriorityFlood(elevation, size);

  await report('Carving rivers, lakes & waterfalls', 62);

  // --- Stage 4: Connected Hydrology + Volcanic Lava + Frozen Water ---
  const hydro = generateHydrology(
    elevation,
    filledElevation,
    moisture,
    temperature,
    volcanicHeat,
    elevTier,
    size,
    seedManager
  );

  const tileFlags = new Uint8Array(n);
  generateVolcanicLava(
    size,
    volcanicCenters,
    elevation,
    elevTier,
    hydro.waterType,
    hydro.waterfallMask,
    tileFlags,
    seedManager
  );

  applyFrozenWaterFlags(
    size,
    temperature,
    elevTier,
    hydro.waterType,
    hydro.waterfallMask,
    tileFlags
  );

  await report('Classifying 9 biomes & transitions', 74);

  // --- Stage 5: 9-Biome Classification + Border Blending ---
  const biome = new Uint8Array(n);
  const secondaryBiome = new Uint8Array(n);
  const secondaryBlend = new Uint8Array(n);
  classifyWorldBiomes(
    size,
    elevation,
    temperature,
    moisture,
    volcanicHeat,
    seedManager,
    biome,
    secondaryBiome,
    secondaryBlend
  );

  await report('Carving mountain passes, trails & landmarks', 85);

  // --- Stage 6: Natural Paths, Mountain Trails, Passes & Landmarks ---
  const pathResult = generatePathsClearingsAndLandmarks(
    size,
    elevation,
    elevTier,
    biome,
    hydro.waterType,
    hydro.waterfallMask,
    tileFlags,
    volcanicCenters,
    seedManager
  );

  // --- Stage 6b: Enforce smooth natural elevation transitions across biomes, shorelines & trails ---
  const finalWaterfallTiles = enforceNaturalElevationTransitions(
    size,
    elevTier,
    hydro.waterType,
    hydro.waterfallMask,
    tileFlags,
    volcanicCenters
  );

  // Sync landmark elevTier after slope smoothing
  for (let i = 0; i < pathResult.landmarks.length; i++) {
    const lm = pathResult.landmarks[i];
    lm.elevTier = elevTier[lm.tileY * size + lm.tileX];
  }

  await report('Seeding ecosystems & validating world', 94);

  // --- Stage 7: Vegetation Density & Autumn Grove Fields ---
  const vCfg = WORLD_CONFIG.VEGETATION;
  const densNoise = new SeededNoise2D(seedManager.getStreamSeed('veg_density'));
  const microDensNoise = new SeededNoise2D(seedManager.getStreamSeed('veg_micro'));
  const autumnNoise = new SeededNoise2D(seedManager.getStreamSeed('veg_autumn'));

  const vegDensity = new Uint8Array(n);
  const autumnField = new Uint8Array(n);
  for (let y = 0; y < size; y++) {
    const row = y * size;
    for (let x = 0; x < size; x++) {
      const idx = row + x;
      const macro = densNoise.fbm(x, y, {
        frequency: vCfg.densityFreq,
        octaves: vCfg.densityOctaves,
        persistence: 0.55,
      });
      const micro =
        microDensNoise.noise2D(x * vCfg.microDensityFreq, y * vCfg.microDensityFreq) * 0.5 + 0.5;
      const combined = smoothstep(0.16, 0.84, macro * 0.78 + micro * 0.22);
      vegDensity[idx] = Math.round(combined * 255);

      const aut = autumnNoise.fbm(x, y, {
        frequency: vCfg.autumnPatchFreq,
        octaves: 3,
        persistence: 0.5,
      });
      autumnField[idx] = Math.round(aut * 255);
    }
  }

  // --- Stage 8: Validated Spawn & Final Verification ---
  const spawn = findValidForestSpawn(
    size,
    elevation,
    elevTier,
    biome,
    secondaryBlend,
    hydro.waterType,
    tileFlags,
    vegDensity,
    seedManager
  );

  // Clear immediate 5x5 around spawn of any accidental lava/obstruction flag
  const sx = Math.floor(spawn.tileX);
  const sy = Math.floor(spawn.tileY);
  for (let dy = -2; dy <= 2; dy++) {
    for (let dx = -2; dx <= 2; dx++) {
      const pIdx = (sy + dy) * size + (sx + dx);
      tileFlags[pIdx] = (tileFlags[pIdx] & ~TileFlag.Lava) | TileFlag.Clearing;
    }
  }

  const stats = computeStats(
    biome,
    hydro.waterType,
    tileFlags,
    hydro.riverTiles,
    hydro.lakeTiles,
    hydro.pondTiles,
    finalWaterfallTiles,
    pathResult.pathTiles,
    pathResult.landmarks.length
  );

  const tEnd = typeof performance !== 'undefined' ? performance.now() : Date.now();

  const world: WorldData = {
    seed: seedManager.seedString,
    rootSeed: seedManager.rootSeed,
    worldGenVersion: 3,
    size,
    chunkSize: WORLD_CONFIG.CHUNK_SIZE,
    chunksPerSide: WORLD_CONFIG.CHUNKS_PER_SIDE,
    elevation,
    elevTier,
    temperature,
    moisture,
    volcanicHeat,
    biome,
    secondaryBiome,
    secondaryBlend,
    tileFlags,
    waterType: hydro.waterType,
    waterDepth: hydro.waterDepth,
    waterfallMask: hydro.waterfallMask,
    flowAccum: hydro.flowAccum,
    flowDir: hydro.flowDir,
    vegDensity,
    autumnField,
    landmarks: pathResult.landmarks,
    spawn,
    generationMs: Math.round(tEnd - tStart),
    stats,
  };

  validateGeneratedWorld(world);
  onProgress?.('World ready', 100);
  return world;
}
