import { BALANCE_CONFIG } from '../config/balanceConfig';
import { formatGameTime12h } from '../systems/GameClock';
import { DAYS_PER_SEASON, SEASON_LABELS, SEASON_ORDER } from '../systems/SeasonalManager';
import {
  createWorldId,
  normalizeSaveRecordV8,
  sanitizeWorldId,
  sanitizeWorldName,
  WorldSaveDataV8,
} from './WorldPersistence';

export const EIGHT_WORLD_FORMAT = 'EIGHT_WORLD' as const;
export const EIGHT_WORLD_FORMAT_VERSION = 1 as const;
export const EIGHT_GAME_VERSION = '8.0.0' as const;
export const MAX_WORLD_FILE_BYTES = 25 * 1024 * 1024; // 25 MB safety limit

const DANGEROUS_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

export type TransferProgressCallback = (pct: number, label: string) => void;

export interface WorldExportMetadata {
  worldId: string;
  worldName: string;
  seed: string;
  worldSize: number;
  chunkSize: number;
  worldGenVersion: number;
  schemaVersion: number;
  day: number;
  minuteOfDay: number;
  formattedTime: string;
  seasonLabel: string;
  updatedAt: number;
  counts: {
    buildings: number;
    workstations: number;
    farmPlots: number;
    modifiedNodes: number;
    inventoryItems: number;
    discoveredLandmarks: number;
    hasExplorationMap: boolean;
  };
}

export interface EightWorldBundleV1 {
  format: typeof EIGHT_WORLD_FORMAT;
  formatVersion: typeof EIGHT_WORLD_FORMAT_VERSION;
  gameVersion: string;
  minGameVersion: string;
  exportedAt: string;
  checksumAlgo: 'sha256';
  checksum: string;
  metadata: WorldExportMetadata;
  save: WorldSaveDataV8;
}

export interface WorldExportResult {
  ok: boolean;
  blob?: Blob;
  json?: string;
  filename?: string;
  byteSize?: number;
  checksum?: string;
  metadata?: WorldExportMetadata;
  error?: string;
}

export interface WorldImportPreview {
  worldId: string;
  worldName: string;
  seed: string;
  gameVersion: string;
  formatVersion: number;
  sourceSchemaVersion: number;
  worldGenVersion: number;
  worldSize: number;
  day: number;
  formattedTime: string;
  seasonLabel: string;
  exportedAt: string;
  byteSize: number;
  checksumShort: string;
  checksumVerified: boolean;
  counts: WorldExportMetadata['counts'];
  warnings: string[];
}

export type WorldImportParseResult =
  | { ok: true; preview: WorldImportPreview; save: WorldSaveDataV8 }
  | { ok: false; error: string };

// ── Pure-JS FIPS 180-4 SHA-256 (works reliably in Node, HTTPS, HTTP, and sandboxed iframes) ──
const SHA256_K = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);

