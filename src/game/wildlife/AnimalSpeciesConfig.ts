import { BiomeId } from '../world/types';

import type { SeasonId } from '../systems/SeasonalManager';

export type AnimalState =
  | 'idle'
  | 'wander'
  | 'walk'
  | 'run'
  | 'eat'
  | 'graze'
  | 'forage'
  | 'drink'
  | 'rest'
  | 'sleep'
  | 'explore'
  | 'alert'
  | 'flee'
  | 'seek_shelter'
  | 'socialize'
  | 'follow_parent'
  | 'reproduce'
  | 'care_offspring'
  | 'return_to_habitat'
  | 'migrate';

export type AnimalDiet = 'herbivore' | 'frugivore' | 'omnivore' | 'carnivore' | 'insectivore';

export interface SpeciesEcologyTraits {
  diet: AnimalDiet;
  breedingSeasons: readonly SeasonId[];
  maturityAgeMin: number;
  breedCooldownMin: number;
  hibernatesInWinter: boolean;
  preferLogShelter: boolean;
  preyIds: readonly string[];
}

export type AnimalSizeCategory = 'tiny' | 'small' | 'medium' | 'large';
export type DiurnalActivity = 'day' | 'night' | 'crepuscular' | 'any';
export type FleeStyle =
  | 'sprint'
  | 'hop_burst'
  | 'fly_away'
  | 'dive_water'
  | 'defensive_curl'
  | 'cautious_retreat';

export type MovementGait = 'walk' | 'hop' | 'fly' | 'slither' | 'waddle' | 'crawl';

export interface AnimalSpeciesConfig {
  readonly id: string;
  readonly name: string;
  readonly biomes: readonly BiomeId[];
  readonly prefersWaterEdge?: boolean;
  readonly canSwim: boolean;
  readonly canFly: boolean;
  readonly gait: MovementGait;
  readonly sizeCategory: AnimalSizeCategory;
  readonly diurnal: DiurnalActivity;
  /** Walk speed in tiles/sec */
  readonly walkSpeed: number;
  /** Run/flee speed in tiles/sec */
  readonly runSpeed: number;
  /** Distance (tiles) at which species enters alert state when player approaches */
  readonly alertRadius: number;
  /** Distance (tiles) at which species triggers flee behavior */
  readonly fleeRadius: number;
  readonly fleeStyle: FleeStyle;
  /** 0 = solitary, 1 = strong flocking/herding pull */
  readonly herdFactor: number;
  /** Spawn weight relative to other candidates in matching biome */
  readonly spawnWeight: number;
  /** Typical group size [min, max] when seeded in a chunk */
  readonly groupSize: readonly [number, number];
  /** Relative behavior weights when transitioning from idle/action */
  readonly behaviorWeights: {
    readonly wander: number;
    readonly eat: number;
    readonly drink: number;
    readonly rest: number;
    readonly sleep: number;
  };
}

