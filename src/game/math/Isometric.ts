import { WORLD_CONFIG } from '../config/worldConfig';

const { TILE_HALF_W, TILE_HALF_H, ELEV_STEP_PX, CHUNK_SIZE, CHUNKS_PER_SIDE } = WORLD_CONFIG;

export interface ScreenPoint {
  x: number;
  y: number;
}

export interface TilePoint {
  tileX: number;
  tileY: number;
}

/**
 * True 2:1 isometric projection:
 *   screenX = (tileX - tileY) * 32
 *   screenY = (tileX + tileY) * 16
 * Elevation adjustment is applied separately to Y.
 */
export function tileToScreen(tileX: number, tileY: number, elevTier = 0): ScreenPoint {
  return {
    x: (tileX - tileY) * TILE_HALF_W,
    y: (tileX + tileY) * TILE_HALF_H - elevTier * ELEV_STEP_PX,
  };
}

export const tileToIso = tileToScreen;

/**
 * Inverse 2:1 isometric conversion (flat ground plane without elevation offset).
 */
export function screenToTile(screenX: number, screenY: number): TilePoint {
  const a = screenX / TILE_HALF_W;
  const b = screenY / TILE_HALF_H;
  return {
    tileX: (a + b) * 0.5,
    tileY: (b - a) * 0.5,
  };
}

export const isoToTile = screenToTile;

/**
 * Map normalized screen-space directional input (e.g. joystick right = +1, down = +1)
 * to normalized isometric tile-space velocity so screen movement feels natural
 * and diagonal movement is never faster than cardinal movement.
 */
export function screenInputToIsoTileDir(inputX: number, inputY: number): { dx: number; dy: number } {
  const mag = Math.hypot(inputX, inputY);
  if (mag < 1e-4) return { dx: 0, dy: 0 };

  // Normalize if outside unit circle (preserves analog speed on virtual joystick inside circle)
  const scale = mag > 1 ? 1 / mag : 1;
  const sx = inputX * scale;
  const sy = inputY * scale;

  // In 2:1 isometric projection, moving purely right (+sx) increases tileX and decreases tileY;
  // moving purely down (+sy) increases both tileX and tileY.
  const rawDx = sx + sy;
  const rawDy = sy - sx;
  const rawMag = Math.hypot(rawDx, rawDy);
  if (rawMag < 1e-4) return { dx: 0, dy: 0 };

  const strength = Math.min(1, mag);
  return {
    dx: (rawDx / rawMag) * strength,
    dy: (rawDy / rawMag) * strength,
  };
}

/**
 * Ground-anchor-based depth sorting key.
 * Objects with larger (tileX + tileY) sit closer to the camera in front of behind objects.
 * Slight tie-breaking on tileX keeps co-linear objects deterministic without flickering.
 */
export function computeGroundDepth(tileX: number, tileY: number, layerBias = 0): number {
  return (tileX + tileY) * 16 + tileX * 0.001 + layerBias;
}

/**
 * Chunk ground depth key ensuring strictly correct painter's order across chunk seams.
 * Kept far below prop/player depths (> 0).
 */
export function computeChunkGroundDepth(chunkX: number, chunkY: number): number {
  return -200000 + (chunkX + chunkY) * 64 + chunkX * 0.1;
}

