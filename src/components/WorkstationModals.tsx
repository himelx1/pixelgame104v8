import React, { useState } from 'react';
import { getItemIconUrl } from '../game/assets/ItemIconBuilder';
import { BALANCE_CONFIG } from '../game/config/balanceConfig';
import { getItemDef, isFuelItem } from '../game/data/ItemRegistry';
import {
  findExperimentalSpellMatch,
  getRecipeDef,
  getRecipesForStation,
  isValidFurnaceInputItem,
  isValidSeedProcessorInput,
  RecipeStation,
} from '../game/data/RecipeRegistry';
import { AudioSettings } from '../game/systems/AudioManager';
import { ClockSnapshot } from '../game/systems/GameClock';
import {
  countItemInSlots,
  InventorySlot,
  PlayerInventorySnapshot,
} from '../game/systems/InventorySystem';
import { PlacedObject } from '../game/systems/WorldStateManager';
import {
  PixelBedIcon,
  PixelChestIcon,
  PixelCloseIcon,
  PixelCraftIcon,
  PixelDropIcon,
  PixelFlameIcon,
  PixelMoonIcon,
  PixelMuteIcon,
  PixelPauseIcon,
  PixelSaveIcon,
  PixelSeedIcon,
  PixelSoundIcon,
  PixelSunIcon,
} from './PixelIcons';

const ModalShell: React.FC<{
  title: string;
  subtitle?: string;
  icon: React.ReactNode;
  onClose?: () => void;
  footer?: React.ReactNode;
  maxWidthClass?: string;
  children: React.ReactNode;
}> = ({
  title,
  subtitle,
  icon,
  onClose,
  footer,
  maxWidthClass = 'max-w-[520px]',
  children,
}) => (
  <div
    className="pointer-events-auto fixed inset-0 z-30 flex items-center justify-center bg-[#0e0c0a]/74 p-2 sm:p-4"
    onClick={onClose}
  >
    <div
      className={`pixel-panel w-full ${maxWidthClass} max-h-[92dvh] flex flex-col overflow-hidden`}
      onClick={(e) => e.stopPropagation()}
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <div className="flex items-center justify-between px-3 py-2.5 border-b-2 border-[#120f0d] bg-[#2e2620]">
        <div className="flex items-center gap-2 min-w-0">
          {icon}
          <h2 className="text-[13px] tracking-wider text-[#f4efe1] truncate">{title}</h2>
          {subtitle && (
            <span className="font-data text-[11px] text-[#b8aa95] shrink-0">{subtitle}</span>
          )}
        </div>
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label={`Close ${title}`}
            className="pixel-btn w-9 h-9 flex items-center justify-center shrink-0"
          >
            <PixelCloseIcon className="w-4 h-4" />
          </button>
        )}
      </div>
      <div className="pixel-scroll p-3 space-y-3">{children}</div>
      {footer && (
        <div className="px-3 py-2 border-t-2 border-[#120f0d] bg-[#221c18] flex items-center justify-between gap-2">
          {footer}
        </div>
      )}
    </div>
  </div>
);

// --- 1. CRAFTING MODAL (Hand & Crafting Table) ---

type CraftFilterId =
  | 'all'
  | 'craftable'
  | 'tools'
  | 'food_drink'
  | 'machines_lights'
  | 'fences_tiles'
  | 'materials';

const CRAFT_FILTERS: ReadonlyArray<{ id: CraftFilterId; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'craftable', label: 'Ready' },
  { id: 'tools', label: 'Tools' },
  { id: 'food_drink', label: 'Food' },
  { id: 'machines_lights', label: 'Stations' },
  { id: 'fences_tiles', label: 'Build' },
  { id: 'materials', label: 'Mats' },
];

