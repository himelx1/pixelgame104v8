import { BALANCE_CONFIG } from '../config/balanceConfig';
import { WORLD_CONFIG } from '../config/worldConfig';
import { getItemDef } from '../data/ItemRegistry';
import type { FacingDirection } from '../engine/PlayerController';
import type { FarmingSavePayload } from '../farming/FarmingManager';
import { AudioSettings, DEFAULT_AUDIO_SETTINGS } from '../systems/AudioManager';
import type { SerializedExplorationState } from '../systems/ExplorationMapSystem';
import {
  EquipmentState,
  InventorySlot,
  sanitizeSingleSlot,
  sanitizeSlots,
} from '../systems/InventorySystem';
import { SurvivalState } from '../systems/SurvivalSystem';
import type { SerializedEffectsPayload as TemporaryEffectsSavePayload } from '../systems/TemporaryEffectsManager';
import type { WeatherSavePayload } from '../systems/WeatherManager';
import {
  ResourceNodeState,
  SerializedWorldChanges,
} from '../systems/WorldStateManager';
import type { EcosystemSavePayload } from '../ecosystem/EcosystemTypes';
import type { CatCompanionSavePayload } from '../wildlife/CatCompanionSystem';
import type { WildlifeSavePayload } from '../wildlife/WildlifeManager';

const DB_NAME = 'eight-world-db';
const DB_VERSION = 5;
const STORE_NAME = 'worlds';

// V8 active & backup keys + non-destructive pre-V8 backup preserved once on migration
const ACTIVE_KEY_V8 = 'active_world_v8';
const BACKUP_KEY_V8 = 'backup_world_v8';
const PRE_V8_BACKUP_KEY = 'pre_v8_backup_world';
const LS_KEY_V8 = 'eight_save_v8';

// V5, V4 & V3 read-only seamless migration sources
const ACTIVE_KEY_V5 = 'active_world_v5';
const BACKUP_KEY_V5 = 'backup_world_v5';
const LS_KEY_V5 = 'eight_save_v5';

const ACTIVE_KEY_V4 = 'active_world_v4';
const BACKUP_KEY_V4 = 'backup_world_v4';
const LS_KEY_V4 = 'eight_save_v4';

const ACTIVE_KEY_V3 = 'active_world_v3';
const BACKUP_KEY_V3 = 'backup_world_v3';
const LS_KEY_V3 = 'eight_save_v3';

// Legacy V1/V2 read-only inspection keys
const LEGACY_ACTIVE_KEY = 'active_world';
const LEGACY_BACKUP_KEY = 'backup_world';
const LEGACY_LS_KEY = 'eight_save_v2';

const AUDIO_KEY = 'audio_settings';

/** Versioned V8 persistent save snapshot for 1024 x 1024 saves (backward compatible with V3–V7) */
export interface WorldSaveDataV8 {
  schemaVersion: 8;
  worldGenVersion: number;
  seed: string;
  worldId?: string;
  worldName?: string;
  migratedFromVersion?: number;
  worldSize: number;
  chunkSize: number;
  clock: {
    day: number;
    minuteOfDay: number;
  };
  player: {
    tileX: number;
    tileY: number;
    facing: FacingDirection;
    survival: SurvivalState;
    inventory: InventorySlot[];
    equipment: EquipmentState;
    selectedQuickFoodId?: string | null;
  };
  changes: SerializedWorldChanges;
  exploration?: SerializedExplorationState;
  weather?: WeatherSavePayload;
  cat?: CatCompanionSavePayload;
  farming?: FarmingSavePayload;
  wildlife?: WildlifeSavePayload;
  effects?: TemporaryEffectsSavePayload;
  ecosystem?: EcosystemSavePayload;
  updatedAt: number;
}

export type WorldSaveDataV5 = WorldSaveDataV8;
export type WorldSaveDataV4 = WorldSaveDataV8;
export type WorldSaveDataV3 = WorldSaveDataV8;

/** Legacy V1/V2 save metadata surfaced safely when incompatible with 1024x1024 world gen */
export interface LegacyIncompatibleSaveInfo {
  schemaVersion: number;
  seed: string;
  day: number;
  worldSize: number;
  worldGenVersion: number;
  updatedAt: number;
}

