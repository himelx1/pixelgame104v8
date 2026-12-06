import { BiomeId, PropKind, ResourceNodeKind, TreeVariant, VegetationInstance } from '../world/types';
import {
  PlantSpeciesProfile,
  SoilType,
  TreeSpeciesProfile,
} from './EcosystemTypes';

const MIN_DAY = 1440; // 1 in-game day = 1440 game minutes

export const TREE_SPECIES_CATALOG: Record<string, TreeSpeciesProfile> = {
  oak: {
    speciesId: 'oak',
    label: 'Great Oak',
    baseVariant: 'oak',
    styleFamily: 'deciduous',
    isEvergreen: false,
    growthSpeedMult: 0.85,
    stageDurationsMin: {
      seed: 180,
      sprout: 360,
      sapling: 900,
      young: 1600,
      mature: 14400,
      old: 8640,
      dead: 3200,
      fallen: 4800,
    },
    maxScale: 1.08,
    preferredMoisture: [0.34, 0.78],
    preferredFertility: 0.42,
    preferredTempC: [8, 28],
    preferredSoils: ['loam', 'alluvial', 'clay'],
    preferredBiomes: [BiomeId.Forest, BiomeId.Meadow, BiomeId.FruitGrove],
    seedDispersalRadius: 5.5,
    seedDispersalMethod: 'wildlife',
    seedIntervalGameMin: MIN_DAY * 2.2,
    fruitingSeasons: ['autumn', 'summer'],
    crowdingRadius: 1.95,
    canopyRadius: 1.42,
    woodYield: 4,
    seedItemId: 'acorn_seed',
  },
  normal_green: {
    speciesId: 'normal_green',
    label: 'Woodland Elm',
    baseVariant: 'normal_green',
    styleFamily: 'deciduous',
    isEvergreen: false,
    growthSpeedMult: 1.0,
    stageDurationsMin: {
      seed: 150,
      sprout: 300,
      sapling: 720,
      young: 1320,
      mature: 11520,
      old: 7200,
      dead: 2880,
      fallen: 4320,
    },
    maxScale: 1.02,
    preferredMoisture: [0.32, 0.76],
    preferredFertility: 0.36,
    preferredTempC: [6, 29],
    preferredSoils: ['loam', 'alluvial', 'clay'],
    preferredBiomes: [BiomeId.Forest, BiomeId.Meadow, BiomeId.FruitGrove],
    seedDispersalRadius: 6.0,
    seedDispersalMethod: 'wind',
    seedIntervalGameMin: MIN_DAY * 1.8,
    fruitingSeasons: ['spring', 'summer'],
    crowdingRadius: 1.75,
    canopyRadius: 1.28,
    woodYield: 3,
  },
  normal_deep: {
    speciesId: 'normal_deep',
    label: 'Deepwood Ash',
    baseVariant: 'normal_deep',
    styleFamily: 'deciduous',
    isEvergreen: false,
    growthSpeedMult: 0.94,
    stageDurationsMin: {
      seed: 160,
      sprout: 320,
      sapling: 780,
      young: 1400,
      mature: 12960,
      old: 7600,
      dead: 3000,
      fallen: 4500,
    },
    maxScale: 1.05,
    preferredMoisture: [0.38, 0.82],
    preferredFertility: 0.4,
    preferredTempC: [5, 27],
    preferredSoils: ['loam', 'clay', 'peat'],
    preferredBiomes: [BiomeId.Forest, BiomeId.Swamp],
    seedDispersalRadius: 5.8,
    seedDispersalMethod: 'wind',
    seedIntervalGameMin: MIN_DAY * 2.0,
    fruitingSeasons: ['summer', 'autumn'],
    crowdingRadius: 1.82,
    canopyRadius: 1.32,
    woodYield: 3,
  },
  birch: {
    speciesId: 'birch',
    label: 'Silver Birch',
    baseVariant: 'birch',
    styleFamily: 'deciduous',
    isEvergreen: false,
    growthSpeedMult: 1.18,
    stageDurationsMin: {
      seed: 120,
      sprout: 240,
      sapling: 560,
      young: 1020,
      mature: 9200,
      old: 5400,
      dead: 2400,
      fallen: 3600,
    },
    maxScale: 1.0,
    preferredMoisture: [0.28, 0.72],
    preferredFertility: 0.28,
    preferredTempC: [2, 26],
    preferredSoils: ['loam', 'sandy', 'alluvial'],
    preferredBiomes: [BiomeId.Forest, BiomeId.Meadow, BiomeId.RockyHighlands],
    seedDispersalRadius: 7.5,
    seedDispersalMethod: 'wind',
    seedIntervalGameMin: MIN_DAY * 1.5,
    fruitingSeasons: ['spring', 'summer', 'autumn'],
    crowdingRadius: 1.48,
    canopyRadius: 1.05,
    woodYield: 3,
  },
  pine: {
    speciesId: 'pine',
    label: 'Alpine Pine',
    baseVariant: 'pine',
    styleFamily: 'pine',
    isEvergreen: true,
    growthSpeedMult: 0.92,
    stageDurationsMin: {
      seed: 160,
      sprout: 320,
      sapling: 820,
      young: 1450,
      mature: 15800,
      old: 9000,
      dead: 3600,
      fallen: 5200,
    },
    maxScale: 1.08,
    preferredMoisture: [0.22, 0.68],
    preferredFertility: 0.22,
    preferredTempC: [-14, 21],
    preferredSoils: ['alpine_rock', 'sandy', 'loam', 'peat'],
    preferredBiomes: [BiomeId.SnowyMountains, BiomeId.RockyHighlands, BiomeId.Forest],
    seedDispersalRadius: 6.5,
    seedDispersalMethod: 'wind',
    seedIntervalGameMin: MIN_DAY * 2.1,
    fruitingSeasons: ['autumn', 'winter'],
    crowdingRadius: 1.56,
    canopyRadius: 1.12,
    woodYield: 3,
  },
  jungle_canopy: {
    speciesId: 'jungle_canopy',
    label: 'Jungle Kapok',
    baseVariant: 'jungle_canopy',
    styleFamily: 'deciduous',
    isEvergreen: true,
    growthSpeedMult: 1.24,
    stageDurationsMin: {
      seed: 120,
      sprout: 240,
      sapling: 580,
      young: 1100,
      mature: 14400,
      old: 8000,
      dead: 2200,
      fallen: 3000, // warm humid decay is rapid
    },
    maxScale: 1.16,
    preferredMoisture: [0.58, 1.0],
    preferredFertility: 0.5,
    preferredTempC: [19, 38],
    preferredSoils: ['loam', 'alluvial', 'clay'],
    preferredBiomes: [BiomeId.Jungle, BiomeId.FruitGrove],
    seedDispersalRadius: 6.2,
    seedDispersalMethod: 'wildlife',
    seedIntervalGameMin: MIN_DAY * 1.4,
    fruitingSeasons: ['spring', 'summer', 'autumn', 'winter'],
    crowdingRadius: 1.68,
    canopyRadius: 1.48,
    woodYield: 4,
  },
  swamp_willow: {
    speciesId: 'swamp_willow',
    label: 'Marsh Willow',
    baseVariant: 'swamp_willow',
    styleFamily: 'willow',
    isEvergreen: false,
    growthSpeedMult: 1.12,
    stageDurationsMin: {
      seed: 140,
      sprout: 260,
      sapling: 640,
      young: 1180,
      mature: 10800,
      old: 6400,
      dead: 2400,
      fallen: 3200,
    },
    maxScale: 1.04,
    preferredMoisture: [0.62, 1.0],
    preferredFertility: 0.44,
    preferredTempC: [8, 30],
    preferredSoils: ['peat', 'alluvial', 'clay'],
    preferredBiomes: [BiomeId.Swamp, BiomeId.Forest],
    seedDispersalRadius: 5.5,
    seedDispersalMethod: 'wind',
    seedIntervalGameMin: MIN_DAY * 1.7,
    fruitingSeasons: ['spring', 'summer'],
    crowdingRadius: 1.82,
    canopyRadius: 1.35,
    woodYield: 3,
  },
  apple_tree: {
    speciesId: 'apple_tree',
    label: 'Orchard Apple Tree',
    baseVariant: 'apple_tree',
    styleFamily: 'deciduous',
    isEvergreen: false,
    growthSpeedMult: 1.08,
    stageDurationsMin: {
      seed: 140,
      sprout: 280,
      sapling: 680,
      young: 1200,
      mature: 10800,
      old: 6000,
      dead: 2600,
      fallen: 3800,
    },
    maxScale: 1.0,
    preferredMoisture: [0.38, 0.78],
    preferredFertility: 0.48,
    preferredTempC: [9, 28],
    preferredSoils: ['loam', 'alluvial'],
    preferredBiomes: [BiomeId.FruitGrove, BiomeId.Meadow, BiomeId.Forest],
    seedDispersalRadius: 5.0,
    seedDispersalMethod: 'wildlife',
    seedIntervalGameMin: MIN_DAY * 1.6,
    fruitingSeasons: ['summer', 'autumn'],
    crowdingRadius: 1.78,
    canopyRadius: 1.25,
    woodYield: 3,
    seedItemId: 'apple',
  },
  banana_tree: {
    speciesId: 'banana_tree',
    label: 'Tropical Banana',
    baseVariant: 'banana_tree',
    styleFamily: 'palm',
    isEvergreen: true,
    growthSpeedMult: 1.32,
    stageDurationsMin: {
      seed: 110,
      sprout: 200,
      sapling: 460,
      young: 820,
      mature: 8200,
      old: 4400,
      dead: 1800,
      fallen: 2500,
    },
    maxScale: 1.02,
    preferredMoisture: [0.54, 0.96],
    preferredFertility: 0.48,
    preferredTempC: [18, 38],
    preferredSoils: ['loam', 'alluvial', 'sandy'],
    preferredBiomes: [BiomeId.Jungle, BiomeId.FruitGrove],
    seedDispersalRadius: 4.5,
    seedDispersalMethod: 'wildlife',
    seedIntervalGameMin: MIN_DAY * 1.4,
    fruitingSeasons: ['spring', 'summer', 'autumn', 'winter'],
    crowdingRadius: 1.45,
    canopyRadius: 1.08,
    woodYield: 2,
  },
  coconut_palm: {
    speciesId: 'coconut_palm',
    label: 'Coastal Palm',
    baseVariant: 'coconut_palm',
    styleFamily: 'palm',
    isEvergreen: true,
    growthSpeedMult: 1.06,
    stageDurationsMin: {
      seed: 160,
      sprout: 300,
      sapling: 700,
      young: 1200,
      mature: 12000,
      old: 6500,
      dead: 2600,
      fallen: 3600,
    },
    maxScale: 1.04,
    preferredMoisture: [0.3, 0.85],
    preferredFertility: 0.25,
    preferredTempC: [18, 40],
    preferredSoils: ['sandy', 'alluvial'],
    preferredBiomes: [BiomeId.Desert, BiomeId.Jungle, BiomeId.FruitGrove],
    seedDispersalRadius: 4.5,
    seedDispersalMethod: 'gravity',
    seedIntervalGameMin: MIN_DAY * 1.9,
    fruitingSeasons: ['spring', 'summer', 'autumn'],
    crowdingRadius: 1.62,
    canopyRadius: 1.15,
    woodYield: 2,
  },
  desert_dry: {
    speciesId: 'desert_dry',
    label: 'Desert Acacia',
    baseVariant: 'desert_dry',
    styleFamily: 'arid',
    isEvergreen: true,
    growthSpeedMult: 0.8,
    stageDurationsMin: {
      seed: 200,
      sprout: 420,
      sapling: 960,
      young: 1700,
      mature: 14000,
      old: 8000,
      dead: 4200,
      fallen: 6400, // arid wood decays slowly
    },
    maxScale: 0.96,
    preferredMoisture: [0.06, 0.42],
    preferredFertility: 0.14,
    preferredTempC: [16, 44],
    preferredSoils: ['sandy', 'alpine_rock'],
    preferredBiomes: [BiomeId.Desert, BiomeId.RockyHighlands],
    seedDispersalRadius: 5.0,
    seedDispersalMethod: 'wind',
    seedIntervalGameMin: MIN_DAY * 2.6,
    fruitingSeasons: ['summer', 'autumn'],
    crowdingRadius: 2.15,
    canopyRadius: 1.18,
    woodYield: 2,
  },
  volcanic_scorched: {
    speciesId: 'volcanic_scorched',
    label: 'Charred Ironwood',
    baseVariant: 'volcanic_scorched',
    styleFamily: 'volcanic',
    isEvergreen: true,
    growthSpeedMult: 0.72,
    stageDurationsMin: {
      seed: 240,
      sprout: 480,
      sapling: 1080,
      young: 1800,
      mature: 16000,
      old: 9000,
      dead: 4800,
      fallen: 7200,
    },
    maxScale: 0.94,
    preferredMoisture: [0.08, 0.45],
    preferredFertility: 0.2,
    preferredTempC: [14, 48],
    preferredSoils: ['volcanic_ash', 'alpine_rock'],
    preferredBiomes: [BiomeId.Volcanic, BiomeId.RockyHighlands],
    seedDispersalRadius: 4.2,
    seedDispersalMethod: 'gravity',
    seedIntervalGameMin: MIN_DAY * 3.0,
    fruitingSeasons: ['summer'],
    crowdingRadius: 2.25,
    canopyRadius: 1.0,
    woodYield: 2,
  },
};

