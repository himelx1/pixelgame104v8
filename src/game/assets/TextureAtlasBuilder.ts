import Phaser from 'phaser';
import { WORLD_CONFIG } from '../config/worldConfig';
import { createMulberry32 } from '../math/SeedManager';
import { TREE_SILHOUETTE_COUNT } from '../world/VegetationGenerator';
import { TreeVariant } from '../world/types';
import {
  hexToPacked,
  SNOW_CAP_COLORS,
  TREE_PALETTES,
  TreePalette,
} from './palettes';
import { bayerThreshold, PixelBuffer } from './PixelCanvas';
import { registerExpandedPlayerAnimations } from './PlayerSpriteBuilder';
import { registerV2WorldTextures } from './V2PropsBuilder';
import { registerWildlifeTextures } from '../wildlife/AnimalSpriteBuilder';
import { registerFarmingTextures } from '../farming/FarmingSpriteBuilder';
import { registerEcosystemTextures } from '../ecosystem/EcosystemSpriteBuilder';

const ART_SCALE = WORLD_CONFIG.ART_SCALE; // 2x uniform pixel density

interface TreeSpec {
  artW: number;
  artH: number;
  groundY: number; // art-pixel baseline where trunk meets ground
  trunkH: number;
  trunkBaseR: number;
  trunkTopR: number;
  lean: number;
  /** Leaf canopy cluster templates relative to crown center (ox, oy, rx, ry) */
  clusters: ReadonlyArray<readonly [number, number, number, number]>;
  /** Forking branches relative to (cx, crownBaseY): [ox0, oy0, ox1, oy1, r0, r1] */
  branches: ReadonlyArray<readonly [number, number, number, number, number, number]>;
}

/**
 * V8 Compact Woodland tree silhouettes (normal_green, autumn_orange, autumn_yellow, snow_frosted, winter_bare).
 * Sized 30..40 x 38..52 art-px (60..80 x 76..104 screen px) so dense clusters stay readable & navigable.
 * Covers: 0=balanced compact mature, 1=tall woodland, 2=small young rounded, 3=wide meadow crown.
 */
const PRIMARY_TREE_SPECS: readonly TreeSpec[] = [
  // Silhouette 0: Balanced compact mature tree (72 x 92 px)
  {
    artW: 36,
    artH: 46,
    groundY: 42,
    trunkH: 13,
    trunkBaseR: 2.9,
    trunkTopR: 1.8,
    lean: 0,
    branches: [
      [0, -1, -8, -9, 1.4, 0.45],
      [0, -2, 8, -9, 1.4, 0.45],
      [-4, -6, -6, -14, 0.9, 0.4],
      [4, -6, 6, -14, 0.9, 0.4],
      [0, -3, 0, -17, 1.3, 0.45],
    ],
    clusters: [
      [-7.5, -7, 6.4, 5.2],
      [7.5, -6.5, 6.2, 5.0],
      [0, -5.5, 7.6, 5.4],
      [-6, -13, 6.4, 5.4],
      [6, -12.5, 6.2, 5.2],
      [0, -13.5, 7.6, 6.0],
      [-3, -19, 5.2, 4.4],
      [3, -18.5, 5.0, 4.2],
      [0, -21.5, 5.5, 4.2],
    ],
  },
  // Silhouette 1: Tall lofty forest tree (74 x 104 px)
  {
    artW: 37,
    artH: 52,
    groundY: 48,
    trunkH: 16,
    trunkBaseR: 3.1,
    trunkTopR: 1.9,
    lean: 0.6,
    branches: [
      [0, -1, -9, -10, 1.5, 0.45],
      [0, -2, 8, -10, 1.4, 0.45],
      [-5, -7, -7, -17, 0.9, 0.4],
      [5, -7, 7, -17, 0.9, 0.4],
      [0, -4, 0, -21, 1.3, 0.45],
    ],
    clusters: [
      [-8, -7, 6.3, 5.1],
      [8, -7, 6.3, 5.1],
      [0, -6.5, 7.8, 5.4],
      [-7, -14, 6.4, 5.6],
      [6.8, -14, 6.4, 5.6],
      [0, -15, 7.8, 6.2],
      [-4, -21, 5.6, 4.8],
      [3.8, -21, 5.4, 4.6],
      [0, -25, 5.8, 4.4],
    ],
  },
  // Silhouette 2: Small young rounded tree (60 x 76 px)
  {
    artW: 30,
    artH: 38,
    groundY: 34,
    trunkH: 10,
    trunkBaseR: 2.3,
    trunkTopR: 1.4,
    lean: -0.4,
    branches: [
      [0, -1, -6, -8, 1.1, 0.4],
      [0, -2, 6, -7, 1.1, 0.4],
      [0, -2, 0, -13, 1.1, 0.4],
    ],
    clusters: [
      [-5.5, -5.5, 5.2, 4.2],
      [5.5, -5.5, 5.2, 4.2],
      [0, -4.8, 6.4, 4.6],
      [-4.2, -10.5, 5.4, 4.6],
      [4.2, -10, 5.2, 4.4],
      [0, -11.5, 6.2, 5.0],
      [0, -16, 4.9, 4.0],
    ],
  },
  // Silhouette 3: Wide-canopy meadow tree (80 x 88 px)
  {
    artW: 40,
    artH: 44,
    groundY: 40,
    trunkH: 12,
    trunkBaseR: 3.1,
    trunkTopR: 1.9,
    lean: -0.6,
    branches: [
      [0, -1, -11, -8, 1.5, 0.45],
      [0, -2, 10, -9, 1.5, 0.45],
      [-6, -5, -8, -14, 0.9, 0.4],
      [6, -6, 8, -14, 0.9, 0.4],
      [0, -3, 0, -15, 1.3, 0.4],
    ],
    clusters: [
      [-9.8, -6.5, 6.2, 4.8],
      [9.5, -6.5, 6.2, 4.8],
      [-2.5, -5.5, 7.0, 5.0],
      [3.5, -6, 6.4, 4.8],
      [-8.5, -12.5, 6.4, 5.2],
      [7.8, -12.5, 6.4, 5.2],
      [-0.5, -13, 7.4, 5.5],
      [-4.2, -17.5, 5.2, 4.2],
      [3.8, -17.5, 5.2, 4.2],
      [0, -19.5, 5.4, 4.0],
    ],
  },
];

/** Deep-forest tiered ash/beech silhouettes (distinct layered crown for normal_deep) */
const DEEP_ASH_SPECS: readonly TreeSpec[] = [
  {
    artW: 36,
    artH: 50,
    groundY: 46,
    trunkH: 15,
    trunkBaseR: 3.0,
    trunkTopR: 1.8,
    lean: 0.4,
    branches: [
      [0, -2, -9, -7, 1.3, 0.45],
      [0, -3, 9, -7, 1.3, 0.45],
      [0, -9, -7, -16, 1.1, 0.4],
      [0, -10, 7, -16, 1.1, 0.4],
      [0, -5, 0, -23, 1.3, 0.4],
    ],
    clusters: [
      [-8.5, -6, 5.8, 4.2],
      [8.5, -6, 5.8, 4.2],
      [0, -6.5, 7.8, 4.6],
      [-6.5, -14, 6.0, 4.5],
      [6.5, -14, 6.0, 4.5],
      [0, -15, 7.4, 5.0],
      [-3.5, -21.5, 5.0, 4.0],
      [3.5, -21.5, 4.8, 4.0],
      [0, -24.5, 5.2, 3.8],
    ],
  },
  {
    artW: 34,
    artH: 54,
    groundY: 50,
    trunkH: 17,
    trunkBaseR: 3.1,
    trunkTopR: 1.7,
    lean: -0.5,
    branches: [
      [0, -2, -8, -8, 1.3, 0.4],
      [0, -4, 8, -9, 1.3, 0.4],
      [0, -10, 0, -25, 1.2, 0.4],
    ],
    clusters: [
      [-7.5, -7, 5.4, 4.4],
      [7.5, -7, 5.4, 4.4],
      [0, -8, 7.0, 4.8],
      [-6, -15.5, 5.6, 4.8],
      [6, -15, 5.6, 4.8],
      [0, -16.5, 6.8, 5.2],
      [0, -24, 5.8, 4.8],
      [0, -28, 4.4, 3.6],
    ],
  },
  {
    artW: 32,
    artH: 44,
    groundY: 40,
    trunkH: 12,
    trunkBaseR: 2.6,
    trunkTopR: 1.6,
    lean: 0.3,
    branches: [
      [0, -2, -7, -7, 1.2, 0.4],
      [0, -3, 7, -7, 1.2, 0.4],
      [0, -5, 0, -18, 1.1, 0.4],
    ],
    clusters: [
      [-6.8, -5.5, 5.4, 4.0],
      [6.8, -5.5, 5.4, 4.0],
      [0, -6, 6.8, 4.4],
      [-5, -12.5, 5.4, 4.4],
      [5, -12.5, 5.4, 4.4],
      [0, -13.5, 6.4, 4.8],
      [0, -19.5, 4.8, 3.8],
    ],
  },
  {
    artW: 38,
    artH: 48,
    groundY: 44,
    trunkH: 14,
    trunkBaseR: 3.1,
    trunkTopR: 1.9,
    lean: -0.4,
    branches: [
      [0, -2, -10, -8, 1.4, 0.45],
      [0, -3, 10, -8, 1.4, 0.45],
      [0, -6, 0, -20, 1.3, 0.4],
    ],
    clusters: [
      [-9, -6.5, 6.0, 4.4],
      [9, -6.5, 6.0, 4.4],
      [0, -7, 8.0, 4.8],
      [-7.2, -14, 6.2, 4.6],
      [7.2, -14, 6.2, 4.6],
      [0, -15, 7.6, 5.2],
      [-3.5, -20.5, 5.2, 4.0],
      [3.5, -20.5, 5.2, 4.0],
      [0, -23, 5.4, 3.8],
    ],
  },
];

