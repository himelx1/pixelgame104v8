import { createMulberry32, hashCoords32 } from '../math/SeedManager';
import { getItemDef } from '../data/ItemRegistry';
import type { InventorySlot } from '../systems/InventorySystem';
import { getV72LandmarkDef } from '../landmarks/LandmarkCatalog';

export type TreasureRarity =
  | 'normal'
  | 'uncommon'
  | 'rare'
  | 'epic'
  | 'legendary'
  | 'treasure';

export interface TreasureTierMeta {
  readonly tier: TreasureRarity;
  readonly label: string;
  readonly badgeColor: string;
  readonly borderColor: string;
  readonly minBonusRolls: number;
  readonly maxBonusRolls: number;
}

export const TREASURE_TIER_META: Record<TreasureRarity, TreasureTierMeta> = {
  normal: {
    tier: 'normal',
    label: 'Normal Chest',
    badgeColor: '#989eb0',
    borderColor: '#697082',
    minBonusRolls: 2,
    maxBonusRolls: 3,
  },
  uncommon: {
    tier: 'uncommon',
    label: 'Uncommon Chest',
    badgeColor: '#5ed976',
    borderColor: '#369e4d',
    minBonusRolls: 3,
    maxBonusRolls: 4,
  },
  rare: {
    tier: 'rare',
    label: 'Rare Chest',
    badgeColor: '#54b8ff',
    borderColor: '#2979c9',
    minBonusRolls: 3,
    maxBonusRolls: 5,
  },
  epic: {
    tier: 'epic',
    label: 'Epic Chest',
    badgeColor: '#be75ff',
    borderColor: '#8236c9',
    minBonusRolls: 4,
    maxBonusRolls: 5,
  },
  legendary: {
    tier: 'legendary',
    label: 'Legendary Chest',
    badgeColor: '#ffb538',
    borderColor: '#d47919',
    minBonusRolls: 4,
    maxBonusRolls: 6,
  },
  treasure: {
    tier: 'treasure',
    label: 'Royal Treasure Coffer',
    badgeColor: '#ffe052',
    borderColor: '#e08924',
    minBonusRolls: 5,
    maxBonusRolls: 7,
  },
};

export interface TreasureChestState {
  id: string;
  rarity: TreasureRarity;
  tileX: number;
  tileY: number;
  elevTier: number;
  landmarkId?: string;
  landmarkKind?: string;
  opened: boolean;
  lootInitialized: boolean;
  slots: InventorySlot[];
}

interface WeightedLootEntry {
  readonly itemId: string;
  readonly minQty: number;
  readonly maxQty: number;
  readonly weight: number;
}

