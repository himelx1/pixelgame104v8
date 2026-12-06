import { BALANCE_CONFIG } from '../config/balanceConfig';
import { getItemDef, isFuelItem, WorkstationKind } from '../data/ItemRegistry';
import {
  getBuildingDef,
  getEffectiveBuildingStorageLimit,
  getRotatedBuildingMetrics,
  type PlacedBuildingState,
  type PlacedFurnitureState,
} from '../buildings/BuildingCatalog';
import { getFurnitureDef } from '../buildings/FurnitureCatalog';
import {
  getDefaultLightConfigForId,
  type MagicalLightConfig,
} from '../lighting/MagicalLightSystem';
import type { TreasureChestState } from '../loot/TreasureLootSystem';
import {
  findFurnaceRecipeForInput,
  findSeedProcessorRecipe,
  getRecipeDef,
  isValidFurnaceInputItem,
  isValidSeedProcessorInput,
} from '../data/RecipeRegistry';
import {
  addItemToSlots,
  cloneSlot,
  cloneSlots,
  createEmptySlots,
  InventorySlot,
  sanitizeSingleSlot,
  sanitizeSlots,
} from './InventorySystem';

export interface ResourceNodeState {
  nodeId: string;
  /** Remaining hits for choppable/mineable nodes */
  hp?: number;
  /** Permanently felled/mined (true for chopped trees, mined rocks & collected relics) */
  depleted?: boolean;
  /** True when a tree was chopped and replaced by a persistent stump */
  isStump?: boolean;
  /** Game-clock totalGameMinutes timestamp when fruit/berries/vegetables/flora were last harvested */
  harvestedAtGameMin?: number;
  /** V8: Explicit species cooldown snapshot in game-clock minutes for deterministic recovery */
  cooldownGameMin?: number;
  /** V8: Lifetime harvest count for this individual plant/node */
  harvestCount?: number;
}

export interface CampfireCookJob {
  recipeId: string;
  elapsedSec: number;
  durationSec: number;
}

export interface CampfireState {
  burnRemainingSec: number;
  maxBurnSec: number;
  isLit: boolean;
  cookJob: CampfireCookJob | null;
  readySlot: InventorySlot;
}

export interface FurnaceState {
  inputSlot: InventorySlot;
  fuelSlot: InventorySlot;
  outputSlot: InventorySlot;
  burnRemainingSec: number;
  maxBurnSec: number;
  processElapsedSec: number;
  processDurationSec: number;
  activeRecipeId: string | null;
}

export interface SeedProcessorState {
  inputSlot: InventorySlot;
  outputSlot: InventorySlot;
  processElapsedSec: number;
  processDurationSec: number;
  activeRecipeId: string | null;
}

export interface MachineProcessorState {
  activeJob: CampfireCookJob | null;
  readySlot: InventorySlot;
  byproductSlot: InventorySlot;
}

export interface ChestState {
  slots: InventorySlot[];
}

export interface PlacedObject {
  id: string;
  kind: WorkstationKind;
  /** Specific item ID when kind is lantern / fence / gate / decor (e.g. 'blue_lantern', 'wood_fence') */
  itemId?: string;
  tileX: number;
  tileY: number;
  elevTier: number;
  rotation?: 0 | 1 | 2 | 3;
  gateOpen?: boolean;
  lightConfig?: MagicalLightConfig;
  campfire?: CampfireState;
  furnace?: FurnaceState;
  chest?: ChestState;
  seedProcessor?: SeedProcessorState;
  machine?: MachineProcessorState;
}

export interface V72LandmarkInstance {
  id: string;
  kind: string;
  name: string;
  tileX: number;
  tileY: number;
  elevTier: number;
  radius: number;
  discovered: boolean;
  discoveredAtDay?: number;
  interacted: boolean;
  chestIds: string[];
}

export interface CustomMapMarker {
  id: string;
  name: string;
  description: string;
  icon: string;
  color: string;
  tileX: number;
  tileY: number;
  createdAt: number;
}

export interface ActiveInteriorSession {
  buildingId: string;
  returnTileX: number;
  returnTileY: number;
  returnFacing: 'down' | 'up' | 'left' | 'right';
}

export interface PlacedTileEntry {
  gx: number;
  gy: number;
  tileItemId: string;
}

export interface RespawnPointData {
  tileX: number;
  tileY: number;
  elevTier: number;
  shrineId?: string;
}

export interface DroppedItem {
  id: string;
  itemId: string;
  quantity: number;
  tileX: number;
  tileY: number;
  elevTier: number;
  pickupReadyAtMs?: number;
}

export interface SerializedV72Payload {
  buildings: PlacedBuildingState[];
  landmarks: V72LandmarkInstance[];
  treasureChests: TreasureChestState[];
  customMarkers: CustomMapMarker[];
  activeWaypointMarkerId: string | null;
  activeInterior: ActiveInteriorSession | null;
  landmarksGeneratedForSeed?: string;
}

export interface SerializedWorldChanges {
  nodes: ResourceNodeState[];
  placedObjects: PlacedObject[];
  droppedItems: DroppedItem[];
  placedTiles?: PlacedTileEntry[];
  respawnPoint?: RespawnPointData | null;
  discoveredRecipes?: string[];
  v72?: SerializedV72Payload;
  nextIdCounter: number;
}

const VALID_WORKSTATION_KINDS = new Set<string>([
  'campfire',
  'crafting_table',
  'storage_chest',
  'bed',
  'furnace',
  'seed_processor',
  'water_converter',
  'material_processor',
  'spell_maker',
  'respawn_shrine',
  'sprinkler',
  'lantern',
  'fence',
  'gate',
  'decor',
]);

/**
 * Persistent player-created modifications separated cleanly from deterministic WorldData.
 * Manages resource node depletion/regrowth, workstations, Seed/Material/Water/Spell processors,
 * lanterns, auto-connecting fences/gates, custom ground tiles, prebuilt buildings & interiors,
 * V7.2 landmarks, treasure chests, and map markers.
 */
export class WorldStateManager {
  public readonly nodes = new Map<string, ResourceNodeState>();
  public readonly placedObjects = new Map<string, PlacedObject>();
  public readonly droppedItems = new Map<string, DroppedItem>();
  public readonly placedTiles = new Map<string, PlacedTileEntry>();
  public readonly discoveredRecipes = new Set<string>();
  public readonly placedBuildings = new Map<string, PlacedBuildingState>();
  public readonly v72Landmarks = new Map<string, V72LandmarkInstance>();
  public readonly treasureChests = new Map<string, TreasureChestState>();
  public readonly customMarkers = new Map<string, CustomMapMarker>();
  public activeWaypointMarkerId: string | null = null;
  public activeInterior: ActiveInteriorSession | null = null;
  public landmarksGeneratedForSeed: string | undefined = undefined;
  public respawnPoint: RespawnPointData | null = null;
  private nextIdCounter = 1;