export function sha256Hex(input: string): string {
  const bytes = new TextEncoder().encode(input);
  const bitLen = bytes.length * 8;
  const paddedLen = Math.ceil((bytes.length + 9) / 64) * 64;
  const padded = new Uint8Array(paddedLen);
  padded.set(bytes);
  padded[bytes.length] = 0x80;

  const view = new DataView(padded.buffer);
  const highBits = Math.floor(bitLen / 0x100000000);
  const lowBits = bitLen >>> 0;
  view.setUint32(paddedLen - 8, highBits, false);
  view.setUint32(paddedLen - 4, lowBits, false);

  let h0 = 0x6a09e667;
  let h1 = 0xbb67ae85;
  let h2 = 0x3c6ef372;
  let h3 = 0xa54ff53a;
  let h4 = 0x510e527f;
  let h5 = 0x9b05688c;
  let h6 = 0x1f83d9ab;
  let h7 = 0x5be0cd19;

  const w = new Uint32Array(64);

  for (let offset = 0; offset < paddedLen; offset += 64) {
    for (let i = 0; i < 16; i++) {
      w[i] = view.getUint32(offset + i * 4, false);
    }
    for (let i = 16; i < 64; i++) {
      const s0 =
        ((w[i - 15] >>> 7) | (w[i - 15] << 25)) ^
        ((w[i - 15] >>> 18) | (w[i - 15] << 14)) ^
        (w[i - 15] >>> 3);
      const s1 =
        ((w[i - 2] >>> 17) | (w[i - 2] << 15)) ^
        ((w[i - 2] >>> 19) | (w[i - 2] << 13)) ^
        (w[i - 2] >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
    }

    let a = h0;
    let b = h1;
    let c = h2;
    let d = h3;
    let e = h4;
    let f = h5;
    let g = h6;
    let h = h7;

    for (let i = 0; i < 64; i++) {
      const S1 = ((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7));
      const ch = (e & f) ^ (~e & g);
      const temp1 = (h + S1 + ch + SHA256_K[i] + w[i]) >>> 0;
      const S0 = ((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10));
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const temp2 = (S0 + maj) >>> 0;

      h = g;
      g = f;
      f = e;
      e = (d + temp1) >>> 0;
      d = c;
      c = b;
      b = a;
      a = (temp1 + temp2) >>> 0;
    }

    h0 = (h0 + a) >>> 0;
    h1 = (h1 + b) >>> 0;
    h2 = (h2 + c) >>> 0;
    h3 = (h3 + d) >>> 0;
    h4 = (h4 + e) >>> 0;
    h5 = (h5 + f) >>> 0;
    h6 = (h6 + g) >>> 0;
    h7 = (h7 + h) >>> 0;
  }

  return [h0, h1, h2, h3, h4, h5, h6, h7]
    .map((n) => n.toString(16).padStart(8, '0'))
    .join('');
}

/**
 * Recursively clone JSON-like values while stripping prototype-pollution keys
 * (`__proto__`, `constructor`, `prototype`).
 */
export function stripDangerousKeys<T>(value: T): T {
  if (value === null || typeof value !== 'object') {
    return value;
  }
  if (Array.isArray(value)) {
    return value.map((item) => stripDangerousKeys(item)) as unknown as T;
  }
  const src = value as Record<string, unknown>;
  const clean: Record<string, unknown> = {};
  const keys = Object.keys(src);
  for (let i = 0; i < keys.length; i++) {
    const key = keys[i];
    if (DANGEROUS_KEYS.has(key)) continue;
    clean[key] = stripDangerousKeys(src[key]);
  }
  return clean as T;
}

/**
 * Deterministic canonical JSON stringification (sorted object keys) so checksums
 * remain invariant across key ordering / pretty-printing while rejecting any value change.
 */
export function canonicalStringify(value: unknown): string {
  if (value === null) return 'null';
  const t = typeof value;
  if (t === 'number') {
    return Number.isFinite(value) ? JSON.stringify(value) : 'null';
  }
  if (t === 'boolean' || t === 'string') {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    const parts: string[] = [];
    for (let i = 0; i < value.length; i++) {
      const item = value[i];
      parts.push(item === undefined || typeof item === 'function' ? 'null' : canonicalStringify(item));
    }
    return `[${parts.join(',')}]`;
  }
  if (t === 'object') {
    const rec = value as Record<string, unknown>;
    const keys = Object.keys(rec)
      .filter((k) => !DANGEROUS_KEYS.has(k) && rec[k] !== undefined && typeof rec[k] !== 'function')
      .sort();
    const parts: string[] = [];
    for (let i = 0; i < keys.length; i++) {
      const k = keys[i];
      parts.push(`${JSON.stringify(k)}:${canonicalStringify(rec[k])}`);
    }
    return `{${parts.join(',')}}`;
  }
  return 'null';
}

function buildMetadata(save: WorldSaveDataV8, overrideName?: string): WorldExportMetadata {
  const worldName =
    sanitizeWorldName(overrideName) ??
    sanitizeWorldName(save.worldName) ??
    `World ${save.seed}`;
  const worldId = sanitizeWorldId(save.worldId) ?? createWorldId(save.seed);

  const inventoryItems = save.player.inventory.reduce(
    (sum, slot) => sum + (slot && slot.quantity > 0 ? slot.quantity : 0),
    0
  );
  const v72 = save.changes.v72;
  const buildings = Array.isArray(v72?.buildings) ? v72.buildings.length : 0;
  const workstations = Array.isArray(save.changes.placedObjects)
    ? save.changes.placedObjects.length
    : 0;
  const farmPlots = Array.isArray(save.farming?.plots) ? save.farming.plots.length : 0;
  const modifiedNodes = Array.isArray(save.changes.nodes) ? save.changes.nodes.length : 0;
  const baseLandmarks = Array.isArray(save.exploration?.discoveredLandmarks)
    ? save.exploration.discoveredLandmarks.length
    : 0;
  const v72Landmarks = Array.isArray(v72?.landmarks)
    ? v72.landmarks.filter((l) => l && l.discovered).length
    : 0;

  const formattedTime = formatGameTime12h(save.clock.minuteOfDay).formatted;
  const seasonIdx =
    Math.floor((Math.max(1, Math.floor(save.clock.day)) - 1) / DAYS_PER_SEASON) %
    SEASON_ORDER.length;
  const seasonLabel = SEASON_LABELS[SEASON_ORDER[seasonIdx]];

  return {
    worldId,
    worldName,
    seed: save.seed,
    worldSize: save.worldSize,
    chunkSize: save.chunkSize,
    worldGenVersion: save.worldGenVersion,
    schemaVersion: save.schemaVersion,
    day: save.clock.day,
    minuteOfDay: Math.round(save.clock.minuteOfDay),
    formattedTime,
    seasonLabel,
    updatedAt: save.updatedAt || Date.now(),
    counts: {
      buildings,
      workstations,
      farmPlots,
      modifiedNodes,
      inventoryItems,
      discoveredLandmarks: baseLandmarks + v72Landmarks,
      hasExplorationMap: Boolean(save.exploration?.exploredRle),
    },
  };
}

function makeSafeFilename(worldName: string, seed: string, day: number): string {
  const base = (worldName || seed || 'world')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 36);
  const safeBase = base || 'world';
  return `eight-${safeBase}-day${Math.max(1, Math.floor(day))}.eightworld`;
}