export const WILDLIFE_SPECIES: readonly AnimalSpeciesConfig[] = [
  // ================= FOREST & WOODLAND (10) =================
  {
    id: 'deer',
    name: 'Woodland Deer',
    biomes: [BiomeId.Forest, BiomeId.Meadow, BiomeId.FruitGrove],
    canSwim: false,
    canFly: false,
    gait: 'walk',
    sizeCategory: 'large',
    diurnal: 'any',
    walkSpeed: 1.55,
    runSpeed: 4.5,
    alertRadius: 6.2,
    fleeRadius: 3.9,
    fleeStyle: 'sprint',
    herdFactor: 0.45,
    spawnWeight: 1.1,
    groupSize: [1, 3],
    behaviorWeights: { wander: 32, eat: 36, drink: 12, rest: 14, sleep: 6 },
  },
  {
    id: 'rabbit',
    name: 'Cottontail Rabbit',
    biomes: [BiomeId.Forest, BiomeId.Meadow, BiomeId.FruitGrove],
    canSwim: false,
    canFly: false,
    gait: 'hop',
    sizeCategory: 'small',
    diurnal: 'day',
    walkSpeed: 1.8,
    runSpeed: 4.4,
    alertRadius: 4.6,
    fleeRadius: 3.1,
    fleeStyle: 'hop_burst',
    herdFactor: 0.25,
    spawnWeight: 1.35,
    groupSize: [1, 3],
    behaviorWeights: { wander: 38, eat: 32, drink: 8, rest: 16, sleep: 6 },
  },
  {
    id: 'fox',
    name: 'Red Fox',
    biomes: [BiomeId.Forest, BiomeId.FruitGrove, BiomeId.RockyHighlands],
    canSwim: false,
    canFly: false,
    gait: 'walk',
    sizeCategory: 'medium',
    diurnal: 'crepuscular',
    walkSpeed: 1.85,
    runSpeed: 4.3,
    alertRadius: 5.5,
    fleeRadius: 3.4,
    fleeStyle: 'cautious_retreat',
    herdFactor: 0.05,
    spawnWeight: 0.9,
    groupSize: [1, 2],
    behaviorWeights: { wander: 44, eat: 14, drink: 10, rest: 20, sleep: 12 },
  },
  {
    id: 'wolf',
    name: 'Timber Wolf',
    biomes: [BiomeId.Forest, BiomeId.RockyHighlands, BiomeId.SnowyMountains],
    canSwim: false,
    canFly: false,
    gait: 'walk',
    sizeCategory: 'medium',
    diurnal: 'any',
    walkSpeed: 1.9,
    runSpeed: 4.2,
    alertRadius: 6.0,
    fleeRadius: 2.8,
    fleeStyle: 'cautious_retreat',
    herdFactor: 0.65,
    spawnWeight: 0.7,
    groupSize: [2, 3],
    behaviorWeights: { wander: 48, eat: 10, drink: 10, rest: 20, sleep: 12 },
  },
  {
    id: 'bear',
    name: 'Brown Bear',
    biomes: [BiomeId.Forest, BiomeId.RockyHighlands],
    prefersWaterEdge: true,
    canSwim: true,
    canFly: false,
    gait: 'walk',
    sizeCategory: 'large',
    diurnal: 'day',
    walkSpeed: 1.25,
    runSpeed: 3.2,
    alertRadius: 4.8,
    fleeRadius: 2.1,
    fleeStyle: 'cautious_retreat',
    herdFactor: 0,
    spawnWeight: 0.55,
    groupSize: [1, 1],
    behaviorWeights: { wander: 30, eat: 28, drink: 14, rest: 18, sleep: 10 },
  },
  {
    id: 'squirrel',
    name: 'Red Squirrel',
    biomes: [BiomeId.Forest, BiomeId.FruitGrove],
    canSwim: false,
    canFly: false,
    gait: 'hop',
    sizeCategory: 'tiny',
    diurnal: 'day',
    walkSpeed: 2.1,
    runSpeed: 4.6,
    alertRadius: 4.0,
    fleeRadius: 2.8,
    fleeStyle: 'hop_burst',
    herdFactor: 0.1,
    spawnWeight: 1.25,
    groupSize: [1, 2],
    behaviorWeights: { wander: 48, eat: 30, drink: 6, rest: 12, sleep: 4 },
  },
  {
    id: 'hedgehog',
    name: 'Hedgehog',
    biomes: [BiomeId.Forest, BiomeId.Meadow],
    canSwim: false,
    canFly: false,
    gait: 'crawl',
    sizeCategory: 'tiny',
    diurnal: 'night',
    walkSpeed: 0.95,
    runSpeed: 1.8,
    alertRadius: 3.2,
    fleeRadius: 2.2,
    fleeStyle: 'defensive_curl',
    herdFactor: 0,
    spawnWeight: 0.85,
    groupSize: [1, 2],
    behaviorWeights: { wander: 38, eat: 28, drink: 8, rest: 16, sleep: 10 },
  },
  {
    id: 'owl',
    name: 'Barn Owl',
    biomes: [BiomeId.Forest, BiomeId.FruitGrove, BiomeId.Swamp],
    canSwim: false,
    canFly: true,
    gait: 'fly',
    sizeCategory: 'small',
    diurnal: 'night',
    walkSpeed: 1.1,
    runSpeed: 4.6,
    alertRadius: 4.8,
    fleeRadius: 3.0,
    fleeStyle: 'fly_away',
    herdFactor: 0,
    spawnWeight: 0.75,
    groupSize: [1, 1],
    behaviorWeights: { wander: 36, eat: 14, drink: 6, rest: 28, sleep: 16 },
  },
  {
    id: 'woodpecker',
    name: 'Woodpecker',
    biomes: [BiomeId.Forest, BiomeId.FruitGrove],
    canSwim: false,
    canFly: true,
    gait: 'hop',
    sizeCategory: 'tiny',
    diurnal: 'day',
    walkSpeed: 1.4,
    runSpeed: 4.5,
    alertRadius: 4.2,
    fleeRadius: 2.7,
    fleeStyle: 'fly_away',
    herdFactor: 0.1,
    spawnWeight: 0.85,
    groupSize: [1, 2],
    behaviorWeights: { wander: 36, eat: 42, drink: 6, rest: 12, sleep: 4 },
  },
  {
    id: 'wild_boar',
    name: 'Wild Boar',
    biomes: [BiomeId.Forest, BiomeId.Swamp],
    canSwim: false,
    canFly: false,
    gait: 'walk',
    sizeCategory: 'medium',
    diurnal: 'any',
    walkSpeed: 1.45,
    runSpeed: 3.7,
    alertRadius: 4.6,
    fleeRadius: 2.5,
    fleeStyle: 'sprint',
    herdFactor: 0.35,
    spawnWeight: 0.8,
    groupSize: [1, 3],
    behaviorWeights: { wander: 34, eat: 38, drink: 12, rest: 12, sleep: 4 },
  },

  // ================= MEADOW & FRUIT GROVE (10) =================
  {
    id: 'cow',
    name: 'Meadow Cow',
    biomes: [BiomeId.Meadow, BiomeId.FruitGrove],
    canSwim: false,
    canFly: false,
    gait: 'walk',
    sizeCategory: 'large',
    diurnal: 'day',
    walkSpeed: 0.92,
    runSpeed: 2.4,
    alertRadius: 3.0,
    fleeRadius: 1.45,
    fleeStyle: 'cautious_retreat',
    herdFactor: 0.72,
    spawnWeight: 1.0,
    groupSize: [2, 4],
    behaviorWeights: { wander: 22, eat: 46, drink: 12, rest: 14, sleep: 6 },
  },
  {
    id: 'sheep',
    name: 'Woolly Sheep',
    biomes: [BiomeId.Meadow, BiomeId.RockyHighlands],
    canSwim: false,
    canFly: false,
    gait: 'walk',
    sizeCategory: 'medium',
    diurnal: 'day',
    walkSpeed: 1.05,
    runSpeed: 2.8,
    alertRadius: 3.8,
    fleeRadius: 2.0,
    fleeStyle: 'sprint',
    herdFactor: 0.85,
    spawnWeight: 1.15,
    groupSize: [2, 5],
    behaviorWeights: { wander: 24, eat: 46, drink: 10, rest: 14, sleep: 6 },
  },
  {
    id: 'goat',
    name: 'Pasture Goat',
    biomes: [BiomeId.Meadow, BiomeId.RockyHighlands, BiomeId.FruitGrove],
    canSwim: false,
    canFly: false,
    gait: 'walk',
    sizeCategory: 'medium',
    diurnal: 'day',
    walkSpeed: 1.4,
    runSpeed: 3.4,
    alertRadius: 3.6,
    fleeRadius: 1.9,
    fleeStyle: 'cautious_retreat',
    herdFactor: 0.5,
    spawnWeight: 0.9,
    groupSize: [1, 3],
    behaviorWeights: { wander: 38, eat: 36, drink: 10, rest: 12, sleep: 4 },
  },
  {
    id: 'horse',
    name: 'Wild Horse',
    biomes: [BiomeId.Meadow, BiomeId.FruitGrove],
    canSwim: false,
    canFly: false,
    gait: 'walk',
    sizeCategory: 'large',
    diurnal: 'day',
    walkSpeed: 1.65,
    runSpeed: 5.0,
    alertRadius: 5.8,
    fleeRadius: 3.3,
    fleeStyle: 'sprint',
    herdFactor: 0.78,
    spawnWeight: 0.78,
    groupSize: [2, 4],
    behaviorWeights: { wander: 36, eat: 36, drink: 12, rest: 12, sleep: 4 },
  },
  {
    id: 'hare',
    name: 'Meadow Hare',
    biomes: [BiomeId.Meadow],
    canSwim: false,
    canFly: false,
    gait: 'hop',
    sizeCategory: 'small',
    diurnal: 'crepuscular',
    walkSpeed: 2.1,
    runSpeed: 4.9,
    alertRadius: 5.4,
    fleeRadius: 3.6,
    fleeStyle: 'hop_burst',
    herdFactor: 0.15,
    spawnWeight: 1.0,
    groupSize: [1, 2],
    behaviorWeights: { wander: 44, eat: 28, drink: 8, rest: 16, sleep: 4 },
  },
  {
    id: 'chicken',
    name: 'Meadow Hen',
    biomes: [BiomeId.Meadow, BiomeId.FruitGrove],
    canSwim: false,
    canFly: false,
    gait: 'waddle',
    sizeCategory: 'small',
    diurnal: 'day',
    walkSpeed: 1.25,
    runSpeed: 3.1,
    alertRadius: 3.5,
    fleeRadius: 2.2,
    fleeStyle: 'hop_burst',
    herdFactor: 0.65,
    spawnWeight: 1.05,
    groupSize: [2, 4],
    behaviorWeights: { wander: 32, eat: 48, drink: 8, rest: 8, sleep: 4 },
  },
  {
    id: 'duck',
    name: 'Mallard Duck',
    biomes: [BiomeId.Meadow, BiomeId.Swamp, BiomeId.Forest],
    prefersWaterEdge: true,
    canSwim: true,
    canFly: true,
    gait: 'waddle',
    sizeCategory: 'small',
    diurnal: 'day',
    walkSpeed: 1.2,
    runSpeed: 4.0,
    alertRadius: 4.0,
    fleeRadius: 2.4,
    fleeStyle: 'dive_water',
    herdFactor: 0.72,
    spawnWeight: 1.15,
    groupSize: [2, 4],
    behaviorWeights: { wander: 34, eat: 26, drink: 24, rest: 12, sleep: 4 },
  },
  {
    id: 'goose',
    name: 'Wild Goose',
    biomes: [BiomeId.Meadow, BiomeId.Swamp],
    prefersWaterEdge: true,
    canSwim: true,
    canFly: true,
    gait: 'waddle',
    sizeCategory: 'medium',
    diurnal: 'day',
    walkSpeed: 1.35,
    runSpeed: 4.2,
    alertRadius: 4.6,
    fleeRadius: 2.2,
    fleeStyle: 'fly_away',
    herdFactor: 0.78,
    spawnWeight: 0.85,
    groupSize: [2, 4],
    behaviorWeights: { wander: 36, eat: 28, drink: 20, rest: 12, sleep: 4 },
  },
  {
    id: 'butterfly',
    name: 'Monarch Butterfly',
    biomes: [BiomeId.Meadow, BiomeId.FruitGrove, BiomeId.Jungle],
    canSwim: false,
    canFly: true,
    gait: 'fly',
    sizeCategory: 'tiny',
    diurnal: 'day',
    walkSpeed: 1.5,
    runSpeed: 3.5,
    alertRadius: 2.6,
    fleeRadius: 1.6,
    fleeStyle: 'fly_away',
    herdFactor: 0.2,
    spawnWeight: 1.45,
    groupSize: [1, 3],
    behaviorWeights: { wander: 62, eat: 28, drink: 0, rest: 10, sleep: 0 },
  },
  {
    id: 'songbird',
    name: 'Songbird',
    biomes: [BiomeId.Meadow, BiomeId.Forest, BiomeId.FruitGrove],
    canSwim: false,
    canFly: true,
    gait: 'hop',
    sizeCategory: 'tiny',
    diurnal: 'day',
    walkSpeed: 1.45,
    runSpeed: 4.8,
    alertRadius: 4.2,
    fleeRadius: 2.7,
    fleeStyle: 'fly_away',
    herdFactor: 0.3,
    spawnWeight: 1.3,
    groupSize: [1, 3],
    behaviorWeights: { wander: 42, eat: 36, drink: 8, rest: 10, sleep: 4 },
  },

  // ================= JUNGLE & TROPICAL (7) =================
  {
    id: 'monkey',
    name: 'Jungle Monkey',
    biomes: [BiomeId.Jungle],
    canSwim: false,
    canFly: false,
    gait: 'hop',
    sizeCategory: 'small',
    diurnal: 'day',
    walkSpeed: 2.0,
    runSpeed: 4.6,
    alertRadius: 5.0,
    fleeRadius: 3.0,
    fleeStyle: 'hop_burst',
    herdFactor: 0.6,
    spawnWeight: 1.3,
    groupSize: [2, 4],
    behaviorWeights: { wander: 44, eat: 30, drink: 8, rest: 14, sleep: 4 },
  },
  {
    id: 'parrot',
    name: 'Scarlet Macaw',
    biomes: [BiomeId.Jungle, BiomeId.FruitGrove],
    canSwim: false,
    canFly: true,
    gait: 'hop',
    sizeCategory: 'small',
    diurnal: 'day',
    walkSpeed: 1.35,
    runSpeed: 5.1,
    alertRadius: 4.5,
    fleeRadius: 2.9,
    fleeStyle: 'fly_away',
    herdFactor: 0.5,
    spawnWeight: 1.2,
    groupSize: [1, 3],
    behaviorWeights: { wander: 44, eat: 32, drink: 6, rest: 14, sleep: 4 },
  },
  {
    id: 'toucan',
    name: 'Toco Toucan',
    biomes: [BiomeId.Jungle],
    canSwim: false,
    canFly: true,
    gait: 'hop',
    sizeCategory: 'small',
    diurnal: 'day',
    walkSpeed: 1.3,
    runSpeed: 4.7,
    alertRadius: 4.4,
    fleeRadius: 2.8,
    fleeStyle: 'fly_away',
    herdFactor: 0.25,
    spawnWeight: 1.0,
    groupSize: [1, 2],
    behaviorWeights: { wander: 40, eat: 36, drink: 6, rest: 14, sleep: 4 },
  },
  {
    id: 'tiger',
    name: 'Bengal Tiger',
    biomes: [BiomeId.Jungle],
    canSwim: true,
    canFly: false,
    gait: 'walk',
    sizeCategory: 'large',
    diurnal: 'any',
    walkSpeed: 1.65,
    runSpeed: 4.8,
    alertRadius: 5.6,
    fleeRadius: 2.3,
    fleeStyle: 'cautious_retreat',
    herdFactor: 0,
    spawnWeight: 0.55,
    groupSize: [1, 1],
    behaviorWeights: { wander: 44, eat: 10, drink: 12, rest: 22, sleep: 12 },
  },
  {
    id: 'leopard',
    name: 'Jungle Leopard',
    biomes: [BiomeId.Jungle, BiomeId.RockyHighlands],
    canSwim: false,
    canFly: false,
    gait: 'walk',
    sizeCategory: 'medium',
    diurnal: 'night',
    walkSpeed: 1.85,
    runSpeed: 5.0,
    alertRadius: 5.8,
    fleeRadius: 2.6,
    fleeStyle: 'cautious_retreat',
    herdFactor: 0,
    spawnWeight: 0.65,
    groupSize: [1, 1],
    behaviorWeights: { wander: 46, eat: 10, drink: 10, rest: 22, sleep: 12 },
  },
  {
    id: 'snake',
    name: 'Emerald Viper',
    biomes: [BiomeId.Jungle, BiomeId.Swamp, BiomeId.Forest],
    canSwim: true,
    canFly: false,
    gait: 'slither',
    sizeCategory: 'small',
    diurnal: 'any',
    walkSpeed: 1.3,
    runSpeed: 3.1,
    alertRadius: 3.8,
    fleeRadius: 2.4,
    fleeStyle: 'sprint',
    herdFactor: 0,
    spawnWeight: 0.95,
    groupSize: [1, 1],
    behaviorWeights: { wander: 42, eat: 14, drink: 8, rest: 26, sleep: 10 },
  },
  {
    id: 'crocodile',
    name: 'River Crocodile',
    biomes: [BiomeId.Jungle, BiomeId.Swamp],
    prefersWaterEdge: true,
    canSwim: true,
    canFly: false,
    gait: 'crawl',
    sizeCategory: 'large',
    diurnal: 'any',
    walkSpeed: 0.9,
    runSpeed: 3.2,
    alertRadius: 4.5,
    fleeRadius: 2.0,
    fleeStyle: 'dive_water',
    herdFactor: 0.15,
    spawnWeight: 0.75,
    groupSize: [1, 2],
    behaviorWeights: { wander: 20, eat: 12, drink: 16, rest: 44, sleep: 8 },
  },

  // ================= DESERT & VOLCANIC EDGE (5) =================
  {
    id: 'camel',
    name: 'Desert Camel',
    biomes: [BiomeId.Desert],
    canSwim: false,
    canFly: false,
    gait: 'walk',
    sizeCategory: 'large',
    diurnal: 'day',
    walkSpeed: 1.15,
    runSpeed: 3.2,
    alertRadius: 3.8,
    fleeRadius: 1.8,
    fleeStyle: 'cautious_retreat',
    herdFactor: 0.7,
    spawnWeight: 1.1,
    groupSize: [2, 3],
    behaviorWeights: { wander: 42, eat: 22, drink: 10, rest: 20, sleep: 6 },
  },
  {
    id: 'desert_fox',
    name: 'Fennec Fox',
    biomes: [BiomeId.Desert],
    canSwim: false,
    canFly: false,
    gait: 'walk',
    sizeCategory: 'small',
    diurnal: 'crepuscular',
    walkSpeed: 1.85,
    runSpeed: 4.5,
    alertRadius: 5.2,
    fleeRadius: 3.3,
    fleeStyle: 'sprint',
    herdFactor: 0.25,
    spawnWeight: 1.0,
    groupSize: [1, 2],
    behaviorWeights: { wander: 46, eat: 14, drink: 6, rest: 22, sleep: 12 },
  },
  {
    id: 'scorpion',
    name: 'Desert Scorpion',
    biomes: [BiomeId.Desert, BiomeId.Volcanic],
    canSwim: false,
    canFly: false,
    gait: 'crawl',
    sizeCategory: 'tiny',
    diurnal: 'night',
    walkSpeed: 1.2,
    runSpeed: 2.8,
    alertRadius: 3.2,
    fleeRadius: 1.8,
    fleeStyle: 'defensive_curl',
    herdFactor: 0,
    spawnWeight: 1.15,
    groupSize: [1, 2],
    behaviorWeights: { wander: 46, eat: 16, drink: 0, rest: 28, sleep: 10 },
  },
  {
    id: 'desert_lizard',
    name: 'Sun Agamid',
    biomes: [BiomeId.Desert, BiomeId.Volcanic],
    canSwim: false,
    canFly: false,
    gait: 'crawl',
    sizeCategory: 'tiny',
    diurnal: 'day',
    walkSpeed: 1.5,
    runSpeed: 3.9,
    alertRadius: 4.0,
    fleeRadius: 2.7,
    fleeStyle: 'sprint',
    herdFactor: 0,
    spawnWeight: 1.3,
    groupSize: [1, 2],
    behaviorWeights: { wander: 40, eat: 18, drink: 2, rest: 36, sleep: 4 },
  },
  {
    id: 'vulture',
    name: 'Desert Vulture',
    biomes: [BiomeId.Desert, BiomeId.Volcanic, BiomeId.RockyHighlands],
    canSwim: false,
    canFly: true,
    gait: 'waddle',
    sizeCategory: 'medium',
    diurnal: 'day',
    walkSpeed: 1.1,
    runSpeed: 4.7,
    alertRadius: 5.0,
    fleeRadius: 3.0,
    fleeStyle: 'fly_away',
    herdFactor: 0.35,
    spawnWeight: 0.85,
    groupSize: [1, 2],
    behaviorWeights: { wander: 38, eat: 22, drink: 4, rest: 28, sleep: 8 },
  },

  // ================= SNOWY MOUNTAINS & HIGHLANDS (6) =================
  {
    id: 'mountain_goat',
    name: 'Mountain Goat',
    biomes: [BiomeId.RockyHighlands, BiomeId.SnowyMountains],
    canSwim: false,
    canFly: false,
    gait: 'walk',
    sizeCategory: 'medium',
    diurnal: 'day',
    walkSpeed: 1.35,
    runSpeed: 3.6,
    alertRadius: 4.6,
    fleeRadius: 2.5,
    fleeStyle: 'cautious_retreat',
    herdFactor: 0.55,
    spawnWeight: 1.2,
    groupSize: [2, 3],
    behaviorWeights: { wander: 42, eat: 30, drink: 6, rest: 16, sleep: 6 },
  },
  {
    id: 'snow_fox',
    name: 'Arctic Fox',
    biomes: [BiomeId.SnowyMountains],
    canSwim: false,
    canFly: false,
    gait: 'walk',
    sizeCategory: 'small',
    diurnal: 'any',
    walkSpeed: 1.8,
    runSpeed: 4.4,
    alertRadius: 5.2,
    fleeRadius: 3.1,
    fleeStyle: 'sprint',
    herdFactor: 0.1,
    spawnWeight: 1.1,
    groupSize: [1, 2],
    behaviorWeights: { wander: 44, eat: 14, drink: 6, rest: 22, sleep: 14 },
  },
  {
    id: 'arctic_hare',
    name: 'Arctic Hare',
    biomes: [BiomeId.SnowyMountains],
    canSwim: false,
    canFly: false,
    gait: 'hop',
    sizeCategory: 'small',
    diurnal: 'any',
    walkSpeed: 1.9,
    runSpeed: 4.6,
    alertRadius: 4.8,
    fleeRadius: 3.2,
    fleeStyle: 'hop_burst',
    herdFactor: 0.35,
    spawnWeight: 1.25,
    groupSize: [1, 3],
    behaviorWeights: { wander: 38, eat: 32, drink: 4, rest: 18, sleep: 8 },
  },
  {
    id: 'reindeer',
    name: 'Tundra Reindeer',
    biomes: [BiomeId.SnowyMountains, BiomeId.RockyHighlands],
    canSwim: false,
    canFly: false,
    gait: 'walk',
    sizeCategory: 'large',
    diurnal: 'day',
    walkSpeed: 1.45,
    runSpeed: 4.3,
    alertRadius: 5.2,
    fleeRadius: 3.0,
    fleeStyle: 'sprint',
    herdFactor: 0.8,
    spawnWeight: 1.0,
    groupSize: [2, 4],
    behaviorWeights: { wander: 36, eat: 36, drink: 8, rest: 14, sleep: 6 },
  },
  {
    id: 'eagle',
    name: 'Golden Eagle',
    biomes: [BiomeId.RockyHighlands, BiomeId.SnowyMountains],
    canSwim: false,
    canFly: true,
    gait: 'waddle',
    sizeCategory: 'medium',
    diurnal: 'day',
    walkSpeed: 1.05,
    runSpeed: 5.2,
    alertRadius: 5.8,
    fleeRadius: 3.4,
    fleeStyle: 'fly_away',
    herdFactor: 0,
    spawnWeight: 0.85,
    groupSize: [1, 1],
    behaviorWeights: { wander: 44, eat: 16, drink: 4, rest: 30, sleep: 6 },
  },
  {
    id: 'snow_owl',
    name: 'Snowy Owl',
    biomes: [BiomeId.SnowyMountains],
    canSwim: false,
    canFly: true,
    gait: 'fly',
    sizeCategory: 'small',
    diurnal: 'any',
    walkSpeed: 1.15,
    runSpeed: 4.8,
    alertRadius: 5.0,
    fleeRadius: 3.1,
    fleeStyle: 'fly_away',
    herdFactor: 0,
    spawnWeight: 0.9,
    groupSize: [1, 1],
    behaviorWeights: { wander: 40, eat: 14, drink: 4, rest: 30, sleep: 12 },
  },

  // ================= WETLANDS & RIVERS (4) =================
  {
    id: 'frog',
    name: 'Marsh Frog',
    biomes: [BiomeId.Swamp, BiomeId.Jungle, BiomeId.Meadow],
    prefersWaterEdge: true,
    canSwim: true,
    canFly: false,
    gait: 'hop',
    sizeCategory: 'tiny',
    diurnal: 'any',
    walkSpeed: 1.6,
    runSpeed: 3.5,
    alertRadius: 3.4,
    fleeRadius: 2.3,
    fleeStyle: 'dive_water',
    herdFactor: 0.25,
    spawnWeight: 1.5,
    groupSize: [1, 3],
    behaviorWeights: { wander: 32, eat: 22, drink: 14, rest: 28, sleep: 4 },
  },
  {
    id: 'turtle',
    name: 'River Turtle',
    biomes: [BiomeId.Swamp, BiomeId.Meadow, BiomeId.Forest],
    prefersWaterEdge: true,
    canSwim: true,
    canFly: false,
    gait: 'crawl',
    sizeCategory: 'small',
    diurnal: 'day',
    walkSpeed: 0.65,
    runSpeed: 1.3,
    alertRadius: 2.8,
    fleeRadius: 1.6,
    fleeStyle: 'defensive_curl',
    herdFactor: 0.15,
    spawnWeight: 1.05,
    groupSize: [1, 2],
    behaviorWeights: { wander: 24, eat: 18, drink: 16, rest: 34, sleep: 8 },
  },
  {
    id: 'heron',
    name: 'Great Heron',
    biomes: [BiomeId.Swamp, BiomeId.Meadow, BiomeId.Forest],
    prefersWaterEdge: true,
    canSwim: false,
    canFly: true,
    gait: 'walk',
    sizeCategory: 'medium',
    diurnal: 'day',
    walkSpeed: 1.05,
    runSpeed: 4.4,
    alertRadius: 5.0,
    fleeRadius: 3.1,
    fleeStyle: 'fly_away',
    herdFactor: 0,
    spawnWeight: 0.9,
    groupSize: [1, 1],
    behaviorWeights: { wander: 28, eat: 30, drink: 20, rest: 18, sleep: 4 },
  },
  {
    id: 'otter',
    name: 'River Otter',
    biomes: [BiomeId.Swamp, BiomeId.Forest, BiomeId.Meadow],
    prefersWaterEdge: true,
    canSwim: true,
    canFly: false,
    gait: 'walk',
    sizeCategory: 'small',
    diurnal: 'day',
    walkSpeed: 1.75,
    runSpeed: 3.8,
    alertRadius: 4.2,
    fleeRadius: 2.5,
    fleeStyle: 'dive_water',
    herdFactor: 0.45,
    spawnWeight: 1.0,
    groupSize: [1, 2],
    behaviorWeights: { wander: 44, eat: 18, drink: 22, rest: 12, sleep: 4 },
  },
];

