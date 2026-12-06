/**
 * Centralized, tunable V6 World Generation Configuration with safe clamped ranges.
 * All macro terrain, hydrology, climate, biome, forest, plant, geology, and resource
 * parameters are defined here so seed-driven archetypes and tuning presets remain coherent.
 */

export interface WorldGenV6Config {
  readonly globalMainWaterTier: number;
  readonly terrain: {
    readonly mountainFrequency: number;
    readonly mountainSize: number;
    readonly mountainHeight: number;
    readonly hillFrequency: number;
    readonly flatlandFrequency: number;
    readonly flatlandSize: number;
    readonly plateauFrequency: number;
    readonly valleyFrequency: number;
    readonly volcanicFrequency: number;
    readonly continentalWeight: number;
    readonly regionalWeight: number;
    readonly landformWeight: number;
    readonly surfaceWeight: number;
    readonly detailWeight: number;
    readonly hydraulicIterations: number;
    readonly thermalIterations: number;
  };
  readonly hydrology: {
    readonly riverFrequency: number;
    readonly lakeFrequency: number;
    readonly isolatedPondFrequency: number;
    readonly minIsolatedPondBufferTiles: number;
    readonly pondTilesMin: number;
    readonly pondTilesMax: number;
  };
  readonly climate: {
    readonly biomeSize: number;
    readonly biomeDistributionSpread: number;
    readonly markovSmoothingPasses: number;
  };
  readonly ecology: {
    readonly forestDensity: number;
    readonly treeClustering: number;
    readonly treeSpacing: number;
    readonly plantDensity: number;
    readonly envObjectDensity: number;
  };
  readonly geology: {
    readonly regionSize: number;
    readonly resourceRarity: number;
    readonly depositSize: number;
  };
}

export interface V6ParamRange {
  readonly min: number;
  readonly max: number;
  readonly defaultValue: number;
}

export const V6_PARAM_RANGES = {
  globalMainWaterTier: { min: 1, max: 3, defaultValue: 2 },
  mountainFrequency: { min: 0.4, max: 2.0, defaultValue: 1.0 },
  mountainSize: { min: 0.5, max: 1.8, defaultValue: 1.0 },
  mountainHeight: { min: 0.55, max: 1.45, defaultValue: 1.0 },
  hillFrequency: { min: 0.4, max: 2.0, defaultValue: 1.0 },
  flatlandFrequency: { min: 0.4, max: 2.2, defaultValue: 1.05 },
  flatlandSize: { min: 0.5, max: 1.9, defaultValue: 1.05 },
  plateauFrequency: { min: 0.3, max: 2.0, defaultValue: 1.0 },
  valleyFrequency: { min: 0.4, max: 2.0, defaultValue: 1.0 },
  volcanicFrequency: { min: 0.25, max: 2.0, defaultValue: 1.0 },
  biomeSize: { min: 0.5, max: 1.9, defaultValue: 1.0 },
  biomeDistributionSpread: { min: 0.4, max: 1.6, defaultValue: 1.0 },
  forestDensity: { min: 0.35, max: 1.85, defaultValue: 1.0 },
  treeClustering: { min: 0.2, max: 1.8, defaultValue: 1.0 },
  treeSpacing: { min: 0.72, max: 1.5, defaultValue: 1.0 },
  plantDensity: { min: 0.4, max: 1.8, defaultValue: 1.0 },
  riverFrequency: { min: 0.4, max: 1.9, defaultValue: 1.0 },
  lakeFrequency: { min: 0.4, max: 2.0, defaultValue: 1.0 },
  isolatedPondFrequency: { min: 0.3, max: 2.0, defaultValue: 1.0 },
  regionSize: { min: 0.5, max: 1.9, defaultValue: 1.0 },
  resourceRarity: { min: 0.5, max: 1.8, defaultValue: 1.0 },
  depositSize: { min: 0.5, max: 1.9, defaultValue: 1.0 },
  envObjectDensity: { min: 0.4, max: 1.8, defaultValue: 1.0 },
} as const satisfies Record<string, V6ParamRange>;