export const PLANT_SPECIES_CATALOG: Record<string, PlantSpeciesProfile> = {
  berry_bush: {
    speciesId: 'berry_bush',
    label: 'Wild Berry Bush',
    biologyType: 'perennial',
    regrowsAfterHarvest: true,
    winterBehavior: 'dormant',
    stageDurationsMin: {
      seed: 90,
      sprout: 160,
      small: 260,
      growing: 380,
      mature: 320,
      flowering: 260,
      fruiting: 960,
      withered: 720,
    },
    preferredMoisture: [0.32, 0.82],
    preferredFertility: 0.34,
    preferredTempC: [5, 29],
    preferredSoils: ['loam', 'alluvial', 'peat'],
    preferredBiomes: [BiomeId.Forest, BiomeId.Meadow, BiomeId.FruitGrove],
    floweringSeasons: ['spring'],
    fruitingSeasons: ['summer', 'autumn'],
    wildlifeEdible: true,
    wildlifeNutrition: 38,
    seedDispersalChance: 0.36,
    spreadRadius: 3.4,
    crowdingRadius: 1.6,
    yieldItemId: 'berry',
  },
  wild_flower: {
    speciesId: 'wild_flower',
    label: 'Meadow Blossom',
    biologyType: 'annual',
    regrowsAfterHarvest: true,
    winterBehavior: 'die',
    stageDurationsMin: {
      seed: 60,
      sprout: 110,
      small: 170,
      growing: 220,
      mature: 240,
      flowering: 680,
      fruiting: 420,
      withered: 360,
    },
    preferredMoisture: [0.3, 0.78],
    preferredFertility: 0.3,
    preferredTempC: [8, 30],
    preferredSoils: ['loam', 'alluvial', 'sandy'],
    preferredBiomes: [BiomeId.Meadow, BiomeId.Forest, BiomeId.FruitGrove],
    floweringSeasons: ['spring', 'summer'],
    fruitingSeasons: ['summer', 'autumn'],
    wildlifeEdible: true,
    wildlifeNutrition: 20,
    seedDispersalChance: 0.45,
    spreadRadius: 3.2,
    crowdingRadius: 1.2,
    yieldItemId: 'herb',
  },
  fiber: {
    speciesId: 'fiber',
    label: 'Tall Wild Grass',
    biologyType: 'perennial',
    regrowsAfterHarvest: true,
    winterBehavior: 'dormant',
    stageDurationsMin: {
      seed: 50,
      sprout: 90,
      small: 150,
      growing: 210,
      mature: 420,
      flowering: 320,
      fruiting: 480,
      withered: 560,
    },
    preferredMoisture: [0.24, 0.85],
    preferredFertility: 0.22,
    preferredTempC: [4, 34],
    preferredSoils: ['loam', 'alluvial', 'clay', 'peat', 'sandy'],
    preferredBiomes: [BiomeId.Meadow, BiomeId.Forest, BiomeId.Swamp, BiomeId.Jungle, BiomeId.FruitGrove],
    floweringSeasons: ['spring', 'summer'],
    fruitingSeasons: ['summer', 'autumn'],
    wildlifeEdible: true,
    wildlifeNutrition: 28,
    seedDispersalChance: 0.5,
    spreadRadius: 3.0,
    crowdingRadius: 1.1,
    yieldItemId: 'fiber',
  },
  herb: {
    speciesId: 'herb',
    label: 'Aromatic Herb',
    biologyType: 'perennial',
    regrowsAfterHarvest: true,
    winterBehavior: 'dormant',
    stageDurationsMin: {
      seed: 80,
      sprout: 130,
      small: 200,
      growing: 260,
      mature: 320,
      flowering: 360,
      fruiting: 540,
      withered: 500,
    },
    preferredMoisture: [0.3, 0.78],
    preferredFertility: 0.35,
    preferredTempC: [7, 30],
    preferredSoils: ['loam', 'alluvial', 'peat'],
    preferredBiomes: [BiomeId.Meadow, BiomeId.Forest, BiomeId.Swamp, BiomeId.FruitGrove],
    floweringSeasons: ['spring', 'summer'],
    fruitingSeasons: ['summer', 'autumn'],
    wildlifeEdible: true,
    wildlifeNutrition: 22,
    seedDispersalChance: 0.32,
    spreadRadius: 2.8,
    crowdingRadius: 1.3,
    yieldItemId: 'herb',
  },
  mushroom: {
    speciesId: 'mushroom',
    label: 'Forest Mushroom',
    biologyType: 'perennial',
    regrowsAfterHarvest: true,
    winterBehavior: 'dormant',
    stageDurationsMin: {
      seed: 60,
      sprout: 110,
      small: 170,
      growing: 220,
      mature: 300,
      flowering: 240,
      fruiting: 640,
      withered: 420,
    },
    preferredMoisture: [0.5, 0.98],
    preferredFertility: 0.42,
    preferredTempC: [4, 26],
    preferredSoils: ['peat', 'loam', 'clay'],
    preferredBiomes: [BiomeId.Swamp, BiomeId.Forest, BiomeId.Jungle],
    floweringSeasons: ['autumn', 'spring'],
    fruitingSeasons: ['autumn', 'summer'],
    wildlifeEdible: true,
    wildlifeNutrition: 26,
    seedDispersalChance: 0.34,
    spreadRadius: 2.5,
    crowdingRadius: 1.2,
    yieldItemId: 'mushroom',
  },
  wild_veg: {
    speciesId: 'wild_veg',
    label: 'Wild Root Crop',
    biologyType: 'annual',
    regrowsAfterHarvest: false, // Single-harvest wild vegetables drop seeds + consume plant!
    winterBehavior: 'die',
    stageDurationsMin: {
      seed: 100,
      sprout: 170,
      small: 250,
      growing: 340,
      mature: 280,
      flowering: 220,
      fruiting: 960,
      withered: 420,
    },
    preferredMoisture: [0.36, 0.78],
    preferredFertility: 0.42,
    preferredTempC: [9, 30],
    preferredSoils: ['loam', 'alluvial'],
    preferredBiomes: [BiomeId.Meadow, BiomeId.FruitGrove, BiomeId.Forest],
    floweringSeasons: ['spring', 'summer'],
    fruitingSeasons: ['summer', 'autumn'],
    wildlifeEdible: true,
    wildlifeNutrition: 42,
    seedDispersalChance: 0.25,
    spreadRadius: 2.6,
    crowdingRadius: 1.5,
  },
  wild_fruit: {
    speciesId: 'wild_fruit',
    label: 'Wild Fruit Shrub',
    biologyType: 'perennial',
    regrowsAfterHarvest: true,
    winterBehavior: 'dormant',
    stageDurationsMin: {
      seed: 100,
      sprout: 180,
      small: 260,
      growing: 360,
      mature: 320,
      flowering: 260,
      fruiting: 980,
      withered: 620,
    },
    preferredMoisture: [0.42, 0.86],
    preferredFertility: 0.44,
    preferredTempC: [11, 33],
    preferredSoils: ['loam', 'alluvial'],
    preferredBiomes: [BiomeId.FruitGrove, BiomeId.Jungle, BiomeId.Meadow],
    floweringSeasons: ['spring', 'summer'],
    fruitingSeasons: ['summer', 'autumn'],
    wildlifeEdible: true,
    wildlifeNutrition: 44,
    seedDispersalChance: 0.35,
    spreadRadius: 3.2,
    crowdingRadius: 1.6,
  },
  magic_flora: {
    speciesId: 'magic_flora',
    label: 'Arcane Flora',
    biologyType: 'evergreen_hardy',
    regrowsAfterHarvest: true,
    winterBehavior: 'evergreen',
    stageDurationsMin: {
      seed: 140,
      sprout: 240,
      small: 340,
      growing: 440,
      mature: 420,
      flowering: 540,
      fruiting: 960,
      withered: 600,
    },
    preferredMoisture: [0.35, 0.92],
    preferredFertility: 0.38,
    preferredTempC: [-8, 38],
    preferredSoils: ['loam', 'peat', 'alpine_rock', 'volcanic_ash'],
    preferredBiomes: [BiomeId.Forest, BiomeId.Swamp, BiomeId.Jungle, BiomeId.SnowyMountains, BiomeId.Volcanic],
    floweringSeasons: ['spring', 'summer', 'autumn', 'winter'],
    fruitingSeasons: ['spring', 'summer', 'autumn', 'winter'],
    wildlifeEdible: false,
    wildlifeNutrition: 0,
    seedDispersalChance: 0.14,
    spreadRadius: 3.0,
    crowdingRadius: 2.0,
  },
  hardy_shrub: {
    speciesId: 'hardy_shrub',
    label: 'Wild Shrub',
    biologyType: 'evergreen_hardy',
    regrowsAfterHarvest: true,
    winterBehavior: 'evergreen',
    stageDurationsMin: {
      seed: 90,
      sprout: 160,
      small: 260,
      growing: 340,
      mature: 720,
      flowering: 320,
      fruiting: 620,
      withered: 720,
    },
    preferredMoisture: [0.1, 0.72],
    preferredFertility: 0.16,
    preferredTempC: [-14, 42],
    preferredSoils: ['sandy', 'alpine_rock', 'loam', 'volcanic_ash'],
    preferredBiomes: [BiomeId.Desert, BiomeId.SnowyMountains, BiomeId.RockyHighlands, BiomeId.Volcanic],
    floweringSeasons: ['spring', 'summer'],
    fruitingSeasons: ['summer', 'autumn'],
    wildlifeEdible: true,
    wildlifeNutrition: 22,
    seedDispersalChance: 0.22,
    spreadRadius: 2.6,
    crowdingRadius: 1.5,
  },
};

