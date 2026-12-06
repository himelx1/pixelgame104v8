import Phaser from 'phaser';
import {
  BIOME_TERRAIN_LIST,
  BIOME_WATER_LIST,
  mixRgb,
  packRgba,
  RGB,
  SPECIAL_SURFACE_PALETTE,
} from '../assets/palettes';
import { bayerThreshold, PixelBuffer } from '../assets/PixelCanvas';
import { ensureV5OreTexture, ensureV5PlantTexture } from '../assets/V5WorldSpriteBuilder';
import { WORLD_CONFIG } from '../config/worldConfig';
import { getItemDef, TileSpec } from '../data/ItemRegistry';
import {
  computeChunkGroundDepth,
  computeGroundDepth,
  tileToScreen,
} from '../math/Isometric';
import { hashCoordsFloat, hashCoordsUint32 } from '../math/SeedManager';
import { SeasonalManager, SeasonId, SeasonSnapshot } from '../systems/SeasonalManager';
import { resolveWildPlantState } from '../systems/PlantLifecycleSystem';
import type { WeatherAtmosphere } from '../systems/WeatherManager';
import { WorldStateManager } from '../systems/WorldStateManager';
import type { EcosystemManager } from '../ecosystem/EcosystemManager';
import { getTreeFootprintForProp, resolveCompactTreeCollisionRadius } from '../world/TreeFootprints';
import { generateChunkVegetation } from '../world/VegetationGenerator';
import {
  BiomeId,
  TileFlag,
  VegetationInstance,
  WaterDepth,
  WaterType,
  WorldData,
} from '../world/types';

const CS = WORLD_CONFIG.CHUNK_SIZE; // 32
const ART_SCALE = WORLD_CONFIG.ART_SCALE; // 2
const HALF_W = WORLD_CONFIG.ART_TILE_HALF_W; // 16
const HALF_H = WORLD_CONFIG.ART_TILE_HALF_H; // 8
const ELEV_STEP_ART = WORLD_CONFIG.ELEV_STEP_ART_PX; // 4
const MAX_TIER = WORLD_CONFIG.MAX_ELEV_TIER; // 12

// Exact art-pixel canvas dimensions for a 32x32 isometric chunk at 12 tiers
const TOP_PAD = MAX_TIER * ELEV_STEP_ART + 10; // 58
const BOT_PAD = MAX_TIER * ELEV_STEP_ART + 16; // 64
const CHUNK_ART_W = CS * WORLD_CONFIG.ART_TILE_W; // 1024
const CHUNK_ART_H = TOP_PAD + CS * WORLD_CONFIG.ART_TILE_H + BOT_PAD; // 634
const CHUNK_ORIGIN_X = CS * HALF_W; // 512

const ISO_ROW_HALF = new Int8Array([
  2, 4, 6, 8, 10, 12, 14, 16,
  16, 14, 12, 10, 8, 6, 4, 2,
]);

// Reusable scratch pixel buffer to avoid heap allocation on every chunk bake
const scratchBuffer = new PixelBuffer(CHUNK_ART_W, CHUNK_ART_H);

export interface ChunkAppearanceState {
  season: SeasonId;
  springWeight: number;
  summerWeight: number;
  autumnWeight: number;
  winterWeight: number;
  wetness: number; // 0..1
  snowAccumulation: number; // 0..1
  key: string;
}

export const DEFAULT_CHUNK_APPEARANCE: ChunkAppearanceState = {
  season: 'spring',
  springWeight: 1,
  summerWeight: 0,
  autumnWeight: 0,
  winterWeight: 0,
  wetness: 0,
  snowAccumulation: 0,
  key: 'spring_0_0_0',
};

export interface WaterfallNode {
  tileX: number;
  tileY: number;
  elevTier: number;
}

export interface RiverFlowTile {
  tileX: number;
  tileY: number;
  elevTier: number;
  flowDir: number;
}

const SPATIAL_CELL = 4; // 4x4 tile buckets inside each 32x32 chunk (8x8 = 64 buckets)
const SPATIAL_DIM = CS / SPATIAL_CELL; // 8

export interface ShoreWaterTile {
  tileX: number;
  tileY: number;
  elevTier: number;
}

export interface LoadedChunk {
  key: string;
  cx: number;
  cy: number;
  textureKey: string;
  dirty: boolean;
  groundImage: Phaser.GameObjects.Image;
  props: VegetationInstance[];
  /** Per-chunk 8x8 spatial hash of VegetationInstances (4x4 tile cells) */
  spatialGrid: VegetationInstance[][];
  propSprites: Phaser.GameObjects.Image[];
  shadowSprites: Phaser.GameObjects.Image[];
  waterfallSprites: Phaser.GameObjects.Sprite[];
  waterfalls: WaterfallNode[];
  riverTiles: RiverFlowTile[];
  lakeTiles: WaterfallNode[];
  shoreWaterTiles: ShoreWaterTile[];
  swayProps: Array<{
    sprite: Phaser.GameObjects.Image;
    prop: VegetationInstance;
    baseRot: number;
    phase: number;
    swayAmount: number;
  }>;
  nodeSpriteMap: Map<
    string,
    {
      prop: VegetationInstance;
      sprite: Phaser.GameObjects.Image;
      shadow: Phaser.GameObjects.Image;
      baseX: number;
      baseAlpha: number;
    }
  >;
}

function buildSpatialGrid(cx: number, cy: number, props: readonly VegetationInstance[]): VegetationInstance[][] {
  const buckets: VegetationInstance[][] = new Array(SPATIAL_DIM * SPATIAL_DIM);
  for (let i = 0; i < buckets.length; i++) buckets[i] = [];
  const startX = cx * CS;
  const startY = cy * CS;
  for (let i = 0; i < props.length; i++) {
    const p = props[i];
    const bx = Math.max(0, Math.min(SPATIAL_DIM - 1, Math.floor((p.tileX - startX) / SPATIAL_CELL)));
    const by = Math.max(0, Math.min(SPATIAL_DIM - 1, Math.floor((p.tileY - startY) / SPATIAL_CELL)));
    buckets[by * SPATIAL_DIM + bx].push(p);
  }
  return buckets;
}

export function chunkKey(cx: number, cy: number): string {
  return `${cx}_${cy}`;
}

function getBiomePair(
  world: WorldData,
  gx: number,
  gy: number
): { b1: number; b2: number; w2: number } {
  const cx = gx < 0 ? 0 : gx >= world.size ? world.size - 1 : gx;
  const cy = gy < 0 ? 0 : gy >= world.size ? world.size - 1 : gy;
  const idx = cy * world.size + cx;
  return {
    b1: world.biome[idx],
    b2: world.secondaryBiome[idx],
    w2: world.secondaryBlend[idx] / 255,
  };
}

/**
 * Sample blended RGB palette color for a tile's primary & secondary biomes.
 */
function samplePaletteColor(
  b1: number,
  b2: number,
  w2: number,
  pick: (c: (typeof BIOME_TERRAIN_LIST)[number]) => RGB
): RGB {
  const c1 = pick(BIOME_TERRAIN_LIST[b1] ?? BIOME_TERRAIN_LIST[0]);
  if (w2 <= 0.02 || b1 === b2) return c1;
  const c2 = pick(BIOME_TERRAIN_LIST[b2] ?? BIOME_TERRAIN_LIST[0]);
  return mixRgb(c1, c2, w2);
}

/**
 * Rasterize a stepped isometric front-left or front-right cliff wall with natural
 * horizontal rock/earth strata, crisp shading, dark rim, and overhanging top lip.
 */
function drawCliffSide(
  buf: PixelBuffer,
  topX: number,
  topY: number,
  dropPx: number,
  side: 'left' | 'right',
  b1: number,
  b2: number,
  w2: number,
  gx: number,
  gy: number,
  seed: number
): void {
  const baseRgb = samplePaletteColor(b1, b2, w2, (p) =>
    side === 'left' ? p.cliffLeft : p.cliffRight
  );
  const darkRgb = samplePaletteColor(b1, b2, w2, (p) =>
    side === 'left' ? p.cliffLeftDark : p.cliffRightDark
  );
  const lipRgb = samplePaletteColor(b1, b2, w2, (p) => p.cliffLip);
  const outRgb = samplePaletteColor(b1, b2, w2, (p) => p.cliffOutline);

  const cBase = packRgba(baseRgb[0], baseRgb[1], baseRgb[2]);
  const cDark = packRgba(darkRgb[0], darkRgb[1], darkRgb[2]);
  const cLip = packRgba(lipRgb[0], lipRgb[1], lipRgb[2]);
  const cOut = packRgba(outRgb[0], outRgb[1], outRgb[2]);

  for (let i = 0; i < 16; i++) {
    const px = side === 'left' ? topX - 16 + i : topX + i;
    const edgeY = side === 'left' ? topY + 8 + (i >> 1) : topY + 15 - (i >> 1);
    const lipExtra = ((gx * 5 + gy * 7 + i * 3 + seed) & 3) === 0 ? 1 : 0;

    for (let d = 0; d < dropPx; d++) {
      const py = edgeY + 1 + d;
      if (d === dropPx - 1) {
        buf.set(px, py, cOut);
      } else if (d <= lipExtra && dropPx >= 3) {
        buf.set(px, py, cLip);
      } else {
        const strata = ((d + ((i + gx + gy) >> 2)) % 3) === 0;
        const crack = (i === 5 || i === 11) && d >= 2 && ((gx + gy + d) & 1) === 0;
        buf.set(px, py, strata || crack ? cDark : cBase);
      }
    }
  }
}

/**
 * Draw micro ground decorations across all 9 V3 biomes (meadow wildflowers, jungle ferns,
 * swamp moss, highland pebbles, volcanic cinders, desert ripples, snow sparkles).
 */
