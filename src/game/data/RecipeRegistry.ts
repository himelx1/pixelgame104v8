import { V5_ALL_RECIPES } from './v5Recipes';

export type RecipeStation =
  | 'hand'
  | 'crafting_table'
  | 'campfire'
  | 'furnace'
  | 'seed_processor'
  | 'water_converter'
  | 'material_processor'
  | 'spell_maker';

export interface RecipeIngredient {
  readonly itemId: string;
  readonly quantity: number;
}

export interface RecipeDefinition {
  readonly id: string;
  readonly name: string;
  readonly station: RecipeStation;
  readonly ingredients: readonly RecipeIngredient[];
  readonly outputItemId: string;
  readonly outputQuantity: number;
  readonly minOutputQty?: number;
  readonly maxOutputQty?: number;
  /** Optional secondary byproduct (e.g. returning empty waterskin after boiling soup) */
  readonly byproductItemId?: string;
  readonly byproductQuantity?: number;
  /** Real-world processing duration in seconds (0 = instant with craft animation) */
  readonly durationSec: number;
  readonly description: string;
}

const V4_RECIPES: readonly RecipeDefinition[] = [
  // --- Hand Crafting (available anywhere, also listed at Crafting Table) ---
  {
    id: 'craft_wood_axe',
    name: 'Woodcutting Axe',
    station: 'hand',
    ingredients: [
      { itemId: 'branch', quantity: 3 },
      { itemId: 'stone', quantity: 2 },
      { itemId: 'fiber', quantity: 2 },
    ],
    outputItemId: 'wood_axe',
    outputQuantity: 1,
    durationSec: 0,
    description: 'Essential tool for felling trees and gathering wood logs.',
  },
  {
    id: 'craft_stone_pickaxe',
    name: 'Stone Pickaxe',
    station: 'hand',
    ingredients: [
      { itemId: 'branch', quantity: 3 },
      { itemId: 'stone', quantity: 3 },
      { itemId: 'fiber', quantity: 2 },
    ],
    outputItemId: 'stone_pickaxe',
    outputQuantity: 1,
    durationSec: 0,
    description: 'Essential tool for mining rocks and coal veins.',
  },
  {
    id: 'craft_wooden_hoe',
    name: 'Wooden Hoe',
    station: 'hand',
    ingredients: [
      { itemId: 'branch', quantity: 2 },
      { itemId: 'wood', quantity: 2 },
      { itemId: 'fiber', quantity: 2 },
    ],
    outputItemId: 'wooden_hoe',
    outputQuantity: 1,
    durationSec: 0,
    description: 'Tills grassy or woodland earth into farmland plots.',
  },
  {
    id: 'craft_watering_can',
    name: 'Watering Can',
    station: 'hand',
    ingredients: [
      { itemId: 'plank', quantity: 3 },
      { itemId: 'stone', quantity: 2 },
      { itemId: 'fiber', quantity: 1 },
    ],
    outputItemId: 'watering_can',
    outputQuantity: 1,
    durationSec: 0,
    description: 'Watering vessel holding 8 pours for growing farm crops faster.',
  },
  {
    id: 'craft_campfire',
    name: 'Campfire',
    station: 'hand',
    ingredients: [
      { itemId: 'stone', quantity: 5 },
      { itemId: 'branch', quantity: 4 },
    ],
    outputItemId: 'campfire',
    outputQuantity: 1,
    durationSec: 0,
    description: 'Provides warm night light, heat in cold biomes, and cooking.',
  },
  {
    id: 'craft_table',
    name: 'Crafting Table',
    station: 'hand',
    ingredients: [
      { itemId: 'wood', quantity: 4 },
      { itemId: 'fiber', quantity: 2 },
    ],
    outputItemId: 'crafting_table',
    outputQuantity: 1,
    durationSec: 0,
    description: 'Workstation unlocking chests, beds, furnaces, and fine prep.',
  },
  {
    id: 'craft_plank',
    name: 'Wood Planks',
    station: 'hand',
    ingredients: [{ itemId: 'wood', quantity: 1 }],
    outputItemId: 'plank',
    outputQuantity: 2,
    durationSec: 0,
    description: 'Split a wood log into two useful planks.',
  },
  {
    id: 'craft_waterskin',
    name: 'Empty Waterskin',
    station: 'hand',
    ingredients: [{ itemId: 'fiber', quantity: 4 }],
    outputItemId: 'waterskin_empty',
    outputQuantity: 1,
    durationSec: 0,
    description: 'Refillable flask for carrying fresh water from rivers or lakes.',
  },
  {
    id: 'craft_berry_mix',
    name: 'Berry Mix',
    station: 'hand',
    ingredients: [
      { itemId: 'berry', quantity: 3 },
      { itemId: 'herb', quantity: 1 },
    ],
    outputItemId: 'berry_mix',
    outputQuantity: 1,
    durationSec: 0,
    description: 'Quick trail snack (+22 hunger, +10 thirst, +12 stamina).',
  },
  {
    id: 'craft_coconut_drink',
    name: 'Coconut Drink',
    station: 'hand',
    ingredients: [{ itemId: 'coconut', quantity: 1 }],
    outputItemId: 'coconut_drink',
    outputQuantity: 1,
    durationSec: 0,
    description: 'Cooling tropical drink (+34 thirst, +6 hunger, +10 stamina).',
  },
  {
    id: 'craft_veggie_mix',
    name: 'Vegetable Mix',
    station: 'hand',
    ingredients: [
      { itemId: 'tomato', quantity: 1 },
      { itemId: 'cabbage', quantity: 1 },
      { itemId: 'onion', quantity: 1 },
    ],
    outputItemId: 'veggie_mix',
    outputQuantity: 1,
    durationSec: 0,
    description: 'Fresh crunchy vegetable medley (+30 hunger, +14 thirst, +12 stamina).',
  },
  {
    id: 'extract_wheat_seed',
    name: 'Wheat Seeds',
    station: 'hand',
    ingredients: [{ itemId: 'fiber', quantity: 3 }],
    outputItemId: 'wheat_seed',
    outputQuantity: 2,
    durationSec: 0,
    description: 'Thrash wild grain stalks into plantable wheat seeds.',
  },
  {
    id: 'extract_pumpkin_seed',
    name: 'Pumpkin Seeds',
    station: 'hand',
    ingredients: [
      { itemId: 'fiber', quantity: 2 },
      { itemId: 'berry', quantity: 2 },
    ],
    outputItemId: 'pumpkin_seed',
    outputQuantity: 2,
    durationSec: 0,
    description: 'Forage hardy gourd seeds for planting pumpkin vines.',
  },
  {
    id: 'extract_carrot_seed',
    name: 'Carrot Seeds',
    station: 'hand',
    ingredients: [{ itemId: 'carrot', quantity: 1 }],
    outputItemId: 'carrot_seed',
    outputQuantity: 2,
    durationSec: 0,
    description: 'Prepare carrot crowns for replanting in tilled soil.',
  },
  {
    id: 'extract_potato_seed',
    name: 'Seed Potatoes',
    station: 'hand',
    ingredients: [{ itemId: 'potato', quantity: 1 }],
    outputItemId: 'potato_seed',
    outputQuantity: 2,
    durationSec: 0,
    description: 'Divide a sprouted potato into two seed eyes.',
  },
  {
    id: 'extract_tomato_seed',
    name: 'Tomato Seeds',
    station: 'hand',
    ingredients: [{ itemId: 'tomato', quantity: 1 }],
    outputItemId: 'tomato_seed',
    outputQuantity: 2,
    durationSec: 0,
    description: 'Scoop juicy seeds from a ripe garden tomato.',
  },
  {
    id: 'extract_cabbage_seed',
    name: 'Cabbage Seeds',
    station: 'hand',
    ingredients: [{ itemId: 'cabbage', quantity: 1 }],
    outputItemId: 'cabbage_seed',
    outputQuantity: 2,
    durationSec: 0,
    description: 'Collect cabbage seeds for planting.',
  },
  {
    id: 'extract_corn_seed',
    name: 'Corn Kernels',
    station: 'hand',
    ingredients: [{ itemId: 'corn', quantity: 1 }],
    outputItemId: 'corn_seed',
    outputQuantity: 2,
    durationSec: 0,
    description: 'Shell sweetcorn cobs into plantable kernels.',
  },
  {
    id: 'extract_onion_seed',
    name: 'Onion Sets',
    station: 'hand',
    ingredients: [{ itemId: 'onion', quantity: 1 }],
    outputItemId: 'onion_seed',
    outputQuantity: 2,
    durationSec: 0,
    description: 'Separate onion bulb shoots for planting.',
  },

  // --- Crafting Table Workstation Recipes ---
  {
    id: 'craft_storage_chest',
    name: 'Storage Chest',
    station: 'crafting_table',
    ingredients: [
      { itemId: 'plank', quantity: 8 },
      { itemId: 'stone', quantity: 2 },
    ],
    outputItemId: 'storage_chest',
    outputQuantity: 1,
    durationSec: 0,
    description: 'Stores up to 16 stacks (1,024 items) independently.',
  },
  {
    id: 'craft_bed',
    name: 'Survival Bed',
    station: 'crafting_table',
    ingredients: [
      { itemId: 'plank', quantity: 6 },
      { itemId: 'fiber', quantity: 8 },
    ],
    outputItemId: 'bed',
    outputQuantity: 1,
    durationSec: 0,
    description: 'Lets you sleep between 8:00 PM and 6:00 AM until dawn.',
  },
  {
    id: 'craft_furnace',
    name: 'Stone Furnace',
    station: 'crafting_table',
    ingredients: [
      { itemId: 'stone', quantity: 10 },
      { itemId: 'wood', quantity: 2 },
    ],
    outputItemId: 'furnace',
    outputQuantity: 1,
    durationSec: 0,
    description: 'Smelts charcoal, cut stone, and baked foods using fuel.',
  },
  {
    id: 'craft_fruit_salad',
    name: 'Fruit Salad',
    station: 'crafting_table',
    ingredients: [
      { itemId: 'apple', quantity: 1 },
      { itemId: 'banana', quantity: 1 },
      { itemId: 'berry', quantity: 2 },
    ],
    outputItemId: 'fruit_salad',
    outputQuantity: 1,
    durationSec: 0,
    description: 'Cooling fruit bowl (+32 hunger, +18 thirst, +14 stamina).',
  },

  // --- Campfire Cooking Recipes (require burning fuel) ---
  {
    id: 'cook_baked_potato',
    name: 'Baked Potato',
    station: 'campfire',
    ingredients: [{ itemId: 'potato', quantity: 1 }],
    outputItemId: 'baked_potato',
    outputQuantity: 1,
    durationSec: 4.5,
    description: 'Warm roasted tuber (+26 hunger, +10 stamina).',
  },
  {
    id: 'cook_mushroom',
    name: 'Cooked Mushroom',
    station: 'campfire',
    ingredients: [{ itemId: 'mushroom', quantity: 2 }],
    outputItemId: 'cooked_mushroom',
    outputQuantity: 1,
    durationSec: 4.0,
    description: 'Fire-seared mushrooms (+20 hunger, +12 stamina).',
  },
  {
    id: 'cook_veggies',
    name: 'Cooked Veggies',
    station: 'campfire',
    ingredients: [
      { itemId: 'carrot', quantity: 2 },
      { itemId: 'potato', quantity: 1 },
    ],
    outputItemId: 'cooked_veggies',
    outputQuantity: 1,
    durationSec: 6.0,
    description: 'Hearty roasted veggies (+38 hunger, +18 stamina, +6 health).',
  },
  {
    id: 'cook_veggie_soup',
    name: 'Vegetable Soup',
    station: 'campfire',
    ingredients: [
      { itemId: 'carrot', quantity: 1 },
      { itemId: 'potato', quantity: 1 },
      { itemId: 'cabbage', quantity: 1 },
      { itemId: 'herb', quantity: 1 },
      { itemId: 'waterskin_full', quantity: 1 },
    ],
    outputItemId: 'veggie_soup',
    outputQuantity: 1,
    byproductItemId: 'waterskin_empty',
    byproductQuantity: 1,
    durationSec: 7.5,
    description: 'Warm nourishing broth (+44 hunger, +30 thirst, +14 health).',
  },
  {
    id: 'cook_tomato_soup',
    name: 'Tomato Soup',
    station: 'campfire',
    ingredients: [
      { itemId: 'tomato', quantity: 2 },
      { itemId: 'onion', quantity: 1 },
      { itemId: 'herb', quantity: 1 },
      { itemId: 'waterskin_full', quantity: 1 },
    ],
    outputItemId: 'tomato_soup',
    outputQuantity: 1,
    byproductItemId: 'waterskin_empty',
    byproductQuantity: 1,
    durationSec: 7.0,
    description: 'Velvety tomato & onion broth (+38 hunger, +26 thirst, +12 health).',
  },
  {
    id: 'cook_corn',
    name: 'Cooked Corn',
    station: 'campfire',
    ingredients: [{ itemId: 'corn', quantity: 1 }],
    outputItemId: 'cooked_corn',
    outputQuantity: 1,
    durationSec: 4.5,
    description: 'Fire-roasted corn cob (+28 hunger, +14 stamina).',
  },
  {
    id: 'cook_banana_dish',
    name: 'Banana Dish',
    station: 'campfire',
    ingredients: [{ itemId: 'banana', quantity: 2 }],
    outputItemId: 'banana_dish',
    outputQuantity: 1,
    durationSec: 5.0,
    description: 'Caramelized roasted bananas (+34 hunger, +22 stamina, +8 health).',
  },
  {
    id: 'cook_bread',
    name: 'Hearth Bread',
    station: 'campfire',
    ingredients: [{ itemId: 'wheat', quantity: 3 }],
    outputItemId: 'bread',
    outputQuantity: 1,
    durationSec: 5.5,
    description: 'Warm crusted bread loaf (+34 hunger, +16 stamina, +4 health).',
  },
  {
    id: 'cook_roasted_pumpkin',
    name: 'Roasted Pumpkin',
    station: 'campfire',
    ingredients: [{ itemId: 'pumpkin', quantity: 1 }],
    outputItemId: 'roasted_pumpkin',
    outputQuantity: 1,
    durationSec: 5.0,
    description: 'Warm caramelized pumpkin wedges (+30 hunger, +14 stamina).',
  },
  {
    id: 'cook_pumpkin_soup',
    name: 'Pumpkin Soup',
    station: 'campfire',
    ingredients: [
      { itemId: 'pumpkin', quantity: 1 },
      { itemId: 'onion', quantity: 1 },
      { itemId: 'waterskin_full', quantity: 1 },
    ],
    outputItemId: 'pumpkin_soup',
    outputQuantity: 1,
    byproductItemId: 'waterskin_empty',
    byproductQuantity: 1,
    durationSec: 7.5,
    description: 'Creamy spiced harvest soup (+46 hunger, +28 thirst, +16 health).',
  },

  // --- Furnace Processing Recipes (single input slot + fuel slot -> output slot) ---
  {
    id: 'smelt_charcoal',
    name: 'Charcoal',
    station: 'furnace',
    ingredients: [{ itemId: 'wood', quantity: 1 }],
    outputItemId: 'charcoal',
    outputQuantity: 1,
    durationSec: 6.0,
    description: 'Chars a wood log into long-burning charcoal (90s fuel).',
  },
  {
    id: 'smelt_stone_brick',
    name: 'Cut Stone',
    station: 'furnace',
    ingredients: [{ itemId: 'stone', quantity: 2 }],
    outputItemId: 'stone_brick',
    outputQuantity: 1,
    durationSec: 6.5,
    description: 'Bakes rough stones into sturdy dressed stone blocks.',
  },
  {
    id: 'smelt_baked_potato',
    name: 'Baked Potato',
    station: 'furnace',
    ingredients: [{ itemId: 'potato', quantity: 1 }],
    outputItemId: 'baked_potato',
    outputQuantity: 1,
    durationSec: 4.0,
    description: 'Quickly bakes a potato inside the stone kiln.',
  },
  {
    id: 'smelt_cooked_mushroom',
    name: 'Cooked Mushroom',
    station: 'furnace',
    ingredients: [{ itemId: 'mushroom', quantity: 1 }],
    outputItemId: 'cooked_mushroom',
    outputQuantity: 1,
    durationSec: 3.5,
    description: 'Roasts a woodland mushroom over glowing embers.',
  },
  {
    id: 'smelt_cooked_veggies',
    name: 'Cooked Veggies',
    station: 'furnace',
    ingredients: [{ itemId: 'carrot', quantity: 2 }],
    outputItemId: 'cooked_veggies',
    outputQuantity: 1,
    durationSec: 5.0,
    description: 'Roasts crisp carrots into a hearty campfire dish.',
  },
  {
    id: 'smelt_cooked_corn',
    name: 'Cooked Corn',
    station: 'furnace',
    ingredients: [{ itemId: 'corn', quantity: 1 }],
    outputItemId: 'cooked_corn',
    outputQuantity: 1,
    durationSec: 4.0,
    description: 'Bakes sweetcorn over glowing stone kiln embers.',
  },
  {
    id: 'smelt_banana_dish',
    name: 'Banana Dish',
    station: 'furnace',
    ingredients: [{ itemId: 'banana', quantity: 2 }],
    outputItemId: 'banana_dish',
    outputQuantity: 1,
    durationSec: 4.5,
    description: 'Caramelizes ripe bananas inside the warm stone kiln.',
  },
  {
    id: 'smelt_bread',
    name: 'Hearth Bread',
    station: 'furnace',
    ingredients: [{ itemId: 'wheat', quantity: 3 }],
    outputItemId: 'bread',
    outputQuantity: 1,
    durationSec: 4.5,
    description: 'Bakes crisp golden loaves from harvested wheat inside the kiln.',
  },
  {
    id: 'smelt_roasted_pumpkin',
    name: 'Roasted Pumpkin',
    station: 'furnace',
    ingredients: [{ itemId: 'pumpkin', quantity: 1 }],
    outputItemId: 'roasted_pumpkin',
    outputQuantity: 1,
    durationSec: 4.0,
    description: 'Roasts whole harvest pumpkin slices over kiln embers.',
  },
];

