/**
 * Deterministic seed manager built on FNV-1a string hashing and Mulberry32 PRNG.
 * Supplies completely independent, reproducible random streams for every V6 world
 * generation subsystem plus coordinate hashing and weighted sampling helpers.
 */

export type RngFn = () => number;

const SEED_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

/**
 * Isolated subsystem random stream names for V6 world generation.
 * Changing tree/resource/plant parameters never alters landmass/mountains/water.
 */
export const V6_STREAMS = {
  LANDMASS: 'v6_landmass',
  TERRAIN: 'v6_terrain',
  MOUNTAINS: 'v6_mountains',
  FLATLANDS: 'v6_flatlands',
  WATER: 'v6_water',
  CLIMATE: 'v6_climate',
  BIOMES: 'v6_biomes',
  GEOLOGY: 'v6_geology',
  VEGETATION: 'v6_vegetation',
  TREES: 'v6_trees',
  PLANTS: 'v6_plants',
  ENV_OBJECTS: 'v6_env_objects',
  RESOURCES: 'v6_resources',
  EROSION: 'v6_erosion',
  VOLCANOES: 'v6_volcanoes',
  ARCHETYPE: 'v6_archetype',
  SPAWN: 'v6_spawn',
} as const;

export type LandmassStyle =
  | 'continental_heartland'
  | 'twin_subcontinents'
  | 'highland_crescent'
  | 'archipelago_basin'
  | 'inland_sea_ring';

export type MountainStyle =
  | 'central_spine'
  | 'separated_ranges'
  | 'perimeter_cordillera'
  | 'plateau_massifs';

export type HydrologyStyle =
  | 'broad_river_delta'
  | 'glacial_lake_chain'
  | 'braided_lowlands'
  | 'deep_lakes_sparse_streams';

export type ForestStyle =
  | 'dense_old_growth'
  | 'prairie_savanna_patchwork'
  | 'concentrated_woodland_belts'
  | 'balanced_mosaics';

export interface MountainRangeAxis {
  readonly cx: number;
  readonly cy: number;
  readonly dirX: number;
  readonly dirY: number;
  readonly length: number;
  readonly width: number;
  readonly amplitude: number;
  readonly curveFreq: number;
  readonly curveAmp: number;
}

export interface V6MacroArchetype {
  readonly landmassStyle: LandmassStyle;
  readonly continentAngle: number;
  readonly continentAspect: number;
  readonly seaLevelBias: number;
  readonly inlandSeaStrength: number;
  readonly mountainStyle: MountainStyle;
  readonly mountainFreqMult: number;
  readonly mountainHeightMult: number;
  readonly mountainRanges: readonly MountainRangeAxis[];
  readonly valleyBias: number;
  readonly flatlandBias: number;
  readonly plateauBias: number;
  readonly volcanoCount: number;
  readonly hydrologyStyle: HydrologyStyle;
  readonly riverDensityMult: number;
  readonly lakeCoverageMult: number;
  readonly forestStyle: ForestStyle;
  readonly globalForestBias: number;
  readonly forestContrast: number;
  readonly biomeBias: readonly number[]; // length 9 multiplier per BiomeId
  readonly tempGlobalShift: number;
  readonly moistGlobalShift: number;
  readonly geoRichnessBias: number;
}

/**
 * Hash an arbitrary string into a deterministic unsigned 32-bit integer (FNV-1a + Murmur3 avalanche).
 */
export function hashStringToUint32(input: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  h ^= h >>> 16;
  h = Math.imul(h, 2246822507) >>> 0;
  h ^= h >>> 13;
  h = Math.imul(h, 3266489909) >>> 0;
  h ^= h >>> 16;
  return h >>> 0;
}

/**
 * Deterministic 2D integer coordinate hash returning unsigned 32-bit integer.
 * Order-independent across chunks and frames.
 */