  public clear(): void {
    this.nodes.clear();
    this.placedObjects.clear();
    this.droppedItems.clear();
    this.placedTiles.clear();
    this.discoveredRecipes.clear();
    this.placedBuildings.clear();
    this.v72Landmarks.clear();
    this.treasureChests.clear();
    this.customMarkers.clear();
    this.activeWaypointMarkerId = null;
    this.activeInterior = null;
    this.landmarksGeneratedForSeed = undefined;
    this.respawnPoint = null;
    this.nextIdCounter = 1;
  }

  public generateId(prefix: string): string {
    return `${prefix}_${this.nextIdCounter++}_${Date.now().toString(36).slice(-3)}`;
  }

  public getNodeState(nodeId: string): ResourceNodeState | undefined {
    return this.nodes.get(nodeId);
  }

  public setNodeState(state: ResourceNodeState): void {
    this.nodes.set(state.nodeId, state);
  }

  public isSolidObstacleAt(gx: number, gy: number): boolean {
    const cx = gx + 0.5;
    const cy = gy + 0.5;
    for (const bld of this.placedBuildings.values()) {
      const def = getBuildingDef(bld.buildingId);
      if (!def) continue;
      const metrics = getRotatedBuildingMetrics(def, bld.rotation);
      if (
        gx >= bld.tileX &&
        gx < bld.tileX + metrics.footprintW &&
        gy >= bld.tileY &&
        gy < bld.tileY + metrics.footprintH
      ) {
        return true;
      }
    }
    for (const obj of this.placedObjects.values()) {
      if (obj.kind === 'gate' && obj.gateOpen) continue;
      if (Math.hypot(obj.tileX - cx, obj.tileY - cy) < 0.72) {
        return true;
      }
    }
    for (const ch of this.treasureChests.values()) {
      if (Math.hypot(ch.tileX - cx, ch.tileY - cy) < 0.65) {
        return true;
      }
    }
    return false;
  }

  // ===================== CUSTOM PLACEABLE GROUND / ROAD TILES =====================

  public setPlacedTile(gx: number, gy: number, tileItemId: string): void {
    const key = `${gx}_${gy}`;
    this.placedTiles.set(key, { gx, gy, tileItemId });
  }

  public getPlacedTile(gx: number, gy: number): PlacedTileEntry | undefined {
    return this.placedTiles.get(`${gx}_${gy}`);
  }

  public removePlacedTile(gx: number, gy: number): PlacedTileEntry | undefined {
    const key = `${gx}_${gy}`;
    const existing = this.placedTiles.get(key);
    if (existing) this.placedTiles.delete(key);
    return existing;
  }

  // ===================== AUTO-CONNECTING FENCE QUERIES =====================

  public getFenceAtTile(gx: number, gy: number): PlacedObject | undefined {
    for (const obj of this.placedObjects.values()) {
      if (
        (obj.kind === 'fence' || obj.kind === 'gate') &&
        Math.floor(obj.tileX) === gx &&
        Math.floor(obj.tileY) === gy
      ) {
        return obj;
      }
    }
    return undefined;
  }

  /**
   * 4-bit cardinal connection bitmask for fences & gates:
   * bit 0 (1) = gy-1 (top-left/N), bit 1 (2) = gx+1 (top-right/E),
   * bit 2 (4) = gy+1 (bottom-right/S), bit 3 (8) = gx-1 (bottom-left/W).
   */
  public getFenceConnectionMask(gx: number, gy: number): number {
    let mask = 0;
    if (this.getFenceAtTile(gx, gy - 1)) mask |= 1;
    if (this.getFenceAtTile(gx + 1, gy)) mask |= 2;
    if (this.getFenceAtTile(gx, gy + 1)) mask |= 4;
    if (this.getFenceAtTile(gx - 1, gy)) mask |= 8;
    return mask;
  }

  public toggleGate(gateId: string): boolean | null {
    const obj = this.placedObjects.get(gateId);
    if (!obj || obj.kind !== 'gate') return null;
    obj.gateOpen = !obj.gateOpen;
    return obj.gateOpen;
  }

  public isHarvestedEmpty(
    nodeId: string,
    regenGameMinutes: number,
    currentTotalGameMin: number
  ): boolean {
    const st = this.nodes.get(nodeId);
    if (!st || st.harvestedAtGameMin === undefined) return false;
    return currentTotalGameMin - st.harvestedAtGameMin < regenGameMinutes;
  }

  public collectRegrownNodes(
    currentTotalGameMin: number,
    getRegenForNode: (nodeId: string, storedCooldown?: number) => number
  ): string[] {
    const regrown: string[] = [];
    for (const [id, st] of this.nodes) {
      if (st.harvestedAtGameMin === undefined || st.depleted) continue;
      const regen = getRegenForNode(id, st.cooldownGameMin);
      if (regen > 0 && currentTotalGameMin - st.harvestedAtGameMin >= regen) {
        st.harvestedAtGameMin = undefined;
        st.cooldownGameMin = undefined;
        if (st.hp === undefined && !st.isStump && !st.harvestCount) {
          this.nodes.delete(id);
        }
        regrown.push(id);
      }
    }
    return regrown;
  }

  public createPlacedObject(
    kind: WorkstationKind,
    tileX: number,
    tileY: number,
    elevTier: number,
    itemId?: string,
    rotation: 0 | 1 | 2 | 3 = 0
  ): PlacedObject {
    const resolvedId = itemId ?? kind;
    const obj: PlacedObject = {
      id: this.generateId(kind),
      kind,
      itemId: resolvedId,
      tileX,
      tileY,
      elevTier,
      rotation,
    };

    if (kind === 'gate') {
      obj.gateOpen = false;
    } else if (kind === 'lantern') {
      obj.lightConfig = getDefaultLightConfigForId(resolvedId);
    }

    if (kind === 'campfire') {
      obj.campfire = {
        burnRemainingSec: 0,
        maxBurnSec: 0,
        isLit: false,
        cookJob: null,
        readySlot: null,
      };
    } else if (kind === 'furnace') {
      obj.furnace = {
        inputSlot: null,
        fuelSlot: null,
        outputSlot: null,
        burnRemainingSec: 0,
        maxBurnSec: 0,
        processElapsedSec: 0,
        processDurationSec: 0,
        activeRecipeId: null,
      };
    } else if (kind === 'storage_chest') {
      const furn = getFurnitureDef(resolvedId);
      const slotsCount = furn?.storageSlots ?? BALANCE_CONFIG.INVENTORY.CHEST_SLOTS;
      obj.chest = {
        slots: createEmptySlots(slotsCount),
      };
    } else if (kind === 'seed_processor') {
      obj.seedProcessor = {
        inputSlot: null,
        outputSlot: null,
        processElapsedSec: 0,
        processDurationSec: 0,
        activeRecipeId: null,
      };
    } else if (
      kind === 'water_converter' ||
      kind === 'material_processor' ||
      kind === 'spell_maker'
    ) {
      obj.machine = {
        activeJob: null,
        readySlot: null,
        byproductSlot: null,
      };
    }

    this.placedObjects.set(obj.id, obj);
    return obj;
  }

  // ===================== V7.2 BUILDINGS, INTERIORS & MARKERS =====================