export const DEFAULT_V6_CONFIG: WorldGenV6Config = {
  globalMainWaterTier: V6_PARAM_RANGES.globalMainWaterTier.defaultValue,
  terrain: {
    mountainFrequency: V6_PARAM_RANGES.mountainFrequency.defaultValue,
    mountainSize: V6_PARAM_RANGES.mountainSize.defaultValue,
    mountainHeight: V6_PARAM_RANGES.mountainHeight.defaultValue,
    hillFrequency: V6_PARAM_RANGES.hillFrequency.defaultValue,
    flatlandFrequency: V6_PARAM_RANGES.flatlandFrequency.defaultValue,
    flatlandSize: V6_PARAM_RANGES.flatlandSize.defaultValue,
    plateauFrequency: V6_PARAM_RANGES.plateauFrequency.defaultValue,
    valleyFrequency: V6_PARAM_RANGES.valleyFrequency.defaultValue,
    volcanicFrequency: V6_PARAM_RANGES.volcanicFrequency.defaultValue,
    continentalWeight: 0.52,
    regionalWeight: 0.27,
    landformWeight: 0.14,
    surfaceWeight: 0.05,
    detailWeight: 0.02,
    hydraulicIterations: 18000,
    thermalIterations: 5,
  },
  hydrology: {
    riverFrequency: V6_PARAM_RANGES.riverFrequency.defaultValue,
    lakeFrequency: V6_PARAM_RANGES.lakeFrequency.defaultValue,
    isolatedPondFrequency: V6_PARAM_RANGES.isolatedPondFrequency.defaultValue,
    minIsolatedPondBufferTiles: 7,
    pondTilesMin: 12,
    pondTilesMax: 45,
  },
  climate: {
    biomeSize: V6_PARAM_RANGES.biomeSize.defaultValue,
    biomeDistributionSpread: V6_PARAM_RANGES.biomeDistributionSpread.defaultValue,
    markovSmoothingPasses: 2,
  },
  ecology: {
    forestDensity: V6_PARAM_RANGES.forestDensity.defaultValue,
    treeClustering: V6_PARAM_RANGES.treeClustering.defaultValue,
    treeSpacing: V6_PARAM_RANGES.treeSpacing.defaultValue,
    plantDensity: V6_PARAM_RANGES.plantDensity.defaultValue,
    envObjectDensity: V6_PARAM_RANGES.envObjectDensity.defaultValue,
  },
  geology: {
    regionSize: V6_PARAM_RANGES.regionSize.defaultValue,
    resourceRarity: V6_PARAM_RANGES.resourceRarity.defaultValue,
    depositSize: V6_PARAM_RANGES.depositSize.defaultValue,
  },
};

function clampRange(val: number | undefined, range: V6ParamRange): number {
  const n = typeof val === 'number' && Number.isFinite(val) ? val : range.defaultValue;
  return n < range.min ? range.min : n > range.max ? range.max : n;
}

export type PartialWorldGenV6Config = {
  globalMainWaterTier?: number;
  terrain?: Partial<WorldGenV6Config['terrain']>;
  hydrology?: Partial<WorldGenV6Config['hydrology']>;
  climate?: Partial<WorldGenV6Config['climate']>;
  ecology?: Partial<WorldGenV6Config['ecology']>;
  geology?: Partial<WorldGenV6Config['geology']>;
};

