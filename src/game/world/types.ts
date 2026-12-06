import type { WorldGenV6Config } from '../config/worldGenV6Config';
import type { EcoInspectorSnapshot } from '../ecosystem/EcosystemTypes';

export enum BiomeId {
  Forest = 0,
  Desert = 1,
  SnowyMountains = 2,
  Meadow = 3,
  FruitGrove = 4,
  Jungle = 5,
  Swamp = 6,
  RockyHighlands = 7,
  Volcanic = 8,
}

export const BIOME_LABELS: Record<BiomeId, string> = {
  [BiomeId.Forest]: 'Forest',
  [BiomeId.Desert]: 'Desert',
  [BiomeId.SnowyMountains]: 'Snowy Mountains',
  [BiomeId.Meadow]: 'Meadow',
  [BiomeId.FruitGrove]: 'Fruit Grove',
  [BiomeId.Jungle]: 'Jungle',
  [BiomeId.Swamp]: 'Swamp',
  [BiomeId.RockyHighlands]: 'Rocky Highlands',
  [BiomeId.Volcanic]: 'Volcanic',
};

export const BIOME_MAP_COLORS: Record<BiomeId, string> = {
  [BiomeId.Forest]: '#4e8a45',
  [BiomeId.Desert]: '#d6b472',
  [BiomeId.SnowyMountains]: '#d9eaf5',
  [BiomeId.Meadow]: '#7bb356',
  [BiomeId.FruitGrove]: '#649e44',
  [BiomeId.Jungle]: '#2a6f3d',
  [BiomeId.Swamp]: '#526348',
  [BiomeId.RockyHighlands]: '#7d7a74',
  [BiomeId.Volcanic]: '#3f3331',
};

export enum WaterType {
  None = 0,
  River = 1,
  Lake = 2,
  Pond = 3,
}

export enum WaterDepth {
  Land = 0,
  Shallow = 1,
  Medium = 2,
  Deep = 3,
}

/** Per-tile overlay/geographical bitflags packed into WorldData.tileFlags */
export enum TileFlag {
  None = 0,
  Path = 1 << 0,
  MountainTrail = 1 << 1,
  PassRamp = 1 << 2,
  FrozenWater = 1 << 3,
  Lava = 1 << 4,
  Landmark = 1 << 5,
  Clearing = 1 << 6,
}

export interface WorldLandmark {
  id: string;
  name: string;
  kind:
    | 'caldera'
    | 'alpine_peaks'
    | 'waterfall_basin'
    | 'highland_plateau'
    | 'fruit_glade'
    | 'jungle_canopy'
    | 'sunken_marsh'
    | 'desert_oasis'
    | 'standing_stones'
    | 'meadow_clearing';
  biome: BiomeId;
  tileX: number;
  tileY: number;
  elevTier: number;
  radius: number;
}

export type TreeVariant =
  | 'normal_green'
  | 'normal_deep'
  | 'oak'
  | 'birch'
  | 'pine'
  | 'pine_snow'
  | 'autumn_orange'
  | 'autumn_yellow'
  | 'desert_dry'
  | 'desert_sparse'
  | 'snow_frosted'
  | 'winter_bare'
  | 'jungle_canopy'
  | 'swamp_willow'
  | 'volcanic_scorched';

export type PropKind = 'tree' | 'bush' | 'rock' | 'log' | 'plant' | 'ground';

export type ResourceNodeKind =
  | 'tree'
  | 'fruit_tree'
  | 'banana_tree'
  | 'coconut_palm'
  | 'rock'
  | 'coal_rock'
  | 'copper_rock'
  | 'iron_rock'
  | 'tin_rock'
  | 'silver_rock'
  | 'gold_rock'
  | 'crystal_rock'
  | 'mineral_rock'
  | 'berry_bush'
  | 'carrot'
  | 'potato'
  | 'tomato'
  | 'cabbage'
  | 'corn'
  | 'onion'
  | 'mushroom'
  | 'wild_crop'
  | 'wild_fruit'
  | 'magic_flora'
  | 'relic_pickup'
  | 'branch'
  | 'stone_pickup'
  | 'fiber'
  | 'herb'
  | 'decor';

