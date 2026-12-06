import { BiomeId, PropKind, ResourceNodeKind, TreeVariant, VegetationInstance } from '../world/types';
import type { SeasonId } from '../systems/SeasonalManager';

/**
 * Full 8-stage biological tree lifecycle required by EIGHT V7.1.
 */
export type TreeStage =
  | 'seed'
  | 'sprout'
  | 'sapling'
  | 'young'
  | 'mature'
  | 'old'
  | 'dead'
  | 'fallen';

export type FallenDecayStage = 0 | 1 | 2 | 3; // 0: fresh log, 1: mossy weathered, 2: rotting fungal, 3: humus mound (soon gone)
export type StumpDecayStage = 0 | 1 | 2; // 0: fresh stump, 1: mossy stump, 2: crumbling rotting stump

/**
 * Full wild plant lifecycle stages.
 */
export type PlantStage =
  | 'seed'
  | 'sprout'
  | 'small'
  | 'growing'
  | 'mature'
  | 'flowering'
  | 'fruiting'
  | 'withered'
  | 'dead';

export type PlantBiologyType = 'annual' | 'perennial' | 'evergreen_hardy';

export type SeedDispersalMethod = 'gravity' | 'wind' | 'wildlife';

export type SoilType =
  | 'loam'
  | 'sandy'
  | 'peat'
  | 'clay'
  | 'alpine_rock'
  | 'volcanic_ash'
  | 'alluvial';

export interface SoilSample {
  gx: number;
  gy: number;
  soilType: SoilType;
  /** Current available soil water [0..1] */
  moisture: number;
  /** Composite soil fertility [0..1] derived from nutrients, organic matter & soil type */
  fertility: number;
  /** Mineral/nitrogen nutrient pool [0..1] */
  nutrients: number;
  /** Decomposing humus & leaf litter [0..1] */
  organicMatter: number;
  /** Local ambient ground temperature in °C (-18..48) */
  temperatureC: number;
  /** Normalized comfort temperature [0..100] */
  temperatureNorm: number;
  /** Moisture retention factor [0.3..1.4] */
  retention: number;
  /** Drainage speed factor [0.4..1.8] */
  drainage: number;
}

export interface SoilDelta {
  /** Quantized 2x2 cell key */
  cellKey: number;
  /** Delta from baseline moisture [-0.7..0.7] */
  moistureDelta: number;
  /** Delta from baseline organic matter [-0.4..0.6] */
  organicDelta: number;
  /** Delta from baseline nutrients [-0.5..0.5] */
  nutrientDelta: number;
  /** Last game minute this cell was updated */
  lastGameMin: number;
}

export interface SuitabilityResult {
  score: number; // 0..1.5 growth multiplier
  limitingFactor: string;
}

export interface TreeSpeciesProfile {
  speciesId: string;
  label: string;
  baseVariant: TreeVariant | 'apple_tree' | 'banana_tree' | 'coconut_palm';
  styleFamily: 'deciduous' | 'pine' | 'palm' | 'willow' | 'arid' | 'volcanic';
  isEvergreen: boolean;
  growthSpeedMult: number;
  /** Base game-minutes required per stage under 1.0x suitability */
  stageDurationsMin: {
    seed: number;
    sprout: number;
    sapling: number;
    young: number;
    mature: number;
    old: number;
    dead: number;
    fallen: number;
  };
  maxScale: number;
  preferredMoisture: [number, number];
  preferredFertility: number;
  preferredTempC: [number, number];
  preferredSoils: readonly SoilType[];
  preferredBiomes: readonly BiomeId[];
  seedDispersalRadius: number;
  seedDispersalMethod: SeedDispersalMethod;
  seedIntervalGameMin: number;
  fruitingSeasons: readonly SeasonId[];
  crowdingRadius: number;
  canopyRadius: number;
  woodYield: number;
  seedItemId?: string;
}

export interface PlantSpeciesProfile {
  speciesId: string;
  label: string;
  biologyType: PlantBiologyType;
  regrowsAfterHarvest: boolean;
  winterBehavior: 'dormant' | 'die' | 'evergreen';
  stageDurationsMin: {
    seed: number;
    sprout: number;
    small: number;
    growing: number;
    mature: number;
    flowering: number;
    fruiting: number;
    withered: number;
  };
  preferredMoisture: [number, number];
  preferredFertility: number;
  preferredTempC: [number, number];
  preferredSoils: readonly SoilType[];
  preferredBiomes: readonly BiomeId[];
  floweringSeasons: readonly SeasonId[];
  fruitingSeasons: readonly SeasonId[];
  wildlifeEdible: boolean;
  wildlifeNutrition: number;
  seedDispersalChance: number;
  spreadRadius: number;
  crowdingRadius: number;
  yieldItemId?: string;
  seedItemId?: string;
}