  public createPlacedBuilding(
    buildingId: string,
    tileX: number,
    tileY: number,
    elevTier: number,
    rotation: 0 | 1 | 2 | 3,
    createdAtDay: number,
    options?: { isStarterHouse?: boolean; populateStarter?: boolean }
  ): PlacedBuildingState | null {
    const def = getBuildingDef(buildingId);
    if (!def) return null;
    const id = this.generateId('bld');
    const storageSlots = createEmptySlots(getEffectiveBuildingStorageLimit(def, 1));
    const iw = Math.max(5, def.defaultInteriorW);
    const ih = Math.max(5, def.defaultInteriorH);
    const spawnX = Math.floor(iw * 0.5) + 0.5;
    const spawnY = Math.max(1.5, ih - 1.5);

    const furniture: PlacedFurnitureState[] = [];
    if (options?.populateStarter && def.hasInterior) {
      const starterSlots = createEmptySlots(16);
      starterSlots[0] = { itemId: 'wooden_lantern', quantity: 1 };
      starterSlots[1] = { itemId: 'bread', quantity: 3 };
      starterSlots[2] = { itemId: 'waterskin_full', quantity: 1 };
      starterSlots[3] = { itemId: 'berry_mix', quantity: 4 };

      furniture.push(
        {
          id: this.generateId('furn'),
          furnitureId: 'basic_bed',
          tileX: 1.5,
          tileY: 1.5,
          rotation: 0,
        },
        {
          id: this.generateId('furn'),
          furnitureId: 'small_chest',
          tileX: Math.max(2.5, iw - 1.5),
          tileY: 1.5,
          rotation: 0,
          slots: starterSlots,
        },
        {
          id: this.generateId('furn'),
          furnitureId: 'wooden_table',
          tileX: Math.floor(iw * 0.5) + 0.5,
          tileY: Math.floor(ih * 0.5) - 0.5,
          rotation: 0,
        },
        {
          id: this.generateId('furn'),
          furnitureId: 'wooden_chair',
          tileX: Math.floor(iw * 0.5) - 0.5,
          tileY: Math.floor(ih * 0.5) - 0.5,
          rotation: 1,
        },
        {
          id: this.generateId('furn'),
          furnitureId: 'floor_lamp',
          tileX: 1.5,
          tileY: Math.max(2.5, ih - 2.5),
          rotation: 0,
          lightConfig: getDefaultLightConfigForId('floor_lamp'),
        },
        {
          id: this.generateId('furn'),
          furnitureId: 'woven_rug',
          tileX: Math.floor(iw * 0.5) + 0.5,
          tileY: Math.floor(ih * 0.5) + 0.5,
          rotation: 0,
        }
      );
    }

    const building: PlacedBuildingState = {
      id,
      buildingId,
      tileX: Math.floor(tileX),
      tileY: Math.floor(tileY),
      rotation,
      elevTier,
      level: 1,
      isStarterHouse: Boolean(options?.isStarterHouse),
      builtStorageSlots: storageSlots,
      interior: {
        width: iw,
        height: ih,
        floorTiles: [],
        furniture,
        spawnTileX: spawnX,
        spawnTileY: spawnY,
      },
      createdAtDay,
    };
    this.placedBuildings.set(id, building);
    return building;
  }

  public upgradePlacedBuilding(buildingInstanceId: string): {
    ok: boolean;
    newLevel?: number;
    message?: string;
  } {
    const bld = this.placedBuildings.get(buildingInstanceId);
    if (!bld) return { ok: false, message: 'Building not found' };
    const def = getBuildingDef(bld.buildingId);
    if (!def) return { ok: false, message: 'Missing catalog entry' };
    const nextTier = def.upgrades.find((u) => u.level === bld.level + 1);
    if (!nextTier) return { ok: false, message: 'Already at max level' };

    bld.level = nextTier.level;
    if (def.hasInterior) {
      bld.interior.width = Math.max(bld.interior.width, nextTier.interiorW);
      bld.interior.height = Math.max(bld.interior.height, nextTier.interiorH);
      bld.interior.spawnTileX = Math.floor(bld.interior.width * 0.5) + 0.5;
      bld.interior.spawnTileY = Math.max(1.5, bld.interior.height - 1.5);
    }
    const targetSlots = getEffectiveBuildingStorageLimit(def, bld.level);
    while (bld.builtStorageSlots.length < targetSlots) {
      bld.builtStorageSlots.push(null);
    }
    return { ok: true, newLevel: bld.level };
  }

  public addFurnitureToBuilding(
    buildingInstanceId: string,
    furnitureId: string,
    tileX: number,
    tileY: number,
    rotation: 0 | 1 | 2 | 3
  ): PlacedFurnitureState | null {
    const bld = this.placedBuildings.get(buildingInstanceId);
    const def = getFurnitureDef(furnitureId);
    if (!bld || !def) return null;
    const item: PlacedFurnitureState = {
      id: this.generateId('furn'),
      furnitureId,
      tileX: Math.floor(tileX) + 0.5,
      tileY: Math.floor(tileY) + 0.5,
      rotation,
      slots: def.storageSlots ? createEmptySlots(def.storageSlots) : undefined,
      lightConfig: def.lightDefault ? { ...def.lightDefault } : undefined,
    };
    bld.interior.furniture.push(item);
    return item;
  }

  public removeFurnitureFromBuilding(
    buildingInstanceId: string,
    furnitureInstanceId: string
  ): PlacedFurnitureState | null {
    const bld = this.placedBuildings.get(buildingInstanceId);
    if (!bld) return null;
    const idx = bld.interior.furniture.findIndex((f) => f.id === furnitureInstanceId);
    if (idx < 0) return null;
    const [removed] = bld.interior.furniture.splice(idx, 1);
    return removed;
  }

  public createCustomMarker(input: Omit<CustomMapMarker, 'id' | 'createdAt'>): CustomMapMarker {
    const marker: CustomMapMarker = {
      id: this.generateId('mkr'),
      name: (input.name ?? '').trim().slice(0, 32) || 'Marker',
      description: (input.description ?? '').trim().slice(0, 96),
      icon: input.icon || 'pin',
      color: input.color || '#ffd447',
      tileX: Math.floor(input.tileX),
      tileY: Math.floor(input.tileY),
      createdAt: Date.now(),
    };
    this.customMarkers.set(marker.id, marker);
    return marker;
  }

  public getBuildingAtEntrance(tileX: number, tileY: number): PlacedBuildingState | undefined {
    for (const bld of this.placedBuildings.values()) {
      const def = getBuildingDef(bld.buildingId);
      if (!def) continue;
      const metrics = getRotatedBuildingMetrics(def, bld.rotation);
      const ex = bld.tileX + metrics.entranceDX + 0.5;
      const ey = bld.tileY + metrics.entranceDY + 0.5;
      if (Math.hypot(tileX - ex, tileY - ey) <= 1.75) {
        return bld;
      }
      // Also detect within 1 tile around footprint perimeter
      const cx = bld.tileX + metrics.footprintW * 0.5;
      const cy = bld.tileY + metrics.footprintH * 0.5;
      if (Math.hypot(tileX - cx, tileY - cy) <= Math.max(metrics.footprintW, metrics.footprintH) * 0.68 + 0.85) {
        return bld;
      }
    }
    return undefined;
  }