function drawTileDecal(
  buf: PixelBuffer,
  cx: number,
  topY: number,
  gx: number,
  gy: number,
  biome: BiomeId,
  vegDens: number,
  nearWater: boolean,
  seed: number,
  app: ChunkAppearanceState
): void {
  const r0 = hashCoordsFloat(seed, gx, gy, 21);
  const ox = Math.floor((hashCoordsFloat(seed, gx, gy, 22) - 0.5) * 14);
  const oy = Math.floor((hashCoordsFloat(seed, gx, gy, 23) - 0.5) * 5);
  const px = cx + ox;
  const py = topY + 8 + oy;

  if (
    biome === BiomeId.Forest ||
    biome === BiomeId.Meadow ||
    biome === BiomeId.FruitGrove ||
    biome === BiomeId.Jungle ||
    biome === BiomeId.Swamp
  ) {
    const baseProb =
      biome === BiomeId.Meadow
        ? 0.48
        : biome === BiomeId.Jungle
          ? 0.44
          : biome === BiomeId.Swamp
            ? 0.36
            : biome === BiomeId.FruitGrove
              ? 0.38
              : 0.32;
    if (r0 < baseProb + vegDens * 0.24 + (nearWater ? 0.16 : 0)) {
      const sens = SeasonalManager.getBiomeSeasonalSensitivity(biome);
      const autumnMix = app.autumnWeight * sens.autumnFoliage;
      const winterMix = Math.max(app.winterWeight * 0.72, app.snowAccumulation) * sens.winterSnow;

      // Scattered fallen autumn leaves in temperate woodlands & groves
      if (autumnMix > 0.35 && (hashCoordsUint32(seed, gx, gy, 29) & 3) === 0) {
        const leafA = (hashCoordsUint32(seed, gx, gy, 30) & 1) === 0 ? packRgba(218, 108, 42) : packRgba(234, 174, 52);
        const leafB = packRgba(174, 64, 34);
        buf.set(px, py, leafA);
        buf.set(px + 2, py - 1, leafB);
        buf.set(px - 2, py + 1, leafA);
        return;
      }

      if (winterMix > 0.58) {
        // Frost/snow dusted grass tuft in winter
        buf.set(px, py, packRgba(176, 198, 214));
        buf.set(px - 1, py - 1, packRgba(224, 240, 250));
        buf.set(px + 1, py - 1, packRgba(198, 220, 236));
        return;
      }

      const dark =
        biome === BiomeId.Swamp
          ? packRgba(52, 74, 42)
          : biome === BiomeId.Jungle
            ? packRgba(22, 92, 46)
            : autumnMix > 0.3
              ? packRgba(118, 92, 38)
              : packRgba(45, 118, 52);
      const mid =
        biome === BiomeId.Swamp
          ? packRgba(78, 102, 56)
          : biome === BiomeId.Jungle
            ? packRgba(38, 134, 62)
            : autumnMix > 0.3
              ? packRgba(162, 124, 48)
              : packRgba(62, 154, 62);
      const light =
        biome === BiomeId.Swamp
          ? packRgba(114, 136, 76)
          : autumnMix > 0.3
            ? packRgba(204, 158, 66)
            : packRgba(158, 232, 118);

      const kind = hashCoordsUint32(seed, gx, gy, 24) % 5;
      const flowerBoost = app.springWeight * sens.springBloom * 0.14;
      const flowerThresh =
        (biome === BiomeId.Meadow ? 0.32 : biome === BiomeId.FruitGrove ? 0.22 : 0.09) + flowerBoost;

      if (kind === 4 && r0 < flowerThresh && autumnMix < 0.45) {
        const sub = hashCoordsUint32(seed, gx, gy, 25) & 3;
        const petal =
          biome === BiomeId.Jungle
            ? packRgba(240, 86, 98)
            : sub === 0
              ? packRgba(248, 214, 110)
              : sub === 1
                ? packRgba(174, 198, 252)
                : packRgba(252, 250, 240);
        const core = packRgba(242, 184, 52);
        buf.set(px, py, core);
        buf.set(px - 1, py, petal);
        buf.set(px + 1, py, petal);
        buf.set(px, py - 1, petal);
        buf.set(px, py + 1, petal);
      } else if (kind === 3 && nearWater) {
        const reedD = packRgba(42, 102, 54);
        const reedL = packRgba(92, 168, 78);
        buf.set(px, py, reedD);
        buf.set(px, py - 1, reedD);
        buf.set(px, py - 2, reedL);
        buf.set(px, py - 3, packRgba(122, 82, 48));
        buf.set(px + 2, py, reedD);
        buf.set(px + 2, py - 1, reedL);
      } else if (kind === 2) {
        buf.set(px - 1, py, dark);
        buf.set(px, py, dark);
        buf.set(px + 1, py, dark);
        buf.set(px - 1, py - 1, mid);
        buf.set(px, py - 2, light);
        buf.set(px + 1, py - 1, mid);
      } else {
        buf.set(px, py, dark);
        buf.set(px - 1, py - 1, mid);
        buf.set(px + 1, py - 1, mid);
        buf.set(px - 2, py - 2, light);
        buf.set(px + 2, py - 2, mid);
      }
      return;
    }
  } else if (biome === BiomeId.Desert) {
    if (r0 < 0.24) {
      const kind = hashCoordsUint32(seed, gx, gy, 26) % 4;
      if (kind === 0) {
        buf.set(px, py, packRgba(142, 106, 62));
        buf.set(px + 1, py, packRgba(118, 86, 48));
        buf.set(px, py - 1, packRgba(184, 146, 94));
      } else if (kind === 1 || kind === 3) {
        const hi = packRgba(249, 234, 184);
        const sh = packRgba(196, 156, 82);
        buf.set(px - 3, py, hi);
        buf.set(px - 2, py, hi);
        buf.set(px - 1, py, hi);
        buf.set(px, py + 1, hi);
        buf.set(px + 1, py + 1, hi);
        buf.set(px - 1, py + 1, sh);
        buf.set(px, py + 2, sh);
      } else {
        const dryD = packRgba(136, 118, 56);
        const dryL = packRgba(176, 158, 78);
        buf.set(px, py, dryD);
        buf.set(px - 1, py - 1, dryL);
        buf.set(px + 1, py - 1, dryD);
      }
    }
  } else if (biome === BiomeId.SnowyMountains) {
    if (r0 < 0.24) {
      const kind = hashCoordsUint32(seed, gx, gy, 27) % 3;
      if (kind === 0) {
        const drift = packRgba(154, 184, 214);
        const crest = packRgba(246, 252, 255);
        buf.set(px - 2, py - 1, crest);
        buf.set(px - 1, py - 1, crest);
        buf.set(px - 2, py, drift);
        buf.set(px - 1, py, drift);
        buf.set(px, py + 1, drift);
        buf.set(px + 1, py + 1, drift);
      } else if (kind === 1) {
        buf.set(px, py, packRgba(255, 255, 255));
        buf.set(px + 1, py, packRgba(226, 244, 255));
      } else {
        buf.set(px, py, packRgba(110, 124, 145));
        buf.set(px + 1, py, packRgba(86, 98, 118));
        buf.set(px, py - 1, packRgba(142, 158, 178));
      }
    }
  } else if (biome === BiomeId.RockyHighlands) {
    if (r0 < 0.30) {
      const sub = hashCoordsUint32(seed, gx, gy, 31) % 3;
      if (sub === 0) {
        buf.set(px, py, packRgba(124, 122, 116));
        buf.set(px + 1, py, packRgba(92, 90, 88));
        buf.set(px, py - 1, packRgba(158, 156, 148));
      } else if (sub === 1) {
        // Fine rock fracture line
        const cr = packRgba(82, 80, 76);
        buf.set(px - 1, py, cr);
        buf.set(px, py, cr);
        buf.set(px + 1, py + 1, cr);
      } else {
        // Hardy highland lichen/moss speck
        buf.set(px, py, packRgba(104, 126, 78));
        buf.set(px + 1, py, packRgba(132, 152, 98));
      }
    }
  } else if (biome === BiomeId.Volcanic) {
    if (r0 < 0.25) {
      // Glowing warm cinder speck or jagged basalt shard
      const glowing = (hashCoordsUint32(seed, gx, gy, 28) & 5) === 0;
      buf.set(px, py, glowing ? packRgba(235, 92, 34) : packRgba(44, 34, 34));
      buf.set(px + 1, py, glowing ? packRgba(255, 168, 56) : packRgba(84, 70, 68));
      if (!glowing) buf.set(px, py - 1, packRgba(98, 82, 78));
    }
  }
}

/**
 * Compute per-tile terrain color at a micro pixel given primary + secondary biome palettes.
 */
function pickBiomeSurfaceRgb(
  biomeIdx: number,
  isSoilPatch: boolean,
  isAlpineRock: boolean,
  patchTone: number,
  dith: number
): RGB {
  const pal = BIOME_TERRAIN_LIST[biomeIdx] ?? BIOME_TERRAIN_LIST[0];
  if (isSoilPatch) {
    return dith > 0.45 ? pal.soil : pal.soilDark;
  }
  if (biomeIdx === BiomeId.SnowyMountains && isAlpineRock) {
    return dith > 0.48 ? pal.soil : pal.soilDark;
  }
  if (patchTone > 0.67 - (dith - 0.5) * 0.16) return pal.light;
  if (patchTone < 0.28 + (dith - 0.5) * 0.16) return pal.dark;
  if (patchTone < 0.47 + (dith - 0.5) * 0.12) return pal.rich;
  return pal.mid;
}