/** Compact, sturdy, gnarled Oak silhouettes (76..88 x 88..98 px) */
const OAK_TREE_SPECS: readonly TreeSpec[] = [
  {
    artW: 42,
    artH: 48,
    groundY: 44,
    trunkH: 13,
    trunkBaseR: 3.9,
    trunkTopR: 2.5,
    lean: 0.3,
    branches: [
      [0, -1, -12, -9, 1.8, 0.55],
      [-6, -5, -14, -4, 1.1, 0.45],
      [0, -2, 12, -9, 1.8, 0.55],
      [6, -5, 14, -4, 1.1, 0.45],
      [0, -3, 0, -18, 1.6, 0.5],
    ],
    clusters: [
      [-11, -7, 7.2, 5.6],
      [11, -6.8, 7.2, 5.6],
      [-3.5, -5.8, 7.8, 5.6],
      [3.8, -5.8, 7.6, 5.5],
      [-9, -13.5, 7.0, 5.6],
      [8.5, -13.5, 7.0, 5.6],
      [0, -13.5, 8.6, 6.2],
      [-4.8, -19.5, 6.0, 4.8],
      [4.8, -19.5, 6.0, 4.8],
      [0, -22, 6.6, 4.6],
    ],
  },
  {
    artW: 44,
    artH: 46,
    groundY: 42,
    trunkH: 12,
    trunkBaseR: 4.1,
    trunkTopR: 2.6,
    lean: -0.6,
    branches: [
      [0, -1, -13, -8, 1.9, 0.55],
      [0, -2, 12.5, -8.5, 1.8, 0.55],
      [-7, -5, -10.5, -14, 1.1, 0.45],
      [7, -5.5, 10, -14.5, 1.1, 0.45],
      [0, -3, -0.5, -16, 1.5, 0.5],
    ],
    clusters: [
      [-12, -6.5, 7.0, 5.2],
      [11.5, -6.5, 7.0, 5.2],
      [-5, -5.2, 7.8, 5.5],
      [5, -5.2, 7.6, 5.4],
      [-9.5, -12.5, 7.0, 5.4],
      [9, -12.5, 7.0, 5.4],
      [0, -12.5, 8.6, 6.0],
      [-4, -18, 6.2, 4.6],
      [4, -18, 6.2, 4.6],
      [0, -20.2, 6.4, 4.4],
    ],
  },
  {
    artW: 38,
    artH: 44,
    groundY: 40,
    trunkH: 11,
    trunkBaseR: 3.6,
    trunkTopR: 2.3,
    lean: 0.5,
    branches: [
      [0, -1, -10, -8.5, 1.7, 0.55],
      [0, -2, 10, -9, 1.7, 0.55],
      [0, -3, 0.5, -16, 1.5, 0.45],
    ],
    clusters: [
      [-9, -6.5, 6.8, 5.2],
      [9, -6.5, 6.8, 5.2],
      [0, -5.2, 8.0, 5.6],
      [-7, -12.2, 6.8, 5.4],
      [7, -12.2, 6.8, 5.4],
      [0, -13, 8.2, 5.8],
      [0, -19, 6.6, 4.8],
    ],
  },
  {
    artW: 42,
    artH: 49,
    groundY: 45,
    trunkH: 14,
    trunkBaseR: 3.9,
    trunkTopR: 2.5,
    lean: -0.4,
    branches: [
      [0, -1, -11.5, -10, 1.8, 0.55],
      [0, -2, 11, -9.5, 1.8, 0.55],
      [-6, -6, -9, -16, 1.0, 0.4],
      [6, -6, 9, -16, 1.0, 0.4],
      [0, -4, 0, -19, 1.6, 0.5],
    ],
    clusters: [
      [-10.2, -7.2, 6.9, 5.3],
      [9.8, -7.2, 6.9, 5.3],
      [0, -6.5, 8.2, 5.6],
      [-8.2, -13.5, 7.0, 5.5],
      [7.8, -13.5, 7.0, 5.5],
      [0, -14.2, 8.4, 6.0],
      [-4.5, -19.8, 5.8, 4.6],
      [4.5, -19.8, 5.8, 4.6],
      [0, -23, 6.0, 4.4],
    ],
  },
];

/** Narrow, slender, airy white-barked Birch silhouettes (48..60 x 88..106 px) */
const BIRCH_TREE_SPECS: readonly TreeSpec[] = [
  {
    artW: 28,
    artH: 50,
    groundY: 46,
    trunkH: 17,
    trunkBaseR: 1.9,
    trunkTopR: 1.15,
    lean: 0.9,
    branches: [
      [0, -1, -6, -11, 0.85, 0.35],
      [0, -3, 6, -12, 0.85, 0.35],
      [0, -6, -0.5, -20, 0.9, 0.35],
    ],
    clusters: [
      [-4.8, -8.5, 4.6, 4.2],
      [5.2, -9.2, 4.5, 4.2],
      [0, -7.5, 5.0, 4.0],
      [-4.2, -15.5, 4.9, 4.5],
      [4.6, -15, 4.8, 4.4],
      [0, -16.5, 5.4, 5.0],
      [-1.8, -22, 4.2, 3.8],
      [2.0, -21.5, 4.0, 3.8],
      [0, -25, 4.2, 3.6],
    ],
  },
  {
    artW: 28,
    artH: 48,
    groundY: 44,
    trunkH: 16,
    trunkBaseR: 1.8,
    trunkTopR: 1.1,
    lean: -1.0,
    branches: [
      [0, -2, -6.5, -10.5, 0.8, 0.35],
      [0, -3, 6.5, -10, 0.8, 0.35],
      [0, -5, 0, -19, 0.85, 0.35],
    ],
    clusters: [
      [-5.2, -8, 4.6, 4.0],
      [5.2, -7.5, 4.6, 4.0],
      [0, -11, 5.4, 4.8],
      [-3.8, -16.5, 4.6, 4.4],
      [4.2, -16, 4.6, 4.2],
      [0, -21.5, 4.8, 4.2],
    ],
  },
  {
    artW: 24,
    artH: 44,
    groundY: 40,
    trunkH: 14,
    trunkBaseR: 1.7,
    trunkTopR: 1.05,
    lean: 0.5,
    branches: [
      [0, -1, -5, -9, 0.75, 0.35],
      [0, -3, 5, -10, 0.75, 0.35],
      [0, -4, 0, -17, 0.8, 0.35],
    ],
    clusters: [
      [-4.2, -7.2, 4.2, 3.8],
      [4.2, -7.2, 4.2, 3.8],
      [0, -10.2, 4.9, 4.4],
      [-3.0, -15, 4.1, 3.8],
      [3.0, -15, 4.1, 3.8],
      [0, -19.5, 4.1, 3.6],
    ],
  },
  {
    artW: 30,
    artH: 53,
    groundY: 49,
    trunkH: 18,
    trunkBaseR: 2.0,
    trunkTopR: 1.2,
    lean: -0.7,
    branches: [
      [0, -1, -6.5, -12, 0.9, 0.35],
      [0, -3, 6.5, -11.5, 0.9, 0.35],
      [0, -6, 0.6, -21, 0.9, 0.35],
    ],
    clusters: [
      [-5.2, -9.2, 4.8, 4.2],
      [5.2, -8.8, 4.8, 4.2],
      [0, -12.2, 5.6, 5.0],
      [-4.2, -17.5, 4.8, 4.6],
      [4.2, -17.5, 4.8, 4.6],
      [0, -23, 5.0, 4.4],
      [0, -26.5, 3.8, 3.2],
    ],
  },
];

/**
 * Build ONE reusable layered pixel-art tree:
 *   Layer 1: Rooted trunk with vertical bark texture (or horizontal lenticels for Birch) & flares
 *   Layer 2: Tapered forking branch structure
 *   Layer 3: Layered scalloped leaf canopy with directional top-left lighting & Bayer texture
 *   Layer 4: Colored pixel-art outlines
 *   Layer 5: Optional snow-cap or winter frost overlay
 */
