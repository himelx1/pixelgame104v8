import { WorldGenV6Config } from '../../config/worldGenV6Config';
import { WORLD_CONFIG } from '../../config/worldConfig';
import {
  clamp01,
  normalizeFieldPercentile,
  SeededNoise2D,
  SeededPerlin2D,
  SeededWorley2D,
  smoothstep,
} from '../../math/Noise';
import {
  SeedManager,
  V6_STREAMS,
  V6MacroArchetype,
} from '../../math/SeedManager';
import { BiomeId, LandformKind, TileFlag, WaterType } from '../types';

export interface V6ClimateBiomeResult {
  readonly temperature: Float32Array;
  readonly moisture: Float32Array;
  readonly biome: Uint8Array;
  readonly secondaryBiome: Uint8Array;
  readonly secondaryBlend: Uint8Array;
  readonly fragmentationPct: number;
  readonly debugRasters: {
    readonly temperature: Uint8Array;
    readonly moisture: Uint8Array;
    readonly biome: Uint8Array;
  };
}

const BIOME_COUNT = 9;

export function generateV6ClimateAndBiomes(
  size: number,
  elevation: Float32Array,
  slopeMap: Float32Array,
  landformMap: Uint8Array,
  volcanicHeat: Uint8Array,
  waterType: Uint8Array,
  waterDistMap: Uint8Array,
  tileFlags: Uint8Array,
  seedManager: SeedManager,
  cfg: WorldGenV6Config,
  archetype: V6MacroArchetype
): V6ClimateBiomeResult {
  const n = size * size;
  const temperature = new Float32Array(n);
  const moisture = new Float32Array(n);
  const biome = new Uint8Array(n);
  const secondaryBiome = new Uint8Array(n);
  const secondaryBlend = new Uint8Array(n);

  const climRng = seedManager.createStream(V6_STREAMS.CLIMATE);
  const tempAngle = climRng() * Math.PI * 2;
  const tCos = Math.cos(tempAngle);
  const tSin = Math.sin(tempAngle);
  const windAngle = climRng() * Math.PI * 2;
  const windDx = Math.round(Math.cos(windAngle) * 14);
  const windDy = Math.round(Math.sin(windAngle) * 14);

  const tempPerlin = new SeededPerlin2D(seedManager.getStreamSeed(`${V6_STREAMS.CLIMATE}_t_perlin`));
  const tempWarpX = new SeededNoise2D(seedManager.getStreamSeed(`${V6_STREAMS.CLIMATE}_t_wx`));
  const tempWarpY = new SeededNoise2D(seedManager.getStreamSeed(`${V6_STREAMS.CLIMATE}_t_wy`));

  const moistSimplex = new SeededNoise2D(seedManager.getStreamSeed(`${V6_STREAMS.CLIMATE}_m_simplex`));
  const moistWarpX = new SeededNoise2D(seedManager.getStreamSeed(`${V6_STREAMS.CLIMATE}_m_wx`));
  const moistWarpY = new SeededNoise2D(seedManager.getStreamSeed(`${V6_STREAMS.CLIMATE}_m_wy`));
  const moistLocal = new SeededNoise2D(seedManager.getStreamSeed(`${V6_STREAMS.CLIMATE}_m_loc`));

  const invSize = 1 / size;
  const biomeFreqScale = 1 / Math.max(0.45, cfg.climate.biomeSize);

  // Evaluate smooth low-frequency macro climate fields (wavelengths 200-500 tiles) on a coarse 4x4 grid + bilinear interp
  const STEP = 4;
  const gDim = Math.floor(size / STEP) + 1; // 257
  const gN = gDim * gDim;
  const gTemp = new Float32Array(gN);
  const gMoist = new Float32Array(gN);
  const gGrove = new Float32Array(gN);
  const gMeadow = new Float32Array(gN);
  const gProvHash = new Float32Array(gN);

  const biomeWorley = new SeededWorley2D(seedManager.getStreamSeed(`${V6_STREAMS.BIOMES}_provinces`), 0.85);
  const bWarpX = new SeededNoise2D(seedManager.getStreamSeed(`${V6_STREAMS.BIOMES}_wx`));
  const bWarpY = new SeededNoise2D(seedManager.getStreamSeed(`${V6_STREAMS.BIOMES}_wy`));
  const groveNoise = new SeededNoise2D(seedManager.getStreamSeed(`${V6_STREAMS.BIOMES}_grove`));
  const meadowNoise = new SeededNoise2D(seedManager.getStreamSeed(`${V6_STREAMS.BIOMES}_meadow`));
  const provFreq = 0.0026 * biomeFreqScale;

  for (let gy = 0; gy < gDim; gy++) {
    const wy = Math.min(size - 1, gy * STEP);
    const ny = wy * invSize - 0.5;
    const gRow = gy * gDim;
    for (let gx = 0; gx < gDim; gx++) {
      const wx = Math.min(size - 1, gx * STEP);
      const nx = wx * invSize - 0.5;
      const gIdx = gRow + gx;

      const [twx, twy] = tempWarpX.warp(wx, wy, tempWarpY, 0.0024 * biomeFreqScale, 68);
      const tReg = tempPerlin.fbm(twx, twy, {
        frequency: 0.0019 * biomeFreqScale,
        octaves: 3,
        persistence: 0.5,
      });
      const latBand = clamp01(0.52 + (nx * tCos + ny * tSin) * 0.96);
      gTemp[gIdx] = tReg * 0.64 + latBand * 0.36 + archetype.tempGlobalShift;

      const [mwx, mwy] = moistWarpX.warp(wx, wy, moistWarpY, 0.0028 * biomeFreqScale, 72);
      const mReg = moistSimplex.fbm(mwx, mwy, {
        frequency: 0.0021 * biomeFreqScale,
        octaves: 3,
        persistence: 0.52,
      });
      gMoist[gIdx] = mReg * 0.88 + archetype.moistGlobalShift;

      gGrove[gIdx] = groveNoise.fbm(wx, wy, { frequency: 0.0056 * biomeFreqScale, octaves: 3 });
      gMeadow[gIdx] = meadowNoise.fbm(wx, wy, { frequency: 0.0050 * biomeFreqScale, octaves: 3 });

      const [bwx, bwy] = bWarpX.warp(wx, wy, bWarpY, 0.004 * biomeFreqScale, 42);
      const prov = biomeWorley.sample(bwx, bwy, provFreq);
      gProvHash[gIdx] = ((prov.cellId >>> 8) & 255) / 255;
    }
  }

  for (let y = 0; y < size; y++) {
    const row = y * size;
    const gy0 = y >> 2;
    const gy1 = gy0 + 1;
    const fy = (y & 3) * 0.25;
    const invFy = 1 - fy;
    const gRow0 = gy0 * gDim;
    const gRow1 = gy1 * gDim;

    for (let x = 0; x < size; x++) {
      const idx = row + x;
      const gx0 = x >> 2;
      const gx1 = gx0 + 1;
      const fx = (x & 3) * 0.25;
      const w00 = (1 - fx) * invFy;
      const w10 = fx * invFy;
      const w01 = (1 - fx) * fy;
      const w11 = fx * fy;

      const i00 = gRow0 + gx0;
      const i10 = gRow0 + gx1;
      const i01 = gRow1 + gx0;
      const i11 = gRow1 + gx1;

      temperature[idx] = gTemp[i00] * w00 + gTemp[i10] * w10 + gTemp[i01] * w01 + gTemp[i11] * w11;

      const mReg = gMoist[i00] * w00 + gMoist[i10] * w10 + gMoist[i01] * w01 + gMoist[i11] * w11;
      const mLoc = moistLocal.noise2D(x * 0.024, y * 0.024) * 0.05;

      const upX = Math.max(0, Math.min(size - 1, x - windDx));
      const upY = Math.max(0, Math.min(size - 1, y - windDy));
      const orographic = (elevation[idx] - elevation[upY * size + upX]) * 0.16;

      moisture[idx] = mReg + mLoc + orographic;
    }
  }

  normalizeFieldPercentile(temperature, 0.02, 0.98);
  normalizeFieldPercentile(moisture, 0.02, 0.98);

  // Realistic altitude cooling (focused on highlands/mountains), water humidity, & geothermal warmth
  const maxWaterRad = 13;
  for (let i = 0; i < n; i++) {
    const e = elevation[i];
    if (e > 0.58) {
      temperature[i] = clamp01(temperature[i] - (e - 0.58) * 0.78);
    }

    const wd = waterDistMap[i];
    if (wd > 0 && wd <= maxWaterRad) {
      const f = 1 - wd / (maxWaterRad + 1);
      moisture[i] = clamp01(moisture[i] + f * f * 0.28);
    } else if (waterType[i] !== WaterType.None) {
      moisture[i] = clamp01(moisture[i] + 0.22);
    }

    const vh = volcanicHeat[i] / 255;
    if (vh > 0.15) {
      temperature[i] = clamp01(temperature[i] + vh * 0.48);
      moisture[i] = clamp01(moisture[i] - vh * 0.24);
    }
  }

  const scores = new Float32Array(BIOME_COUNT);
  const spread = cfg.climate.biomeDistributionSpread;

  for (let y = 0; y < size; y++) {
    const row = y * size;
    const gy0 = y >> 2;
    const gy1 = gy0 + 1;
    const fy = (y & 3) * 0.25;
    const invFy = 1 - fy;
    const gRow0 = gy0 * gDim;
    const gRow1 = gy1 * gDim;

    for (let x = 0; x < size; x++) {
      const idx = row + x;
      const gx0 = x >> 2;
      const gx1 = gx0 + 1;
      const fx = (x & 3) * 0.25;
      const w00 = (1 - fx) * invFy;
      const w10 = fx * invFy;
      const w01 = (1 - fx) * fy;
      const w11 = fx * fy;
      const i00 = gRow0 + gx0;
      const i10 = gRow0 + gx1;
      const i01 = gRow1 + gx0;
      const i11 = gRow1 + gx1;

      const provHash = gProvHash[i00];
      const grovePocket = gGrove[i00] * w00 + gGrove[i10] * w10 + gGrove[i01] * w01 + gGrove[i11] * w11;
      const meadowPocket = gMeadow[i00] * w00 + gMeadow[i10] * w10 + gMeadow[i01] * w01 + gMeadow[i11] * w11;
      const jit = bWarpX.noise2D(x * 0.032, y * 0.032) * 0.024;

      const t = clamp01(temperature[idx] + jit * 0.5);
      const m = clamp01(moisture[idx] - jit * 0.5);
      const e = elevation[idx];
      const sl = slopeMap[idx];
      const lf = landformMap[idx] as LandformKind;
      const vh = volcanicHeat[idx] / 255;

      const hasLava = (tileFlags[idx] & TileFlag.Lava) !== 0;

      // 0. Volcanic
      const volcScore =
        (hasLava ? 2.5 : smoothstep(0.45, 0.72, vh) * (0.8 + 0.3 * smoothstep(0.32, 0.85, e))) *
        1.65 *
        archetype.biomeBias[BiomeId.Volcanic];

      // 1. Snowy Mountains (polar cold zones & high alpine mountain peaks)
      const tempCold = 1 - smoothstep(0.09, 0.20, t);
      const alpineCold = smoothstep(0.75, 0.90, e) * (1 - smoothstep(0.42, 0.64, t));
      const snowScore =
        clamp01(Math.max(tempCold, alpineCold)) *
        (1 - volcScore * 0.85) *
        1.08 *
        archetype.biomeBias[BiomeId.SnowyMountains];

      // 2. Rocky Highlands (boosted by Mountains, Plateaus & Steep Slopes)
      const platOrMtnBonus = lf === 5 || lf === 6 ? 1.25 : 0.85;
      const highRock =
        smoothstep(0.56, 0.74, e) *
        (1 - smoothstep(0.82, 0.95, e)) *
        (0.45 + 0.55 * (1 - m));
      const slopeRock = smoothstep(0.020, 0.050, sl) * smoothstep(0.34, 0.62, e);
      const rockyScore =
        clamp01(Math.max(highRock, slopeRock) * platOrMtnBonus) *
        (1 - snowScore * 0.78) *
        (1 - volcScore * 0.85) *
        1.04 *
        archetype.biomeBias[BiomeId.RockyHighlands];

      // 3. Desert (warm arid provinces & dunes)
      const dryness = 1 - smoothstep(0.28, 0.48, m);
      const warmth = smoothstep(0.36, 0.56, t);
      const notAlpine = 1 - smoothstep(0.66, 0.84, e);
      const desertScore =
        clamp01(dryness * warmth * notAlpine * (0.88 + (provHash < 0.3 ? 0.26 * spread : 0))) *
        (1 - snowScore * 0.9) *
        (1 - volcScore * 0.7) *
        1.22 *
        archetype.biomeBias[BiomeId.Desert];

      // 4. Swamp (lowland basins & valleys with high humidity)
      const lowBasin = 1 - smoothstep(0.24, 0.42, e);
      const wetSwamp = smoothstep(0.56, 0.76, m);
      const swampTemp = smoothstep(0.24, 0.42, t) * (1 - smoothstep(0.75, 0.92, t));
      const swampScore =
        clamp01(lowBasin * wetSwamp * swampTemp * (lf === 3 || lf === 1 ? 1.15 : 0.9)) *
        (1 - volcScore * 0.9) *
        1.15 *
        archetype.biomeBias[BiomeId.Swamp];

      // 5. Jungle (warm & humid tropical lowlands/foothills)
      const hotJng = smoothstep(0.50, 0.72, t);
      const humJng = smoothstep(0.52, 0.74, m);
      const jngElev = 1 - smoothstep(0.60, 0.78, e);
      const jungleScore =
        clamp01(hotJng * humJng * jngElev * (0.88 + (provHash > 0.7 ? 0.26 * spread : 0))) *
        (1 - swampScore * 0.62) *
        (1 - volcScore * 0.85) *
        1.22 *
        archetype.biomeBias[BiomeId.Jungle];

      // Habitable temperate core
      const midT = smoothstep(0.20, 0.36, t) * (1 - smoothstep(0.66, 0.86, t));
      const midM = smoothstep(0.30, 0.46, m);
      const habE = 1 - smoothstep(0.66, 0.84, e);
      const baseHab = clamp01(
        Math.max(0.22, midT * midM * habE) *
          (1 - snowScore * 0.84) *
          (1 - desertScore * 0.82) *
          (1 - jungleScore * 0.76) *
          (1 - swampScore * 0.76) *
          (1 - rockyScore * 0.70) *
          (1 - volcScore * 0.90)
      );

      // 6. Fruit Grove (sunny fertile midland groves & flat valley terraces)
      const groveFit =
        smoothstep(0.33, 0.54, t) *
        smoothstep(0.36, 0.60, m) *
        (1 - smoothstep(0.52, 0.70, e));
      const fruitScore =
        baseHab *
        (0.45 + 0.55 * groveFit) *
        smoothstep(0.46, 0.66, grovePocket) *
        1.44 *
        archetype.biomeBias[BiomeId.FruitGrove];

      // 7. Meadow (boosted directly by flatlands and valley floors!)
      const flatBoost = lf === 2 ? 1.38 : lf === 3 ? 1.18 : 1 - smoothstep(0.012, 0.036, sl);
      const meadowScore =
        baseHab *
        clamp01(0.44 + 0.56 * flatBoost) *
        smoothstep(0.35, 0.70, meadowPocket) *
        1.14 *
        archetype.biomeBias[BiomeId.Meadow];

      // 8. Forest (dependable lush woodland anchor)
      const forestScore =
        baseHab *
        (0.62 + 0.38 * m) *
        (1 - fruitScore * 0.24) *
        1.06 *
        archetype.biomeBias[BiomeId.Forest];

      scores[BiomeId.Forest] = forestScore;
      scores[BiomeId.Desert] = desertScore;
      scores[BiomeId.SnowyMountains] = snowScore;
      scores[BiomeId.Meadow] = meadowScore;
      scores[BiomeId.FruitGrove] = fruitScore;
      scores[BiomeId.Jungle] = jungleScore;
      scores[BiomeId.Swamp] = swampScore;
      scores[BiomeId.RockyHighlands] = rockyScore;
      scores[BiomeId.Volcanic] = volcScore;

      let bestId = 0;
      let bestS = scores[0];
      let secId = 1;
      let secS = -1;
      for (let b = 1; b < BIOME_COUNT; b++) {
        const s = scores[b];
        if (s > bestS) {
          secId = bestId;
          secS = bestS;
          bestId = b;
          bestS = s;
        } else if (s > secS) {
          secId = b;
          secS = s;
        }
      }

      biome[idx] = bestId;
      secondaryBiome[idx] = secId;
      const p = WORLD_CONFIG.BIOME.blendSharpness;
      const w1 = Math.pow(Math.max(1e-4, bestS), p);
      const w2 = Math.pow(Math.max(1e-4, secS), p);
      const blend = secS > 0.04 ? clamp01(w2 / (w1 + w2)) : 0;
      secondaryBlend[idx] = Math.min(127, Math.round(blend * 255));
    }
  }

  // Markov / Random-Field Majority Smoothing Pass: eliminates isolated 1-tile noise speckles
  const scratch = new Uint8Array(n);
  const counts = new Uint8Array(BIOME_COUNT);
  for (let pass = 0; pass < cfg.climate.markovSmoothingPasses; pass++) {
    scratch.set(biome);
    for (let y = 1; y < size - 1; y++) {
      const row = y * size;
      for (let x = 1; x < size - 1; x++) {
        const idx = row + x;
        if ((tileFlags[idx] & TileFlag.Lava) !== 0 || volcanicHeat[idx] > 135) continue;
        const cur = scratch[idx];

        counts.fill(0);
        counts[scratch[idx - 1]]++;
        counts[scratch[idx + 1]]++;
        counts[scratch[idx - size]]++;
        counts[scratch[idx + size]]++;
        counts[scratch[idx - size - 1]]++;
        counts[scratch[idx - size + 1]]++;
        counts[scratch[idx + size - 1]]++;
        counts[scratch[idx + size + 1]]++;

        if (counts[cur] <= 1) {
          let maxC = 0;
          let maxB = cur;
          for (let b = 0; b < BIOME_COUNT; b++) {
            if (counts[b] > maxC) {
              maxC = counts[b];
              maxB = b;
            }
          }
          if (maxC >= 4) {
            biome[idx] = maxB;
            secondaryBiome[idx] = cur;
          }
        }
      }
    }
  }

  // Compute biome fragmentation metric (% of tiles with <2 matching 4-neighbors)
  let fragmentedCount = 0;
  for (let y = 1; y < size - 1; y++) {
    const row = y * size;
    for (let x = 1; x < size - 1; x++) {
      const idx = row + x;
      const b = biome[idx];
      let same = 0;
      if (biome[idx - 1] === b) same++;
      if (biome[idx + 1] === b) same++;
      if (biome[idx - size] === b) same++;
      if (biome[idx + size] === b) same++;
      if (same < 2) fragmentedCount++;
    }
  }
  const fragmentationPct = Math.round((fragmentedCount / n) * 10000) / 100;

  // Build 256x256 debug rasters
  const dDim = 256;
  const dN = dDim * dDim;
  const rTemp = new Uint8Array(dN);
  const rMoist = new Uint8Array(dN);
  const rBiome = new Uint8Array(dN);

  for (let dy = 0; dy < dDim; dy++) {
    const gy = dy * 4;
    const row = gy * size;
    const dRow = dy * dDim;
    for (let dx = 0; dx < dDim; dx++) {
      const idx = row + dx * 4;
      const dIdx = dRow + dx;
      rTemp[dIdx] = Math.round(temperature[idx] * 255);
      rMoist[dIdx] = Math.round(moisture[idx] * 255);
      rBiome[dIdx] = biome[idx];
    }
  }

  return {
    temperature,
    moisture,
    biome,
    secondaryBiome,
    secondaryBlend,
    fragmentationPct,
    debugRasters: {
      temperature: rTemp,
      moisture: rMoist,
      biome: rBiome,
    },
  };
}
