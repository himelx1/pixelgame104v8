import { WorldGenV6Config } from '../../config/worldGenV6Config';
import { WORLD_CONFIG } from '../../config/worldConfig';
import {
  clamp01,
  computeDistanceTransform2D,
  connectedComponents2D,
  SeededNoise2D,
} from '../../math/Noise';
import {
  hashCoordsFloat,
  SeedManager,
  V6_STREAMS,
  V6MacroArchetype,
} from '../../math/SeedManager';
import { TileFlag, WaterDepth, WaterType } from '../types';
import { V6VolcanicCenter } from './TerrainEngine';

const D8_DX = new Int8Array([1, 1, 0, -1, -1, -1, 0, 1]);
const D8_DY = new Int8Array([0, 1, 1, 1, 0, -1, -1, -1]);
const D8_INV_DIST = new Float32Array([
  1,
  Math.SQRT1_2,
  1,
  Math.SQRT1_2,
  1,
  Math.SQRT1_2,
  1,
  Math.SQRT1_2,
]);

class FlatMinHeap {
  private keys: Float32Array;
  private vals: Int32Array;
  public size = 0;

  constructor(capacity: number) {
    this.keys = new Float32Array(capacity);
    this.vals = new Int32Array(capacity);
  }

  public push(key: number, val: number): void {
    let i = this.size++;
    if (i >= this.keys.length) {
      const nextCap = Math.floor(this.keys.length * 1.6) + 1024;
      const nk = new Float32Array(nextCap);
      const nv = new Int32Array(nextCap);
      nk.set(this.keys);
      nv.set(this.vals);
      this.keys = nk;
      this.vals = nv;
    }
    const keys = this.keys;
    const vals = this.vals;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (keys[p] <= key) break;
      keys[i] = keys[p];
      vals[i] = vals[p];
      i = p;
    }
    keys[i] = key;
    vals[i] = val;
  }

  public popVal(): number {
    const out = this.vals[0];
    const n = --this.size;
    if (n > 0) {
      const key = this.keys[n];
      const val = this.vals[n];
      const keys = this.keys;
      const vals = this.vals;
      let i = 0;
      const half = n >> 1;
      while (i < half) {
        let c = (i << 1) + 1;
        const r = c + 1;
        if (r < n && keys[r] < keys[c]) c = r;
        if (key <= keys[c]) break;
        keys[i] = keys[c];
        vals[i] = vals[c];
        i = c;
      }
      keys[i] = key;
      vals[i] = val;
    }
    return out;
  }
}

export interface V6HydrologyResult {
  readonly waterType: Uint8Array;
  readonly waterDepth: Uint8Array;
  readonly waterfallMask: Uint8Array;
  readonly flowAccum: Uint16Array;
  readonly flowDir: Int8Array;
  readonly waterDistMap: Uint8Array;
  readonly riverTiles: number;
  readonly lakeTiles: number;
  readonly pondTiles: number;
  readonly isolatedPondCount: number;
  readonly mainWaterViolationsRepaired: number;
  readonly pondViolationsRemoved: number;
  readonly debugRasters: {
    readonly mainWater: Uint8Array;
    readonly isolatedPond: Uint8Array;
    readonly waterConnectivity: Uint8Array;
  };
}

/**
 * Barnes Priority-Flood depression filling for pit-free drainage routing.
 */
export function fillDepressionsPriorityFloodV6(
  elevation: Float32Array,
  size: number
): Float32Array {
  const n = size * size;
  const filled = new Float32Array(n);
  const visited = new Uint8Array(n);
  const heap = new FlatMinHeap(Math.floor(n * 0.16));
  const EPS = 1.2e-5;

  for (let x = 0; x < size; x++) {
    const top = x;
    const bot = (size - 1) * size + x;
    filled[top] = elevation[top];
    visited[top] = 1;
    heap.push(filled[top], top);

    filled[bot] = elevation[bot];
    visited[bot] = 1;
    heap.push(filled[bot], bot);
  }
  for (let y = 1; y < size - 1; y++) {
    const left = y * size;
    const right = y * size + (size - 1);
    filled[left] = elevation[left];
    visited[left] = 1;
    heap.push(filled[left], left);

    filled[right] = elevation[right];
    visited[right] = 1;
    heap.push(filled[right], right);
  }

  const pitQueue = new Int32Array(n);
  let pitHead = 0;
  let pitTail = 0;

  while (heap.size > 0 || pitHead < pitTail) {
    const idx = pitHead < pitTail ? pitQueue[pitHead++] : heap.popVal();
    const cx = idx % size;
    const cy = (idx - cx) / size;
    const cElev = filled[idx];

    for (let d = 0; d < 8; d++) {
      const nx = cx + D8_DX[d];
      const ny = cy + D8_DY[d];
      if (nx < 0 || nx >= size || ny < 0 || ny >= size) continue;
      const nIdx = ny * size + nx;
      if (visited[nIdx]) continue;
      visited[nIdx] = 1;

      const raw = elevation[nIdx];
      const minNext = cElev + EPS;
      if (raw <= minNext) {
        filled[nIdx] = minNext;
        pitQueue[pitTail++] = nIdx;
      } else {
        filled[nIdx] = raw;
        heap.push(raw, nIdx);
      }
    }
  }

  return filled;
}