export interface ChunkScreenBounds {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

const CHUNK_HALF_SCREEN_W = CHUNK_SIZE * TILE_HALF_W; // 1024
const CHUNK_HALF_SCREEN_H = CHUNK_SIZE * TILE_HALF_H; // 512
const MAX_ELEV_OFFSET_PX = WORLD_CONFIG.MAX_ELEV_TIER * ELEV_STEP_PX; // 96

/**
 * Axis-aligned world-space screen bounding box enclosing a 32x32 isometric chunk
 * (including full 12-tier vertical elevation span and bottom cliff overhang).
 */
export function getChunkScreenBounds(cx: number, cy: number): ChunkScreenBounds {
  const centerX = (cx - cy) * CHUNK_HALF_SCREEN_W;
  const topBaseY = (cx + cy) * CHUNK_HALF_SCREEN_H;
  return {
    left: centerX - CHUNK_HALF_SCREEN_W,
    right: centerX + CHUNK_HALF_SCREEN_W,
    top: topBaseY - MAX_ELEV_OFFSET_PX - 16,
    bottom: topBaseY + CHUNK_HALF_SCREEN_H * 2 + 48,
  };
}

/**
 * Exact Separating-Axis-Theorem (SAT) intersection test between a 45-degree rotated
 * 2:1 isometric chunk diamond (with elevation margin) and an axis-aligned camera view rect.
 * Rejects the ~50% empty off-screen corner chunks produced by naive square tile AABBs.
 */
export function isChunkInViewRect(
  cx: number,
  cy: number,
  viewLeft: number,
  viewTop: number,
  viewRight: number,
  viewBottom: number,
  padX = 128,
  padTop = 152,
  padBottom = 244
): boolean {
  const vl = viewLeft - padX;
  const vr = viewRight + padX;
  const vt = viewTop - padTop;
  const vb = viewBottom + padBottom;

  // Axes 1 & 2: Screen X and Screen Y
  const centerX = (cx - cy) * CHUNK_HALF_SCREEN_W;
  if (centerX + CHUNK_HALF_SCREEN_W < vl || centerX - CHUNK_HALF_SCREEN_W > vr) {
    return false;
  }
  const topBaseY = (cx + cy) * CHUNK_HALF_SCREEN_H;
  if (topBaseY + CHUNK_HALF_SCREEN_H * 2 + 48 < vt || topBaseY - MAX_ELEV_OFFSET_PX - 16 > vb) {
    return false;
  }

  // Axes 3 & 4: Isometric tile U (tileX) and V (tileY), expanding vb for elevated tiles
  const vbElev = vb + MAX_ELEV_OFFSET_PX;
  const minTx = (vl / TILE_HALF_W + vt / TILE_HALF_H) * 0.5;
  const maxTx = (vr / TILE_HALF_W + vbElev / TILE_HALF_H) * 0.5;
  const cMinTx = cx * CHUNK_SIZE;
  const cMaxTx = cMinTx + CHUNK_SIZE;
  if (cMaxTx < minTx || cMinTx > maxTx) return false;

  const minTy = (vt / TILE_HALF_H - vr / TILE_HALF_W) * 0.5;
  const maxTy = (vbElev / TILE_HALF_H - vl / TILE_HALF_W) * 0.5;
  const cMinTy = cy * CHUNK_SIZE;
  const cMaxTy = cMinTy + CHUNK_SIZE;
  if (cMaxTy < minTy || cMinTy > maxTy) return false;

  return true;
}

/**
 * Compute world-space chunk coordinate bounding box intersecting a camera view rectangle.
 */
export function getVisibleChunkRange(
  viewLeft: number,
  viewTop: number,
  viewRight: number,
  viewBottom: number,
  bufferChunks: number,
  padX = 128,
  padTop = 152,
  padBottom = 244
): { minCx: number; maxCx: number; minCy: number; maxCy: number } {
  const vl = viewLeft - padX;
  const vr = viewRight + padX;
  const vt = viewTop - padTop;
  const vb = viewBottom + padBottom + MAX_ELEV_OFFSET_PX;

  const minTx = (vl / TILE_HALF_W + vt / TILE_HALF_H) * 0.5;
  const maxTx = (vr / TILE_HALF_W + vb / TILE_HALF_H) * 0.5;
  const minTy = (vt / TILE_HALF_H - vr / TILE_HALF_W) * 0.5;
  const maxTy = (vb / TILE_HALF_H - vl / TILE_HALF_W) * 0.5;

  return {
    minCx: Math.max(0, Math.floor(minTx / CHUNK_SIZE) - bufferChunks),
    maxCx: Math.min(CHUNKS_PER_SIDE - 1, Math.floor(maxTx / CHUNK_SIZE) + bufferChunks),
    minCy: Math.max(0, Math.floor(minTy / CHUNK_SIZE) - bufferChunks),
    maxCy: Math.min(CHUNKS_PER_SIDE - 1, Math.floor(maxTy / CHUNK_SIZE) + bufferChunks),
  };
}
