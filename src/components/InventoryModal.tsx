import React, { useState } from 'react';
import { getItemIconUrl } from '../game/assets/ItemIconBuilder';
import {
  getItemDef,
  ItemSubCategory,
} from '../game/data/ItemRegistry';
import { InventorySlot, PlayerInventorySnapshot } from '../game/systems/InventorySystem';
import { PixelBagIcon, PixelCloseIcon } from './PixelIcons';

interface InventoryModalProps {
  inventory: PlayerInventorySnapshot;
  isHungerFull?: boolean;
  onClose: () => void;
  onConsume: (slotIndex: number) => void;
  onEquip: (slotIndex: number, target: 'mainHand' | 'offHand') => void;
  onUnequip: (target: 'mainHand' | 'offHand') => void;
  onMove: (srcIdx: number, dstIdx: number) => void;
  onSplit: (slotIndex: number) => void;
  onDrop: (slotIndex: number) => void;
  onPlaceWorkstation: (itemId: string) => void;
}

type BagFilterKey =
  | 'all'
  | 'produce'
  | 'seeds'
  | 'consumables'
  | 'magic'
  | 'resources'
  | 'tools'
  | 'building';

const BAG_FILTER_TABS: ReadonlyArray<{ id: BagFilterKey; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'produce', label: 'Crops' },
  { id: 'seeds', label: 'Seeds' },
  { id: 'consumables', label: 'Food & Drink' },
  { id: 'magic', label: 'Spells & Brews' },
  { id: 'resources', label: 'Ores & Mats' },
  { id: 'tools', label: 'Tools' },
  { id: 'building', label: 'Build & Decor' },
];

function matchesBagFilter(sub: ItemSubCategory | undefined, cat: string, filter: BagFilterKey): boolean {
  if (filter === 'all') return true;
  switch (filter) {
    case 'produce':
      return sub === 'fruits' || sub === 'vegetables';
    case 'seeds':
      return sub === 'seeds' || cat === 'seed';
    case 'consumables':
      return sub === 'raw_food' || sub === 'cooked_food' || sub === 'drinks' || cat === 'food' || cat === 'drink';
    case 'magic':
      return sub === 'magical_drinks' || sub === 'magical_ingredients' || sub === 'spell_ingredients';
    case 'resources':
      return (
        sub === 'ores_metals' ||
        sub === 'stone_minerals' ||
        sub === 'wood_products' ||
        sub === 'crafting_materials' ||
        sub === 'processing_materials' ||
        sub === 'collectibles' ||
        sub === 'special_resources'
      );
    case 'tools':
      return sub === 'tools' || sub === 'farming_equipment' || cat === 'tool';
    case 'building':
      return (
        sub === 'workstations' ||
        sub === 'lighting_objects' ||
        sub === 'fences' ||
        sub === 'decorative_objects' ||
        sub === 'roads_tiles' ||
        cat === 'tile' ||
        cat === 'workstation' ||
        cat === 'decor'
      );
  }
}

const RARITY_COLOR: Record<string, string> = {
  common: 'text-[#b8aa95]',
  uncommon: 'text-[#84dc62]',
  rare: 'text-[#6bd0e8]',
  epic: 'text-[#c98bff]',
  legendary: 'text-[#f5c451]',
};

