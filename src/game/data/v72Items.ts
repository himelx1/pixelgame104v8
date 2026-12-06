import { FURNITURE_CATALOG } from '../buildings/FurnitureCatalog';
import type { ItemDefinition, ItemSubCategory, V5IconStyle, WorkstationKind } from './v5Items';
import type { RecipeDefinition } from './RecipeRegistry';

function mapFurnitureSubCategory(cat: string): ItemSubCategory {
  if (cat === 'lighting') return 'lighting_objects';
  if (cat === 'decorative' || cat === 'seating') return 'decorative_objects';
  return 'workstations';
}

function mapFurnitureIconStyle(cat: string): V5IconStyle {
  if (cat === 'lighting') return 'lantern';
  if (cat === 'decorative' || cat === 'seating') return 'decor_prop';
  return 'machine_box';
}

function mapFurnitureWorkstationKind(id: string, fnKind: string): WorkstationKind {
  if (fnKind === 'sleep') return 'bed';
  if (fnKind === 'storage') return 'storage_chest';
  if (fnKind === 'craft') return 'crafting_table';
  if (fnKind === 'light') return 'lantern';
  if (id === 'wooden_table' || id === 'tool_rack' || id === 'equipment_rack') return 'decor';
  return 'decor';
}

export const V72_GATE_ITEMS: readonly ItemDefinition[] = [
  {
    id: 'wood_gate',
    name: 'Oak Fence Gate',
    description: 'Swinging timber gate auto-connecting to adjacent fences. Press E or tap to open/close.',
    category: 'workstation',
    subCategory: 'fences',
    rarity: 'common',
    source: 'Hand / Crafting Table',
    stackable: true,
    maxStack: 64,
    workstationKind: 'gate',
    accentColor: '#b57b45',
    secondaryColor: '#e6b880',
    iconStyle: 'fence_post',
    fenceSpec: {
      style: 'wood',
      topColor: '#d49a5d',
      midColor: '#9e693a',
      shadeColor: '#6b4222',
      isStone: false,
    },
  },
  {
    id: 'dark_wood_gate',
    name: 'Hardwood Estate Gate',
    description: 'Reinforced espresso hardwood gate fitting cleanly into wooden walls.',
    category: 'workstation',
    subCategory: 'fences',
    rarity: 'common',
    source: 'Crafting Table',
    stackable: true,
    maxStack: 64,
    workstationKind: 'gate',
    accentColor: '#5c3822',
    secondaryColor: '#8c5a37',
    iconStyle: 'fence_post',
    fenceSpec: {
      style: 'dark_wood',
      topColor: '#7d4e31',
      midColor: '#57341e',
      shadeColor: '#361f10',
      isStone: false,
    },
  },
  {
    id: 'stone_gate',
    name: 'Iron & Stone Courtyard Gate',
    description: 'Dressed ashlar stone gateposts fitted with iron bars.',
    category: 'workstation',
    subCategory: 'fences',
    rarity: 'uncommon',
    source: 'Crafting Table',
    stackable: true,
    maxStack: 64,
    workstationKind: 'gate',
    accentColor: '#989eb0',
    secondaryColor: '#cfd5e3',
    iconStyle: 'fence_post',
    fenceSpec: {
      style: 'stone',
      topColor: '#c2c8d6',
      midColor: '#8f96a8',
      shadeColor: '#5e6473',
      isStone: true,
    },
  },
  {
    id: 'copper_gate',
    name: 'Wrought Copper Gate',
    description: 'Ornate copper gate framing estate walkways and gardens.',
    category: 'workstation',
    subCategory: 'fences',
    rarity: 'uncommon',
    source: 'Crafting Table',
    stackable: true,
    maxStack: 64,
    workstationKind: 'gate',
    accentColor: '#d97642',
    secondaryColor: '#ffb580',
    iconStyle: 'fence_post',
    fenceSpec: {
      style: 'copper',
      topColor: '#eb8d54',
      midColor: '#b85f30',
      shadeColor: '#783a1b',
      isStone: false,
    },
  },
];

export const V72_FURNITURE_ITEMS: readonly ItemDefinition[] = FURNITURE_CATALOG.map((f) => ({
  id: f.id,
  name: f.name,
  description: f.description,
  category: 'workstation',
  subCategory: mapFurnitureSubCategory(f.category),
  rarity: f.category === 'lighting' && f.id !== 'floor_lamp' ? 'rare' : 'common',
  source: 'Crafting Table / Build Menu',
  stackable: true,
  maxStack: 16,
  workstationKind: mapFurnitureWorkstationKind(f.id, f.fnKind),
  accentColor: f.accentColor,
  secondaryColor: f.lightDefault?.colorHex ?? '#f5e4c3',
  iconStyle: mapFurnitureIconStyle(f.category),
  lanternSpec: f.lightDefault
    ? {
        style: f.id,
        colorHex: f.lightDefault.colorHex,
        glowHex: f.lightDefault.colorHex,
        radiusTiles: f.lightDefault.radiusTiles,
        intensity: f.lightDefault.brightness,
      }
    : undefined,
}));

export const V72_ALL_ITEMS: readonly ItemDefinition[] = [
  ...V72_GATE_ITEMS,
  ...V72_FURNITURE_ITEMS,
];

export const V72_ALL_RECIPES: readonly RecipeDefinition[] = [
  {
    id: 'craft_wood_gate',
    name: 'Oak Fence Gate',
    station: 'hand',
    ingredients: [
      { itemId: 'plank', quantity: 4 },
      { itemId: 'rope', quantity: 1 },
    ],
    outputItemId: 'wood_gate',
    outputQuantity: 1,
    durationSec: 0,
    description: 'Gate connecting directly with fences; tap or press E to swing open.',
  },
  {
    id: 'craft_dark_wood_gate',
    name: 'Hardwood Estate Gate',
    station: 'crafting_table',
    ingredients: [
      { itemId: 'plank', quantity: 5 },
      { itemId: 'iron_ingot', quantity: 1 },
    ],
    outputItemId: 'dark_wood_gate',
    outputQuantity: 1,
    durationSec: 0,
    description: 'Dark hardwood gate pairing with estate walls.',
  },
  {
    id: 'craft_stone_gate',
    name: 'Iron & Stone Gate',
    station: 'crafting_table',
    ingredients: [
      { itemId: 'stone_brick', quantity: 4 },
      { itemId: 'iron_ingot', quantity: 2 },
    ],
    outputItemId: 'stone_gate',
    outputQuantity: 1,
    durationSec: 0,
    description: 'Solid ashlar courtyard gate.',
  },
  {
    id: 'craft_copper_gate',
    name: 'Wrought Copper Gate',
    station: 'crafting_table',
    ingredients: [
      { itemId: 'copper_ingot', quantity: 3 },
      { itemId: 'plank', quantity: 2 },
    ],
    outputItemId: 'copper_gate',
    outputQuantity: 1,
    durationSec: 0,
    description: 'Gleaming copper garden gate.',
  },
  ...FURNITURE_CATALOG.map((f) => ({
    id: `craft_v72_${f.id}`,
    name: f.name,
    station: (f.cost.length <= 2 && f.category !== 'lighting' ? 'hand' : 'crafting_table') as RecipeDefinition['station'],
    ingredients: f.cost.map((c) => ({ itemId: c.itemId, quantity: c.quantity })),
    outputItemId: f.id,
    outputQuantity: 1,
    durationSec: 0,
    description: f.description,
  })),
];
