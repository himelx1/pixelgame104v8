import type { MagicalLightConfig } from '../lighting/MagicalLightSystem';
import { getDefaultLightConfigForId } from '../lighting/MagicalLightSystem';

export type FurnitureCategory =
  | 'sleeping'
  | 'storage'
  | 'work'
  | 'seating'
  | 'tool_storage'
  | 'decorative'
  | 'lighting';

export type FurnitureFunctionKind =
  | 'sleep'
  | 'storage'
  | 'craft'
  | 'seat'
  | 'tool_rack'
  | 'decor'
  | 'light';

export interface ResourceCostItem {
  readonly itemId: string;
  readonly quantity: number;
}

export interface FurnitureDefinition {
  readonly id: string;
  readonly name: string;
  readonly description: string;
  readonly category: FurnitureCategory;
  readonly fnKind: FurnitureFunctionKind;
  readonly sizeW: number;
  readonly sizeH: number;
  readonly blocksMovement: boolean;
  readonly rotatable: boolean;
  readonly canPlaceOutdoors?: boolean;
  readonly storageSlots?: number;
  readonly restBonusStamina?: number;
  readonly lightDefault?: MagicalLightConfig;
  readonly cost: readonly ResourceCostItem[];
  readonly accentColor: string;
}

export const FURNITURE_CATEGORY_META: ReadonlyArray<{
  readonly id: FurnitureCategory;
  readonly label: string;
}> = [
  { id: 'sleeping', label: 'Sleeping' },
  { id: 'storage', label: 'Storage' },
  { id: 'work', label: 'Work' },
  { id: 'seating', label: 'Seating' },
  { id: 'tool_storage', label: 'Tool Racks' },
  { id: 'decorative', label: 'Decor' },
  { id: 'lighting', label: 'Lighting' },
];

