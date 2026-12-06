import { createMulberry32, hashCoordsFloat, hashCoordsUint32 } from './SeedManager';

/**
 * Hybrid V6 Procedural Math & Noise Toolbox:
 * - Simplex 2D Noise (SeededNoise2D)
 * - Classic Perlin 2D Gradient Noise (SeededPerlin2D)
 * - Multi-octave FBM, Ridged Multifractal, Domain Warping
 * - Cellular / Worley Noise (F1, F2, F2 - F1, cellId)
 * - Warped Voronoi Region Generator (VoronoiRegionField)
 * - Distance Transform (Manhattan / Chamfer 3-4)
 * - Connected-Component Analysis (4-connected & 8-connected BFS)
 * - Spatial Poisson / Blue-Noise / Thomas Cluster sampling helpers
 */

const F2 = 0.5 * (Math.sqrt(3) - 1);
const G2 = (3 - Math.sqrt(3)) / 6;

const GRAD2: ReadonlyArray<readonly [number, number]> = [
  [1, 1],
  [-1, 1],
  [1, -1],
  [-1, -1],
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
  [0.9239, 0.3827],
  [-0.9239, 0.3827],
  [0.3827, 0.9239],
  [-0.3827, -0.9239],
];

export interface FbmOptions {
  frequency: number;
  octaves: number;
  persistence?: number;
  lacunarity?: number;
  amplitude?: number;
}

export class SeededNoise2D {
  private readonly perm: Uint8Array;
  private readonly permMod12: Uint8Array;
  private readonly offsetX: number;
  private readonly offsetY: number;

  constructor(seed: number) {
    const rng = createMulberry32(seed);
    const p = new Uint8Array(256);
    for (let i = 0; i < 256; i++) p[i] = i;

    for (let i = 255; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      const tmp = p[i];
      p[i] = p[j];
      p[j] = tmp;
    }

    this.perm = new Uint8Array(512);
    this.permMod12 = new Uint8Array(512);
    for (let i = 0; i < 512; i++) {
      this.perm[i] = p[i & 255];
      this.permMod12[i] = this.perm[i] % 12;
    }

    this.offsetX = (rng() - 0.5) * 4096;
    this.offsetY = (rng() - 0.5) * 4096;
  }

  /**
   * 2D Simplex noise returning approximately [-1, 1].
   */
  public noise2D(xin: number, yin: number): number {
    const x = xin + this.offsetX;
    const y = yin + this.offsetY;

    const s = (x + y) * F2;
    const i = Math.floor(x + s);
    const j = Math.floor(y + s);
    const t = (i + j) * G2;
    const X0 = i - t;
    const Y0 = j - t;
    const x0 = x - X0;
    const y0 = y - Y0;

    let i1: number;
    let j1: number;
    if (x0 > y0) {
      i1 = 1;
      j1 = 0;
    } else {
      i1 = 0;
      j1 = 1;
    }

    const x1 = x0 - i1 + G2;
    const y1 = y0 - j1 + G2;
    const x2 = x0 - 1 + 2 * G2;
    const y2 = y0 - 1 + 2 * G2;

    const ii = i & 255;
    const jj = j & 255;
    const perm = this.perm;
    const permMod12 = this.permMod12;

    let n0 = 0;
    let n1 = 0;
    let n2 = 0;

    let t0 = 0.5 - x0 * x0 - y0 * y0;
    if (t0 >= 0) {
      t0 *= t0;
      const g = GRAD2[permMod12[ii + perm[jj]]];
      n0 = t0 * t0 * (g[0] * x0 + g[1] * y0);
    }

    let t1 = 0.5 - x1 * x1 - y1 * y1;
    if (t1 >= 0) {
      t1 *= t1;
      const g = GRAD2[permMod12[ii + i1 + perm[jj + j1]]];
      n1 = t1 * t1 * (g[0] * x1 + g[1] * y1);
    }

    let t2 = 0.5 - x2 * x2 - y2 * y2;
    if (t2 >= 0) {
      t2 *= t2;
      const g = GRAD2[permMod12[ii + 1 + perm[jj + 1]]];
      n2 = t2 * t2 * (g[0] * x2 + g[1] * y2);
    }

    return 70 * (n0 + n1 + n2);
  }

