import React from 'react';
import { getItemIconUrl } from '../game/assets/ItemIconBuilder';
import { getItemDef } from '../game/data/ItemRegistry';
import { getV72LandmarkDef } from '../game/landmarks/LandmarkCatalog';
import type { TreasureChestState } from '../game/loot/TreasureLootSystem';
import type { V72LandmarkInstance } from '../game/systems/WorldStateManager';
import { BIOME_LABELS, type BiomeId } from '../game/world/types';
import { PixelCloseIcon, PixelMapIcon, PixelSeedIcon } from './PixelIcons';

export const LandmarkInteractModal: React.FC<{
  landmark: V72LandmarkInstance;
  chests: TreasureChestState[];
  isWaypointActive: boolean;
  onClaimAction: (landmarkId: string) => void;
  onToggleWaypoint: (landmarkId: string) => void;
  onClose: () => void;
}> = ({
  landmark,
  chests,
  isWaypointActive,
  onClaimAction,
  onToggleWaypoint,
  onClose,
}) => {
  const def = getV72LandmarkDef(landmark.kind);
  if (!def) return null;

  const unopenedChests = chests.filter((c) => !c.opened).length;

  return (
    <div
      className="pointer-events-auto fixed inset-0 z-30 flex items-center justify-center bg-[#0e0c0a]/76 p-2 sm:p-4"
      onClick={onClose}
    >
      <div
        className="pixel-panel w-full max-w-[460px] max-h-[92dvh] flex flex-col overflow-hidden"
        style={{ borderColor: def.mapColor }}
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label={landmark.name}
      >
        <div className="px-3.5 py-2.5 border-b-2 border-[#120f0d] bg-[#2e2620] flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <span
              className="w-6 h-6 border border-[#120f0d] flex items-center justify-center font-data text-[11px] font-bold text-[#15110d] shrink-0"
              style={{ backgroundColor: def.mapColor }}
            >
              {def.iconSymbol}
            </span>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <h2 className="text-[12px] tracking-wider text-[#f4efe1] truncate">
                  {landmark.name}
                </h2>
                <span className="font-data text-[9px] uppercase px-1.5 py-0.5 bg-[#24201c] text-[#e6be53] border border-[#4a3d31] shrink-0">
                  {def.uniqueness}
                </span>
              </div>
              <p className="font-data text-[10px] text-[#b8aa95]">
                Tile ({Math.floor(landmark.tileX)}, {Math.floor(landmark.tileY)})
                {landmark.discoveredAtDay ? ` · Discovered Day ${landmark.discoveredAtDay}` : ''}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close landmark dialog"
            className="pixel-btn w-9 h-9 flex items-center justify-center shrink-0"
          >
            <PixelCloseIcon className="w-4 h-4" />
          </button>
        </div>

        <div className="pixel-scroll p-3 space-y-3">
          <p className="font-data text-[11px] text-[#dfd5c1] leading-snug">{def.description}</p>

          <div className="flex flex-wrap gap-1.5">
            {def.preferredBiomes.map((b: BiomeId) => (
              <span
                key={b}
                className="font-data text-[9px] px-1.5 py-0.5 bg-[#1b221e] text-[#9de3af] border border-[#2f4d3b]"
              >
                {BIOME_LABELS[b]}
              </span>
            ))}
          </div>

          {/* Linked Chests Summary */}
          <div className="bg-[#1b1612] border-2 border-[#120f0d] p-2.5 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <PixelSeedIcon className="w-4 h-4 text-[#e6be53]" />
              <span className="font-data text-[11px] text-[#f4efe1]">
                Nearby Landmark Chests
              </span>
            </div>
            <span
              className={`font-data text-[10px] font-semibold ${
                unopenedChests > 0 ? 'text-[#84dc62]' : 'text-[#9e917d]'
              }`}
            >
              {chests.length > 0
                ? unopenedChests > 0
                  ? `${unopenedChests} Unopened (${chests.length} total)`
                  : `All ${chests.length} opened`
                : 'None attached'}
            </span>
          </div>

          {/* Discovery / Inspection Reward */}
          <div className="bg-[#1b1612] border-2 border-[#120f0d] p-2.5 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-[10px] text-[#e6be53]">Site Inspection Bonus</span>
              <span
                className={`font-data text-[9px] ${
                  landmark.interacted ? 'text-[#9e917d]' : 'text-[#84dc62]'
                }`}
              >
                {landmark.interacted ? 'Already Claimed' : 'Available'}
              </span>
            </div>

            <div className="flex flex-wrap gap-2">
              {def.inspectReward.map((r) => {
                const iDef = getItemDef(r.itemId);
                return (
                  <div
                    key={r.itemId}
                    className="flex items-center gap-1.5 bg-[#120f0d] border border-[#332a22] px-2 py-1"
                  >
                    <img
                      src={getItemIconUrl(r.itemId)}
                      alt={iDef?.name ?? r.itemId}
                      className="w-5 h-5 pixelated"
                    />
                    <span className="font-data text-[10px] text-[#f4efe1]">
                      {iDef?.name ?? r.itemId} ×{r.quantity}
                    </span>
                  </div>
                );
              })}
            </div>

            <button
              type="button"
              disabled={landmark.interacted}
              onClick={() => onClaimAction(landmark.id)}
              className={`w-full min-h-[40px] text-[10px] ${
                !landmark.interacted
                  ? 'pixel-btn pixel-btn-accent'
                  : 'pixel-btn opacity-45 cursor-not-allowed'
              }`}
            >
              {landmark.interacted ? 'Already Inspected — Bonus Claimed' : def.inspectActionLabel}
            </button>
          </div>

          <div className="flex items-center justify-between gap-2 pt-1">
            <button
              type="button"
              onClick={() => onToggleWaypoint(landmark.id)}
              className={`pixel-btn min-h-[38px] px-3 flex items-center gap-1.5 text-[10px] ${
                isWaypointActive ? 'pixel-btn-warm' : ''
              }`}
            >
              <PixelMapIcon className="w-3.5 h-3.5" />
              <span>{isWaypointActive ? 'Clear Waypoint' : 'Track on Compass'}</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="pixel-btn min-h-[38px] px-3 text-[10px]"
            >
              Close
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
