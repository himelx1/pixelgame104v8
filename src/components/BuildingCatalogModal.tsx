import React, { useMemo, useState } from 'react';
import { getItemIconUrl } from '../game/assets/ItemIconBuilder';
import {
  BUILDING_CATALOG,
  BUILDING_CATEGORY_META,
  type BuildingCategory,
} from '../game/buildings/BuildingCatalog';
import {
  FURNITURE_CATALOG,
  FURNITURE_CATEGORY_META,
  type FurnitureCategory,
} from '../game/buildings/FurnitureCatalog';
import { getAllItems, getItemDef } from '../game/data/ItemRegistry';
import { getRecipeDef } from '../game/data/RecipeRegistry';
import {
  countItemInSlots,
  type PlayerInventorySnapshot,
} from '../game/systems/InventorySystem';
import {
  PixelCloseIcon,
  PixelCraftIcon,
} from './PixelIcons';

type CatalogTab = 'buildings' | 'furniture' | 'fences_gates' | 'floor_tiles';

function getFloorTileCatalogCost(tileItemId: string): Array<{ itemId: string; quantity: number }> {
  const recipe = getRecipeDef(`craft_${tileItemId}`) ?? getRecipeDef(tileItemId);
  if (recipe && recipe.ingredients.length > 0) {
    return recipe.ingredients.map((i) => ({
      itemId: i.itemId,
      quantity: Math.max(1, Math.ceil(i.quantity / Math.max(1, recipe.outputQuantity))),
    }));
  }
  const spec = getItemDef(tileItemId)?.tileSpec;
  if (spec?.pattern === 'wood') return [{ itemId: 'plank', quantity: 1 }];
  if (
    spec?.pattern === 'brick' ||
    spec?.pattern === 'stone' ||
    spec?.pattern === 'cobble' ||
    spec?.pattern === 'marble'
  ) {
    return [{ itemId: 'stone', quantity: 1 }];
  }
  return [{ itemId: 'dirt', quantity: 1 }];
}