const LOOT_POOLS: Record<TreasureRarity, readonly WeightedLootEntry[]> = {
  normal: [
    { itemId: 'wood', minQty: 4, maxQty: 10, weight: 22 },
    { itemId: 'stone', minQty: 4, maxQty: 9, weight: 22 },
    { itemId: 'plank', minQty: 3, maxQty: 6, weight: 16 },
    { itemId: 'rope', minQty: 1, maxQty: 3, weight: 12 },
    { itemId: 'cloth', minQty: 1, maxQty: 3, weight: 12 },
    { itemId: 'clay', minQty: 2, maxQty: 5, weight: 10 },
    { itemId: 'pine_resin', minQty: 1, maxQty: 3, weight: 9 },
    { itemId: 'beeswax', minQty: 1, maxQty: 2, weight: 8 },
    { itemId: 'bread', minQty: 1, maxQty: 2, weight: 14 },
    { itemId: 'berry_mix', minQty: 2, maxQty: 4, weight: 12 },
    { itemId: 'ancient_coin', minQty: 1, maxQty: 2, weight: 8 },
  ],
  uncommon: [
    { itemId: 'plank', minQty: 5, maxQty: 10, weight: 16 },
    { itemId: 'hardwood_log', minQty: 2, maxQty: 5, weight: 12 },
    { itemId: 'palm_wood', minQty: 2, maxQty: 5, weight: 10 },
    { itemId: 'bamboo_stalk', minQty: 2, maxQty: 5, weight: 10 },
    { itemId: 'stone_brick', minQty: 4, maxQty: 8, weight: 16 },
    { itemId: 'copper_ingot', minQty: 2, maxQty: 4, weight: 16 },
    { itemId: 'iron_ingot', minQty: 1, maxQty: 3, weight: 14 },
    { itemId: 'glass_pane', minQty: 1, maxQty: 3, weight: 10 },
    { itemId: 'wooden_lantern', minQty: 1, maxQty: 1, weight: 8 },
    { itemId: 'veggie_soup', minQty: 1, maxQty: 2, weight: 10 },
    { itemId: 'fig', minQty: 2, maxQty: 4, weight: 8 },
    { itemId: 'pomegranate', minQty: 2, maxQty: 4, weight: 8 },
    { itemId: 'ancient_coin', minQty: 2, maxQty: 4, weight: 12 },
    { itemId: 'wheat_seed', minQty: 3, maxQty: 6, weight: 10 },
  ],
  rare: [
    { itemId: 'iron_ingot', minQty: 2, maxQty: 5, weight: 18 },
    { itemId: 'copper_ingot', minQty: 3, maxQty: 6, weight: 14 },
    { itemId: 'hardwood_log', minQty: 3, maxQty: 6, weight: 10 },
    { itemId: 'granite_brick', minQty: 4, maxQty: 8, weight: 12 },
    { itemId: 'crystal_shard', minQty: 2, maxQty: 4, weight: 16 },
    { itemId: 'crystal_geode', minQty: 1, maxQty: 2, weight: 10 },
    { itemId: 'broken_compass', minQty: 1, maxQty: 1, weight: 7 },
    { itemId: 'sea_pearl', minQty: 1, maxQty: 2, weight: 7 },
    { itemId: 'blue_lantern', minQty: 1, maxQty: 1, weight: 8 },
    { itemId: 'copper_axe', minQty: 1, maxQty: 1, weight: 6 },
    { itemId: 'copper_pickaxe', minQty: 1, maxQty: 1, weight: 6 },
    { itemId: 'mana_essence', minQty: 1, maxQty: 3, weight: 12 },
    { itemId: 'ancient_coin', minQty: 3, maxQty: 6, weight: 14 },
  ],
  epic: [
    { itemId: 'steel_ingot', minQty: 2, maxQty: 4, weight: 16 },
    { itemId: 'gold_ingot', minQty: 2, maxQty: 4, weight: 16 },
    { itemId: 'marble_slab', minQty: 4, maxQty: 8, weight: 12 },
    { itemId: 'amethyst_crystal', minQty: 1, maxQty: 2, weight: 14 },
    { itemId: 'sapphire_crystal', minQty: 1, maxQty: 2, weight: 14 },
    { itemId: 'emerald_crystal', minQty: 1, maxQty: 2, weight: 14 },
    { itemId: 'emerald_beetle', minQty: 1, maxQty: 1, weight: 7 },
    { itemId: 'forest_emblem', minQty: 1, maxQty: 1, weight: 7 },
    { itemId: 'arcane_powder', minQty: 2, maxQty: 4, weight: 12 },
    { itemId: 'mineral_detector', minQty: 1, maxQty: 1, weight: 6 },
    { itemId: 'gold_axe', minQty: 1, maxQty: 1, weight: 6 },
  ],
  legendary: [
    { itemId: 'gold_ingot', minQty: 3, maxQty: 6, weight: 16 },
    { itemId: 'steel_ingot', minQty: 3, maxQty: 6, weight: 14 },
    { itemId: 'ruby_crystal', minQty: 1, maxQty: 3, weight: 14 },
    { itemId: 'amethyst_crystal', minQty: 2, maxQty: 3, weight: 14 },
    { itemId: 'dragon_scale', minQty: 1, maxQty: 2, weight: 10 },
    { itemId: 'aether_core', minQty: 1, maxQty: 1, weight: 10 },
    { itemId: 'star_relic', minQty: 1, maxQty: 1, weight: 10 },
    { itemId: 'meteor_fragment', minQty: 1, maxQty: 3, weight: 12 },
    { itemId: 'crystal_pickaxe', minQty: 1, maxQty: 1, weight: 6 },
    { itemId: 'arcane_brazier', minQty: 1, maxQty: 1, weight: 8 },
  ],
  treasure: [
    { itemId: 'ancient_coin', minQty: 6, maxQty: 12, weight: 18 },
    { itemId: 'gold_ingot', minQty: 4, maxQty: 7, weight: 18 },
    { itemId: 'ruby_crystal', minQty: 1, maxQty: 3, weight: 12 },
    { itemId: 'sapphire_crystal', minQty: 1, maxQty: 3, weight: 12 },
    { itemId: 'emerald_crystal', minQty: 1, maxQty: 3, weight: 12 },
    { itemId: 'jade_idol', minQty: 1, maxQty: 2, weight: 10 },
    { itemId: 'broken_compass', minQty: 1, maxQty: 1, weight: 8 },
    { itemId: 'sea_pearl', minQty: 1, maxQty: 2, weight: 8 },
    { itemId: 'sun_medallion', minQty: 1, maxQty: 1, weight: 8 },
    { itemId: 'moon_charm', minQty: 1, maxQty: 1, weight: 8 },
    { itemId: 'gold_pickaxe', minQty: 1, maxQty: 1, weight: 8 },
    { itemId: 'farmer_stew', minQty: 2, maxQty: 3, weight: 10 },
  ],
};