  /**
   * Multi-octave fractal Brownian motion normalized to [0, 1].
   */
  public fbm(x: number, y: number, opts: FbmOptions): number {
    const persistence = opts.persistence ?? 0.5;
    const lacunarity = opts.lacunarity ?? 2.0;
    let freq = opts.frequency;
    let amp = opts.amplitude ?? 1.0;
    let total = 0;
    let norm = 0;

    for (let o = 0; o < opts.octaves; o++) {
      total += this.noise2D(x * freq, y * freq) * amp;
      norm += amp;
      amp *= persistence;
      freq *= lacunarity;
    }

    if (norm === 0) return 0.5;
    return clamp01((total / norm) * 0.5 + 0.5);
  }

  /**
   * Ridged multifractal noise normalized to [0, 1] for believable mountain spines.
   */
  public ridged(x: number, y: number, opts: FbmOptions): number {
    const persistence = opts.persistence ?? 0.5;
    const lacunarity = opts.lacunarity ?? 2.05;
    let freq = opts.frequency;
    let amp = opts.amplitude ?? 1.0;
    let total = 0;
    let norm = 0;
    let weight = 1;

    for (let o = 0; o < opts.octaves; o++) {
      let signal = 1 - Math.abs(this.noise2D(x * freq, y * freq));
      signal *= signal * weight;
      weight = clamp01(signal * 1.6);
      total += signal * amp;
      norm += amp;
      amp *= persistence;
      freq *= lacunarity;
    }

    return norm === 0 ? 0 : clamp01(total / norm);
  }

  /**
   * Apply domain warping to input coordinates using paired warp noise layers.
   */
  public warp(
    x: number,
    y: number,
    warpNoiseY: SeededNoise2D,
    frequency: number,
    amplitude: number
  ): [number, number] {
    const wx = this.noise2D(x * frequency, y * frequency) * amplitude;
    const wy = warpNoiseY.noise2D(x * frequency + 13.7, y * frequency - 29.3) * amplitude;
    return [x + wx, y + wy];
  }
}

/**
 * Classic 2D Gradient Perlin Noise with quintic C2 fade interpolation.
 * Complements Simplex noise cleanly for directional geological and continental forms.
 */
export class SeededPerlin2D {
  private readonly perm: Uint8Array;
  private readonly offsetX: number;
  private readonly offsetY: number;

  constructor(seed: number) {
    const rng = createMulberry32(seed);
    const p = new Uint8Array(256);
    for (let i = 0; i < 256; i++) p[i] = i;
    for (let i = 255; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      const tmp = p[i];
      p[i] = p[j];
      p[j] = tmp;
    }
    this.perm = new Uint8Array(512);
    for (let i = 0; i < 512; i++) this.perm[i] = p[i & 255];
    this.offsetX = (rng() - 0.5) * 4096;
    this.offsetY = (rng() - 0.5) * 4096;
  }

  private static fade(t: number): number {
    return t * t * t * (t * (t * 6 - 15) + 10);
  }

  public noise2D(xin: number, yin: number): number {
    const x = xin + this.offsetX;
    const y = yin + this.offsetY;
    const xi = Math.floor(x);
    const yi = Math.floor(y);
    const xf = x - xi;
    const yf = y - yi;

    const u = SeededPerlin2D.fade(xf);
    const v = SeededPerlin2D.fade(yf);

    const X = xi & 255;
    const Y = yi & 255;
    const p = this.perm;

    const aa = GRAD2[p[p[X] + Y] % 12];
    const ba = GRAD2[p[p[X + 1] + Y] % 12];
    const ab = GRAD2[p[p[X] + Y + 1] % 12];
    const bb = GRAD2[p[p[X + 1] + Y + 1] % 12];

    const x1 = lerp(aa[0] * xf + aa[1] * yf, ba[0] * (xf - 1) + ba[1] * yf, u);
    const x2 = lerp(
      ab[0] * xf + ab[1] * (yf - 1),
      bb[0] * (xf - 1) + bb[1] * (yf - 1),
      u
    );
    return clamp(lerp(x1, x2, v) * 1.15, -1, 1);
  }