/**
 * V6 Strict Global-Water-Level Hydrology Generator:
 * - ALL main water (rivers, lakes, lowland basins) sits at ONE uniform global elevation tier
 *   (cfg.globalMainWaterTier, default Tier 2) with waterfallMask forced to 0.
 * - Terrain banks adjacent to main water are cooperatively beveled so rivers flow cleanly
 *   through natural valleys without sudden sheer cliffs or stepped river drops.
 * - Small isolated ponds (12..45 tiles) may exist at higher terrain/flatland elevations ONLY
 *   when 100% enclosed, internally flat at a single tier, and disconnected from main water
 *   by a strict dry buffer verified via Connected-Component Analysis.
 */
export function generateV6Hydrology(
  elevation: Float32Array,
  filledElevation: Float32Array,
  slopeMap: Float32Array,
  flatlandMask: Uint8Array,
  volcanicHeat: Uint8Array,
  elevTier: Uint8Array,
  size: number,
  seedManager: SeedManager,
  cfg: WorldGenV6Config,
  archetype: V6MacroArchetype
): V6HydrologyResult {
  const n = size * size;
  const GLOBAL_WATER_TIER = cfg.globalMainWaterTier;
  const hCfg = cfg.hydrology;
  const waterSeed = seedManager.getStreamSeed(V6_STREAMS.WATER);
  const shoreNoise = new SeededNoise2D(seedManager.getStreamSeed(`${V6_STREAMS.WATER}_shore`));

  const waterType = new Uint8Array(n);
  const waterDepth = new Uint8Array(n);
  const waterfallMask = new Uint8Array(n); // Strictly 0 across V6 main-water global level
  const flowDir = new Int8Array(n);
  flowDir.fill(-1);

  // 1. D8 steepest-descent flow direction on filled elevation
  const inDegree = new Uint8Array(n);
  for (let y = 1; y < size - 1; y++) {
    const row = y * size;
    for (let x = 1; x < size - 1; x++) {
      const idx = row + x;
      const e0 = filledElevation[idx];
      let bestSlope = 0;
      let bestDir = -1;

      for (let d = 0; d < 8; d++) {
        const nIdx = (y + D8_DY[d]) * size + (x + D8_DX[d]);
        const drop = e0 - filledElevation[nIdx];
        if (drop > 0) {
          const slope = drop * D8_INV_DIST[d];
          const tieBias = hashCoordsFloat(waterSeed, x, y, d) * 1e-7;
          if (slope + tieBias > bestSlope) {
            bestSlope = slope + tieBias;
            bestDir = d;
          }
        }
      }

      flowDir[idx] = bestDir;
      if (bestDir !== -1) {
        const tIdx = (y + D8_DY[bestDir]) * size + (x + D8_DX[bestDir]);
        inDegree[tIdx]++;
      }
    }
  }

  // 2. Topological Kahn BFS D8 Flow Accumulation
  const accum = new Uint32Array(n);
  accum.fill(1);
  const queue = new Int32Array(n);
  let qHead = 0;
  let qTail = 0;
  for (let i = 0; i < n; i++) {
    if (inDegree[i] === 0) queue[qTail++] = i;
  }
  while (qHead < qTail) {
    const idx = queue[qHead++];
    const d = flowDir[idx];
    if (d === -1) continue;
    const x = idx % size;
    const y = (idx - x) / size;
    const tIdx = (y + D8_DY[d]) * size + (x + D8_DX[d]);
    accum[tIdx] += accum[idx];
    if (--inDegree[tIdx] === 0) queue[qTail++] = tIdx;
  }

  // 3. Basin Lakes & Sea-level Flooded Lowlands (all locked to GLOBAL_WATER_TIER)
  const lakeThresh =
    0.205 + (hCfg.lakeFrequency - 1) * 0.028 + (archetype.lakeCoverageMult - 1) * 0.022;
  const rawLakeMask = new Uint8Array(n);
  for (let y = 3; y < size - 3; y++) {
    const row = y * size;
    for (let x = 3; x < size - 3; x++) {
      const idx = row + x;
      if (volcanicHeat[idx] > 105) continue;
      const e = elevation[idx];
      const dep = filledElevation[idx] - e;
      const jit = (shoreNoise.noise2D(x * 0.048, y * 0.048) + 0.15) * 0.018;

      const lowBasin = e + jit < lakeThresh;
      const shallowValleyLake = dep > 0.022 && e < 0.34;
      if (lowBasin || shallowValleyLake) {
        rawLakeMask[idx] = 1;
      }
    }
  }

  const seenLake = new Uint8Array(n);
  const compBuf = queue;
  for (let i = 0; i < n; i++) {
    if (!rawLakeMask[i] || seenLake[i]) continue;
    let cHead = 0;
    let cTail = 0;
    seenLake[i] = 1;
    compBuf[cTail++] = i;

    while (cHead < cTail) {
      const cur = compBuf[cHead++];
      const cx = cur % size;
      const cy = (cur - cx) / size;
      if (cx > 1 && rawLakeMask[cur - 1] && !seenLake[cur - 1]) {
        seenLake[cur - 1] = 1;
        compBuf[cTail++] = cur - 1;
      }
      if (cx < size - 2 && rawLakeMask[cur + 1] && !seenLake[cur + 1]) {
        seenLake[cur + 1] = 1;
        compBuf[cTail++] = cur + 1;
      }
      if (cy > 1 && rawLakeMask[cur - size] && !seenLake[cur - size]) {
        seenLake[cur - size] = 1;
        compBuf[cTail++] = cur - size;
      }
      if (cy < size - 2 && rawLakeMask[cur + size] && !seenLake[cur + size]) {
        seenLake[cur + size] = 1;
        compBuf[cTail++] = cur + size;
      }
    }

    if (cTail >= 36) {
      for (let k = 0; k < cTail; k++) {
        const tileIdx = compBuf[k];
        waterType[tileIdx] = WaterType.Lake;
        elevTier[tileIdx] = GLOBAL_WATER_TIER;
      }
    }
  }

  // 4. Connected Lowland/Valley Rivers locked strictly to GLOBAL_MAIN_WATER_TIER
  // Headwaters start along lowland/foothill valleys (elevTier <= GLOBAL_WATER_TIER + 3)
  // so carving beds to GLOBAL_WATER_TIER forms realistic terraced river valleys without cliff canyons.
  const riverMask = seenLake;
  riverMask.fill(0);

  const riverAccumMin = Math.max(
    360,
    Math.round(780 / (hCfg.riverFrequency * archetype.riverDensityMult))
  );
  const majorAccumMin = Math.round(riverAccumMin * 4.2);
  const wideAccumMin = Math.round(riverAccumMin * 13.5);

  const paintRiverDisc = (
    cx: number,
    cy: number,
    radius: number,
    downstreamDir: number
  ) => {
    const rCeil = Math.ceil(radius);
    const rSq = radius * radius;
    for (let dy = -rCeil; dy <= rCeil; dy++) {
      const ny = cy + dy;
      if (ny < 2 || ny >= size - 2) continue;
      for (let dx = -rCeil; dx <= rCeil; dx++) {
        const nx = cx + dx;
        if (nx < 2 || nx >= size - 2) continue;
        const jit = shoreNoise.noise2D(nx * 0.15, ny * 0.15) * 0.34;
        if (dx * dx + dy * dy <= rSq + jit) {
          const nIdx = ny * size + nx;
          if (volcanicHeat[nIdx] > 120) continue;
          if (waterType[nIdx] === WaterType.None) {
            waterType[nIdx] = WaterType.River;
            riverMask[nIdx] = 1;
            elevTier[nIdx] = GLOBAL_WATER_TIER;
            if (downstreamDir >= 0) flowDir[nIdx] = downstreamDir;
          } else if (waterType[nIdx] === WaterType.Lake) {
            elevTier[nIdx] = GLOBAL_WATER_TIER;
          }
        }
      }
    }
  };

  const traceRiver = (startIdx: number, accumBoost: number) => {
    let cur = startIdx;
    let steps = 0;
    const maxSteps = size * 3;
    while (cur >= 0 && steps++ < maxSteps) {
      const cx = cur % size;
      const cy = (cur - cx) / size;
      if (cx <= 2 || cx >= size - 3 || cy <= 2 || cy >= size - 3) break;
      if (volcanicHeat[cur] > 125) break;
      if (elevTier[cur] > GLOBAL_WATER_TIER + 4 && steps < 4) break;

      const d = flowDir[cur];
      if (waterType[cur] === WaterType.Lake) {
        paintRiverDisc(cx, cy, 1.9, d);
        break;
      }

      const flow = accum[cur] + accumBoost;
      let rad = 0.95;
      if (flow >= wideAccumMin) rad = 2.8;
      else if (flow >= majorAccumMin) rad = 2.1;
      else if (flow >= riverAccumMin * 2) rad = 1.45;

      paintRiverDisc(cx, cy, rad, d);

      if (d === -1) break;
      const ndx = D8_DX[d];
      const ndy = D8_DY[d];
      if (ndx !== 0 && ndy !== 0) {
        // Orthogonal bridge tile so 4-neighbor diagonal river segments never split diagonally
        const bIdx = cy * size + (cx + ndx);
        if (waterType[bIdx] === WaterType.None && volcanicHeat[bIdx] <= 125) {
          waterType[bIdx] = WaterType.River;
          riverMask[bIdx] = 1;
          elevTier[bIdx] = GLOBAL_WATER_TIER;
          flowDir[bIdx] = d;
        }
      }

      const nextIdx = (cy + ndy) * size + (cx + ndx);
      if (filledElevation[nextIdx] >= filledElevation[cur]) break;
      cur = nextIdx;
    }
  };

  const riverHeads: number[] = [];
  for (let y = 10; y < size - 10; y++) {
    const row = y * size;
    for (let x = 10; x < size - 10; x++) {
      const idx = row + x;
      if (
        accum[idx] >= riverAccumMin &&
        waterType[idx] === WaterType.None &&
        volcanicHeat[idx] <= 115 &&
        elevation[idx] <= 0.50
      ) {
        riverHeads.push(idx);
      }
    }
  }
  // Start from moderate foothill valley heads down to sea basins
  riverHeads.sort((a, b) => filledElevation[b] - filledElevation[a]);
  for (let i = 0; i < riverHeads.length; i++) {
    const idx = riverHeads[i];
    if (riverMask[idx]) continue;
    traceRiver(idx, 0);
  }

  // Ensure every seed has major valley-draining rivers even in drier highland archetypes
  const extraRng = seedManager.createStream(`${V6_STREAMS.WATER}_extra_rivers`);
  const extraTarget = Math.round(10 * hCfg.riverFrequency * archetype.riverDensityMult);
  let extraAdded = 0;
  for (let att = 0; att < 900 && extraAdded < extraTarget; att++) {
    const rx = 48 + Math.floor(extraRng() * (size - 96));
    const ry = 48 + Math.floor(extraRng() * (size - 96));
    const rIdx = ry * size + rx;
    if (
      elevation[rIdx] >= 0.30 &&
      elevation[rIdx] <= 0.48 &&
      volcanicHeat[rIdx] < 85 &&
      waterType[rIdx] === WaterType.None &&
      accum[rIdx] >= 18
    ) {
      traceRiver(rIdx, riverAccumMin);
      extraAdded++;
    }
  }

  // 4b. Cooperative River Bank Carving: ensure any main-water shoreline does not sit below a sheer cliff
  for (let pass = 0; pass < 4; pass++) {
    for (let y = 2; y < size - 2; y++) {
      const row = y * size;
      for (let x = 2; x < size - 2; x++) {
        const idx = row + x;
        if (waterType[idx] !== WaterType.None) {
          elevTier[idx] = GLOBAL_WATER_TIER;
          continue;
        }
        let minNeighbor = 255;
        let touchesMain = false;
        for (let d = 0; d < 8; d++) {
          const nIdx = (y + D8_DY[d]) * size + (x + D8_DX[d]);
          if (waterType[nIdx] !== WaterType.None) touchesMain = true;
          if (elevTier[nIdx] < minNeighbor) minNeighbor = elevTier[nIdx];
        }
        if (touchesMain) {
          if (elevTier[idx] > GLOBAL_WATER_TIER + 1) elevTier[idx] = GLOBAL_WATER_TIER + 1;
          else if (elevTier[idx] < GLOBAL_WATER_TIER - 1) elevTier[idx] = GLOBAL_WATER_TIER;
        } else if (elevTier[idx] - minNeighbor >= 2 && elevTier[idx] <= 6) {
          elevTier[idx] = minNeighbor + 1;
        }
      }
    }
  }

  // 5. Distance Transform from Main Water Network (before placing isolated elevated ponds)
  const mainWaterDist = new Uint8Array(n);
  computeDistanceTransform2D(
    size,
    size,
    (idx) => waterType[idx] === WaterType.River || waterType[idx] === WaterType.Lake,
    mainWaterDist,
    255
  );

  // 6. Isolated Elevated Ponds (Small enclosed basins 12..45 tiles on higher flat/gentle terrain)
  const pondRng = seedManager.createStream(`${V6_STREAMS.WATER}_isolated_ponds`);
  const minPondBuffer = Math.max(6, hCfg.minIsolatedPondBufferTiles);
  const pondTarget = Math.max(
    8,
    Math.round((18 + pondRng() * 34) * hCfg.isolatedPondFrequency)
  );
  const pondCenters: Array<[number, number]> = [];
  const minPondToPondSq = 28 * 28;

  for (let attempt = 0; attempt < 4800 && pondCenters.length < pondTarget; attempt++) {
    const px = 28 + Math.floor(pondRng() * (size - 56));
    const py = 28 + Math.floor(pondRng() * (size - 56));
    const pIdx = py * size + px;

    if (waterType[pIdx] !== WaterType.None) continue;
    if (volcanicHeat[pIdx] > 90) continue;
    // Must stay far away from main water network so ponds never connect
    if (mainWaterDist[pIdx] < minPondBuffer + 5) continue;

    const pTier = elevTier[pIdx];
    // Elevated ponds live above global main-water tier (tiers 3..7) on gentle/flat terrain
    if (pTier < GLOBAL_WATER_TIER + 1 || pTier > 7) continue;
    if (slopeMap[pIdx] > 0.017 && flatlandMask[pIdx] < 60) continue;

    let tooCloseOther = false;
    for (let k = 0; k < pondCenters.length; k++) {
      const dx = pondCenters[k][0] - px;
      const dy = pondCenters[k][1] - py;
      if (dx * dx + dy * dy < minPondToPondSq) {
        tooCloseOther = true;
        break;
      }
    }
    if (tooCloseOther) continue;

    const rx = 2.0 + pondRng() * 1.6;
    const ry = 1.9 + pondRng() * 1.5;
    const rMax = Math.ceil(Math.max(rx, ry)) + 1;

    // Collect candidate basin tiles ensuring safe dry ring around entire pond
    const candidateTiles: number[] = [];
    let aborted = false;
    for (let dy = -rMax - 2; dy <= rMax + 2 && !aborted; dy++) {
      const ny = py + dy;
      if (ny < 4 || ny >= size - 4) {
        aborted = true;
        break;
      }
      for (let dx = -rMax - 2; dx <= rMax + 2; dx++) {
        const nx = px + dx;
        if (nx < 4 || nx >= size - 4) {
          aborted = true;
          break;
        }
        const nIdx = ny * size + nx;
        if (waterType[nIdx] !== WaterType.None || volcanicHeat[nIdx] > 90) {
          aborted = true;
          break;
        }
        if (mainWaterDist[nIdx] < minPondBuffer) {
          aborted = true;
          break;
        }
        const normDist = (dx * dx) / (rx * rx) + (dy * dy) / (ry * ry);
        const wob = shoreNoise.noise2D(nx * 0.28, ny * 0.28) * 0.34;
        if (normDist + wob <= 1.0) {
          if (Math.abs(elevTier[nIdx] - pTier) > 1) {
            aborted = true;
            break;
          }
          candidateTiles.push(nIdx);
        }
      }
    }

    if (
      aborted ||
      candidateTiles.length < hCfg.pondTilesMin ||
      candidateTiles.length > hCfg.pondTilesMax
    ) {
      continue;
    }

    // Paint enclosed isolated pond strictly at its single internal tier & ensure gentle banks
    for (let k = 0; k < candidateTiles.length; k++) {
      const tIdx = candidateTiles[k];
      waterType[tIdx] = WaterType.Pond;
      elevTier[tIdx] = pTier;
    }
    // Smooth immediate dry rim so edge tiles stay within +/- 1 tier of pondTier
    for (let dy = -rMax - 1; dy <= rMax + 1; dy++) {
      for (let dx = -rMax - 1; dx <= rMax + 1; dx++) {
        const bIdx = (py + dy) * size + (px + dx);
        if (waterType[bIdx] === WaterType.None) {
          if (elevTier[bIdx] > pTier + 1) elevTier[bIdx] = pTier + 1;
          else if (elevTier[bIdx] < pTier - 1) elevTier[bIdx] = pTier - 1;
        }
      }
    }
    pondCenters.push([px, py]);
  }

  // 7. Connected-Component Water Connectivity & Uniform Level Verification/Repair
  // Guarantees ZERO multi-level main water and ZERO pond connections to main water.
  const ccAll = connectedComponents2D(size, size, (i) => waterType[i] !== WaterType.None, true);
  const compHasMainWater = new Uint8Array(ccAll.componentCount + 1);
  const compFirstTier = new Int16Array(ccAll.componentCount + 1).fill(-1);

  for (let i = 0; i < n; i++) {
    const wt = waterType[i];
    if (wt === WaterType.None) continue;
    const cid = ccAll.labels[i];
    if (wt === WaterType.River || wt === WaterType.Lake) {
      compHasMainWater[cid] = 1;
    }
    if (compFirstTier[cid] === -1) {
      compFirstTier[cid] = elevTier[i];
    }
  }

  let mainWaterViolationsRepaired = 0;
  let pondViolationsRemoved = 0;
  const pondCompSet = new Set<number>();

  for (let i = 0; i < n; i++) {
    const wt = waterType[i];
    if (wt === WaterType.None) continue;
    const cid = ccAll.labels[i];
    if (compHasMainWater[cid]) {
      if (wt === WaterType.Pond) {
        // A pond somehow touched main water: revert pond tile cleanly to land
        waterType[i] = WaterType.None;
        elevTier[i] = GLOBAL_WATER_TIER + 1;
        pondViolationsRemoved++;
      } else if (elevTier[i] !== GLOBAL_WATER_TIER) {
        elevTier[i] = GLOBAL_WATER_TIER;
        mainWaterViolationsRepaired++;
      }
    } else {
      // Isolated pond component
      const sz = ccAll.componentSizes[cid];
      if (sz < 8 || sz > hCfg.pondTilesMax + 6 || mainWaterDist[i] < minPondBuffer - 1) {
        waterType[i] = WaterType.None;
        pondViolationsRemoved++;
      } else {
        const pondTier = compFirstTier[cid];
        if (elevTier[i] !== pondTier) {
          elevTier[i] = pondTier;
        }
        pondCompSet.add(cid);
      }
    }
  }

  // 8. Water Depth Rings & Water Distance Transform
  const shoreDist = rawLakeMask;
  shoreDist.fill(0);
  const dQueue = queue;
  let dHead = 0;
  let dTail = 0;

  for (let y = 0; y < size; y++) {
    const row = y * size;
    for (let x = 0; x < size; x++) {
      const idx = row + x;
      if (waterType[idx] === WaterType.None) continue;
      let nearLand = false;
      for (let d = 0; d < 8; d++) {
        const nx = x + D8_DX[d];
        const ny = y + D8_DY[d];
        if (nx < 0 || nx >= size || ny < 0 || ny >= size) continue;
        if (waterType[ny * size + nx] === WaterType.None) {
          nearLand = true;
          break;
        }
      }
      if (nearLand) {
        shoreDist[idx] = 1;
        dQueue[dTail++] = idx;
      }
    }
  }

  while (dHead < dTail) {
    const cur = dQueue[dHead++];
    const nextDist = shoreDist[cur] + 1;
    if (nextDist > 5) continue;
    const cx = cur % size;
    const cy = (cur - cx) / size;
    for (let d = 0; d < 8; d += 2) {
      const nx = cx + D8_DX[d];
      const ny = cy + D8_DY[d];
      if (nx < 0 || nx >= size || ny < 0 || ny >= size) continue;
      const nIdx = ny * size + nx;
      if (waterType[nIdx] !== WaterType.None && shoreDist[nIdx] === 0) {
        shoreDist[nIdx] = nextDist;
        dQueue[dTail++] = nIdx;
      }
    }
  }

  let riverTiles = 0;
  let lakeTiles = 0;
  let pondTiles = 0;
  for (let i = 0; i < n; i++) {
    const wt = waterType[i];
    if (wt === WaterType.None) continue;
    if (wt === WaterType.River) riverTiles++;
    else if (wt === WaterType.Lake) lakeTiles++;
    else if (wt === WaterType.Pond) pondTiles++;

    const sd = shoreDist[i];
    if (sd === 1) {
      waterDepth[i] = WaterDepth.Shallow;
    } else if (wt === WaterType.Pond) {
      waterDepth[i] = WaterDepth.Medium;
    } else if (wt === WaterType.River) {
      waterDepth[i] =
        sd === 2 && accum[i] < majorAccumMin ? WaterDepth.Medium : WaterDepth.Deep;
    } else {
      waterDepth[i] = sd === 2 ? WaterDepth.Medium : WaterDepth.Deep;
    }
  }

  const waterDistMap = new Uint8Array(n);
  computeDistanceTransform2D(size, size, (i) => waterType[i] !== WaterType.None, waterDistMap, 255);

  // Build 256x256 debug rasters for hydrology layers
  const dDim = 256;
  const dN = dDim * dDim;
  const rMainWater = new Uint8Array(dN);
  const rIsoPond = new Uint8Array(dN);
  const rWaterConn = new Uint8Array(dN);

  for (let dy = 0; dy < dDim; dy++) {
    const gy = dy * 4;
    const row = gy * size;
    const dRow = dy * dDim;
    for (let dx = 0; dx < dDim; dx++) {
      const idx = row + dx * 4;
      const dIdx = dRow + dx;
      const wt = waterType[idx];
      if (wt === WaterType.River) {
        rMainWater[dIdx] = 255;
        rWaterConn[dIdx] = 240;
      } else if (wt === WaterType.Lake) {
        rMainWater[dIdx] = 175;
        rWaterConn[dIdx] = 255;
      } else if (wt === WaterType.Pond) {
        rIsoPond[dIdx] = 255;
        rWaterConn[dIdx] = 110 + (ccAll.labels[idx] % 90);
      }
    }
  }

  const flowAccum = new Uint16Array(n);
  for (let i = 0; i < n; i++) {
    flowAccum[i] = accum[i] > 65535 ? 65535 : accum[i];
  }

  return {
    waterType,
    waterDepth,
    waterfallMask,
    flowAccum,
    flowDir,
    waterDistMap,
    riverTiles,
    lakeTiles,
    pondTiles,
    isolatedPondCount: pondCompSet.size,
    mainWaterViolationsRepaired,
    pondViolationsRemoved,
    debugRasters: {
      mainWater: rMainWater,
      isolatedPond: rIsoPond,
      waterConnectivity: rWaterConn,
    },
  };
}