  public spawnDroppedItem(
    itemId: string,
    quantity: number,
    tileX: number,
    tileY: number,
    elevTier: number,
    pickupDelayMs = 0
  ): DroppedItem {
    const item: DroppedItem = {
      id: this.generateId('drop'),
      itemId,
      quantity,
      tileX,
      tileY,
      elevTier,
      pickupReadyAtMs:
        pickupDelayMs > 0 && typeof performance !== 'undefined'
          ? performance.now() + pickupDelayMs
          : undefined,
    };
    this.droppedItems.set(item.id, item);
    return item;
  }

  public addCampfireFuel(objId: string, itemId: string): boolean {
    const obj = this.placedObjects.get(objId);
    if (!obj?.campfire) return false;
    const def = getItemDef(itemId);
    if (!def?.fuelBurnSec || def.fuelBurnSec <= 0) return false;

    obj.campfire.burnRemainingSec += def.fuelBurnSec;
    obj.campfire.maxBurnSec = Math.max(obj.campfire.maxBurnSec, obj.campfire.burnRemainingSec);
    obj.campfire.isLit = true;
    return true;
  }

  private pushReadyOrDrop(
    slotRef: { slot: InventorySlot },
    itemId: string,
    quantity: number,
    tileX: number,
    tileY: number,
    elevTier: number
  ): void {
    const outDef = getItemDef(itemId);
    const maxS = outDef?.maxStack ?? 64;
    if (!slotRef.slot) {
      slotRef.slot = { itemId, quantity };
    } else if (slotRef.slot.itemId === itemId && slotRef.slot.quantity + quantity <= maxS) {
      slotRef.slot.quantity += quantity;
    } else {
      this.spawnDroppedItem(itemId, quantity, tileX + 0.4, tileY + 0.4, elevTier);
    }
  }

  /**
   * Advance all active campfires, furnaces, seed processors, water converters,
   * material processors, and spell makers using real elapsed seconds.
   */
  public tickWorkstations(dtSec: number): {
    litStateChangedIds: string[];
    anyUiDirty: boolean;
  } {
    const litStateChangedIds: string[] = [];
    let anyUiDirty = false;
    if (dtSec <= 0) return { litStateChangedIds, anyUiDirty };

    for (const obj of this.placedObjects.values()) {
      // --- Campfire ---
      if (obj.campfire) {
        const cf = obj.campfire;
        if (cf.isLit && cf.burnRemainingSec > 0) {
          cf.burnRemainingSec = Math.max(0, cf.burnRemainingSec - dtSec);
          anyUiDirty = true;

          if (cf.cookJob) {
            cf.cookJob.elapsedSec += dtSec;
            if (cf.cookJob.elapsedSec >= cf.cookJob.durationSec) {
              const recipe = getRecipeDef(cf.cookJob.recipeId);
              if (recipe) {
                const holder = { slot: cf.readySlot };
                this.pushReadyOrDrop(
                  holder,
                  recipe.outputItemId,
                  recipe.outputQuantity,
                  obj.tileX,
                  obj.tileY,
                  obj.elevTier
                );
                cf.readySlot = holder.slot;
              }
              cf.cookJob = null;
            }
          }

          if (cf.burnRemainingSec <= 0) {
            cf.isLit = false;
            cf.maxBurnSec = 0;
            litStateChangedIds.push(obj.id);
          }
        }
      }

      // --- Furnace ---
      if (obj.furnace) {
        const fn = obj.furnace;
        const wasLit = fn.burnRemainingSec > 0;

        const recipe = fn.inputSlot
          ? findFurnaceRecipeForInput(fn.inputSlot.itemId, fn.inputSlot.quantity)
          : undefined;
        const canAcceptOutput = (() => {
          if (!recipe) return false;
          if (!fn.outputSlot) return true;
          const outDef = getItemDef(recipe.outputItemId);
          return (
            fn.outputSlot.itemId === recipe.outputItemId &&
            fn.outputSlot.quantity + recipe.outputQuantity <= (outDef?.maxStack ?? 64)
          );
        })();

        if (fn.burnRemainingSec <= 0 && recipe && canAcceptOutput && fn.fuelSlot) {
          const fuelDef = getItemDef(fn.fuelSlot.itemId);
          if (fuelDef?.fuelBurnSec && fuelDef.fuelBurnSec > 0) {
            fn.fuelSlot.quantity -= 1;
            if (fn.fuelSlot.quantity <= 0) fn.fuelSlot = null;
            fn.burnRemainingSec = fuelDef.fuelBurnSec;
            fn.maxBurnSec = fuelDef.fuelBurnSec;
            anyUiDirty = true;
          }
        }

        if (fn.burnRemainingSec > 0) {
          fn.burnRemainingSec = Math.max(0, fn.burnRemainingSec - dtSec);
          anyUiDirty = true;

          if (recipe && canAcceptOutput) {
            if (fn.activeRecipeId !== recipe.id) {
              fn.activeRecipeId = recipe.id;
              fn.processElapsedSec = 0;
              fn.processDurationSec = recipe.durationSec;
            }
            fn.processElapsedSec += dtSec;
            if (fn.processElapsedSec >= fn.processDurationSec) {
              const need = recipe.ingredients[0].quantity;
              if (fn.inputSlot && fn.inputSlot.quantity >= need) {
                fn.inputSlot.quantity -= need;
                if (fn.inputSlot.quantity <= 0) fn.inputSlot = null;
                if (!fn.outputSlot) {
                  fn.outputSlot = { itemId: recipe.outputItemId, quantity: recipe.outputQuantity };
                } else {
                  fn.outputSlot.quantity += recipe.outputQuantity;
                }
              }
              fn.processElapsedSec = 0;
              fn.activeRecipeId = null;
            }
          } else {
            fn.processElapsedSec = 0;
            fn.activeRecipeId = null;
          }
        } else {
          fn.maxBurnSec = 0;
          fn.processElapsedSec = 0;
          fn.activeRecipeId = null;
        }

        const isLitNow = fn.burnRemainingSec > 0;
        if (wasLit !== isLitNow) litStateChangedIds.push(obj.id);
      }

      // --- Seed Processor (atomic input -> seed output with per-crop yield range) ---
      if (obj.seedProcessor) {
        const sp = obj.seedProcessor;
        const recipe = sp.inputSlot
          ? findSeedProcessorRecipe(sp.inputSlot.itemId, sp.inputSlot.quantity)
          : undefined;
        const maxPossibleOut = recipe?.maxOutputQty ?? recipe?.outputQuantity ?? 0;
        const canAcceptOutput = (() => {
          if (!recipe) return false;
          if (!sp.outputSlot) return true;
          const outDef = getItemDef(recipe.outputItemId);
          return (
            sp.outputSlot.itemId === recipe.outputItemId &&
            sp.outputSlot.quantity + maxPossibleOut <= (outDef?.maxStack ?? 64)
          );
        })();

        if (recipe && canAcceptOutput) {
          if (sp.activeRecipeId !== recipe.id) {
            sp.activeRecipeId = recipe.id;
            sp.processElapsedSec = 0;
            sp.processDurationSec = recipe.durationSec;
          }
          sp.processElapsedSec += dtSec;
          anyUiDirty = true;
          if (sp.processElapsedSec >= sp.processDurationSec) {
            const need = recipe.ingredients[0].quantity;
            if (sp.inputSlot && sp.inputSlot.quantity >= need) {
              sp.inputSlot.quantity -= need;
              if (sp.inputSlot.quantity <= 0) sp.inputSlot = null;

              const minY = recipe.minOutputQty ?? recipe.outputQuantity;
              const maxY = recipe.maxOutputQty ?? recipe.outputQuantity;
              const outQty = minY + Math.floor(Math.random() * Math.max(1, maxY - minY + 1));

              if (!sp.outputSlot) {
                sp.outputSlot = { itemId: recipe.outputItemId, quantity: outQty };
              } else {
                sp.outputSlot.quantity = Math.min(
                  getItemDef(recipe.outputItemId)?.maxStack ?? 64,
                  sp.outputSlot.quantity + outQty
                );
              }
            }
            sp.processElapsedSec = 0;
            sp.activeRecipeId = null;
          }
        } else if (sp.activeRecipeId !== null || sp.processElapsedSec > 0) {
          sp.processElapsedSec = 0;
          sp.activeRecipeId = null;
          anyUiDirty = true;
        }
      }

      // --- Water Converter / Material Processor / Spell Maker ---
      if (obj.machine && obj.machine.activeJob) {
        const m = obj.machine;
        const job = m.activeJob!;
        job.elapsedSec += dtSec;
        anyUiDirty = true;
        if (job.elapsedSec >= job.durationSec) {
          const recipe = getRecipeDef(job.recipeId);
          if (recipe) {
            const rHolder = { slot: m.readySlot };
            this.pushReadyOrDrop(
              rHolder,
              recipe.outputItemId,
              recipe.outputQuantity,
              obj.tileX,
              obj.tileY,
              obj.elevTier
            );
            m.readySlot = rHolder.slot;

            if (recipe.byproductItemId && recipe.byproductQuantity) {
              const bHolder = { slot: m.byproductSlot };
              this.pushReadyOrDrop(
                bHolder,
                recipe.byproductItemId,
                recipe.byproductQuantity,
                obj.tileX,
                obj.tileY,
                obj.elevTier
              );
              m.byproductSlot = bHolder.slot;
            }
          }
          m.activeJob = null;
        }
      }
    }

    return { litStateChangedIds, anyUiDirty };
  }