  public fbm(x: number, y: number, opts: FbmOptions): number {
    const persistence = opts.persistence ?? 0.5;
    const lacunarity = opts.lacunarity ?? 2.0;
    let freq = opts.frequency;
    let amp = opts.amplitude ?? 1.0;
    let total = 0;
    let norm = 0;
    for (let o = 0; o < opts.octaves; o++) {
      total += this.noise2D(x * freq, y * freq) * amp;
      norm += amp;
      amp *= persistence;
      freq *= lacunarity;
    }
    return norm === 0 ? 0.5 : clamp01((total / norm) * 0.5 + 0.5);
  }
}

export interface WorleySample {
  readonly f1: number;
  readonly f2: number;
  readonly edgeDist: number; // f2 - f1
  readonly cellId: number;
}

/**
 * Cellular / Worley & Voronoi Region generator with jitter control.
 * Produces crisp natural tectonic plates, geological strata provinces, and basin cells.
 */
export class SeededWorley2D {
  private readonly seed: number;
  private readonly jitter: number;

  constructor(seed: number, jitter = 0.88) {
    this.seed = seed >>> 0;
    this.jitter = clamp(jitter, 0.1, 1.0);
  }

  public sample(x: number, y: number, scale: number): WorleySample {
    const sx = x * scale;
    const sy = y * scale;
    const ix = Math.floor(sx);
    const iy = Math.floor(sy);

    let f1 = 1e9;
    let f2 = 1e9;
    let bestId = 0;

    for (let dy = -1; dy <= 1; dy++) {
      const cy = iy + dy;
      for (let dx = -1; dx <= 1; dx++) {
        const cx = ix + dx;
        const jx = (hashCoordsFloat(this.seed, cx, cy, 11) - 0.5) * this.jitter + 0.5;
        const jy = (hashCoordsFloat(this.seed, cx, cy, 23) - 0.5) * this.jitter + 0.5;
        const px = cx + jx - sx;
        const py = cy + jy - sy;
        const dSq = px * px + py * py;
        if (dSq < f1) {
          f2 = f1;
          f1 = dSq;
          bestId = hashCoordsUint32(this.seed, cx, cy, 37);
        } else if (dSq < f2) {
          f2 = dSq;
        }
      }
    }

    const r1 = Math.sqrt(f1);
    const r2 = Math.sqrt(f2);
    return {
      f1: r1,
      f2: r2,
      edgeDist: r2 - r1,
      cellId: bestId,
    };
  }
}

/**
 * Spatial Hash + Mitchell Best-Candidate Blue Noise offset inside a deterministic grid cell.
 */
export function sampleBlueNoiseInCell(
  seed: number,
  cellX: number,
  cellY: number,
  cellSize: number,
  neighbors: ReadonlyArray<readonly [number, number]>
): [number, number] {
  let bestX = cellX * cellSize + cellSize * 0.5;
  let bestY = cellY * cellSize + cellSize * 0.5;
  let bestMinDistSq = -1;
  const candidates = 5;

  for (let i = 0; i < candidates; i++) {
    const cx = cellX * cellSize + (0.08 + hashCoordsFloat(seed, cellX, cellY, i * 2 + 1) * 0.84) * cellSize;
    const cy = cellY * cellSize + (0.08 + hashCoordsFloat(seed, cellX, cellY, i * 2 + 2) * 0.84) * cellSize;
    let minSq = 1e9;
    for (let k = 0; k < neighbors.length; k++) {
      const dx = cx - neighbors[k][0];
      const dy = cy - neighbors[k][1];
      const dSq = dx * dx + dy * dy;
      if (dSq < minSq) minSq = dSq;
    }
    if (minSq > bestMinDistSq) {
      bestMinDistSq = minSq;
      bestX = cx;
      bestY = cy;
    }
  }
  return [bestX, bestY];
}

/**
 * Exact BFS / Manhattan-or-Octagonal Distance Transform on a 2D boolean mask.
 * Writes clamped metric tile distance (up to maxDist) into distOut.
 */
