import { WorldGenV6Config } from '../../config/worldGenV6Config';
import { WORLD_CONFIG } from '../../config/worldConfig';
import {
  clamp01,
  lerp,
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
import { FlatlandSubtype, LandformKind } from '../types';

export interface V6VolcanicCenter {
  readonly tileX: number;
  readonly tileY: number;
  readonly radius: number;
  readonly craterRadius: number;
}

export interface V6TerrainResult {
  readonly elevation: Float32Array;
  readonly elevTier: Uint8Array;
  readonly slopeMap: Float32Array;
  readonly landformMap: Uint8Array;
  readonly flatlandMask: Uint8Array;
  readonly flatlandType: Uint8Array;
  readonly volcanicHeat: Uint8Array;
  readonly volcanicCenters: readonly V6VolcanicCenter[];
  readonly debugRasters: {
    readonly landmass: Uint8Array;
    readonly continental: Uint8Array;
    readonly regional: Uint8Array;
    readonly slope: Uint8Array;
    readonly flatland: Uint8Array;
    readonly mountain: Uint8Array;
    readonly valley: Uint8Array;
    readonly plateau: Uint8Array;
    readonly volcanic: Uint8Array;
  };
}

/**
 * Convert normalized [0..1] V6 continuous elevation to discrete isometric tier [0..12].
 * Tuned so Tier 2 aligns cleanly with the strict single GLOBAL_MAIN_WATER_TIER while
 * leaving ample gentle lowlands (T2-3), hills/plateaus (T4-7), and mountain crests (T8-12).
 */
export function elevationToTierV6(e: number): number {
  if (e < 0.12) return 0;
  if (e < 0.20) return 1;
  if (e < 0.30) return 2;
  if (e < 0.39) return 3;
  if (e < 0.48) return 4;
  if (e < 0.57) return 5;
  if (e < 0.65) return 6;
  if (e < 0.73) return 7;
  if (e < 0.80) return 8;
  if (e < 0.86) return 9;
  if (e < 0.91) return 10;
  if (e < 0.955) return 11;
  return 12;
}

function createV6VolcanicCenters(
  size: number,
  seedManager: SeedManager,
  archetype: V6MacroArchetype
): V6VolcanicCenter[] {
  const rng = seedManager.createStream(`${V6_STREAMS.VOLCANOES}_sites`);
  const centers: V6VolcanicCenter[] = [];
  const half = size * 0.5;
  const target = archetype.volcanoCount;

  for (let attempt = 0; attempt < 320 && centers.length < target; attempt++) {
    const angle = rng() * Math.PI * 2;
    const dist = size * (0.21 + rng() * 0.21);
    const tx = Math.round(half + Math.cos(angle) * dist);
    const ty = Math.round(half + Math.sin(angle) * dist);
    if (tx < 110 || tx >= size - 110 || ty < 110 || ty >= size - 110) continue;

    let tooClose = false;
    for (let i = 0; i < centers.length; i++) {
      const dx = centers[i].tileX - tx;
      const dy = centers[i].tileY - ty;
      if (dx * dx + dy * dy < 235 * 235) {
        tooClose = true;
        break;
      }
    }
    if (tooClose) continue;

    centers.push({
      tileX: tx,
      tileY: ty,
      radius: 50 + rng() * 28,
      craterRadius: 4.5 + rng() * 3.8,
    });
  }

  return centers;
}

/**
 * Deterministic Thermal Erosion: smooths over-steepened slopes above a talus repose
 * angle, creating realistic rocky scree fans around mountains and stepped plateau edges.
 */
function runThermalErosion(
  elevation: Float32Array,
  size: number,
  iterations: number,
  talus: number,
  rate: number
): void {
  const scratch = new Float32Array(elevation.length);
  const dx4 = [1, -1, 0, 0];
  const dy4 = [0, 0, 1, -1];

  for (let iter = 0; iter < iterations; iter++) {
    scratch.set(elevation);
    for (let y = 1; y < size - 1; y++) {
      const row = y * size;
      for (let x = 1; x < size - 1; x++) {
        const idx = row + x;
        const h = elevation[idx];
        let maxDiff = 0;
        let totalExcess = 0;
        const diffs = [0, 0, 0, 0];

        for (let d = 0; d < 4; d++) {
          const nIdx = (y + dy4[d]) * size + (x + dx4[d]);
          const diff = h - elevation[nIdx];
          if (diff > talus) {
            diffs[d] = diff - talus;
            totalExcess += diffs[d];
            if (diff > maxDiff) maxDiff = diff;
          }
        }

        if (totalExcess > 0) {
          const move = rate * (maxDiff - talus);
          scratch[idx] -= move;
          const invExcess = move / totalExcess;
          for (let d = 0; d < 4; d++) {
            if (diffs[d] > 0) {
              const nIdx = (y + dy4[d]) * size + (x + dx4[d]);
              scratch[nIdx] += diffs[d] * invExcess;
            }
          }
        }
      }
    }
    elevation.set(scratch);
  }
}

/**
 * Fast Deterministic Hydraulic Droplet Erosion over 1024x1024 terrain.
 * Simulates raindrop transport down gradients, carving realistic gullies on ridges
 * and depositing sediment gently across foothills and valley basins.
 */
function runHydraulicErosion(
  elevation: Float32Array,
  flatlandMask: Uint8Array,
  size: number,
  iterations: number,
  seedManager: SeedManager
): void {
  const rng = seedManager.createStream(V6_STREAMS.EROSION);
  const maxSteps = 26;
  const inertia = 0.25;
  const minSlope = 0.0025;
  const capacityMult = 3.2;
  const erodeRate = 0.22;
  const depositRate = 0.28;
  const evapRate = 0.04;
  const gravity = 4.0;

  for (let i = 0; i < iterations; i++) {
    let px = 8 + rng() * (size - 16);
    let py = 8 + rng() * (size - 16);
    let dirX = 0;
    let dirY = 0;
    let speed = 1.0;
    let water = 1.0;
    let sediment = 0.0;

    for (let step = 0; step < maxSteps; step++) {
      const x0 = Math.floor(px);
      const y0 = Math.floor(py);
      if (x0 < 2 || x0 >= size - 3 || y0 < 2 || y0 >= size - 3) break;

      const fx = px - x0;
      const fy = py - y0;
      const idx00 = y0 * size + x0;
      const h00 = elevation[idx00];
      const h10 = elevation[idx00 + 1];
      const h01 = elevation[idx00 + size];
      const h11 = elevation[idx00 + size + 1];

      // Don't gouge designated flatlands strongly
      const flatProtection = 1 - (flatlandMask[idx00] / 255) * 0.85;

      const gradX = (h10 - h00) * (1 - fy) + (h11 - h01) * fy;
      const gradY = (h01 - h00) * (1 - fx) + (h11 - h10) * fx;
      const curH =
        h00 * (1 - fx) * (1 - fy) +
        h10 * fx * (1 - fy) +
        h01 * (1 - fx) * fy +
        h11 * fx * fy;

      dirX = dirX * inertia - gradX * (1 - inertia);
      dirY = dirY * inertia - gradY * (1 - inertia);
      const len = Math.hypot(dirX, dirY);
      if (len < 1e-6) {
        const ang = rng() * Math.PI * 2;
        dirX = Math.cos(ang);
        dirY = Math.sin(ang);
      } else {
        dirX /= len;
        dirY /= len;
      }

      const nx = px + dirX;
      const ny = py + dirY;
      const nx0 = Math.floor(nx);
      const ny0 = Math.floor(ny);
      if (nx0 < 2 || nx0 >= size - 3 || ny0 < 2 || ny0 >= size - 3) break;

      const nfx = nx - nx0;
      const nfy = ny - ny0;
      const nIdx = ny0 * size + nx0;
      const newH =
        elevation[nIdx] * (1 - nfx) * (1 - nfy) +
        elevation[nIdx + 1] * nfx * (1 - nfy) +
        elevation[nIdx + size] * (1 - nfx) * nfy +
        elevation[nIdx + size + 1] * nfx * nfy;

      const deltaH = newH - curH;
      const capacity = Math.max(-deltaH, minSlope) * speed * water * capacityMult;

      if (sediment > capacity || deltaH > 0) {
        const deposit =
          deltaH > 0
            ? Math.min(deltaH, sediment)
            : (sediment - capacity) * depositRate;
        sediment -= deposit;
        const d00 = deposit * (1 - fx) * (1 - fy);
        const d10 = deposit * fx * (1 - fy);
        const d01 = deposit * (1 - fx) * fy;
        const d11 = deposit * fx * fy;
        elevation[idx00] += d00;
        elevation[idx00 + 1] += d10;
        elevation[idx00 + size] += d01;
        elevation[idx00 + size + 1] += d11;
      } else {
        const erode = Math.min((capacity - sediment) * erodeRate * flatProtection, -deltaH * 0.7 + 0.002);
        sediment += erode;
        const e00 = erode * (1 - fx) * (1 - fy);
        const e10 = erode * fx * (1 - fy);
        const e01 = erode * (1 - fx) * fy;
        const e11 = erode * fx * fy;
        elevation[idx00] -= e00;
        elevation[idx00 + 1] -= e10;
        elevation[idx00 + size] -= e01;
        elevation[idx00 + size + 1] -= e11;
      }

      speed = Math.sqrt(Math.max(0.05, speed * speed + Math.max(-deltaH, 0) * gravity));
      water *= 1 - evapRate;
      px = nx;
      py = ny;
    }
  }
}

/**
 * Compute continuous slope field ( central finite differences magnitude ) across 1024x1024 grid.
 */
export function computeSlopeField(elevation: Float32Array, size: number, outSlope: Float32Array): void {
  for (let y = 0; y < size; y++) {
    const row = y * size;
    const yUp = y > 0 ? y - 1 : 0;
    const yDn = y < size - 1 ? y + 1 : size - 1;
    for (let x = 0; x < size; x++) {
      const xL = x > 0 ? x - 1 : 0;
      const xR = x < size - 1 ? x + 1 : size - 1;
      const dx = (elevation[row + xR] - elevation[row + xL]) * 0.5;
      const dy = (elevation[yDn * size + x] - elevation[yUp * size + x]) * 0.5;
      outSlope[row + x] = Math.hypot(dx, dy);
    }
  }
}

/**
 * Generate the complete 5-layer V6 terrain model, landforms, 7 flatland archetypes,
 * mountain ranges & passes, plateaus, valleys, volcanic cones, erosion, and 256x256 debug rasters.
 */
export function generateV6Terrain(
  size: number,
  seedManager: SeedManager,
  cfg: WorldGenV6Config,
  archetype: V6MacroArchetype
): V6TerrainResult {
  const n = size * size;
  const elevation = new Float32Array(n);
  const slopeMap = new Float32Array(n);
  const landformMap = new Uint8Array(n);
  const flatlandMask = new Uint8Array(n);
  const flatlandType = new Uint8Array(n);
  const volcanicHeat = new Uint8Array(n);

  const dDim = 256;
  const dStep = size / dDim; // 4
  const dN = dDim * dDim;
  const rLandmass = new Uint8Array(dN);
  const rContinental = new Uint8Array(dN);
  const rRegional = new Uint8Array(dN);
  const rSlope = new Uint8Array(dN);
  const rFlatland = new Uint8Array(dN);
  const rMountain = new Uint8Array(dN);
  const rValley = new Uint8Array(dN);
  const rPlateau = new Uint8Array(dN);
  const rVolcanic = new Uint8Array(dN);

  // Independent noise generators per terrain stream (no coupling to foliage/resources)
  const contPerlin = new SeededPerlin2D(seedManager.getStreamSeed(`${V6_STREAMS.LANDMASS}_perlin`));
  const contSimplex = new SeededNoise2D(seedManager.getStreamSeed(`${V6_STREAMS.LANDMASS}_simplex`));
  const contWarpX = new SeededNoise2D(seedManager.getStreamSeed(`${V6_STREAMS.LANDMASS}_wx`));
  const contWarpY = new SeededNoise2D(seedManager.getStreamSeed(`${V6_STREAMS.LANDMASS}_wy`));
  const tectonicWorley = new SeededWorley2D(seedManager.getStreamSeed(`${V6_STREAMS.TERRAIN}_plates`), 0.85);

  const mtnRidge = new SeededNoise2D(seedManager.getStreamSeed(`${V6_STREAMS.MOUNTAINS}_ridge`));
  const mtnPass = new SeededNoise2D(seedManager.getStreamSeed(`${V6_STREAMS.MOUNTAINS}_pass`));
  const mtnWarpX = new SeededNoise2D(seedManager.getStreamSeed(`${V6_STREAMS.MOUNTAINS}_wx`));
  const mtnWarpY = new SeededNoise2D(seedManager.getStreamSeed(`${V6_STREAMS.MOUNTAINS}_wy`));

  const flatMacro = new SeededPerlin2D(seedManager.getStreamSeed(`${V6_STREAMS.FLATLANDS}_macro`));
  const flatPatch = new SeededNoise2D(seedManager.getStreamSeed(`${V6_STREAMS.FLATLANDS}_patch`));
  const valleyNoise = new SeededNoise2D(seedManager.getStreamSeed(`${V6_STREAMS.TERRAIN}_valley`));
  const plateauNoise = new SeededWorley2D(seedManager.getStreamSeed(`${V6_STREAMS.TERRAIN}_plateau`), 0.72);
  const hillNoise = new SeededNoise2D(seedManager.getStreamSeed(`${V6_STREAMS.TERRAIN}_hills`));
  const surfaceNoise = new SeededPerlin2D(seedManager.getStreamSeed(`${V6_STREAMS.TERRAIN}_surface`));
  const detailNoise = new SeededNoise2D(seedManager.getStreamSeed(`${V6_STREAMS.TERRAIN}_detail`));

  const volcanicCenters = createV6VolcanicCenters(size, seedManager, archetype);

  const half = size * 0.5;
  const invSize = 1 / (size - 1);
  const cosC = Math.cos(archetype.continentAngle);
  const sinC = Math.sin(archetype.continentAngle);

  const tCfg = cfg.terrain;
  const mtnFreqScale = tCfg.mountainFrequency * archetype.mountainFreqMult;
  const hillFreq = 0.0088 * tCfg.hillFrequency;
  const flatFreq = 0.0036 * tCfg.flatlandFrequency / tCfg.flatlandSize;
  const plateauFreq = 0.0046 * tCfg.plateauFrequency;
  const valleyFreq = 0.0034 * tCfg.valleyFrequency;

  // Auxiliary full-res temp buffers for raster capture & landform classification
  const mountainBuf = new Float32Array(n);
  const valleyBuf = new Float32Array(n);
  const plateauBuf = new Float32Array(n);

  for (let y = 0; y < size; y++) {
    const row = y * size;
    const nyNorm = y * invSize * 2 - 1;
    const dyCenter = y - half;
    const isDebugRow = (y & 3) === 0;
    const dRow = (y >> 2) * dDim;

    for (let x = 0; x < size; x++) {
      const idx = row + x;
      const nxNorm = x * invSize * 2 - 1;
      const dxCenter = x - half;

      // === LAYER 1: CONTINENTAL GEOGRAPHY ===
      const [cwx, cwy] = contWarpX.warp(x, y, contWarpY, 0.0021, 78);
      const perlinMacro = contPerlin.fbm(cwx, cwy, {
        frequency: 0.0018,
        octaves: 4,
        persistence: 0.5,
      });
      const simplexMacro = contSimplex.fbm(cwx * 0.9, cwy * 0.9, {
        frequency: 0.0024,
        octaves: 3,
        persistence: 0.52,
      });
      const plateSample = tectonicWorley.sample(cwx, cwy, 0.0034);
      const plateInterior = smoothstep(0.05, 0.42, plateSample.edgeDist);

      // Rotated anisotropic distance from continental core
      const rx = (dxCenter * cosC + dyCenter * sinC) / half;
      const ry = (-dxCenter * sinC + dyCenter * cosC) / (half * archetype.continentAspect);
      const radialEllip = Math.hypot(rx, ry);

      let macroMask = 0.65;
      switch (archetype.landmassStyle) {
        case 'continental_heartland':
          macroMask = 1 - smoothstep(0.58, 1.06, radialEllip);
          break;
        case 'twin_subcontinents': {
          const lobeA = Math.hypot((rx - 0.36) * 1.3, ry * 1.15);
          const lobeB = Math.hypot((rx + 0.36) * 1.3, ry * 1.15);
          macroMask = Math.max(1 - smoothstep(0.36, 0.85, lobeA), 1 - smoothstep(0.36, 0.85, lobeB));
          break;
        }
        case 'highland_crescent': {
          const arcDist = Math.abs(radialEllip - 0.48);
          const crescentGap = smoothstep(-0.3, 0.7, rx * 0.8 + ry * 0.5);
          macroMask = clamp01((1 - smoothstep(0.24, 0.58, arcDist)) * (0.55 + 0.45 * crescentGap));
          break;
        }
        case 'archipelago_basin':
          macroMask = clamp01(0.45 + 0.55 * (1 - smoothstep(0.65, 1.08, radialEllip)) - (1 - plateInterior) * 0.25);
          break;
        case 'inland_sea_ring': {
          const innerSea = 1 - smoothstep(0.14, 0.34, radialEllip);
          const outerLand = 1 - smoothstep(0.62, 1.05, radialEllip);
          macroMask = clamp01(outerLand - innerSea * archetype.inlandSeaStrength);
          break;
        }
      }

      const rawContNoise = perlinMacro * 0.58 + simplexMacro * 0.42;
      const edgeTaper = smoothstep(0.86, 1.0, Math.max(Math.abs(nxNorm), Math.abs(nyNorm)));
      const continentalVal = clamp01(
        rawContNoise * 0.62 + macroMask * 0.38 + plateInterior * 0.08 + archetype.seaLevelBias - edgeTaper * 0.38
      );
      const landmassWeight = smoothstep(0.24, 0.56, continentalVal);

      // === LAYER 2: REGIONAL GEOGRAPHY (MOUNTAIN CHAINS, PLATEAUS, VALLEYS) ===
      const [mwx, mwy] = mtnWarpX.warp(x, y, mtnWarpY, 0.0026 * mtnFreqScale, 68 / tCfg.mountainSize);
      const ridgedBase = mtnRidge.ridged(mwx, mwy, {
        frequency: 0.0040 * mtnFreqScale / tCfg.mountainSize,
        octaves: 4,
        persistence: 0.48,
        lacunarity: 2.06,
      });
      const passSaddle = mtnPass.ridged(mwx * 0.72 + 53, mwy * 0.72 - 31, {
        frequency: 0.0068 * mtnFreqScale,
        octaves: 2,
        persistence: 0.5,
      });

      // Seed-varied directional Mountain Range Corridors
      let rangeInfluence = 0;
      for (let r = 0; r < archetype.mountainRanges.length; r++) {
        const axis = archetype.mountainRanges[r];
        const adx = x - axis.cx;
        const ady = y - axis.cy;
        const along = adx * axis.dirX + ady * axis.dirY;
        const perpRaw = -adx * axis.dirY + ady * axis.dirX;
        const spineWobble = Math.sin(along * axis.curveFreq) * axis.curveAmp;
        const perp = Math.abs(perpRaw - spineWobble);

        const lenMask = 1 - smoothstep(axis.length * 0.55, axis.length * 1.15, Math.abs(along));
        const widMask = 1 - smoothstep(axis.width * 0.3, axis.width * (1.25 * tCfg.mountainSize), perp);
        const rStr = lenMask * widMask * axis.amplitude;
        if (rStr > rangeInfluence) rangeInfluence = rStr;
      }

      const passCut = smoothstep(0.62, 0.90, passSaddle) * 0.56;
      const tectonicLift = smoothstep(0.16, 0.46, continentalVal) * 0.35 + rangeInfluence * 0.85;
      const mountainStrength = clamp01(
        ridgedBase * tectonicLift * (1 - passCut) * landmassWeight * tCfg.mountainHeight * archetype.mountainHeightMult
      );
      mountainBuf[idx] = mountainStrength;

      // Valleys: broad continuous drainage troughs winding between ridges & plateaus
      const valleyField = valleyNoise.fbm(cwx * 0.88, cwy * 0.88, {
        frequency: valleyFreq,
        octaves: 3,
        persistence: 0.5,
      });
      const ridgeChannel = 1 - Math.abs(valleyNoise.noise2D(cwx * 0.0029, cwy * 0.0029));
      const valleyStrength = clamp01(
        (smoothstep(0.50, 0.82, valleyField) * 0.55 + smoothstep(0.58, 0.95, ridgeChannel) * 0.45) *
          (1 - mountainStrength * 0.88) *
          landmassWeight *
          archetype.valleyBias
      );
      valleyBuf[idx] = valleyStrength;

      // Plateaus: stepped Worley mesa zones with crisp rims and flat interiors
      const pCell = plateauNoise.sample(cwx + 120, cwy - 80, plateauFreq);
      const pCellHash = (pCell.cellId & 255) / 255;
      const isPlateauSite = pCellHash > 0.62 && landmassWeight > 0.45;
      let plateauStrength = 0;
      if (isPlateauSite) {
        const edgeRamp = smoothstep(0.06, 0.24, pCell.edgeDist);
        plateauStrength = clamp01(edgeRamp * (1 - mountainStrength * 0.6) * archetype.plateauBias);
      }
      plateauBuf[idx] = plateauStrength;

      const regionalVal =
        mountainStrength * 0.42 +
        plateauStrength * 0.16 -
        valleyStrength * 0.14;

      // === LAYER 3: LANDFORMS & 7 EXPLICIT FLATLAND TYPES ===
      const hills = hillNoise.fbm(x, y, {
        frequency: hillFreq,
        octaves: 3,
        persistence: 0.48,
      });

      const flatRawA = flatMacro.fbm(x, y, { frequency: flatFreq, octaves: 3, persistence: 0.5 });
      const flatRawB = flatPatch.fbm(x + 210, y - 130, { frequency: flatFreq * 1.9, octaves: 2, persistence: 0.5 });
      const isSteepMountain = mountainStrength > 0.34;

      let flatStrength = 0;
      let fSubtype: FlatlandSubtype = 0;

      if (!isSteepMountain && landmassWeight > 0.28) {
        if (plateauStrength > 0.52) {
          flatStrength = smoothstep(0.52, 0.84, plateauStrength);
          fSubtype = 5; // Elevated Flat Plateau
        } else if (valleyStrength > 0.46) {
          flatStrength = smoothstep(0.46, 0.78, valleyStrength) * 0.85;
          fSubtype = 7; // Flat Valley Floor
        } else {
          const combinedFlat = flatRawA * 0.64 + flatRawB * 0.36;
          const threshold = clamp01(0.56 - (tCfg.flatlandFrequency - 1) * 0.12 - (archetype.flatlandBias - 1) * 0.08);
          if (combinedFlat > threshold) {
            flatStrength = smoothstep(threshold, threshold + 0.18, combinedFlat) * (1 - mountainStrength * 1.8);
            if (continentalVal < 0.44) {
              fSubtype = 4; // Lowland Riverine Flats
            } else if (hills > 0.62) {
              fSubtype = 6; // Inter-Hill Foothill Flats
            } else if (flatRawB > 0.64) {
              fSubtype = 3; // Forest Clearing Flats
            } else if (flatRawA > 0.68) {
              fSubtype = 1; // Open Plains
            } else {
              fSubtype = 2; // Grassland Flats
            }
          }
        }
      }

      flatStrength = clamp01(flatStrength);
      flatlandMask[idx] = Math.round(flatStrength * 255);
      flatlandType[idx] = flatStrength > 0.15 ? fSubtype : 0;

      // Hills suppressed gracefully inside active flatlands & flat valley floors
      const hillContrib = hills * (1 - flatStrength * 0.86) * (0.45 + 0.55 * landmassWeight);
      const landformVal = hillContrib * 0.22 - valleyStrength * 0.06;

      // === LAYER 4: SURFACE VARIATION (5–15%, suppressed inside flatlands) ===
      const surfaceVal = surfaceNoise.fbm(x, y, { frequency: 0.017, octaves: 2, persistence: 0.5 });
      const surfaceContrib = (surfaceVal - 0.5) * 0.09 * (1 - flatStrength * 0.82);

      // === LAYER 5: FINE DETAIL (1–5%, suppressed strongly on flatlands so flats walk cleanly) ===
      const detailVal = detailNoise.noise2D(x * 0.042, y * 0.042) * 0.5 + 0.5;
      const detailContrib = (detailVal - 0.5) * 0.028 * (1 - flatStrength * 0.94);

      let e =
        continentalVal * tCfg.continentalWeight +
        regionalVal * tCfg.regionalWeight +
        landformVal * tCfg.landformWeight +
        surfaceContrib +
        detailContrib;

      // Flatten explicit flatlands smoothly toward local target shelf elevation
      if (flatStrength > 0.05) {
        const shelfTarget =
          fSubtype === 5
            ? lerp(e, 0.62, 0.72) // Elevated flat plateau bench
            : fSubtype === 4 || fSubtype === 7
              ? lerp(e, 0.33, 0.70) // Lowland / alluvial valley floor near water level
              : lerp(e, clamp01(continentalVal * 0.68 + 0.08), 0.65);
        e = lerp(e, shelfTarget, flatStrength * 0.78);
      }

      // === VOLCANIC CONE OVERLAY ===
      let vHeat = 0;
      for (let c = 0; c < volcanicCenters.length; c++) {
        const vc = volcanicCenters[c];
        const vx = x - vc.tileX;
        const vy = y - vc.tileY;
        const dist = Math.hypot(vx, vy);
        if (dist < vc.radius) {
          const wob = (detailVal - 0.5) * 4.5;
          const effDist = Math.max(0, dist + wob);
          const distNorm = Math.min(1, effDist / vc.radius);
          const rimNorm = Math.min(0.42, (vc.craterRadius * 1.35) / vc.radius);
          const skirtBlend = smoothstep(1.0, 0.22, distNorm);

          let volcProf: number;
          if (distNorm <= rimNorm) {
            const tIn = distNorm / rimNorm;
            volcProf = lerp(0.56, 0.90, smoothstep(0.14, 1.0, tIn));
          } else {
            const tOut = 1 - (distNorm - rimNorm) / Math.max(1e-4, 1 - rimNorm);
            volcProf = lerp(e, 0.90, Math.pow(Math.max(0, tOut), 1.42));
          }

          e = lerp(e, Math.max(e, volcProf), skirtBlend);
          if (distNorm <= rimNorm) {
            e = lerp(e, volcProf, smoothstep(rimNorm * 1.05, rimNorm * 0.35, distNorm));
          }
          const hU = Math.max(0, 1 - distNorm);
          vHeat = Math.max(vHeat, Math.pow(hU, 1.15));
        }
      }
      volcanicHeat[idx] = Math.round(clamp01(vHeat) * 255);

      elevation[idx] = e;

      if (isDebugRow && (x & 3) === 0) {
        const dIdx = dRow + (x >> 2);
        rLandmass[dIdx] = Math.round(landmassWeight * 255);
        rContinental[dIdx] = Math.round(continentalVal * 255);
        rRegional[dIdx] = Math.round(clamp01(regionalVal * 1.6 + 0.3) * 255);
        rFlatland[dIdx] = flatlandMask[idx];
        rMountain[dIdx] = Math.round(mountainStrength * 255);
        rValley[dIdx] = Math.round(valleyStrength * 255);
        rPlateau[dIdx] = Math.round(plateauStrength * 255);
        rVolcanic[dIdx] = volcanicHeat[idx];
      }
    }
  }

  // Deterministic Hydraulic & Thermal Erosion shaping valleys, gullies & foothills
  normalizeFieldPercentile(elevation, 0.015, 0.985);
  runHydraulicErosion(elevation, flatlandMask, size, tCfg.hydraulicIterations, seedManager);
  runThermalErosion(elevation, size, tCfg.thermalIterations, 0.026, 0.35);
  normalizeFieldPercentile(elevation, 0.015, 0.988);

  // Re-stabilize flatland floor coherence softly after global normalization
  const tmpCopy = new Float32Array(n);
  tmpCopy.set(elevation);
  for (let y = 2; y < size - 2; y++) {
    const row = y * size;
    for (let x = 2; x < size - 2; x++) {
      const idx = row + x;
      const fm = flatlandMask[idx] / 255;
      if (fm < 0.25) continue;
      const avg =
        (tmpCopy[idx] +
          tmpCopy[idx - 1] +
          tmpCopy[idx + 1] +
          tmpCopy[idx - size] +
          tmpCopy[idx + size]) *
        0.2;
      elevation[idx] = lerp(tmpCopy[idx], avg, fm * 0.72);
    }
  }

  computeSlopeField(elevation, size, slopeMap);

  const elevTier = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    const e = elevation[i];
    elevTier[i] = elevationToTierV6(e);

    // Assign categorical LandformKind for downstream biome/geology/vegetation rules
    let lf: LandformKind = 1; // Lowland
    if (volcanicHeat[i] > 115) lf = 7; // Volcanic
    else if (e < 0.20) lf = 0; // Ocean / Deep Basin
    else if (mountainBuf[i] > 0.30 || elevTier[i] >= 8) lf = 6; // Mountain
    else if (plateauBuf[i] > 0.48 && elevTier[i] >= 4) lf = 5; // Plateau
    else if (flatlandMask[i] >= 90) lf = 2; // Flatland
    else if (valleyBuf[i] > 0.48) lf = 3; // Valley
    else if (elevTier[i] >= 4 || slopeMap[i] > 0.018) lf = 4; // Hill
    landformMap[i] = lf;

    if ((i % size & 3) === 0 && (((i / size) | 0) & 3) === 0) {
      const dIdx = ((i / size) >> 2) * dDim + ((i % size) >> 2);
      rSlope[dIdx] = Math.round(clamp01(slopeMap[i] * 24) * 255);
    }
  }

  return {
    elevation,
    elevTier,
    slopeMap,
    landformMap,
    flatlandMask,
    flatlandType,
    volcanicHeat,
    volcanicCenters,
    debugRasters: {
      landmass: rLandmass,
      continental: rContinental,
      regional: rRegional,
      slope: rSlope,
      flatland: rFlatland,
      mountain: rMountain,
      valley: rValley,
      plateau: rPlateau,
      volcanic: rVolcanic,
    },
  };
}