export interface VegetationInstance {
  id: number;
  /** Stable deterministic global identifier for persistent save/load tracking */
  nodeId: string;
  kind: PropKind;
  resourceKind: ResourceNodeKind;
  textureKey: string;
  /** Visual texture when harvested (apples picked, berries gathered, veggies harvested) */
  emptyTextureKey?: string;
  shadowKey: string;
  /** Global floating-point tile coordinate of ground anchor */
  tileX: number;
  tileY: number;
  /** Integer tile elevation tier at ground anchor */
  elevTier: number;
  /** Slight deterministic scale multiplier for silhouette diversity */
  scale: number;
  /** Mirror horizontally for extra non-repetitive silhouettes */
  flipX: boolean;
  /** Solid ground collision radius in tiles (0 = walkable) */
  collisionRadius: number;
  /** Optional subtle vertical shadow offset in art pixels */
  shadowScale: number;
  /** Maximum durability hits for trees/rocks */
  maxHp?: number;
  /** Game-minutes before harvested fruit/berries/veggies/ground items regrow */
  regenGameMin?: number;
  /** Optional V5 direct drop item ID (e.g. copper_ore, moonpetal, strawberry, copper_relic) */
  dropItemId?: string;
  /** Optional V5 bonus seed item ID for wild crops/fruits */
  seedItemId?: string;
  /** Marks rare ore/gem/relic/flora nodes for Rare Detection & Resource Detection spells */
  isRareNode?: boolean;
  /** Optional V8 explicit tree species variant for footprint, occlusion & wood-drop resolution */
  treeVariant?: TreeVariant;
  /** Optional friendly action label override (e.g. 'Pick Strawberry') */
  harvestLabel?: string;
}

export interface SpawnPoint {
  tileX: number;
  tileY: number;
  elevTier: number;
}

export interface BiomeCoverageStats {
  forestPct: number;
  desertPct: number;
  snowPct: number;
  meadowPct: number;
  fruitGrovePct: number;
  junglePct: number;
  swampPct: number;
  rockyPct: number;
  volcanicPct: number;
  waterPct: number;
  frozenWaterPct: number;
  lavaPct: number;
  riverTiles: number;
  lakeTiles: number;
  pondTiles: number;
  waterfallTiles: number;
  pathTiles: number;
  landmarkCount: number;
}

export interface ExplorationSnapshot {
  gridSize: number;
  exploredPct: number;
  discoveredLandmarks: string[];
}

export type V6DebugLayerId =
  | 'landmass'
  | 'continental'
  | 'regional'
  | 'final_elevation'
  | 'slope'
  | 'flatland'
  | 'mountain'
  | 'valley'
  | 'plateau'
  | 'volcanic'
  | 'main_water'
  | 'isolated_pond'
  | 'water_connectivity'
  | 'temperature'
  | 'moisture'
  | 'biome'
  | 'tree_density'
  | 'vegetation_density'
  | 'geological_region'
  | 'resource_deposit'
  | 'object_placement';

export type LandformKind =
  | 0 // Ocean / Deep Basin
  | 1 // Lowland
  | 2 // Flatland
  | 3 // Valley
  | 4 // Hill
  | 5 // Plateau
  | 6 // Mountain
  | 7; // Volcanic

export type FlatlandSubtype =
  | 0 // Not flatland
  | 1 // Open Plains
  | 2 // Grassland Flats
  | 3 // Forest Clearing Flats
  | 4 // Lowland Riverine Flats
  | 5 // Elevated Flat Plateau
  | 6 // Inter-Hill Foothill Flats
  | 7; // Flat Valley Floor

export interface V6ValidationCheck {
  readonly id: string;
  readonly label: string;
  readonly passed: boolean;
  readonly severity: 'critical' | 'warning' | 'info';
  readonly detail: string;
}

export interface V6ValidationReport {
  readonly passed: boolean;
  readonly qualityScore: number; // 0..100
  readonly checks: readonly V6ValidationCheck[];
  readonly warnings: readonly string[];
  readonly errors: readonly string[];
  readonly repairActions: readonly string[];
  readonly mainWaterTier: number;
  readonly mainWaterViolations: number;
  readonly isolatedPondCount: number;
  readonly pondConnectivityViolations: number;
  readonly steepCliffTilePct: number;
  readonly biomeFragmentationPct: number;
}

export interface V6StageTiming {
  readonly stage: string;
  readonly ms: number;
}

export interface V6ArchetypeSummary {
  readonly landmassStyle: string;
  readonly mountainStyle: string;
  readonly hydrologyStyle: string;
  readonly forestStyle: string;
  readonly volcanoCount: number;
  readonly mountainRanges: number;
  readonly globalMainWaterTier: number;
}

