import React, { useState } from 'react';
import {
  getBuildingDef,
  getBuildingUpgradeForNextLevel,
  getEffectiveBuildingStorageLimit,
  type PlacedBuildingState,
} from '../game/buildings/BuildingCatalog';
import { getItemDef } from '../game/data/ItemRegistry';
import {
  countItemInSlots,
  type PlayerInventorySnapshot,
} from '../game/systems/InventorySystem';
import { PixelChestIcon, PixelCloseIcon, PixelCraftIcon, PixelMapIcon } from './PixelIcons';

export const BuildingInteractModal: React.FC<{
  building: PlacedBuildingState;
  inventory: PlayerInventorySnapshot;
  isWaypointActive: boolean;
  onEnterInterior: (buildingId: string) => void;
  onOpenBuiltStorage: (buildingId: string) => void;
  onOpenCraft: () => void;
  onUpgrade: (buildingId: string) => void;
  onRename: (buildingId: string, name: string) => void;
  onToggleWaypoint: (buildingId: string) => void;
  onDemolish: (buildingId: string) => void;
  onClose: () => void;
}> = ({
  building,
  inventory,
  isWaypointActive,
  onEnterInterior,
  onOpenBuiltStorage,
  onOpenCraft,
  onUpgrade,
  onRename,
  onToggleWaypoint,
  onDemolish,
  onClose,
}) => {
  const def = getBuildingDef(building.buildingId);
  const [nameDraft, setNameDraft] = useState(building.customName ?? def?.name ?? 'Building');
  const [confirmDemolish, setConfirmDemolish] = useState(false);

  if (!def) return null;

  const storageCap = getEffectiveBuildingStorageLimit(def, building.level);
  const usedStorage = building.builtStorageSlots.filter((s) => s !== null).length;
  const nextUpgrade = getBuildingUpgradeForNextLevel(def, building.level);
  const canUpgrade =
    nextUpgrade !== undefined &&
    nextUpgrade.cost.every((c) => countItemInSlots(inventory.slots, c.itemId) >= c.quantity);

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
        aria-label={building.customName || def.name}
      >
        <div className="px-3.5 py-2.5 border-b-2 border-[#120f0d] bg-[#2e2620] flex items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h2 className="text-[12px] sm:text-[13px] tracking-wider text-[#f4efe1] truncate">
                {building.customName || def.name}
              </h2>
              <span className="font-data text-[10px] px-1.5 py-0.5 bg-[#243222] text-[#84dc62] border border-[#3e6b3a] shrink-0">
                Lv {building.level}/{1 + def.upgrades.length}
              </span>
            </div>
            <p className="font-data text-[10px] text-[#b8aa95]">
              {def.category.toUpperCase()} · Tile ({building.tileX}, {building.tileY})
              {building.isStarterHouse ? ' · Starter Homestead' : ''}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close building dialog"
            className="pixel-btn w-9 h-9 flex items-center justify-center shrink-0"
          >
            <PixelCloseIcon className="w-4 h-4" />
          </button>
        </div>

        <div className="pixel-scroll p-3 space-y-3">
          <p className="font-data text-[11px] text-[#dfd5c1] leading-snug">{def.description}</p>

          {/* Functional Tags */}
          <div className="flex flex-wrap gap-1.5">
            {def.functionalTags.map((tag) => (
              <span
                key={tag}
                className="font-data text-[9px] uppercase px-1.5 py-0.5 bg-[#26201a] text-[#e6be53] border border-[#4a3d31]"
              >
                {tag}
              </span>
            ))}
            {def.hasInterior && (
              <span className="font-data text-[9px] px-1.5 py-0.5 bg-[#1b2824] text-[#84dc62] border border-[#325748]">
                Floor {building.interior.width}×{building.interior.height} ·{' '}
                {building.interior.furniture.length} Furniture
              </span>
            )}
          </div>

          {/* Primary Actions */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {def.hasInterior && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onEnterInterior(building.id);
                }}
                className="pixel-btn pixel-btn-accent min-h-[42px] px-3 text-[11px]"
              >
                Enter Interior
              </button>
            )}
            {storageCap > 0 && (
              <button
                type="button"
                onClick={() => onOpenBuiltStorage(building.id)}
                className="pixel-btn min-h-[42px] px-3 flex items-center justify-center gap-1.5 text-[11px] text-[#e6be53]"
              >
                <PixelChestIcon className="w-4 h-4" />
                <span>
                  Vault ({usedStorage}/{storageCap})
                </span>
              </button>
            )}
            {def.functionalTags.includes('craft') && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenCraft();
                }}
                className="pixel-btn min-h-[40px] px-3 flex items-center justify-center gap-1.5 text-[10px] text-[#84dc62]"
              >
                <PixelCraftIcon className="w-3.5 h-3.5" />
                <span>Open Workshop Bench</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => onToggleWaypoint(building.id)}
              className={`pixel-btn min-h-[40px] px-3 flex items-center justify-center gap-1.5 text-[10px] ${
                isWaypointActive ? 'pixel-btn-warm' : ''
              }`}
            >
              <PixelMapIcon className="w-3.5 h-3.5" />
              <span>{isWaypointActive ? 'Clear Map Pin' : 'Pin Waypoint'}</span>
            </button>
          </div>

          {/* Rename Building */}
          <div className="bg-[#1b1612] border-2 border-[#120f0d] p-2.5 flex items-center gap-2">
            <input
              type="text"
              value={nameDraft}
              maxLength={28}
              onChange={(e) => setNameDraft(e.target.value)}
              aria-label="Building name"
              className="flex-1 min-w-0 px-2 py-1.5 bg-[#120f0d] border border-[#3d332a] font-data text-[11px] text-[#f4efe1] focus:outline-none focus:border-[#84dc62]"
            />
            <button
              type="button"
              onClick={() => onRename(building.id, nameDraft)}
              className="pixel-btn min-h-[34px] px-2.5 text-[10px]"
            >
              Rename
            </button>
          </div>

          {/* Upgrade Section */}
          <div className="bg-[#1b1612] border-2 border-[#120f0d] p-2.5 space-y-2">
            {nextUpgrade ? (
              <>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] text-[#e6be53]">
                    Upgrade → Lv {nextUpgrade.level}: {nextUpgrade.title}
                  </span>
                </div>
                <p className="font-data text-[10px] text-[#d6cab5]">{nextUpgrade.summary}</p>
                <p className="font-data text-[9px] text-[#84dc62]">
                  All placed interior furniture, chests, and floor tiles are safely preserved.
                </p>
                <div className="flex flex-wrap gap-x-3 gap-y-1">
                  {nextUpgrade.cost.map((c) => {
                    const have = countItemInSlots(inventory.slots, c.itemId);
                    const iDef = getItemDef(c.itemId);
                    return (
                      <span
                        key={c.itemId}
                        className={`font-data text-[10px] ${
                          have >= c.quantity ? 'text-[#84dc62]' : 'text-[#e87a7a]'
                        }`}
                      >
                        {iDef?.name ?? c.itemId} {have}/{c.quantity}
                      </span>
                    );
                  })}
                </div>
                <button
                  type="button"
                  disabled={!canUpgrade}
                  onClick={() => onUpgrade(building.id)}
                  className={`w-full min-h-[38px] text-[10px] ${
                    canUpgrade
                      ? 'pixel-btn pixel-btn-accent'
                      : 'pixel-btn opacity-40 cursor-not-allowed'
                  }`}
                >
                  Upgrade to Lv {nextUpgrade.level}
                </button>
              </>
            ) : (
              <div className="font-data text-[10px] text-[#84dc62] text-center py-1">
                Building is at maximum structural level (Lv {building.level}).
              </div>
            )}
          </div>

          {/* Demolish Control */}
          {!building.isStarterHouse && (
            <div className="flex items-center justify-between gap-2 pt-1 border-t border-[#2d251e]">
              {!confirmDemolish ? (
                <>
                  <span className="font-data text-[10px] text-[#9e917d]">
                    Dismantle refunds 75% materials & all contents.
                  </span>
                  <button
                    type="button"
                    onClick={() => setConfirmDemolish(true)}
                    className="pixel-btn min-h-[34px] px-2.5 text-[10px] text-[#ff9385]"
                  >
                    Demolish
                  </button>
                </>
              ) : (
                <>
                  <span className="font-data text-[10px] text-[#ff9385]">
                    Confirm dismantle?
                  </span>
                  <div className="flex gap-1.5">
                    <button
                      type="button"
                      onClick={() => setConfirmDemolish(false)}
                      className="pixel-btn min-h-[34px] px-2.5 text-[10px]"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      onClick={() => onDemolish(building.id)}
                      className="pixel-btn pixel-btn-warm min-h-[34px] px-3 text-[10px]"
                    >
                      Confirm
                    </button>
                  </div>
                </>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