export function sanitizeV6Config(partial?: PartialWorldGenV6Config): WorldGenV6Config {
  const p = partial ?? {};
  const t = p.terrain ?? {};
  const h = p.hydrology ?? {};
  const c = p.climate ?? {};
  const e = p.ecology ?? {};
  const g = p.geology ?? {};

  return {
    globalMainWaterTier: Math.round(clampRange(p.globalMainWaterTier, V6_PARAM_RANGES.globalMainWaterTier)),
    terrain: {
      mountainFrequency: clampRange(t.mountainFrequency, V6_PARAM_RANGES.mountainFrequency),
      mountainSize: clampRange(t.mountainSize, V6_PARAM_RANGES.mountainSize),
      mountainHeight: clampRange(t.mountainHeight, V6_PARAM_RANGES.mountainHeight),
      hillFrequency: clampRange(t.hillFrequency, V6_PARAM_RANGES.hillFrequency),
      flatlandFrequency: clampRange(t.flatlandFrequency, V6_PARAM_RANGES.flatlandFrequency),
      flatlandSize: clampRange(t.flatlandSize, V6_PARAM_RANGES.flatlandSize),
      plateauFrequency: clampRange(t.plateauFrequency, V6_PARAM_RANGES.plateauFrequency),
      valleyFrequency: clampRange(t.valleyFrequency, V6_PARAM_RANGES.valleyFrequency),
      volcanicFrequency: clampRange(t.volcanicFrequency, V6_PARAM_RANGES.volcanicFrequency),
      continentalWeight: DEFAULT_V6_CONFIG.terrain.continentalWeight,
      regionalWeight: DEFAULT_V6_CONFIG.terrain.regionalWeight,
      landformWeight: DEFAULT_V6_CONFIG.terrain.landformWeight,
      surfaceWeight: DEFAULT_V6_CONFIG.terrain.surfaceWeight,
      detailWeight: DEFAULT_V6_CONFIG.terrain.detailWeight,
      hydraulicIterations: DEFAULT_V6_CONFIG.terrain.hydraulicIterations,
      thermalIterations: DEFAULT_V6_CONFIG.terrain.thermalIterations,
    },
    hydrology: {
      riverFrequency: clampRange(h.riverFrequency, V6_PARAM_RANGES.riverFrequency),
      lakeFrequency: clampRange(h.lakeFrequency, V6_PARAM_RANGES.lakeFrequency),
      isolatedPondFrequency: clampRange(h.isolatedPondFrequency, V6_PARAM_RANGES.isolatedPondFrequency),
      minIsolatedPondBufferTiles: DEFAULT_V6_CONFIG.hydrology.minIsolatedPondBufferTiles,
      pondTilesMin: DEFAULT_V6_CONFIG.hydrology.pondTilesMin,
      pondTilesMax: DEFAULT_V6_CONFIG.hydrology.pondTilesMax,
    },
    climate: {
      biomeSize: clampRange(c.biomeSize, V6_PARAM_RANGES.biomeSize),
      biomeDistributionSpread: clampRange(c.biomeDistributionSpread, V6_PARAM_RANGES.biomeDistributionSpread),
      markovSmoothingPasses: DEFAULT_V6_CONFIG.climate.markovSmoothingPasses,
    },
    ecology: {
      forestDensity: clampRange(e.forestDensity, V6_PARAM_RANGES.forestDensity),
      treeClustering: clampRange(e.treeClustering, V6_PARAM_RANGES.treeClustering),
      treeSpacing: clampRange(e.treeSpacing, V6_PARAM_RANGES.treeSpacing),
      plantDensity: clampRange(e.plantDensity, V6_PARAM_RANGES.plantDensity),
      envObjectDensity: clampRange(e.envObjectDensity, V6_PARAM_RANGES.envObjectDensity),
    },
    geology: {
      regionSize: clampRange(g.regionSize, V6_PARAM_RANGES.regionSize),
      resourceRarity: clampRange(g.resourceRarity, V6_PARAM_RANGES.resourceRarity),
      depositSize: clampRange(g.depositSize, V6_PARAM_RANGES.depositSize),
    },
  };
}

export function flattenV6ConfigSummary(cfg: WorldGenV6Config): Record<string, number | string | boolean> {
  return {
    mainWaterTier: cfg.globalMainWaterTier,
    mountainFreq: Number(cfg.terrain.mountainFrequency.toFixed(2)),
    mountainSize: Number(cfg.terrain.mountainSize.toFixed(2)),
    mountainHeight: Number(cfg.terrain.mountainHeight.toFixed(2)),
    hillFreq: Number(cfg.terrain.hillFrequency.toFixed(2)),
    flatlandFreq: Number(cfg.terrain.flatlandFrequency.toFixed(2)),
    flatlandSize: Number(cfg.terrain.flatlandSize.toFixed(2)),
    plateauFreq: Number(cfg.terrain.plateauFrequency.toFixed(2)),
    valleyFreq: Number(cfg.terrain.valleyFrequency.toFixed(2)),
    volcanicFreq: Number(cfg.terrain.volcanicFrequency.toFixed(2)),
    biomeSize: Number(cfg.climate.biomeSize.toFixed(2)),
    biomeSpread: Number(cfg.climate.biomeDistributionSpread.toFixed(2)),
    forestDensity: Number(cfg.ecology.forestDensity.toFixed(2)),
    treeClustering: Number(cfg.ecology.treeClustering.toFixed(2)),
    treeSpacing: Number(cfg.ecology.treeSpacing.toFixed(2)),
    plantDensity: Number(cfg.ecology.plantDensity.toFixed(2)),
    riverFreq: Number(cfg.hydrology.riverFrequency.toFixed(2)),
    lakeFreq: Number(cfg.hydrology.lakeFrequency.toFixed(2)),
    pondFreq: Number(cfg.hydrology.isolatedPondFrequency.toFixed(2)),
    geoRegionSize: Number(cfg.geology.regionSize.toFixed(2)),
    resourceRarity: Number(cfg.geology.resourceRarity.toFixed(2)),
    depositSize: Number(cfg.geology.depositSize.toFixed(2)),
    envObjDensity: Number(cfg.ecology.envObjectDensity.toFixed(2)),
  };
}