export const FURNITURE_CATALOG: readonly FurnitureDefinition[] = [
  // --- Sleeping ---
  {
    id: 'basic_bed',
    name: 'Basic Camp Bed',
    description: 'Simple timber cot with warm woven blanket. Sleep safely between 8 PM and 6 AM.',
    category: 'sleeping',
    fnKind: 'sleep',
    sizeW: 1,
    sizeH: 1,
    blocksMovement: true,
    rotatable: true,
    cost: [
      { itemId: 'plank', quantity: 6 },
      { itemId: 'cloth', quantity: 2 },
    ],
    accentColor: '#c95c4b',
  },
  {
    id: 'wooden_bed',
    name: 'Carved Wooden Bed',
    description: 'Sturdy headboard frame with quilted bedding. Restores full stamina & warmth on sleep.',
    category: 'sleeping',
    fnKind: 'sleep',
    sizeW: 1,
    sizeH: 1,
    blocksMovement: true,
    rotatable: true,
    cost: [
      { itemId: 'plank', quantity: 10 },
      { itemId: 'cloth', quantity: 4 },
      { itemId: 'rope', quantity: 2 },
    ],
    accentColor: '#4888c9',
  },
  {
    id: 'advanced_bed',
    name: 'Royal Canopy Bed',
    description: 'Plush gilded canopy bed offering deep rejuvenating slumber.',
    category: 'sleeping',
    fnKind: 'sleep',
    sizeW: 2,
    sizeH: 1,
    blocksMovement: true,
    rotatable: true,
    cost: [
      { itemId: 'plank', quantity: 14 },
      { itemId: 'cloth', quantity: 6 },
      { itemId: 'gold_ingot', quantity: 2 },
    ],
    accentColor: '#9b59d4',
  },

  // --- Player Storage (Distinct from Exploration Treasure Chests) ---
  {
    id: 'small_chest',
    name: 'Small Oak Storage Chest',
    description: 'Compact 16-slot interior storage chest for everyday supplies.',
    category: 'storage',
    fnKind: 'storage',
    sizeW: 1,
    sizeH: 1,
    blocksMovement: true,
    rotatable: true,
    canPlaceOutdoors: true,
    storageSlots: 16,
    cost: [
      { itemId: 'plank', quantity: 8 },
      { itemId: 'iron_ingot', quantity: 1 },
    ],
    accentColor: '#b57b45',
  },
  {
    id: 'large_chest',
    name: 'Reinforced Large Chest',
    description: 'Roomy 24-slot iron-banded chest built for expeditions.',
    category: 'storage',
    fnKind: 'storage',
    sizeW: 1,
    sizeH: 1,
    blocksMovement: true,
    rotatable: true,
    canPlaceOutdoors: true,
    storageSlots: 24,
    cost: [
      { itemId: 'plank', quantity: 14 },
      { itemId: 'iron_ingot', quantity: 3 },
      { itemId: 'copper_ingot', quantity: 2 },
    ],
    accentColor: '#8d93a8',
  },
  {
    id: 'wardrobe',
    name: 'Timber Wardrobe',
    description: 'Tall double-door wardrobe storing 16 stacks of gear, cloaks, and provisions.',
    category: 'storage',
    fnKind: 'storage',
    sizeW: 1,
    sizeH: 1,
    blocksMovement: true,
    rotatable: true,
    storageSlots: 16,
    cost: [
      { itemId: 'plank', quantity: 12 },
      { itemId: 'cloth', quantity: 2 },
    ],
    accentColor: '#8f5936',
  },
  {
    id: 'storage_cabinet',
    name: 'Apothecary Storage Cabinet',
    description: 'Multi-drawer 20-slot cabinet organizing herbs, crystals, and crafted parts.',
    category: 'storage',
    fnKind: 'storage',
    sizeW: 1,
    sizeH: 1,
    blocksMovement: true,
    rotatable: true,
    storageSlots: 20,
    cost: [
      { itemId: 'plank', quantity: 10 },
      { itemId: 'glass_pane', quantity: 2 },
      { itemId: 'copper_ingot', quantity: 1 },
    ],
    accentColor: '#69998a',
  },

  // --- Work ---
  {
    id: 'wooden_table',
    name: 'Oak Dining Table',
    description: 'Clean sturdy timber table grounding kitchens and living spaces.',
    category: 'work',
    fnKind: 'decor',
    sizeW: 1,
    sizeH: 1,
    blocksMovement: true,
    rotatable: true,
    cost: [{ itemId: 'plank', quantity: 6 }],
    accentColor: '#c98e55',
  },
  {
    id: 'interior_workbench',
    name: 'Interior Crafting Workbench',
    description: 'Full workshop bench letting you craft indoors beside your storage chests.',
    category: 'work',
    fnKind: 'craft',
    sizeW: 1,
    sizeH: 1,
    blocksMovement: true,
    rotatable: true,
    cost: [
      { itemId: 'plank', quantity: 8 },
      { itemId: 'stone', quantity: 4 },
    ],
    accentColor: '#b57b45',
  },
  {
    id: 'crafting_desk',
    name: 'Scholar & Blueprint Desk',
    description: 'Drafting desk for crafting tools, furniture blueprints, and arcane charms.',
    category: 'work',
    fnKind: 'craft',
    sizeW: 1,
    sizeH: 1,
    blocksMovement: true,
    rotatable: true,
    cost: [
      { itemId: 'plank', quantity: 10 },
      { itemId: 'iron_ingot', quantity: 2 },
      { itemId: 'glass_pane', quantity: 1 },
    ],
    accentColor: '#7b589c',
  },

  // --- Seating ---
  {
    id: 'wooden_chair',
    name: 'Carved Wooden Chair',
    description: 'Sit and catch your breath to rapidly restore stamina indoors.',
    category: 'seating',
    fnKind: 'seat',
    sizeW: 1,
    sizeH: 1,
    blocksMovement: true,
    rotatable: true,
    restBonusStamina: 30,
    cost: [{ itemId: 'plank', quantity: 4 }],
    accentColor: '#b57b45',
  },
  {
    id: 'oak_stool',
    name: 'Round Workshop Stool',
    description: 'Compact stool tucked neatly beside workbenches.',
    category: 'seating',
    fnKind: 'seat',
    sizeW: 1,
    sizeH: 1,
    blocksMovement: true,
    rotatable: false,
    restBonusStamina: 24,
    cost: [{ itemId: 'plank', quantity: 3 }],
    accentColor: '#d9a46c',
  },
  {
    id: 'padded_bench',
    name: 'Cushioned Hall Bench',
    description: 'Long padded bench restoring hefty stamina on a quick rest.',
    category: 'seating',
    fnKind: 'seat',
    sizeW: 1,
    sizeH: 1,
    blocksMovement: true,
    rotatable: true,
    restBonusStamina: 40,
    cost: [
      { itemId: 'plank', quantity: 6 },
      { itemId: 'cloth', quantity: 2 },
    ],
    accentColor: '#c74c52',
  },

  // --- Tool Storage ---
  {
    id: 'tool_rack',
    name: 'Timber Tool Rack',
    description: 'Mounted rack holding 8 tools for quick one-tap swapping before excursions.',
    category: 'tool_storage',
    fnKind: 'tool_rack',
    sizeW: 1,
    sizeH: 1,
    blocksMovement: true,
    rotatable: true,
    storageSlots: 8,
    cost: [
      { itemId: 'plank', quantity: 6 },
      { itemId: 'iron_ingot', quantity: 2 },
    ],
    accentColor: '#8d96a8',
  },
  {
    id: 'equipment_rack',
    name: 'Armory Equipment Stand',
    description: '12-slot standing rack organizing axes, pickaxes, detectors, and shields.',
    category: 'tool_storage',
    fnKind: 'tool_rack',
    sizeW: 1,
    sizeH: 1,
    blocksMovement: true,
    rotatable: true,
    storageSlots: 12,
    cost: [
      { itemId: 'plank', quantity: 8 },
      { itemId: 'steel_ingot', quantity: 2 },
    ],
    accentColor: '#5c82b8',
  },

  // --- Decorative ---
  {
    id: 'bookshelf',
    name: 'Oak Bookshelf',
    description: 'Tall shelf brimming with field journals, botanical guides, and arcane tomes.',
    category: 'decorative',
    fnKind: 'decor',
    sizeW: 1,
    sizeH: 1,
    blocksMovement: true,
    rotatable: true,
    cost: [
      { itemId: 'plank', quantity: 8 },
      { itemId: 'cloth', quantity: 1 },
    ],
    accentColor: '#8f5232',
  },
  {
    id: 'potted_plant',
    name: 'Terracotta Potted Fern',
    description: 'Lush indoor fern bringing living meadow warmth into rooms.',
    category: 'decorative',
    fnKind: 'decor',
    sizeW: 1,
    sizeH: 1,
    blocksMovement: true,
    rotatable: false,
    canPlaceOutdoors: true,
    cost: [
      { itemId: 'stone', quantity: 2 },
      { itemId: 'herb', quantity: 2 },
    ],
    accentColor: '#5cb852',
  },
  {
    id: 'woven_rug',
    name: 'Woven Crimson Hearth Rug',
    description: 'Soft patterned floor rug — completely walkable underneath other furniture.',
    category: 'decorative',
    fnKind: 'decor',
    sizeW: 1,
    sizeH: 1,
    blocksMovement: false,
    rotatable: true,
    cost: [{ itemId: 'cloth', quantity: 3 }],
    accentColor: '#c94149',
  },
  {
    id: 'wall_tapestry',
    name: 'Embroidered Crest Banner',
    description: 'Woven banner stand celebrating discovered lands.',
    category: 'decorative',
    fnKind: 'decor',
    sizeW: 1,
    sizeH: 1,
    blocksMovement: true,
    rotatable: true,
    cost: [
      { itemId: 'cloth', quantity: 3 },
      { itemId: 'plank', quantity: 2 },
    ],
    accentColor: '#e0ad42',
  },

  // --- Lighting Devices ---
  {
    id: 'floor_lamp',
    name: 'Warm Standing Floor Lamp',
    description: 'Cozy timber lamp casting gentle candlelight. Click to toggle or customize glow.',
    category: 'lighting',
    fnKind: 'light',
    sizeW: 1,
    sizeH: 1,
    blocksMovement: true,
    rotatable: false,
    canPlaceOutdoors: true,
    lightDefault: getDefaultLightConfigForId('floor_lamp'),
    cost: [
      { itemId: 'plank', quantity: 4 },
      { itemId: 'glass_pane', quantity: 1 },
      { itemId: 'charcoal', quantity: 1 },
    ],
    accentColor: '#ffbf5e',
  },
  {
    id: 'magical_lantern',
    name: 'Arcane Prism Lantern',
    description: 'Enchanted cyan crystal lantern customizable in color, pulse, and radius.',
    category: 'lighting',
    fnKind: 'light',
    sizeW: 1,
    sizeH: 1,
    blocksMovement: true,
    rotatable: false,
    canPlaceOutdoors: true,
    lightDefault: getDefaultLightConfigForId('magical_lantern'),
    cost: [
      { itemId: 'iron_ingot', quantity: 2 },
      { itemId: 'crystal_shard', quantity: 2 },
    ],
    accentColor: '#54f0e8',
  },
  {
    id: 'floating_orb',
    name: 'Floating Aether Orb',
    description: 'Levitating violet orb bobbing softly in mid-air while lighting rooms and paths.',
    category: 'lighting',
    fnKind: 'light',
    sizeW: 1,
    sizeH: 1,
    blocksMovement: true,
    rotatable: false,
    canPlaceOutdoors: true,
    lightDefault: getDefaultLightConfigForId('floating_orb'),
    cost: [
      { itemId: 'amethyst_crystal', quantity: 1 },
      { itemId: 'mana_essence', quantity: 2 },
      { itemId: 'gold_ingot', quantity: 1 },
    ],
    accentColor: '#b875ff',
  },
  {
    id: 'magical_crystal',
    name: 'Resonant Sky Crystal Pedestal',
    description: 'Illuminating sapphire prism bathing large halls in soothing starlight.',
    category: 'lighting',
    fnKind: 'light',
    sizeW: 1,
    sizeH: 1,
    blocksMovement: true,
    rotatable: false,
    canPlaceOutdoors: true,
    lightDefault: getDefaultLightConfigForId('magical_crystal'),
    cost: [
      { itemId: 'sapphire_crystal', quantity: 1 },
      { itemId: 'stone_brick', quantity: 3 },
    ],
    accentColor: '#6cb8ff',
  },
  {
    id: 'area_light_device',
    name: 'Sunstone Beacon Pillar',
    description: 'High-output courtyard and hall luminaire with customizable hue and animation.',
    category: 'lighting',
    fnKind: 'light',
    sizeW: 1,
    sizeH: 1,
    blocksMovement: true,
    rotatable: false,
    canPlaceOutdoors: true,
    lightDefault: getDefaultLightConfigForId('area_light_device'),
    cost: [
      { itemId: 'crystal_shard', quantity: 3 },
      { itemId: 'gold_ingot', quantity: 2 },
      { itemId: 'glass_pane', quantity: 2 },
    ],
    accentColor: '#eef6ff',
  },
];

const FURNITURE_MAP = new Map<string, FurnitureDefinition>(
  FURNITURE_CATALOG.map((f) => [f.id, f])
);

export function getFurnitureDef(id: string): FurnitureDefinition | undefined {
  return FURNITURE_MAP.get(id);
}