export const InventoryModal: React.FC<InventoryModalProps> = ({
  inventory,
  isHungerFull = false,
  onClose,
  onConsume,
  onEquip,
  onUnequip,
  onMove,
  onSplit,
  onDrop,
  onPlaceWorkstation,
}) => {
  const [selectedIdx, setSelectedIdx] = useState<number | null>(null);
  const [moveFromIdx, setMoveFromIdx] = useState<number | null>(null);
  const [dragIdx, setDragIdx] = useState<number | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [filterTab, setFilterTab] = useState<BagFilterKey>('all');

  const selectedSlot: InventorySlot =
    selectedIdx !== null ? inventory.slots[selectedIdx] ?? null : null;
  const selectedDef = selectedSlot ? getItemDef(selectedSlot.itemId) : undefined;
  const usedCount = inventory.slots.filter((s) => s !== null).length;

  const qNorm = searchQuery.trim().toLowerCase();
  const isFiltering = qNorm.length > 0 || filterTab !== 'all';

  const slotMatchesFilter = (slot: InventorySlot): boolean => {
    if (!isFiltering) return true;
    if (!slot) return false;
    const def = getItemDef(slot.itemId);
    if (!def) return false;
    if (!matchesBagFilter(def.subCategory, def.category, filterTab)) return false;
    if (
      qNorm.length > 0 &&
      !def.name.toLowerCase().includes(qNorm) &&
      !def.id.toLowerCase().includes(qNorm) &&
      !def.description.toLowerCase().includes(qNorm)
    ) {
      return false;
    }
    return true;
  };

  const handleSlotClick = (idx: number) => {
    if (moveFromIdx !== null) {
      if (moveFromIdx !== idx) {
        onMove(moveFromIdx, idx);
        setSelectedIdx(idx);
      }
      setMoveFromIdx(null);
      return;
    }
    setSelectedIdx(idx);
  };

  return (
    <div
      className="pointer-events-auto fixed inset-0 z-30 flex items-center justify-center bg-[#0e0c0a]/72 p-2 sm:p-4"
      onClick={onClose}
    >
      <div
        className="pixel-panel w-full max-w-[540px] max-h-[92dvh] flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label="Inventory"
      >
        {/* Header */}
        <div className="flex items-center justify-between px-3 py-2.5 border-b-2 border-[#120f0d] bg-[#2e2620]">
          <div className="flex items-center gap-2">
            <PixelBagIcon className="w-4 h-4 text-[#e6be53]" />
            <h2 className="text-[13px] tracking-wider text-[#f4efe1]">Inventory</h2>
            <span className="font-data text-[11px] text-[#b8aa95]">
              {usedCount}/{inventory.slots.length}
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close inventory"
            className="pixel-btn w-9 h-9 flex items-center justify-center"
          >
            <PixelCloseIcon className="w-4 h-4" />
          </button>
        </div>

        <div className="pixel-scroll p-3 space-y-2.5">
          {/* Equipment Bar: Main Hand & Off Hand */}
          <div className="grid grid-cols-2 gap-2">
            {(['mainHand', 'offHand'] as const).map((hand) => {
              const eq = inventory.equipment[hand];
              const def = eq ? getItemDef(eq.itemId) : undefined;
              const label = hand === 'mainHand' ? 'Main Hand' : 'Off Hand';
              const hint = hand === 'mainHand' ? 'Tool / Sickle / Seeds' : 'Waterskin / Detector';
              return (
                <div
                  key={hand}
                  className="bg-[#1e1814] border-2 border-[#120f0d] p-2 flex items-center gap-2.5"
                >
                  <div className="pixel-slot w-11 h-11 shrink-0 flex items-center justify-center relative">
                    {eq ? (
                      <>
                        <img
                          src={getItemIconUrl(eq.itemId)}
                          alt={def?.name ?? eq.itemId}
                          className="w-8 h-8 pixelated pointer-events-none"
                        />
                        {eq.quantity > 1 && (
                          <span className="absolute bottom-0.5 right-1 font-data text-[10px] font-bold text-[#fff8ee] drop-shadow-[0_1px_0_#000]">
                            {eq.quantity}
                          </span>
                        )}
                      </>
                    ) : (
                      <span className="font-data text-[9px] text-[#6d5f50] uppercase">
                        {hand === 'mainHand' ? 'Tool' : 'Off'}
                      </span>
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="text-[10px] text-[#b8aa95]">{label}</div>
                    <div className="font-data text-[11px] font-semibold text-[#f4efe1] truncate">
                      {def ? def.name : hint}
                    </div>
                  </div>
                  {eq && (
                    <button
                      type="button"
                      onClick={() => onUnequip(hand)}
                      className="pixel-btn px-2 py-1 text-[9px] shrink-0"
                    >
                      Take
                    </button>
                  )}
                </div>
              );
            })}
          </div>

          {/* Search & Category Filter */}
          <div className="space-y-1.5">
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search items in bag..."
              aria-label="Search inventory items"
              className="w-full bg-[#15110e] border-2 border-[#0b0907] px-2.5 py-1.5 font-data text-[11px] text-[#f4efe1] placeholder:text-[#7a6c5c] focus:outline-none focus:border-[#84dc62]"
            />
            <div className="flex flex-wrap gap-1">
              {BAG_FILTER_TABS.map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setFilterTab(tab.id)}
                  className={`pixel-btn px-2 py-1 text-[9px] ${
                    filterTab === tab.id ? 'pixel-btn-accent' : 'opacity-80'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          {moveFromIdx !== null && (
            <div className="bg-[#1e2d1b] border-2 border-[#469c38] px-2.5 py-1.5 flex items-center justify-between text-[11px] font-data text-[#c9f5be]">
              <span>Tap any slot to move, merge (max 64), or swap.</span>
              <button
                type="button"
                onClick={() => setMoveFromIdx(null)}
                className="underline ml-2 cursor-pointer"
              >
                Cancel
              </button>
            </div>
          )}

          {/* 24-Slot Backpack Grid (6 cols) */}
          <div className="grid grid-cols-6 gap-1.5">
            {inventory.slots.map((slot, idx) => {
              const def = slot ? getItemDef(slot.itemId) : undefined;
              const isSelected = selectedIdx === idx;
              const isMoving = moveFromIdx === idx;
              const matched = slotMatchesFilter(slot);
              return (
                <button
                  key={idx}
                  type="button"
                  draggable={slot !== null}
                  onDragStart={(e) => {
                    if (!slot) return;
                    setDragIdx(idx);
                    e.dataTransfer.setData('text/plain', String(idx));
                  }}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={(e) => {
                    e.preventDefault();
                    const src = dragIdx ?? Number(e.dataTransfer.getData('text/plain'));
                    setDragIdx(null);
                    if (Number.isInteger(src) && src !== idx) {
                      onMove(src, idx);
                      setSelectedIdx(idx);
                    }
                  }}
                  onDragEnd={() => setDragIdx(null)}
                  onClick={() => handleSlotClick(idx)}
                  aria-label={def ? `${def.name} x${slot?.quantity}` : `Empty slot ${idx + 1}`}
                  className={`pixel-slot aspect-square min-h-[46px] relative flex items-center justify-center cursor-pointer transition-opacity ${
                    isMoving
                      ? 'pixel-slot-move'
                      : isSelected
                        ? 'pixel-slot-selected'
                        : ''
                  } ${!matched ? 'opacity-25' : ''}`}
                >
                  {slot && (
                    <>
                      <img
                        src={getItemIconUrl(slot.itemId)}
                        alt={def?.name ?? slot.itemId}
                        className="w-8 h-8 sm:w-9 sm:h-9 pixelated pointer-events-none"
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
            })}
          </div>

          {/* Selected Item Detail & Action Drawer */}
          <div className="bg-[#1b1612] border-2 border-[#120f0d] p-2.5 min-h-[104px]">
            {selectedSlot && selectedDef && selectedIdx !== null ? (
              <div className="space-y-2">
                <div className="flex items-start gap-2.5">
                  <div className="pixel-slot w-11 h-11 shrink-0 flex items-center justify-center">
                    <img
                      src={getItemIconUrl(selectedSlot.itemId)}
                      alt={selectedDef.name}
                      className="w-8 h-8 pixelated"
                    />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="text-[12px] text-[#f4efe1] truncate">
                        {selectedDef.name}
                      </span>
                      <span className="font-data text-[11px] text-[#e6be53] shrink-0">
                        {selectedSlot.quantity}/{selectedDef.maxStack}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 font-data text-[9px] mt-0.5">
                      {selectedDef.rarity && (
                        <span className={`uppercase ${RARITY_COLOR[selectedDef.rarity] ?? 'text-[#b8aa95]'}`}>
                          {selectedDef.rarity}
                        </span>
                      )}
                      {selectedDef.source && (
                        <span className="text-[#8e8070]">· {selectedDef.source}</span>
                      )}
                    </div>
                    <p className="font-data text-[11px] text-[#b8aa95] leading-snug mt-0.5">
                      {selectedDef.description}
                    </p>
                    {selectedDef.consume && (
                      <p className="font-data text-[10px] text-[#84dc62] mt-1">
                        {[
                          selectedDef.consume.hunger && `+${selectedDef.consume.hunger} Food`,
                          selectedDef.consume.thirst && `+${selectedDef.consume.thirst} Water`,
                          selectedDef.consume.stamina && `+${selectedDef.consume.stamina} Stamina`,
                          selectedDef.consume.health && `+${selectedDef.consume.health} Health`,
                          selectedDef.consume.temperature &&
                            `${selectedDef.consume.temperature > 0 ? '+' : ''}${selectedDef.consume.temperature} Temp`,
                          ...(selectedDef.consume.effects?.map(
                            (e) => `${e.effectId.replace('_', ' ')} Lv${e.level} (${e.durationSec}s)`
                          ) ?? []),
                        ]
                          .filter(Boolean)
                          .join(' · ')}
                      </p>
                    )}
                    {selectedDef.fuelBurnSec && (
                      <p className="font-data text-[10px] text-[#f09d4d] mt-0.5">
                        Fuel burn: {selectedDef.fuelBurnSec}s
                      </p>
                    )}
                  </div>
                </div>

                <div className="flex flex-wrap gap-1.5 pt-1">
                  {selectedDef.consume && (() => {
                    const isDrinkOrBuff =
                      selectedDef.category === 'drink' ||
                      Boolean(selectedDef.consume.effects && selectedDef.consume.effects.length > 0);
                    const blockedByFull =
                      !isDrinkOrBuff && (selectedDef.consume.hunger ?? 0) > 0 && isHungerFull;
                    const label =
                      selectedDef.subCategory === 'magical_drinks' && selectedDef.consume.effects?.length
                        ? 'Use / Drink'
                        : selectedDef.category === 'drink'
                          ? 'Drink'
                          : blockedByFull
                            ? 'Hunger Full'
                            : 'Eat';
                    return (
                      <button
                        type="button"
                        onClick={() => onConsume(selectedIdx)}
                        className={`min-h-[36px] px-3 text-[10px] ${
                          blockedByFull
                            ? 'pixel-btn opacity-65 text-[#ffbe78]'
                            : 'pixel-btn pixel-btn-accent'
                        }`}
                      >
                        {label}
                      </button>
                    );
                  })()}
                  {(selectedDef.toolType || selectedDef.category === 'seed') && (
                    <button
                      type="button"
                      onClick={() => onEquip(selectedIdx, 'mainHand')}
                      className="pixel-btn pixel-btn-accent min-h-[36px] px-3 text-[10px]"
                    >
                      {selectedDef.category === 'seed' ? 'Hold Seeds' : 'Equip'}
                    </button>
                  )}
                  {(selectedDef.category === 'drink' ||
                    selectedDef.category === 'container' ||
                    Boolean(selectedDef.toolType)) && (
                    <button
                      type="button"
                      onClick={() => onEquip(selectedIdx, 'offHand')}
                      className="pixel-btn min-h-[36px] px-2.5 text-[10px]"
                    >
                      Off-Hand
                    </button>
                  )}
                  {(selectedDef.workstationKind || selectedDef.tileSpec) && (
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onPlaceWorkstation(selectedSlot.itemId);
                      }}
                      className="pixel-btn pixel-btn-warm min-h-[36px] px-3 text-[10px]"
                    >
                      {selectedDef.tileSpec ? 'Lay Tile' : 'Place'}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setMoveFromIdx(selectedIdx)}
                    className="pixel-btn min-h-[36px] px-2.5 text-[10px]"
                  >
                    Move
                  </button>
                  {selectedSlot.quantity >= 2 && (
                    <button
                      type="button"
                      onClick={() => onSplit(selectedIdx)}
                      className="pixel-btn min-h-[36px] px-2.5 text-[10px]"
                    >
                      Split
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      onDrop(selectedIdx);
                      setSelectedIdx(null);
                    }}
                    className="pixel-btn pixel-btn-danger min-h-[36px] px-2.5 text-[10px] ml-auto"
                  >
                    Drop
                  </button>
                </div>
              </div>
            ) : (
              <div className="h-full flex items-center justify-center font-data text-[11px] text-[#8d7e6c] text-center py-4">
                Select an item to use, equip, place, split, or drop. Drag slots on desktop or tap Move on mobile.
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