export interface WorldSaveLoadStatus {
  activeSave: WorldSaveDataV8 | null;
  legacyIncompatible: LegacyIncompatibleSaveInfo | null;
  migratedFromVersion?: number;
}

export function sanitizeWorldName(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const cleaned = raw.replace(/[\r\n\t]+/g, ' ').trim().slice(0, 48);
  return cleaned.length > 0 ? cleaned : undefined;
}

export function sanitizeWorldId(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64);
  return cleaned.length > 0 ? cleaned : undefined;
}

export function createWorldId(seed: string): string {
  const cleanSeed = seed.replace(/[^a-zA-Z0-9]/g, '').slice(0, 12) || 'WORLD';
  const rand = Math.floor(Math.random() * 0xfffffff).toString(36);
  return `w8_${cleanSeed}_${Date.now().toString(36)}_${rand}`;
}

function inspectLegacyRecord(raw: unknown): LegacyIncompatibleSaveInfo | null {
  if (!raw || typeof raw !== 'object') return null;
  const rec = raw as Record<string, unknown>;
  const seed = typeof rec.seed === 'string' ? rec.seed.trim() : '';
  if (!seed) return null;

  const schemaVersion = Number(rec.schemaVersion ?? 1);
  const worldSize = Number(rec.worldSize ?? 512);
  const worldGenVersion = Number(rec.worldGenVersion ?? (schemaVersion <= 1 ? 1 : 2));

  if (
    schemaVersion >= 3 &&
    schemaVersion <= BALANCE_CONFIG.SAVE_VERSION &&
    worldSize === WORLD_CONFIG.WORLD_SIZE &&
    worldGenVersion >= 3
  ) {
    return null;
  }

  const clk = (rec.clock && typeof rec.clock === 'object' ? rec.clock : {}) as Record<
    string,
    unknown
  >;
  return {
    schemaVersion: Number.isFinite(schemaVersion) ? schemaVersion : 1,
    seed,
    day: Math.max(1, Math.floor(Number(clk.day) || 1)),
    worldSize: Number.isFinite(worldSize) ? worldSize : 512,
    worldGenVersion: Number.isFinite(worldGenVersion) ? worldGenVersion : 1,
    updatedAt: Number(rec.updatedAt) || 0,
  };
}

function migrateNodeStates(rawNodes: unknown): ResourceNodeState[] {
  if (!Array.isArray(rawNodes)) return [];
  const out: ResourceNodeState[] = [];
  for (let i = 0; i < rawNodes.length; i++) {
    const entry = rawNodes[i];
    if (!entry || typeof entry !== 'object') continue;
    const n = entry as Record<string, unknown>;
    if (typeof n.nodeId !== 'string' || n.nodeId.length === 0) continue;

    const harvestedAtGameMin =
      typeof n.harvestedAtGameMin === 'number' && Number.isFinite(n.harvestedAtGameMin)
        ? n.harvestedAtGameMin
        : undefined;
    const cooldownGameMin =
      typeof n.cooldownGameMin === 'number' && Number.isFinite(n.cooldownGameMin)
        ? n.cooldownGameMin
        : undefined;
    const harvestCount =
      typeof n.harvestCount === 'number' && Number.isFinite(n.harvestCount) && n.harvestCount >= 0
        ? Math.floor(n.harvestCount)
        : undefined;
    const hp =
      typeof n.hp === 'number' && Number.isFinite(n.hp)
        ? n.hp
        : undefined;

    // V8 migration fix: legacy harvested relic pickups (v5r_*) must remain permanently depleted
    const isLegacyHarvestedRelic =
      n.nodeId.startsWith('v5r_') && harvestedAtGameMin !== undefined;

    const state: ResourceNodeState = {
      nodeId: n.nodeId,
    };
    if (Boolean(n.depleted) || isLegacyHarvestedRelic) state.depleted = true;
    if (n.isStump === true) state.isStump = true;
    if (hp !== undefined) state.hp = hp;
    if (harvestedAtGameMin !== undefined) state.harvestedAtGameMin = harvestedAtGameMin;
    if (!isLegacyHarvestedRelic && cooldownGameMin !== undefined) {
      state.cooldownGameMin = cooldownGameMin;
    }
    if (harvestCount !== undefined) state.harvestCount = harvestCount;

    out.push(state);
  }
  return out;
}