export function hashCoordsUint32(seed: number, x: number, y: number, salt = 0): number {
  let h = (seed ^ Math.imul(salt | 0, 0x9e3779b9)) >>> 0;
  h = Math.imul(h ^ (x | 0), 0x85ebca6b) >>> 0;
  h = Math.imul(h ^ (y | 0), 0xc2b2ae35) >>> 0;
  h ^= h >>> 15;
  h = Math.imul(h, 0x2c1b3c6d) >>> 0;
  h ^= h >>> 12;
  h = Math.imul(h, 0x297a2d39) >>> 0;
  h ^= h >>> 15;
  return h >>> 0;
}

export function hashCoords32(x: number, y: number, salt = 0): number {
  return hashCoordsUint32(0x9e3779b9, x, y, salt);
}

/**
 * Deterministic 2D coordinate hash normalized to [0, 1).
 */
export function hashCoordsFloat(seed: number, x: number, y: number, salt = 0): number {
  return hashCoordsUint32(seed, x, y, salt) / 4294967296;
}

/**
 * Weighted random selection from an array given a [0, 1) uniform draw.
 */
export function pickWeighted<T>(
  items: readonly T[],
  weights: readonly number[],
  u: number
): T {
  let total = 0;
  for (let i = 0; i < weights.length; i++) {
    total += weights[i] > 0 ? weights[i] : 0;
  }
  if (total <= 0) return items[0];
  let target = (u < 0 ? 0 : u >= 1 ? 0.999999 : u) * total;
  for (let i = 0; i < items.length; i++) {
    const w = weights[i] > 0 ? weights[i] : 0;
    if (target < w) return items[i];
    target -= w;
  }
  return items[items.length - 1];
}

/**
 * Mulberry32 fast high-quality 32-bit deterministic PRNG returning values in [0, 1).
 */
export function createMulberry32(seed: number): RngFn {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Normalize user-provided seed text so trimming and casing behave predictably.
 */
export function normalizeSeedString(raw: string): string {
  const cleaned = raw.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '').slice(0, 24);
  return cleaned.length > 0 ? cleaned : generateRandomSeedString();
}

export function validateCustomSeed(raw: string): {
  valid: boolean;
  normalized: string;
  error?: string;
} {
  const trimmed = raw.trim();
  if (!trimmed) {
    return { valid: false, normalized: '', error: 'Enter a seed (letters, numbers, - or _).' };
  }
  const cleaned = trimmed.toUpperCase().replace(/[^A-Z0-9_-]/g, '').slice(0, 24);
  if (cleaned.length === 0) {
    return { valid: false, normalized: '', error: 'Use letters, numbers, hyphens, or underscores.' };
  }
  return { valid: true, normalized: cleaned };
}

/**
 * Generate a readable 8-character random seed (uses crypto.getRandomValues when available).
 * Note: Only called outside deterministic world-generation loops to pick a brand-new world seed.
 */
export function generateRandomSeedString(): string {
  const bytes = new Uint8Array(8);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(bytes);
  } else {
    const rng = createMulberry32(Date.now() >>> 0);
    for (let i = 0; i < bytes.length; i++) {
      bytes[i] = Math.floor(rng() * 256);
    }
  }
  let out = '';
  for (let i = 0; i < 8; i++) {
    out += SEED_ALPHABET[bytes[i] % SEED_ALPHABET.length];
    if (i === 3) out += '-';
  }
  return out;
}

export class SeedManager {
  public readonly seedString: string;
  public readonly rootSeed: number;

  constructor(seed?: string, versionSalt = 'EIGHT_V1') {
    this.seedString = seed ? normalizeSeedString(seed) : generateRandomSeedString();
    this.rootSeed = hashStringToUint32(`${versionSalt}::${this.seedString}`);
  }

  /**
   * Derive a deterministic unsigned 32-bit sub-seed for a named subsystem stream.
   */
  public getStreamSeed(streamName: string): number {
    return hashStringToUint32(`${this.rootSeed}::${streamName}`);
  }

  /**
   * Create an independent Mulberry32 PRNG for a named subsystem stream.
   */
  public createStream(streamName: string): RngFn {
    return createMulberry32(this.getStreamSeed(streamName));
  }