export const WILDLIFE_SPECIES_MAP: ReadonlyMap<string, AnimalSpeciesConfig> = new Map(
  WILDLIFE_SPECIES.map((s) => [s.id, s])
);

export function getWildlifeSpecies(id: string): AnimalSpeciesConfig | undefined {
  return WILDLIFE_SPECIES_MAP.get(id);
}

export function getBiomeWildlifeCandidates(biome: BiomeId): AnimalSpeciesConfig[] {
  return WILDLIFE_SPECIES.filter((s) => s.biomes.includes(biome));
}

const CARNIVORE_PREY: Record<string, readonly string[]> = {
  fox: ['rabbit', 'hare', 'chicken', 'squirrel', 'hedgehog'],
  wolf: ['deer', 'rabbit', 'hare', 'sheep', 'wild_boar'],
  tiger: ['monkey', 'wild_boar', 'deer'],
  leopard: ['monkey', 'goat', 'mountain_goat', 'hare'],
  owl: ['rabbit', 'hedgehog', 'squirrel', 'frog'],
  snow_owl: ['arctic_hare', 'snow_fox'],
  snow_fox: ['arctic_hare'],
  eagle: ['rabbit', 'hare', 'mountain_goat', 'snake'],
  snake: ['frog', 'rabbit', 'desert_lizard'],
  crocodile: ['frog', 'turtle', 'duck'],
};