/**
 * Persistent lifecycle record for either a baseline V6 deterministic node (keyed by nodeId)
 * or a dynamically spawned entity (seedling, fallen tree, wild sprout, succession grass).
 */
export interface EcoEntityRecord {
  id: string;
  isBaselineNode: boolean;
  kind: 'tree' | 'plant' | 'log';
  speciesId: string;
  resourceKind: ResourceNodeKind;
  textureKey: string;
  emptyTextureKey?: string;
  shadowKey: string;
  tileX: number;
  tileY: number;
  elevTier: number;
  baseScale: number;
  flipX: boolean;
  baseCollisionRadius: number;
  shadowScale: number;
  maxHp?: number;
  dropItemId?: string;
  seedItemId?: string;
  isRareNode?: boolean;
  harvestLabel?: string;

  // Biological lifecycle state
  treeStage?: TreeStage;
  stumpDecay?: StumpDecayStage;
  isStump?: boolean;
  fallenDecay?: FallenDecayStage;
  plantStage?: PlantStage;
  dormant?: boolean;
  stageProgress: number; // 0..1 within current stage
  ageGameMin: number;
  health: number; // 0..100
  lastSeedGameMin: number;
  lastUpdateGameMin: number;
  removed?: boolean;
}

/**
 * 64x64 tile macro region (16x16 grid = 256 regions across 1024x1024 world).
 * Tracks statistical ecological health, flora cover, soil averages, and wildlife capacity
 * even when chunks are unloaded and far from the player.
 */
export interface EcoMacroRegion {
  rx: number;
  ry: number;
  dominantBiome: BiomeId;
  /** Estimated active live trees in region */
  treeCount: number;
  /** Baseline target tree capacity */
  treeCapacity: number;
  /** Estimated wild plants / bushes in region */
  plantCount: number;
  plantCapacity: number;
  /** Average regional moisture bias [-0.3..0.3] */
  moistureBias: number;
  /** Average organic matter richness [0..1] */
  organicRichness: number;
  /** Wildlife population estimate & carrying capacity */
  wildlifeCount: number;
  wildlifeCapacity: number;
  /** Herbivore grazing pressure [0..1] */
  grazingPressure: number;
  /** Recent wildlife births / deaths / migrations for telemetry */
  birthsAccum: number;
  migrationsAccum: number;
  lastSimGameMin: number;
}

export interface EcoInspectorEntityInfo {
  id: string;
  kind: 'tree' | 'plant' | 'log' | 'stump' | 'rock';
  speciesLabel: string;
  stageLabel: string;
  progressPct: number;
  health: number;
  suitabilityScore: number;
  limitingFactor: string;
  tileX: number;
  tileY: number;
  distTiles: number;
  isBaseline: boolean;
}

export interface EcoInspectorWildlifeInfo {
  uid: string;
  speciesLabel: string;
  ageStage: 'baby' | 'adult';
  aiState: string;
  hunger: number;
  thirst: number;
  rest: number;
  safety: number;
  social: number;
  targetLabel: string;
  tileX: number;
  tileY: number;
  distTiles: number;
}

export interface EcoSimTelemetry {
  totalTrackedNodes: number;
  dynamicEntities: number;
  activeEntitiesInLoadedChunks: number;
  loadedChunkCount: number;
  macroRegionsSimulated: number;
  modifiedSoilCells: number;
  activeWildlifeCount: number;
  worldWildlifeCarryingCapacity: number;
  totalBirths: number;
  totalDeaths: number;
  totalMigrations: number;
  lastTickMs: number;
  avgTickMs: number;
  currentSeason: SeasonId;
  weatherWetness: number;
}

export interface EcoInspectorSnapshot {
  soil: SoilSample;
  nearestEntity: EcoInspectorEntityInfo | null;
  nearestAnimal: EcoInspectorWildlifeInfo | null;
  telemetry: EcoSimTelemetry;
  regionSummary: {
    rx: number;
    ry: number;
    trees: string;
    plants: string;
    wildlife: string;
    organicPct: number;
  } | null;
}

export interface EcosystemSavePayload {
  version: 1;
  lastSimGameMin: number;
  /** Sparse modified/active baseline or dynamic ecosystem entities */
  entities: EcoEntityRecord[];
  /** Sparse modified 2x2 soil cells */
  soilDeltas: SoilDelta[];
  /** Compact 256 macro region stats */
  macroRegions: Array<{
    rx: number;
    ry: number;
    tc: number;
    pc: number;
    mb: number;
    or: number;
    wc: number;
    gp: number;
    lm: number;
  }>;
  counters: {
    births: number;
    deaths: number;
    migrations: number;
  };
}

export interface RuntimePropVisualState {
  prop: VegetationInstance;
  stageLabel: string;
  isWalkable: boolean;
  isHarvestableFlora: boolean;
  scaleMult: number;
  tintHex?: number;
  alpha: number;
}