function buildLayeredTree(
  spec: TreeSpec,
  palette: TreePalette,
  seed: number,
  isBirch = false
): HTMLCanvasElement {
  const rng = createMulberry32(seed);
  const w = spec.artW;
  const h = spec.artH;
  const cx = Math.floor(w * 0.5);
  const gy = spec.groundY;
  const crownBaseY = gy - spec.trunkH;

  const barkOut = hexToPacked(palette.barkOutline);
  const barkDark = hexToPacked(palette.barkDark);
  const barkMid = hexToPacked(palette.barkMid);
  const barkLight = hexToPacked(palette.barkLight);

  const leafOut = hexToPacked(palette.outline);
  const leafDeep = hexToPacked(palette.leafDeep);
  const leafDark = hexToPacked(palette.leafDark);
  const leafMid = hexToPacked(palette.leafMid);
  const leafLight = hexToPacked(palette.leafLight);
  const leafHi = hexToPacked(palette.leafHighlight);

  // --- Layer 1 & 2: Trunk + Flared Roots + Forking Branches ---
  const woodBuf = new PixelBuffer(w, h);

  // Draw compact flared isometric roots anchoring the trunk firmly onto the tile
  woodBuf.drawTaperedBranch(cx - 1.2, gy - 2.6, cx - spec.trunkBaseR - 1.9, gy + 0.4, 1.35, 0.45, barkDark, barkMid, barkLight);
  woodBuf.drawTaperedBranch(cx + 1.2, gy - 2.6, cx + spec.trunkBaseR + 1.8, gy + 0.4, 1.3, 0.45, barkDark, barkMid, barkLight);
  woodBuf.drawTaperedBranch(cx - 0.6, gy - 2.0, cx - 1.6, gy + 1.4, 1.25, 0.45, barkDark, barkMid, barkLight);
  woodBuf.drawTaperedBranch(cx + 0.6, gy - 2.0, cx + 1.6, gy + 1.3, 1.2, 0.45, barkDark, barkMid, barkLight);

  // Main trunk column with subtle lean & striated bark ridges
  for (let y = crownBaseY; y <= gy + 1; y++) {
    const t = (y - crownBaseY) / Math.max(1, gy - crownBaseY); // 0 top -> 1 base
    const flare = t > 0.65 ? Math.pow((t - 0.65) / 0.35, 2) * 1.35 : 0;
    const r = spec.trunkTopR + (spec.trunkBaseR - spec.trunkTopR) * t + flare;
    const xCenter = cx + spec.lean * (1 - t);
    const x0 = Math.floor(xCenter - r);
    const x1 = Math.ceil(xCenter + r);

    for (let x = x0; x <= x1; x++) {
      const nx = (x - xCenter) / Math.max(1, r); // -1 left .. +1 right
      const barkGroove = isBirch
        ? (y % 4 === 0 && nx > -0.6 && ((x + y * 3) & 3) !== 0)
        : ((x * 7 + Math.floor(y * 0.5) * 3) & 7) === 0;
      const crownShadow = palette.hasLeaves && !palette.sparseLeaves && t < 0.28;
      let col = barkMid;
      if (crownShadow) {
        col = nx < -0.15 ? barkDark : barkOut;
        if (t > 0.16 && nx < 0.1) col = barkDark;
      } else if (isBirch && barkGroove) {
        col = barkOut;
      } else if (nx < -0.22 && !barkGroove) {
        col = barkLight;
      } else if (nx > 0.32 || barkGroove) {
        col = barkDark;
      }
      woodBuf.set(x, y, col);
    }
  }

  // Forking tapered branch structure
  const topCx = cx + spec.lean;
  for (const [ox0, oy0, ox1, oy1, r0, r1] of spec.branches) {
    woodBuf.drawTaperedBranch(
      topCx + ox0,
      crownBaseY + oy0,
      topCx + ox1,
      crownBaseY + oy1,
      r0,
      r1,
      barkDark,
      barkMid,
      barkLight
    );
    // Add extra fine crooked twigs on bare/desert/winter silhouettes for rich character
    if (!palette.hasLeaves || palette.sparseLeaves) {
      const twigAng = Math.atan2(oy1 - oy0, ox1 - ox0) + (rng() > 0.5 ? 0.62 : -0.62);
      const twigLen = 4 + rng() * 3.5;
      const mx = topCx + ox0 + (ox1 - ox0) * 0.62;
      const my = crownBaseY + oy0 + (oy1 - oy0) * 0.62;
      woodBuf.drawTaperedBranch(
        mx,
        my,
        mx + Math.cos(twigAng) * twigLen,
        my + Math.sin(twigAng) * twigLen,
        0.75,
        0.35,
        barkDark,
        barkMid,
        barkLight
      );
    }
  }

  // Add subtle frost/snow specks sitting on top of bare winter branches
  if (palette.hasFrostSpecks) {
    const frostLight = hexToPacked(SNOW_CAP_COLORS.light);
    const frostMid = hexToPacked(SNOW_CAP_COLORS.mid);
    for (let x = 2; x < w - 2; x++) {
      for (let y = 2; y < gy - 4; y++) {
        if (woodBuf.isOpaque(x, y) && !woodBuf.isOpaque(x, y - 1)) {
          if (rng() < 0.52) {
            woodBuf.set(x, y - 1, rng() < 0.5 ? frostLight : frostMid);
          }
        }
      }
    }
  }

  woodBuf.addOutline(barkOut);

  const finalBuf = new PixelBuffer(w, h);
  finalBuf.blitFrom(woodBuf);

  // --- Layer 3: Reusable Scalloped Leaf Canopy ---
  if (palette.hasLeaves) {
    const canopyBuf = new PixelBuffer(w, h);
    const clusterList = palette.sparseLeaves
      ? spec.clusters.filter((_, idx) => idx % 2 === 0 || idx === spec.clusters.length - 1)
      : spec.clusters;

    // Build global crown bounding center for coherent top-left directional lighting
    const crownCy = crownBaseY - 12;

    for (let ci = 0; ci < clusterList.length; ci++) {
      const [ox, oy, baseRx, baseRy] = clusterList[ci];
      const rx = palette.sparseLeaves ? baseRx * 0.56 : baseRx;
      const ry = palette.sparseLeaves ? baseRy * 0.50 : baseRy;
      const ccx = topCx + ox;
      const ccy = crownBaseY + oy;

      const x0 = Math.max(2, Math.floor(ccx - rx - 1));
      const x1 = Math.min(w - 3, Math.ceil(ccx + rx + 1));
      const y0 = Math.max(2, Math.floor(ccy - ry - 1));
      const y1 = Math.min(h - 3, Math.ceil(ccy + ry + 1));

      for (let py = y0; py <= y1; py++) {
        const ldy = (py - ccy) / ry;
        for (let px = x0; px <= x1; px++) {
          const ldx = (px - ccx) / rx;
          // Scalloped organic leaf-tuft edge perturbation
          const ang = Math.atan2(ldy, ldx);
          const scallop = Math.sin(ang * 5 + ci * 1.9) * 0.12 + Math.cos(ang * 3 - ci) * 0.08;
          const dist = ldx * ldx + ldy * ldy + scallop;
          if (dist > 1.0) continue;

          // Combine local tuft lighting + global crown top-left lighting
          const localLight = -ldx * 0.44 - ldy * 0.56 + (1 - dist) * 0.34;
          const globalLight = -(px - topCx) / 16 * 0.38 - (py - crownCy) / 15 * 0.62;
          // Tiny scalloped leaf-tile pattern (gives the charming layered indie leaf clusters!)
          const leafWave =
            Math.sin((px + (py & 2)) * 0.85) * 0.11 +
            Math.cos((py - px * 0.35) * 0.95) * 0.09;
          const dith = (bayerThreshold(px, py) - 0.5) * 0.14;

          const shade = localLight * 0.52 + globalLight * 0.48 + leafWave + dith;

          let col = leafMid;
          if (shade < -0.36) col = leafDeep;
          else if (shade < -0.06) col = leafDark;
          else if (shade < 0.25) col = leafMid;
          else if (shade < 0.52) col = leafLight;
          else col = leafHi;

          // Subtle underside scalloped leaf shadow lip separating overlapping tiers
          if (ldy > 0.52 && dist > 0.64 && ci >= 2) {
            col = shade < 0.05 ? leafDeep : leafDark;
          }

          canopyBuf.set(px, py, col);
        }
      }
    }

    // --- Layer 5: Sculpted Snow Overlay for Snow biome trees ---
    if (palette.hasSnowCap) {
      const sHi = hexToPacked(SNOW_CAP_COLORS.highlight);
      const sLight = hexToPacked(SNOW_CAP_COLORS.light);
      const sMid = hexToPacked(SNOW_CAP_COLORS.mid);
      const sShad = hexToPacked(SNOW_CAP_COLORS.shadow);

      // Copy occupancy mask so snow lays naturally over upper-facing cluster shelves
      const occ = new Uint8Array(w * h);
      for (let i = 0; i < w * h; i++) occ[i] = (canopyBuf.data[i] >>> 24) > 16 ? 1 : 0;

      for (let x = 2; x < w - 2; x++) {
        let runAir = 10;
        for (let y = 2; y < h - 4; y++) {
          const isLeaf = occ[y * w + x] === 1;
          if (!isLeaf) {
            runAir++;
            continue;
          }
          // Paint snow shelf on top exposed surfaces of the crown
          if (runAir >= 3 && y < crownBaseY - 12) {
            const topDepth = 3 + ((x * 5 + y) % 3) + (x < topCx ? 1 : 0);
            for (let d = 0; d < topDepth && y + d < h - 2; d++) {
              if (!occ[(y + d) * w + x]) break;
              const col =
                d === 0
                  ? x < topCx + 4
                    ? sHi
                    : sLight
                  : d === topDepth - 1
                    ? sShad
                    : sMid;
              canopyBuf.set(x, y + d, col);
            }
          }
          runAir = 0;
        }
      }

      // Add secondary mid-crown snow drifts resting on upper tuft ledges
      for (const [ox, oy, rx, ry] of clusterList) {
        if (oy > -14) continue;
        const ccx = Math.round(topCx + ox);
        const ccy = Math.round(crownBaseY + oy - ry * 0.42);
        const sw = Math.round(rx * 0.72);
        for (let dx = -sw; dx <= sw; dx++) {
          const px = ccx + dx;
          const arch = Math.round((dx * dx) / Math.max(1, sw * sw) * 2.2);
          const py = ccy + arch;
          if (occ[py * w + px]) {
            canopyBuf.set(px, py, dx < 1 ? sLight : sMid);
            if (occ[(py + 1) * w + px] && Math.abs(dx) < sw - 1) {
              canopyBuf.set(px, py + 1, sMid);
            }
            if (occ[(py + 2) * w + px] && Math.abs(dx) < sw - 2 && bayerThreshold(px, py) > 0.4) {
              canopyBuf.set(px, py + 2, sShad);
            }
          }
        }
      }
    }

    // Crisp dark hue-shifted contour outline on leaf canopy
    canopyBuf.addOutline(leafOut);

    // Subtle colored top snow outline for extra icy crispness
    if (palette.hasSnowCap) {
      const sOut = hexToPacked(SNOW_CAP_COLORS.outline);
      for (let y = 1; y < crownBaseY - 14; y++) {
        for (let x = 1; x < w - 1; x++) {
          if (canopyBuf.get(x, y) === leafOut) {
            const below = canopyBuf.get(x, y + 1);
            if (
              below === hexToPacked(SNOW_CAP_COLORS.highlight) ||
              below === hexToPacked(SNOW_CAP_COLORS.light) ||
              below === hexToPacked(SNOW_CAP_COLORS.mid)
            ) {
              canopyBuf.set(x, y, sOut);
            }
          }
        }
      }
    }

    finalBuf.blitFrom(canopyBuf);
  }

  return finalBuf.toCanvas(ART_SCALE);
}

/**
 * V8 Compact conical tiered evergreen Pine tree builder (52..64 x 88..112 px).
 */
