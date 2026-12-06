import type { InventorySlot } from '../systems/InventorySystem';
import type { MagicalLightConfig } from '../lighting/MagicalLightSystem';
import type { ResourceCostItem } from './FurnitureCatalog';

export type BuildingCategory =
  | 'starter'
  | 'residential'
  | 'storage'
  | 'workshop'
  | 'magical'
  | 'special'
  | 'decorative';

export type BuildingFunctionTag =
  | 'sleep'
  | 'storage'
  | 'craft'
  | 'process'
  | 'magic'
  | 'research'
  | 'decor';

export type BuildingVisualStyle =
  | 'starter_cottage'
  | 'wood_cabin'
  | 'shelter'
  | 'wood_house'
  | 'large_wood_house'
  | 'farmhouse'
  | 'stone_house'
  | 'advanced_cabin'
  | 'storage_shed'
  | 'large_storage'
  | 'warehouse'
  | 'workshop'
  | 'craft_hall'
  | 'process_mill'
  | 'smithy'
  | 'kitchen'
  | 'magic_shop'
  | 'enchant_sanctum'
  | 'research_tower'
  | 'pavilion'
  | 'sanctum_hall'
  | 'gazebo'
  | 'moss_arbor';

export interface BuildingUpgradeTier {
  readonly level: number;
  readonly title: string;
  readonly interiorW: number;
  readonly interiorH: number;
  readonly storageBonusSlots: number;
  readonly craftSpeedBonusPct: number;
  readonly cost: readonly ResourceCostItem[];
  readonly summary: string;
}

export interface BuildingDefinition {
  readonly id: string;
  readonly name: string;
  readonly description: string;
  readonly category: BuildingCategory;
  readonly visualStyle: BuildingVisualStyle;
  /** Base tile footprint width (X axis) & height (Y axis) at rotation=0 */
  readonly footprintW: number;
  readonly footprintH: number;
  /** Exterior entrance doorway offset relative to rotated origin corner */
  readonly entranceOffsetX: number;
  readonly entranceOffsetY: number;
  readonly hasInterior: boolean;
  readonly defaultInteriorW: number;
  readonly defaultInteriorH: number;
  readonly defaultFloorTileId: string;
  readonly functionalTags: readonly BuildingFunctionTag[];
  readonly baseStorageSlots?: number;
  readonly cost: readonly ResourceCostItem[];
  readonly unlockLabel?: string;
  readonly minDiscoveredLandmarks?: number;
  readonly upgrades: readonly BuildingUpgradeTier[];
  readonly accentColor: string;
  readonly roofColor: string;
}

export interface PlacedFurnitureState {
  id: string;
  furnitureId: string;
  tileX: number;
  tileY: number;
  rotation: 0 | 1 | 2 | 3;
  slots?: InventorySlot[];
  lightConfig?: MagicalLightConfig;
}

export interface InteriorFloorTileEntry {
  gx: number;
  gy: number;
  tileItemId: string;
}

export interface BuildingInteriorState {
  width: number;
  height: number;
  floorTiles: InteriorFloorTileEntry[];
  furniture: PlacedFurnitureState[];
  spawnTileX: number;
  spawnTileY: number;
}

export interface PlacedBuildingState {
  id: string;
  buildingId: string;
  customName?: string;
  tileX: number;
  tileY: number;
  rotation: 0 | 1 | 2 | 3;
  elevTier: number;
  level: number;
  isStarterHouse?: boolean;
  builtStorageSlots: InventorySlot[];
  interior: BuildingInteriorState;
  createdAtDay: number;
}

export const BUILDING_CATEGORY_META: ReadonlyArray<{
  readonly id: BuildingCategory;
  readonly label: string;
}> = [
  { id: 'starter', label: 'Starter' },
  { id: 'residential', label: 'Residential' },
  { id: 'storage', label: 'Storage' },
  { id: 'workshop', label: 'Workshops' },
  { id: 'magical', label: 'Magical' },
  { id: 'special', label: 'Special' },
  { id: 'decorative', label: 'Decorative' },
];