/**
 * Validate, sanitize, and seamlessly migrate V3–V8 1024x1024 world saves into schemaVersion 8.
 * Rejects saves from newer unsupported schema versions (> 8).
 * Preserves legacy worldGenVersion so pre-V8 worlds remain deterministic when loaded.
 */
export function normalizeSaveRecordV8(raw: unknown): WorldSaveDataV8 | null {
  if (!raw || typeof raw !== 'object') return null;
  const rec = raw as Record<string, unknown>;
  if (typeof rec.seed !== 'string' || rec.seed.trim().length === 0) return null;

  const ver = Number(rec.schemaVersion);
  if (
    !Number.isInteger(ver) ||
    ver < 3 ||
    ver > BALANCE_CONFIG.SAVE_VERSION
  ) {
    return null;
  }

  const worldSize = Number(rec.worldSize);
  const worldGenVersion = Number(rec.worldGenVersion);
  if (worldSize !== WORLD_CONFIG.WORLD_SIZE || !Number.isFinite(worldGenVersion) || worldGenVersion < 3) {
    return null;
  }

  const p = (rec.player && typeof rec.player === 'object'
    ? rec.player
    : {}) as Record<string, unknown>;
  const tileX = Number(p.tileX);
  const tileY = Number(p.tileY);

  const clk = (rec.clock && typeof rec.clock === 'object'
    ? rec.clock
    : {}) as Record<string, unknown>;
  const surv = (p.survival && typeof p.survival === 'object'
    ? p.survival
    : {}) as Partial<SurvivalState>;
  const eq = (p.equipment && typeof p.equipment === 'object'
    ? p.equipment
    : {}) as Partial<EquipmentState>;
  const ch = (rec.changes && typeof rec.changes === 'object'
    ? rec.changes
    : {}) as Partial<SerializedWorldChanges>;

  const validFacings = new Set(['down', 'up', 'left', 'right']);
  const facing: FacingDirection =
    typeof p.facing === 'string' && validFacings.has(p.facing)
      ? (p.facing as FacingDirection)
      : 'down';

  const clamp100 = (v: unknown, fallback: number) => {
    const n = Number(v);
    if (!Number.isFinite(n)) return fallback;
    return Math.max(0, Math.min(100, n));
  };

  const health = clamp100(surv.health, 100);
  const rawMin = Number(clk.minuteOfDay);
  const minuteOfDay = Number.isFinite(rawMin)
    ? ((rawMin % BALANCE_CONFIG.CLOCK.MINUTES_PER_DAY) +
        BALANCE_CONFIG.CLOCK.MINUTES_PER_DAY) %
      BALANCE_CONFIG.CLOCK.MINUTES_PER_DAY
    : BALANCE_CONFIG.CLOCK.START_MINUTE;

  const rawQuickFood = p.selectedQuickFoodId;
  const quickFoodDef = typeof rawQuickFood === 'string' ? getItemDef(rawQuickFood) : undefined;
  const selectedQuickFoodId =
    quickFoodDef && quickFoodDef.consume
      ? quickFoodDef.id
      : null;

  let exploration: SerializedExplorationState | undefined;
  if (rec.exploration && typeof rec.exploration === 'object') {
    const ex = rec.exploration as Record<string, unknown>;
    if (typeof ex.exploredRle === 'string' && Number(ex.gridSize) === WORLD_CONFIG.EXPLORATION.GRID_SIZE) {
      exploration = {
        gridSize: WORLD_CONFIG.EXPLORATION.GRID_SIZE,
        exploredRle: ex.exploredRle,
        discoveredLandmarks: Array.isArray(ex.discoveredLandmarks)
          ? ex.discoveredLandmarks.filter((v): v is string => typeof v === 'string')
          : [],
      };
    }
  }

  const weather =
    rec.weather && typeof rec.weather === 'object'
      ? (rec.weather as WeatherSavePayload)
      : undefined;
  const cat =
    rec.cat && typeof rec.cat === 'object'
      ? (rec.cat as CatCompanionSavePayload)
      : undefined;
  const farming =
    rec.farming && typeof rec.farming === 'object'
      ? (rec.farming as FarmingSavePayload)
      : undefined;
  const wildlife =
    rec.wildlife && typeof rec.wildlife === 'object'
      ? (rec.wildlife as WildlifeSavePayload)
      : undefined;
  const effects =
    rec.effects && typeof rec.effects === 'object'
      ? (rec.effects as TemporaryEffectsSavePayload)
      : undefined;
  const ecosystem =
    rec.ecosystem && typeof rec.ecosystem === 'object'
      ? (rec.ecosystem as EcosystemSavePayload)
      : undefined;

  const existingMigrated = Number(rec.migratedFromVersion);
  const migratedFromVersion =
    ver < 8
      ? ver
      : Number.isInteger(existingMigrated) && existingMigrated >= 3 && existingMigrated < 8
        ? existingMigrated
        : undefined;

  const seed = rec.seed.trim();
  const worldId = sanitizeWorldId(rec.worldId);
  const worldName = sanitizeWorldName(rec.worldName);

  const normalized: WorldSaveDataV8 = {
    schemaVersion: 8,
    worldGenVersion: Math.floor(worldGenVersion),
    seed,
    worldSize: WORLD_CONFIG.WORLD_SIZE,
    chunkSize: Number(rec.chunkSize) || WORLD_CONFIG.CHUNK_SIZE,
    clock: {
      day: Math.max(1, Math.floor(Number(clk.day) || BALANCE_CONFIG.CLOCK.START_DAY)),
      minuteOfDay,
    },
    player: {
      tileX: Number.isFinite(tileX) ? tileX : 512,
      tileY: Number.isFinite(tileY) ? tileY : 512,
      facing,
      survival: {
        health,
        hunger: clamp100(surv.hunger, 100),
        thirst: clamp100(surv.thirst, 100),
        temperature: clamp100(surv.temperature, BALANCE_CONFIG.SURVIVAL.IDEAL_TEMP),
        stamina: clamp100(surv.stamina, 100),
        isDead: health <= 0,
        deathCause: health <= 0 ? String(surv.deathCause || 'Survival hazard') : '',
      },
      inventory: sanitizeSlots(p.inventory, BALANCE_CONFIG.INVENTORY.PLAYER_SLOTS),
      equipment: {
        mainHand: sanitizeSingleSlot(eq.mainHand),
        offHand: sanitizeSingleSlot(eq.offHand),
      },
      selectedQuickFoodId,
    },
    changes: {
      nodes: migrateNodeStates(ch.nodes),
      placedObjects: Array.isArray(ch.placedObjects) ? ch.placedObjects : [],
      droppedItems: Array.isArray(ch.droppedItems) ? ch.droppedItems : [],
      placedTiles: Array.isArray(ch.placedTiles) ? ch.placedTiles : [],
      respawnPoint: ch.respawnPoint && typeof ch.respawnPoint === 'object' ? ch.respawnPoint : null,
      discoveredRecipes: Array.isArray(ch.discoveredRecipes) ? ch.discoveredRecipes : [],
      v72: ch.v72 && typeof ch.v72 === 'object' ? ch.v72 : undefined,
      nextIdCounter: Math.max(1, Math.floor(Number(ch.nextIdCounter) || 1)),
    },
    exploration,
    weather,
    cat,
    farming,
    wildlife,
    effects,
    ecosystem,
    updatedAt: Number(rec.updatedAt) || Date.now(),
  };

  if (worldId) normalized.worldId = worldId;
  if (worldName) normalized.worldName = worldName;
  if (migratedFromVersion !== undefined) normalized.migratedFromVersion = migratedFromVersion;

  return normalized;
}

