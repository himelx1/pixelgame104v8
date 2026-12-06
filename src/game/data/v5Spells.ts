export type EffectId =
  | 'warmth'
  | 'frost_resist'
  | 'heat_resist'
  | 'speed'
  | 'strength'
  | 'woodcutting'
  | 'mining'
  | 'harvesting'
  | 'water_breathing'
  | 'night_vision'
  | 'fortune'
  | 'resource_detection'
  | 'rare_detection'
  | 'stamina_restore'
  | 'health_restore'
  | 'water_restore'
  | 'hunger_restore'
  | 'crop_growth'
  | 'crop_yield'
  | 'durability_protect'
  | 'gathering_efficiency'
  | 'nature_protect';

export type EffectLevel = 1 | 2 | 3;

export interface SpellEffectApplication {
  readonly effectId: EffectId;
  readonly level: EffectLevel;
  readonly durationSec: number;
}

export interface SpellMetadata {
  readonly effectId: EffectId;
  readonly baseName: string;
  readonly shortLabel: string;
  readonly description: string;
  readonly accentColor: string;
  readonly secondaryColor: string;
  readonly iconSymbol: string;
  readonly levelDurations: readonly [number, number, number];
  readonly baseWaterId: string;
  readonly tier1Ingredient: { readonly itemId: string; readonly quantity: number };
  readonly tier2Ingredient: { readonly itemId: string; readonly quantity: number };
  readonly tier3Ingredient: { readonly itemId: string; readonly quantity: number };
  readonly immediateConsume?: {
    readonly hunger?: number;
    readonly thirst?: number;
    readonly stamina?: number;
    readonly health?: number;
    readonly temperature?: number;
  };
}