function buildPineTree(
  silhouette: number,
  palette: TreePalette
): HTMLCanvasElement {
  const sizes: ReadonlyArray<{ w: number; h: number; trunkH: number; tiers: number; maxHalfW: number }> = [
    { w: 30, h: 52, trunkH: 10, tiers: 5, maxHalfW: 10.6 },
    { w: 28, h: 56, trunkH: 11, tiers: 6, maxHalfW: 9.6 },
    { w: 26, h: 44, trunkH: 8, tiers: 4, maxHalfW: 9.0 },
    { w: 32, h: 50, trunkH: 9, tiers: 5, maxHalfW: 11.4 },
  ];
  const cfg = sizes[silhouette % sizes.length];
  const w = cfg.w;
  const h = cfg.h;
  const cx = Math.floor(w * 0.5);
  const gy = h - 4;

  const barkOut = hexToPacked(palette.barkOutline);
  const barkDark = hexToPacked(palette.barkDark);
  const barkMid = hexToPacked(palette.barkMid);
  const barkLight = hexToPacked(palette.barkLight);
  const leafOut = hexToPacked(palette.outline);
  const leafDeep = hexToPacked(palette.leafDeep);
  const leafDark = hexToPacked(palette.leafDark);
  const leafMid = hexToPacked(palette.leafMid);
  const leafLight = hexToPacked(palette.leafLight);
  const leafHi = hexToPacked(palette.leafHighlight);

  const woodBuf = new PixelBuffer(w, h);
  const trunkTopY = gy - cfg.trunkH;
  woodBuf.drawTaperedBranch(cx - 0.8, gy - 1.5, cx - 3.2, gy + 0.8, 1.1, 0.4, barkDark, barkMid, barkLight);
  woodBuf.drawTaperedBranch(cx + 0.8, gy - 1.5, cx + 3.2, gy + 0.8, 1.1, 0.4, barkDark, barkMid, barkLight);
  for (let y = trunkTopY; y <= gy + 1; y++) {
    const t = (y - trunkTopY) / Math.max(1, gy - trunkTopY);
    const r = 1.3 + t * 1.1;
    for (let x = Math.floor(cx - r); x <= Math.ceil(cx + r); x++) {
      const nx = (x - cx) / Math.max(0.5, r);
      woodBuf.set(x, y, nx < -0.25 ? barkLight : nx > 0.3 ? barkDark : barkMid);
    }
  }
  woodBuf.addOutline(barkOut);

  const finalBuf = new PixelBuffer(w, h);
  finalBuf.blitFrom(woodBuf);

  const canopyBuf = new PixelBuffer(w, h);
  const crownStartTop = 4;
  const crownBot = trunkTopY + 2;
  const totalCrownH = crownBot - crownStartTop;

  for (let ti = 0; ti < cfg.tiers; ti++) {
    const frac = ti / Math.max(1, cfg.tiers - 1);
    const tierBot = Math.round(crownBot - frac * (totalCrownH * 0.72));
    const tierH = Math.round(9.5 + (1 - frac) * 3.5);
    const tierTop = Math.max(2, tierBot - tierH);
    const tierHalfW = cfg.maxHalfW * (1 - frac * 0.62);

    for (let py = tierTop; py <= tierBot; py++) {
      const v = (py - tierTop) / Math.max(1, tierBot - tierTop);
      const baseSpan = Math.max(1.0, tierHalfW * Math.pow(v, 0.84));
      const x0 = Math.max(2, Math.floor(cx - baseSpan));
      const x1 = Math.min(w - 3, Math.ceil(cx + baseSpan));

      for (let px = x0; px <= x1; px++) {
        const ldx = (px - cx) / Math.max(1, baseSpan);
        const serrate = v > 0.76 ? Math.abs(Math.sin((px - cx) * 1.35 + ti * 1.7)) * 0.18 : 0;
        if (v + serrate > 1.04) continue;

        const shade =
          -ldx * 0.48 +
          (1 - v) * 0.42 +
          (bayerThreshold(px, py) - 0.5) * 0.16;
        let col = leafMid;
        if (v > 0.84) col = leafDeep;
        else if (shade < -0.22) col = leafDeep;
        else if (shade < 0.05) col = leafDark;
        else if (shade < 0.34) col = leafMid;
        else if (shade < 0.62) col = leafLight;
        else col = leafHi;

        canopyBuf.set(px, py, col);
      }
    }

    if (palette.hasSnowCap) {
      const sHi = hexToPacked(SNOW_CAP_COLORS.highlight);
      const sL = hexToPacked(SNOW_CAP_COLORS.light);
      const sM = hexToPacked(SNOW_CAP_COLORS.mid);
      const sD = hexToPacked(SNOW_CAP_COLORS.shadow);
      const snowEndY = Math.min(tierBot - 1, tierTop + Math.round(tierH * 0.54));
      for (let py = tierTop; py <= snowEndY; py++) {
        const v = (py - tierTop) / Math.max(1, tierBot - tierTop);
        const span = Math.max(0.8, tierHalfW * Math.pow(v, 0.84) * 0.82);
        for (let px = Math.floor(cx - span); px <= Math.ceil(cx + span); px++) {
          if (px <= 1 || px >= w - 2) continue;
          const drip = ((px * 5 + ti) & 3) === 0 ? 1 : 0;
          if (py > snowEndY - drip) continue;
          canopyBuf.set(
            px,
            py,
            py <= tierTop + 1 ? sHi : px < cx + 1 ? sL : py === snowEndY - drip ? sD : sM
          );
        }
      }
    }
  }

  canopyBuf.addOutline(leafOut);
  finalBuf.blitFrom(canopyBuf);
  return finalBuf.toCanvas(ART_SCALE);
}

/**
 * V8 Distinct Tropical Jungle Canopy Tree:
 * High straight buttress-rooted trunk (open visibility beneath!), multi-tier wide flat umbrella pads,
 * rich dappled emerald shading, and delicate hanging liana vines.
 */
function buildJungleTree(silhouette: number, palette: TreePalette): HTMLCanvasElement {
  const configs = [
    { w: 40, h: 54, trunkH: 23, lean: 0.7 },
    { w: 42, h: 58, trunkH: 26, lean: -0.9 },
    { w: 34, h: 46, trunkH: 19, lean: 0.4 },
    { w: 40, h: 52, trunkH: 22, lean: -0.5 },
  ];
  const cfg = configs[silhouette % configs.length];
  const { w, h, trunkH, lean } = cfg;
  const cx = Math.floor(w * 0.5);
  const gy = h - 4;
  const topY = gy - trunkH;

  const barkOut = hexToPacked(palette.barkOutline);
  const barkD = hexToPacked(palette.barkDark);
  const barkM = hexToPacked(palette.barkMid);
  const barkL = hexToPacked(palette.barkLight);
  const moss = hexToPacked('#3b8a42');

  const leafOut = hexToPacked(palette.outline);
  const leafDeep = hexToPacked(palette.leafDeep);
  const leafD = hexToPacked(palette.leafDark);
  const leafM = hexToPacked(palette.leafMid);
  const leafL = hexToPacked(palette.leafLight);
  const leafHi = hexToPacked(palette.leafHighlight);

  const woodBuf = new PixelBuffer(w, h);
  // Flared tropical buttress roots
  woodBuf.drawTaperedBranch(cx - 1.5, gy - 6, cx - 5.2, gy + 0.6, 1.5, 0.45, barkD, barkM, barkL);
  woodBuf.drawTaperedBranch(cx + 1.5, gy - 6, cx + 5.0, gy + 0.6, 1.5, 0.45, barkD, barkM, barkL);
  woodBuf.drawTaperedBranch(cx, gy - 5, cx, gy + 1.5, 1.4, 0.5, barkD, barkM, barkL);

  for (let y = topY; y <= gy + 1; y++) {
    const t = (y - topY) / Math.max(1, gy - topY);
    const r = 1.65 + t * 1.45 + (t > 0.72 ? (t - 0.72) * 3.5 : 0);
    const xc = cx + lean * (1 - t);
    for (let x = Math.floor(xc - r); x <= Math.ceil(xc + r); x++) {
      const nx = (x - xc) / Math.max(0.6, r);
      const isMoss = t > 0.35 && t < 0.78 && nx < -0.1 && ((x * 3 + y) % 5 === 0);
      woodBuf.set(x, y, isMoss ? moss : t < 0.2 ? barkD : nx < -0.2 ? barkL : nx > 0.28 ? barkD : barkM);
    }
  }
  const topCx = cx + lean;
  woodBuf.drawTaperedBranch(topCx, topY + 2, topCx - 11, topY - 5, 1.4, 0.45, barkD, barkM, barkL);
  woodBuf.drawTaperedBranch(topCx, topY + 1, topCx + 11, topY - 4, 1.4, 0.45, barkD, barkM, barkL);
  woodBuf.drawTaperedBranch(topCx, topY, topCx - 1, topY - 12, 1.3, 0.45, barkD, barkM, barkL);
  woodBuf.addOutline(barkOut);

  const finalBuf = new PixelBuffer(w, h);
  finalBuf.blitFrom(woodBuf);

  // Subtle hanging liana vines beneath the lower canopy shelf
  const vineOffsets = silhouette === 2 ? [-7, 6] : [-11, -5, 7, 11];
  for (let vi = 0; vi < vineOffsets.length; vi++) {
    const vx = Math.round(topCx + vineOffsets[vi]);
    const vLen = 5 + ((silhouette * 3 + vi * 5) % 6);
    for (let dy = 0; dy < vLen; dy++) {
      const py = topY - 1 + dy;
      if (py < gy - 6) {
        finalBuf.set(vx + (dy > 4 && (vi & 1) === 0 ? 1 : 0), py, (dy & 1) === 0 ? leafD : leafM);
      }
    }
  }

  // Multi-tier wide umbrella canopy pads
  const canopyBuf = new PixelBuffer(w, h);
  const scaleW = silhouette === 2 ? 0.82 : 1.0;
  const pads: Array<[number, number, number, number]> = [
    [-10 * scaleW, -5, 7.6 * scaleW, 3.8],
    [10 * scaleW, -4.5, 7.6 * scaleW, 3.8],
    [0, -6.5, 9.8 * scaleW, 4.4],
    [-6.5 * scaleW, -12, 7.8 * scaleW, 4.0],
    [6.5 * scaleW, -11.5, 7.6 * scaleW, 3.9],
    [0, -13.5, 9.2 * scaleW, 4.6],
    [0, -18.5, 6.8 * scaleW, 3.6],
  ];
  for (let ci = 0; ci < pads.length; ci++) {
    const [ox, oy, rx, ry] = pads[ci];
    const ccx = topCx + ox;
    const ccy = topY + oy;
    for (let py = Math.max(2, Math.floor(ccy - ry - 1)); py <= Math.min(h - 3, Math.ceil(ccy + ry + 1)); py++) {
      const ldy = (py - ccy) / ry;
      for (let px = Math.max(2, Math.floor(ccx - rx - 1)); px <= Math.min(w - 3, Math.ceil(ccx + rx + 1)); px++) {
        const ldx = (px - ccx) / rx;
        const ang = Math.atan2(ldy, ldx);
        const d = ldx * ldx + ldy * ldy + Math.sin(ang * 6 + ci * 1.4) * 0.11;
        if (d > 1.0) continue;
        const shade = -ldx * 0.34 - ldy * 0.72 + (ci >= 4 ? 0.22 : -0.04) + (bayerThreshold(px, py) - 0.5) * 0.15;
        const col =
          ldy > 0.52 ? leafDeep :
          shade < -0.25 ? leafDeep :
          shade < 0.02 ? leafD :
          shade < 0.3 ? leafM :
          shade < 0.56 ? leafL : leafHi;
        canopyBuf.set(px, py, col);
      }
    }
  }
  canopyBuf.addOutline(leafOut);
  finalBuf.blitFrom(canopyBuf);
  return finalBuf.toCanvas(ART_SCALE);
}