const RECIPES: readonly RecipeDefinition[] = [...V4_RECIPES, ...V5_ALL_RECIPES];

const RECIPE_MAP = new Map<string, RecipeDefinition>();
for (const r of RECIPES) {
  if (!RECIPE_MAP.has(r.id)) RECIPE_MAP.set(r.id, r);
}

export function getAllRecipes(): readonly RecipeDefinition[] {
  return RECIPES;
}

export function getRecipeDef(id: string): RecipeDefinition | undefined {
  return RECIPE_MAP.get(id);
}

export function getRecipesForStation(station: RecipeStation): RecipeDefinition[] {
  if (station === 'crafting_table') {
    return RECIPES.filter((r) => r.station === 'crafting_table' || r.station === 'hand');
  }
  return RECIPES.filter((r) => r.station === station);
}

export function findFurnaceRecipeForInput(
  itemId: string,
  quantity: number
): RecipeDefinition | undefined {
  return RECIPES.find(
    (r) =>
      r.station === 'furnace' &&
      r.ingredients.length === 1 &&
      r.ingredients[0].itemId === itemId &&
      quantity >= r.ingredients[0].quantity
  );
}

export function isValidFurnaceInputItem(itemId: string): boolean {
  return RECIPES.some(
    (r) => r.station === 'furnace' && r.ingredients[0]?.itemId === itemId
  );
}