const HIBERNATING_SPECIES = new Set(['bear', 'hedgehog', 'frog', 'turtle', 'snake']);
const FRUGIVORE_SPECIES = new Set(['monkey', 'parrot', 'toucan', 'squirrel', 'butterfly', 'songbird', 'woodpecker']);
const OMNIVORE_SPECIES = new Set(['bear', 'wild_boar', 'chicken', 'duck', 'goose', 'hedgehog', 'otter', 'vulture', 'scorpion']);

export function getSpeciesEcologyTraits(sp: AnimalSpeciesConfig): SpeciesEcologyTraits {
  const prey = CARNIVORE_PREY[sp.id];
  const diet: AnimalDiet = prey
    ? 'carnivore'
    : FRUGIVORE_SPECIES.has(sp.id)
      ? 'frugivore'
      : OMNIVORE_SPECIES.has(sp.id)
        ? 'omnivore'
        : sp.id === 'frog' || sp.id === 'desert_lizard'
          ? 'insectivore'
          : 'herbivore';

  const maturityAgeMin =
    sp.sizeCategory === 'tiny'
      ? 900
      : sp.sizeCategory === 'small'
        ? 1440
        : sp.sizeCategory === 'medium'
          ? 2160
          : 2880;

  const breedCooldownMin =
    sp.sizeCategory === 'tiny'
      ? 1600
      : sp.sizeCategory === 'small'
        ? 2400
        : sp.sizeCategory === 'medium'
          ? 3400
          : 4400;

  const breedingSeasons: readonly SeasonId[] =
    sp.biomes.includes(BiomeId.Jungle)
      ? ['spring', 'summer', 'autumn']
      : sp.biomes.includes(BiomeId.SnowyMountains)
        ? ['spring', 'summer']
        : ['spring', 'summer'];

  return {
    diet,
    breedingSeasons,
    maturityAgeMin,
    breedCooldownMin,
    hibernatesInWinter: HIBERNATING_SPECIES.has(sp.id),
    preferLogShelter: sp.sizeCategory === 'tiny' || sp.sizeCategory === 'small' || sp.id === 'fox' || sp.id === 'wild_boar',
    preyIds: prey ?? [],
  };
}