export const BUILDING_CATALOG: readonly BuildingDefinition[] = [
  // ===================== STARTER BUILDINGS =====================
  {
    id: 'starter_house',
    name: 'Starter Homestead',
    description: 'Cozy timber-and-stone starter home with warm hearth light and customizable interior.',
    category: 'starter',
    visualStyle: 'starter_cottage',
    footprintW: 2,
    footprintH: 2,
    entranceOffsetX: 1,
    entranceOffsetY: 2,
    hasInterior: true,
    defaultInteriorW: 7,
    defaultInteriorH: 7,
    defaultFloorTileId: 'tile_wood_path',
    functionalTags: ['sleep', 'storage'],
    baseStorageSlots: 16,
    cost: [
      { itemId: 'wood', quantity: 14 },
      { itemId: 'stone', quantity: 8 },
    ],
    upgrades: [
      {
        level: 2,
        title: 'Expanded Cottage',
        interiorW: 9,
        interiorH: 9,
        storageBonusSlots: 8,
        craftSpeedBonusPct: 10,
        cost: [
          { itemId: 'plank', quantity: 16 },
          { itemId: 'stone_brick', quantity: 10 },
          { itemId: 'iron_ingot', quantity: 2 },
        ],
        summary: 'Expands interior floor to 9x9 tiles and +8 storage slots.',
      },
      {
        level: 3,
        title: 'Grand Homestead',
        interiorW: 11,
        interiorH: 11,
        storageBonusSlots: 16,
        craftSpeedBonusPct: 20,
        cost: [
          { itemId: 'plank', quantity: 28 },
          { itemId: 'granite_brick', quantity: 14 },
          { itemId: 'gold_ingot', quantity: 3 },
        ],
        summary: 'Expands interior floor to 11x11 tiles and +16 total built-in slots.',
      },
    ],
    accentColor: '#e8c493',
    roofColor: '#b84f3b',
  },
  {
    id: 'small_wooden_cabin',
    name: 'Small Wooden Cabin',
    description: 'Compact woodland cabin ideal as a quiet outpost beside rivers or groves.',
    category: 'starter',
    visualStyle: 'wood_cabin',
    footprintW: 2,
    footprintH: 2,
    entranceOffsetX: 0,
    entranceOffsetY: 2,
    hasInterior: true,
    defaultInteriorW: 6,
    defaultInteriorH: 6,
    defaultFloorTileId: 'tile_plank_deck',
    functionalTags: ['sleep', 'storage'],
    baseStorageSlots: 12,
    cost: [
      { itemId: 'wood', quantity: 12 },
      { itemId: 'plank', quantity: 6 },
      { itemId: 'stone', quantity: 4 },
    ],
    upgrades: [
      {
        level: 2,
        title: 'Trapper Lodge',
        interiorW: 8,
        interiorH: 8,
        storageBonusSlots: 8,
        craftSpeedBonusPct: 10,
        cost: [
          { itemId: 'plank', quantity: 14 },
          { itemId: 'copper_ingot', quantity: 4 },
        ],
        summary: 'Expands interior to 8x8 and adds +8 storage slots.',
      },
    ],
    accentColor: '#c98e55',
    roofColor: '#7a4b2a',
  },
  {
    id: 'basic_shelter',
    name: 'Field Trail Shelter',
    description: 'Quick-pitched frontier shelter providing shelter, sleep, and camp supplies.',
    category: 'starter',
    visualStyle: 'shelter',
    footprintW: 2,
    footprintH: 1,
    entranceOffsetX: 1,
    entranceOffsetY: 1,
    hasInterior: true,
    defaultInteriorW: 5,
    defaultInteriorH: 5,
    defaultFloorTileId: 'tile_packed_dirt',
    functionalTags: ['sleep'],
    baseStorageSlots: 8,
    cost: [
      { itemId: 'wood', quantity: 8 },
      { itemId: 'fiber', quantity: 8 },
      { itemId: 'rope', quantity: 2 },
    ],
    upgrades: [
      {
        level: 2,
        title: 'Reinforced Camp Tent',
        interiorW: 7,
        interiorH: 6,
        storageBonusSlots: 8,
        craftSpeedBonusPct: 5,
        cost: [
          { itemId: 'plank', quantity: 8 },
          { itemId: 'cloth', quantity: 4 },
        ],
        summary: 'Expands interior to 7x6 with reinforced roof.',
      },
    ],
    accentColor: '#d9b578',
    roofColor: '#9e693a',
  },

  // ===================== RESIDENTIAL BUILDINGS =====================
  {
    id: 'wooden_house',
    name: 'Timber Residence',
    description: 'Warm shingled residence with timber gables and roomy interior.',
    category: 'residential',
    visualStyle: 'wood_house',
    footprintW: 2,
    footprintH: 2,
    entranceOffsetX: 1,
    entranceOffsetY: 2,
    hasInterior: true,
    defaultInteriorW: 8,
    defaultInteriorH: 8,
    defaultFloorTileId: 'tile_wood_path',
    functionalTags: ['sleep', 'storage'],
    baseStorageSlots: 16,
    cost: [
      { itemId: 'plank', quantity: 20 },
      { itemId: 'stone_brick', quantity: 8 },
      { itemId: 'glass_pane', quantity: 2 },
    ],
    upgrades: [
      {
        level: 2,
        title: 'Two-Gable Home',
        interiorW: 10,
        interiorH: 9,
        storageBonusSlots: 12,
        craftSpeedBonusPct: 12,
        cost: [
          { itemId: 'plank', quantity: 24 },
          { itemId: 'iron_ingot', quantity: 4 },
        ],
        summary: 'Expands interior to 10x9 and adds +12 storage slots.',
      },
    ],
    accentColor: '#d4a36e',
    roofColor: '#9c4338',
  },
  {
    id: 'large_wooden_house',
    name: 'Large Manor House',
    description: 'Spacious multi-wing timber manor suited for full furniture collections.',
    category: 'residential',
    visualStyle: 'large_wood_house',
    footprintW: 3,
    footprintH: 2,
    entranceOffsetX: 1,
    entranceOffsetY: 2,
    hasInterior: true,
    defaultInteriorW: 10,
    defaultInteriorH: 9,
    defaultFloorTileId: 'tile_plank_deck',
    functionalTags: ['sleep', 'storage', 'decor'],
    baseStorageSlots: 24,
    cost: [
      { itemId: 'plank', quantity: 36 },
      { itemId: 'stone_brick', quantity: 14 },
      { itemId: 'glass_pane', quantity: 4 },
      { itemId: 'iron_ingot', quantity: 4 },
    ],
    upgrades: [
      {
        level: 2,
        title: 'Estate Manor',
        interiorW: 12,
        interiorH: 11,
        storageBonusSlots: 16,
        craftSpeedBonusPct: 15,
        cost: [
          { itemId: 'plank', quantity: 32 },
          { itemId: 'gold_ingot', quantity: 3 },
        ],
        summary: 'Expands interior to full 12x11 estate floorplan.',
      },
    ],
    accentColor: '#e3b886',
    roofColor: '#663f2a',
  },
  {
    id: 'farmhouse',
    name: 'Sunlit Farmhouse',
    description: 'Cozy agricultural homestead with porch planters and cellar storage.',
    category: 'residential',
    visualStyle: 'farmhouse',
    footprintW: 3,
    footprintH: 2,
    entranceOffsetX: 1,
    entranceOffsetY: 2,
    hasInterior: true,
    defaultInteriorW: 9,
    defaultInteriorH: 8,
    defaultFloorTileId: 'tile_wood_path',
    functionalTags: ['sleep', 'storage', 'process'],
    baseStorageSlots: 20,
    cost: [
      { itemId: 'plank', quantity: 26 },
      { itemId: 'stone_brick', quantity: 10 },
      { itemId: 'wheat', quantity: 8 },
    ],
    upgrades: [
      {
        level: 2,
        title: 'Granary Farmhouse',
        interiorW: 11,
        interiorH: 10,
        storageBonusSlots: 16,
        craftSpeedBonusPct: 18,
        cost: [
          { itemId: 'plank', quantity: 24 },
          { itemId: 'copper_ingot', quantity: 5 },
        ],
        summary: 'Expands interior to 11x10 with +16 pantry storage slots.',
      },
    ],
    accentColor: '#ebd7aa',
    roofColor: '#c97834',
  },
  {
    id: 'stone_house',
    name: 'Highland Stone House',
    description: 'Masonry cottage impervious to blizzards and volcanic embers.',
    category: 'residential',
    visualStyle: 'stone_house',
    footprintW: 2,
    footprintH: 2,
    entranceOffsetX: 1,
    entranceOffsetY: 2,
    hasInterior: true,
    defaultInteriorW: 8,
    defaultInteriorH: 8,
    defaultFloorTileId: 'tile_flagstone_road',
    functionalTags: ['sleep', 'storage'],
    baseStorageSlots: 16,
    cost: [
      { itemId: 'stone_brick', quantity: 24 },
      { itemId: 'plank', quantity: 10 },
      { itemId: 'iron_ingot', quantity: 3 },
    ],
    upgrades: [
      {
        level: 2,
        title: 'Fortified Stone Villa',
        interiorW: 10,
        interiorH: 10,
        storageBonusSlots: 12,
        craftSpeedBonusPct: 15,
        cost: [
          { itemId: 'granite_brick', quantity: 16 },
          { itemId: 'steel_ingot', quantity: 3 },
        ],
        summary: 'Expands interior to 10x10 with heavy stone arches.',
      },
    ],
    accentColor: '#b5b8c9',
    roofColor: '#4c5770',
  },
  {
    id: 'advanced_cabin',
    name: 'Alpine Explorer Cabin',
    description: 'Insulated peaked cabin with skylight windows and expedition lockers.',
    category: 'residential',
    visualStyle: 'advanced_cabin',
    footprintW: 2,
    footprintH: 2,
    entranceOffsetX: 1,
    entranceOffsetY: 2,
    hasInterior: true,
    defaultInteriorW: 8,
    defaultInteriorH: 9,
    defaultFloorTileId: 'tile_plank_deck',
    functionalTags: ['sleep', 'storage', 'craft'],
    baseStorageSlots: 20,
    cost: [
      { itemId: 'plank', quantity: 24 },
      { itemId: 'iron_ingot', quantity: 4 },
      { itemId: 'glass_pane', quantity: 3 },
    ],
    upgrades: [
      {
        level: 2,
        title: 'Summit Chalet',
        interiorW: 10,
        interiorH: 10,
        storageBonusSlots: 12,
        craftSpeedBonusPct: 15,
        cost: [
          { itemId: 'marble_slab', quantity: 8 },
          { itemId: 'gold_ingot', quantity: 2 },
        ],
        summary: 'Expands floor to 10x10 and upgrades expedition storage.',
      },
    ],
    accentColor: '#c2925e',
    roofColor: '#36586e',
  },

  // ===================== STORAGE BUILDINGS =====================
  {
    id: 'small_storage_shed',
    name: 'Small Storage Shed',
    description: 'Compact timber storehouse offering quick-access chest capacity and a sheltered interior.',
    category: 'storage',
    visualStyle: 'storage_shed',
    footprintW: 2,
    footprintH: 1,
    entranceOffsetX: 1,
    entranceOffsetY: 1,
    hasInterior: true,
    defaultInteriorW: 6,
    defaultInteriorH: 6,
    defaultFloorTileId: 'tile_wood_path',
    functionalTags: ['storage'],
    baseStorageSlots: 24,
    cost: [
      { itemId: 'plank', quantity: 14 },
      { itemId: 'iron_ingot', quantity: 2 },
    ],
    upgrades: [
      {
        level: 2,
        title: 'Double Storage Shed',
        interiorW: 8,
        interiorH: 7,
        storageBonusSlots: 16,
        craftSpeedBonusPct: 0,
        cost: [
          { itemId: 'plank', quantity: 18 },
          { itemId: 'iron_ingot', quantity: 4 },
        ],
        summary: '+16 built-in storage slots and 8x7 interior.',
      },
    ],
    accentColor: '#b57b45',
    roofColor: '#7a4b2a',
  },
  {
    id: 'large_storage_building',
    name: 'Large Storage Barn',
    description: 'High-volume storage depot for timber, stone, crops, and tools.',
    category: 'storage',
    visualStyle: 'large_storage',
    footprintW: 3,
    footprintH: 2,
    entranceOffsetX: 1,
    entranceOffsetY: 2,
    hasInterior: true,
    defaultInteriorW: 10,
    defaultInteriorH: 8,
    defaultFloorTileId: 'tile_cobble_road',
    functionalTags: ['storage'],
    baseStorageSlots: 40,
    cost: [
      { itemId: 'plank', quantity: 30 },
      { itemId: 'stone_brick', quantity: 12 },
      { itemId: 'iron_ingot', quantity: 5 },
    ],
    upgrades: [
      {
        level: 2,
        title: 'Grand Depot',
        interiorW: 12,
        interiorH: 10,
        storageBonusSlots: 24,
        craftSpeedBonusPct: 0,
        cost: [
          { itemId: 'steel_ingot', quantity: 5 },
          { itemId: 'plank', quantity: 24 },
        ],
        summary: '+24 built-in storage slots and 12x10 interior vault.',
      },
    ],
    accentColor: '#a86e42',
    roofColor: '#8c3b32',
  },
  {
    id: 'resource_warehouse',
    name: 'Guild Resource Warehouse',
    description: 'Reinforced stone-and-iron logistics hub with massive vault capacity.',
    category: 'storage',
    visualStyle: 'warehouse',
    footprintW: 3,
    footprintH: 2,
    entranceOffsetX: 1,
    entranceOffsetY: 2,
    hasInterior: true,
    defaultInteriorW: 11,
    defaultInteriorH: 10,
    defaultFloorTileId: 'tile_flagstone_road',
    functionalTags: ['storage'],
    baseStorageSlots: 56,
    cost: [
      { itemId: 'stone_brick', quantity: 26 },
      { itemId: 'plank', quantity: 24 },
      { itemId: 'steel_ingot', quantity: 4 },
    ],
    upgrades: [
      {
        level: 2,
        title: 'Master Treasury Warehouse',
        interiorW: 13,
        interiorH: 11,
        storageBonusSlots: 24,
        craftSpeedBonusPct: 5,
        cost: [
          { itemId: 'steel_ingot', quantity: 8 },
          { itemId: 'gold_ingot', quantity: 3 },
        ],
        summary: '80 built-in vault slots and sprawling 13x11 floor.',
      },
    ],
    accentColor: '#989eb0',
    roofColor: '#48566b',
  },

  // ===================== WORKSHOP BUILDINGS =====================
  {
    id: 'workshop',
    name: 'Artisan Workshop',
    description: 'Dedicated crafting workshop with built-in bench, tool locker, and customizable hall.',
    category: 'workshop',
    visualStyle: 'workshop',
    footprintW: 2,
    footprintH: 2,
    entranceOffsetX: 1,
    entranceOffsetY: 2,
    hasInterior: true,
    defaultInteriorW: 8,
    defaultInteriorH: 8,
    defaultFloorTileId: 'tile_cobble_road',
    functionalTags: ['craft', 'storage'],
    baseStorageSlots: 16,
    cost: [
      { itemId: 'plank', quantity: 18 },
      { itemId: 'stone_brick', quantity: 10 },
      { itemId: 'copper_ingot', quantity: 3 },
    ],
    upgrades: [
      {
        level: 2,
        title: 'Master Artisan Hall',
        interiorW: 10,
        interiorH: 9,
        storageBonusSlots: 12,
        craftSpeedBonusPct: 25,
        cost: [
          { itemId: 'iron_ingot', quantity: 6 },
          { itemId: 'plank', quantity: 20 },
        ],
        summary: '+25% crafting efficiency and 10x9 workshop floor.',
      },
    ],
    accentColor: '#c28b52',
    roofColor: '#6b4730',
  },
  {
    id: 'crafting_workshop',
    name: 'Timber & Tool Joinery',
    description: 'Specialized carpentry & blueprint studio for rapid crafting and furniture making.',
    category: 'workshop',
    visualStyle: 'craft_hall',
    footprintW: 3,
    footprintH: 2,
    entranceOffsetX: 1,
    entranceOffsetY: 2,
    hasInterior: true,
    defaultInteriorW: 9,
    defaultInteriorH: 8,
    defaultFloorTileId: 'tile_wood_path',
    functionalTags: ['craft', 'storage'],
    baseStorageSlots: 20,
    cost: [
      { itemId: 'plank', quantity: 26 },
      { itemId: 'iron_ingot', quantity: 4 },
      { itemId: 'copper_ingot', quantity: 4 },
    ],
    upgrades: [
      {
        level: 2,
        title: 'Grand Joinery',
        interiorW: 11,
        interiorH: 9,
        storageBonusSlots: 12,
        craftSpeedBonusPct: 30,
        cost: [
          { itemId: 'steel_ingot', quantity: 4 },
          { itemId: 'plank', quantity: 22 },
        ],
        summary: 'Expands floor to 11x9 and grants +30% workshop speed.',
      },
    ],
    accentColor: '#d99e5e',
    roofColor: '#8c4e2f',
  },
  {
    id: 'processing_workshop',
    name: 'Mill & Refining Foundry',
    description: 'Heavy-duty processing house integrating smelting, grinding, and water purification.',
    category: 'workshop',
    visualStyle: 'process_mill',
    footprintW: 3,
    footprintH: 2,
    entranceOffsetX: 1,
    entranceOffsetY: 2,
    hasInterior: true,
    defaultInteriorW: 9,
    defaultInteriorH: 9,
    defaultFloorTileId: 'tile_flagstone_road',
    functionalTags: ['process', 'craft', 'storage'],
    baseStorageSlots: 20,
    cost: [
      { itemId: 'stone_brick', quantity: 22 },
      { itemId: 'iron_ingot', quantity: 6 },
      { itemId: 'copper_ingot', quantity: 4 },
    ],
    upgrades: [
      {
        level: 2,
        title: 'Automated Millworks',
        interiorW: 11,
        interiorH: 10,
        storageBonusSlots: 16,
        craftSpeedBonusPct: 35,
        cost: [
          { itemId: 'steel_ingot', quantity: 6 },
          { itemId: 'granite_brick', quantity: 14 },
        ],
        summary: '11x10 foundry floor and +35% refining bonus.',
      },
    ],
    accentColor: '#969ca8',
    roofColor: '#5c4236',
  },
  {
    id: 'smithing_smithy',
    name: 'Master Forge Smithy',
    description: 'Chimney-vented metalworks for forging ingots, steel plates, and hardy tools.',
    category: 'workshop',
    visualStyle: 'smithy',
    footprintW: 2,
    footprintH: 2,
    entranceOffsetX: 1,
    entranceOffsetY: 2,
    hasInterior: true,
    defaultInteriorW: 8,
    defaultInteriorH: 8,
    defaultFloorTileId: 'tile_cobble_road',
    functionalTags: ['process', 'craft'],
    baseStorageSlots: 16,
    cost: [
      { itemId: 'stone_brick', quantity: 20 },
      { itemId: 'iron_ingot', quantity: 6 },
      { itemId: 'coal', quantity: 10 },
    ],
    upgrades: [
      {
        level: 2,
        title: 'Blast Furnace Smithy',
        interiorW: 10,
        interiorH: 9,
        storageBonusSlots: 12,
        craftSpeedBonusPct: 30,
        cost: [
          { itemId: 'steel_ingot', quantity: 5 },
          { itemId: 'obsidian_shard', quantity: 4 },
        ],
        summary: '10x9 interior smithy with blazing hearth upgrades.',
      },
    ],
    accentColor: '#696c7a',
    roofColor: '#9c3a24',
  },
  {
    id: 'culinary_kitchen',
    name: 'Hearth Bakery & Kitchen',
    description: 'Warm stone-hearth kitchen specializing in wholesome breads, soups, and trail rations.',
    category: 'workshop',
    visualStyle: 'kitchen',
    footprintW: 2,
    footprintH: 2,
    entranceOffsetX: 1,
    entranceOffsetY: 2,
    hasInterior: true,
    defaultInteriorW: 8,
    defaultInteriorH: 7,
    defaultFloorTileId: 'tile_sand_path',
    functionalTags: ['process', 'storage'],
    baseStorageSlots: 20,
    cost: [
      { itemId: 'plank', quantity: 16 },
      { itemId: 'stone_brick', quantity: 12 },
      { itemId: 'copper_ingot', quantity: 2 },
    ],
    upgrades: [
      {
        level: 2,
        title: 'Grand Banquet Kitchen',
        interiorW: 10,
        interiorH: 9,
        storageBonusSlots: 16,
        craftSpeedBonusPct: 25,
        cost: [
          { itemId: 'marble_slab', quantity: 6 },
          { itemId: 'iron_ingot', quantity: 4 },
        ],
        summary: 'Expands pantry to 36 slots and 10x9 kitchen.',
      },
    ],
    accentColor: '#e8c493',
    roofColor: '#d9693b',
  },

  // ===================== MAGICAL BUILDINGS =====================
  {
    id: 'magical_workshop',
    name: 'Magical Alembic Workshop',
    description: 'Enchanted crystal-roofed apothecary for brewing elixirs and harnessing mana essences.',
    category: 'magical',
    visualStyle: 'magic_shop',
    footprintW: 2,
    footprintH: 2,
    entranceOffsetX: 1,
    entranceOffsetY: 2,
    hasInterior: true,
    defaultInteriorW: 8,
    defaultInteriorH: 8,
    defaultFloorTileId: 'tile_flagstone_road',
    functionalTags: ['magic', 'craft', 'storage'],
    baseStorageSlots: 16,
    cost: [
      { itemId: 'stone_brick', quantity: 16 },
      { itemId: 'crystal_shard', quantity: 6 },
      { itemId: 'mana_essence', quantity: 4 },
      { itemId: 'plank', quantity: 12 },
    ],
    upgrades: [
      {
        level: 2,
        title: 'Archmage Atelier',
        interiorW: 10,
        interiorH: 10,
        storageBonusSlots: 12,
        craftSpeedBonusPct: 30,
        cost: [
          { itemId: 'amethyst_crystal', quantity: 2 },
          { itemId: 'gold_ingot', quantity: 4 },
        ],
        summary: '10x10 arcane workshop with luminous glow crystals.',
      },
    ],
    accentColor: '#9d7fe8',
    roofColor: '#4c3880',
  },
  {
    id: 'enchantment_structure',
    name: 'Runic Enchantment Sanctum',
    description: 'Glowing amethyst sanctum channeling star-magic into tools, lights, and elixirs.',
    category: 'magical',
    visualStyle: 'enchant_sanctum',
    footprintW: 2,
    footprintH: 2,
    entranceOffsetX: 1,
    entranceOffsetY: 2,
    hasInterior: true,
    defaultInteriorW: 9,
    defaultInteriorH: 9,
    defaultFloorTileId: 'tile_flagstone_road',
    functionalTags: ['magic', 'research'],
    baseStorageSlots: 16,
    cost: [
      { itemId: 'marble_slab', quantity: 10 },
      { itemId: 'amethyst_crystal', quantity: 2 },
      { itemId: 'arcane_powder', quantity: 4 },
      { itemId: 'gold_ingot', quantity: 3 },
    ],
    upgrades: [
      {
        level: 2,
        title: 'Ascendant Sanctum',
        interiorW: 11,
        interiorH: 11,
        storageBonusSlots: 16,
        craftSpeedBonusPct: 35,
        cost: [
          { itemId: 'aether_core', quantity: 1 },
          { itemId: 'sapphire_crystal', quantity: 2 },
        ],
        summary: '11x11 enchanted floor infused with radiant aether glow.',
      },
    ],
    accentColor: '#c9a8ff',
    roofColor: '#59339c',
  },
  {
    id: 'magical_research_tower',
    name: 'Arcane Research Observatory',
    description: 'Pointed wizard spire for studying ancient relics, runes, and spellcraft.',
    category: 'magical',
    visualStyle: 'research_tower',
    footprintW: 2,
    footprintH: 2,
    entranceOffsetX: 1,
    entranceOffsetY: 2,
    hasInterior: true,
    defaultInteriorW: 9,
    defaultInteriorH: 9,
    defaultFloorTileId: 'tile_flagstone_road',
    functionalTags: ['research', 'magic', 'craft'],
    baseStorageSlots: 20,
    minDiscoveredLandmarks: 1,
    unlockLabel: 'Discover 1 Landmark or gather Crystals',
    cost: [
      { itemId: 'granite_brick', quantity: 16 },
      { itemId: 'sapphire_crystal', quantity: 2 },
      { itemId: 'glass_pane', quantity: 4 },
      { itemId: 'gold_ingot', quantity: 3 },
    ],
    upgrades: [
      {
        level: 2,
        title: 'Celestial Spire',
        interiorW: 11,
        interiorH: 11,
        storageBonusSlots: 16,
        craftSpeedBonusPct: 40,
        cost: [
          { itemId: 'star_relic', quantity: 1 },
          { itemId: 'emerald_crystal', quantity: 2 },
        ],
        summary: 'Unlocks full 11x11 celestial observatory chamber.',
      },
    ],
    accentColor: '#78b0ff',
    roofColor: '#2d3f7a',
  },

  // ===================== SPECIAL BUILDINGS =====================
  {
    id: 'explorer_pavilion',
    name: "Pathfinder's Guild Hall",
    description: 'Prestigious expedition headquarters celebrating discovered ruins and rare relics.',
    category: 'special',
    visualStyle: 'pavilion',
    footprintW: 3,
    footprintH: 2,
    entranceOffsetX: 1,
    entranceOffsetY: 2,
    hasInterior: true,
    defaultInteriorW: 11,
    defaultInteriorH: 9,
    defaultFloorTileId: 'tile_plank_deck',
    functionalTags: ['storage', 'research', 'sleep'],
    baseStorageSlots: 32,
    minDiscoveredLandmarks: 3,
    unlockLabel: 'Discover 3 Landmarks',
    cost: [
      { itemId: 'plank', quantity: 32 },
      { itemId: 'marble_slab', quantity: 12 },
      { itemId: 'gold_ingot', quantity: 4 },
      { itemId: 'ancient_coin', quantity: 3 },
    ],
    upgrades: [
      {
        level: 2,
        title: 'Grand Explorer Conservatory',
        interiorW: 13,
        interiorH: 11,
        storageBonusSlots: 24,
        craftSpeedBonusPct: 25,
        cost: [
          { itemId: 'star_relic', quantity: 1 },
          { itemId: 'emerald_crystal', quantity: 2 },
        ],
        summary: '13x11 grand hall and 56 total expedition vault slots.',
      },
    ],
    accentColor: '#f0cf84',
    roofColor: '#2b6b63',
  },
  {
    id: 'sanctum_hall',
    name: 'Aether Crystal Sanctum',
    description: 'Monumental endgame sanctuary fusing dwarven masonry with radiant prism light.',
    category: 'special',
    visualStyle: 'sanctum_hall',
    footprintW: 3,
    footprintH: 3,
    entranceOffsetX: 1,
    entranceOffsetY: 3,
    hasInterior: true,
    defaultInteriorW: 12,
    defaultInteriorH: 12,
    defaultFloorTileId: 'tile_flagstone_road',
    functionalTags: ['magic', 'sleep', 'storage', 'craft', 'research'],
    baseStorageSlots: 40,
    minDiscoveredLandmarks: 5,
    unlockLabel: 'Discover 5 Landmarks',
    cost: [
      { itemId: 'marble_slab', quantity: 24 },
      { itemId: 'aether_core', quantity: 1 },
      { itemId: 'ruby_crystal', quantity: 2 },
      { itemId: 'gold_ingot', quantity: 6 },
    ],
    upgrades: [
      {
        level: 2,
        title: 'Eternal Sun Sanctum',
        interiorW: 14,
        interiorH: 14,
        storageBonusSlots: 24,
        craftSpeedBonusPct: 45,
        cost: [
          { itemId: 'aether_core', quantity: 2 },
          { itemId: 'sun_medallion', quantity: 1 },
        ],
        summary: 'Expands into massive 14x14 throne sanctuary.',
      },
    ],
    accentColor: '#f7ead2',
    roofColor: '#27688a',
  },

  // ===================== DECORATIVE BUILDINGS =====================
  {
    id: 'garden_gazebo',
    name: 'Courtyard Timber Gazebo',
    description: 'Airy open-sided garden pavilion framing patios, lakesides, and flower plots.',
    category: 'decorative',
    visualStyle: 'gazebo',
    footprintW: 2,
    footprintH: 2,
    entranceOffsetX: 1,
    entranceOffsetY: 2,
    hasInterior: false,
    defaultInteriorW: 0,
    defaultInteriorH: 0,
    defaultFloorTileId: 'tile_plank_deck',
    functionalTags: ['decor'],
    cost: [
      { itemId: 'plank', quantity: 16 },
      { itemId: 'stone_brick', quantity: 6 },
      { itemId: 'herb', quantity: 4 },
    ],
    upgrades: [],
    accentColor: '#e8c493',
    roofColor: '#4c8f52',
  },
  {
    id: 'moss_arbor',
    name: 'Stone Blossom Pergola',
    description: 'Vine-draped stone archway lending tranquil garden sanctuary vibes.',
    category: 'decorative',
    visualStyle: 'moss_arbor',
    footprintW: 2,
    footprintH: 1,
    entranceOffsetX: 1,
    entranceOffsetY: 1,
    hasInterior: false,
    defaultInteriorW: 0,
    defaultInteriorH: 0,
    defaultFloorTileId: 'tile_flower_meadow',
    functionalTags: ['decor'],
    cost: [
      { itemId: 'stone_brick', quantity: 10 },
      { itemId: 'wood', quantity: 8 },
      { itemId: 'fiber', quantity: 6 },
    ],
    upgrades: [],
    accentColor: '#a8b0bf',
    roofColor: '#58b354',
  },
];