export function formatByteSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return '0 B';
  if (bytes < 1024) return `${Math.round(bytes)} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

/**
 * Package a live or persisted world save into a verified `.eightworld` portable bundle.
 */
export async function exportWorldToBundle(
  save: WorldSaveDataV8,
  options?: { worldName?: string; onProgress?: TransferProgressCallback }
): Promise<WorldExportResult> {
  const progress = options?.onProgress;
  try {
    progress?.(12, 'Validating world snapshot...');
    const normalized = normalizeSaveRecordV8(save);
    if (!normalized) {
      return { ok: false, error: 'Current world data is invalid and cannot be exported.' };
    }

    const resolvedName =
      sanitizeWorldName(options?.worldName) ??
      sanitizeWorldName(normalized.worldName) ??
      `World ${normalized.seed}`;
    const resolvedId = sanitizeWorldId(normalized.worldId) ?? createWorldId(normalized.seed);

    const preparedSave: WorldSaveDataV8 = stripDangerousKeys({
      ...normalized,
      worldId: resolvedId,
      worldName: resolvedName,
      updatedAt: Date.now(),
    });

    progress?.(45, 'Computing SHA-256 integrity checksum...');
    const canonicalSave = canonicalStringify(preparedSave);
    const checksum = sha256Hex(canonicalSave);

    progress?.(78, 'Packing .eightworld file...');
    const metadata = buildMetadata(preparedSave, resolvedName);
    const bundle: EightWorldBundleV1 = {
      format: EIGHT_WORLD_FORMAT,
      formatVersion: EIGHT_WORLD_FORMAT_VERSION,
      gameVersion: EIGHT_GAME_VERSION,
      minGameVersion: EIGHT_GAME_VERSION,
      exportedAt: new Date().toISOString(),
      checksumAlgo: 'sha256',
      checksum,
      metadata,
      save: preparedSave,
    };

    const json = JSON.stringify(bundle);
    const byteSize = new TextEncoder().encode(json).length;
    if (byteSize > MAX_WORLD_FILE_BYTES) {
      return {
        ok: false,
        error: `World export exceeds ${formatByteSize(MAX_WORLD_FILE_BYTES)} safety limit (${formatByteSize(byteSize)}).`,
      };
    }

    const filename = makeSafeFilename(resolvedName, preparedSave.seed, preparedSave.clock.day);
    const blob =
      typeof Blob !== 'undefined'
        ? new Blob([json], { type: 'application/json;charset=utf-8' })
        : undefined;

    progress?.(100, 'Export ready');
    return {
      ok: true,
      blob,
      json,
      filename,
      byteSize,
      checksum,
      metadata,
    };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? `Export failed: ${err.message}` : 'Export failed unexpectedly.',
    };
  }
}

/**
 * Trigger a browser download for a generated `.eightworld` Blob.
 * Reports honest failure when browser download APIs are unavailable.
 */
export function triggerWorldFileDownload(
  blob: Blob | undefined,
  filename: string
): { ok: boolean; error?: string } {
  if (!blob || typeof document === 'undefined' || typeof URL === 'undefined' || !URL.createObjectURL) {
    return {
      ok: false,
      error: 'Browser file download is not available in this environment.',
    };
  }
  let url: string | null = null;
  try {
    url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    link.rel = 'noopener';
    link.style.display = 'none';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    window.setTimeout(() => {
      if (url) URL.revokeObjectURL(url);
    }, 10_000);
    return { ok: true };
  } catch (err) {
    if (url) {
      try {
        URL.revokeObjectURL(url);
      } catch {
        // ignore
      }
    }
    return {
      ok: false,
      error: err instanceof Error ? `Download failed: ${err.message}` : 'Could not trigger file download.',
    };
  }
}

/**
 * Parse, sanitize, verify checksum, validate schema/version, and migrate a `.eightworld` file or JSON string.
 */
export async function parseAndValidateWorldFile(
  input: File | string,
  onProgress?: TransferProgressCallback
): Promise<WorldImportParseResult> {
  try {
    onProgress?.(10, 'Reading world file...');
    let rawText: string;
    let byteSize: number;

    if (typeof input === 'string') {
      rawText = input;
      byteSize = new TextEncoder().encode(input).length;
    } else {
      if (input.size <= 0) {
        return { ok: false, error: 'Selected file is empty.' };
      }
      if (input.size > MAX_WORLD_FILE_BYTES) {
        return {
          ok: false,
          error: `File is too large (${formatByteSize(input.size)}). Max supported size is ${formatByteSize(MAX_WORLD_FILE_BYTES)}.`,
        };
      }
      byteSize = input.size;
      rawText = await input.text();
    }

    if (byteSize <= 0 || rawText.trim().length === 0) {
      return { ok: false, error: 'World file contains no data.' };
    }
    if (byteSize > MAX_WORLD_FILE_BYTES) {
      return {
        ok: false,
        error: `World file exceeds ${formatByteSize(MAX_WORLD_FILE_BYTES)} safety limit.`,
      };
    }

    onProgress?.(35, 'Parsing JSON & stripping unsafe keys...');
    let parsedRaw: unknown;
    try {
      parsedRaw = JSON.parse(rawText, (key, value) => {
        if (DANGEROUS_KEYS.has(key)) return undefined;
        return value;
      });
    } catch {
      return {
        ok: false,
        error: 'Malformed file: could not parse JSON. Ensure this is a valid .eightworld export.',
      };
    }

    const parsed = stripDangerousKeys(parsedRaw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return { ok: false, error: 'Invalid .eightworld structure: root must be a JSON object.' };
    }

    const env = parsed as Record<string, unknown>;
    if (env.format !== EIGHT_WORLD_FORMAT) {
      return {
        ok: false,
        error: 'Unrecognized file format. Expected an EIGHT_WORLD (.eightworld) export.',
      };
    }

    const formatVersion = Number(env.formatVersion);
    if (!Number.isInteger(formatVersion) || formatVersion < 1) {
      return { ok: false, error: 'Corrupt world file: missing or invalid format version.' };
    }
    if (formatVersion > EIGHT_WORLD_FORMAT_VERSION) {
      return {
        ok: false,
        error: `Unsupported world format v${formatVersion}. Please update EIGHT to open this file.`,
      };
    }

    if (!env.save || typeof env.save !== 'object' || Array.isArray(env.save)) {
      return { ok: false, error: 'Corrupt world file: missing save payload.' };
    }

    const rawSave = env.save as Record<string, unknown>;
    const sourceSchemaVersion = Number(rawSave.schemaVersion);
    if (!Number.isInteger(sourceSchemaVersion) || sourceSchemaVersion < 1) {
      return { ok: false, error: 'Corrupt world file: invalid save schema version.' };
    }
    if (sourceSchemaVersion > BALANCE_CONFIG.SAVE_VERSION) {
      return {
        ok: false,
        error: `This world save uses schema v${sourceSchemaVersion}, which requires a newer version of EIGHT (current v${BALANCE_CONFIG.SAVE_VERSION}).`,
      };
    }
    if (sourceSchemaVersion < 3) {
      return {
        ok: false,
        error: `Legacy V${sourceSchemaVersion} (512×512) saves are incompatible with the 1024×1024 world engine.`,
      };
    }

    onProgress?.(65, 'Verifying SHA-256 checksum...');
    const checksum = typeof env.checksum === 'string' ? env.checksum.trim().toLowerCase() : '';
    const algo = env.checksumAlgo;
    if (algo !== 'sha256' || !/^[0-9a-f]{64}$/.test(checksum)) {
      return {
        ok: false,
        error: 'Integrity check failed: missing or unsupported SHA-256 checksum.',
      };
    }

    const computed = sha256Hex(canonicalStringify(rawSave));
    if (computed !== checksum) {
      return {
        ok: false,
        error: 'Integrity check failed: file checksum mismatch. The world file may be corrupted or modified.',
      };
    }

    onProgress?.(85, 'Validating & migrating world data...');
    const normalized = normalizeSaveRecordV8(rawSave);
    if (!normalized) {
      return {
        ok: false,
        error: 'World payload failed validation (missing seed, invalid world size, or corrupt player data).',
      };
    }

    const rawMeta =
      env.metadata && typeof env.metadata === 'object'
        ? (env.metadata as Record<string, unknown>)
        : {};
    const resolvedName =
      sanitizeWorldName(normalized.worldName) ??
      sanitizeWorldName(rawMeta.worldName) ??
      `World ${normalized.seed}`;
    const resolvedId =
      sanitizeWorldId(normalized.worldId) ??
      sanitizeWorldId(rawMeta.worldId) ??
      createWorldId(normalized.seed);

    const finalSave: WorldSaveDataV8 = {
      ...normalized,
      worldId: resolvedId,
      worldName: resolvedName,
    };

    const meta = buildMetadata(finalSave, resolvedName);
    const warnings: string[] = [];
    if (sourceSchemaVersion < BALANCE_CONFIG.SAVE_VERSION) {
      warnings.push(
        `Will automatically migrate save schema v${sourceSchemaVersion} → v${BALANCE_CONFIG.SAVE_VERSION}.`
      );
    }
    if (finalSave.worldGenVersion < BALANCE_CONFIG.WORLD_GEN_VERSION) {
      warnings.push(
        `Preserves original v${finalSave.worldGenVersion} terrain generator for deterministic compatibility.`
      );
    }

    const gameVersion =
      typeof env.gameVersion === 'string' && env.gameVersion.trim().length > 0
        ? env.gameVersion.trim().slice(0, 24)
        : 'unknown';
    const exportedAt =
      typeof env.exportedAt === 'string' && env.exportedAt.trim().length > 0
        ? env.exportedAt.trim()
        : new Date(meta.updatedAt).toISOString();

    onProgress?.(100, 'World verified');
    return {
      ok: true,
      save: finalSave,
      preview: {
        worldId: meta.worldId,
        worldName: meta.worldName,
        seed: meta.seed,
        gameVersion,
        formatVersion,
        sourceSchemaVersion,
        worldGenVersion: meta.worldGenVersion,
        worldSize: meta.worldSize,
        day: meta.day,
        formattedTime: meta.formattedTime,
        seasonLabel: meta.seasonLabel,
        exportedAt,
        byteSize,
        checksumShort: checksum.slice(0, 12),
        checksumVerified: true,
        counts: meta.counts,
        warnings,
      },
    };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? `Import error: ${err.message}` : 'Failed to inspect world file.',
    };
  }
}