/**
 * V8 Distinct Swamp Willow Tree:
 * Crooked mossy trunk with cascading weeping vertical leaf curtains.
 */
function buildWillowTree(silhouette: number, palette: TreePalette): HTMLCanvasElement {
  const w = silhouette === 2 ? 34 : 38;
  const h = silhouette === 1 ? 50 : 46;
  const cx = Math.floor(w * 0.5);
  const gy = h - 4;
  const topY = gy - 15;
  const lean = (silhouette & 1) === 0 ? 1.5 : -1.5;

  const barkOut = hexToPacked(palette.barkOutline);
  const barkD = hexToPacked(palette.barkDark);
  const barkM = hexToPacked(palette.barkMid);
  const barkL = hexToPacked(palette.barkLight);
  const leafOut = hexToPacked(palette.outline);
  const leafDeep = hexToPacked(palette.leafDeep);
  const leafD = hexToPacked(palette.leafDark);
  const leafM = hexToPacked(palette.leafMid);
  const leafL = hexToPacked(palette.leafLight);
  const leafHi = hexToPacked(palette.leafHighlight);

  const woodBuf = new PixelBuffer(w, h);
  woodBuf.drawTaperedBranch(cx - 1, gy - 2, cx - 5, gy + 1, 1.4, 0.45, barkD, barkM, barkL);
  woodBuf.drawTaperedBranch(cx + 1, gy - 2, cx + 5, gy + 1, 1.4, 0.45, barkD, barkM, barkL);
  woodBuf.drawTaperedBranch(cx, gy + 1, cx + lean, topY, 3.0, 1.9, barkD, barkM, barkL);
  woodBuf.addOutline(barkOut);

  const finalBuf = new PixelBuffer(w, h);
  finalBuf.blitFrom(woodBuf);

  const canopyBuf = new PixelBuffer(w, h);
  const crownX = cx + lean;
  const crownY = topY - 7;
  const crownRx = w * 0.37;
  const crownRy = 9.5;

  // Rounded umbrella dome top
  for (let py = Math.max(3, Math.floor(crownY - crownRy)); py <= Math.floor(crownY + 4); py++) {
    const ldy = (py - crownY) / crownRy;
    for (let px = Math.max(2, Math.floor(crownX - crownRx)); px <= Math.min(w - 3, Math.ceil(crownX + crownRx)); px++) {
      const ldx = (px - crownX) / crownRx;
      if (ldx * ldx + ldy * ldy > 1.0) continue;
      const shade = -ldx * 0.38 - ldy * 0.65 + (bayerThreshold(px, py) - 0.5) * 0.16;
      const col = shade < -0.25 ? leafDeep : shade < 0.0 ? leafD : shade < 0.32 ? leafM : shade < 0.58 ? leafL : leafHi;
      canopyBuf.set(px, py, col);
    }
  }

  // Drooping vertical weeping frond curtains
  const leftEdge = Math.max(3, Math.floor(crownX - crownRx + 1));
  const rightEdge = Math.min(w - 4, Math.ceil(crownX + crownRx - 1));
  for (let px = leftEdge; px <= rightEdge; px++) {
    const nx = (px - crownX) / Math.max(1, crownRx);
    if (Math.abs(nx) < 0.24 && ((px + silhouette) & 1) === 0) continue; // peek trunk through center
    const strandHash = Math.abs(Math.sin(px * 1.9 + silhouette * 2.7));
    const droopLen = Math.round((10 + strandHash * 10) * (1 - Math.abs(nx) * 0.22));
    const startY = Math.round(crownY + Math.abs(nx) * 2.5);
    const gap = (px + silhouette) % 3 === 0 ? 1 : 0;
    for (let dy = 0; dy < droopLen - gap * 3; dy++) {
      const py = startY + dy;
      if (py >= gy - 1) break;
      const t = dy / Math.max(1, droopLen);
      const col =
        t > 0.78 ? leafDeep :
        nx < -0.15 && ((px + dy) & 1) === 0 ? leafL :
        t > 0.45 ? leafD : leafM;
      canopyBuf.set(px, py, col);
    }
  }

  canopyBuf.addOutline(leafOut);
  finalBuf.blitFrom(canopyBuf);
  return finalBuf.toCanvas(ART_SCALE);
}

/**
 * V8 Distinct Desert Acacia & Sparse Thorn Tree:
 * Twisted dry Y-forked trunk topped with flat horizontal sunlit savanna/desert pads.
 */
function buildAcaciaTree(silhouette: number, palette: TreePalette, sparse: boolean): HTMLCanvasElement {
  const w = sparse ? 30 : 38;
  const h = sparse ? 34 : 38;
  const cx = Math.floor(w * 0.5);
  const gy = h - 4;
  const forkY = gy - (sparse ? 9 : 11);

  const barkOut = hexToPacked(palette.barkOutline);
  const barkD = hexToPacked(palette.barkDark);
  const barkM = hexToPacked(palette.barkMid);
  const barkL = hexToPacked(palette.barkLight);
  const leafOut = hexToPacked(palette.outline);
  const leafDeep = hexToPacked(palette.leafDeep);
  const leafD = hexToPacked(palette.leafDark);
  const leafM = hexToPacked(palette.leafMid);
  const leafL = hexToPacked(palette.leafLight);
  const leafHi = hexToPacked(palette.leafHighlight);

  const lean = (silhouette % 2 === 0 ? 1 : -1) * 1.4;
  const woodBuf = new PixelBuffer(w, h);
  woodBuf.drawTaperedBranch(cx - 1, gy - 1, cx - 3.5, gy + 0.8, 1.1, 0.4, barkD, barkM, barkL);
  woodBuf.drawTaperedBranch(cx + 1, gy - 1, cx + 3.5, gy + 0.8, 1.1, 0.4, barkD, barkM, barkL);
  woodBuf.drawTaperedBranch(cx, gy + 0.8, cx + lean, forkY, 2.3, 1.35, barkD, barkM, barkL);

  const spread = sparse ? 7.5 : 11.5;
  woodBuf.drawTaperedBranch(cx + lean, forkY + 1, cx + lean - spread, forkY - 8, 1.3, 0.45, barkD, barkM, barkL);
  woodBuf.drawTaperedBranch(cx + lean, forkY + 1, cx + lean + spread * 0.92, forkY - 7, 1.25, 0.45, barkD, barkM, barkL);
  woodBuf.drawTaperedBranch(cx + lean, forkY, cx + lean * 0.4, forkY - 12, 1.1, 0.4, barkD, barkM, barkL);
  if (sparse) {
    woodBuf.drawTaperedBranch(cx + lean - 4, forkY - 4, cx + lean - 9, forkY - 11, 0.7, 0.3, barkD, barkM, barkL);
    woodBuf.drawTaperedBranch(cx + lean + 4, forkY - 3, cx + lean + 8, forkY - 10, 0.7, 0.3, barkD, barkM, barkL);
  }
  woodBuf.addOutline(barkOut);

  const finalBuf = new PixelBuffer(w, h);
  finalBuf.blitFrom(woodBuf);

  if (palette.hasLeaves) {
    const canopyBuf = new PixelBuffer(w, h);
    const pads: Array<[number, number, number, number]> = sparse
      ? [
          [cx + lean - spread * 0.85, forkY - 9, 4.2, 2.0],
          [cx + lean + spread * 0.8, forkY - 8, 4.0, 1.9],
          [cx + lean * 0.4, forkY - 13, 4.8, 2.2],
        ]
      : [
          [cx + lean - spread * 0.85, forkY - 9, 6.8, 2.7],
          [cx + lean + spread * 0.82, forkY - 8, 6.6, 2.6],
          [cx + lean * 0.4, forkY - 13, 8.6, 3.2],
          [cx + lean * 0.4 - 2, forkY - 15.2, 5.4, 2.0],
        ];
    for (const [px0, py0, rx, ry] of pads) {
      for (let py = Math.max(2, Math.floor(py0 - ry)); py <= Math.ceil(py0 + ry); py++) {
        const ldy = (py - py0) / ry;
        for (let px = Math.max(2, Math.floor(px0 - rx)); px <= Math.min(w - 3, Math.ceil(px0 + rx)); px++) {
          const ldx = (px - px0) / rx;
          if (ldx * ldx + ldy * ldy > 1.0) continue;
          const col =
            ldy > 0.42 ? leafDeep :
            ldy > 0.08 ? leafD :
            ldx < -0.2 && ldy < -0.35 ? leafHi :
            ldy < -0.25 ? leafL : leafM;
          canopyBuf.set(px, py, col);
        }
      }
    }
    canopyBuf.addOutline(leafOut);
    finalBuf.blitFrom(canopyBuf);
  }

  return finalBuf.toCanvas(ART_SCALE);
}

/**
 * V8 Distinct Volcanic Scorched Snag:
 * Charred lightning-split jagged deadwood with subtle glowing amber ember fissures.
 */
