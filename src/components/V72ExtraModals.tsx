import React, { useState } from 'react';
import { getItemIconUrl } from '../game/assets/ItemIconBuilder';
import { getItemDef } from '../game/data/ItemRegistry';
import type { LightCustomizerTarget } from '../game/engine/EightScene';
import {
  MAGICAL_LIGHT_PALETTES,
  type MagicalLightAnimation,
  type MagicalLightConfig,
} from '../game/lighting/MagicalLightSystem';
import type {
  InventorySlot,
  PlayerInventorySnapshot,
} from '../game/systems/InventorySystem';
import { PixelChestIcon, PixelCloseIcon, PixelCraftIcon, PixelFlameIcon } from './PixelIcons';

// --- 1. BUILT BUILDING VAULT & INTERIOR FURNITURE STORAGE MODAL ---

export const BuiltStorageModal: React.FC<{
  buildingId: string;
  furnitureId: string | null;
  title: string;
  slots: InventorySlot[];
  inventory: PlayerInventorySnapshot;
  onMoveOrMerge: (
    buildingId: string,
    furnitureId: string | null,
    srcArea: 'bag' | 'storage',
    srcIdx: number,
    dstArea: 'bag' | 'storage',
    dstIdx: number
  ) => void;
  onQuickTransfer: (
    buildingId: string,
    furnitureId: string | null,
    srcArea: 'bag' | 'storage',
    srcIdx: number
  ) => void;
  onSplit: (
    buildingId: string,
    furnitureId: string | null,
    area: 'bag' | 'storage',
    idx: number
  ) => void;
  onPickUpFurniture?: () => void;
  onClose: () => void;
}> = ({
  buildingId,
  furnitureId,
  title,
  slots,
  inventory,
  onMoveOrMerge,
  onQuickTransfer,
  onSplit,
  onPickUpFurniture,
  onClose,
}) => {
  const [selected, setSelected] = useState<{ area: 'bag' | 'storage'; idx: number } | null>(null);
  const [moveFrom, setMoveFrom] = useState<{ area: 'bag' | 'storage'; idx: number } | null>(null);

  const usedCount = slots.filter((s) => s !== null).length;
  const selSlot = selected
    ? selected.area === 'bag'
      ? inventory.slots[selected.idx]
      : slots[selected.idx]
    : null;
  const selDef = selSlot ? getItemDef(selSlot.itemId) : undefined;

  const clickSlot = (area: 'bag' | 'storage', idx: number) => {
    const clicked = area === 'bag' ? inventory.slots[idx] : slots[idx];
    if (moveFrom) {
      if (moveFrom.area === area && moveFrom.idx === idx) {
        setMoveFrom(null);
        return;
      }
      onMoveOrMerge(buildingId, furnitureId, moveFrom.area, moveFrom.idx, area, idx);
      setMoveFrom(null);
      setSelected({ area, idx });
      return;
    }
    if (selected && selected.area === area && selected.idx === idx && clicked) {
      onQuickTransfer(buildingId, furnitureId, area, idx);
      setSelected(null);
      return;
    }
    setSelected({ area, idx });
  };

  const renderSlot = (area: 'bag' | 'storage', slot: InventorySlot, idx: number) => {
    const def = slot ? getItemDef(slot.itemId) : undefined;
    const isSel = selected?.area === area && selected.idx === idx;
    const isMov = moveFrom?.area === area && moveFrom.idx === idx;
    return (
      <button
        key={`${area}-${idx}`}
        type="button"
        draggable={Boolean(slot)}
        onDragStart={(e) => {
          if (!slot) return;
          e.dataTransfer.setData('text/plain', JSON.stringify({ area, idx }));
        }}
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
          try {
            const raw = JSON.parse(e.dataTransfer.getData('text/plain'));
            if (raw && (raw.area === 'bag' || raw.area === 'storage')) {
              onMoveOrMerge(buildingId, furnitureId, raw.area, Number(raw.idx), area, idx);
              setMoveFrom(null);
            }
          } catch {
            // ignore
          }
        }}
        onDoubleClick={() => {
          if (slot) onQuickTransfer(buildingId, furnitureId, area, idx);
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
    <div
      className="pointer-events-auto fixed inset-0 z-30 flex items-center justify-center bg-[#0e0c0a]/76 p-2 sm:p-4"
      onClick={onClose}
    >
      <div
        className="pixel-panel w-full max-w-[560px] max-h-[92dvh] flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label={title}
      >
        <div className="px-3.5 py-2.5 border-b-2 border-[#120f0d] bg-[#2e2620] flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <PixelChestIcon className="w-4 h-4 text-[#e6be53] shrink-0" />
            <div className="min-w-0">
              <h2 className="text-[12px] tracking-wider text-[#f4efe1] truncate">{title}</h2>
              <p className="font-data text-[10px] text-[#b8aa95]">
                {usedCount}/{slots.length} slots used
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={`Close ${title}`}
            className="pixel-btn w-9 h-9 flex items-center justify-center shrink-0"
          >
            <PixelCloseIcon className="w-4 h-4" />
          </button>
        </div>

        <div className="pixel-scroll p-3 space-y-3">
          {moveFrom && (
            <div className="bg-[#1e2d1b] border-2 border-[#469c38] px-2.5 py-1.5 flex items-center justify-between text-[11px] font-data text-[#c9f5be]">
              <span>Tap any storage or bag slot to move, merge, or swap.</span>
              <button
                type="button"
                onClick={() => setMoveFrom(null)}
                className="underline ml-2 cursor-pointer"
              >
                Cancel
              </button>
            </div>
          )}

          <div>
            <div className="text-[10px] text-[#e6be53] mb-1.5 tracking-wide">
              Storage ({usedCount}/{slots.length})
            </div>
            <div className="grid grid-cols-4 sm:grid-cols-8 gap-1.5 max-h-[210px] overflow-y-auto pixel-scroll">
              {slots.map((slot, idx) => renderSlot('storage', slot, idx))}
            </div>
          </div>

          <div className="bg-[#1b1612] border-2 border-[#120f0d] px-2.5 py-2 flex flex-wrap items-center justify-between gap-2 min-h-[46px]">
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
                    onClick={() =>
                      onQuickTransfer(buildingId, furnitureId, selected.area, selected.idx)
                    }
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
                      onClick={() =>
                        onSplit(buildingId, furnitureId, selected.area, selected.idx)
                      }
                      className="pixel-btn min-h-[34px] px-2.5 text-[10px]"
                    >
                      Split
                    </button>
                  )}
                </div>
              </>
            ) : (
              <span className="font-data text-[10px] text-[#8d7e6c]">
                Tap a slot to transfer or split. Double-click for quick move.
              </span>
            )}
          </div>

          <div>
            <div className="text-[10px] text-[#b8aa95] mb-1.5 tracking-wide">
              Your Bag ({inventory.slots.filter((s) => s !== null).length}/24)
            </div>
            <div className="grid grid-cols-6 sm:grid-cols-8 gap-1.5">
              {inventory.slots.map((slot, idx) => renderSlot('bag', slot, idx))}
            </div>
          </div>
        </div>

        <div className="px-3 py-2 border-t-2 border-[#120f0d] bg-[#221c18] flex items-center justify-between gap-2">
          <span className="font-data text-[10px] text-[#9e917d]">
            {furnitureId ? 'Furniture Storage' : 'Building Built-In Vault'}
          </span>
          <div className="flex items-center gap-2">
            {furnitureId && onPickUpFurniture && (
              <button
                type="button"
                onClick={onPickUpFurniture}
                className="pixel-btn min-h-[36px] px-3 text-[10px] text-[#e6be53]"
              >
                Pick Up Furniture
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="pixel-btn min-h-[36px] px-3 text-[10px]"
            >
              Done
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

// --- 2. TOOL & EQUIPMENT RACK MODAL ---

export const ToolRackModal: React.FC<{
  buildingId: string;
  furnitureId: string;
  title: string;
  slots: InventorySlot[];
  inventory: PlayerInventorySnapshot;
  onDepositFromBag: (buildingId: string, furnitureId: string, bagSlotIdx: number) => void;
  onWithdrawToBag: (buildingId: string, furnitureId: string, rackSlotIdx: number) => void;
  onEquipSwapMainHand: (buildingId: string, furnitureId: string, rackSlotIdx: number) => void;
  onPickUpFurniture: () => void;
  onClose: () => void;
}> = ({
  buildingId,
  furnitureId,
  title,
  slots,
  inventory,
  onDepositFromBag,
  onWithdrawToBag,
  onEquipSwapMainHand,
  onPickUpFurniture,
  onClose,
}) => {
  const bagTools = inventory.slots
    .map((slot, idx) => ({ slot, idx, def: slot ? getItemDef(slot.itemId) : undefined }))
    .filter(
      (entry) =>
        entry.slot &&
        entry.def &&
        (entry.def.toolType ||
          entry.def.category === 'tool' ||
          entry.def.subCategory === 'tools' ||
          entry.def.subCategory === 'farming_equipment')
    );

  const mainHandDef = inventory.equipment.mainHand
    ? getItemDef(inventory.equipment.mainHand.itemId)
    : undefined;

  return (
    <div
      className="pointer-events-auto fixed inset-0 z-30 flex items-center justify-center bg-[#0e0c0a]/76 p-2 sm:p-4"
      onClick={onClose}
    >
      <div
        className="pixel-panel w-full max-w-[480px] max-h-[92dvh] flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label={title}
      >
        <div className="px-3.5 py-2.5 border-b-2 border-[#120f0d] bg-[#2e2620] flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <PixelCraftIcon className="w-4 h-4 text-[#84dc62] shrink-0" />
            <div className="min-w-0">
              <h2 className="text-[12px] tracking-wider text-[#f4efe1] truncate">{title}</h2>
              <p className="font-data text-[10px] text-[#b8aa95]">
                Main Hand:{' '}
                <span className="text-[#e6be53]">
                  {mainHandDef?.name ?? 'Empty Hand'}
                </span>
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={`Close ${title}`}
            className="pixel-btn w-9 h-9 flex items-center justify-center shrink-0"
          >
            <PixelCloseIcon className="w-4 h-4" />
          </button>
        </div>

        <div className="pixel-scroll p-3 space-y-3">
          <div>
            <div className="text-[10px] text-[#e6be53] mb-1.5">
              Mounted Tools ({slots.filter((s) => s !== null).length}/{slots.length})
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
              {slots.map((slot, idx) => {
                if (!slot) {
                  return (
                    <div
                      key={idx}
                      className="bg-[#16120f] border border-[#2b231d] px-2.5 py-2 font-data text-[10px] text-[#6d6255]"
                    >
                      Empty Hook #{idx + 1}
                    </div>
                  );
                }
                const def = getItemDef(slot.itemId);
                return (
                  <div
                    key={idx}
                    className="bg-[#1b1612] border-2 border-[#120f0d] p-2 flex items-center gap-2"
                  >
                    <img
                      src={getItemIconUrl(slot.itemId)}
                      alt={def?.name ?? slot.itemId}
                      className="w-7 h-7 pixelated shrink-0"
                    />
                    <span className="font-data text-[10px] text-[#f4efe1] truncate flex-1">
                      {def?.name ?? slot.itemId}
                    </span>
                    <button
                      type="button"
                      onClick={() => onEquipSwapMainHand(buildingId, furnitureId, idx)}
                      className="pixel-btn pixel-btn-accent px-2 py-1 text-[9px]"
                    >
                      Equip
                    </button>
                    <button
                      type="button"
                      onClick={() => onWithdrawToBag(buildingId, furnitureId, idx)}
                      className="pixel-btn px-2 py-1 text-[9px]"
                    >
                      Bag
                    </button>
                  </div>
                );
              })}
            </div>
          </div>

          <div>
            <div className="text-[10px] text-[#b8aa95] mb-1.5">Tools in Your Bag</div>
            {bagTools.length === 0 ? (
              <div className="font-data text-[10px] text-[#8d7e6c] bg-[#16120f] border border-[#2b231d] p-2">
                No tools or farming gear in your bag right now.
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-1.5">
                {bagTools.map(({ slot, idx, def }) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => onDepositFromBag(buildingId, furnitureId, idx)}
                    className="pixel-btn p-2 flex items-center gap-2 text-left"
                  >
                    <img
                      src={getItemIconUrl(slot!.itemId)}
                      alt={def?.name ?? slot!.itemId}
                      className="w-6 h-6 pixelated shrink-0"
                    />
                    <span className="font-data text-[10px] text-[#f4efe1] truncate flex-1">
                      {def?.name ?? slot!.itemId}
                    </span>
                    <span className="font-data text-[9px] text-[#84dc62]">Hang</span>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>

        <div className="px-3 py-2 border-t-2 border-[#120f0d] bg-[#221c18] flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={onPickUpFurniture}
            className="pixel-btn min-h-[36px] px-3 text-[10px] text-[#e6be53]"
          >
            Pick Up Rack
          </button>
          <button
            type="button"
            onClick={onClose}
            className="pixel-btn min-h-[36px] px-3 text-[10px]"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
};

// --- 3. MAGICAL & STANDARD LIGHT CUSTOMIZER MODAL ---

const ANIMATIONS: ReadonlyArray<{ id: MagicalLightAnimation; label: string }> = [
  { id: 'static', label: 'Steady' },
  { id: 'pulse', label: 'Pulse' },
  { id: 'flicker', label: 'Flicker' },
  { id: 'float', label: 'Float' },
];

export const LightCustomizerModal: React.FC<{
  target: LightCustomizerTarget;
  onChange: (target: LightCustomizerTarget, next: MagicalLightConfig) => void;
  onPickUp?: () => void;
  onClose: () => void;
}> = ({ target, onChange, onPickUp, onClose }) => {
  const [cfg, setCfg] = useState<MagicalLightConfig>({ ...target.config });

  const commit = (patch: Partial<MagicalLightConfig>) => {
    const next: MagicalLightConfig = { ...cfg, ...patch };
    setCfg(next);
    onChange(target, next);
  };

  return (
    <div
      className="pointer-events-auto fixed inset-0 z-30 flex items-center justify-center bg-[#0e0c0a]/76 p-2 sm:p-4"
      onClick={onClose}
    >
      <div
        className="pixel-panel w-full max-w-[420px] max-h-[92dvh] flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label={`Customize ${target.label}`}
      >
        <div className="px-3.5 py-2.5 border-b-2 border-[#120f0d] bg-[#2e2620] flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <PixelFlameIcon className="w-4 h-4 text-[#ffbf5e] shrink-0" />
            <div className="min-w-0">
              <h2 className="text-[12px] tracking-wider text-[#f4efe1] truncate">
                {target.label}
              </h2>
              <p className="font-data text-[10px] text-[#b8aa95]">
                Magical Light Studio · Live Preview
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close light customizer"
            className="pixel-btn w-9 h-9 flex items-center justify-center shrink-0"
          >
            <PixelCloseIcon className="w-4 h-4" />
          </button>
        </div>

        <div className="pixel-scroll p-3 space-y-3">
          {/* Power Switch */}
          <div className="bg-[#1b1612] border-2 border-[#120f0d] p-2.5 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <span
                className="w-5 h-5 border border-[#0b0907]"
                style={{
                  backgroundColor: cfg.enabled ? cfg.colorHex : '#2a2623',
                  boxShadow: cfg.enabled ? `0 0 10px ${cfg.colorHex}` : 'none',
                }}
              />
              <span className="font-data text-[11px] text-[#f4efe1]">
                Light Status: {cfg.enabled ? 'On' : 'Off'}
              </span>
            </div>
            <button
              type="button"
              onClick={() => commit({ enabled: !cfg.enabled })}
              className={`min-h-[34px] px-3 text-[10px] ${
                cfg.enabled ? 'pixel-btn pixel-btn-accent' : 'pixel-btn'
              }`}
            >
              {cfg.enabled ? 'Turn Off' : 'Turn On'}
            </button>
          </div>

          {/* Color Palette Swatches + Native Picker */}
          <div className="bg-[#1b1612] border-2 border-[#120f0d] p-2.5 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-[10px] text-[#e6be53]">Light Color</span>
              <label className="flex items-center gap-1.5 font-data text-[10px] text-[#d6cab5] cursor-pointer">
                <span>Custom</span>
                <input
                  type="color"
                  value={cfg.colorHex}
                  onChange={(e) => commit({ colorHex: e.target.value })}
                  className="w-7 h-6 bg-transparent border border-[#4a3d31] cursor-pointer"
                />
              </label>
            </div>
            <div className="grid grid-cols-4 gap-1.5">
              {MAGICAL_LIGHT_PALETTES.map((p) => {
                const active = cfg.colorHex.toLowerCase() === p.hex.toLowerCase();
                return (
                  <button
                    key={p.hex}
                    type="button"
                    onClick={() => commit({ colorHex: p.hex })}
                    className={`pixel-btn p-1.5 flex items-center gap-1.5 text-left ${
                      active ? 'pixel-slot-selected' : ''
                    }`}
                  >
                    <span
                      className="w-3.5 h-3.5 border border-[#0b0907] shrink-0"
                      style={{ backgroundColor: p.hex }}
                    />
                    <span className="font-data text-[9px] text-[#f4efe1] truncate">
                      {p.label.split(' ')[0]}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Radius & Brightness Sliders */}
          <div className="bg-[#1b1612] border-2 border-[#120f0d] p-2.5 space-y-2.5">
            <label className="block space-y-1">
              <div className="flex justify-between font-data text-[10px]">
                <span className="text-[#e6dcc8]">Light Radius</span>
                <span className="text-[#84dc62]">{cfg.radiusTiles.toFixed(1)} tiles</span>
              </div>
              <input
                type="range"
                min={3}
                max={12}
                step={0.5}
                value={cfg.radiusTiles}
                onChange={(e) => commit({ radiusTiles: Number(e.target.value) })}
                className="w-full accent-[#84dc62]"
              />
            </label>

            <label className="block space-y-1">
              <div className="flex justify-between font-data text-[10px]">
                <span className="text-[#e6dcc8]">Brightness</span>
                <span className="text-[#e6be53]">{Math.round(cfg.brightness * 100)}%</span>
              </div>
              <input
                type="range"
                min={0.35}
                max={1.35}
                step={0.05}
                value={cfg.brightness}
                onChange={(e) => commit({ brightness: Number(e.target.value) })}
                className="w-full accent-[#e6be53]"
              />
            </label>
          </div>

          {/* Animation Style */}
          <div className="bg-[#1b1612] border-2 border-[#120f0d] p-2.5 space-y-1.5">
            <div className="text-[10px] text-[#e6be53]">Animation Style</div>
            <div className="grid grid-cols-4 gap-1.5">
              {ANIMATIONS.map((a) => (
                <button
                  key={a.id}
                  type="button"
                  onClick={() => commit({ animation: a.id })}
                  className={`pixel-btn min-h-[34px] text-[10px] ${
                    cfg.animation === a.id ? 'pixel-btn-accent' : ''
                  }`}
                >
                  {a.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="px-3 py-2 border-t-2 border-[#120f0d] bg-[#221c18] flex items-center justify-between gap-2">
          {onPickUp ? (
            <button
              type="button"
              onClick={onPickUp}
              className="pixel-btn min-h-[36px] px-3 text-[10px] text-[#e6be53]"
            >
              Pick Up Light
            </button>
          ) : (
            <span className="font-data text-[10px] text-[#9e917d]">Changes saved automatically</span>
          )}
          <button
            type="button"
            onClick={onClose}
            className="pixel-btn pixel-btn-accent min-h-[36px] px-3.5 text-[10px]"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
};