  public computeHeatBonusAt(tileX: number, tileY: number): number {
    const cfR = BALANCE_CONFIG.SURVIVAL.CAMPFIRE_WARM_RADIUS;
    const fnR = BALANCE_CONFIG.SURVIVAL.FURNACE_WARM_RADIUS;
    let best = 0;

    for (const obj of this.placedObjects.values()) {
      if (obj.campfire?.isLit) {
        const d = Math.hypot(tileX - obj.tileX, tileY - obj.tileY);
        if (d < cfR) {
          const bonus = (1 - d / cfR) * BALANCE_CONFIG.SURVIVAL.CAMPFIRE_WARM_BONUS;
          if (bonus > best) best = bonus;
        }
      } else if (obj.furnace && obj.furnace.burnRemainingSec > 0) {
        const d = Math.hypot(tileX - obj.tileX, tileY - obj.tileY);
        if (d < fnR) {
          const bonus = (1 - d / fnR) * BALANCE_CONFIG.SURVIVAL.FURNACE_WARM_BONUS;
          if (bonus > best) best = bonus;
        }
      }
    }
    return best;
  }

  /**
   * Safely remove a placed workstation/lantern/fence/shrine without deleting contained items.
   */
  public removePlacedObject(objId: string): {
    removed: PlacedObject | null;
    returnedItems: Array<{ itemId: string; quantity: number }>;
  } {
    const obj = this.placedObjects.get(objId);
    if (!obj) return { removed: null, returnedItems: [] };

    const items: Array<{ itemId: string; quantity: number }> = [
      { itemId: obj.itemId ?? obj.kind, quantity: 1 },
    ];

    if (obj.chest) {
      for (const s of obj.chest.slots) {
        if (s && s.quantity > 0) items.push({ itemId: s.itemId, quantity: s.quantity });
      }
    }
    if (obj.campfire?.readySlot) {
      items.push({ ...obj.campfire.readySlot });
    }
    if (obj.campfire?.cookJob) {
      const r = getRecipeDef(obj.campfire.cookJob.recipeId);
      if (r) {
        for (const ing of r.ingredients) items.push({ itemId: ing.itemId, quantity: ing.quantity });
      }
    }
    if (obj.furnace) {
      if (obj.furnace.inputSlot) items.push({ ...obj.furnace.inputSlot });
      if (obj.furnace.fuelSlot) items.push({ ...obj.furnace.fuelSlot });
      if (obj.furnace.outputSlot) items.push({ ...obj.furnace.outputSlot });
    }
    if (obj.seedProcessor) {
      if (obj.seedProcessor.inputSlot) items.push({ ...obj.seedProcessor.inputSlot });
      if (obj.seedProcessor.outputSlot) items.push({ ...obj.seedProcessor.outputSlot });
    }
    if (obj.machine) {
      if (obj.machine.readySlot) items.push({ ...obj.machine.readySlot });
      if (obj.machine.byproductSlot) items.push({ ...obj.machine.byproductSlot });
      if (obj.machine.activeJob) {
        const r = getRecipeDef(obj.machine.activeJob.recipeId);
        if (r) {
          for (const ing of r.ingredients) items.push({ itemId: ing.itemId, quantity: ing.quantity });
        }
      }
    }

    // Clear active shrine respawn anchor if destroyed
    if (this.respawnPoint?.shrineId === objId) {
      this.respawnPoint = null;
    }

    this.placedObjects.delete(objId);
    return { removed: obj, returnedItems: items };
  }

  public getLastPlacedBed(): PlacedObject | null {
    let last: PlacedObject | null = null;
    for (const obj of this.placedObjects.values()) {
      if (obj.kind === 'bed') last = obj;
    }
    return last;
  }

  public getNearestLitCampfireDist(tileX: number, tileY: number): number {
    let best = Infinity;
    for (const obj of this.placedObjects.values()) {
      if (obj.campfire?.isLit) {
        const d = Math.hypot(tileX - obj.tileX, tileY - obj.tileY);
        if (d < best) best = d;
      }
    }
    return best;
  }

  public getNearestLitFurnaceDist(tileX: number, tileY: number): number {
    let best = Infinity;
    for (const obj of this.placedObjects.values()) {
      if (obj.furnace && obj.furnace.burnRemainingSec > 0) {
        const d = Math.hypot(tileX - obj.tileX, tileY - obj.tileY);
        if (d < best) best = d;
      }
    }
    return best;
  }