function buildScorchedTree(silhouette: number, palette: TreePalette): HTMLCanvasElement {
  const w = 30;
  const h = silhouette === 1 ? 46 : 42;
  const cx = Math.floor(w * 0.5);
  const gy = h - 4;
  const topY = gy - (22 + (silhouette % 2) * 4);

  const out = hexToPacked(palette.barkOutline);
  const d = hexToPacked(palette.barkDark);
  const m = hexToPacked(palette.barkMid);
  const l = hexToPacked(palette.barkLight);
  const ember = hexToPacked('#ff6e2b');
  const emberHi = hexToPacked('#ffd15c');

  const buf = new PixelBuffer(w, h);
  buf.drawTaperedBranch(cx - 1, gy - 1, cx - 4.5, gy + 1.2, 1.4, 0.45, d, m, l);
  buf.drawTaperedBranch(cx + 1, gy - 1, cx + 4.5, gy + 1.2, 1.4, 0.45, d, m, l);
  const bend = silhouette % 2 === 0 ? -1.4 : 1.4;
  buf.drawTaperedBranch(cx, gy + 1, cx + bend, gy - 13, 3.0, 1.9, d, m, l);
  buf.drawTaperedBranch(cx + bend, gy - 12, cx - bend * 0.6, topY, 1.9, 0.55, d, m, l);

  // Jagged fractured branches
  buf.drawTaperedBranch(cx + bend, gy - 12, cx - 9, gy - 20, 1.3, 0.35, d, m, l);
  buf.drawTaperedBranch(cx - 5, gy - 16, cx - 8, gy - 25, 0.75, 0.3, d, m, l);
  buf.drawTaperedBranch(cx + bend * 0.5, gy - 15, cx + 9.5, gy - 23, 1.25, 0.35, d, m, l);
  buf.drawTaperedBranch(cx + 5, gy - 19, cx + 8, gy - 16, 0.7, 0.3, d, m, l);
  if (silhouette !== 2) {
    buf.drawTaperedBranch(cx, gy - 20, cx - 5, topY - 4, 0.85, 0.3, d, m, l);
    buf.drawTaperedBranch(cx, gy - 19, cx + 5, topY - 2, 0.8, 0.3, d, m, l);
  }

  // Subtle glowing ember cracks inside charred bark
  buf.set(cx, gy - 4, ember);
  buf.set(cx, gy - 5, emberHi);
  buf.set(cx + (silhouette % 2 === 0 ? -1 : 1), gy - 9, ember);
  buf.set(Math.round(cx + bend), gy - 13, ember);

  buf.addOutline(out);
  return buf.toCanvas(ART_SCALE);
}

/**
 * Build lush pixel-art bushes matching the references (leafy, flower, berry, desert scrub, snowy bush).
 */
function buildBush(
  style: 'green_0' | 'green_1' | 'flower' | 'berry' | 'desert_0' | 'desert_1' | 'snow_0' | 'snow_1'
): HTMLCanvasElement {
  const w = 24;
  const h = 19;
  const buf = new PixelBuffer(w, h);

  if (style === 'desert_0' || style === 'desert_1') {
    const out = hexToPacked('#3a2c1d');
    const twigD = hexToPacked('#6f5438');
    const twigL = hexToPacked('#9c7952');
    const leafD = hexToPacked('#6b773f');
    const leafM = hexToPacked('#8c9b52');
    const leafL = hexToPacked('#b0be6d');
    const cx = 12;
    const by = 16;

    if (style === 'desert_0') {
      // Dry desert sage scrub bush
      buf.drawTaperedBranch(cx, by, cx - 6, by - 8, 1.1, 0.5, twigD, twigD, twigL);
      buf.drawTaperedBranch(cx, by, cx + 6, by - 7, 1.1, 0.5, twigD, twigD, twigL);
      buf.drawTaperedBranch(cx, by, cx - 1, by - 10, 1.2, 0.5, twigD, twigD, twigL);
      const puffs: Array<[number, number, number, number]> = [
        [cx - 6, by - 7, 3.6, 2.8],
        [cx + 5, by - 6, 3.6, 2.8],
        [cx, by - 9, 4.2, 3.2],
        [cx - 2, by - 4, 3.8, 2.5],
      ];
      for (const [px, py, rx, ry] of puffs) {
        buf.fillEllipse(px, py, rx, ry, leafM);
        buf.fillEllipse(px - 0.8, py - 0.8, rx * 0.65, ry * 0.55, leafL);
        buf.fillEllipse(px + 0.8, py + 1.0, rx * 0.65, ry * 0.45, leafD);
      }
    } else {
      // Desert bare thorn-scrub bramble
      buf.drawTaperedBranch(cx, by, cx - 7, by - 6, 1.1, 0.4, twigD, twigD, twigL);
      buf.drawTaperedBranch(cx, by, cx - 4, by - 10, 1.0, 0.4, twigD, twigD, twigL);
      buf.drawTaperedBranch(cx, by, cx + 2, by - 11, 1.0, 0.4, twigD, twigD, twigL);
      buf.drawTaperedBranch(cx, by, cx + 7, by - 7, 1.0, 0.4, twigD, twigD, twigL);
      buf.drawTaperedBranch(cx + 3, by - 5, cx + 8, by - 3, 0.7, 0.3, twigD, twigD, twigL);
    }
    buf.addOutline(out);
    return buf.toCanvas(ART_SCALE);
  }

  const isSnow = style === 'snow_0' || style === 'snow_1';
  const out = hexToPacked(isSnow ? '#1e3545' : '#163529');
  const deep = hexToPacked(isSnow ? '#244b52' : '#1f5436');
  const dark = hexToPacked(isSnow ? '#35696e' : '#2f8043');
  const mid = hexToPacked(isSnow ? '#4b8787' : '#4db34b');
  const light = hexToPacked(isSnow ? '#73aba8' : '#7bdb58');
  const hi = hexToPacked(isSnow ? '#9ec9c5' : '#aff078');

  const clusters: Array<[number, number, number, number]> =
    style === 'green_1' || style === 'snow_1'
      ? [
          [7, 12, 5.2, 4.2],
          [16, 12, 5.2, 4.2],
          [12, 13, 6.4, 4.2],
          [9, 8, 5.0, 4.4],
          [15, 9, 4.6, 4.0],
        ]
      : [
          [6, 12, 4.8, 3.8],
          [17, 12, 4.8, 3.8],
          [12, 12, 6.2, 4.5],
          [11, 8, 5.8, 4.6],
          [15, 9, 4.2, 3.6],
        ];

  for (let ci = 0; ci < clusters.length; ci++) {
    const [ccx, ccy, rx, ry] = clusters[ci];
    for (let y = 2; y < h - 2; y++) {
      const dy = (y - ccy) / ry;
      for (let x = 2; x < w - 2; x++) {
        const dx = (x - ccx) / rx;
        if (dx * dx + dy * dy > 1.0) continue;
        const shade = -dx * 0.4 - dy * 0.65 + (bayerThreshold(x, y) - 0.5) * 0.2;
        let col = mid;
        if (shade < -0.35 || y >= 15) col = deep;
        else if (shade < -0.05) col = dark;
        else if (shade < 0.28) col = mid;
        else if (shade < 0.55) col = light;
        else col = hi;
        buf.set(x, y, col);
      }
    }
  }

  // Tiny warm woody twigs peeking at bush base (inspired by reference #19)
  buf.setHex(11, 15, '#523120');
  buf.setHex(12, 15, '#6b422b');
  buf.setHex(12, 14, '#523120');

  if (style === 'flower') {
    // Cozy warm orange-coral blossoms (inspired by reference #8)
    const blooms: Array<[number, number]> = [
      [7, 9],
      [14, 8],
      [10, 12],
      [16, 12],
    ];
    for (const [bx, by] of blooms) {
      buf.setHex(bx, by, '#f5c749');
      buf.setHex(bx - 1, by, '#ee7733');
      buf.setHex(bx + 1, by, '#e04f4f');
      buf.setHex(bx, by - 1, '#f49a42');
      buf.setHex(bx, by + 1, '#d44248');
    }
  } else if (style === 'berry') {
    // Red woodland berries (inspired by reference #16)
    const berries: Array<[number, number]> = [
      [7, 10],
      [12, 7],
      [16, 10],
      [10, 13],
      [14, 13],
    ];
    for (const [bx, by] of berries) {
      buf.setHex(bx, by, '#c9323b');
      buf.setHex(bx + 1, by, '#99212a');
      buf.setHex(bx, by - 1, '#f05b5b');
    }
  } else if (isSnow) {
    // Crisp snow cushion resting atop the snowy shrub
    const sHi = hexToPacked('#ffffff');
    const sL = hexToPacked('#e6f2fa');
    const sM = hexToPacked('#c5dbec');
    for (let x = 4; x < w - 4; x++) {
      for (let y = 2; y < 12; y++) {
        if (buf.isOpaque(x, y) && !buf.isOpaque(x, y - 1)) {
          buf.set(x, y, x < 12 ? sHi : sL);
          if (buf.isOpaque(x, y + 1)) buf.set(x, y + 1, sL);
          if (buf.isOpaque(x, y + 2) && (x & 1) === 0) buf.set(x, y + 2, sM);
          break;
        }
      }
    }
  }

  buf.addOutline(out);
  return buf.toCanvas(ART_SCALE);
}

/**
 * Build faceted pixel-art rocks & boulders (purple-grey like refs #1/#6/#16, desert sandstone, snowy slate).
 */