export interface V6WorldMetadata {
  readonly version: 6;
  readonly globalMainWaterTier: number;
  readonly config?: WorldGenV6Config;
  readonly configSummary: Record<string, number | string | boolean>;
  readonly archetype: V6ArchetypeSummary;
  readonly stageTimings: readonly V6StageTiming[];
  readonly validation: V6ValidationReport;
  readonly debugLayerSize: number; // 256 (each layer is 256x256 Uint8Array = 65KB)
  readonly debugLayers: Record<V6DebugLayerId, Uint8Array>;
  /** Full-res 1024x1024 compact auxiliary fields for seamless V6 chunk & vegetation generation */
  readonly slopeMap: Float32Array;
  readonly landformMap: Uint8Array;
  readonly flatlandMask: Uint8Array; // 0..255
  readonly flatlandType: Uint8Array; // FlatlandSubtype (0..7)
  readonly forestDensityClass: Uint8Array; // 0..6 (7 distinct forest density levels)
  readonly geoRegion: Uint8Array; // Geological strata region ID (0..7)
  readonly resourceDepositField: Uint8Array; // 0..255 cluster field
}

/**
 * Compact global 1024 x 1024 environmental maps stored in flat TypedArrays.
 * All chunk rendering, collision queries, and vegetation placement read from these arrays.
 */
export interface WorldData {
  readonly seed: string;
  readonly rootSeed: number;
  readonly worldGenVersion: number;
  readonly size: number;
  readonly chunkSize: number;
  readonly chunksPerSide: number;

  /** Normalized continuous elevation [0, 1] */
  readonly elevation: Float32Array;
  /** Discrete isometric terrace level [0..MAX_ELEV_TIER] */
  readonly elevTier: Uint8Array;
  /** Normalized continuous temperature [0, 1] */
  readonly temperature: Float32Array;
  /** Normalized continuous moisture [0, 1] (includes riverbank humidity boost) */
  readonly moisture: Float32Array;
  /** Geothermal heat around volcanic calderas [0..255] */
  readonly volcanicHeat: Uint8Array;
  /** Primary dominant biome id (0..8) */
  readonly biome: Uint8Array;
  /** Secondary neighbor biome id for smooth organic transitions (0..8) */
  readonly secondaryBiome: Uint8Array;
  /** Secondary biome blend strength toward border (0..255, max ~127 at exact midpoint) */
  readonly secondaryBlend: Uint8Array;
  /** Per-tile overlay flags (paths, trails, mountain passes, frozen water, lava, landmarks, clearings) */
  readonly tileFlags: Uint8Array;
  /** Water classification (0=None, 1=River, 2=Lake, 3=Pond) */
  readonly waterType: Uint8Array;
  /** Water depth (0=Land, 1=Shallow, 2=Medium, 3=Deep) */
  readonly waterDepth: Uint8Array;
  /** Bitmask of waterfall drops (bit 1 = left face drop to gy+1, bit 2 = right face drop to gx+1) */
  readonly waterfallMask: Uint8Array;
  /** D8 flow accumulation (clamped to Uint16 for width & river queries) */
  readonly flowAccum: Uint16Array;
  /** Downstream D8 direction per tile (0..7 matching D8_DX/D8_DY, -1 = none/sink) */
  readonly flowDir: Int8Array;
  /** Precomputed local vegetation density field [0..255] */
  readonly vegDensity: Uint8Array;
  /** Autumn accent field [0..255] for coherent orange/yellow forest groves */
  readonly autumnField: Uint8Array;
  /** Named geographical landmarks across the world */
  readonly landmarks: WorldLandmark[];
  /** Validated initial spawn point inside Forest/Meadow biome */
  readonly spawn: SpawnPoint;
  /** Generation telemetry */
  readonly generationMs: number;
  readonly stats: BiomeCoverageStats;
  /** Present on V6 worlds for advanced subsystem hooks & developer world-gen inspector */
  readonly v6Data?: V6WorldMetadata;
}

export type GenerationStageCallback = (stage: string, progress: number) => void;

export interface DebugSnapshot {
  seed: string;
  tileX: number;
  tileY: number;
  elevTier: number;
  biome: string;
  secondaryBiome: string;
  biomeBlendPct: number;
  waterLabel: string;
  tileFeature: string;
  chunkX: number;
  chunkY: number;
  loadedChunks: number;
  totalChunks: number;
  fps: number;
  generationStatus: string;
  rendererType: string;
  zoom: number;
  exploredPct: number;
  stats: BiomeCoverageStats;
  ecosystem?: EcoInspectorSnapshot;
  /** V8 live performance telemetry */
  avgFrameMs?: number;
  maxFrameMs?: number;
  updateMs?: number;
  visibleSprites?: number;
  activeParticles?: number;
  heapUsedMb?: number;
  heapLimitMb?: number;
}