export const CraftingModal: React.FC<{
  station: 'hand' | 'crafting_table';
  workstationId?: string;
  inventory: PlayerInventorySnapshot;
  onCraft: (recipeId: string, station: RecipeStation) => void;
  onRemoveWorkstation?: (objId: string) => void;
  onClose: () => void;
}> = ({ station, workstationId, inventory, onCraft, onRemoveWorkstation, onClose }) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [filterId, setFilterId] = useState<CraftFilterId>('all');

  const recipes = getRecipesForStation(station);
  const title = station === 'crafting_table' ? 'Crafting Table' : 'Hand Crafting';
  const normQuery = searchQuery.trim().toLowerCase();

  const filteredRecipes = recipes.filter((recipe) => {
    const outDef = getItemDef(recipe.outputItemId);
    const canCraft = recipe.ingredients.every(
      (ing) => countItemInSlots(inventory.slots, ing.itemId) >= ing.quantity
    );
    if (filterId === 'craftable' && !canCraft) return false;
    if (filterId === 'tools') {
      const sub = outDef?.subCategory;
      if (outDef?.category !== 'tool' && sub !== 'tools' && sub !== 'farming_equipment') return false;
    } else if (filterId === 'food_drink') {
      const sub = outDef?.subCategory;
      if (outDef?.category !== 'food' && sub !== 'drinks' && sub !== 'cooked_food') return false;
    } else if (filterId === 'machines_lights') {
      const sub = outDef?.subCategory;
      if (sub !== 'workstations' && sub !== 'lighting_objects' && sub !== 'decorative_objects') return false;
    } else if (filterId === 'fences_tiles') {
      const sub = outDef?.subCategory;
      if (sub !== 'fences' && sub !== 'roads_tiles') return false;
    } else if (filterId === 'materials') {
      const sub = outDef?.subCategory;
      if (
        sub !== 'crafting_materials' &&
        sub !== 'processing_materials' &&
        sub !== 'wood_products' &&
        sub !== 'stone_minerals' &&
        sub !== 'ores_metals' &&
        sub !== 'spell_ingredients' &&
        sub !== 'magical_ingredients'
      ) {
        return false;
      }
    }

    if (normQuery) {
      const ingMatch = recipe.ingredients.some((ing) =>
        (getItemDef(ing.itemId)?.name ?? ing.itemId).toLowerCase().includes(normQuery)
      );
      const hit =
        recipe.name.toLowerCase().includes(normQuery) ||
        recipe.description.toLowerCase().includes(normQuery) ||
        (outDef?.name ?? '').toLowerCase().includes(normQuery) ||
        ingMatch;
      if (!hit) return false;
    }
    return true;
  });

  return (
    <ModalShell
      title={title}
      subtitle={`${filteredRecipes.length}/${recipes.length}`}
      icon={<PixelCraftIcon className="w-4 h-4 text-[#84dc62]" />}
      onClose={onClose}
      footer={
        workstationId && onRemoveWorkstation ? (
          <>
            <span className="font-data text-[10px] text-[#9e917d]">
              Includes hand & bench recipes
            </span>
            <button
              type="button"
              onClick={() => onRemoveWorkstation(workstationId)}
              className="pixel-btn min-h-[36px] px-3 text-[10px]"
            >
              Pick Up Table
            </button>
          </>
        ) : (
          <span className="font-data text-[10px] text-[#9e917d]">
            Place a Crafting Table for advanced stations, lights & tiles.
          </span>
        )
      }
    >
      <div className="space-y-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search recipes..."
            aria-label="Search crafting recipes"
            className="pixel-input flex-1 min-w-[140px] px-2.5 py-1.5 text-[11px]"
          />
        </div>
        <div className="flex flex-wrap gap-1">
          {CRAFT_FILTERS.map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setFilterId(f.id)}
              className={`pixel-btn px-2 py-1 text-[9px] font-data ${
                filterId === f.id ? 'pixel-btn-accent' : 'text-[#b8aa95]'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>

      <div className="space-y-2">
        {filteredRecipes.length === 0 ? (
          <div className="bg-[#1b1612] border-2 border-[#120f0d] p-4 text-center font-data text-[11px] text-[#9e917d]">
            No matching recipes found.
          </div>
        ) : (
          filteredRecipes.map((recipe) => {
            const outDef = getItemDef(recipe.outputItemId);
            const canCraft = recipe.ingredients.every(
              (ing) => countItemInSlots(inventory.slots, ing.itemId) >= ing.quantity
            );
            return (
              <div
                key={recipe.id}
                className="bg-[#1b1612] border-2 border-[#120f0d] p-2.5 flex flex-col sm:flex-row sm:items-center gap-2.5"
              >
                <div className="flex items-start gap-2.5 flex-1 min-w-0">
                  <div className="pixel-slot w-11 h-11 shrink-0 flex items-center justify-center relative">
                    <img
                      src={getItemIconUrl(recipe.outputItemId)}
                      alt={outDef?.name ?? recipe.name}
                      className="w-8 h-8 pixelated"
                    />
                    {recipe.outputQuantity > 1 && (
                      <span className="absolute bottom-0.5 right-1 font-data text-[10px] font-bold text-[#fff8ee]">
                        {recipe.outputQuantity}
                      </span>
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span className="text-[11px] sm:text-[12px] text-[#f4efe1] truncate">
                        {recipe.name}
                      </span>
                      {recipe.station === 'crafting_table' && (
                        <span className="font-data text-[9px] text-[#e6be53] uppercase shrink-0">
                          Bench
                        </span>
                      )}
                    </div>
                    <p className="font-data text-[10px] text-[#a99b86] leading-snug mt-0.5">
                      {recipe.description}
                    </p>
                    <div className="flex flex-wrap gap-x-2.5 gap-y-1 mt-1.5">
                      {recipe.ingredients.map((ing) => {
                        const have = countItemInSlots(inventory.slots, ing.itemId);
                        const ok = have >= ing.quantity;
                        const iDef = getItemDef(ing.itemId);
                        return (
                          <span
                            key={ing.itemId}
                            className={`inline-flex items-center gap-1 font-data text-[10px] ${
                              ok ? 'text-[#84dc62]' : 'text-[#e87a7a]'
                            }`}
                          >
                            <img
                              src={getItemIconUrl(ing.itemId)}
                              alt={iDef?.name ?? ing.itemId}
                              className="w-3.5 h-3.5 pixelated"
                            />
                            <span>
                              {iDef?.name ?? ing.itemId} {have}/{ing.quantity}
                            </span>
                          </span>
                        );
                      })}
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  disabled={!canCraft}
                  onClick={() => onCraft(recipe.id, station)}
                  className={`min-h-[38px] px-3.5 text-[10px] shrink-0 ${
                    canCraft
                      ? 'pixel-btn pixel-btn-accent'
                      : 'pixel-btn opacity-45 cursor-not-allowed'
                  }`}
                >
                  Craft
                </button>
              </div>
            );
          })
        )}
      </div>
    </ModalShell>
  );
};

// --- 2. STORAGE CHEST MODAL (Exact 16 Independent Slots x 64 Max Stack) ---

type ChestLoc = { area: 'chest' | 'bag'; idx: number };

export const StorageModal: React.FC<{
  object: PlacedObject;
  inventory: PlayerInventorySnapshot;
  onMoveOrMerge: (
    objId: string,
    srcArea: 'bag' | 'chest',
    srcIdx: number,
    dstArea: 'bag' | 'chest',
    dstIdx: number
  ) => void;
  onQuickTransfer: (objId: string, srcArea: 'bag' | 'chest', srcIdx: number) => void;
  onSplit: (objId: string, area: 'bag' | 'chest', idx: number) => void;
  onRemoveWorkstation: (objId: string) => void;
  onClose: () => void;
}> = ({
  object,
  inventory,
  onMoveOrMerge,
  onQuickTransfer,
  onSplit,
  onRemoveWorkstation,
  onClose,
}) => {
  const chestSlots = object.chest?.slots ?? [];
  const [selected, setSelected] = useState<ChestLoc | null>(null);
  const [moveFrom, setMoveFrom] = useState<ChestLoc | null>(null);
  const [dragFrom, setDragFrom] = useState<ChestLoc | null>(null);

  const usedChest = chestSlots.filter((s) => s !== null).length;
  const totalChestItems = chestSlots.reduce((sum, s) => sum + (s?.quantity ?? 0), 0);

  const selSlot: InventorySlot = selected
    ? (selected.area === 'chest' ? chestSlots : inventory.slots)[selected.idx] ?? null
    : null;
  const selDef = selSlot ? getItemDef(selSlot.itemId) : undefined;

  const clickSlot = (area: 'chest' | 'bag', idx: number) => {
    if (moveFrom) {
      if (moveFrom.area !== area || moveFrom.idx !== idx) {
        onMoveOrMerge(object.id, moveFrom.area, moveFrom.idx, area, idx);
        setSelected({ area, idx });
      }
      setMoveFrom(null);
      return;
    }
    setSelected({ area, idx });
  };

  const renderSlot = (area: 'chest' | 'bag', slot: InventorySlot, idx: number) => {
    const def = slot ? getItemDef(slot.itemId) : undefined;
    const isSel = selected?.area === area && selected.idx === idx;
    const isMov = moveFrom?.area === area && moveFrom.idx === idx;

    return (
      <button
        key={`${area}_${idx}`}
        type="button"
        draggable={slot !== null}
        onDragStart={(e) => {
          if (!slot) return;
          setDragFrom({ area, idx });
          e.dataTransfer.setData('text/plain', `${area}:${idx}`);
        }}
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
          const src = dragFrom;
          setDragFrom(null);
          if (src && (src.area !== area || src.idx !== idx)) {
            onMoveOrMerge(object.id, src.area, src.idx, area, idx);
            setSelected({ area, idx });
          }
        }}
        onDragEnd={() => setDragFrom(null)}
        onDoubleClick={() => {
          if (slot) onQuickTransfer(object.id, area, idx);
        }}
        onClick={() => clickSlot(area, idx)}
        aria-label={def ? `${def.name} x${slot?.quantity}` : `Empty ${area} slot ${idx + 1}`}
        className={`pixel-slot aspect-square min-h-[42px] relative flex items-center justify-center cursor-pointer ${
          isMov ? 'pixel-slot-move' : isSel ? 'pixel-slot-selected' : ''
        }`}
      >
        {slot && (
          <>
            <img
              src={getItemIconUrl(slot.itemId)}
              alt={def?.name ?? slot.itemId}
              className="w-7 h-7 sm:w-8 sm:h-8 pixelated pointer-events-none"
            />
            {slot.quantity > 1 && (
              <span className="absolute bottom-0.5 right-1 font-data text-[10px] font-bold text-[#fff8ee] drop-shadow-[0_1px_0_#000]">
                {slot.quantity}
              </span>
            )}
          </>
        )}
      </button>
    );
  };

  return (
    <ModalShell
      title="Storage Chest"
      subtitle={`${usedChest}/${BALANCE_CONFIG.INVENTORY.CHEST_SLOTS} slots · ${totalChestItems} items`}
      icon={<PixelChestIcon className="w-4 h-4 text-[#e6be53]" />}
      onClose={onClose}
      maxWidthClass="max-w-[540px]"
      footer={
        <>
          <span className="font-data text-[10px] text-[#9e917d]">
            16 independent slots · max 64/stack (1,024 total)
          </span>
          <button
            type="button"
            onClick={() => onRemoveWorkstation(object.id)}
            className="pixel-btn min-h-[36px] px-3 text-[10px]"
          >
            Pick Up Chest
          </button>
        </>
      }
    >
      {moveFrom && (
        <div className="bg-[#1e2d1b] border-2 border-[#469c38] px-2.5 py-1.5 flex items-center justify-between text-[11px] font-data text-[#c9f5be]">
          <span>Tap any chest or bag slot to move, merge, or swap.</span>
          <button
            type="button"
            onClick={() => setMoveFrom(null)}
            className="underline ml-2 cursor-pointer"
          >
            Cancel
          </button>
        </div>
      )}

      {/* Exact 16-Slot Chest Grid */}
      <div>
        <div className="text-[10px] text-[#e6be53] mb-1.5 tracking-wide">
          Chest ({usedChest}/16)
        </div>
        <div className="grid grid-cols-4 sm:grid-cols-8 gap-1.5">
          {chestSlots.map((slot, idx) => renderSlot('chest', slot, idx))}
        </div>
      </div>

      {/* Contextual Transfer Controls */}
      <div className="bg-[#1b1612] border-2 border-[#120f0d] px-2.5 py-2 flex flex-wrap items-center justify-between gap-2 min-h-[48px]">
        {selSlot && selDef && selected ? (
          <>
            <div className="flex items-center gap-2 min-w-0">
              <img
                src={getItemIconUrl(selSlot.itemId)}
                alt={selDef.name}
                className="w-6 h-6 pixelated shrink-0"
              />
              <span className="font-data text-[11px] text-[#f4efe1] truncate">
                {selDef.name} ×{selSlot.quantity}
              </span>
            </div>
            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() => onQuickTransfer(object.id, selected.area, selected.idx)}
                className="pixel-btn pixel-btn-accent min-h-[34px] px-2.5 text-[10px]"
              >
                {selected.area === 'bag' ? 'Store' : 'Take'}
              </button>
              <button
                type="button"
                onClick={() => setMoveFrom(selected)}
                className="pixel-btn min-h-[34px] px-2.5 text-[10px]"
              >
                Move
              </button>
              {selSlot.quantity >= 2 && (
                <button
                  type="button"
                  onClick={() => onSplit(object.id, selected.area, selected.idx)}
                  className="pixel-btn min-h-[34px] px-2.5 text-[10px]"
                >
                  Split
                </button>
              )}
            </div>
          </>
        ) : (
          <span className="font-data text-[10px] text-[#8d7e6c]">
            Tap a slot to transfer or split. Drag or double-click on desktop.
          </span>
        )}
      </div>

      {/* Player 24-Slot Backpack */}
      <div>
        <div className="text-[10px] text-[#b8aa95] mb-1.5 tracking-wide">
          Your Bag ({inventory.slots.filter((s) => s !== null).length}/24)
        </div>
        <div className="grid grid-cols-6 sm:grid-cols-8 gap-1.5">
          {inventory.slots.map((slot, idx) => renderSlot('bag', slot, idx))}
        </div>
      </div>
    </ModalShell>
  );
};

// --- 3. CAMPFIRE MODAL (Fuel, Warm Light & Cooking) ---

const FUEL_ORDER = ['branch', 'plank', 'wood', 'charcoal', 'coal'];

export const CampfireModal: React.FC<{
  object: PlacedObject;
  inventory: PlayerInventorySnapshot;
  onAddFuel: (objId: string, itemId: string) => void;
  onStartCook: (objId: string, recipeId: string) => void;
  onCollectReady: (objId: string) => void;
  onRemoveWorkstation: (objId: string) => void;
  onClose: () => void;
}> = ({
  object,
  inventory,
  onAddFuel,
  onStartCook,
  onCollectReady,
  onRemoveWorkstation,
  onClose,
}) => {
  const cf = object.campfire;
  if (!cf) return null;

  const recipes = getRecipesForStation('campfire');
  const burnPct =
    cf.maxBurnSec > 0 ? Math.min(100, (cf.burnRemainingSec / cf.maxBurnSec) * 100) : 0;
  const activeCookRecipe = cf.cookJob ? getRecipeDef(cf.cookJob.recipeId) : undefined;
  const cookPct =
    cf.cookJob && cf.cookJob.durationSec > 0
      ? Math.min(100, (cf.cookJob.elapsedSec / cf.cookJob.durationSec) * 100)
      : 0;
  const readyDef = cf.readySlot ? getItemDef(cf.readySlot.itemId) : undefined;

  return (
    <ModalShell
      title="Campfire"
      subtitle={cf.isLit ? `Lit · ${Math.ceil(cf.burnRemainingSec)}s` : 'Unlit'}
      icon={
        <PixelFlameIcon
          className={`w-4 h-4 ${cf.isLit ? 'text-[#ff9c3b]' : 'text-[#7c7063]'}`}
        />
      }
      onClose={onClose}
      footer={
        <>
          <span className="font-data text-[10px] text-[#9e917d]">
            Warms nearby area & lights the night
          </span>
          <button
            type="button"
            onClick={() => onRemoveWorkstation(object.id)}
            className="pixel-btn min-h-[36px] px-3 text-[10px]"
          >
            Pick Up
          </button>
        </>
      }
    >
      {/* Fire Status & Add Fuel */}
      <div className="bg-[#1b1612] border-2 border-[#120f0d] p-2.5 space-y-2">
        <div className="flex items-center justify-between text-[11px]">
          <span className={cf.isLit ? 'text-[#ffad4d]' : 'text-[#9e917d]'}>
            {cf.isLit ? 'Fire Burning' : 'Fire Out — Add Fuel'}
          </span>
          <span className="font-data text-[#f4efe1]">
            {Math.ceil(cf.burnRemainingSec)}s left
          </span>
        </div>
        <div className="h-3 bg-[#100d0b] border border-[#080605] p-0.5">
          <div
            className="h-full bg-[#f08230] transition-[width] duration-150"
            style={{ width: `${burnPct}%` }}
          />
        </div>
        <div className="flex flex-wrap gap-1.5 pt-1">
          {FUEL_ORDER.map((fuelId) => {
            const count = countItemInSlots(inventory.slots, fuelId);
            const def = getItemDef(fuelId);
            if (!def) return null;
            return (
              <button
                key={fuelId}
                type="button"
                disabled={count < 1}
                onClick={() => onAddFuel(object.id, fuelId)}
                className={`pixel-btn min-h-[36px] px-2 flex items-center gap-1.5 font-data text-[10px] ${
                  count < 1 ? 'opacity-40 cursor-not-allowed' : ''
                }`}
              >
                <img
                  src={getItemIconUrl(fuelId)}
                  alt={def.name}
                  className="w-4 h-4 pixelated"
                />
                <span>
                  {def.name.split(' ')[0]} ({count})
                </span>
                <span className="text-[#f09d4d]">+{def.fuelBurnSec}s</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Active Cooking Progress / Ready Output */}
      {(cf.cookJob || cf.readySlot) && (
        <div className="bg-[#231a13] border-2 border-[#5e3d1e] p-2.5 flex items-center justify-between gap-3">
          {cf.cookJob && activeCookRecipe ? (
            <div className="flex-1 min-w-0">
              <div className="flex items-center justify-between font-data text-[11px] text-[#ffe1b5]">
                <span>Cooking {activeCookRecipe.name}...</span>
                <span>{Math.ceil(cf.cookJob.durationSec - cf.cookJob.elapsedSec)}s</span>
              </div>
              <div className="mt-1.5 h-3 bg-[#120d0a] border border-[#080605] p-0.5">
                <div
                  className="h-full bg-[#6bd054]"
                  style={{ width: `${cookPct}%` }}
                />
              </div>
            </div>
          ) : cf.readySlot && readyDef ? (
            <>
              <div className="flex items-center gap-2.5">
                <div className="pixel-slot w-11 h-11 flex items-center justify-center relative border-[#6bd054]">
                  <img
                    src={getItemIconUrl(cf.readySlot.itemId)}
                    alt={readyDef.name}
                    className="w-8 h-8 pixelated"
                  />
                  <span className="absolute bottom-0.5 right-1 font-data text-[10px] font-bold text-[#fff8ee]">
                    {cf.readySlot.quantity}
                  </span>
                </div>
                <div>
                  <div className="text-[11px] text-[#84dc62]">Ready!</div>
                  <div className="font-data text-[11px] text-[#f4efe1]">{readyDef.name}</div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => onCollectReady(object.id)}
                className="pixel-btn pixel-btn-accent min-h-[38px] px-3.5 text-[10px]"
              >
                Collect
              </button>
            </>
          ) : null}
        </div>
      )}

      {/* Campfire Cooking Recipes */}
      <div className="space-y-2">
        {recipes.map((recipe) => {
          const hasIng = recipe.ingredients.every(
            (ing) => countItemInSlots(inventory.slots, ing.itemId) >= ing.quantity
          );
          const readyBlocked =
            cf.readySlot !== null && cf.readySlot.itemId !== recipe.outputItemId;
          const canCook = cf.isLit && !cf.cookJob && !readyBlocked && hasIng;
          return (
            <div
              key={recipe.id}
              className="bg-[#1b1612] border-2 border-[#120f0d] p-2.5 flex items-center gap-2.5"
            >
              <div className="pixel-slot w-10 h-10 shrink-0 flex items-center justify-center">
                <img
                  src={getItemIconUrl(recipe.outputItemId)}
                  alt={recipe.name}
                  className="w-7 h-7 pixelated"
                />
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] text-[#f4efe1] truncate">{recipe.name}</span>
                  <span className="font-data text-[10px] text-[#b8aa95] shrink-0">
                    {recipe.durationSec}s
                  </span>
                </div>
                <div className="flex flex-wrap gap-x-2 gap-y-0.5 mt-1">
                  {recipe.ingredients.map((ing) => {
                    const have = countItemInSlots(inventory.slots, ing.itemId);
                    const def = getItemDef(ing.itemId);
                    return (
                      <span
                        key={ing.itemId}
                        className={`font-data text-[10px] ${
                          have >= ing.quantity ? 'text-[#84dc62]' : 'text-[#e87a7a]'
                        }`}
                      >
                        {def?.name ?? ing.itemId} {have}/{ing.quantity}
                      </span>
                    );
                  })}
                </div>
              </div>
              <button
                type="button"
                disabled={!canCook}
                onClick={() => onStartCook(object.id, recipe.id)}
                className={`min-h-[36px] px-3 text-[10px] shrink-0 ${
                  canCook
                    ? 'pixel-btn pixel-btn-warm'
                    : 'pixel-btn opacity-40 cursor-not-allowed'
                }`}
              >
                Cook
              </button>
            </div>
          );
        })}
      </div>
    </ModalShell>
  );
};

// --- 4. FURNACE MODAL (Dedicated Input / Fuel / Output Slots) ---

export const FurnaceModal: React.FC<{
  object: PlacedObject;
  inventory: PlayerInventorySnapshot;
  onInsertFromBag: (
    objId: string,
    bagSlotIdx: number,
    target: 'input' | 'fuel',
    qty?: number
  ) => void;
  onTakeSlot: (objId: string, source: 'input' | 'fuel' | 'output') => void;
  onRemoveWorkstation: (objId: string) => void;
  onClose: () => void;
}> = ({
  object,
  inventory,
  onInsertFromBag,
  onTakeSlot,
  onRemoveWorkstation,
  onClose,
}) => {
  const fn = object.furnace;
  if (!fn) return null;

  const isLit = fn.burnRemainingSec > 0;
  const burnPct =
    fn.maxBurnSec > 0 ? Math.min(100, (fn.burnRemainingSec / fn.maxBurnSec) * 100) : 0;
  const procPct =
    fn.processDurationSec > 0
      ? Math.min(100, (fn.processElapsedSec / fn.processDurationSec) * 100)
      : 0;
  const activeRecipe = fn.activeRecipeId ? getRecipeDef(fn.activeRecipeId) : undefined;

  const validInputs = inventory.slots
    .map((slot, idx) => ({ slot, idx }))
    .filter((e): e is { slot: NonNullable<InventorySlot>; idx: number } =>
      Boolean(e.slot && isValidFurnaceInputItem(e.slot.itemId))
    );
  const validFuels = inventory.slots
    .map((slot, idx) => ({ slot, idx }))
    .filter((e): e is { slot: NonNullable<InventorySlot>; idx: number } =>
      Boolean(e.slot && isFuelItem(e.slot.itemId))
    );

  const renderFurnaceSlot = (
    label: string,
    slot: InventorySlot,
    source: 'input' | 'fuel' | 'output'
  ) => {
    const def = slot ? getItemDef(slot.itemId) : undefined;
    return (
      <div className="flex flex-col items-center gap-1">
        <span className="text-[9px] text-[#b8aa95] uppercase tracking-wide">{label}</span>
        <button
          type="button"
          onClick={() => slot && onTakeSlot(object.id, source)}
          disabled={!slot}
          title={slot ? `Click to collect ${def?.name ?? slot.itemId}` : `Empty ${label}`}
          className={`pixel-slot w-14 h-14 relative flex items-center justify-center ${
            slot ? 'cursor-pointer border-[#e6be53]' : 'opacity-70'
          }`}
        >
          {slot ? (
            <>
              <img
                src={getItemIconUrl(slot.itemId)}
                alt={def?.name ?? slot.itemId}
                className="w-10 h-10 pixelated"
              />
              <span className="absolute bottom-0.5 right-1 font-data text-[11px] font-bold text-[#fff8ee] drop-shadow-[0_1px_0_#000]">
                {slot.quantity}
              </span>
            </>
          ) : (
            <span className="font-data text-[9px] text-[#6d5f50]">{label}</span>
          )}
        </button>
        <span className="font-data text-[9px] text-[#9e917d] max-w-[78px] truncate">
          {slot ? 'Tap to take' : 'Empty'}
        </span>
      </div>
    );
  };

  return (
    <ModalShell
      title="Stone Furnace"
      subtitle={isLit ? `Lit · ${Math.ceil(fn.burnRemainingSec)}s` : 'Idle'}
      icon={
        <PixelFlameIcon
          className={`w-4 h-4 ${isLit ? 'text-[#ff9c3b]' : 'text-[#8c92a4]'}`}
        />
      }
      onClose={onClose}
      footer={
        <>
          <span className="font-data text-[10px] text-[#9e917d]">
            Fuel burns only with a valid input recipe
          </span>
          <button
            type="button"
            onClick={() => onRemoveWorkstation(object.id)}
            className="pixel-btn min-h-[36px] px-3 text-[10px]"
          >
            Pick Up
          </button>
        </>
      }
    >
      {/* Dedicated Input / Fuel -> Output layout */}
      <div className="bg-[#1b1612] border-2 border-[#120f0d] p-3">
        <div className="flex items-center justify-around gap-2">
          {renderFurnaceSlot('Input', fn.inputSlot, 'input')}
          <div className="flex flex-col items-center gap-1.5 w-20">
            <PixelFlameIcon
              className={`w-5 h-5 ${isLit ? 'text-[#ff9c3b]' : 'text-[#524941]'}`}
            />
            <div className="w-full h-2.5 bg-[#0f0c0a] border border-[#070504]">
              <div className="h-full bg-[#6bd054]" style={{ width: `${procPct}%` }} />
            </div>
            <div className="w-full h-2 bg-[#0f0c0a] border border-[#070504]">
              <div className="h-full bg-[#f08230]" style={{ width: `${burnPct}%` }} />
            </div>
            <span className="font-data text-[9px] text-[#c9bba5] text-center truncate w-full">
              {activeRecipe ? activeRecipe.name : isLit ? 'Warm' : 'Ready'}
            </span>
          </div>
          {renderFurnaceSlot('Output', fn.outputSlot, 'output')}
        </div>
        <div className="mt-3 pt-2.5 border-t border-[#322923] flex items-center justify-center">
          {renderFurnaceSlot('Fuel', fn.fuelSlot, 'fuel')}
        </div>
      </div>

      {/* Quick Load Input */}
      <div>
        <div className="text-[10px] text-[#e6be53] mb-1">Load Input (Wood→Charcoal, 2 Stone→Cut Stone, Corn, Banana, Potato, Carrot, Mushroom)</div>
        {validInputs.length > 0 ? (
          <div className="flex flex-wrap gap-1.5">
            {validInputs.map(({ slot, idx }) => {
              const def = getItemDef(slot.itemId);
              return (
                <button
                  key={`in_${idx}`}
                  type="button"
                  onClick={() => onInsertFromBag(object.id, idx, 'input', 1)}
                  className="pixel-btn min-h-[36px] px-2 flex items-center gap-1.5 font-data text-[10px]"
                >
                  <img
                    src={getItemIconUrl(slot.itemId)}
                    alt={def?.name ?? slot.itemId}
                    className="w-4 h-4 pixelated"
                  />
                  <span>
                    {def?.name ?? slot.itemId} ({slot.quantity})
                  </span>
                  <span className="text-[#84dc62]">+1</span>
                </button>
              );
            })}
          </div>
        ) : (
          <p className="font-data text-[10px] text-[#8d7e6c]">
            No smeltable items in your bag.
          </p>
        )}
      </div>

      {/* Quick Load Fuel */}
      <div>
        <div className="text-[10px] text-[#f09d4d] mb-1">Load Fuel (Branch, Plank, Wood, Charcoal, Coal)</div>
        {validFuels.length > 0 ? (
          <div className="flex flex-wrap gap-1.5">
            {validFuels.map(({ slot, idx }) => {
              const def = getItemDef(slot.itemId);
              return (
                <button
                  key={`fl_${idx}`}
                  type="button"
                  onClick={() => onInsertFromBag(object.id, idx, 'fuel', 1)}
                  className="pixel-btn min-h-[36px] px-2 flex items-center gap-1.5 font-data text-[10px]"
                >
                  <img
                    src={getItemIconUrl(slot.itemId)}
                    alt={def?.name ?? slot.itemId}
                    className="w-4 h-4 pixelated"
                  />
                  <span>
                    {def?.name ?? slot.itemId} ({slot.quantity})
                  </span>
                  <span className="text-[#f09d4d]">+{def?.fuelBurnSec}s</span>
                </button>
              );
            })}
          </div>
        ) : (
          <p className="font-data text-[10px] text-[#8d7e6c]">No fuel items in your bag.</p>
        )}
      </div>
    </ModalShell>
  );
};

// --- 5. BED MODAL (Strictly 8:00 PM through 5:59 AM) ---

export const BedModal: React.FC<{
  object: PlacedObject;
  clock: ClockSnapshot;
  onSleep: (objId: string) => void;
  onRemoveWorkstation: (objId: string) => void;
  onClose: () => void;
}> = ({ object, clock, onSleep, onRemoveWorkstation, onClose }) => {
  const allowed = clock.canSleep;
  const r = BALANCE_CONFIG.SURVIVAL.SLEEP_RECOVERY;

  return (
    <ModalShell
      title="Survival Bed"
      subtitle={`Day ${clock.day}`}
      icon={<PixelBedIcon className="w-4 h-4 text-[#d65c6b]" />}
      onClose={onClose}
      maxWidthClass="max-w-[380px]"
      footer={
        <>
          <span className="font-data text-[10px] text-[#9e917d]">Sets recovery point</span>
          <button
            type="button"
            onClick={() => onRemoveWorkstation(object.id)}
            className="pixel-btn min-h-[36px] px-3 text-[10px]"
          >
            Pick Up Bed
          </button>
        </>
      }
    >
      <div className="bg-[#1b1612] border-2 border-[#120f0d] p-3 text-center space-y-2">
        <div className="flex items-center justify-center gap-2 text-[#f4efe1]">
          {clock.isNight ? (
            <PixelMoonIcon className="w-4 h-4 text-[#b9cfff]" />
          ) : (
            <PixelSunIcon className="w-4 h-4 text-[#f5cf6b]" />
          )}
          <span className="font-data text-[16px] font-bold">{clock.formattedTime}</span>
        </div>
        <div className="font-data text-[11px] text-[#b8aa95]">
          {clock.phase} · Sleep window: 8:00 PM – 5:59 AM
        </div>
        <div
          className={`font-data text-[11px] pt-1 ${
            allowed ? 'text-[#84dc62]' : 'text-[#e89e64]'
          }`}
        >
          {allowed
            ? 'Ready to sleep until 6:00 AM.'
            : 'Too bright — return at or after 8:00 PM.'}
        </div>
      </div>

      <div className="font-data text-[11px] text-[#d6cab5] bg-[#1e1814] border border-[#3a3028] p-2.5 flex flex-wrap justify-center gap-x-3 gap-y-1">
        <span className="text-[#84dc62]">+{r.staminaGain} Stamina</span>
        <span className="text-[#84dc62]">+{r.healthGain} Health</span>
        <span className="text-[#e6be53]">-{r.hungerCost} Food</span>
        <span className="text-[#e6be53]">-{r.thirstCost} Water</span>
      </div>

      <button
        type="button"
        disabled={!allowed}
        onClick={() => onSleep(object.id)}
        className={`w-full min-h-[44px] text-[12px] tracking-wide ${
          allowed
            ? 'pixel-btn pixel-btn-accent'
            : 'pixel-btn opacity-45 cursor-not-allowed'
        }`}
      >
        {allowed ? 'Sleep Until 6:00 AM' : 'Sleep Locked (8:00 PM – 6:00 AM)'}
      </button>
    </ModalShell>
  );
};

// --- 6. PAUSE & AUDIO SETTINGS MODAL ---

export const PauseAudioModal: React.FC<{
  audio: AudioSettings;
  wasBackgroundPaused?: boolean;
  onUpdateAudio: (next: Partial<AudioSettings>) => void;
  onManualSave: () => void;
  onExportWorld?: (
    onProgress?: (pct: number, label: string) => void
  ) => Promise<{ ok: boolean; message: string }>;
  onOpenMainMenu: () => void;
  onResume: () => void;
}> = ({
  audio,
  wasBackgroundPaused = false,
  onUpdateAudio,
  onManualSave,
  onExportWorld,
  onOpenMainMenu,
  onResume,
}) => {
  const [exporting, setExporting] = React.useState(false);
  const [exportPct, setExportPct] = React.useState(0);
  const [exportStatus, setExportStatus] = React.useState<{
    ok: boolean;
    message: string;
  } | null>(null);

  const handleExport = async () => {
    if (!onExportWorld || exporting) return;
    setExporting(true);
    setExportPct(5);
    setExportStatus(null);
    try {
      const res = await onExportWorld((pct) => setExportPct(pct));
      setExportStatus(res);
    } catch {
      setExportStatus({ ok: false, message: 'Export failed unexpectedly.' });
    } finally {
      setExporting(false);
    }
  };

  return (
    <ModalShell
      title="Paused"
      subtitle={wasBackgroundPaused ? 'Welcome back — tap Resume to continue' : 'Time & survival halted'}
      icon={<PixelPauseIcon className="w-4 h-4 text-[#e6be53]" />}
      onClose={onResume}
      maxWidthClass="max-w-[400px]"
    >
      {wasBackgroundPaused && (
        <div
          role="status"
          className="bg-[#1b271c] border-2 border-[#4d8542] px-3 py-2 font-data text-[10px] text-[#dff5d7] leading-snug"
        >
          <span className="font-pixel text-[9px] text-[#84dc62] block mb-0.5">
            Paused While Away
          </span>
          Audio was muted and progress auto-saved while the app was inactive. Tap Resume Game when ready.
        </div>
      )}

      <div className="bg-[#1b1612] border-2 border-[#120f0d] p-3 space-y-3">
        <div className="flex items-center justify-between">
          <span className="text-[11px] text-[#f4efe1]">Audio</span>
          <button
            type="button"
            onClick={() => onUpdateAudio({ muted: !audio.muted })}
            className={`pixel-btn min-h-[34px] px-2.5 flex items-center gap-1.5 text-[10px] ${
              audio.muted ? 'text-[#e87a7a]' : 'text-[#84dc62]'
            }`}
          >
            {audio.muted ? (
              <PixelMuteIcon className="w-3.5 h-3.5" />
            ) : (
              <PixelSoundIcon className="w-3.5 h-3.5" />
            )}
            <span>{audio.muted ? 'Muted' : 'On'}</span>
          </button>
        </div>

        {(
          [
            ['Master', 'masterVolume'],
            ['SFX', 'sfxVolume'],
            ['Ambient', 'ambientVolume'],
          ] as const
        ).map(([label, key]) => (
          <label key={key} className="block space-y-1">
            <div className="flex justify-between font-data text-[11px]">
              <span className="text-[#b8aa95]">{label}</span>
              <span className="text-[#f4efe1]">{Math.round(audio[key] * 100)}%</span>
            </div>
            <input
              type="range"
              min={0}
              max={100}
              value={Math.round(audio[key] * 100)}
              onChange={(e) => onUpdateAudio({ [key]: Number(e.target.value) / 100 })}
              className="pixel-range w-full"
            />
          </label>
        ))}
      </div>

      <div className="bg-[#1b1612] border-2 border-[#120f0d] p-3 font-data text-[10px] text-[#c7baa5] space-y-1">
        <div className="text-[10px] font-pixel text-[#e6be53] mb-1">Controls</div>
        <div>Move: WASD / Arrows · Virtual Joystick</div>
        <div>Run: Shift · Run button (needs &ge;20% stamina)</div>
        <div>Jump: Space · Jump button</div>
        <div>Interact: E / Click target · Act button</div>
        <div>Fill Waterskin: F · Fill button near water</div>
        <div>Quick Eat: Q · Hold Food slot to choose food</div>
        <div>Bag: I · Craft: C · Pause: Esc / P · Zoom: + / -</div>
      </div>

      <div className="grid grid-cols-2 gap-2">
        <button
          type="button"
          onClick={onManualSave}
          className="pixel-btn min-h-[44px] flex items-center justify-center gap-1.5 text-[11px]"
        >
          <PixelSaveIcon className="w-4 h-4 text-[#e6be53]" />
          <span>Save Now</span>
        </button>
        <button
          type="button"
          onClick={onResume}
          className="pixel-btn pixel-btn-accent min-h-[44px] text-[11px] font-semibold"
        >
          {wasBackgroundPaused ? 'Resume Game' : 'Resume'}
        </button>
      </div>

      {onExportWorld && (
        <div className="space-y-1.5">
          <button
            type="button"
            disabled={exporting}
            onClick={handleExport}
            className="pixel-btn w-full min-h-[40px] text-[10px] text-[#e6be53] flex items-center justify-center gap-1.5"
          >
            <span>{exporting ? `Exporting (${exportPct}%)...` : 'Export World (.eightworld)'}</span>
          </button>
          {exporting && (
            <div className="w-full h-1.5 bg-[#120f0d] border border-[#3a3028] overflow-hidden">
              <div
                className="h-full bg-[#84dc62] transition-all duration-150"
                style={{ width: `${Math.max(8, exportPct)}%` }}
              />
            </div>
          )}
          {exportStatus && (
            <div
              role="status"
              className={`font-data text-[10px] px-2 py-1 border ${
                exportStatus.ok
                  ? 'bg-[#19261a] border-[#4d8542] text-[#b8f0a4]'
                  : 'bg-[#2a1717] border-[#8c3636] text-[#ffb0b0]'
              }`}
            >
              {exportStatus.message}
            </div>
          )}
        </div>
      )}

      <button
        type="button"
        onClick={onOpenMainMenu}
        className="pixel-btn w-full min-h-[40px] text-[11px] text-[#d6cab5]"
      >
        Main Menu
      </button>
    </ModalShell>
  );
};

// --- 7. DEFEAT / RESPAWN MODAL ---

export const DeathModal: React.FC<{
  cause: string;
  day: number;
  onRespawn: () => void;
}> = ({ cause, day, onRespawn }) => (
  <ModalShell
    title="Collapsed"
    subtitle={`Day ${day}`}
    icon={<PixelFlameIcon className="w-4 h-4 text-[#d94850]" />}
    maxWidthClass="max-w-[360px]"
  >
    <div className="bg-[#1f1314] border-2 border-[#5c1c22] p-3 text-center space-y-1.5">
      <div className="font-data text-[12px] font-semibold text-[#f5b4b8]">
        {cause || 'Overcome by survival hazards'}
      </div>
      <p className="font-data text-[11px] text-[#cbb8b2]">
        Your placed camp, chests, and world progress remain safe.
      </p>
    </div>
    <button
      type="button"
      onClick={onRespawn}
      className="pixel-btn pixel-btn-accent w-full min-h-[44px] text-[12px]"
    >
      Recover &amp; Continue
    </button>
  </ModalShell>
);

// --- 8. SEED PROCESSOR MODAL (V5 Crop-to-Seed Extraction) ---

export const SeedProcessorModal: React.FC<{
  object: PlacedObject;
  inventory: PlayerInventorySnapshot;
  onInsertFromBag: (objId: string, bagSlotIdx: number, qty?: number) => void;
  onTakeSlot: (objId: string, source: 'input' | 'output') => void;
  onRemoveWorkstation: (objId: string) => void;
  onClose: () => void;
}> = ({ object, inventory, onInsertFromBag, onTakeSlot, onRemoveWorkstation, onClose }) => {
  const sp = object.seedProcessor;
  if (!sp) return null;

  const pct =
    sp.processDurationSec > 0
      ? Math.min(100, (sp.processElapsedSec / sp.processDurationSec) * 100)
      : 0;
  const activeRecipe = sp.activeRecipeId ? getRecipeDef(sp.activeRecipeId) : undefined;

  const validCrops = inventory.slots
    .map((slot, idx) => ({ slot, idx }))
    .filter((e): e is { slot: NonNullable<InventorySlot>; idx: number } =>
      Boolean(e.slot && isValidSeedProcessorInput(e.slot.itemId))
    );

  const renderSlot = (label: string, slot: InventorySlot, source: 'input' | 'output') => {
    const def = slot ? getItemDef(slot.itemId) : undefined;
    return (
      <div className="flex flex-col items-center gap-1">
        <span className="text-[9px] text-[#b8aa95] uppercase">{label}</span>
        <button
          type="button"
          disabled={!slot}
          onClick={() => slot && onTakeSlot(object.id, source)}
          className={`pixel-slot w-14 h-14 relative flex items-center justify-center ${
            slot ? 'cursor-pointer border-[#84dc62]' : 'opacity-70'
          }`}
        >
          {slot ? (
            <>
              <img
                src={getItemIconUrl(slot.itemId)}
                alt={def?.name ?? slot.itemId}
                className="w-10 h-10 pixelated"
              />
              <span className="absolute bottom-0.5 right-1 font-data text-[11px] font-bold text-[#fff8ee] drop-shadow-[0_1px_0_#000]">
                {slot.quantity}
              </span>
            </>
          ) : (
            <span className="font-data text-[9px] text-[#6d5f50]">{label}</span>
          )}
        </button>
        <span className="font-data text-[9px] text-[#9e917d]">
          {slot ? 'Tap to take' : 'Empty'}
        </span>
      </div>
    );
  };

  return (
    <ModalShell
      title="Seed Processor"
      subtitle={sp.activeRecipeId ? 'Extracting...' : 'Ready'}
      icon={<PixelSeedIcon className="w-4 h-4 text-[#84dc62]" />}
      onClose={onClose}
      footer={
        <>
          <span className="font-data text-[10px] text-[#9e917d]">
            Converts harvested produce into plantable seeds
          </span>
          <button
            type="button"
            onClick={() => onRemoveWorkstation(object.id)}
            className="pixel-btn min-h-[36px] px-3 text-[10px]"
          >
            Pick Up
          </button>
        </>
      }
    >
      <div className="bg-[#1b1612] border-2 border-[#120f0d] p-3 flex items-center justify-around gap-2">
        {renderSlot('Crop In', sp.inputSlot, 'input')}
        <div className="flex flex-col items-center gap-1.5 w-24">
          <PixelSeedIcon className="w-5 h-5 text-[#84dc62]" />
          <div className="w-full h-2.5 bg-[#0f0c0a] border border-[#070504]">
            <div className="h-full bg-[#6bd054]" style={{ width: `${pct}%` }} />
          </div>
          <span className="font-data text-[9px] text-[#c9bba5] text-center truncate w-full">
            {activeRecipe ? activeRecipe.name : 'Insert Crop'}
          </span>
        </div>
        {renderSlot('Seeds Out', sp.outputSlot, 'output')}
      </div>

      <div>
        <div className="text-[10px] text-[#84dc62] mb-1.5">
          Harvested Crops in Bag
        </div>
        {validCrops.length > 0 ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
            {validCrops.map(({ slot, idx }) => {
              const def = getItemDef(slot.itemId);
              return (
                <div
                  key={`sp_${idx}`}
                  className="bg-[#1b1612] border border-[#2c231c] p-1.5 flex items-center justify-between gap-2"
                >
                  <div className="flex items-center gap-1.5 min-w-0">
                    <img
                      src={getItemIconUrl(slot.itemId)}
                      alt={def?.name ?? slot.itemId}
                      className="w-5 h-5 pixelated shrink-0"
                    />
                    <span className="font-data text-[10px] text-[#f4efe1] truncate">
                      {def?.name ?? slot.itemId} ({slot.quantity})
                    </span>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => onInsertFromBag(object.id, idx, 1)}
                      className="pixel-btn px-2 py-1 text-[9px] text-[#84dc62]"
                    >
                      +1
                    </button>
                    {slot.quantity > 1 && (
                      <button
                        type="button"
                        onClick={() => onInsertFromBag(object.id, idx, slot.quantity)}
                        className="pixel-btn px-2 py-1 text-[9px] text-[#e6be53]"
                      >
                        All
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <p className="font-data text-[10px] text-[#8d7e6c]">
            No fruits, vegetables, or wheat in your bag.
          </p>
        )}
      </div>
    </ModalShell>
  );
};

// --- 9. PROCESSOR MACHINE MODAL (Water Converter & Material Processor) ---

export const ProcessorMachineModal: React.FC<{
  object: PlacedObject;
  inventory: PlayerInventorySnapshot;
  onStartJob: (objId: string, recipeId: string) => void;
  onCollectReady: (objId: string) => void;
  onRemoveWorkstation: (objId: string) => void;
  onClose: () => void;
}> = ({ object, inventory, onStartJob, onCollectReady, onRemoveWorkstation, onClose }) => {
  const [search, setSearch] = useState('');
  const machine = object.machine;
  if (!machine) return null;

  const isWater = object.kind === 'water_converter';
  const title = isWater ? 'Water Converter' : 'Material Processor';
  const recipes = getRecipesForStation(
    isWater ? 'water_converter' : 'material_processor'
  );
  const norm = search.trim().toLowerCase();
  const visible = norm
    ? recipes.filter(
        (r) =>
          r.name.toLowerCase().includes(norm) ||
          r.description.toLowerCase().includes(norm) ||
          r.ingredients.some((i) =>
            (getItemDef(i.itemId)?.name ?? i.itemId).toLowerCase().includes(norm)
          )
      )
    : recipes;

  const activeRecipe = machine.activeJob ? getRecipeDef(machine.activeJob.recipeId) : undefined;
  const pct =
    machine.activeJob && machine.activeJob.durationSec > 0
      ? Math.min(100, (machine.activeJob.elapsedSec / machine.activeJob.durationSec) * 100)
      : 0;
  const readyDef = machine.readySlot ? getItemDef(machine.readySlot.itemId) : undefined;
  const bypDef = machine.byproductSlot ? getItemDef(machine.byproductSlot.itemId) : undefined;

  return (
    <ModalShell
      title={title}
      subtitle={machine.activeJob ? 'Processing' : `${recipes.length} recipes`}
      icon={
        isWater ? (
          <PixelDropIcon className="w-4 h-4 text-[#5ad4ff]" />
        ) : (
          <PixelCraftIcon className="w-4 h-4 text-[#e6be53]" />
        )
      }
      onClose={onClose}
      footer={
        <>
          <span className="font-data text-[10px] text-[#9e917d]">
            {isWater
              ? 'Distills specialized mineral, spring, moon & sun waters'
              : 'Grinds flour, sugar, oils, dusts & refined catalysts'}
          </span>
          <button
            type="button"
            onClick={() => onRemoveWorkstation(object.id)}
            className="pixel-btn min-h-[36px] px-3 text-[10px]"
          >
            Pick Up
          </button>
        </>
      }
    >
      {(machine.activeJob || machine.readySlot) && (
        <div className="bg-[#1b2226] border-2 border-[#355666] p-2.5 flex items-center justify-between gap-3">
          {machine.activeJob && activeRecipe ? (
            <div className="flex-1 min-w-0">
              <div className="flex items-center justify-between font-data text-[11px] text-[#ccefff]">
                <span>Processing {activeRecipe.name}...</span>
                <span>{Math.ceil(machine.activeJob.durationSec - machine.activeJob.elapsedSec)}s</span>
              </div>
              <div className="mt-1.5 h-3 bg-[#100d0a] border border-[#080605] p-0.5">
                <div className="h-full bg-[#5ad4ff]" style={{ width: `${pct}%` }} />
              </div>
            </div>
          ) : machine.readySlot && readyDef ? (
            <>
              <div className="flex items-center gap-2.5">
                <div className="pixel-slot w-11 h-11 flex items-center justify-center relative border-[#6bd054]">
                  <img
                    src={getItemIconUrl(machine.readySlot.itemId)}
                    alt={readyDef.name}
                    className="w-8 h-8 pixelated"
                  />
                  <span className="absolute bottom-0.5 right-1 font-data text-[10px] font-bold text-[#fff8ee]">
                    {machine.readySlot.quantity}
                  </span>
                </div>
                <div>
                  <div className="text-[11px] text-[#84dc62]">Complete!</div>
                  <div className="font-data text-[11px] text-[#f4efe1]">
                    {readyDef.name}
                    {bypDef && machine.byproductSlot
                      ? ` (+${machine.byproductSlot.quantity} ${bypDef.name})`
                      : ''}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => onCollectReady(object.id)}
                className="pixel-btn pixel-btn-accent min-h-[38px] px-3.5 text-[10px]"
              >
                Collect
              </button>
            </>
          ) : null}
        </div>
      )}

      <input
        type="search"
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        placeholder={`Filter ${title.toLowerCase()} recipes...`}
        className="pixel-input w-full px-2.5 py-1.5 text-[11px]"
      />

      <div className="space-y-2">
        {visible.map((recipe) => {
          const hasIng = recipe.ingredients.every(
            (ing) => countItemInSlots(inventory.slots, ing.itemId) >= ing.quantity
          );
          const canStart = !machine.activeJob && !machine.readySlot && hasIng;
          return (
            <div
              key={recipe.id}
              className="bg-[#1b1612] border-2 border-[#120f0d] p-2.5 flex items-center gap-2.5"
            >
              <div className="pixel-slot w-10 h-10 shrink-0 flex items-center justify-center relative">
                <img
                  src={getItemIconUrl(recipe.outputItemId)}
                  alt={recipe.name}
                  className="w-7 h-7 pixelated"
                />
                {recipe.outputQuantity > 1 && (
                  <span className="absolute bottom-0.5 right-1 font-data text-[9px] font-bold text-[#fff8ee]">
                    {recipe.outputQuantity}
                  </span>
                )}
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] text-[#f4efe1] truncate">{recipe.name}</span>
                  <span className="font-data text-[10px] text-[#b8aa95] shrink-0">
                    {recipe.durationSec}s
                  </span>
                </div>
                <p className="font-data text-[10px] text-[#9e917d] truncate">
                  {recipe.description}
                </p>
                <div className="flex flex-wrap gap-x-2 gap-y-0.5 mt-1">
                  {recipe.ingredients.map((ing) => {
                    const have = countItemInSlots(inventory.slots, ing.itemId);
                    const def = getItemDef(ing.itemId);
                    return (
                      <span
                        key={ing.itemId}
                        className={`font-data text-[10px] ${
                          have >= ing.quantity ? 'text-[#84dc62]' : 'text-[#e87a7a]'
                        }`}
                      >
                        {def?.name ?? ing.itemId} {have}/{ing.quantity}
                      </span>
                    );
                  })}
                </div>
              </div>
              <button
                type="button"
                disabled={!canStart}
                onClick={() => onStartJob(object.id, recipe.id)}
                className={`min-h-[36px] px-3 text-[10px] shrink-0 ${
                  canStart
                    ? 'pixel-btn pixel-btn-accent'
                    : 'pixel-btn opacity-40 cursor-not-allowed'
                }`}
              >
                Process
              </button>
            </div>
          );
        })}
      </div>
    </ModalShell>
  );
};

// --- 10. SPELL MAKER MODAL (Multi-Tier Spells & Magical Drinks — NO Spell Books!) ---

export const SpellMakerModal: React.FC<{
  object: PlacedObject;
  inventory: PlayerInventorySnapshot;
  discoveredRecipes: string[];
  onStartJob: (objId: string, recipeId: string) => void;
  onBrewExperimental: (objId: string, ingredientIds: string[]) => void;
  onCollectReady: (objId: string) => void;
  onRemoveWorkstation: (objId: string) => void;
  onClose: () => void;
}> = ({
  object,
  inventory,
  discoveredRecipes,
  onStartJob,
  onBrewExperimental,
  onCollectReady,
  onRemoveWorkstation,
  onClose,
}) => {
  const [tab, setTab] = useState<'known' | 'experiment'>('known');
  const [search, setSearch] = useState('');
  const [tierFilter, setTierFilter] = useState<'all' | '1' | '2' | '3' | 'drink'>('all');
  const [selectedExpIds, setSelectedExpIds] = useState<string[]>([]);

  const machine = object.machine;
  if (!machine) return null;

  const recipes = getRecipesForStation('spell_maker');
  const norm = search.trim().toLowerCase();
  const discoveredSet = new Set(discoveredRecipes);

  const visible = recipes.filter((r) => {
    if (tierFilter === '1' && !r.id.endsWith('_1')) return false;
    if (tierFilter === '2' && !r.id.endsWith('_2')) return false;
    if (tierFilter === '3' && !r.id.endsWith('_3')) return false;
    if (tierFilter === 'drink' && !r.id.startsWith('brew_drink_')) return false;
    if (norm) {
      const hit =
        r.name.toLowerCase().includes(norm) ||
        r.description.toLowerCase().includes(norm) ||
        r.ingredients.some((i) =>
          (getItemDef(i.itemId)?.name ?? i.itemId).toLowerCase().includes(norm)
        );
      if (!hit) return false;
    }
    return true;
  });

  // Deduplicated unique items currently in player's bag for Experimental Cauldron
  const uniqueBagItems: Array<{ itemId: string; name: string; qty: number }> = [];
  const seenBag = new Set<string>();
  for (const s of inventory.slots) {
    if (!s || seenBag.has(s.itemId)) continue;
    seenBag.add(s.itemId);
    const def = getItemDef(s.itemId);
    if (!def) continue;
    uniqueBagItems.push({ itemId: s.itemId, name: def.name, qty: countItemInSlots(inventory.slots, s.itemId) });
  }

  const toggleExpItem = (itemId: string) => {
    setSelectedExpIds((prev) => {
      if (prev.includes(itemId)) return prev.filter((id) => id !== itemId);
      if (prev.length >= 4) return prev;
      return [...prev, itemId];
    });
  };

  const expMatch = selectedExpIds.length >= 2 ? findExperimentalSpellMatch(selectedExpIds) : undefined;
  const activeRecipe = machine.activeJob ? getRecipeDef(machine.activeJob.recipeId) : undefined;
  const pct =
    machine.activeJob && machine.activeJob.durationSec > 0
      ? Math.min(100, (machine.activeJob.elapsedSec / machine.activeJob.durationSec) * 100)
      : 0;
  const readyDef = machine.readySlot ? getItemDef(machine.readySlot.itemId) : undefined;

  return (
    <ModalShell
      title="Spell Maker"
      subtitle="Arcane Cauldron"
      icon={<PixelFlameIcon className="w-4 h-4 text-[#c27eff]" />}
      onClose={onClose}
      maxWidthClass="max-w-[560px]"
      footer={
        <>
          <span className="font-data text-[10px] text-[#9e917d]">
            Brew drinks & Level I–III Spell Elixirs · Drink directly from Bag
          </span>
          <button
            type="button"
            onClick={() => onRemoveWorkstation(object.id)}
            className="pixel-btn min-h-[36px] px-3 text-[10px]"
          >
            Pick Up
          </button>
        </>
      }
    >
      {(machine.activeJob || machine.readySlot) && (
        <div className="bg-[#21152c] border-2 border-[#6a3c9c] p-2.5 flex items-center justify-between gap-3">
          {machine.activeJob && activeRecipe ? (
            <div className="flex-1 min-w-0">
              <div className="flex items-center justify-between font-data text-[11px] text-[#ead4ff]">
                <span>Brewing {activeRecipe.name}...</span>
                <span>{Math.ceil(machine.activeJob.durationSec - machine.activeJob.elapsedSec)}s</span>
              </div>
              <div className="mt-1.5 h-3 bg-[#100a16] border border-[#07040a] p-0.5">
                <div className="h-full bg-[#b96eff]" style={{ width: `${pct}%` }} />
              </div>
            </div>
          ) : machine.readySlot && readyDef ? (
            <>
              <div className="flex items-center gap-2.5">
                <div className="pixel-slot w-11 h-11 flex items-center justify-center relative border-[#b96eff]">
                  <img
                    src={getItemIconUrl(machine.readySlot.itemId)}
                    alt={readyDef.name}
                    className="w-8 h-8 pixelated"
                  />
                  <span className="absolute bottom-0.5 right-1 font-data text-[10px] font-bold text-[#fff8ee]">
                    {machine.readySlot.quantity}
                  </span>
                </div>
                <div>
                  <div className="text-[11px] text-[#d7a6ff]">Elixir Ready!</div>
                  <div className="font-data text-[11px] text-[#f4efe1]">{readyDef.name}</div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => onCollectReady(object.id)}
                className="pixel-btn pixel-btn-accent min-h-[38px] px-3.5 text-[10px]"
              >
                Collect
              </button>
            </>
          ) : null}
        </div>
      )}

      <div className="flex items-center gap-1.5">
        <button
          type="button"
          onClick={() => setTab('known')}
          className={`pixel-btn px-3 py-1.5 text-[10px] ${
            tab === 'known' ? 'pixel-btn-accent' : 'text-[#b8aa95]'
          }`}
        >
          Spell &amp; Drink Formulas
        </button>
        <button
          type="button"
          onClick={() => setTab('experiment')}
          className={`pixel-btn px-3 py-1.5 text-[10px] ${
            tab === 'experiment' ? 'pixel-btn-accent' : 'text-[#b8aa95]'
          }`}
        >
          Experimental Cauldron
        </button>
      </div>

      {tab === 'known' ? (
        <>
          <div className="flex flex-wrap items-center gap-1.5">
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search spells, drinks or essences..."
              className="pixel-input flex-1 min-w-[140px] px-2.5 py-1.5 text-[11px]"
            />
            <div className="flex gap-1">
              {(
                [
                  ['all', 'All'],
                  ['1', 'Lv I'],
                  ['2', 'Lv II'],
                  ['3', 'Lv III'],
                  ['drink', 'Drinks'],
                ] as const
              ).map(([id, lbl]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setTierFilter(id)}
                  className={`pixel-btn px-2 py-1 text-[9px] font-data ${
                    tierFilter === id ? 'pixel-btn-accent' : 'text-[#b8aa95]'
                  }`}
                >
                  {lbl}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-2">
            {visible.map((recipe) => {
              const hasIng = recipe.ingredients.every(
                (ing) => countItemInSlots(inventory.slots, ing.itemId) >= ing.quantity
              );
              const canBrew = !machine.activeJob && !machine.readySlot && hasIng;
              const isDisc = discoveredSet.has(recipe.id);
              return (
                <div
                  key={recipe.id}
                  className="bg-[#1b1612] border-2 border-[#120f0d] p-2.5 flex items-center gap-2.5"
                >
                  <div className="pixel-slot w-10 h-10 shrink-0 flex items-center justify-center">
                    <img
                      src={getItemIconUrl(recipe.outputItemId)}
                      alt={recipe.name}
                      className="w-7 h-7 pixelated"
                    />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <span className="text-[11px] text-[#f4efe1] truncate">{recipe.name}</span>
                      {isDisc && (
                        <span className="font-data text-[8px] px-1 bg-[#291a3d] text-[#d7a6ff] border border-[#6a3c9c]">
                          Discovered
                        </span>
                      )}
                    </div>
                    <p className="font-data text-[10px] text-[#a99b86] leading-snug">
                      {recipe.description}
                    </p>
                    <div className="flex flex-wrap gap-x-2 gap-y-0.5 mt-1">
                      {recipe.ingredients.map((ing) => {
                        const have = countItemInSlots(inventory.slots, ing.itemId);
                        const def = getItemDef(ing.itemId);
                        return (
                          <span
                            key={ing.itemId}
                            className={`font-data text-[10px] ${
                              have >= ing.quantity ? 'text-[#84dc62]' : 'text-[#e87a7a]'
                            }`}
                          >
                            {def?.name ?? ing.itemId} {have}/{ing.quantity}
                          </span>
                        );
                      })}
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={!canBrew}
                    onClick={() => onStartJob(object.id, recipe.id)}
                    className={`min-h-[36px] px-3 text-[10px] shrink-0 ${
                      canBrew
                        ? 'pixel-btn pixel-btn-accent'
                        : 'pixel-btn opacity-40 cursor-not-allowed'
                    }`}
                  >
                    Brew
                  </button>
                </div>
              );
            })}
          </div>
        </>
      ) : (
        <div className="space-y-3">
          <div className="bg-[#1b1521] border-2 border-[#4e316e] p-2.5 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-[10px] text-[#d7a6ff]">
                Combine 2–4 Ingredients ({selectedExpIds.length}/4)
              </span>
              {selectedExpIds.length > 0 && (
                <button
                  type="button"
                  onClick={() => setSelectedExpIds([])}
                  className="font-data text-[10px] text-[#b8aa95] underline"
                >
                  Clear
                </button>
              )}
            </div>
            <div className="flex flex-wrap gap-1.5 min-h-[42px] items-center">
              {selectedExpIds.length === 0 ? (
                <span className="font-data text-[10px] text-[#8d7e6c]">
                  Tap a water base + mystical herbs/crystals below to experiment.
                </span>
              ) : (
                selectedExpIds.map((id) => {
                  const def = getItemDef(id);
                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() => toggleExpItem(id)}
                      className="pixel-btn px-2 py-1 flex items-center gap-1 font-data text-[10px] border-[#b96eff]"
                    >
                      <img src={getItemIconUrl(id)} alt="" className="w-4 h-4 pixelated" />
                      <span>{def?.name ?? id}</span>
                      <span className="text-[#e87a7a]">×</span>
                    </button>
                  );
                })
              )}
            </div>
            <div className="flex items-center justify-between gap-2 pt-1 border-t border-[#34224a]">
              <span className="font-data text-[10px] text-[#c7b5df]">
                {expMatch
                  ? `Harmonizes into: ${expMatch.name}`
                  : selectedExpIds.length >= 2
                    ? 'Unknown combination — try another pairing'
                    : 'Select at least 2 ingredients'}
              </span>
              <button
                type="button"
                disabled={selectedExpIds.length < 2 || Boolean(machine.activeJob || machine.readySlot)}
                onClick={() => {
                  onBrewExperimental(object.id, selectedExpIds);
                  setSelectedExpIds([]);
                }}
                className={`min-h-[34px] px-3 text-[10px] ${
                  selectedExpIds.length >= 2 && !machine.activeJob && !machine.readySlot
                    ? 'pixel-btn pixel-btn-accent'
                    : 'pixel-btn opacity-40 cursor-not-allowed'
                }`}
              >
                Brew Experiment
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
            {uniqueBagItems.map((it) => {
              const chosen = selectedExpIds.includes(it.itemId);
              return (
                <button
                  key={it.itemId}
                  type="button"
                  onClick={() => toggleExpItem(it.itemId)}
                  className={`pixel-btn p-1.5 flex items-center gap-1.5 text-left ${
                    chosen ? 'pixel-slot-selected border-[#b96eff]' : ''
                  }`}
                >
                  <img
                    src={getItemIconUrl(it.itemId)}
                    alt={it.name}
                    className="w-5 h-5 pixelated shrink-0"
                  />
                  <span className="font-data text-[10px] text-[#f4efe1] truncate flex-1">
                    {it.name}
                  </span>
                  <span className="font-data text-[9px] text-[#b8aa95]">×{it.qty}</span>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </ModalShell>
  );
};

// --- 11. RESPAWN SHRINE MODAL ---

export const RespawnShrineModal: React.FC<{
  object: PlacedObject;
  respawnPoint: { tileX: number; tileY: number; label: string } | null;
  onActivateShrine: (objId: string) => void;
  onRemoveWorkstation: (objId: string) => void;
  onClose: () => void;
}> = ({ object, respawnPoint, onActivateShrine, onRemoveWorkstation, onClose }) => {
  const isNearActive =
    respawnPoint !== null &&
    Math.hypot(respawnPoint.tileX - object.tileX, respawnPoint.tileY - object.tileY) <= 2.5;

  return (
    <ModalShell
      title="Respawn Shrine"
      subtitle={isNearActive ? 'Active Anchor' : 'Unbound'}
      icon={<PixelFlameIcon className={`w-4 h-4 ${isNearActive ? 'text-[#4ff0d8]' : 'text-[#8c92a4]'}`} />}
      onClose={onClose}
      maxWidthClass="max-w-[380px]"
      footer={
        <>
          <span className="font-data text-[10px] text-[#9e917d]">
            Location ({Math.floor(object.tileX)}, {Math.floor(object.tileY)})
          </span>
          <button
            type="button"
            onClick={() => onRemoveWorkstation(object.id)}
            className="pixel-btn min-h-[36px] px-3 text-[10px]"
          >
            Pick Up Shrine
          </button>
        </>
      }
    >
      <div className="bg-[#151e1e] border-2 border-[#2a4f4c] p-3 text-center space-y-2">
        <img
          src={getItemIconUrl('respawn_shrine')}
          alt="Respawn Shrine"
          className="w-12 h-12 pixelated mx-auto"
        />
        <p className="font-data text-[11px] text-[#d9efec]">
          {isNearActive
            ? 'This shrine is currently bound as your respawn point. If you collapse, you will recover safely beside it.'
            : 'Bind this shrine to make it your safe respawn anchor across the world.'}
        </p>
      </div>
      <button
        type="button"
        onClick={() => onActivateShrine(object.id)}
        className="pixel-btn pixel-btn-accent w-full min-h-[42px] text-[11px]"
      >
        {isNearActive ? 'Re-Bind Respawn Point' : 'Set as Respawn Point'}
      </button>
    </ModalShell>
  );
};

// --- 12. SIMPLE PLACED OBJECT MODAL (Lanterns, Fences, Sprinklers, Decor) ---

export const SimplePlacedObjectModal: React.FC<{
  object: PlacedObject;
  onCustomizeLight?: (objId: string) => void;
  onRemoveWorkstation: (objId: string) => void;
  onClose: () => void;
}> = ({ object, onCustomizeLight, onRemoveWorkstation, onClose }) => {
  const itemId = object.itemId ?? object.kind;
  const def = getItemDef(itemId);
  const hasLight = object.kind === 'lantern' || Boolean(object.lightConfig);

  return (
    <ModalShell
      title={def?.name ?? object.kind}
      subtitle={`Tile (${Math.floor(object.tileX)}, ${Math.floor(object.tileY)})`}
      icon={<PixelCraftIcon className="w-4 h-4 text-[#e6be53]" />}
      onClose={onClose}
      maxWidthClass="max-w-[380px]"
    >
      <div className="bg-[#1b1612] border-2 border-[#120f0d] p-3 flex items-center gap-3">
        <div className="pixel-slot w-12 h-12 flex items-center justify-center shrink-0">
          <img
            src={getItemIconUrl(def?.id ?? 'wood')}
            alt={def?.name ?? object.kind}
            className="w-9 h-9 pixelated"
          />
        </div>
        <div className="min-w-0 flex-1 space-y-1">
          <p className="font-data text-[11px] text-[#d6cab5] leading-snug">
            {def?.description ?? 'Placed camp structure.'}
          </p>
          {(def?.lanternSpec || object.lightConfig) && (
            <div className="font-data text-[10px] text-[#f5cf6b]">
              Light radius: {(object.lightConfig?.radiusTiles ?? def?.lanternSpec?.radiusTiles ?? 6).toFixed(1)} tiles ·{' '}
              {object.lightConfig?.enabled === false ? 'Off' : 'Illuminated'}
            </div>
          )}
          {object.kind === 'sprinkler' && (
            <div className="font-data text-[10px] text-[#7ed9f5]">
              Automatically hydrates surrounding farm tiles at dawn.
            </div>
          )}
        </div>
      </div>
      <div className="flex flex-wrap justify-end gap-2">
        {hasLight && onCustomizeLight && (
          <button
            type="button"
            onClick={() => onCustomizeLight(object.id)}
            className="pixel-btn pixel-btn-warm min-h-[38px] px-3 text-[10px]"
          >
            Customize Light
          </button>
        )}
        <button
          type="button"
          onClick={onClose}
          className="pixel-btn min-h-[38px] px-3 text-[10px]"
        >
          Close
        </button>
        <button
          type="button"
          onClick={() => onRemoveWorkstation(object.id)}
          className="pixel-btn pixel-btn-accent min-h-[38px] px-3.5 text-[10px]"
        >
          Pick Up
        </button>
      </div>
    </ModalShell>
  );
};