  public insertFurnaceSlot(
    objId: string,
    target: 'input' | 'fuel',
    itemId: string,
    qty: number
  ): { added: number; overflow: number } {
    const obj = this.placedObjects.get(objId);
    if (!obj?.furnace || qty <= 0) return { added: 0, overflow: qty };
    if (target === 'fuel' && !isFuelItem(itemId)) return { added: 0, overflow: qty };
    if (target === 'input' && !isValidFurnaceInputItem(itemId)) {
      return { added: 0, overflow: qty };
    }
    const arr: InventorySlot[] = [
      target === 'input' ? obj.furnace.inputSlot : obj.furnace.fuelSlot,
    ];
    const res = addItemToSlots(arr, itemId, qty);
    if (target === 'input') obj.furnace.inputSlot = arr[0];
    else obj.furnace.fuelSlot = arr[0];
    return res;
  }

  public insertSeedProcessorInput(
    objId: string,
    itemId: string,
    qty: number
  ): { added: number; overflow: number } {
    const obj = this.placedObjects.get(objId);
    if (!obj?.seedProcessor || qty <= 0) return { added: 0, overflow: qty };
    if (!isValidSeedProcessorInput(itemId)) return { added: 0, overflow: qty };
    const arr: InventorySlot[] = [obj.seedProcessor.inputSlot];
    const res = addItemToSlots(arr, itemId, qty);
    obj.seedProcessor.inputSlot = arr[0];
    return res;
  }

  public serialize(): SerializedWorldChanges {
    const placed: PlacedObject[] = [];
    for (const obj of this.placedObjects.values()) {
      placed.push({
        id: obj.id,
        kind: obj.kind,
        itemId: obj.itemId,
        tileX: obj.tileX,
        tileY: obj.tileY,
        elevTier: obj.elevTier,
        rotation: obj.rotation,
        gateOpen: obj.gateOpen,
        lightConfig: obj.lightConfig ? { ...obj.lightConfig } : undefined,
        campfire: obj.campfire
          ? {
              burnRemainingSec: Math.round(obj.campfire.burnRemainingSec * 100) / 100,
              maxBurnSec: obj.campfire.maxBurnSec,
              isLit: obj.campfire.isLit,
              cookJob: obj.campfire.cookJob ? { ...obj.campfire.cookJob } : null,
              readySlot: cloneSlot(obj.campfire.readySlot),
            }
          : undefined,
        furnace: obj.furnace
          ? {
              inputSlot: cloneSlot(obj.furnace.inputSlot),
              fuelSlot: cloneSlot(obj.furnace.fuelSlot),
              outputSlot: cloneSlot(obj.furnace.outputSlot),
              burnRemainingSec: Math.round(obj.furnace.burnRemainingSec * 100) / 100,
              maxBurnSec: obj.furnace.maxBurnSec,
              processElapsedSec: Math.round(obj.furnace.processElapsedSec * 100) / 100,
              processDurationSec: obj.furnace.processDurationSec,
              activeRecipeId: obj.furnace.activeRecipeId,
            }
          : undefined,
        chest: obj.chest ? { slots: cloneSlots(obj.chest.slots) } : undefined,
        seedProcessor: obj.seedProcessor
          ? {
              inputSlot: cloneSlot(obj.seedProcessor.inputSlot),
              outputSlot: cloneSlot(obj.seedProcessor.outputSlot),
              processElapsedSec: Math.round(obj.seedProcessor.processElapsedSec * 100) / 100,
              processDurationSec: obj.seedProcessor.processDurationSec,
              activeRecipeId: obj.seedProcessor.activeRecipeId,
            }
          : undefined,
        machine: obj.machine
          ? {
              activeJob: obj.machine.activeJob ? { ...obj.machine.activeJob } : null,
              readySlot: cloneSlot(obj.machine.readySlot),
              byproductSlot: cloneSlot(obj.machine.byproductSlot),
            }
          : undefined,
      });
    }

    return {
      nodes: Array.from(this.nodes.values()).map((n) => ({ ...n })),
      placedObjects: placed,
      droppedItems: Array.from(this.droppedItems.values()).map((d) => ({
        id: d.id,
        itemId: d.itemId,
        quantity: d.quantity,
        tileX: d.tileX,
        tileY: d.tileY,
        elevTier: d.elevTier,
      })),
      placedTiles: Array.from(this.placedTiles.values()).map((t) => ({ ...t })),
      respawnPoint: this.respawnPoint ? { ...this.respawnPoint } : null,
      discoveredRecipes: Array.from(this.discoveredRecipes),
      v72: {
        buildings: Array.from(this.placedBuildings.values()).map((b) => ({
          ...b,
          builtStorageSlots: cloneSlots(b.builtStorageSlots),
          interior: {
            width: b.interior.width,
            height: b.interior.height,
            spawnTileX: b.interior.spawnTileX,
            spawnTileY: b.interior.spawnTileY,
            floorTiles: b.interior.floorTiles.map((ft) => ({ ...ft })),
            furniture: b.interior.furniture.map((f) => ({
              ...f,
              slots: f.slots ? cloneSlots(f.slots) : undefined,
              lightConfig: f.lightConfig ? { ...f.lightConfig } : undefined,
            })),
          },
        })),
        landmarks: Array.from(this.v72Landmarks.values()).map((lm) => ({
          ...lm,
          chestIds: [...lm.chestIds],
        })),
        treasureChests: Array.from(this.treasureChests.values()).map((ch) => ({
          ...ch,
          slots: cloneSlots(ch.slots),
        })),
        customMarkers: Array.from(this.customMarkers.values()).map((m) => ({ ...m })),
        activeWaypointMarkerId: this.activeWaypointMarkerId,
        activeInterior: this.activeInterior ? { ...this.activeInterior } : null,
        landmarksGeneratedForSeed: this.landmarksGeneratedForSeed,
      },
      nextIdCounter: this.nextIdCounter,
    };
  }