function applySeasonalGroundModulation(
  rgb: RGB,
  biomeIdx: number,
  patchTone: number,
  dith: number,
  tileVar: number,
  app: ChunkAppearanceState
): RGB {
  const sens = SeasonalManager.getBiomeSeasonalSensitivity(biomeIdx as BiomeId);
  let out = rgb;

  // Autumn golden-ochre/warm-olive transition on temperate turf
  const autumnAmt = app.autumnWeight * sens.autumnFoliage;
  if (autumnAmt > 0.08) {
    const autLight: RGB = [204, 154, 72];
    const autMid: RGB = [152, 128, 56];
    const autDark: RGB = [118, 92, 48];
    const autTone = patchTone > 0.6 ? autLight : patchTone < 0.34 ? autDark : autMid;
    out = mixRgb(out, autTone, autumnAmt * 0.62);
  }

  // Winter snow cover (Bayer-dithered patches growing into full blanket as snow accumulates)
  const snowCover = Math.max(app.winterWeight * 0.72, app.snowAccumulation) * sens.winterSnow;
  if (snowCover > 0.14 && biomeIdx !== BiomeId.SnowyMountains) {
    const threshold = clamp01(1.12 - snowCover * 1.15);
    const localSnowScore = (tileVar * 0.55 + patchTone * 0.45) - (dith - 0.5) * 0.22;
    if (localSnowScore > threshold) {
      const sPal = BIOME_TERRAIN_LIST[BiomeId.SnowyMountains];
      const snowCol = dith > 0.6 ? sPal.light : dith < 0.25 ? sPal.rich : sPal.mid;
      out = mixRgb(out, snowCol, Math.min(0.95, 0.55 + snowCover * 0.45));
    } else if (snowCover > 0.35) {
      // Cool frosted cast on exposed turf
      out = mixRgb(out, [174, 194, 208], snowCover * 0.35);
    }
  }

  // Spring subtle fresh emerald bloom
  const springAmt = app.springWeight * sens.springBloom;
  if (springAmt > 0.2 && (biomeIdx === BiomeId.Forest || biomeIdx === BiomeId.Meadow || biomeIdx === BiomeId.FruitGrove)) {
    out = mixRgb(out, [126, 224, 96], springAmt * 0.12);
  }

  return out;
}

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function hexToRgbTuple(hex: string): RGB {
  const clean = hex.replace('#', '');
  const n = parseInt(clean.length === 3 ? clean.replace(/(.)/g, '$1$1') : clean, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function samplePlacedTileRgb(
  spec: TileSpec,
  u: number,
  v: number,
  gpx: number,
  gpy: number,
  dith: number,
  connectN: boolean,
  connectE: boolean,
  connectS: boolean,
  connectW: boolean
): RGB | null {
  const base = hexToRgbTuple(spec.baseColor);
  const acc = hexToRgbTuple(spec.accentColor);
  const brd = hexToRgbTuple(spec.borderColor);
  const dark: RGB = [
    Math.max(0, Math.round(base[0] * 0.74)),
    Math.max(0, Math.round(base[1] * 0.74)),
    Math.max(0, Math.round(base[2] * 0.74)),
  ];
  const hi: RGB = [
    Math.min(255, Math.round(base[0] * 1.15 + 8)),
    Math.min(255, Math.round(base[1] * 1.15 + 8)),
    Math.min(255, Math.round(base[2] * 1.15 + 8)),
  ];

  // Auto-connecting road curbs on unconnected edges
  if (spec.isRoadConnectable) {
    const pad = 0.12;
    const onCurb =
      (!connectW && u < pad) ||
      (!connectE && u > 1 - pad) ||
      (!connectN && v < pad) ||
      (!connectS && v > 1 - pad);
    if (onCurb) return brd;
  }

  if (spec.pattern === 'wood') {
    const seam = (gpy & 3) === 0 || ((gpx + (gpy >> 2) * 5) & 7) === 0;
    if (seam) return dark;
    return (gpy & 7) < 4 ? (dith > 0.65 ? hi : base) : acc;
  }
  if (spec.pattern === 'brick') {
    const row = gpy >> 2;
    const off = (row & 1) * 4;
    const mortar = (gpy & 3) === 0 || ((gpx + off) & 7) === 0;
    if (mortar) return acc;
    return dith > 0.7 ? hi : base;
  }
  if (spec.pattern === 'border') {
    const edge = (gpx & 7) === 0 || (gpy & 7) === 0;
    if (edge) return brd;
    return ((gpx >> 3) + (gpy >> 3)) & 1 ? (dith > 0.5 ? base : acc) : dith > 0.6 ? hi : base;
  }
  if (spec.pattern === 'flower') {
    const m = Math.sin(gpx * 0.5 + gpy * 0.35) > 0.58;
    if (m) return acc;
    return dith > 0.65 ? hi : base;
  }
  if (spec.pattern === 'marble') {
    const vein = ((gpx * 2 + gpy) & 15) === 0;
    if (vein) return brd;
    return dith > 0.72 ? hi : dith < 0.25 ? acc : base;
  }
  if (spec.pattern === 'grass' || spec.pattern === 'dirt') {
    return dith > 0.72 ? hi : dith < 0.25 ? acc : base;
  }
  // stone / cobble / default
  const cobbleSeam = ((gpx * 3 + gpy * 5) & 7) === 0 || ((gpx - gpy * 2) & 7) === 0;
  return cobbleSeam ? dark : dith > 0.68 ? hi : dith < 0.2 ? acc : base;
}

/**
 * Bake all 32 x 32 isometric terrain tiles, 12-tier stepped cliffs, Bayer-dithered
 * 9-biome transitions, paths/mountain trails, frozen ice, glowing lava, seasonal ground,
 * rain wetness/puddles, player-placed roads/tiles, and waterfalls.
 */
function bakeChunkGroundCanvas(
  world: WorldData,
  chunkX: number,
  chunkY: number,
  app: ChunkAppearanceState,
  worldState?: WorldStateManager
): HTMLCanvasElement {
  scratchBuffer.clear();
  const buf = scratchBuffer;
  const size = world.size;
  const startX = chunkX * CS;
  const startY = chunkY * CS;
  const texSeed = (world.rootSeed ^ 0x6a09e667) >>> 0;

  for (let ly = 0; ly < CS; ly++) {
    const gy = startY + ly;
    const rowIdx = gy * size;
    for (let lx = 0; lx < CS; lx++) {
      const gx = startX + lx;
      const idx = rowIdx + gx;

      const tier = world.elevTier[idx];
      const wt = world.waterType[idx] as WaterType;
      const flags = world.tileFlags[idx];
      const isWater = wt !== WaterType.None;
      const isFrozen = isWater && (flags & TileFlag.FrozenWater) !== 0;
      const isLava = !isWater && (flags & TileFlag.Lava) !== 0;
      const isPath = !isWater && !isLava && (flags & TileFlag.Path) !== 0;
      const isTrail =
        !isWater &&
        !isLava &&
        (flags & (TileFlag.MountainTrail | TileFlag.PassRamp)) !== 0;
      const isLandmark = !isWater && !isLava && (flags & TileFlag.Landmark) !== 0;

      const elev = world.elevation[idx];
      const vegDens = world.vegDensity[idx] / 255;

      const ox = (lx - ly) * HALF_W + CHUNK_ORIGIN_X;
      // Liquid water & molten lava sit slightly recessed below bank edges; frozen ice stays nearly flush
      const waterRecess = isFrozen ? 1 : isWater || isLava ? 2 : 0;
      const topY = (lx + ly) * HALF_H + TOP_PAD - tier * ELEV_STEP_ART + waterRecess;

      const centerB = getBiomePair(world, gx, gy);
      const bL = gx > 0 ? world.biome[idx - 1] : centerB.b1;
      const bR = gx < size - 1 ? world.biome[idx + 1] : centerB.b1;
      const bU = gy > 0 ? world.biome[idx - size] : centerB.b1;
      const bD = gy < size - 1 ? world.biome[idx + size] : centerB.b1;

      const wNegX = gx > 0 && world.waterType[idx - 1] !== WaterType.None;
      const wPosX = gx < size - 1 && world.waterType[idx + 1] !== WaterType.None;
      const wNegY = gy > 0 && world.waterType[idx - size] !== WaterType.None;
      const wPosY = gy < size - 1 && world.waterType[idx + size] !== WaterType.None;
      const nearWater = wNegX || wPosX || wNegY || wPosY;

      const lNegX = gx > 0 && (world.tileFlags[idx - 1] & TileFlag.Lava) !== 0;
      const lNegY = gy > 0 && (world.tileFlags[idx - size] & TileFlag.Lava) !== 0;

      const tPosX = gx < size - 1 ? world.elevTier[idx + 1] : tier;
      const tPosY = gy < size - 1 ? world.elevTier[idx + size] : tier;
      const tNegX = gx > 0 ? world.elevTier[idx - 1] : tier;
      const tNegY = gy > 0 ? world.elevTier[idx - size] : tier;

      // 1. Recessed upper bank lips when land lies behind water or lava
      if (isWater || isLava) {
        if ((!wNegX && !lNegX) && tNegX >= tier) {
          const bankRgb = samplePaletteColor(centerB.b1, centerB.b2, centerB.w2, (p) => p.cliffRight);
          const bankOut = samplePaletteColor(centerB.b1, centerB.b2, centerB.w2, (p) => p.cliffOutline);
          const cB = packRgba(bankRgb[0], bankRgb[1], bankRgb[2]);
          const cO = packRgba(bankOut[0], bankOut[1], bankOut[2]);
          for (let i = 0; i < 16; i++) {
            const px = ox - 16 + i;
            const ey = topY + 7 - (i >> 1);
            buf.set(px, ey - 2, cO);
            buf.set(px, ey - 1, cB);
            buf.set(px, ey, cB);
          }
        }
        if ((!wNegY && !lNegY) && tNegY >= tier) {
          const bankRgb = samplePaletteColor(centerB.b1, centerB.b2, centerB.w2, (p) => p.cliffLeft);
          const bankOut = samplePaletteColor(centerB.b1, centerB.b2, centerB.w2, (p) => p.cliffOutline);
          const cB = packRgba(bankRgb[0], bankRgb[1], bankRgb[2]);
          const cO = packRgba(bankOut[0], bankOut[1], bankOut[2]);
          for (let i = 0; i < 16; i++) {
            const px = ox + i;
            const ey = topY + (i >> 1);
            buf.set(px, ey - 2, cO);
            buf.set(px, ey - 1, cB);
            buf.set(px, ey, cB);
          }
        }
      }

      const tileVar = hashCoordsFloat(texSeed, gx, gy, 1);
      const macroVar = Math.sin(gx * 0.21 + Math.cos(gy * 0.17) * 1.4) * 0.5 + 0.5;
      const isSoilPatch = !isWater && !isLava && tileVar > 0.91 && macroVar < 0.34 && elev < 0.72;
      const isAlpineRock = !isWater && !isLava && elev > 0.78 && tileVar + (elev - 0.78) * 2.2 > 0.78;

      const dC = world.waterDepth[idx];
      const dL = gx > 0 ? world.waterDepth[idx - 1] : dC;
      const dR = gx < size - 1 ? world.waterDepth[idx + 1] : dC;
      const dU = gy > 0 ? world.waterDepth[idx - size] : dC;
      const dD = gy < size - 1 ? world.waterDepth[idx + size] : dC;

      const wPal = BIOME_WATER_LIST[centerB.b1] ?? BIOME_WATER_LIST[0];

      const placedTile = !isWater && !isLava ? worldState?.getPlacedTile(gx, gy) : undefined;
      const placedSpec = placedTile ? getItemDef(placedTile.tileItemId)?.tileSpec : undefined;
      const connN = Boolean(placedSpec?.isRoadConnectable && worldState?.getPlacedTile(gx, gy - 1));
      const connE = Boolean(placedSpec?.isRoadConnectable && worldState?.getPlacedTile(gx + 1, gy));
      const connS = Boolean(placedSpec?.isRoadConnectable && worldState?.getPlacedTile(gx, gy + 1));
      const connW = Boolean(placedSpec?.isRoadConnectable && worldState?.getPlacedTile(gx - 1, gy));

      // 2. Rasterize the 32x16 isometric diamond surface
      for (let dy = 0; dy < 16; dy++) {
        const hw = ISO_ROW_HALF[dy];
        const py = topY + dy;
        const xStart = ox - hw;
        const xEnd = ox + hw;

        for (let px = xStart; px < xEnd; px++) {
          const rdx = px - ox + 0.5;
          const rdy = dy + 0.5;
          const u = rdx / 32 + rdy / 16;
          const v = rdy / 16 - rdx / 32;

          const gpx = gx * 16 + Math.floor(u * 16);
          const gpy = gy * 16 + Math.floor(v * 16);
          const dith = bayerThreshold(gpx, gpy);

          if (isLava) {
            const LP = SPECIAL_SURFACE_PALETTE.lava;
            const wave =
              Math.sin(gpx * 0.28 + Math.cos(gpy * 0.22) * 1.6) * 0.5 +
              Math.cos(gpy * 0.31 - gpx * 0.14) * 0.5;
            let rgb: RGB;
            if (wave > 0.72) rgb = LP.core;
            else if (wave > 0.35) rgb = LP.gold;
            else if (wave > -0.15) rgb = LP.orange;
            else if (wave > -0.62) rgb = LP.red;
            else rgb = LP.crust;
            buf.set(px, py, packRgba(rgb[0], rgb[1], rgb[2]));
            continue;
          }

          if (isFrozen) {
            const IP = SPECIAL_SURFACE_PALETTE.ice;
            const crack =
              Math.abs(((gpx * 3 + gpy * 5) % 23) - 11) === 0 ||
              Math.abs(((gpx * 2 - gpy * 4) % 29) - 14) === 0;
            const glint = Math.sin(gpx * 0.35 - gpy * 0.25) > 0.72;
            let rgb: RGB = dC === WaterDepth.Deep ? IP.deep : IP.mid;
            if (crack) rgb = IP.crack;
            else if (glint) rgb = IP.gleam;
            else if (dith > 0.62) rgb = IP.light;
            buf.set(px, py, packRgba(rgb[0], rgb[1], rgb[2]));
            continue;
          }

          if (isWater) {
            const depthVal =
              dC * 0.55 +
              (u < 0.5 ? dL : dR) * 0.225 +
              (v < 0.5 ? dU : dD) * 0.225;

            let rgb: RGB;
            if (depthVal < 1.45 - (dith - 0.5) * 0.35) rgb = wPal.shallow;
            else if (depthVal < 2.38 - (dith - 0.5) * 0.35) rgb = wPal.medium;
            else rgb = wPal.deep;

            const edgeFoam =
              (!wNegX && u < 0.17 + dith * 0.06) ||
              (!wPosX && u > 0.83 - dith * 0.06) ||
              (!wNegY && v < 0.17 + dith * 0.06) ||
              (!wPosY && v > 0.83 - dith * 0.06);

            if (edgeFoam) {
              rgb = mixRgb(rgb, wPal.foam, 0.72);
            } else {
              const waveA = Math.sin(gpx * 0.42 + gpy * 0.28);
              const waveB = Math.sin(gpx * 0.22 - gpy * 0.48 + 1.2);
              const ripple = waveA + waveB;
              if (dC === WaterDepth.Shallow && ripple > 1.48) {
                rgb = mixRgb(rgb, wPal.caustic, 0.62);
              } else if (dC === WaterDepth.Medium && ripple > 1.66) {
                rgb = mixRgb(rgb, wPal.caustic, 0.36);
              } else if (dC === WaterDepth.Deep && ripple > 1.78 && ((gpx + gpy) & 1) === 0) {
                rgb = mixRgb(rgb, wPal.causticDeep, 0.55);
              }
            }

            buf.set(px, py, packRgba(rgb[0], rgb[1], rgb[2]));
            continue;
          }

          // V8 richer non-repetitive land terrain shading with multi-frequency grain + forest humus
          const microWave = Math.sin(gpx * 0.31 + Math.cos(gpy * 0.27) * 1.2) * 0.5 + 0.5;
          const fineGrain = Math.sin(gpx * 0.77 - gpy * 0.63 + tileVar * 6.28) * 0.5 + 0.5;
          const patchTone =
            macroVar * 0.52 + microWave * 0.24 + fineGrain * 0.12 + (tileVar - 0.5) * 0.22;

          let rgb = pickBiomeSurfaceRgb(centerB.b1, isSoilPatch, isAlpineRock, patchTone, dith);
          // Subtle rich humus/loam variation under dense woodlands & swamps (reduces flat grass tiling)
          if (
            !isSoilPatch &&
            vegDens > 0.6 &&
            (centerB.b1 === BiomeId.Forest ||
              centerB.b1 === BiomeId.Jungle ||
              centerB.b1 === BiomeId.Swamp)
          ) {
            const pal = BIOME_TERRAIN_LIST[centerB.b1] ?? BIOME_TERRAIN_LIST[0];
            const humusWeight = Math.min(0.32, (vegDens - 0.6) * 0.72);
            if (dith < humusWeight + 0.18 && patchTone < 0.54) {
              rgb = mixRgb(rgb, pal.soilDark, humusWeight * 0.85);
            }
          }
          // Subtle sunlit dune bands on desert terrain
          if (!isSoilPatch && centerB.b1 === BiomeId.Desert) {
            const dune = Math.sin(gpx * 0.16 + gpy * 0.11 + Math.sin(gpy * 0.05) * 2.0);
            if (dune > 0.55 && dith > 0.35) {
              rgb = mixRgb(rgb, [246, 226, 166], 0.22);
            } else if (dune < -0.58 && dith < 0.65) {
              rgb = mixRgb(rgb, [188, 146, 78], 0.2);
            }
          }
          if (centerB.w2 > 0.04 && centerB.b1 !== centerB.b2) {
            const c2 = pickBiomeSurfaceRgb(centerB.b2, isSoilPatch, isAlpineRock, patchTone, dith);
            const useC2 = dith < centerB.w2;
            rgb = mixRgb(mixRgb(rgb, c2, centerB.w2), useC2 ? c2 : rgb, 0.42);
          }

          // Cross-tile border dither when neighboring tile has a different dominant biome
          if (u < 0.24 && bL !== centerB.b1 && dith < (0.24 - u) * 2.2) {
            rgb = mixRgb(
              rgb,
              pickBiomeSurfaceRgb(bL, isSoilPatch, isAlpineRock, patchTone, dith),
              0.72
            );
          } else if (u > 0.76 && bR !== centerB.b1 && dith < (u - 0.76) * 2.2) {
            rgb = mixRgb(
              rgb,
              pickBiomeSurfaceRgb(bR, isSoilPatch, isAlpineRock, patchTone, dith),
              0.72
            );
          } else if (v < 0.24 && bU !== centerB.b1 && dith < (0.24 - v) * 2.2) {
            rgb = mixRgb(
              rgb,
              pickBiomeSurfaceRgb(bU, isSoilPatch, isAlpineRock, patchTone, dith),
              0.72
            );
          } else if (v > 0.76 && bD !== centerB.b1 && dith < (v - 0.76) * 2.2) {
            rgb = mixRgb(
              rgb,
              pickBiomeSurfaceRgb(bD, isSoilPatch, isAlpineRock, patchTone, dith),
              0.72
            );
          }

          // Organic dirt path & mountain trail wear
          if (isPath || isTrail) {
            const centerDist = Math.max(Math.abs(u - 0.5), Math.abs(v - 0.5));
            const edgeFeather = 0.46 + (dith - 0.5) * 0.22;
            if (centerDist < edgeFeather) {
              if (isTrail) {
                const TP = SPECIAL_SURFACE_PALETTE.trail;
                const trailC =
                  dith > 0.72 ? TP.light : dith < 0.22 ? TP.stone : dith < 0.45 ? TP.dark : TP.mid;
                rgb = mixRgb(rgb, trailC, centerDist < 0.34 ? 0.88 : 0.55);
              } else {
                const PP = SPECIAL_SURFACE_PALETTE.path;
                const pathC =
                  dith > 0.72 ? PP.light : dith < 0.20 ? PP.pebble : dith < 0.44 ? PP.dark : PP.mid;
                rgb = mixRgb(rgb, pathC, centerDist < 0.34 ? 0.90 : 0.58);
              }
            }
          }

          // Landmark ancient flagstone plaza subtle detail
          if (isLandmark) {
            const edge = u < 0.14 || u > 0.86 || v < 0.14 || v > 0.86;
            const flagCol: RGB = edge ? [116, 114, 110] : dith > 0.5 ? [154, 152, 146] : [136, 134, 128];
            rgb = mixRgb(rgb, flagCol, 0.74);
          }

          // Seasonal turf tinting + winter snow blanket (after paths/landmarks so paths stay readable)
          if (!isPath && !isTrail && !isLandmark && !placedSpec) {
            rgb = applySeasonalGroundModulation(
              rgb,
              centerB.b1,
              patchTone,
              dith,
              tileVar,
              app
            );
          }

          if (placedSpec) {
            const tileRgb = samplePlacedTileRgb(
              placedSpec,
              u,
              v,
              gpx,
              gpy,
              dith,
              connN,
              connE,
              connS,
              connW
            );
            if (tileRgb) {
              rgb = tileRgb;
            }
          }

          // Natural two-tone shoreline bank (damp edge right next to water + softer dry rim)
          if (nearWater) {
            const shoreW = 0.3 + (dith - 0.5) * 0.14;
            const edgeProx = Math.max(
              wNegX ? shoreW - u : -1,
              wPosX ? u - (1 - shoreW) : -1,
              wNegY ? shoreW - v : -1,
              wPosY ? v - (1 - shoreW) : -1
            );
            if (edgeProx > 0) {
              const bank = samplePaletteColor(centerB.b1, centerB.b2, centerB.w2, (p) => p.bank);
              const tBank = Math.min(1, edgeProx / 0.22);
              rgb = mixRgb(rgb, bank, 0.48 + tBank * 0.38);
              if (edgeProx > shoreW * 0.55) {
                // Slightly dampened inner shoreline lip
                rgb = [
                  Math.max(0, Math.round(rgb[0] * 0.87)),
                  Math.max(0, Math.round(rgb[1] * 0.89)),
                  Math.max(0, Math.round(rgb[2] * 0.92)),
                ];
              }
            }
          }

          // Rain wetness sheen & pixel puddles on flat non-slope land
          if (app.wetness > 0.16 && centerB.b1 !== BiomeId.SnowyMountains) {
            const wetStrength = centerB.b1 === BiomeId.Desert ? app.wetness * 0.35 : app.wetness;
            if (wetStrength > 0.16) {
              // Rain-darkened ground sheen
              rgb = [
                Math.max(0, Math.round(rgb[0] * (1 - wetStrength * 0.16))),
                Math.max(0, Math.round(rgb[1] * (1 - wetStrength * 0.13))),
                Math.min(255, Math.round(rgb[2] * (1 - wetStrength * 0.06))),
              ];
              // Pixel rain puddles on flat lowland tiles
              const isFlat = tPosX === tier && tPosY === tier && tNegX === tier && tNegY === tier;
              if (
                isFlat &&
                centerB.b1 !== BiomeId.Desert &&
                centerB.b1 !== BiomeId.Volcanic &&
                app.wetness > 0.42 &&
                tileVar > 0.62 &&
                tileVar < 0.84
              ) {
                const pd = Math.hypot((u - 0.5) * 1.1, (v - 0.5) * 1.3);
                if (pd < 0.24 + (app.wetness - 0.42) * 0.24 + (dith - 0.5) * 0.08) {
                  const puddleCol = pd < 0.12 && dith > 0.55 ? wPal.caustic : wPal.shallow;
                  rgb = mixRgb(rgb, puddleCol, 0.64);
                }
              }
            }
          }

          if ((tNegX < tier && u < 0.1) || (tNegY < tier && v < 0.1)) {
            rgb = [
              Math.min(255, rgb[0] + 14),
              Math.min(255, rgb[1] + 14),
              Math.min(255, rgb[2] + 10),
            ];
          }
          if ((tPosX < tier && u > 0.9) || (tPosY < tier && v > 0.9)) {
            rgb = [
              Math.max(0, rgb[0] - 18),
              Math.max(0, rgb[1] - 16),
              Math.max(0, rgb[2] - 12),
            ];
          }

          if ((tNegX > tier && u < 0.22) || (tNegY > tier && v < 0.22)) {
            if (dith > 0.28) {
              rgb = [
                Math.max(0, Math.round(rgb[0] * 0.84)),
                Math.max(0, Math.round(rgb[1] * 0.86)),
                Math.max(0, Math.round(rgb[2] * 0.9)),
              ];
            }
          }

          buf.set(px, py, packRgba(rgb[0], rgb[1], rgb[2]));
        }
      }

      // 3. Micro Ground Decorations
      if (!isWater && !isLava && !isPath && !isTrail && !isLandmark && !isSoilPatch && !isAlpineRock && !placedSpec) {
        drawTileDecal(buf, ox, topY, gx, gy, centerB.b1 as BiomeId, vegDens, nearWater, texSeed, app);
      }

      // 4. Stepped Isometric Cliff Faces
      if (!isWater && !isLava) {
        const dropLeftTiers = tier - tPosY;
        const dropLeftVoid = wPosY || (gx < size && gy + 1 < size && (world.tileFlags[idx + size] & TileFlag.Lava) !== 0);
        if (dropLeftTiers > 0 || (dropLeftTiers === 0 && dropLeftVoid)) {
          const dropPx = dropLeftTiers * ELEV_STEP_ART + (dropLeftVoid ? 2 : 0);
          drawCliffSide(buf, ox, topY, dropPx, 'left', centerB.b1, centerB.b2, centerB.w2, gx, gy, texSeed);
        }

        const dropRightTiers = tier - tPosX;
        const dropRightVoid = wPosX || (gx + 1 < size && (world.tileFlags[idx + 1] & TileFlag.Lava) !== 0);
        if (dropRightTiers > 0 || (dropRightTiers === 0 && dropRightVoid)) {
          const dropPx = dropRightTiers * ELEV_STEP_ART + (dropRightVoid ? 2 : 0);
          drawCliffSide(buf, ox, topY, dropPx, 'right', centerB.b1, centerB.b2, centerB.w2, gx, gy, texSeed);
        }
      } else if (isWater) {
        const wfMask = world.waterfallMask[idx];
        const dropL = tier - tPosY;
        const dropR = tier - tPosX;
        if ((wfMask & 1) !== 0 && dropL > 0) {
          const rockRgb = samplePaletteColor(centerB.b1, centerB.b2, centerB.w2, (p) => p.cliffLeftDark);
          const pRock = packRgba(rockRgb[0], rockRgb[1], rockRgb[2]);
          const pF = packRgba(wPal.foam[0], wPal.foam[1], wPal.foam[2]);
          const pM = packRgba(wPal.shallow[0], wPal.shallow[1], wPal.shallow[2]);
          const dropPx = dropL * ELEV_STEP_ART + 2;
          for (let i = 0; i < 16; i++) {
            const px = ox - 16 + i;
            const ey = topY + 8 + (i >> 1);
            const inChute = i >= 2 && i <= 13;
            for (let d = 0; d < dropPx; d++) {
              if (!inChute) buf.set(px, ey + 1 + d, pRock);
              else buf.set(px, ey + 1 + d, d === 0 || ((i + d) & 1) === 0 ? pF : pM);
            }
          }
        }
        if ((wfMask & 2) !== 0 && dropR > 0) {
          const rockRgb = samplePaletteColor(centerB.b1, centerB.b2, centerB.w2, (p) => p.cliffRightDark);
          const pRock = packRgba(rockRgb[0], rockRgb[1], rockRgb[2]);
          const pF = packRgba(wPal.foam[0], wPal.foam[1], wPal.foam[2]);
          const pM = packRgba(wPal.medium[0], wPal.medium[1], wPal.medium[2]);
          const dropPx = dropR * ELEV_STEP_ART + 2;
          for (let i = 0; i < 16; i++) {
            const px = ox + i;
            const ey = topY + 15 - (i >> 1);
            const inChute = i >= 2 && i <= 13;
            for (let d = 0; d < dropPx; d++) {
              if (!inChute) buf.set(px, ey + 1 + d, pRock);
              else buf.set(px, ey + 1 + d, d === 0 || ((i + d) & 1) === 0 ? pF : pM);
            }
          }
        }
      }
    }
  }

  return buf.toCanvas(1);
}

/**
 * Manages visible 32x32 chunk loading across the 1024 x 1024 V3 world with bounded prop LRU caching,
 * ground texture baking, deterministic vegetation instantiation, collision queries, and GPU cleanup.
 */
export class ChunkManager {
  private readonly scene: Phaser.Scene;
  private world: WorldData;
  private worldState: WorldStateManager;
  private eco?: EcosystemManager;
  private seasonSnap?: SeasonSnapshot;
  private weatherSnap?: WeatherAtmosphere;
  private currentGameMin = 0;
  private appearance: ChunkAppearanceState = DEFAULT_CHUNK_APPEARANCE;
  private readonly loaded = new Map<string, LoadedChunk>();
  private readonly propCache = new Map<string, VegetationInstance[]>();
  private generationToken = 0;

  constructor(
    scene: Phaser.Scene,
    world: WorldData,
    worldState: WorldStateManager,
    initialGameMin = 0,
    eco?: EcosystemManager
  ) {
    this.scene = scene;
    this.world = world;
    this.worldState = worldState;
    this.currentGameMin = initialGameMin;
    this.eco = eco;
  }

  public setWorld(nextWorld: WorldData, initialGameMin = 0, eco?: EcosystemManager): void {
    this.clearAll();
    this.world = nextWorld;
    this.currentGameMin = initialGameMin;
    if (eco !== undefined) this.eco = eco;
    this.generationToken++;
  }

  public setEcosystemContext(
    eco: EcosystemManager,
    seasonSnap?: SeasonSnapshot,
    weatherSnap?: WeatherAtmosphere
  ): void {
    this.eco = eco;
    if (seasonSnap) this.seasonSnap = seasonSnap;
    if (weatherSnap) this.weatherSnap = weatherSnap;
  }

  public getLoadedChunkKeys(): IterableIterator<string> {
    return this.loaded.keys();
  }

  public getLoadedEcoChunkKeys(): string[] {
    const out: string[] = [];
    for (const chunk of this.loaded.values()) {
      out.push(`${chunk.cx},${chunk.cy}`);
    }
    return out;
  }

  public setCurrentGameMin(totalGameMin: number): void {
    this.currentGameMin = totalGameMin;
  }

  /**
   * Update seasonal + weather ground appearance; if quantized visual state changed,
   * flag loaded chunks dirty for staggered 1-per-frame re-baking without hitches.
   */
  public setAppearanceState(next: ChunkAppearanceState): void {
    if (next.key === this.appearance.key) return;
    this.appearance = next;
    for (const chunk of this.loaded.values()) {
      chunk.dirty = true;
    }
  }

  public invalidateChunkAtTile(gx: number, gy: number): void {
    const cx = Math.floor(gx / CS);
    const cy = Math.floor(gy / CS);
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        if (dx !== 0 && dy !== 0) continue;
        const c = this.loaded.get(chunkKey(cx + dx, cy + dy));
        if (c && (dx === 0 && dy === 0 || gx % CS === 0 || gx % CS === CS - 1 || gy % CS === 0 || gy % CS === CS - 1)) {
          c.dirty = true;
        }
      }
    }
  }

  private ensurePropTexture(texKey: string, prop: VegetationInstance): string {
    if (this.scene.textures.exists(texKey)) return texKey;
    if (texKey.startsWith('rock_')) {
      const m = /^rock_([a-z]+)_(\d+)$/.exec(texKey);
      if (m) return ensureV5OreTexture(this.scene, m[1], Number(m[2]) || 0);
    }
    if (texKey.startsWith('v5_plant_') && prop.dropItemId) {
      const ready = texKey.endsWith('_ready');
      return ensureV5PlantTexture(this.scene, prop.dropItemId, ready);
    }
    return texKey;
  }

  public get loadedCount(): number {
    return this.loaded.size;
  }

  public getLoadedChunksIterable(): IterableIterator<LoadedChunk> {
    return this.loaded.values();
  }

  public getEffectiveCollisionRadius(prop: VegetationInstance): number {
    const st = this.worldState.getNodeState(prop.nodeId);
    if (st?.depleted || st?.isStump) return 0;
    if (this.eco) {
      const vis = this.eco.resolvePropVisualState(prop, this.seasonSnap);
      if (vis.prop.kind === 'tree') {
        return resolveCompactTreeCollisionRadius(vis.prop, vis.scaleMult);
      }
      return vis.prop.collisionRadius;
    }
    if (prop.kind === 'tree') {
      return resolveCompactTreeCollisionRadius(prop, prop.scale);
    }
    return prop.collisionRadius;
  }

  /**
   * Resolve seasonal foliage variant for temperate trees & shrubs while keeping
   * evergreens, jungle palms, desert cacti, and fruit trees true to their species.
   */
  private resolveSeasonalPropTexture(prop: VegetationInstance): string {
    const gx = Math.min(this.world.size - 1, Math.max(0, Math.floor(prop.tileX)));
    const gy = Math.min(this.world.size - 1, Math.max(0, Math.floor(prop.tileY)));
    const biome = this.world.biome[gy * this.world.size + gx] as BiomeId;
    const sens = SeasonalManager.getBiomeSeasonalSensitivity(biome);

    if (prop.kind === 'tree' && prop.resourceKind === 'tree') {
      const k = prop.textureKey;
      // Temperate deciduous silhouettes adapt to Autumn and Winter
      if (sens.autumnFoliage >= 0.45 && this.appearance.autumnWeight > 0.42) {
        if (k.startsWith('tree_normal_green_') || k.startsWith('tree_normal_deep_') || k.startsWith('tree_oak_') || k.startsWith('tree_birch_')) {
          const sil = k.slice(-1);
          const pick = (prop.id & 1) === 0 ? 'autumn_orange' : 'autumn_yellow';
          return `tree_${pick}_${sil}`;
        }
      }
      if (sens.winterSnow >= 0.45 && Math.max(this.appearance.winterWeight * 0.75, this.appearance.snowAccumulation) > 0.52) {
        const sil = k.slice(-1);
        if (k.startsWith('tree_pine_') && !k.startsWith('tree_pine_snow_')) {
          return `tree_pine_snow_${sil}`;
        }
        if (k.startsWith('tree_normal_') || k.startsWith('tree_oak_') || k.startsWith('tree_birch_')) {
          return `tree_${(prop.id & 1) === 0 ? 'winter_bare' : 'snow_frosted'}_${sil}`;
        }
      }
    } else if (prop.kind === 'bush' && prop.resourceKind === 'decor') {
      if (sens.winterSnow >= 0.45 && Math.max(this.appearance.winterWeight * 0.75, this.appearance.snowAccumulation) > 0.55) {
        if (prop.textureKey === 'bush_green_0' || prop.textureKey === 'bush_flower') return 'bush_snow_0';
        if (prop.textureKey === 'bush_green_1') return 'bush_snow_1';
      }
    }
    return prop.textureKey;
  }

  private applyNodeVisual(
    prop: VegetationInstance,
    sprite: Phaser.GameObjects.Image,
    shadow: Phaser.GameObjects.Image
  ): number {
    const st = this.worldState.getNodeState(prop.nodeId);

    if (st?.depleted) {
      sprite.setVisible(false);
      shadow.setVisible(false);
      return 1;
    }

    if (this.eco) {
      const vis = this.eco.resolvePropVisualState(prop, this.seasonSnap);
      if (st?.isStump) {
        const tex = this.ensurePropTexture(vis.prop.textureKey, vis.prop);
        sprite
          .setTexture(tex)
          .setOrigin(0.5, 0.86)
          .setScale(vis.scaleMult)
          .clearTint()
          .setAlpha(vis.alpha)
          .setVisible(true);
        shadow.setTexture('shadow_small').setScale(0.75).setVisible(true);
        return vis.alpha;
      }

      const isCustomEcoStage =
        vis.prop.textureKey.startsWith('eco_') || vis.prop.kind === 'log';
      if (isCustomEcoStage) {
        const anchorY = vis.prop.kind === 'tree' ? 0.925 : vis.prop.kind === 'log' ? 0.82 : 0.86;
        const resolved = this.ensurePropTexture(vis.prop.textureKey, vis.prop);
        sprite
          .setTexture(resolved)
          .setOrigin(0.5, anchorY)
          .setScale(prop.scale * vis.scaleMult)
          .setAlpha(vis.alpha)
          .setVisible(true);
        if (vis.tintHex !== undefined) sprite.setTint(vis.tintHex);
        else sprite.clearTint();
        shadow
          .setTexture(prop.shadowKey)
          .setScale(prop.shadowScale * vis.scaleMult)
          .setVisible(vis.scaleMult >= 0.45);
        return vis.alpha;
      }
    }

    if (st?.isStump) {
      sprite.setTexture('tree_stump').setOrigin(0.5, 0.86).setScale(1).setAlpha(1).setVisible(true);
      shadow.setTexture('shadow_small').setScale(0.75).setVisible(true);
      return 1;
    }

    // V8 universal plant lifecycle visual resolution (multi-stage regrowth + zero phantom produce)
    const plantState = resolveWildPlantState(prop, st, this.currentGameMin, this.seasonSnap?.season);
    if (!plantState.harvestable) {
      if (plantState.visibleProduceState === 'depleted') {
        sprite.setVisible(false);
        shadow.setVisible(false);
        return 1;
      }
      if (prop.emptyTextureKey) {
        const anchorY = prop.kind === 'tree' ? 0.925 : 0.86;
        const resolvedEmpty = this.ensurePropTexture(prop.emptyTextureKey, prop);
        const stageScale = prop.scale * plantState.regrowthScaleMult;
        sprite
          .setTexture(resolvedEmpty)
          .setOrigin(0.5, anchorY)
          .setScale(stageScale)
          .clearTint()
          .setAlpha(1)
          .setVisible(true);
        shadow
          .setTexture(prop.shadowKey)
          .setScale(prop.shadowScale * (prop.kind === 'tree' ? 1 : plantState.regrowthScaleMult))
          .setVisible(true);
      } else {
        sprite.setVisible(false);
        shadow.setVisible(false);
      }
      return 1;
    }

    const anchorY = prop.kind === 'tree' ? 0.925 : prop.kind === 'log' ? 0.82 : 0.86;
    const texKey = this.ensurePropTexture(this.resolveSeasonalPropTexture(prop), prop);
    sprite
      .setTexture(texKey)
      .setOrigin(0.5, anchorY)
      .setScale(prop.scale)
      .clearTint()
      .setAlpha(1)
      .setVisible(true);
    shadow.setTexture(prop.shadowKey).setScale(prop.shadowScale).setVisible(true);
    return 1;
  }

  public refreshNodeVisual(nodeId: string): void {
    for (const chunk of this.loaded.values()) {
      const entry = chunk.nodeSpriteMap.get(nodeId);
      if (entry) {
        entry.baseAlpha = this.applyNodeVisual(entry.prop, entry.sprite, entry.shadow);
        return;
      }
    }
  }

  /**
   * Sync any ecosystem-driven texture transitions or newly germinated seeds inside loaded chunks.
   */
  public syncEcosystemVisualChanges(): void {
    if (!this.eco) return;
    const dirtyIds = this.eco.consumeDirtyVisualIds();
    for (let i = 0; i < dirtyIds.length; i++) {
      this.refreshNodeVisual(dirtyIds[i]);
    }
    const dirtyChunks = this.eco.consumeDirtyChunkKeys();
    for (let i = 0; i < dirtyChunks.length; i++) {
      const [cxStr, cyStr] = dirtyChunks[i].split(',');
      const rKey = `${cxStr}_${cyStr}`;
      const loadedChunk = this.loaded.get(rKey);
      if (!loadedChunk) continue;
      // Rebuild props list from baseline + dynamic entities cleanly without leaking sprites
      const base = this.propCache.get(rKey);
      if (!base) continue;
      const merged = this.eco.getMergedChunkProps(
        loadedChunk.cx,
        loadedChunk.cy,
        base,
        this.currentGameMin,
        this.seasonSnap,
        this.weatherSnap
      );
      loadedChunk.props = merged;
      loadedChunk.spatialGrid = buildSpatialGrid(loadedChunk.cx, loadedChunk.cy, merged);
      for (let pi = 0; pi < merged.length; pi++) {
        const p = merged[pi];
        if (loadedChunk.nodeSpriteMap.has(p.nodeId)) continue;
        const sp = tileToScreen(p.tileX, p.tileY, p.elevTier);
        const anchorY = p.kind === 'tree' ? 0.925 : p.kind === 'log' ? 0.82 : 0.86;
        const rx = Math.round(sp.x);
        const ry = Math.round(sp.y);
        const shadow = this.scene.add
          .image(rx + (p.kind === 'tree' ? 6 : 4), ry + 2, p.shadowKey)
          .setOrigin(0.5, 0.5)
          .setScale(p.shadowScale)
          .setDepth(-50000 + computeGroundDepth(p.tileX, p.tileY) * 0.01);
        loadedChunk.shadowSprites.push(shadow);
        const sprite = this.scene.add
          .image(rx, ry, this.ensurePropTexture(p.textureKey, p))
          .setOrigin(0.5, anchorY)
          .setScale(p.scale)
          .setFlipX(p.flipX)
          .setDepth(computeGroundDepth(p.tileX, p.tileY));
        loadedChunk.propSprites.push(sprite);
        const baseAlpha = this.applyNodeVisual(p, sprite, shadow);
        loadedChunk.nodeSpriteMap.set(p.nodeId, { prop: p, sprite, shadow, baseX: rx, baseAlpha });
      }
    }
  }

  public shakeNode(nodeId: string): void {
    for (const chunk of this.loaded.values()) {
      const entry = chunk.nodeSpriteMap.get(nodeId);
      if (!entry || !entry.sprite.visible) continue;
      this.scene.tweens.killTweensOf(entry.sprite);
      entry.sprite.x = entry.baseX;
      this.scene.tweens.add({
        targets: entry.sprite,
        x: { from: entry.baseX - 3, to: entry.baseX + 3 },
        duration: 42,
        yoyo: true,
        repeat: 2,
        onComplete: () => {
          if (entry.sprite.scene) entry.sprite.x = entry.baseX;
        },
      });
      return;
    }
  }

  private rebakeChunkVisuals(chunk: LoadedChunk): void {
    chunk.dirty = false;
    const canvas = bakeChunkGroundCanvas(
      this.world,
      chunk.cx,
      chunk.cy,
      this.appearance,
      this.worldState
    );
    const tex = this.scene.textures.exists(chunk.textureKey)
      ? this.scene.textures.get(chunk.textureKey)
      : null;
    if (tex && tex instanceof Phaser.Textures.CanvasTexture) {
      const ctx = tex.getContext();
      ctx.clearRect(0, 0, CHUNK_ART_W, CHUNK_ART_H);
      ctx.drawImage(canvas, 0, 0);
      tex.refresh();
    } else {
      if (this.scene.textures.exists(chunk.textureKey)) {
        this.scene.textures.remove(chunk.textureKey);
      }
      const nextTex = this.scene.textures.addCanvas(chunk.textureKey, canvas);
      if (nextTex) {
        nextTex.setFilter(Phaser.Textures.FilterMode.NEAREST);
      }
      chunk.groundImage.setTexture(chunk.textureKey);
    }
    // Update seasonal foliage sprites on existing loaded props
    for (const entry of chunk.nodeSpriteMap.values()) {
      entry.baseAlpha = this.applyNodeVisual(entry.prop, entry.sprite, entry.shadow);
    }
  }

  /**
   * V8 WebGL context recovery hook: force-rebakes every loaded chunk's ground canvas
   * and refreshes all procedural prop & waterfall sprites.
   */
  public rebuildAllChunkGroundTextures(): void {
    for (const chunk of this.loaded.values()) {
      if (this.scene.textures.exists(chunk.textureKey)) {
        this.scene.textures.remove(chunk.textureKey);
      }
      this.rebakeChunkVisuals(chunk);
    }
  }

  /**
   * V8 smooth player-behind-canopy alpha occlusion.
   * Softly fades compact tree crowns when the player stands immediately behind/beneath them
   * so dense forests and jungles stay fully readable and navigable.
   */
  public updateTreeCanopyOcclusion(
    playerTileX: number,
    playerTileY: number,
    playerScreenX: number,
    playerScreenY: number,
    playerDepth: number,
    dtSec: number
  ): void {
    const lerp = Math.min(1, dtSec * 12);
    const pcx = Math.floor(playerTileX / CS);
    const pcy = Math.floor(playerTileY / CS);
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        const chunk = this.loaded.get(chunkKey(pcx + dx, pcy + dy));
        if (!chunk) continue;
        for (const entry of chunk.nodeSpriteMap.values()) {
          if (entry.prop.kind !== 'tree' || !entry.sprite.visible) continue;
          const sp = entry.sprite;
          let targetAlpha = entry.baseAlpha;
          // Only fade trees drawn in front of the player that are near the player's tile
          if (
            sp.depth > playerDepth &&
            Math.abs(entry.prop.tileX - playerTileX) <= 3.2 &&
            Math.abs(entry.prop.tileY - playerTileY) <= 3.2
          ) {
            const fp = getTreeFootprintForProp(entry.prop);
            if (fp.allowsUnderCanopyWalk) {
              const adx = Math.abs(playerScreenX - sp.x);
              const aboveBase = sp.y - (playerScreenY - 14);
              if (
                adx < fp.canopyHalfWidthPx * entry.prop.scale &&
                aboveBase >= fp.canopyMinHeightPx * 0.55 &&
                aboveBase <= fp.canopyMaxHeightPx * entry.prop.scale
              ) {
                targetAlpha = Math.min(entry.baseAlpha, 0.44);
              }
            }
          }
          if (Math.abs(sp.alpha - targetAlpha) > 0.015) {
            sp.setAlpha(sp.alpha + (targetAlpha - sp.alpha) * lerp);
          } else if (sp.alpha !== targetAlpha) {
            sp.setAlpha(targetAlpha);
          }
        }
      }
    }
  }

  /**
   * V8 dev performance telemetry snapshot.
   */
  public getPerformanceStats(): {
    loadedChunks: number;
    visibleSprites: number;
    totalPropSprites: number;
  } {
    let visibleSprites = 0;
    let totalPropSprites = 0;
    for (const chunk of this.loaded.values()) {
      if (chunk.groundImage.visible) visibleSprites++;
      totalPropSprites += chunk.propSprites.length;
      for (let i = 0; i < chunk.propSprites.length; i++) {
        if (chunk.propSprites[i].visible) visibleSprites++;
      }
      for (let i = 0; i < chunk.waterfallSprites.length; i++) {
        if (chunk.waterfallSprites[i].visible) visibleSprites++;
      }
    }
    return {
      loadedChunks: this.loaded.size,
      visibleSprites,
      totalPropSprites,
    };
  }

  public loadChunkImmediate(cx: number, cy: number): void {
    if (cx < 0 || cy < 0 || cx >= this.world.chunksPerSide || cy >= this.world.chunksPerSide) {
      return;
    }
    const key = chunkKey(cx, cy);
    if (this.loaded.has(key)) return;

    const texKey = `chunk_${this.generationToken}_${key}`;
    const canvas = bakeChunkGroundCanvas(
      this.world,
      cx,
      cy,
      this.appearance,
      this.worldState
    );
    const tex = this.scene.textures.addCanvas(texKey, canvas);
    if (tex) {
      tex.setFilter(Phaser.Textures.FilterMode.NEAREST);
    }

    const startX = cx * CS;
    const startY = cy * CS;
    const originScreen = tileToScreen(startX, startY, 0);

    const groundImage = this.scene.add
      .image(
        Math.round(originScreen.x - CHUNK_ORIGIN_X * ART_SCALE),
        Math.round(originScreen.y - TOP_PAD * ART_SCALE),
        texKey
      )
      .setOrigin(0, 0)
      .setScale(ART_SCALE)
      .setDepth(computeChunkGroundDepth(cx, cy));

    const props = this.getChunkProps(cx, cy);

    const propSprites: Phaser.GameObjects.Image[] = [];
    const shadowSprites: Phaser.GameObjects.Image[] = [];
    const waterfallSprites: Phaser.GameObjects.Sprite[] = [];
    const waterfalls: WaterfallNode[] = [];
    const riverTiles: RiverFlowTile[] = [];
    const lakeTiles: WaterfallNode[] = [];
    const shoreWaterTiles: ShoreWaterTile[] = [];
    const swayProps: LoadedChunk['swayProps'] = [];
    const nodeSpriteMap: LoadedChunk['nodeSpriteMap'] = new Map();

    const wSize = this.world.size;
    const hasWfAnims =
      this.scene.anims.exists('waterfall_l_anim') &&
      this.scene.anims.exists('waterfall_r_anim');

    for (let ly = 0; ly < CS; ly++) {
      const gy = startY + ly;
      const row = gy * wSize;
      for (let lx = 0; lx < CS; lx++) {
        const gx = startX + lx;
        const idx = row + gx;
        const wt = this.world.waterType[idx] as WaterType;
        const flags = this.world.tileFlags[idx];
        const tier = this.world.elevTier[idx];

        // Collect sampled liquid water tiles for V8 directional river currents, lake ripples & shore foam
        if (wt !== WaterType.None && (flags & TileFlag.FrozenWater) === 0) {
          if (wt === WaterType.River && ((gx + gy) & 1) === 0) {
            riverTiles.push({
              tileX: gx + 0.5,
              tileY: gy + 0.5,
              elevTier: tier,
              flowDir: this.world.flowDir[idx],
            });
          } else if ((wt === WaterType.Lake || wt === WaterType.Pond) && ((gx * 3 + gy) & 5) === 0) {
            lakeTiles.push({ tileX: gx + 0.5, tileY: gy + 0.5, elevTier: tier });
          }
          const touchesLand =
            (gx > 0 && this.world.waterType[idx - 1] === WaterType.None) ||
            (gx < wSize - 1 && this.world.waterType[idx + 1] === WaterType.None) ||
            (gy > 0 && this.world.waterType[idx - wSize] === WaterType.None) ||
            (gy < wSize - 1 && this.world.waterType[idx + wSize] === WaterType.None);
          if (touchesLand && ((gx * 5 + gy * 3) & 3) === 0) {
            shoreWaterTiles.push({ tileX: gx + 0.5, tileY: gy + 0.5, elevTier: tier });
          }
        }

        if (!hasWfAnims) continue;
        const wf = this.world.waterfallMask[idx];
        if (wf === 0) continue;

        if ((wf & 1) !== 0 && gy + 1 < wSize) {
          const drop = Math.max(1, tier - this.world.elevTier[idx + wSize]);
          const topPos = tileToScreen(gx + 0.5, gy + 1.0, tier);
          const wfSprite = this.scene.add
            .sprite(Math.round(topPos.x), Math.round(topPos.y + 2), 'waterfall_l_0')
            .setOrigin(0.5, 0.12)
            .setScale(1, Math.max(1, drop * 0.72))
            .setDepth(computeGroundDepth(gx + 0.5, gy + 1.0, 2));
          wfSprite.play('waterfall_l_anim');
          waterfallSprites.push(wfSprite);
          waterfalls.push({ tileX: gx + 0.5, tileY: gy + 1.0, elevTier: this.world.elevTier[idx + wSize] });
        }

        if ((wf & 2) !== 0 && gx + 1 < wSize) {
          const drop = Math.max(1, tier - this.world.elevTier[idx + 1]);
          const topPos = tileToScreen(gx + 1.0, gy + 0.5, tier);
          const wfSprite = this.scene.add
            .sprite(Math.round(topPos.x), Math.round(topPos.y + 2), 'waterfall_r_0')
            .setOrigin(0.5, 0.12)
            .setScale(1, Math.max(1, drop * 0.72))
            .setDepth(computeGroundDepth(gx + 1.0, gy + 0.5, 2));
          wfSprite.play('waterfall_r_anim');
          waterfallSprites.push(wfSprite);
          waterfalls.push({ tileX: gx + 1.0, tileY: gy + 0.5, elevTier: this.world.elevTier[idx + 1] });
        }
      }
    }

    for (let i = 0; i < props.length; i++) {
      const p = props[i];
      const sp = tileToScreen(p.tileX, p.tileY, p.elevTier);
      const anchorY = p.kind === 'tree' ? 0.925 : p.kind === 'log' ? 0.82 : 0.86;
      const rx = Math.round(sp.x);
      const ry = Math.round(sp.y);

      const shOffX = p.kind === 'tree' ? 6 : 4;
      const shOffY = p.kind === 'tree' ? 2 : 2;
      const shadow = this.scene.add
        .image(rx + shOffX, ry + shOffY, p.shadowKey)
        .setOrigin(0.5, 0.5)
        .setScale(p.shadowScale)
        .setDepth(-50000 + computeGroundDepth(p.tileX, p.tileY) * 0.01);
      shadowSprites.push(shadow);

      const sprite = this.scene.add
        .image(rx, ry, this.ensurePropTexture(p.textureKey, p))
        .setOrigin(0.5, anchorY)
        .setScale(p.scale)
        .setFlipX(p.flipX)
        .setDepth(
          p.kind === 'ground'
            ? computeGroundDepth(p.tileX, p.tileY, -6)
            : computeGroundDepth(p.tileX, p.tileY)
        );
      propSprites.push(sprite);

      const baseAlpha = this.applyNodeVisual(p, sprite, shadow);
      nodeSpriteMap.set(p.nodeId, { prop: p, sprite, shadow, baseX: rx, baseAlpha });

      if (p.kind === 'tree' || p.kind === 'bush' || (p.kind === 'plant' && p.resourceKind !== 'mushroom')) {
        const swayAmount = p.kind === 'tree' ? 0.016 : p.kind === 'bush' ? 0.025 : 0.036;
        swayProps.push({
          sprite,
          prop: p,
          baseRot: 0,
          phase: (p.id & 255) * 0.0245,
          swayAmount,
        });
      }
    }

    const spatialGrid = buildSpatialGrid(cx, cy, props);

    this.loaded.set(key, {
      key,
      cx,
      cy,
      textureKey: texKey,
      dirty: false,
      groundImage,
      props,
      spatialGrid,
      propSprites,
      shadowSprites,
      waterfallSprites,
      waterfalls,
      riverTiles,
      lakeTiles,
      shoreWaterTiles,
      swayProps,
      nodeSpriteMap,
    });
  }

  public updateStreaming(
    minCx: number,
    maxCx: number,
    minCy: number,
    maxCy: number,
    focusCx: number,
    focusCy: number,
    unloadMargin: number,
    maxBakesThisFrame: number
  ): void {
    for (const [key, chunk] of this.loaded) {
      if (
        chunk.cx < minCx - unloadMargin ||
        chunk.cx > maxCx + unloadMargin ||
        chunk.cy < minCy - unloadMargin ||
        chunk.cy > maxCy + unloadMargin
      ) {
        this.unloadChunk(key, chunk);
      }
    }

    const missing: Array<{ cx: number; cy: number; distSq: number }> = [];
    let closestDirty: LoadedChunk | null = null;
    let closestDirtyDistSq = Infinity;

    for (let cy = minCy; cy <= maxCy; cy++) {
      for (let cx = minCx; cx <= maxCx; cx++) {
        const k = chunkKey(cx, cy);
        const existing = this.loaded.get(k);
        const dx = cx - focusCx;
        const dy = cy - focusCy;
        const distSq = dx * dx + dy * dy;
        if (!existing) {
          missing.push({ cx, cy, distSq });
        } else if (existing.dirty && distSq < closestDirtyDistSq) {
          closestDirtyDistSq = distSq;
          closestDirty = existing;
        }
      }
    }

    if (missing.length > 0) {
      missing.sort((a, b) => a.distSq - b.distSq);
      const limit = Math.min(maxBakesThisFrame, missing.length);
      for (let i = 0; i < limit; i++) {
        this.loadChunkImmediate(missing[i].cx, missing[i].cy);
      }
    } else if (closestDirty) {
      // Stagger dirty seasonal/weather re-bakes to max 1 chunk per frame when not baking new chunks
      this.rebakeChunkVisuals(closestDirty);
    }
  }

  /**
   * V8 spatial-hash accelerated prop lookup (4x4 tile buckets inside loaded 32x32 chunks).
   * Replaces full-chunk linear scans during collision and interaction queries.
   */
  public getNearbyProps(tileX: number, tileY: number, radiusTiles = 3.5): VegetationInstance[] {
    const minTx = Math.max(0, tileX - radiusTiles);
    const maxTx = Math.min(this.world.size - 0.001, tileX + radiusTiles);
    const minTy = Math.max(0, tileY - radiusTiles);
    const maxTy = Math.min(this.world.size - 0.001, tileY + radiusTiles);

    const minCx = Math.max(0, Math.floor(minTx / CS));
    const maxCx = Math.min(this.world.chunksPerSide - 1, Math.floor(maxTx / CS));
    const minCy = Math.max(0, Math.floor(minTy / CS));
    const maxCy = Math.min(this.world.chunksPerSide - 1, Math.floor(maxTy / CS));

    const out: VegetationInstance[] = [];
    for (let cy = minCy; cy <= maxCy; cy++) {
      const cStartY = cy * CS;
      const bMinY = Math.max(0, Math.floor((minTy - cStartY) / SPATIAL_CELL));
      const bMaxY = Math.min(SPATIAL_DIM - 1, Math.floor((maxTy - cStartY) / SPATIAL_CELL));
      for (let cx = minCx; cx <= maxCx; cx++) {
        const loaded = this.loaded.get(chunkKey(cx, cy));
        if (loaded) {
          const cStartX = cx * CS;
          const bMinX = Math.max(0, Math.floor((minTx - cStartX) / SPATIAL_CELL));
          const bMaxX = Math.min(SPATIAL_DIM - 1, Math.floor((maxTx - cStartX) / SPATIAL_CELL));
          const grid = loaded.spatialGrid;
          for (let by = bMinY; by <= bMaxY; by++) {
            const row = by * SPATIAL_DIM;
            for (let bx = bMinX; bx <= bMaxX; bx++) {
              const bucket = grid[row + bx];
              for (let i = 0; i < bucket.length; i++) {
                out.push(bucket[i]);
              }
            }
          }
        } else {
          const list = this.getChunkProps(cx, cy);
          for (let i = 0; i < list.length; i++) {
            const p = list[i];
            if (p.tileX >= minTx && p.tileX <= maxTx && p.tileY >= minTy && p.tileY <= maxTy) {
              out.push(p);
            }
          }
        }
      }
    }
    return out;
  }

  private getChunkProps(cx: number, cy: number): VegetationInstance[] {
    const key = chunkKey(cx, cy);
    let base = this.propCache.get(key);
    if (base) {
      this.propCache.delete(key);
      this.propCache.set(key, base);
    } else {
      base = generateChunkVegetation(this.world, cx, cy);
      this.propCache.set(key, base);
      if (this.propCache.size > WORLD_CONFIG.STREAMING.maxCachedPropChunks) {
        const oldestKey = this.propCache.keys().next().value;
        if (oldestKey && !this.loaded.has(oldestKey)) {
          this.propCache.delete(oldestKey);
        }
      }
    }
    return this.eco
      ? this.eco.getMergedChunkProps(cx, cy, base, this.currentGameMin, this.seasonSnap, this.weatherSnap)
      : base;
  }

  public getLoadedWaterfalls(): WaterfallNode[] {
    const out: WaterfallNode[] = [];
    for (const chunk of this.loaded.values()) {
      for (let i = 0; i < chunk.waterfalls.length; i++) {
        out.push(chunk.waterfalls[i]);
      }
    }
    return out;
  }

  private unloadChunk(key: string, chunk: LoadedChunk): void {
    this.eco?.releaseBaselineChunkCache(chunk.cx, chunk.cy);
    chunk.groundImage.destroy();
    for (let i = 0; i < chunk.propSprites.length; i++) {
      chunk.propSprites[i].destroy();
    }
    for (let i = 0; i < chunk.shadowSprites.length; i++) {
      chunk.shadowSprites[i].destroy();
    }
    for (let i = 0; i < chunk.waterfallSprites.length; i++) {
      chunk.waterfallSprites[i].destroy();
    }
    if (this.scene.textures.exists(chunk.textureKey)) {
      this.scene.textures.remove(chunk.textureKey);
    }
    this.loaded.delete(key);
  }

  public clearAll(): void {
    for (const [key, chunk] of this.loaded) {
      this.unloadChunk(key, chunk);
    }
    this.loaded.clear();
    this.propCache.clear();
  }
}