export function isMineralNode(resourceKind: ResourceNodeKind): boolean {
  return (
    resourceKind === 'rock' ||
    resourceKind === 'coal_rock' ||
    resourceKind === 'copper_rock' ||
    resourceKind === 'iron_rock' ||
    resourceKind === 'tin_rock' ||
    resourceKind === 'silver_rock' ||
    resourceKind === 'gold_rock' ||
    resourceKind === 'crystal_rock' ||
    resourceKind === 'mineral_rock'
  );
}

export function isHarvestableWildFlora(prop: Pick<VegetationInstance, 'kind' | 'resourceKind'>): boolean {
  if (prop.kind === 'rock' || prop.kind === 'log') return false;
  if (isMineralNode(prop.resourceKind)) return false;
  if (prop.resourceKind === 'relic_pickup' || prop.resourceKind === 'stone_pickup') return false;
  return prop.kind === 'bush' || prop.kind === 'plant' || (prop.kind === 'ground' && (prop.resourceKind === 'fiber' || prop.resourceKind === 'herb' || prop.resourceKind === 'mushroom'));
}

export function classifyPropToTreeSpecies(prop: Pick<VegetationInstance, 'resourceKind' | 'textureKey'>): TreeSpeciesProfile {
  if (prop.resourceKind === 'fruit_tree' || prop.textureKey.startsWith('tree_apple')) {
    return TREE_SPECIES_CATALOG.apple_tree;
  }
  if (prop.resourceKind === 'banana_tree' || prop.textureKey.startsWith('tree_banana')) {
    return TREE_SPECIES_CATALOG.banana_tree;
  }
  if (prop.resourceKind === 'coconut_palm' || prop.textureKey.startsWith('tree_coconut')) {
    return TREE_SPECIES_CATALOG.coconut_palm;
  }
  const tk = prop.textureKey;
  if (tk.includes('pine')) return TREE_SPECIES_CATALOG.pine;
  if (tk.includes('birch')) return TREE_SPECIES_CATALOG.birch;
  if (tk.includes('oak')) return TREE_SPECIES_CATALOG.oak;
  if (tk.includes('jungle')) return TREE_SPECIES_CATALOG.jungle_canopy;
  if (tk.includes('swamp')) return TREE_SPECIES_CATALOG.swamp_willow;
  if (tk.includes('desert')) return TREE_SPECIES_CATALOG.desert_dry;
  if (tk.includes('volcanic')) return TREE_SPECIES_CATALOG.volcanic_scorched;
  if (tk.includes('normal_deep')) return TREE_SPECIES_CATALOG.normal_deep;
  return TREE_SPECIES_CATALOG.normal_green;
}