  /**
   * Deterministic coordinate float in [0, 1) scoped to a named subsystem stream.
   */
  public coordFloat(streamName: string, x: number, y: number, salt = 0): number {
    return hashCoordsFloat(this.getStreamSeed(streamName), x, y, salt);
  }

  /**
   * Deterministic random float in [min, max) from an rng stream.
   */
  public static range(rng: RngFn, min: number, max: number): number {
    return min + rng() * (max - min);
  }

  /**
   * Deterministic random integer in [min, max] inclusive from an rng stream.
   */
  public static int(rng: RngFn, min: number, max: number): number {
    return min + Math.floor(rng() * (max - min + 1));
  }

  /**
   * Derive seed-driven high-level world variation parameters using independent streams
   * so each seed produces genuinely distinct landmass geometry, mountain systems,
   * valley/flatland/plateau proportions, river shapes, biome weights, and forest structures.
   */
  public deriveV6MacroArchetype(
    worldSize: number,
    configVolcanicFreq: number
  ): V6MacroArchetype {
    const landRng = this.createStream(`${V6_STREAMS.LANDMASS}_macro`);
    const mtnRng = this.createStream(`${V6_STREAMS.MOUNTAINS}_macro`);
    const flatRng = this.createStream(`${V6_STREAMS.FLATLANDS}_macro`);
    const waterRng = this.createStream(`${V6_STREAMS.WATER}_macro`);
    const climRng = this.createStream(`${V6_STREAMS.CLIMATE}_macro`);
    const vegRng = this.createStream(`${V6_STREAMS.VEGETATION}_macro`);
    const geoRng = this.createStream(`${V6_STREAMS.GEOLOGY}_macro`);
    const volcRng = this.createStream(`${V6_STREAMS.VOLCANOES}_macro`);

    const landmassStyles: LandmassStyle[] = [
      'continental_heartland',
      'twin_subcontinents',
      'highland_crescent',
      'archipelago_basin',
      'inland_sea_ring',
    ];
    const landmassStyle = pickWeighted(landmassStyles, [0.28, 0.22, 0.20, 0.14, 0.16], landRng());
    const continentAngle = landRng() * Math.PI * 2;
    const continentAspect = 0.72 + landRng() * 0.62;
    const seaLevelBias = (landRng() - 0.5) * 0.06;
    const inlandSeaStrength =
      landmassStyle === 'inland_sea_ring' ? 0.55 + landRng() * 0.3 : landRng() * 0.22;

    const mountainStyles: MountainStyle[] = [
      'central_spine',
      'separated_ranges',
      'perimeter_cordillera',
      'plateau_massifs',
    ];
    const mountainStyle = pickWeighted(mountainStyles, [0.28, 0.32, 0.20, 0.20], mtnRng());
    const mountainFreqMult = 0.78 + mtnRng() * 0.52;
    const mountainHeightMult = 0.85 + mtnRng() * 0.34;

    const rangeCount =
      mountainStyle === 'central_spine'
        ? 1 + (mtnRng() < 0.45 ? 1 : 0)
        : mountainStyle === 'separated_ranges'
          ? 2 + Math.floor(mtnRng() * 2)
          : 2 + Math.floor(mtnRng() * 2);

    const mountainRanges: MountainRangeAxis[] = [];
    const half = worldSize * 0.5;
    for (let i = 0; i < rangeCount; i++) {
      let cx = half;
      let cy = half;
      if (mountainStyle === 'central_spine' && i === 0) {
        cx = half + (mtnRng() - 0.5) * worldSize * 0.14;
        cy = half + (mtnRng() - 0.5) * worldSize * 0.14;
      } else if (mountainStyle === 'perimeter_cordillera') {
        const ang = (i / Math.max(1, rangeCount)) * Math.PI * 2 + mtnRng() * 0.9;
        const rad = worldSize * (0.28 + mtnRng() * 0.10);
        cx = half + Math.cos(ang) * rad;
        cy = half + Math.sin(ang) * rad;
      } else {
        const ang = (i / Math.max(1, rangeCount)) * Math.PI * 2 + mtnRng() * 1.4;
        const rad = worldSize * (0.14 + mtnRng() * 0.23);
        cx = half + Math.cos(ang) * rad;
        cy = half + Math.sin(ang) * rad;
      }
      const theta = mtnRng() * Math.PI;
      mountainRanges.push({
        cx,
        cy,
        dirX: Math.cos(theta),
        dirY: Math.sin(theta),
        length: worldSize * (0.22 + mtnRng() * 0.24),
        width: worldSize * (0.055 + mtnRng() * 0.055),
        amplitude: 0.72 + mtnRng() * 0.48,
        curveFreq: 0.005 + mtnRng() * 0.009,
        curveAmp: 18 + mtnRng() * 44,
      });
    }

    const valleyBias = 0.75 + flatRng() * 0.6;
    const flatlandBias = 0.80 + flatRng() * 0.65;
    const plateauBias =
      mountainStyle === 'plateau_massifs' ? 1.25 + flatRng() * 0.45 : 0.70 + flatRng() * 0.65;

    const baseVolc = Math.round((2 + volcRng() * 2.4) * configVolcanicFreq);
    const volcanoCount = Math.max(1, Math.min(6, baseVolc));

    const hydrologyStyles: HydrologyStyle[] = [
      'broad_river_delta',
      'glacial_lake_chain',
      'braided_lowlands',
      'deep_lakes_sparse_streams',
    ];
    const hydrologyStyle = pickWeighted(hydrologyStyles, [0.3, 0.24, 0.26, 0.2], waterRng());
    const riverDensityMult =
      hydrologyStyle === 'braided_lowlands'
        ? 1.25 + waterRng() * 0.3
        : hydrologyStyle === 'deep_lakes_sparse_streams'
          ? 0.7 + waterRng() * 0.25
          : 0.9 + waterRng() * 0.35;
    const lakeCoverageMult =
      hydrologyStyle === 'glacial_lake_chain' || hydrologyStyle === 'deep_lakes_sparse_streams'
        ? 1.15 + waterRng() * 0.35
        : 0.8 + waterRng() * 0.35;

    const forestStyles: ForestStyle[] = [
      'dense_old_growth',
      'prairie_savanna_patchwork',
      'concentrated_woodland_belts',
      'balanced_mosaics',
    ];
    const forestStyle = pickWeighted(forestStyles, [0.25, 0.25, 0.25, 0.25], vegRng());
    const globalForestBias =
      forestStyle === 'dense_old_growth'
        ? 0.12 + vegRng() * 0.1
        : forestStyle === 'prairie_savanna_patchwork'
          ? -0.14 + vegRng() * 0.08
          : (vegRng() - 0.5) * 0.12;
    const forestContrast =
      forestStyle === 'concentrated_woodland_belts' ? 1.35 + vegRng() * 0.3 : 0.9 + vegRng() * 0.3;

    // Subtle per-biome suitability multipliers (keeps all 9 biomes viable while varying proportions)
    const biomeBias: number[] = [];
    for (let b = 0; b < 9; b++) {
      biomeBias.push(0.78 + climRng() * 0.46);
    }
    // Keep habitable starter biomes strong enough for comfortable spawning
    biomeBias[0] = Math.max(0.92, biomeBias[0]); // Forest
    biomeBias[3] = Math.max(0.88, biomeBias[3]); // Meadow

    const tempGlobalShift = (climRng() - 0.5) * 0.12;
    const moistGlobalShift = (climRng() - 0.5) * 0.12;
    const geoRichnessBias = 0.85 + geoRng() * 0.35;

    return {
      landmassStyle,
      continentAngle,
      continentAspect,
      seaLevelBias,
      inlandSeaStrength,
      mountainStyle,
      mountainFreqMult,
      mountainHeightMult,
      mountainRanges,
      valleyBias,
      flatlandBias,
      plateauBias,
      volcanoCount,
      hydrologyStyle,
      riverDensityMult,
      lakeCoverageMult,
      forestStyle,
      globalForestBias,
      forestContrast,
      biomeBias,
      tempGlobalShift,
      moistGlobalShift,
      geoRichnessBias,
    };
  }
}