/**
 * Generate V6 volcanic caldera lava craters & downhill magma flows.
 */
export function generateV6VolcanicLava(
  size: number,
  centers: readonly V6VolcanicCenter[],
  elevation: Float32Array,
  elevTier: Uint8Array,
  waterType: Uint8Array,
  tileFlags: Uint8Array,
  seedManager: SeedManager
): void {
  const noise = new SeededNoise2D(seedManager.getStreamSeed(`${V6_STREAMS.VOLCANOES}_lava`));
  const rng = seedManager.createStream(`${V6_STREAMS.VOLCANOES}_lava_dir`);

  for (let c = 0; c < centers.length; c++) {
    const center = centers[c];
    const cx = Math.floor(center.tileX);
    const cy = Math.floor(center.tileY);
    const r = Math.max(3, Math.floor(center.craterRadius));
    const craterIdx = cy * size + cx;
    const craterTier = Math.max(3, elevTier[craterIdx] - 1);

    for (let dy = -r - 1; dy <= r + 1; dy++) {
      const ny = cy + dy;
      if (ny < 3 || ny >= size - 3) continue;
      for (let dx = -r - 1; dx <= r + 1; dx++) {
        const nx = cx + dx;
        if (nx < 3 || nx >= size - 3) continue;
        const dist = Math.hypot(dx, dy);
        const wob = noise.noise2D(nx * 0.25, ny * 0.25) * 1.1;
        if (dist + wob <= r) {
          const idx = ny * size + nx;
          waterType[idx] = WaterType.None;
          tileFlags[idx] = (tileFlags[idx] & ~TileFlag.FrozenWater) | TileFlag.Lava;
          elevTier[idx] = craterTier;
        }
      }
    }

    const streams = 2 + Math.floor(rng() * 2);
    for (let s = 0; s < streams; s++) {
      const angle = (s / streams) * Math.PI * 2 + rng() * 1.1;
      let fx = cx + Math.cos(angle) * (r + 0.5);
      let fy = cy + Math.sin(angle) * (r + 0.5);
      let prevElev = elevation[Math.floor(fy) * size + Math.floor(fx)];
      let maxLavaTier = elevTier[Math.floor(fy) * size + Math.floor(fx)];

      for (let step = 0; step < 32; step++) {
        const gx = Math.floor(fx);
        const gy = Math.floor(fy);
        if (gx < 4 || gx >= size - 4 || gy < 4 || gy >= size - 4) break;
        const idx = gy * size + gx;
        const dFromCenter = Math.hypot(gx - cx, gy - cy);
        if (dFromCenter > center.radius * 0.76) break;
        if (elevTier[idx] < maxLavaTier) maxLavaTier = elevTier[idx];

        const rad = step < 9 ? 1.15 : 0.75;
        const rCeil = Math.ceil(rad);
        for (let oy = -rCeil; oy <= rCeil; oy++) {
          for (let ox = -rCeil; ox <= rCeil; ox++) {
            if (ox * ox + oy * oy <= rad * rad) {
              const pIdx = (gy + oy) * size + (gx + ox);
              if (waterType[pIdx] !== WaterType.None) continue;
              tileFlags[pIdx] = (tileFlags[pIdx] & ~TileFlag.FrozenWater) | TileFlag.Lava;
              if (elevTier[pIdx] > maxLavaTier) elevTier[pIdx] = maxLavaTier;
            }
          }
        }

        let bestDx = Math.cos(angle);
        let bestDy = Math.sin(angle);
        let bestScore = -Infinity;
        for (let d = 0; d < 8; d++) {
          const nx = gx + D8_DX[d];
          const ny = gy + D8_DY[d];
          const nIdx = ny * size + nx;
          if (waterType[nIdx] !== WaterType.None) continue;
          const drop = prevElev - elevation[nIdx];
          const outDot =
            (D8_DX[d] * (gx - cx) + D8_DY[d] * (gy - cy)) / Math.max(1, dFromCenter);
          const nWob = noise.noise2D(nx * 0.19, ny * 0.19) * 0.015;
          const score = drop * 6 + outDot * 0.025 + nWob;
          if (score > bestScore) {
            bestScore = score;
            bestDx = D8_DX[d];
            bestDy = D8_DY[d];
          }
        }

        fx += bestDx * 0.9;
        fy += bestDy * 0.9;
        prevElev = elevation[Math.floor(fy) * size + Math.floor(fx)];
      }
    }
  }
}