export function classifyPropToPlantSpecies(
  prop: Pick<VegetationInstance, 'kind' | 'resourceKind' | 'textureKey'>
): PlantSpeciesProfile {
  const rk = prop.resourceKind;
  if (rk === 'berry_bush') return PLANT_SPECIES_CATALOG.berry_bush;
  if (rk === 'mushroom') return PLANT_SPECIES_CATALOG.mushroom;
  if (rk === 'herb') {
    return prop.textureKey.includes('flower')
      ? PLANT_SPECIES_CATALOG.wild_flower
      : PLANT_SPECIES_CATALOG.herb;
  }
  if (rk === 'fiber') return PLANT_SPECIES_CATALOG.fiber;
  if (rk === 'magic_flora') return PLANT_SPECIES_CATALOG.magic_flora;
  if (rk === 'wild_fruit') return PLANT_SPECIES_CATALOG.wild_fruit;
  if (
    rk === 'carrot' ||
    rk === 'potato' ||
    rk === 'tomato' ||
    rk === 'cabbage' ||
    rk === 'corn' ||
    rk === 'onion' ||
    rk === 'wild_crop'
  ) {
    return PLANT_SPECIES_CATALOG.wild_veg;
  }
  if (prop.textureKey.includes('flower')) return PLANT_SPECIES_CATALOG.wild_flower;
  if (prop.kind === 'bush' || prop.textureKey.includes('bush_')) {
    return PLANT_SPECIES_CATALOG.hardy_shrub;
  }
  return PLANT_SPECIES_CATALOG.fiber;
}