export function findSeedProcessorRecipe(itemId: string, quantity: number): RecipeDefinition | undefined {
  return RECIPES.find(
    (r) =>
      r.station === 'seed_processor' &&
      r.ingredients.length === 1 &&
      r.ingredients[0].itemId === itemId &&
      quantity >= r.ingredients[0].quantity
  );
}

export function isValidSeedProcessorInput(itemId: string): boolean {
  return RECIPES.some(
    (r) => r.station === 'seed_processor' && r.ingredients[0]?.itemId === itemId
  );
}

/**
 * Match unordered ingredient IDs placed in Spell Maker experimental slots against spell / magical drink recipes,
 * ignoring quantity scaling so players can experiment & discover recipes safely!
 */
export function findExperimentalSpellMatch(selectedItemIds: string[]): RecipeDefinition | undefined {
  if (selectedItemIds.length < 2) return undefined;
  const counts = new Map<string, number>();
  for (const id of selectedItemIds) {
    if (!id) continue;
    counts.set(id, (counts.get(id) ?? 0) + 1);
  }
  const spellRecipes = RECIPES.filter((r) => r.station === 'spell_maker');
  // 1) Exact ingredient set match (matching water base + catalyst)
  for (const r of spellRecipes) {
    const reqIds = new Set(r.ingredients.map((i) => i.itemId));
    let allPresent = true;
    for (const id of counts.keys()) {
      if (!reqIds.has(id)) {
        allPresent = false;
        break;
      }
    }
    if (!allPresent) continue;
    if (r.ingredients.every((ing) => (counts.get(ing.itemId) ?? 0) >= 1)) {
      return r;
    }
  }
  // 2) Relaxed discovery fallback: match any unique spell catalyst (tier1Ingredient/tier2/tier3) paired with any water or empty_vial
  const hasLiquidOrVial =
    counts.has('waterskin_full') ||
    counts.has('purified_water') ||
    counts.has('mineral_water') ||
    counts.has('spring_water') ||
    counts.has('moon_water') ||
    counts.has('sun_water') ||
    counts.has('crystal_water') ||
    counts.has('arcane_water') ||
    counts.has('honey_water') ||
    counts.has('empty_vial');
  if (!hasLiquidOrVial) return undefined;

  for (const r of spellRecipes) {
    const nonBaseIngs = r.ingredients.filter(
      (i) => i.itemId !== 'empty_vial' && !i.itemId.endsWith('_water') && i.itemId !== 'waterskin_full'
    );
    if (nonBaseIngs.length > 0 && nonBaseIngs.every((ing) => counts.has(ing.itemId))) {
      return r;
    }
  }
  return undefined;
}