export function applyV6FrozenWaterFlags(
  size: number,
  temperature: Float32Array,
  elevTier: Uint8Array,
  waterType: Uint8Array,
  tileFlags: Uint8Array
): void {
  const n = size * size;
  for (let i = 0; i < n; i++) {
    if (waterType[i] === WaterType.None) continue;
    const t = temperature[i];
    const tier = elevTier[i];
    if (t < 0.22 || (t < 0.29 && tier >= 5)) {
      tileFlags[i] |= TileFlag.FrozenWater;
    }
  }
}

/**
 * Post-Hydrology & Post-Path Slope Continuity Enforcement (V6):
 * - NEVER changes any main water tile away from GLOBAL_WATER_TIER.
 * - NEVER breaks isolated pond internal flatness.
 * - Smooths unintended 2+ tier cliffs on navigable ground, shorelines, flatlands & trails
 *   while preserving intentional alpine crags and volcanic calderas.
 */
export function enforceV6ElevationTransitions(
  size: number,
  elevTier: Uint8Array,
  waterType: Uint8Array,
  waterfallMask: Uint8Array,
  tileFlags: Uint8Array,
  volcanicCenters: readonly V6VolcanicCenter[],
  globalMainWaterTier: number
): void {
  const n = size * size;
  const locked = new Uint8Array(n);

  for (let i = 0; i < n; i++) {
    const wt = waterType[i];
    if (wt === WaterType.River || wt === WaterType.Lake) {
      elevTier[i] = globalMainWaterTier;
      locked[i] = 1;
    } else if (wt === WaterType.Pond) {
      locked[i] = 1;
    } else if ((tileFlags[i] & TileFlag.Lava) !== 0) {
      locked[i] = 1;
    }
  }

  for (let c = 0; c < volcanicCenters.length; c++) {
    const vc = volcanicCenters[c];
    const rimR = Math.ceil(vc.craterRadius * 1.35);
    const rimRSq = rimR * rimR;
    const cx = Math.round(vc.tileX);
    const cy = Math.round(vc.tileY);
    for (let dy = -rimR; dy <= rimR; dy++) {
      const ny = cy + dy;
      if (ny < 1 || ny >= size - 1) continue;
      for (let dx = -rimR; dx <= rimR; dx++) {
        const nx = cx + dx;
        if (nx < 1 || nx >= size - 1) continue;
        if (dx * dx + dy * dy <= rimRSq) {
          locked[ny * size + nx] = 1;
        }
      }
    }
  }

  const PASSES = 7;
  for (let pass = 0; pass < PASSES; pass++) {
    const rev = (pass & 1) === 1;
    const yStart = rev ? size - 2 : 1;
    const yEnd = rev ? 0 : size - 1;
    const step = rev ? -1 : 1;

    for (let y = yStart; y !== yEnd; y += step) {
      const row = y * size;
      const xStart = rev ? size - 2 : 1;
      const xEnd = rev ? 0 : size - 1;
      for (let x = xStart; x !== xEnd; x += step) {
        const idx = row + x;
        if (locked[idx]) continue;

        const onTrail =
          (tileFlags[idx] & (TileFlag.Path | TileFlag.MountainTrail | TileFlag.PassRamp | TileFlag.Clearing)) !== 0;
        const tCur = elevTier[idx];
        let minN = 255;
        let maxN = 0;
        let hasWater = false;
        let minWater = 255;

        for (let d = 0; d < 8; d += 2) {
          const nIdx = (y + D8_DY[d]) * size + (x + D8_DX[d]);
          const nt = elevTier[nIdx];
          if (nt < minN) minN = nt;
          if (nt > maxN) maxN = nt;
          if (waterType[nIdx] !== WaterType.None) {
            hasWater = true;
            if (nt < minWater) minWater = nt;
          }
        }

        if (hasWater) {
          if (tCur - minWater > 1) elevTier[idx] = minWater + 1;
          else if (minWater - tCur > 1) elevTier[idx] = minWater - 1;
          continue;
        }

        const allowedJump = !onTrail && minN >= 8 ? 2 : 1;
        if (tCur - minN > allowedJump) {
          elevTier[idx] = minN + allowedJump;
        } else if (maxN - tCur > allowedJump && minN > tCur && tCur < WORLD_CONFIG.MAX_ELEV_TIER) {
          elevTier[idx] = minN;
        }
      }
    }
  }

  // Strictly enforce zero waterfalls across V6 worlds
  waterfallMask.fill(0);
}