  public hydrate(raw: Partial<SerializedWorldChanges> | undefined): void {
    this.clear();
    if (!raw || typeof raw !== 'object') return;

    this.nextIdCounter = Math.max(1, Math.floor(Number(raw.nextIdCounter) || 1));

    if (Array.isArray(raw.nodes)) {
      for (const n of raw.nodes) {
        if (!n || typeof n.nodeId !== 'string') continue;
        this.nodes.set(n.nodeId, {
          nodeId: n.nodeId,
          hp: typeof n.hp === 'number' ? n.hp : undefined,
          depleted: Boolean(n.depleted),
          isStump: Boolean(n.isStump),
          harvestedAtGameMin:
            typeof n.harvestedAtGameMin === 'number' ? n.harvestedAtGameMin : undefined,
          cooldownGameMin:
            typeof n.cooldownGameMin === 'number' && n.cooldownGameMin > 0
              ? n.cooldownGameMin
              : undefined,
          harvestCount:
            typeof n.harvestCount === 'number' && n.harvestCount >= 0
              ? Math.floor(n.harvestCount)
              : undefined,
        });
      }
    }

    if (Array.isArray(raw.placedTiles)) {
      for (const t of raw.placedTiles) {
        if (!t || !Number.isFinite(t.gx) || !Number.isFinite(t.gy)) continue;
        if (typeof t.tileItemId !== 'string' || !getItemDef(t.tileItemId)?.tileSpec) continue;
        this.setPlacedTile(Math.floor(t.gx), Math.floor(t.gy), t.tileItemId);
      }
    }

    if (Array.isArray(raw.discoveredRecipes)) {
      for (const rid of raw.discoveredRecipes) {
        if (typeof rid === 'string' && getRecipeDef(rid)) {
          this.discoveredRecipes.add(rid);
        }
      }
    }

    if (
      raw.respawnPoint &&
      Number.isFinite(raw.respawnPoint.tileX) &&
      Number.isFinite(raw.respawnPoint.tileY)
    ) {
      this.respawnPoint = {
        tileX: raw.respawnPoint.tileX,
        tileY: raw.respawnPoint.tileY,
        elevTier: Math.max(0, Math.floor(Number(raw.respawnPoint.elevTier) || 0)),
        shrineId: typeof raw.respawnPoint.shrineId === 'string' ? raw.respawnPoint.shrineId : undefined,
      };
    }

    if (Array.isArray(raw.placedObjects)) {
      for (const o of raw.placedObjects) {
        if (!o || typeof o.id !== 'string' || !VALID_WORKSTATION_KINDS.has(o.kind)) continue;
        if (!Number.isFinite(o.tileX) || !Number.isFinite(o.tileY)) continue;

        const specificItem = typeof o.itemId === 'string' && getItemDef(o.itemId) ? o.itemId : o.kind;
        const rotNum = Number(o.rotation);
        const rotation: 0 | 1 | 2 | 3 =
          rotNum === 1 || rotNum === 2 || rotNum === 3 ? rotNum : 0;
        const restored: PlacedObject = {
          id: o.id,
          kind: o.kind,
          itemId: specificItem,
          tileX: o.tileX,
          tileY: o.tileY,
          elevTier: Math.max(0, Math.floor(Number(o.elevTier) || 0)),
          rotation,
          gateOpen: o.kind === 'gate' ? Boolean(o.gateOpen) : undefined,
          lightConfig:
            o.lightConfig && typeof o.lightConfig === 'object'
              ? {
                  colorHex: String(o.lightConfig.colorHex || '#ffbf5e'),
                  radiusTiles: Math.max(2, Math.min(16, Number(o.lightConfig.radiusTiles) || 6)),
                  brightness: Math.max(0.2, Math.min(1.4, Number(o.lightConfig.brightness) || 0.95)),
                  animation:
                    o.lightConfig.animation === 'pulse' ||
                    o.lightConfig.animation === 'flicker' ||
                    o.lightConfig.animation === 'float'
                      ? o.lightConfig.animation
                      : 'static',
                  enabled: o.lightConfig.enabled !== false,
                }
              : o.kind === 'lantern'
                ? getDefaultLightConfigForId(specificItem)
                : undefined,
        };

        if (o.kind === 'campfire') {
          const cf = o.campfire;
          restored.campfire = {
            burnRemainingSec: Math.max(0, Number(cf?.burnRemainingSec) || 0),
            maxBurnSec: Math.max(0, Number(cf?.maxBurnSec) || 0),
            isLit: Boolean(cf?.isLit && (Number(cf?.burnRemainingSec) || 0) > 0),
            cookJob:
              cf?.cookJob && getRecipeDef(cf.cookJob.recipeId)
                ? {
                    recipeId: cf.cookJob.recipeId,
                    elapsedSec: Math.max(0, Number(cf.cookJob.elapsedSec) || 0),
                    durationSec: Math.max(0.5, Number(cf.cookJob.durationSec) || 4),
                  }
                : null,
            readySlot: sanitizeSingleSlot(cf?.readySlot),
          };
        } else if (o.kind === 'furnace') {
          const fn = o.furnace;
          restored.furnace = {
            inputSlot: sanitizeSingleSlot(fn?.inputSlot),
            fuelSlot: sanitizeSingleSlot(fn?.fuelSlot),
            outputSlot: sanitizeSingleSlot(fn?.outputSlot),
            burnRemainingSec: Math.max(0, Number(fn?.burnRemainingSec) || 0),
            maxBurnSec: Math.max(0, Number(fn?.maxBurnSec) || 0),
            processElapsedSec: Math.max(0, Number(fn?.processElapsedSec) || 0),
            processDurationSec: Math.max(0, Number(fn?.processDurationSec) || 0),
            activeRecipeId:
              typeof fn?.activeRecipeId === 'string' && getRecipeDef(fn.activeRecipeId)
                ? fn.activeRecipeId
                : null,
          };
        } else if (o.kind === 'storage_chest') {
          const furn = getFurnitureDef(specificItem);
          const slotsCount = furn?.storageSlots ?? BALANCE_CONFIG.INVENTORY.CHEST_SLOTS;
          restored.chest = {
            slots: sanitizeSlots(o.chest?.slots, slotsCount),
          };
        } else if (o.kind === 'seed_processor') {
          const sp = o.seedProcessor;
          restored.seedProcessor = {
            inputSlot: sanitizeSingleSlot(sp?.inputSlot),
            outputSlot: sanitizeSingleSlot(sp?.outputSlot),
            processElapsedSec: Math.max(0, Number(sp?.processElapsedSec) || 0),
            processDurationSec: Math.max(0, Number(sp?.processDurationSec) || 0),
            activeRecipeId:
              typeof sp?.activeRecipeId === 'string' && getRecipeDef(sp.activeRecipeId)
                ? sp.activeRecipeId
                : null,
          };
        } else if (
          o.kind === 'water_converter' ||
          o.kind === 'material_processor' ||
          o.kind === 'spell_maker'
        ) {
          const mc = o.machine;
          restored.machine = {
            activeJob:
              mc?.activeJob && getRecipeDef(mc.activeJob.recipeId)
                ? {
                    recipeId: mc.activeJob.recipeId,
                    elapsedSec: Math.max(0, Number(mc.activeJob.elapsedSec) || 0),
                    durationSec: Math.max(0.5, Number(mc.activeJob.durationSec) || 4),
                  }
                : null,
            readySlot: sanitizeSingleSlot(mc?.readySlot),
            byproductSlot: sanitizeSingleSlot(mc?.byproductSlot),
          };
        }

        this.placedObjects.set(restored.id, restored);
      }
    }

    if (Array.isArray(raw.droppedItems)) {
      for (const d of raw.droppedItems) {
        if (!d || typeof d.id !== 'string' || !getItemDef(d.itemId)) continue;
        const qty = Math.floor(Number(d.quantity) || 0);
        if (qty <= 0 || !Number.isFinite(d.tileX) || !Number.isFinite(d.tileY)) continue;
        this.droppedItems.set(d.id, {
          id: d.id,
          itemId: d.itemId,
          quantity: qty,
          tileX: d.tileX,
          tileY: d.tileY,
          elevTier: Math.max(0, Math.floor(Number(d.elevTier) || 0)),
        });
      }
    }

    if (raw.v72 && typeof raw.v72 === 'object') {
      const v72 = raw.v72;
      if (typeof v72.landmarksGeneratedForSeed === 'string') {
        this.landmarksGeneratedForSeed = v72.landmarksGeneratedForSeed;
      }
      if (Array.isArray(v72.buildings)) {
        for (const b of v72.buildings) {
          if (!b || typeof b.id !== 'string' || typeof b.buildingId !== 'string') continue;
          const def = getBuildingDef(b.buildingId);
          if (!def) continue;
          const rotNum = Number(b.rotation);
          const rotation: 0 | 1 | 2 | 3 =
            rotNum === 1 || rotNum === 2 || rotNum === 3 ? rotNum : 0;
          const level = Math.max(1, Math.floor(Number(b.level) || 1));
          const slotCap = Math.max(0, getEffectiveBuildingStorageLimit(def, level));
          const iw = Math.max(5, Math.floor(Number(b.interior?.width) || def.defaultInteriorW));
          const ih = Math.max(5, Math.floor(Number(b.interior?.height) || def.defaultInteriorH));
          const furniture: PlacedFurnitureState[] = [];
          if (Array.isArray(b.interior?.furniture)) {
            for (const f of b.interior.furniture) {
              if (!f || typeof f.id !== 'string' || !getFurnitureDef(f.furnitureId)) continue;
              const fd = getFurnitureDef(f.furnitureId)!;
              const fRot = Number(f.rotation);
              furniture.push({
                id: f.id,
                furnitureId: f.furnitureId,
                tileX: Number(f.tileX) || 1.5,
                tileY: Number(f.tileY) || 1.5,
                rotation: fRot === 1 || fRot === 2 || fRot === 3 ? fRot : 0,
                slots: fd.storageSlots ? sanitizeSlots(f.slots, fd.storageSlots) : undefined,
                lightConfig:
                  f.lightConfig && typeof f.lightConfig === 'object'
                    ? { ...f.lightConfig }
                    : fd.lightDefault
                      ? { ...fd.lightDefault }
                      : undefined,
              });
            }
          }
          const floorTiles: Array<{ gx: number; gy: number; tileItemId: string }> = [];
          if (Array.isArray(b.interior?.floorTiles)) {
            for (const ft of b.interior.floorTiles) {
              if (!ft || !Number.isFinite(ft.gx) || !Number.isFinite(ft.gy)) continue;
              if (getItemDef(ft.tileItemId)?.tileSpec) {
                floorTiles.push({
                  gx: Math.floor(ft.gx),
                  gy: Math.floor(ft.gy),
                  tileItemId: ft.tileItemId,
                });
              }
            }
          }

          this.placedBuildings.set(b.id, {
            id: b.id,
            buildingId: b.buildingId,
            customName: typeof b.customName === 'string' ? b.customName : undefined,
            tileX: Math.floor(Number(b.tileX) || 0),
            tileY: Math.floor(Number(b.tileY) || 0),
            rotation,
            elevTier: Math.max(0, Math.floor(Number(b.elevTier) || 0)),
            level,
            isStarterHouse: Boolean(b.isStarterHouse),
            builtStorageSlots: sanitizeSlots(b.builtStorageSlots, slotCap),
            interior: {
              width: iw,
              height: ih,
              spawnTileX: Number(b.interior?.spawnTileX) || Math.floor(iw * 0.5) + 0.5,
              spawnTileY: Number(b.interior?.spawnTileY) || Math.max(1.5, ih - 1.5),
              floorTiles,
              furniture,
            },
            createdAtDay: Math.max(1, Math.floor(Number(b.createdAtDay) || 1)),
          });
        }
      }
      if (Array.isArray(v72.landmarks)) {
        for (const lm of v72.landmarks) {
          if (!lm || typeof lm.id !== 'string' || typeof lm.kind !== 'string') continue;
          this.v72Landmarks.set(lm.id, {
            id: lm.id,
            kind: lm.kind,
            name: String(lm.name || lm.kind),
            tileX: Number(lm.tileX) || 0,
            tileY: Number(lm.tileY) || 0,
            elevTier: Math.max(0, Math.floor(Number(lm.elevTier) || 0)),
            radius: Math.max(2, Number(lm.radius) || 3),
            discovered: Boolean(lm.discovered),
            discoveredAtDay: typeof lm.discoveredAtDay === 'number' ? lm.discoveredAtDay : undefined,
            interacted: Boolean(lm.interacted),
            chestIds: Array.isArray(lm.chestIds) ? lm.chestIds.filter((c) => typeof c === 'string') : [],
          });
        }
      }
      if (Array.isArray(v72.treasureChests)) {
        for (const ch of v72.treasureChests) {
          if (!ch || typeof ch.id !== 'string') continue;
          this.treasureChests.set(ch.id, {
            id: ch.id,
            rarity: ch.rarity || 'normal',
            tileX: Number(ch.tileX) || 0,
            tileY: Number(ch.tileY) || 0,
            elevTier: Math.max(0, Math.floor(Number(ch.elevTier) || 0)),
            landmarkId: typeof ch.landmarkId === 'string' ? ch.landmarkId : undefined,
            landmarkKind: typeof ch.landmarkKind === 'string' ? ch.landmarkKind : undefined,
            opened: Boolean(ch.opened),
            lootInitialized: Boolean(ch.lootInitialized),
            slots: Array.isArray(ch.slots)
              ? sanitizeSlots(ch.slots, Math.max(1, ch.slots.length))
              : [],
          });
        }
      }
      if (Array.isArray(v72.customMarkers)) {
        for (const m of v72.customMarkers) {
          if (!m || typeof m.id !== 'string') continue;
          this.customMarkers.set(m.id, {
            id: m.id,
            name: String(m.name || 'Marker'),
            description: String(m.description || ''),
            icon: String(m.icon || 'pin'),
            color: String(m.color || '#ffd447'),
            tileX: Math.floor(Number(m.tileX) || 0),
            tileY: Math.floor(Number(m.tileY) || 0),
            createdAt: Number(m.createdAt) || Date.now(),
          });
        }
      }
      this.activeWaypointMarkerId =
        typeof v72.activeWaypointMarkerId === 'string' ? v72.activeWaypointMarkerId : null;
      if (
        v72.activeInterior &&
        typeof v72.activeInterior.buildingId === 'string' &&
        this.placedBuildings.has(v72.activeInterior.buildingId)
      ) {
        this.activeInterior = {
          buildingId: v72.activeInterior.buildingId,
          returnTileX: Number(v72.activeInterior.returnTileX) || 512,
          returnTileY: Number(v72.activeInterior.returnTileY) || 512,
          returnFacing: v72.activeInterior.returnFacing || 'down',
        };
      }
    }
  }
}