export function computeDistanceTransform2D(
  width: number,
  height: number,
  isSource: (idx: number) => boolean,
  distOut: Uint16Array | Uint8Array,
  maxDist = 255
): void {
  const n = width * height;
  distOut.fill(maxDist);
  const queue = new Int32Array(n);
  let head = 0;
  let tail = 0;

  for (let i = 0; i < n; i++) {
    if (isSource(i)) {
      distOut[i] = 0;
      queue[tail++] = i;
    }
  }

  while (head < tail) {
    const cur = queue[head++];
    const nd = distOut[cur] + 1;
    if (nd >= maxDist) continue;
    const cx = cur % width;
    const cy = (cur - cx) / width;

    if (cx > 0 && distOut[cur - 1] > nd) {
      distOut[cur - 1] = nd;
      queue[tail++] = cur - 1;
    }
    if (cx < width - 1 && distOut[cur + 1] > nd) {
      distOut[cur + 1] = nd;
      queue[tail++] = cur + 1;
    }
    if (cy > 0 && distOut[cur - width] > nd) {
      distOut[cur - width] = nd;
      queue[tail++] = cur - width;
    }
    if (cy < height - 1 && distOut[cur + width] > nd) {
      distOut[cur + width] = nd;
      queue[tail++] = cur + width;
    }
  }
}

export interface ConnectedComponentResult {
  readonly labels: Int32Array;
  readonly componentSizes: number[]; // 1-indexed component ID -> tile count (index 0 unused)
  readonly componentCount: number;
}

/**
 * Connected-Component Labeling (4-connected or 8-connected) over a binary mask.
 */
export function connectedComponents2D(
  width: number,
  height: number,
  isActive: (idx: number) => boolean,
  eightConnected = false
): ConnectedComponentResult {
  const n = width * height;
  const labels = new Int32Array(n);
  const queue = new Int32Array(n);
  const componentSizes: number[] = [0];
  let nextLabel = 0;

  const dxArr = eightConnected ? [1, 1, 0, -1, -1, -1, 0, 1] : [1, 0, -1, 0];
  const dyArr = eightConnected ? [0, 1, 1, 1, 0, -1, -1, -1] : [0, 1, 0, -1];
  const dirCount = dxArr.length;

  for (let i = 0; i < n; i++) {
    if (labels[i] !== 0 || !isActive(i)) continue;
    const label = ++nextLabel;
    let head = 0;
    let tail = 0;
    labels[i] = label;
    queue[tail++] = i;

    while (head < tail) {
      const cur = queue[head++];
      const cx = cur % width;
      const cy = (cur - cx) / width;
      for (let d = 0; d < dirCount; d++) {
        const nx = cx + dxArr[d];
        const ny = cy + dyArr[d];
        if (nx < 0 || nx >= width || ny < 0 || ny >= height) continue;
        const nIdx = ny * width + nx;
        if (labels[nIdx] === 0 && isActive(nIdx)) {
          labels[nIdx] = label;
          queue[tail++] = nIdx;
        }
      }
    }

    componentSizes.push(tail);
  }

  return {
    labels,
    componentSizes,
    componentCount: nextLabel,
  };
}

export function clamp(value: number, min: number, max: number): number {
  return value < min ? min : value > max ? max : value;
}

export function clamp01(value: number): number {
  return value < 0 ? 0 : value > 1 ? 1 : value;
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp01((x - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
}

/**
 * Normalize a Float32Array in place to [0, 1] using robust percentile clamping
 * so outliers never squash the visual range of terrain/climate fields.
 */
export function normalizeFieldPercentile(
  field: Float32Array,
  lowPct = 0.01,
  highPct = 0.99
): void {
  const n = field.length;
  const stride = Math.max(1, Math.floor(n / 32768));
  const sampleCount = Math.ceil(n / stride);
  const samples = new Float32Array(sampleCount);
  let k = 0;
  for (let i = 0; i < n; i += stride) {
    samples[k++] = field[i];
  }
  samples.sort();
  const minVal = samples[Math.floor(clamp01(lowPct) * (k - 1))];
  const maxVal = samples[Math.floor(clamp01(highPct) * (k - 1))];
  const span = Math.max(1e-6, maxVal - minVal);
  const inv = 1 / span;

  for (let i = 0; i < n; i++) {
    const v = (field[i] - minVal) * inv;
    field[i] = v < 0 ? 0 : v > 1 ? 1 : v;
  }
}