const BUILDING_MAP = new Map<string, BuildingDefinition>(
  BUILDING_CATALOG.map((b) => [b.id, b])
);

export function getBuildingDef(id: string): BuildingDefinition | undefined {
  return BUILDING_MAP.get(id);
}

/**
 * Compute rotated footprint dimensions & entrance doorway offset for rotation (0..3).
 */
export function getRotatedBuildingMetrics(
  def: BuildingDefinition,
  rotation: 0 | 1 | 2 | 3
): {
  footprintW: number;
  footprintH: number;
  entranceDX: number;
  entranceDY: number;
} {
  const odd = rotation === 1 || rotation === 3;
  const footprintW = odd ? def.footprintH : def.footprintW;
  const footprintH = odd ? def.footprintW : def.footprintH;

  // Compute exterior doorway tile right outside front face for each rotation
  let entranceDX = Math.floor(footprintW * 0.5);
  let entranceDY = footprintH;
  if (rotation === 0) {
    entranceDX = Math.min(footprintW - 1, Math.max(0, def.entranceOffsetX));
    entranceDY = footprintH;
  } else if (rotation === 1) {
    entranceDX = footprintW;
    entranceDY = Math.floor(footprintH * 0.5);
  } else if (rotation === 2) {
    entranceDX = Math.floor(footprintW * 0.5);
    entranceDY = -1;
  } else {
    entranceDX = -1;
    entranceDY = Math.floor(footprintH * 0.5);
  }
  return { footprintW, footprintH, entranceDX, entranceDY };
}

export function getEffectiveBuildingStorageLimit(
  def: BuildingDefinition,
  level: number
): number {
  let total = def.baseStorageSlots ?? 0;
  for (const up of def.upgrades) {
    if (up.level <= level) {
      total += up.storageBonusSlots;
    }
  }
  return total;
}

export function getBuildingUpgradeForNextLevel(
  def: BuildingDefinition,
  currentLevel: number
): BuildingUpgradeTier | undefined {
  return def.upgrades.find((u) => u.level === currentLevel + 1);
}