export const normalizeSaveRecordV5 = normalizeSaveRecordV8;
export const normalizeSaveRecordV4 = normalizeSaveRecordV8;
export const normalizeSaveRecordV3 = normalizeSaveRecordV8;

function openDatabase(): Promise<IDBDatabase | null> {
  if (typeof window === 'undefined' || !('indexedDB' in window)) {
    return Promise.resolve(null);
  }
  return new Promise((resolve) => {
    try {
      const req = window.indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
      req.onblocked = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

function readKey(db: IDBDatabase, key: string): Promise<unknown> {
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(key);
      req.onsuccess = () => resolve(req.result ?? null);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

function writeKey(db: IDBDatabase, key: string, value: unknown): Promise<boolean> {
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(value, key);
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => resolve(false);
      tx.onabort = () => resolve(false);
    } catch {
      resolve(false);
    }
  });
}

function tryReadLocalStorage(key: string): unknown {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

/** Check whether a non-destructive pre-V8 migration backup exists in IndexedDB */
export async function hasPreV8Backup(): Promise<boolean> {
  const db = await openDatabase();
  if (!db) return false;
  const existing = await readKey(db, PRE_V8_BACKUP_KEY);
  return existing !== null && existing !== undefined;
}

/**
 * Inspect V8 saves first, then seamlessly migrate any valid V5/V4/V3 1024x1024 save into V8
 * while preserving a non-destructive copy in `pre_v8_backup_world` (never overwritten once stored).
 * Legacy V1/V2 incompatible saves are surfaced strictly read-only.
 */
export async function loadWorldSaveStatus(): Promise<WorldSaveLoadStatus> {
  const db = await openDatabase();
  const v8Candidates: unknown[] = [];
  const preV8Candidates: unknown[] = [];

  if (db) {
    v8Candidates.push(await readKey(db, ACTIVE_KEY_V8));
    v8Candidates.push(await readKey(db, BACKUP_KEY_V8));
    preV8Candidates.push(await readKey(db, ACTIVE_KEY_V5));
    preV8Candidates.push(await readKey(db, BACKUP_KEY_V5));
    preV8Candidates.push(await readKey(db, ACTIVE_KEY_V4));
    preV8Candidates.push(await readKey(db, BACKUP_KEY_V4));
    preV8Candidates.push(await readKey(db, ACTIVE_KEY_V3));
    preV8Candidates.push(await readKey(db, BACKUP_KEY_V3));
  }
  v8Candidates.push(tryReadLocalStorage(LS_KEY_V8));
  preV8Candidates.push(tryReadLocalStorage(LS_KEY_V5));
  preV8Candidates.push(tryReadLocalStorage(LS_KEY_V4));
  preV8Candidates.push(tryReadLocalStorage(LS_KEY_V3));

  for (const raw of v8Candidates) {
    const normalized = normalizeSaveRecordV8(raw);
    if (normalized) {
      return {
        activeSave: normalized,
        legacyIncompatible: null,
        migratedFromVersion: normalized.migratedFromVersion,
      };
    }
  }

  for (const raw of preV8Candidates) {
    const normalized = normalizeSaveRecordV8(raw);
    if (normalized) {
      // Preserve untouched raw pre-V8 record once before any V8 save runs
      if (db && raw && typeof raw === 'object') {
        const existingBackup = await readKey(db, PRE_V8_BACKUP_KEY);
        if (!existingBackup) {
          await writeKey(db, PRE_V8_BACKUP_KEY, {
            backedUpAt: Date.now(),
            rawSave: raw,
          });
        }
      }
      return {
        activeSave: normalized,
        legacyIncompatible: null,
        migratedFromVersion: normalized.migratedFromVersion,
      };
    }
  }

  const legacyCandidates: unknown[] = [...v8Candidates, ...preV8Candidates];
  if (db) {
    legacyCandidates.push(await readKey(db, LEGACY_ACTIVE_KEY));
    legacyCandidates.push(await readKey(db, LEGACY_BACKUP_KEY));
  }
  legacyCandidates.push(tryReadLocalStorage(LEGACY_LS_KEY));

  for (const raw of legacyCandidates) {
    const legacy = inspectLegacyRecord(raw);
    if (legacy) {
      return { activeSave: null, legacyIncompatible: legacy };
    }
  }

  return { activeSave: null, legacyIncompatible: null };
}

export async function loadActiveWorldSave(): Promise<WorldSaveDataV8 | null> {
  const status = await loadWorldSaveStatus();
  return status.activeSave;
}

export async function saveActiveWorld(data: WorldSaveDataV8): Promise<boolean> {
  const payload: WorldSaveDataV8 = {
    ...data,
    schemaVersion: 8,
    worldGenVersion: data.worldGenVersion || BALANCE_CONFIG.WORLD_GEN_VERSION,
    worldSize: WORLD_CONFIG.WORLD_SIZE,
    worldId: sanitizeWorldId(data.worldId) ?? createWorldId(data.seed),
    worldName: sanitizeWorldName(data.worldName),
    updatedAt: Date.now(),
  };

  let saved = false;
  const db = await openDatabase();
  if (db) {
    try {
      saved = await new Promise<boolean>((resolve) => {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        const store = tx.objectStore(STORE_NAME);
        const getReq = store.get(ACTIVE_KEY_V8);
        getReq.onsuccess = () => {
          if (getReq.result) {
            store.put(getReq.result, BACKUP_KEY_V8);
          }
          store.put(payload, ACTIVE_KEY_V8);
        };
        getReq.onerror = () => {
          store.put(payload, ACTIVE_KEY_V8);
        };
        tx.oncomplete = () => resolve(true);
        tx.onerror = () => resolve(false);
        tx.onabort = () => resolve(false);
      });
    } catch {
      saved = false;
    }
  }

  // Fallback to synchronous localStorage ONLY if IndexedDB is unavailable or failed,
  // avoiding main-thread JSON.stringify + localStorage stalls during active gameplay.
  if (!saved && typeof window !== 'undefined') {
    try {
      const json = JSON.stringify(payload);
      if (json.length < 2_400_000) {
        window.localStorage.setItem(LS_KEY_V8, json);
        saved = true;
      }
    } catch {
      // ignore quota errors
    }
  }

  return saved;
}

/**
 * Safely persist a validated imported world save, automatically rotating any current
 * active V8 world into `backup_world_v8` first so accidental data loss is avoided.
 */
export async function saveImportedWorld(
  data: WorldSaveDataV8
): Promise<{ ok: boolean; savedData?: WorldSaveDataV8; error?: string }> {
  const normalized = normalizeSaveRecordV8(data);
  if (!normalized) {
    return {
      ok: false,
      error: 'Imported world failed validation during save normalization.',
    };
  }
  const ok = await saveActiveWorld(normalized);
  if (!ok) {
    return {
      ok: false,
      error: 'Browser storage could not save the imported world (quota may be exceeded or storage disabled).',
    };
  }
  return { ok: true, savedData: normalized };
}

export async function loadAudioSettings(): Promise<AudioSettings> {
  const db = await openDatabase();
  let raw: unknown = null;
  if (db) {
    raw = await readKey(db, AUDIO_KEY);
  }
  if (!raw) {
    raw = tryReadLocalStorage('eight_audio_v2');
  }
  if (!raw || typeof raw !== 'object') return { ...DEFAULT_AUDIO_SETTINGS };
  const s = raw as Partial<AudioSettings>;
  const c = (v: unknown, fb: number) => {
    const n = Number(v);
    return Number.isFinite(n) ? Math.max(0, Math.min(1, n)) : fb;
  };
  return {
    masterVolume: c(s.masterVolume, DEFAULT_AUDIO_SETTINGS.masterVolume),
    sfxVolume: c(s.sfxVolume, DEFAULT_AUDIO_SETTINGS.sfxVolume),
    ambientVolume: c(s.ambientVolume, DEFAULT_AUDIO_SETTINGS.ambientVolume),
    muted: Boolean(s.muted),
  };
}

export async function saveAudioSettings(settings: AudioSettings): Promise<void> {
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem('eight_audio_v2', JSON.stringify(settings));
    } catch {
      // ignore
    }
  }
  const db = await openDatabase();
  if (!db) return;
  try {
    await new Promise<void>((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(settings, AUDIO_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  } catch {
    // ignore
  }
}
