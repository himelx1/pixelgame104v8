import React from 'react';
import { getItemIconUrl } from '../game/assets/ItemIconBuilder';
import { getItemDef } from '../game/data/ItemRegistry';
import {
  TREASURE_TIER_META,
  type TreasureChestState,
} from '../game/loot/TreasureLootSystem';
import { PixelChestIcon, PixelCloseIcon } from './PixelIcons';

export const TreasureChestModal: React.FC<{
  chest: TreasureChestState;
  onTakeSlot: (chestId: string, slotIdx: number) => void;
  onTakeAll: (chestId: string) => void;
  onClose: () => void;
}> = ({ chest, onTakeSlot, onTakeAll, onClose }) => {
  const meta = TREASURE_TIER_META[chest.rarity] ?? TREASURE_TIER_META.normal;
  const remainingCount = chest.slots.filter((s) => s !== null).length;

  return (
    <div
      className="pointer-events-auto fixed inset-0 z-30 flex items-center justify-center bg-[#0e0c0a]/76 p-2 sm:p-4"
      onClick={onClose}
    >
      <div
        className="pixel-panel w-full max-w-[440px] max-h-[92dvh] flex flex-col overflow-hidden"
        style={{ borderColor: meta.borderColor }}
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label={meta.label}
      >
        <div className="px-3.5 py-2.5 border-b-2 border-[#120f0d] bg-[#2e2620] flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <PixelChestIcon className="w-4 h-4 shrink-0" />
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <h2 className="text-[12px] tracking-wider text-[#f4efe1] truncate">
                  {meta.label}
                </h2>
                <span
                  className="font-data text-[9px] uppercase px-1.5 py-0.5 font-bold text-[#14100d]"
                  style={{ backgroundColor: meta.badgeColor }}
                >
                  {chest.rarity}
                </span>
              </div>
              <p className="font-data text-[10px] text-[#b8aa95]">
                Tile ({Math.floor(chest.tileX)}, {Math.floor(chest.tileY)}) · {remainingCount} stack(s) inside
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close treasure chest"
            className="pixel-btn w-9 h-9 flex items-center justify-center shrink-0"
          >
            <PixelCloseIcon className="w-4 h-4" />
          </button>
        </div>

        <div className="pixel-scroll p-3 space-y-3">
          {remainingCount === 0 ? (
            <div className="bg-[#1b1612] border-2 border-[#120f0d] p-4 text-center font-data text-[11px] text-[#9e917d]">
              All treasure from this coffer has been collected!
            </div>
          ) : (
            <div className="space-y-1.5">
              <div className="font-data text-[10px] text-[#d6cab5]">
                Tap any slot to take its treasure (remaining items stay safe if your bag fills):
              </div>
              <div className="grid grid-cols-4 gap-2">
                {chest.slots.map((slot, idx) => {
                  if (!slot) {
                    return (
                      <div
                        key={idx}
                        className="pixel-slot aspect-square opacity-40"
                        aria-hidden="true"
                      />
                    );
                  }
                  const def = getItemDef(slot.itemId);
                  return (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => onTakeSlot(chest.id, idx)}
                      title={`Take ${def?.name ?? slot.itemId} ×${slot.quantity}`}
                      className="pixel-slot aspect-square relative flex flex-col items-center justify-center p-1 hover:border-[#84dc62] cursor-pointer"
                    >
                      <img
                        src={getItemIconUrl(slot.itemId)}
                        alt={def?.name ?? slot.itemId}
                        className="w-8 h-8 pixelated pointer-events-none"
                      />
                      <span className="font-data text-[9px] text-[#ded3be] truncate w-full text-center leading-tight mt-0.5">
                        {def?.name ?? slot.itemId}
                      </span>
                      {slot.quantity > 1 && (
                        <span className="absolute top-0.5 right-1 font-data text-[10px] font-bold text-[#fff8ee] drop-shadow-[0_1px_0_#000]">
                          {slot.quantity}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="pixel-btn min-h-[38px] px-3 text-[10px]"
            >
              Close
            </button>
            <button
              type="button"
              disabled={remainingCount === 0}
              onClick={() => onTakeAll(chest.id)}
              className={`min-h-[38px] px-3.5 text-[10px] ${
                remainingCount > 0
                  ? 'pixel-btn pixel-btn-accent'
                  : 'pixel-btn opacity-40 cursor-not-allowed'
              }`}
            >
              Take All
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