export const V5_SPELL_SPECS: readonly SpellMetadata[] = [
  {
    effectId: 'warmth',
    baseName: 'Ember Warmth Elixir',
    shortLabel: 'Warmth',
    description: 'Radiates inner hearth heat and raises body warmth steadily.',
    accentColor: '#f56a2c',
    secondaryColor: '#ffd06b',
    iconSymbol: 'flame',
    levelDurations: [90, 150, 240],
    baseWaterId: 'spring_water',
    tier1Ingredient: { itemId: 'ember_root', quantity: 2 },
    tier2Ingredient: { itemId: 'ember_essence', quantity: 1 },
    tier3Ingredient: { itemId: 'volcanic_heart', quantity: 1 },
    immediateConsume: { thirst: 12, temperature: 16 },
  },
  {
    effectId: 'frost_resist',
    baseName: 'Frost Ward Tonic',
    shortLabel: 'Frost Resist',
    description: 'Shields the body against icy winds and snowy mountain chill.',
    accentColor: '#5ec9f5',
    secondaryColor: '#d9f5ff',
    iconSymbol: 'shield_ice',
    levelDurations: [110, 180, 300],
    baseWaterId: 'purified_water',
    tier1Ingredient: { itemId: 'frostleaf', quantity: 2 },
    tier2Ingredient: { itemId: 'frost_essence', quantity: 1 },
    tier3Ingredient: { itemId: 'crystal_bloom', quantity: 2 },
    immediateConsume: { thirst: 14, temperature: 8 },
  },
  {
    effectId: 'heat_resist',
    baseName: 'Oasis Cool Draught',
    shortLabel: 'Heat Resist',
    description: 'Cools skin against scorching desert dunes and volcanic calderas.',
    accentColor: '#48e0c2',
    secondaryColor: '#b5fff0',
    iconSymbol: 'droplet',
    levelDurations: [110, 180, 300],
    baseWaterId: 'mineral_water',
    tier1Ingredient: { itemId: 'desert_sage', quantity: 2 },
    tier2Ingredient: { itemId: 'spirit_dew', quantity: 2 },
    tier3Ingredient: { itemId: 'aether_core', quantity: 1 },
    immediateConsume: { thirst: 22, temperature: -16 },
  },
  {
    effectId: 'speed',
    baseName: 'Swiftfoot Brew',
    shortLabel: 'Speed',
    description: 'Accelerates walking, sprinting, and joystick/keyboard travel up to 2x speed.',
    accentColor: '#42d4ff',
    secondaryColor: '#b8f4ff',
    iconSymbol: 'bolt',
    levelDurations: [75, 130, 210],
    baseWaterId: 'spring_water',
    tier1Ingredient: { itemId: 'starlight_moss', quantity: 2 },
    tier2Ingredient: { itemId: 'silver_pollen', quantity: 2 },
    tier3Ingredient: { itemId: 'aether_core', quantity: 1 },
    immediateConsume: { thirst: 12, stamina: 20 },
  },
  {
    effectId: 'strength',
    baseName: 'Titan Strength Philter',
    shortLabel: 'Strength',
    description: 'Multiplies swing power for felling tough trees and shattering heavy ore boulders.',
    accentColor: '#d93838',
    secondaryColor: '#ff9678',
    iconSymbol: 'sword',
    levelDurations: [90, 150, 240],
    baseWaterId: 'mineral_water',
    tier1Ingredient: { itemId: 'copper_dust', quantity: 2 },
    tier2Ingredient: { itemId: 'iron_dust', quantity: 2 },
    tier3Ingredient: { itemId: 'dragon_scale', quantity: 1 },
    immediateConsume: { thirst: 10, stamina: 15 },
  },
  {
    effectId: 'woodcutting',
    baseName: 'Lumberjack Spirit Brew',
    shortLabel: 'Woodcutting',
    description: 'Cuts trees faster and grants bonus logs and pine resin per tree felled.',
    accentColor: '#b86b35',
    secondaryColor: '#e8b06b',
    iconSymbol: 'axe',
    levelDurations: [100, 170, 260],
    baseWaterId: 'spring_water',
    tier1Ingredient: { itemId: 'pine_resin', quantity: 2 },
    tier2Ingredient: { itemId: 'amber_sap', quantity: 2 },
    tier3Ingredient: { itemId: 'forest_emblem', quantity: 1 },
    immediateConsume: { thirst: 12, stamina: 10 },
  },
  {
    effectId: 'mining',
    baseName: 'Deep Miner Draught',
    shortLabel: 'Mining',
    description: 'Shatters rocks, coal, copper, gold, and crystal veins with bonus ore drops.',
    accentColor: '#7a87b8',
    secondaryColor: '#c9d4ff',
    iconSymbol: 'pickaxe',
    levelDurations: [100, 170, 260],
    baseWaterId: 'mineral_water',
    tier1Ingredient: { itemId: 'stone_powder', quantity: 2 },
    tier2Ingredient: { itemId: 'gold_dust', quantity: 2 },
    tier3Ingredient: { itemId: 'crystal_geode', quantity: 1 },
    immediateConsume: { thirst: 12, stamina: 10 },
  },
  {
    effectId: 'harvesting',
    baseName: 'Bountiful Harvest Tonic',
    shortLabel: 'Harvesting',
    description: 'Speeds plant gathering and multiplies wild fruit & mushroom yields.',
    accentColor: '#5ec94b',
    secondaryColor: '#c2ff9e',
    iconSymbol: 'leaf',
    levelDurations: [100, 170, 260],
    baseWaterId: 'honey_water',
    tier1Ingredient: { itemId: 'herb', quantity: 3 },
    tier2Ingredient: { itemId: 'nature_essence', quantity: 1 },
    tier3Ingredient: { itemId: 'golden_acorn', quantity: 1 },
    immediateConsume: { thirst: 14, hunger: 6 },
  },
  {
    effectId: 'water_breathing',
    baseName: 'Gillfin Aquatic Tonic',
    shortLabel: 'Water Breath',
    description: 'Grants effortless underwater breathing and cancels deep-water drowning & swim fatigue.',
    accentColor: '#2ba8e0',
    secondaryColor: '#91ecff',
    iconSymbol: 'wave',
    levelDurations: [120, 200, 320],
    baseWaterId: 'purified_water',
    tier1Ingredient: { itemId: 'sea_kelp', quantity: 2 },
    tier2Ingredient: { itemId: 'swamp_lotus', quantity: 2 },
    tier3Ingredient: { itemId: 'sea_pearl', quantity: 1 },
    immediateConsume: { thirst: 20, stamina: 15 },
  },
  {
    effectId: 'night_vision',
    baseName: 'Owl-Eye Moon Philter',
    shortLabel: 'Night Vision',
    description: 'Illuminates dark nights, storms, and deep shadows cleanly without torches.',
    accentColor: '#9b63ff',
    secondaryColor: '#e2c7ff',
    iconSymbol: 'eye',
    levelDurations: [120, 200, 320],
    baseWaterId: 'moon_water',
    tier1Ingredient: { itemId: 'glowcap_mushroom', quantity: 2 },
    tier2Ingredient: { itemId: 'moonpetal', quantity: 2 },
    tier3Ingredient: { itemId: 'star_relic', quantity: 1 },
    immediateConsume: { thirst: 12 },
  },
  {
    effectId: 'fortune',
    baseName: 'Clover Fortune Elixir',
    shortLabel: 'Fortune',
    description: 'Boosts chance of rare gem shards, bonus seeds, and collectible finds.',
    accentColor: '#f5cc38',
    secondaryColor: '#fff5a6',
    iconSymbol: 'star',
    levelDurations: [95, 160, 260],
    baseWaterId: 'sun_water',
    tier1Ingredient: { itemId: 'silver_pollen', quantity: 2 },
    tier2Ingredient: { itemId: 'gold_dust', quantity: 2 },
    tier3Ingredient: { itemId: 'ancient_coin', quantity: 1 },
    immediateConsume: { thirst: 12, stamina: 10 },
  },
  {
    effectId: 'resource_detection',
    baseName: "Seeker's Resource Sight",
    shortLabel: 'Ore Sight',
    description: 'Highlights nearby mineral veins, herbs, and forageable nodes cleanly.',
    accentColor: '#48e08a',
    secondaryColor: '#b5ffd4',
    iconSymbol: 'radar',
    levelDurations: [95, 160, 260],
    baseWaterId: 'crystal_water',
    tier1Ingredient: { itemId: 'copper_dust', quantity: 2 },
    tier2Ingredient: { itemId: 'crystal_dust', quantity: 2 },
    tier3Ingredient: { itemId: 'broken_compass', quantity: 1 },
    immediateConsume: { thirst: 12 },
  },
  {
    effectId: 'rare_detection',
    baseName: 'Treasure Sense Brew',
    shortLabel: 'Rare Sight',
    description: 'Pinpoints rare gold, crystal veins, magic flora, and ancient collectibles at long range.',
    accentColor: '#eb5ee0',
    secondaryColor: '#ffb5f8',
    iconSymbol: 'gem',
    levelDurations: [90, 150, 240],
    baseWaterId: 'arcane_water',
    tier1Ingredient: { itemId: 'crystal_dust', quantity: 2 },
    tier2Ingredient: { itemId: 'arcane_powder', quantity: 2 },
    tier3Ingredient: { itemId: 'jade_idol', quantity: 1 },
    immediateConsume: { thirst: 12 },
  },
  {
    effectId: 'stamina_restore',
    baseName: 'Endurance Nectar',
    shortLabel: 'Stamina',
    description: 'Instantly restores stamina and slashes sprinting/tool fatigue drain.',
    accentColor: '#f5b838',
    secondaryColor: '#ffe794',
    iconSymbol: 'stamina',
    levelDurations: [90, 150, 240],
    baseWaterId: 'honey_water',
    tier1Ingredient: { itemId: 'sunblossom', quantity: 2 },
    tier2Ingredient: { itemId: 'mana_essence', quantity: 1 },
    tier3Ingredient: { itemId: 'sun_medallion', quantity: 1 },
    immediateConsume: { thirst: 16, stamina: 45 },
  },
  {
    effectId: 'health_restore',
    baseName: 'Crimson Vitality Potion',
    shortLabel: 'Vitality',
    description: 'Mends wounds immediately and accelerates passive health regeneration.',
    accentColor: '#e8385d',
    secondaryColor: '#ff9cb0',
    iconSymbol: 'heart',
    levelDurations: [75, 130, 210],
    baseWaterId: 'spring_water',
    tier1Ingredient: { itemId: 'pomegranate', quantity: 2 },
    tier2Ingredient: { itemId: 'spirit_dew', quantity: 2 },
    tier3Ingredient: { itemId: 'aether_core', quantity: 1 },
    immediateConsume: { thirst: 14, health: 28 },
  },
  {
    effectId: 'water_restore',
    baseName: 'Hydration Spring Dew',
    shortLabel: 'Hydration',
    description: 'Deeply quenches thirst and preserves body hydration in scorching heat.',
    accentColor: '#36c2f5',
    secondaryColor: '#adf0ff',
    iconSymbol: 'water',
    levelDurations: [110, 180, 280],
    baseWaterId: 'purified_water',
    tier1Ingredient: { itemId: 'watermelon', quantity: 1 },
    tier2Ingredient: { itemId: 'spirit_dew', quantity: 1 },
    tier3Ingredient: { itemId: 'sea_pearl', quantity: 1 },
    immediateConsume: { thirst: 48, temperature: -8 },
  },
  {
    effectId: 'hunger_restore',
    baseName: 'Feast Satiety Tonic',
    shortLabel: 'Satiety',
    description: 'Nourishes the stomach and drastically slows hunger decay on expeditions.',
    accentColor: '#d98a36',
    secondaryColor: '#ffd28c',
    iconSymbol: 'bread',
    levelDurations: [110, 180, 280],
    baseWaterId: 'honey_water',
    tier1Ingredient: { itemId: 'sweet_potato', quantity: 2 },
    tier2Ingredient: { itemId: 'amber_sap', quantity: 2 },
    tier3Ingredient: { itemId: 'golden_acorn', quantity: 1 },
    immediateConsume: { hunger: 40, thirst: 12 },
  },
  {
    effectId: 'crop_growth',
    baseName: 'Verdant Growth Elixir',
    shortLabel: 'Crop Growth',
    description: 'Supercharges farmland growth speed across every planted fruit and vegetable.',
    accentColor: '#5ed94c',
    secondaryColor: '#c9ff9e',
    iconSymbol: 'sprout',
    levelDurations: [120, 200, 320],
    baseWaterId: 'spring_water',
    tier1Ingredient: { itemId: 'rich_fertilizer', quantity: 2 },
    tier2Ingredient: { itemId: 'nature_essence', quantity: 2 },
    tier3Ingredient: { itemId: 'forest_emblem', quantity: 1 },
    immediateConsume: { thirst: 12 },
  },
  {
    effectId: 'crop_yield',
    baseName: 'Fertile Bounty Draught',
    shortLabel: 'Crop Yield',
    description: 'Increases produce and seed yield whenever harvesting ripe farm tiles.',
    accentColor: '#a3e038',
    secondaryColor: '#e5ff9c',
    iconSymbol: 'basket',
    levelDurations: [110, 180, 280],
    baseWaterId: 'honey_water',
    tier1Ingredient: { itemId: 'bone_meal', quantity: 2 },
    tier2Ingredient: { itemId: 'silver_pollen', quantity: 2 },
    tier3Ingredient: { itemId: 'golden_acorn', quantity: 1 },
    immediateConsume: { thirst: 12, hunger: 8 },
  },
  {
    effectId: 'durability_protect',
    baseName: 'Unbreaking Forge Oil',
    shortLabel: 'Tool Guard',
    description: 'Coats tools and stamina reserves to reduce chop/mine/farm effort.',
    accentColor: '#9e84d9',
    secondaryColor: '#decfff',
    iconSymbol: 'anvil',
    levelDurations: [110, 180, 300],
    baseWaterId: 'mineral_water',
    tier1Ingredient: { itemId: 'pine_resin', quantity: 2 },
    tier2Ingredient: { itemId: 'iron_dust', quantity: 2 },
    tier3Ingredient: { itemId: 'obsidian_totem', quantity: 1 },
    immediateConsume: { thirst: 10 },
  },
  {
    effectId: 'gathering_efficiency',
    baseName: 'Nimble Hands Elixir',
    shortLabel: 'Fast Gather',
    description: 'Cuts swing/gather animations faster and improves pickup efficiency.',
    accentColor: '#3fd9a8',
    secondaryColor: '#adffdf',
    iconSymbol: 'hand',
    levelDurations: [100, 170, 260],
    baseWaterId: 'crystal_water',
    tier1Ingredient: { itemId: 'starlight_moss', quantity: 2 },
    tier2Ingredient: { itemId: 'mana_essence', quantity: 1 },
    tier3Ingredient: { itemId: 'emerald_beetle', quantity: 1 },
    immediateConsume: { thirst: 12, stamina: 12 },
  },
  {
    effectId: 'nature_protect',
    baseName: "Druid's Sanctuary Brew",
    shortLabel: 'Sanctuary',
    description: 'Calms wild beasts, shields against mild cold/heat, and deepens companion warmth.',
    accentColor: '#48b878',
    secondaryColor: '#b3ffd1',
    iconSymbol: 'clover',
    levelDurations: [120, 200, 320],
    baseWaterId: 'moon_water',
    tier1Ingredient: { itemId: 'swamp_lotus', quantity: 2 },
    tier2Ingredient: { itemId: 'nature_essence', quantity: 2 },
    tier3Ingredient: { itemId: 'moon_charm', quantity: 1 },
    immediateConsume: { thirst: 16, health: 10, stamina: 12 },
  },
];