function buildRock(style: 'normal' | 'desert' | 'snow' | 'volcanic', variant: number): HTMLCanvasElement {
  const isLarge = variant === 0;
  const w = isLarge ? 24 : 18;
  const h = isLarge ? 19 : 14;
  const buf = new PixelBuffer(w, h);

  const pal =
    style === 'desert'
      ? { out: '#3b2617', dark: '#805a39', mid: '#a87d50', light: '#cfa674', hi: '#ebd0a2' }
      : style === 'snow'
        ? { out: '#222b38', dark: '#546175', mid: '#78889e', light: '#a2b2c7', hi: '#edf5fc' }
        : style === 'volcanic'
          ? { out: '#171214', dark: '#382d30', mid: '#544447', light: '#736064', hi: '#9c786e' }
          : { out: '#27293b', dark: '#6d6b85', mid: '#9493ab', light: '#bab9c9', hi: '#dedee6' };

  const pOut = hexToPacked(pal.out);
  const pDark = hexToPacked(pal.dark);
  const pMid = hexToPacked(pal.mid);
  const pLight = hexToPacked(pal.light);
  const pHi = hexToPacked(pal.hi);

  const cx = w * 0.5;
  const cy = h - (isLarge ? 6.5 : 4.8);
  const rx = isLarge ? 8.8 : variant === 1 ? 6.4 : 5.2;
  const ry = isLarge ? 6.6 : variant === 1 ? 4.8 : 3.8;

  for (let y = 2; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const dx = (x - cx) / rx;
      const dy = (y - cy) / ry;
      // Flat resting bottom edge + chunky faceted top dome
      const flatBot = y > h - 3 ? 0.8 : 0;
      const facet = Math.abs(Math.sin(Math.atan2(dy, dx) * 3 + variant * 1.4)) * 0.16;
      const d = dx * dx + dy * dy + facet + flatBot;
      if (d > 1.0) continue;

      // Crisp planar pixel-art facet shading (top-left bright, right cool shadowed)
      const plane = -dx * 0.65 - dy * 0.72;
      const crack = ((x * 3 - y * 2) === 4 && x > cx - 2 && x < cx + 3 && isLarge);
      let col = pMid;
      if (crack || plane < -0.25) col = pDark;
      else if (plane < 0.18) col = pMid;
      else if (plane < 0.58) col = pLight;
      else col = pHi;

      buf.set(x, y, col);
    }
  }

  // Optional secondary pebble tucked right beside large boulder (like ref #5)
  if (isLarge) {
    buf.fillEllipse(cx + 6.5, h - 4, 2.8, 2.0, pMid);
    buf.fillEllipse(cx + 5.8, h - 4.6, 1.5, 1.1, pLight);
  }

  // Tiny moss tufts on normal boulders, snow dusting on snow boulders
  if (style === 'normal' && variant < 2) {
    buf.setHex(Math.floor(cx - rx * 0.5), h - 3, '#4da848');
    buf.setHex(Math.floor(cx - rx * 0.5) + 1, h - 3, '#367f3a');
    buf.setHex(Math.floor(cx + 1), h - 3, '#4da848');
  } else if (style === 'snow') {
    for (let x = 2; x < w - 2; x++) {
      for (let y = 2; y < Math.floor(cy); y++) {
        if (buf.isOpaque(x, y) && !buf.isOpaque(x, y - 1)) {
          buf.set(x, y, hexToPacked('#f4f9fe'));
          if (buf.isOpaque(x, y + 1)) buf.set(x, y + 1, hexToPacked('#cde0f0'));
          break;
        }
      }
    }
  }

  buf.addOutline(pOut);
  return buf.toCanvas(ART_SCALE);
}

/**
 * Build a fallen hollow woodland log aligned along the isometric axis (inspired by refs #1 & #18).
 */
function buildFallenLog(): HTMLCanvasElement {
  const w = 26;
  const h = 18;
  const buf = new PixelBuffer(w, h);
  const out = hexToPacked('#2b170e');
  const bDark = hexToPacked('#593521');
  const bMid = hexToPacked('#825032');
  const bLight = hexToPacked('#ab7048');
  const cutWood = hexToPacked('#c78f5c');
  const hole = hexToPacked('#3b2419');

  // Isometric cylinder body from (7, 12) up-right to (19, 6)
  for (let s = 0; s <= 18; s++) {
    const t = s / 18;
    const px = 7 + t * 12;
    const py = 12 - t * 6;
    for (let oy = -3; oy <= 3; oy++) {
      const ix = Math.round(px);
      const iy = Math.round(py + oy);
      let col = bMid;
      if (oy <= -2) col = bLight;
      else if (oy >= 2) col = bDark;
      else if (((ix + iy) & 3) === 0) col = bDark;
      buf.set(ix, iy, col);
    }
  }
  // Cut hollow log face at lower-left end
  buf.fillEllipse(6.5, 12, 3.0, 3.4, cutWood);
  buf.fillEllipse(6.3, 12.2, 1.8, 2.1, hole);
  // Small broken branch stub sticking up
  buf.set(13, 5, bLight);
  buf.set(14, 5, bMid);
  buf.set(14, 6, bMid);
  // Subtle green moss touch at ground seam
  buf.setHex(11, 13, '#4eb04c');
  buf.setHex(12, 12, '#3a8b3d');
  buf.setHex(16, 10, '#4eb04c');

  buf.addOutline(out);
  return buf.toCanvas(ART_SCALE);
}

/**
 * Build the placeholder pixel-art explorer spritesheet:
 * - Frame size: 64 x 96 px (32 x 48 art-px at 2x uniform scale)
 * - 4 rows (directions): 0=down, 1=up, 2=left, 3=right
 * - 6 columns per row: [idle0, idle1, walk0, walk1, walk2, walk3]
 * Aesthetic inspired by attached chibi-cloaked traveler references (#1, #2, #9).
 */
function buildPlayerSpritesheet(): HTMLCanvasElement {
  const frameW = 32;
  const frameH = 48;
  const cols = 6;
  const rows = 4;
  const sheet = new PixelBuffer(frameW * cols, frameH * rows);

  const P = {
    out: hexToPacked('#241612'),
    skin: hexToPacked('#f7e4cf'),
    skinShade: hexToPacked('#dfc1a5'),
    blush: hexToPacked('#e89993'),
    eye: hexToPacked('#241612'),
    hairD: hexToPacked('#593220'),
    hairM: hexToPacked('#824b2e'),
    hairL: hexToPacked('#a86942'),
    cloakD: hexToPacked('#5e1824'),
    cloakM: hexToPacked('#8f2737'),
    cloakL: hexToPacked('#b83c4c'),
    tunic: hexToPacked('#ece4d0'),
    tunicShade: hexToPacked('#cbbda3'),
    belt: hexToPacked('#593b25'),
    buckle: hexToPacked('#e6be53'),
    pants: hexToPacked('#444b5c'),
    pantsShade: hexToPacked('#2f3542'),
    boot: hexToPacked('#3a2519'),
    bootHi: hexToPacked('#593a27'),
  };

  type Dir = 'down' | 'up' | 'left' | 'right';
  const dirs: Dir[] = ['down', 'up', 'left', 'right'];

  for (let r = 0; r < rows; r++) {
    const dir = dirs[r];
    for (let c = 0; c < cols; c++) {
      const fb = new PixelBuffer(frameW, frameH);
      const isIdle = c < 2;
      const walkStep = isIdle ? 0 : c - 2; // 0, 1, 2, 3

      // Gentle pixel bob for breathing idle & snappy 4-frame walk stride
      const bobY = isIdle ? (c === 1 ? 1 : 0) : walkStep === 1 || walkStep === 3 ? -1 : 0;
      const stride = isIdle
        ? 0
        : walkStep === 0
          ? -1
          : walkStep === 2
            ? 1
            : 0;

      const cx = 16;
      const feetY = 43; // ground anchor near bottom of 32x48 frame

      // --- Legs & Boots ---
      if (dir === 'down' || dir === 'up') {
        const lOff = stride < 0 ? -2 : stride > 0 ? 1 : 0;
        const rOff = stride > 0 ? -2 : stride < 0 ? 1 : 0;
        // Left leg
        fb.fillRect(cx - 4, feetY - 8 + lOff, 3, 6, P.pants);
        fb.fillRect(cx - 4, feetY - 3 + lOff, 3, 3, P.boot);
        fb.set(cx - 3, feetY - 3 + lOff, P.bootHi);
        // Right leg
        fb.fillRect(cx + 1, feetY - 8 + rOff, 3, 6, P.pantsShade);
        fb.fillRect(cx + 1, feetY - 3 + rOff, 3, 3, P.boot);
        fb.set(cx + 2, feetY - 3 + rOff, P.bootHi);
      } else {
        const flip = dir === 'left' ? -1 : 1;
        const backX = cx - stride * 2 * flip - 1;
        const frontX = cx + stride * 2 * flip - 1;
        fb.fillRect(backX, feetY - 8, 3, 6, P.pantsShade);
        fb.fillRect(backX, feetY - 3, 3, 3, P.boot);
        fb.fillRect(frontX, feetY - 8, 3, 6, P.pants);
        fb.fillRect(frontX, feetY - 3, 3, 3, P.boot);
        fb.set(frontX + (flip > 0 ? 1 : 0), feetY - 3, P.bootHi);
      }

      // --- Back Cloak Drape (visible behind front view & flowing in side/up views) ---
      const bodyTop = feetY - 17 + bobY;
      if (dir === 'down') {
        const sway = stride;
        fb.fillRect(cx - 6, bodyTop + 3, 12, 8, P.cloakD);
        fb.fillRect(cx - 7 + (sway > 0 ? 1 : 0), bodyTop + 7, 14, 4, P.cloakD);
        // Tunic & belt
        fb.fillRect(cx - 4, bodyTop + 1, 8, 9, P.tunic);
        fb.fillRect(cx + 2, bodyTop + 1, 2, 9, P.tunicShade);
        fb.fillRect(cx - 4, bodyTop + 7, 8, 2, P.belt);
        fb.fillRect(cx - 1, bodyTop + 7, 2, 2, P.buckle);
        // Shoulder cloak mantle
        fb.fillRect(cx - 6, bodyTop, 12, 4, P.cloakM);
        fb.fillRect(cx - 5, bodyTop, 5, 2, P.cloakL);
        fb.fillRect(cx - 2, bodyTop + 2, 4, 2, P.tunic); // open collar V
        // Arms swinging lightly
        const armL = stride > 0 ? -1 : stride < 0 ? 1 : 0;
        const armR = -armL;
        fb.fillRect(cx - 6, bodyTop + 3 + armL, 2, 5, P.tunic);
        fb.fillRect(cx - 6, bodyTop + 7 + armL, 2, 2, P.skin);
        fb.fillRect(cx + 4, bodyTop + 3 + armR, 2, 5, P.tunicShade);
        fb.fillRect(cx + 4, bodyTop + 7 + armR, 2, 2, P.skinShade);
      } else if (dir === 'up') {
        // Full flowing crimson cloak from behind (like reference #9!)
        fb.fillRect(cx - 6, bodyTop, 12, 5, P.cloakM);
        fb.fillRect(cx - 5, bodyTop, 6, 2, P.cloakL);
        fb.fillRect(cx - 7, bodyTop + 4, 14, 7, P.cloakM);
        fb.fillRect(cx - 6, bodyTop + 10, 12, 2, P.cloakD);
        // Cloak pleat folds
        fb.fillRect(cx - 4, bodyTop + 5, 1, 6, P.cloakD);
        fb.fillRect(cx + 3, bodyTop + 5, 1, 6, P.cloakD);
        fb.fillRect(cx - 2, bodyTop + 4, 3, 6, P.cloakL);
        // Hands peeking at sides
        fb.fillRect(cx - 7, bodyTop + 6 - stride, 1, 2, P.skinShade);
        fb.fillRect(cx + 6, bodyTop + 6 + stride, 1, 2, P.skinShade);
      } else {
        // Side profile with trailing traveler cloak (inspired by reference #9!)
        const flip = dir === 'left' ? -1 : 1;
        const trail = -flip;
        // Trailing cloak cape
        fb.fillRect(cx + (trail > 0 ? 1 : -7), bodyTop + 1, 6, 10, P.cloakM);
        fb.fillRect(cx + (trail > 0 ? 4 : -9 + (stride !== 0 ? trail : 0)), bodyTop + 6, 5, 6, P.cloakD);
        fb.fillRect(cx + (trail > 0 ? 1 : -5), bodyTop + 2, 3, 6, P.cloakL);
        // Side tunic torso
        fb.fillRect(cx - 3, bodyTop + 1, 6, 9, P.tunic);
        fb.fillRect(cx - 3, bodyTop + 7, 6, 2, P.belt);
        // Shoulder mantle
        fb.fillRect(cx - 4, bodyTop, 8, 3, P.cloakM);
        fb.fillRect(cx - 3, bodyTop, 4, 2, P.cloakL);
        // Swinging side arm
        const ax = cx + stride * flip - 1;
        fb.fillRect(ax, bodyTop + 3, 2, 5, P.tunicShade);
        fb.fillRect(ax, bodyTop + 7, 2, 2, P.skin);
      }

      // --- Head & Cozy Tousled Hair ---
      const headCy = bodyTop - 6;
      fb.fillEllipse(cx, headCy, 6.2, 5.8, P.skin);
      // Chin/right shadow
      fb.fillRect(cx + 4, headCy - 1, 2, 4, P.skinShade);
      fb.fillRect(cx - 4, headCy + 4, 8, 1, P.skinShade);

      if (dir === 'down') {
        // Hair crown & bangs
        fb.fillEllipse(cx, headCy - 3.2, 6.8, 4.4, P.hairM);
        fb.fillEllipse(cx - 1.5, headCy - 4.6, 4.0, 2.2, P.hairL);
        fb.fillRect(cx - 6, headCy - 2, 2, 5, P.hairD);
        fb.fillRect(cx + 4, headCy - 2, 2, 5, P.hairD);
        // Side-swept bangs
        fb.fillRect(cx - 4, headCy - 2, 3, 2, P.hairM);
        fb.fillRect(cx + 1, headCy - 2, 3, 1, P.hairD);
        // Expressive eyes & rosy cheeks
        fb.fillRect(cx - 3, headCy + 1, 1, 2, P.eye);
        fb.fillRect(cx + 2, headCy + 1, 1, 2, P.eye);
        fb.set(cx - 4, headCy + 3, P.blush);
        fb.set(cx + 3, headCy + 3, P.blush);
      } else if (dir === 'up') {
        // Full back of tousled hair
        fb.fillEllipse(cx, headCy - 0.5, 6.8, 6.1, P.hairM);
        fb.fillEllipse(cx - 1.6, headCy - 3.5, 4.2, 2.6, P.hairL);
        fb.fillRect(cx - 5, headCy + 2, 10, 3, P.hairD);
      } else {
        const flip = dir === 'left' ? -1 : 1;
        // Profile face & swept hair
        fb.fillEllipse(cx - flip * 1.0, headCy - 2.6, 6.6, 4.8, P.hairM);
        fb.fillEllipse(cx - flip * 1.5, headCy - 4.4, 3.8, 2.2, P.hairL);
        fb.fillRect(cx + (flip > 0 ? -6 : 2), headCy - 2, 4, 6, P.hairD);
        // Eye & cheek facing movement direction
        fb.fillRect(cx + flip * 3, headCy + 1, 1, 2, P.eye);
        fb.set(cx + flip * 2, headCy + 3, P.blush);
      }

      // Crisp dark espresso exterior outline around entire character silhouette
      fb.addOutline(P.out);

      sheet.blitFrom(fb, c * frameW, r * frameH);
    }
  }

  return sheet.toCanvas(ART_SCALE);
}