function pickWeightedEntry(
  pool: readonly WeightedLootEntry[],
  rng: () => number
): WeightedLootEntry {
  let total = 0;
  for (let i = 0; i < pool.length; i++) total += pool[i].weight;
  let roll = rng() * total;
  for (let i = 0; i < pool.length; i++) {
    roll -= pool[i].weight;
    if (roll <= 0) return pool[i];
  }
  return pool[pool.length - 1];
}

/**
 * Deterministically generate treasure chest loot ONCE using worldSeed + chestId.
 * Guaranteed landmark loot comes first, followed by weighted randomized bonus drops.
 * All item IDs are verified against ItemRegistry before inclusion.
 */
export function rollChestLootDeterministic(
  worldSeed: string,
  chest: TreasureChestState
): InventorySlot[] {
  if (chest.lootInitialized) {
    return chest.slots;
  }

  let seedHash = hashCoords32(Math.floor(chest.tileX), Math.floor(chest.tileY), 7209);
  for (let i = 0; i < worldSeed.length; i++) {
    seedHash = ((seedHash << 5) - seedHash + worldSeed.charCodeAt(i)) | 0;
  }
  for (let i = 0; i < chest.id.length; i++) {
    seedHash = ((seedHash << 5) - seedHash + chest.id.charCodeAt(i)) | 0;
  }
  const rng = createMulberry32(seedHash >>> 0);

  const result: Array<{ itemId: string; quantity: number }> = [];
  const pushOrMerge = (itemId: string, qty: number) => {
    const def = getItemDef(itemId);
    if (!def || qty <= 0) return;
    if (def.stackable) {
      const existing = result.find((r) => r.itemId === itemId);
      if (existing) {
        existing.quantity = Math.min(def.maxStack, existing.quantity + qty);
        return;
      }
    }
    result.push({ itemId, quantity: def.stackable ? Math.min(def.maxStack, qty) : 1 });
  };

  // 1. Landmark-specific guaranteed items
  if (chest.landmarkKind) {
    const lmDef = getV72LandmarkDef(chest.landmarkKind);
    if (lmDef) {
      for (const g of lmDef.guaranteedLoot) {
        pushOrMerge(g.itemId, g.quantity);
      }
    }
  }

  // 2. Weighted tier rolls
  const meta = TREASURE_TIER_META[chest.rarity] ?? TREASURE_TIER_META.normal;
  const pool = LOOT_POOLS[chest.rarity] ?? LOOT_POOLS.normal;
  const count =
    meta.minBonusRolls +
    Math.floor(rng() * (meta.maxBonusRolls - meta.minBonusRolls + 1));

  for (let i = 0; i < count; i++) {
    const entry = pickWeightedEntry(pool, rng);
    const qty =
      entry.minQty + Math.floor(rng() * (entry.maxQty - entry.minQty + 1));
    pushOrMerge(entry.itemId, qty);
  }

  const slots: InventorySlot[] = result.map((r) => ({
    itemId: r.itemId,
    quantity: r.quantity,
  }));
  chest.slots = slots;
  chest.lootInitialized = true;
  return slots;
}