export interface MagicalDrinkSpec {
  readonly id: string;
  readonly name: string;
  readonly description: string;
  readonly accentColor: string;
  readonly secondaryColor: string;
  readonly effects: readonly SpellEffectApplication[];
  readonly consume: {
    readonly hunger?: number;
    readonly thirst: number;
    readonly stamina?: number;
    readonly health?: number;
    readonly temperature?: number;
  };
  readonly baseWaterId: string;
  readonly ingredients: readonly { readonly itemId: string; readonly quantity: number }[];
}

export const V5_MAGICAL_DRINKS: readonly MagicalDrinkSpec[] = [
  {
    id: 'moonlight_tea',
    name: 'Moonlight Blossom Tea',
    description: 'Luminous midnight infusion granting night vision and serene calm.',
    accentColor: '#7b78ff',
    secondaryColor: '#d1d4ff',
    effects: [
      { effectId: 'night_vision', level: 1, durationSec: 120 },
      { effectId: 'nature_protect', level: 1, durationSec: 120 },
    ],
    consume: { thirst: 28, stamina: 16, health: 8 },
    baseWaterId: 'moon_water',
    ingredients: [
      { itemId: 'moonpetal', quantity: 1 },
      { itemId: 'herb', quantity: 2 },
    ],
  },
  {
    id: 'sunberry_nectar',
    name: 'Sunberry Nectar',
    description: 'Golden dawn elixir combining sunlit berries for stamina and crop fortune.',
    accentColor: '#f5a638',
    secondaryColor: '#ffe79e',
    effects: [
      { effectId: 'stamina_restore', level: 1, durationSec: 105 },
      { effectId: 'fortune', level: 1, durationSec: 105 },
    ],
    consume: { thirst: 30, hunger: 12, stamina: 28 },
    baseWaterId: 'sun_water',
    ingredients: [
      { itemId: 'sunblossom', quantity: 1 },
      { itemId: 'strawberry', quantity: 2 },
    ],
  },
  {
    id: 'crystal_tonic',
    name: 'Crystal Resonance Tonic',
    description: 'Sparkling mineral tonic sharpening mining power and ore sight.',
    accentColor: '#c263ff',
    secondaryColor: '#f2c4ff',
    effects: [
      { effectId: 'mining', level: 1, durationSec: 120 },
      { effectId: 'resource_detection', level: 1, durationSec: 120 },
    ],
    consume: { thirst: 24, stamina: 18 },
    baseWaterId: 'crystal_water',
    ingredients: [
      { itemId: 'crystal_bloom', quantity: 1 },
      { itemId: 'crystal_dust', quantity: 1 },
    ],
  },
  {
    id: 'frostleaf_infusion',
    name: 'Frostleaf Glacier Tea',
    description: 'Refreshing herbal brew granting heat shield and lasting hydration.',
    accentColor: '#4be0ed',
    secondaryColor: '#c9fcff',
    effects: [
      { effectId: 'heat_resist', level: 1, durationSec: 140 },
      { effectId: 'water_restore', level: 1, durationSec: 140 },
    ],
    consume: { thirst: 40, temperature: -12, stamina: 14 },
    baseWaterId: 'purified_water',
    ingredients: [
      { itemId: 'frostleaf', quantity: 1 },
      { itemId: 'cucumber', quantity: 1 },
    ],
  },
  {
    id: 'ember_cider',
    name: 'Ember Spiced Cider',
    description: 'Piping spiced apple brew granting warmth and frost resistance.',
    accentColor: '#e85b2c',
    secondaryColor: '#ffc278',
    effects: [
      { effectId: 'warmth', level: 1, durationSec: 140 },
      { effectId: 'frost_resist', level: 1, durationSec: 140 },
    ],
    consume: { thirst: 26, hunger: 10, temperature: 16, stamina: 15 },
    baseWaterId: 'spring_water',
    ingredients: [
      { itemId: 'ember_root', quantity: 1 },
      { itemId: 'apple', quantity: 2 },
    ],
  },
  {
    id: 'oasis_elixir',
    name: 'Oasis Spirit Elixir',
    description: 'Sacred spring brew restoring vitality, water, and swiftness.',
    accentColor: '#36e0a8',
    secondaryColor: '#b5ffe6',
    effects: [
      { effectId: 'speed', level: 1, durationSec: 110 },
      { effectId: 'water_breathing', level: 1, durationSec: 110 },
    ],
    consume: { thirst: 36, health: 14, stamina: 18 },
    baseWaterId: 'spring_water',
    ingredients: [
      { itemId: 'desert_sage', quantity: 1 },
      { itemId: 'spirit_dew', quantity: 1 },
    ],
  },
  {
    id: 'forest_harmony_brew',
    name: 'Forest Harmony Brew',
    description: 'Emerald woodland draught empowering woodcutting and green harvests.',
    accentColor: '#4ec959',
    secondaryColor: '#b8ffbd',
    effects: [
      { effectId: 'woodcutting', level: 1, durationSec: 130 },
      { effectId: 'harvesting', level: 1, durationSec: 130 },
    ],
    consume: { thirst: 28, hunger: 8, stamina: 16 },
    baseWaterId: 'honey_water',
    ingredients: [
      { itemId: 'amber_sap', quantity: 1 },
      { itemId: 'pine_resin', quantity: 1 },
    ],
  },
  {
    id: 'starfruit_cordial',
    name: 'Starlight Berry Cordial',
    description: 'Vivid starlit fruit cordial accelerating crop growth and crop yields.',
    accentColor: '#b5ed3b',
    secondaryColor: '#eeffad',
    effects: [
      { effectId: 'crop_growth', level: 1, durationSec: 150 },
      { effectId: 'crop_yield', level: 1, durationSec: 150 },
    ],
    consume: { thirst: 30, hunger: 12, stamina: 12 },
    baseWaterId: 'honey_water',
    ingredients: [
      { itemId: 'starlight_moss', quantity: 1 },
      { itemId: 'blueberry', quantity: 2 },
    ],
  },
  {
    id: 'amber_spiced_mead',
    name: 'Amber Titan Mead',
    description: 'Golden spiced draught granting tool protection, strength, and satiety.',
    accentColor: '#d98c2b',
    secondaryColor: '#ffd485',
    effects: [
      { effectId: 'strength', level: 1, durationSec: 120 },
      { effectId: 'durability_protect', level: 1, durationSec: 120 },
    ],
    consume: { thirst: 26, hunger: 18, stamina: 24 },
    baseWaterId: 'honey_water',
    ingredients: [
      { itemId: 'amber_sap', quantity: 2 },
      { itemId: 'chili_pepper', quantity: 1 },
    ],
  },
  {
    id: 'arcane_spring_tonic',
    name: 'Arcane All-Sight Tonic',
    description: 'Rare astral potion revealing treasures while boosting nimble gathering.',
    accentColor: '#8d5ef5',
    secondaryColor: '#e4b8ff',
    effects: [
      { effectId: 'rare_detection', level: 1, durationSec: 130 },
      { effectId: 'gathering_efficiency', level: 1, durationSec: 130 },
    ],
    consume: { thirst: 28, stamina: 22, health: 12 },
    baseWaterId: 'arcane_water',
    ingredients: [
      { itemId: 'mana_essence', quantity: 1 },
      { itemId: 'silver_pollen', quantity: 1 },
    ],
  },
];

export function romanTier(level: EffectLevel): string {
  return level === 1 ? 'I' : level === 2 ? 'II' : 'III';
}

export function spellItemId(effectId: EffectId, level: EffectLevel): string {
  return `spell_${effectId}_${level}`;
}