/**
 * Register a scaled HTMLCanvasElement into Phaser TextureManager with strict NEAREST filtering.
 */
function registerNearestCanvas(
  scene: Phaser.Scene,
  key: string,
  canvas: HTMLCanvasElement
): void {
  if (scene.textures.exists(key)) return;
  const tex = scene.textures.addCanvas(key, canvas);
  if (tex) {
    tex.setFilter(Phaser.Textures.FilterMode.NEAREST);
  }
}

let texturesBuiltForGame = new WeakSet<Phaser.Game>();

/**
 * Mark textures for rebuild (used after mobile WebGL context loss/restore).
 */
export function resetGameTextureCache(game: Phaser.Game): void {
  texturesBuiltForGame.delete(game);
}

/**
 * Generate and register all reusable nearest-neighbor pixel-art sprites and animations.
 * Executed once per Phaser.Game instance (~40-70ms total, reused across world regenerations).
 */
export function ensureGameTextures(scene: Phaser.Scene, forceRebuild = false): void {
  if (!forceRebuild && texturesBuiltForGame.has(scene.game)) return;
  texturesBuiltForGame.add(scene.game);

  // 1. V8 Compact multi-species trees (each family has its own distinct silhouette & builder)
  const variants: TreeVariant[] = [
    'normal_green',
    'normal_deep',
    'oak',
    'birch',
    'pine',
    'pine_snow',
    'autumn_orange',
    'autumn_yellow',
    'desert_dry',
    'desert_sparse',
    'snow_frosted',
    'winter_bare',
    'jungle_canopy',
    'swamp_willow',
    'volcanic_scorched',
  ];

  for (let vi = 0; vi < variants.length; vi++) {
    const variant = variants[vi];
    const palette = TREE_PALETTES[variant];
    for (let si = 0; si < TREE_SILHOUETTE_COUNT; si++) {
      let canvas: HTMLCanvasElement;
      if (variant === 'pine' || variant === 'pine_snow') {
        canvas = buildPineTree(si, palette);
      } else if (variant === 'jungle_canopy') {
        canvas = buildJungleTree(si, palette);
      } else if (variant === 'swamp_willow') {
        canvas = buildWillowTree(si, palette);
      } else if (variant === 'desert_dry') {
        canvas = buildAcaciaTree(si, palette, false);
      } else if (variant === 'desert_sparse') {
        canvas = buildAcaciaTree(si, palette, true);
      } else if (variant === 'volcanic_scorched') {
        canvas = buildScorchedTree(si, palette);
      } else if (variant === 'normal_deep') {
        canvas = buildLayeredTree(DEEP_ASH_SPECS[si], palette, 1500 + si * 29);
      } else if (variant === 'oak') {
        canvas = buildLayeredTree(OAK_TREE_SPECS[si], palette, 2000 + vi * 53 + si * 37);
      } else if (variant === 'birch') {
        canvas = buildLayeredTree(BIRCH_TREE_SPECS[si], palette, 3000 + si * 41, true);
      } else {
        canvas = buildLayeredTree(PRIMARY_TREE_SPECS[si], palette, 1000 + vi * 97 + si * 31);
      }
      registerNearestCanvas(scene, `tree_${variant}_${si}`, canvas);
    }
  }

  // 2. Bushes & biome shrubs
  const bushStyles = [
    'green_0',
    'green_1',
    'flower',
    'berry',
    'desert_0',
    'desert_1',
    'snow_0',
    'snow_1',
  ] as const;
  for (const s of bushStyles) {
    registerNearestCanvas(scene, `bush_${s}`, buildBush(s));
  }

  // 3. Faceted boulders & rocks
  const rockStyles = ['normal', 'desert', 'snow', 'volcanic'] as const;
  for (const s of rockStyles) {
    for (let v = 0; v < 3; v++) {
      registerNearestCanvas(scene, `rock_${s}_${v}`, buildRock(s, v));
    }
  }

  // 4. Fallen hollow woodland log
  registerNearestCanvas(scene, 'prop_log_0', buildFallenLog());

  // 5. Consistent directional ground shadows sized for V8 compact trees
  registerNearestCanvas(
    scene,
    'shadow_tree',
    PixelBuffer.createShadow(28, 13, 11.8, 5.2, 78).toCanvas(ART_SCALE)
  );
  registerNearestCanvas(
    scene,
    'shadow_tree_sparse',
    PixelBuffer.createShadow(22, 10, 9.0, 3.9, 56).toCanvas(ART_SCALE)
  );
  registerNearestCanvas(
    scene,
    'shadow_tree_narrow',
    PixelBuffer.createShadow(20, 9, 8.2, 3.6, 68).toCanvas(ART_SCALE)
  );
  registerNearestCanvas(
    scene,
    'shadow_med',
    PixelBuffer.createShadow(24, 11, 9.6, 4.4, 70).toCanvas(ART_SCALE)
  );
  registerNearestCanvas(
    scene,
    'shadow_small',
    PixelBuffer.createShadow(20, 9, 7.8, 3.6, 66).toCanvas(ART_SCALE)
  );
  registerNearestCanvas(
    scene,
    'shadow_player',
    PixelBuffer.createShadow(20, 10, 7.6, 3.6, 86).toCanvas(ART_SCALE)
  );

  // 6. V2 harvestable props, workstations, stumps, apple trees, coal rocks & effects
  registerV2WorldTextures(scene);

  // 7. V4 Wildlife creatures, immortal cat companion & crop/farmland sprites
  registerWildlifeTextures(scene);
  registerFarmingTextures(scene);
  registerEcosystemTextures(scene);

  // 8. Expanded 16-state 4-direction player spritesheet preserving the exact V1 character
  registerExpandedPlayerAnimations(scene);
}