export function pickTreeSpeciesForBiome(biome: BiomeId, moisture: number, hashUnit: number): TreeSpeciesProfile {
  switch (biome) {
    case BiomeId.SnowyMountains:
      return TREE_SPECIES_CATALOG.pine;
    case BiomeId.RockyHighlands:
      return hashUnit < 0.65 ? TREE_SPECIES_CATALOG.pine : TREE_SPECIES_CATALOG.birch;
    case BiomeId.Desert:
      return moisture > 0.48 && hashUnit < 0.38 ? TREE_SPECIES_CATALOG.coconut_palm : TREE_SPECIES_CATALOG.desert_dry;
    case BiomeId.Volcanic:
      return TREE_SPECIES_CATALOG.volcanic_scorched;
    case BiomeId.Swamp:
      return hashUnit < 0.72 ? TREE_SPECIES_CATALOG.swamp_willow : TREE_SPECIES_CATALOG.normal_deep;
    case BiomeId.Jungle:
      return hashUnit < 0.75
        ? TREE_SPECIES_CATALOG.jungle_canopy
        : hashUnit < 0.9
          ? TREE_SPECIES_CATALOG.banana_tree
          : TREE_SPECIES_CATALOG.coconut_palm;
    case BiomeId.FruitGrove:
      return hashUnit < 0.42
        ? TREE_SPECIES_CATALOG.apple_tree
        : hashUnit < 0.68
          ? TREE_SPECIES_CATALOG.oak
          : TREE_SPECIES_CATALOG.normal_green;
    case BiomeId.Meadow:
      return hashUnit < 0.4
        ? TREE_SPECIES_CATALOG.birch
        : hashUnit < 0.72
          ? TREE_SPECIES_CATALOG.oak
          : TREE_SPECIES_CATALOG.normal_green;
    case BiomeId.Forest:
    default:
      return hashUnit < 0.32
        ? TREE_SPECIES_CATALOG.oak
        : hashUnit < 0.56
          ? TREE_SPECIES_CATALOG.normal_deep
          : hashUnit < 0.78
            ? TREE_SPECIES_CATALOG.normal_green
            : hashUnit < 0.92
              ? TREE_SPECIES_CATALOG.birch
              : TREE_SPECIES_CATALOG.pine;
  }
}

export function isTreePropKind(kind: PropKind): boolean {
  return kind === 'tree';
}

export function getTreeTexturePrefix(speciesId: string): TreeVariant {
  switch (speciesId) {
    case 'oak':
      return 'oak';
    case 'birch':
      return 'birch';
    case 'pine':
      return 'pine';
    case 'jungle_canopy':
      return 'jungle_canopy';
    case 'swamp_willow':
      return 'swamp_willow';
    case 'desert_dry':
      return 'desert_dry';
    case 'volcanic_scorched':
      return 'volcanic_scorched';
    case 'normal_deep':
      return 'normal_deep';
    default:
      return 'normal_green';
  }
}