export const BuildingCatalogModal: React.FC<{
  inInterior: boolean;
  discoveredLandmarksCount: number;
  inventory: PlayerInventorySnapshot;
  onPlaceBuilding: (buildingId: string) => void;
  onPlaceFurniture: (furnitureId: string) => void;
  onPlaceTile: (tileItemId: string) => void;
  onPlaceInventoryItem: (itemId: string) => void;
  onClose: () => void;
}> = ({
  inInterior,
  discoveredLandmarksCount,
  inventory,
  onPlaceBuilding,
  onPlaceFurniture,
  onPlaceTile,
  onPlaceInventoryItem,
  onClose,
}) => {
  const [tab, setTab] = useState<CatalogTab>(inInterior ? 'furniture' : 'buildings');
  const [bCat, setBCat] = useState<'all' | BuildingCategory>('all');
  const [fCat, setFCat] = useState<'all' | FurnitureCategory>('all');
  const [query, setQuery] = useState('');

  const allItems = useMemo(() => getAllItems(), []);
  const fenceGateItems = useMemo(
    () =>
      allItems.filter(
        (it) => it.workstationKind === 'fence' || it.workstationKind === 'gate'
      ),
    [allItems]
  );
  const floorTileItems = useMemo(
    () => allItems.filter((it) => Boolean(it.tileSpec)),
    [allItems]
  );

  const normQ = query.trim().toLowerCase();

  const filteredBuildings = BUILDING_CATALOG.filter((b) => {
    if (bCat !== 'all' && b.category !== bCat) return false;
    if (normQ) {
      return (
        b.name.toLowerCase().includes(normQ) ||
        b.description.toLowerCase().includes(normQ) ||
        b.functionalTags.some((t) => t.includes(normQ))
      );
    }
    return true;
  });

  const filteredFurniture = FURNITURE_CATALOG.filter((f) => {
    if (fCat !== 'all' && f.category !== fCat) return false;
    if (normQ) {
      return (
        f.name.toLowerCase().includes(normQ) ||
        f.description.toLowerCase().includes(normQ)
      );
    }
    return true;
  });

  const filteredFences = fenceGateItems.filter(
    (it) =>
      !normQ ||
      it.name.toLowerCase().includes(normQ) ||
      it.description.toLowerCase().includes(normQ)
  );

  const filteredTiles = floorTileItems.filter(
    (it) =>
      !normQ ||
      it.name.toLowerCase().includes(normQ) ||
      it.description.toLowerCase().includes(normQ)
  );

  return (
    <div
      className="pointer-events-auto fixed inset-0 z-30 flex items-center justify-center bg-[#0e0c0a]/76 p-2 sm:p-4"
      onClick={onClose}
    >
      <div
        className="pixel-panel w-full max-w-[600px] max-h-[92dvh] flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label="Build and Furnish Catalog"
      >
        {/* Header */}
        <div className="px-3.5 py-2.5 border-b-2 border-[#120f0d] bg-[#2e2620] flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <PixelCraftIcon className="w-4 h-4 text-[#e6be53] shrink-0" />
            <div className="min-w-0">
              <h2 className="text-[12px] sm:text-[13px] tracking-wider text-[#f4efe1] truncate">
                {inInterior ? 'Interior Furnish & Floor' : 'Buildings & Construction'}
              </h2>
              <p className="font-data text-[10px] text-[#b8aa95] truncate">
                {inInterior
                  ? 'Place furniture, beds, lights & custom floor tiles · R rotates'
                  : 'Preview placement freely — resources deduct only when you confirm'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close build catalog"
            className="pixel-btn w-9 h-9 flex items-center justify-center shrink-0"
          >
            <PixelCloseIcon className="w-4 h-4" />
          </button>
        </div>

        {/* Main Section Tabs + Search */}
        <div className="px-3 pt-2.5 pb-2 bg-[#231d18] border-b-2 border-[#120f0d] space-y-2">
          <div className="flex flex-wrap gap-1.5">
            {(
              [
                { id: 'buildings', label: 'Buildings (23)' },
                { id: 'furniture', label: 'Furniture (24)' },
                { id: 'fences_gates', label: 'Fences & Gates' },
                { id: 'floor_tiles', label: 'Floor Tiles' },
              ] as const
            ).map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                className={`pixel-btn min-h-[34px] px-2.5 text-[10px] ${
                  tab === t.id ? 'pixel-btn-accent' : ''
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search structures, furniture, gates, or tiles..."
            className="w-full px-2.5 py-1.5 bg-[#120f0d] border border-[#3d332a] font-data text-[11px] text-[#f4efe1] placeholder:text-[#7c6f5e] focus:outline-none focus:border-[#84dc62]"
          />

          {tab === 'buildings' && (
            <div className="flex flex-wrap gap-1">
              <button
                type="button"
                onClick={() => setBCat('all')}
                className={`pixel-btn px-2 py-1 text-[9px] ${
                  bCat === 'all' ? 'pixel-btn-warm' : ''
                }`}
              >
                All
              </button>
              {BUILDING_CATEGORY_META.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setBCat(c.id)}
                  className={`pixel-btn px-2 py-1 text-[9px] ${
                    bCat === c.id ? 'pixel-btn-warm' : ''
                  }`}
                >
                  {c.label}
                </button>
              ))}
            </div>
          )}

          {tab === 'furniture' && (
            <div className="flex flex-wrap gap-1">
              <button
                type="button"
                onClick={() => setFCat('all')}
                className={`pixel-btn px-2 py-1 text-[9px] ${
                  fCat === 'all' ? 'pixel-btn-warm' : ''
                }`}
              >
                All
              </button>
              {FURNITURE_CATEGORY_META.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setFCat(c.id)}
                  className={`pixel-btn px-2 py-1 text-[9px] ${
                    fCat === c.id ? 'pixel-btn-warm' : ''
                  }`}
                >
                  {c.label}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Content List */}
        <div className="pixel-scroll p-3 space-y-2">
          {tab === 'buildings' && (
            <>
              {inInterior && (
                <div className="bg-[#2c2116] border border-[#73512b] px-2.5 py-1.5 font-data text-[10px] text-[#f5cf7b]">
                  You are currently inside a building. Exit outdoors to place prebuilt buildings.
                </div>
              )}
              {filteredBuildings.map((b) => {
                const canAfford = b.cost.every(
                  (c) => countItemInSlots(inventory.slots, c.itemId) >= c.quantity
                );
                const lockedByLandmark =
                  typeof b.minDiscoveredLandmarks === 'number' &&
                  discoveredLandmarksCount < b.minDiscoveredLandmarks;
                const canPlace = !inInterior && canAfford;

                return (
                  <div
                    key={b.id}
                    className="bg-[#1b1612] border-2 border-[#120f0d] p-2.5 flex items-center gap-2.5"
                  >
                    <div
                      className="w-10 h-10 shrink-0 border-2 border-[#0e0b09] flex flex-col items-center justify-center relative"
                      style={{ backgroundColor: b.accentColor }}
                    >
                      <span
                        className="w-full h-3.5 block border-b border-[#0e0b09]"
                        style={{ backgroundColor: b.roofColor }}
                      />
                      <span className="font-data text-[9px] font-bold text-[#191410]">
                        {b.footprintW}×{b.footprintH}
                      </span>
                    </div>

                    <div className="min-w-0 flex-1 space-y-0.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-[11px] text-[#f4efe1]">{b.name}</span>
                        <span className="font-data text-[9px] px-1 bg-[#29221b] text-[#e6be53] border border-[#45392e] uppercase">
                          {b.category}
                        </span>
                        {b.hasInterior ? (
                          <span className="font-data text-[9px] px-1 bg-[#1e2d1e] text-[#84dc62] border border-[#325732]">
                            Interior {b.defaultInteriorW}×{b.defaultInteriorH}
                          </span>
                        ) : (
                          <span className="font-data text-[9px] px-1 bg-[#242428] text-[#b8aa95] border border-[#3e3e46]">
                            Open Pavilion
                          </span>
                        )}
                        {b.baseStorageSlots ? (
                          <span className="font-data text-[9px] px-1 bg-[#2b2218] text-[#f0cf7b] border border-[#54412c]">
                            {b.baseStorageSlots} Vault
                          </span>
                        ) : null}
                      </div>

                      <p className="font-data text-[10px] text-[#a99b86] leading-snug">
                        {b.description}
                      </p>

                      {lockedByLandmark && b.unlockLabel && (
                        <div className="font-data text-[9px] text-[#7ed9f5]">
                          Milestone hint: {b.unlockLabel} (Progress {discoveredLandmarksCount}/
                          {b.minDiscoveredLandmarks})
                        </div>
                      )}

                      <div className="flex flex-wrap gap-x-2.5 gap-y-0.5 pt-0.5">
                        {b.cost.map((c) => {
                          const have = countItemInSlots(inventory.slots, c.itemId);
                          const def = getItemDef(c.itemId);
                          return (
                            <span
                              key={c.itemId}
                              className={`font-data text-[10px] ${
                                have >= c.quantity ? 'text-[#84dc62]' : 'text-[#e87a7a]'
                              }`}
                            >
                              {def?.name ?? c.itemId} {have}/{c.quantity}
                            </span>
                          );
                        })}
                      </div>
                    </div>

                    <button
                      type="button"
                      disabled={!canPlace}
                      onClick={() => {
                        onClose();
                        onPlaceBuilding(b.id);
                      }}
                      className={`min-h-[38px] px-3 text-[10px] shrink-0 ${
                        canPlace
                          ? 'pixel-btn pixel-btn-accent'
                          : 'pixel-btn opacity-40 cursor-not-allowed'
                      }`}
                    >
                      Place
                    </button>
                  </div>
                );
              })}
            </>
          )}

          {tab === 'furniture' && (
            <>
              {filteredFurniture.map((f) => {
                const canAfford = f.cost.every(
                  (c) => countItemInSlots(inventory.slots, c.itemId) >= c.quantity
                );
                const ownedBag = countItemInSlots(inventory.slots, f.id);
                const indoorOnlyBlocked = !inInterior && !f.canPlaceOutdoors;
                const canPlace = !indoorOnlyBlocked && (canAfford || ownedBag > 0);

                return (
                  <div
                    key={f.id}
                    className="bg-[#1b1612] border-2 border-[#120f0d] p-2.5 flex items-center gap-2.5"
                  >
                    <div className="pixel-slot w-10 h-10 shrink-0 flex items-center justify-center">
                      <img
                        src={getItemIconUrl(f.id)}
                        alt={f.name}
                        className="w-7 h-7 pixelated"
                      />
                    </div>

                    <div className="min-w-0 flex-1 space-y-0.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-[11px] text-[#f4efe1]">{f.name}</span>
                        <span className="font-data text-[9px] px-1 bg-[#29221b] text-[#d6cab5] border border-[#45392e]">
                          {f.sizeW}×{f.sizeH}
                        </span>
                        {f.canPlaceOutdoors ? (
                          <span className="font-data text-[9px] px-1 bg-[#1e2d1e] text-[#84dc62] border border-[#325732]">
                            Indoor / Outdoor
                          </span>
                        ) : (
                          <span className="font-data text-[9px] px-1 bg-[#27202b] text-[#cfa8ff] border border-[#523d66]">
                            Indoors Only
                          </span>
                        )}
                        {ownedBag > 0 && (
                          <span className="font-data text-[9px] px-1 bg-[#1e3136] text-[#7ed9f5] border border-[#325963]">
                            In Bag ×{ownedBag}
                          </span>
                        )}
                      </div>

                      <p className="font-data text-[10px] text-[#a99b86] leading-snug">
                        {f.description}
                      </p>

                      <div className="flex flex-wrap gap-x-2.5 gap-y-0.5 pt-0.5">
                        {f.cost.map((c) => {
                          const have = countItemInSlots(inventory.slots, c.itemId);
                          const def = getItemDef(c.itemId);
                          return (
                            <span
                              key={c.itemId}
                              className={`font-data text-[10px] ${
                                have >= c.quantity ? 'text-[#84dc62]' : 'text-[#e87a7a]'
                              }`}
                            >
                              {def?.name ?? c.itemId} {have}/{c.quantity}
                            </span>
                          );
                        })}
                      </div>
                    </div>

                    <div className="flex flex-col gap-1 shrink-0">
                      {ownedBag > 0 && !indoorOnlyBlocked && (
                        <button
                          type="button"
                          onClick={() => {
                            onClose();
                            onPlaceInventoryItem(f.id);
                          }}
                          className="pixel-btn pixel-btn-warm min-h-[34px] px-2.5 text-[9px]"
                        >
                          Use Bag
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={indoorOnlyBlocked || !canAfford}
                        onClick={() => {
                          onClose();
                          onPlaceFurniture(f.id);
                        }}
                        className={`min-h-[36px] px-3 text-[10px] ${
                          !indoorOnlyBlocked && canAfford
                            ? 'pixel-btn pixel-btn-accent'
                            : canPlace && ownedBag > 0
                              ? 'pixel-btn opacity-45 cursor-not-allowed'
                              : 'pixel-btn opacity-40 cursor-not-allowed'
                        }`}
                      >
                        Build
                      </button>
                    </div>
                  </div>
                );
              })}
            </>
          )}

          {tab === 'fences_gates' && (
            <>
              <div className="bg-[#18211b] border border-[#2f4a37] px-2.5 py-1.5 font-data text-[10px] text-[#bfe8c9]">
                Fences & gates snap automatically to neighbors! Craft them in Hand/Table Crafting, then place from here or your bag. Tap or press E on any gate to swing it open/closed.
              </div>
              {inInterior && (
                <div className="bg-[#2c2116] border border-[#73512b] px-2.5 py-1.5 font-data text-[10px] text-[#f5cf7b]">
                  Exit to the outdoor world to place perimeter fences and gates.
                </div>
              )}
              {filteredFences.map((it) => {
                const owned = countItemInSlots(inventory.slots, it.id);
                const canPlace = !inInterior && owned > 0;
                return (
                  <div
                    key={it.id}
                    className="bg-[#1b1612] border-2 border-[#120f0d] p-2.5 flex items-center gap-2.5"
                  >
                    <div className="pixel-slot w-10 h-10 shrink-0 flex items-center justify-center">
                      <img
                        src={getItemIconUrl(it.id)}
                        alt={it.name}
                        className="w-7 h-7 pixelated"
                      />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <span className="text-[11px] text-[#f4efe1]">{it.name}</span>
                        <span className="font-data text-[9px] px-1 bg-[#29221b] text-[#e6be53] border border-[#45392e]">
                          {it.workstationKind === 'gate' ? 'Gate (E to Open)' : 'Fence'}
                        </span>
                      </div>
                      <p className="font-data text-[10px] text-[#a99b86] leading-snug">
                        {it.description}
                      </p>
                      <span
                        className={`font-data text-[10px] ${
                          owned > 0 ? 'text-[#84dc62]' : 'text-[#9e917d]'
                        }`}
                      >
                        Owned in bag: ×{owned}
                      </span>
                    </div>
                    <button
                      type="button"
                      disabled={!canPlace}
                      onClick={() => {
                        onClose();
                        onPlaceInventoryItem(it.id);
                      }}
                      className={`min-h-[36px] px-3 text-[10px] shrink-0 ${
                        canPlace
                          ? 'pixel-btn pixel-btn-accent'
                          : 'pixel-btn opacity-40 cursor-not-allowed'
                      }`}
                    >
                      Place
                    </button>
                  </div>
                );
              })}
            </>
          )}

          {tab === 'floor_tiles' && (
            <>
              <div className="bg-[#18211b] border border-[#2f4a37] px-2.5 py-1.5 font-data text-[10px] text-[#bfe8c9]">
                Lay custom paths outdoors or customize interior flooring inside any building!
              </div>
              {filteredTiles.map((it) => {
                const owned = countItemInSlots(inventory.slots, it.id);
                const costs = getFloorTileCatalogCost(it.id);
                const canAfford = costs.every(
                  (c) => countItemInSlots(inventory.slots, c.itemId) >= c.quantity
                );
                return (
                  <div
                    key={it.id}
                    className="bg-[#1b1612] border-2 border-[#120f0d] p-2.5 flex items-center gap-2.5"
                  >
                    <div className="pixel-slot w-10 h-10 shrink-0 flex items-center justify-center">
                      <img
                        src={getItemIconUrl(it.id)}
                        alt={it.name}
                        className="w-7 h-7 pixelated"
                      />
                    </div>
                    <div className="min-w-0 flex-1 space-y-0.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-[11px] text-[#f4efe1]">{it.name}</span>
                        {owned > 0 && (
                          <span className="font-data text-[9px] px-1 bg-[#1e3136] text-[#7ed9f5] border border-[#325963]">
                            Owned ×{owned}
                          </span>
                        )}
                      </div>
                      <p className="font-data text-[10px] text-[#a99b86] leading-snug">
                        {it.description}
                      </p>
                      <div className="flex flex-wrap gap-2">
                        {costs.map((c) => {
                          const have = countItemInSlots(inventory.slots, c.itemId);
                          const def = getItemDef(c.itemId);
                          return (
                            <span
                              key={c.itemId}
                              className={`font-data text-[10px] ${
                                have >= c.quantity ? 'text-[#84dc62]' : 'text-[#e87a7a]'
                              }`}
                            >
                              {def?.name ?? c.itemId} {have}/{c.quantity}
                            </span>
                          );
                        })}
                      </div>
                    </div>
                    <div className="flex flex-col gap-1 shrink-0">
                      {owned > 0 && (
                        <button
                          type="button"
                          onClick={() => {
                            onClose();
                            onPlaceInventoryItem(it.id);
                          }}
                          className="pixel-btn pixel-btn-warm min-h-[34px] px-2.5 text-[9px]"
                        >
                          Use Bag
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={!canAfford}
                        onClick={() => {
                          onClose();
                          onPlaceTile(it.id);
                        }}
                        className={`min-h-[36px] px-3 text-[10px] ${
                          canAfford
                            ? 'pixel-btn pixel-btn-accent'
                            : 'pixel-btn opacity-40 cursor-not-allowed'
                        }`}
                      >
                        Lay Tile
                      </button>
                    </div>
                  </div>
                );
              })}
            </>
          )}
        </div>
      </div>
    </div>
  );
};
