import Phaser from 'phaser';
import { WORLD_CONFIG } from '../config/worldConfig';
import { hexToPacked, packRgba } from '../assets/palettes';
import { bayerThreshold, PixelBuffer } from '../assets/PixelCanvas';
import { getCropDef, V5_CROPS, type CropDefinition } from '../data/v5Crops';

const ART_SCALE = WORLD_CONFIG.ART_SCALE;

export type CropKind = string;

export const CROP_KINDS: readonly string[] = V5_CROPS.map((c) => c.id);

function reg(scene: Phaser.Scene, key: string, canvas: HTMLCanvasElement): void {
  if (scene.textures.exists(key)) return;
  const tex = scene.textures.addCanvas(key, canvas);
  if (tex) tex.setFilter(Phaser.Textures.FilterMode.NEAREST);
}

export function getFarmSoilTextureKey(wet: boolean): string {
  return wet ? 'farm_soil_wet' : 'farm_soil_dry';
}

export function getCropStageTextureKey(crop: CropKind, stage: 0 | 1 | 2 | 3 | 4): string {
  return `farm_crop_${crop}_s${stage}`;
}

export function ensureCropStageTexture(
  scene: Phaser.Scene,
  crop: CropKind,
  stage: 0 | 1 | 2 | 3 | 4
): string {
  const key = getCropStageTextureKey(crop, stage);
  if (!scene.textures.exists(key)) {
    reg(scene, key, buildCropStageCanvas(crop, stage));
  }
  return key;
}

/**
 * Isometric diamond farmland plot with plowed soil furrows (dry vs freshly watered).
 */
function buildFarmSoilCanvas(wet: boolean): HTMLCanvasElement {
  const b = new PixelBuffer(32, 16);
  const darkCol = wet ? hexToPacked('#2b1a10') : hexToPacked('#593b25');
  const midCol = wet ? hexToPacked('#3d2618') : hexToPacked('#785133');
  const lightCol = wet ? hexToPacked('#523522') : hexToPacked('#946642');
  const sheenCol = packRgba(110, 152, 186, 170);

  for (let y = 2; y < 14; y++) {
    for (let x = 4; x < 28; x++) {
      const dx = (x - 15.5) / 12;
      const dy = (y - 7.5) / 5.5;
      if (Math.abs(dx) + Math.abs(dy) > 1.0) continue;

      const furrowPhase = (x + y * 2) % 4;
      const dith = bayerThreshold(x, y);
      let col = furrowPhase === 0 ? darkCol : furrowPhase === 2 ? lightCol : midCol;
      if (wet && furrowPhase === 2 && dith > 0.72) {
        col = sheenCol;
      }
      b.set(x, y, col);
    }
  }
  return b.toCanvas(ART_SCALE);
}

function shadePacked(hex: string, factor: number): number {
  const clean = hex.replace('#', '');
  const v = parseInt(clean.length === 6 ? clean : '7ac756', 16);
  const r = Math.max(0, Math.min(255, Math.round(((v >> 16) & 255) * factor)));
  const g = Math.max(0, Math.min(255, Math.round(((v >> 8) & 255) * factor)));
  const bl = Math.max(0, Math.min(255, Math.round((v & 255) * factor)));
  return hexToPacked(
    `#${r.toString(16).padStart(2, '0')}${g.toString(16).padStart(2, '0')}${bl.toString(16).padStart(2, '0')}`
  );
}

interface CropPalette {
  seed: number;
  leafD: number;
  leafM: number;
  leafL: number;
  fruitD: number;
  fruitM: number;
  fruitL: number;
  flower?: number;
}

function getCropPalette(crop: CropKind): CropPalette {
  switch (crop) {
    case 'carrot':
      return {
        seed: hexToPacked('#c4985a'),
        leafD: hexToPacked('#297335'),
        leafM: hexToPacked('#4eb84b'),
        leafL: hexToPacked('#84e063'),
        fruitD: hexToPacked('#b85318'),
        fruitM: hexToPacked('#f08229'),
        fruitL: hexToPacked('#ffae52'),
      };
    case 'potato':
      return {
        seed: hexToPacked('#b58d52'),
        leafD: hexToPacked('#2e6e35'),
        leafM: hexToPacked('#57ab48'),
        leafL: hexToPacked('#8cd466'),
        fruitD: hexToPacked('#9c7138'),
        fruitM: hexToPacked('#cfa363'),
        fruitL: hexToPacked('#ebd08d'),
        flower: hexToPacked('#fff5d6'),
      };
    case 'tomato':
      return {
        seed: hexToPacked('#d9c273'),
        leafD: hexToPacked('#256930'),
        leafM: hexToPacked('#46a346'),
        leafL: hexToPacked('#78d45c'),
        fruitD: hexToPacked('#a3211a'),
        fruitM: hexToPacked('#e33c32'),
        fruitL: hexToPacked('#ff8273'),
        flower: hexToPacked('#ffe66b'),
      };
    case 'cabbage':
      return {
        seed: hexToPacked('#827058'),
        leafD: hexToPacked('#2b6b33'),
        leafM: hexToPacked('#57b54a'),
        leafL: hexToPacked('#9be875'),
        fruitD: hexToPacked('#3b8c40'),
        fruitM: hexToPacked('#6ed459'),
        fruitL: hexToPacked('#bbf79e'),
      };
    case 'corn':
      return {
        seed: hexToPacked('#e6b83c'),
        leafD: hexToPacked('#2f7532'),
        leafM: hexToPacked('#54b545'),
        leafL: hexToPacked('#8ee063'),
        fruitD: hexToPacked('#c7921e'),
        fruitM: hexToPacked('#f2c844'),
        fruitL: hexToPacked('#ffe878'),
      };
    case 'onion':
      return {
        seed: hexToPacked('#3d3538'),
        leafD: hexToPacked('#327841'),
        leafM: hexToPacked('#57b55c'),
        leafL: hexToPacked('#8ce082'),
        fruitD: hexToPacked('#7d3e60'),
        fruitM: hexToPacked('#b56290'),
        fruitL: hexToPacked('#e39cc2'),
      };
    case 'wheat':
      return {
        seed: hexToPacked('#d9ba68'),
        leafD: hexToPacked('#3d853a'),
        leafM: hexToPacked('#75bd4b'),
        leafL: hexToPacked('#b3e366'),
        fruitD: hexToPacked('#ba8a27'),
        fruitM: hexToPacked('#e8be43'),
        fruitL: hexToPacked('#ffea85'),
      };
    case 'pumpkin':
      return {
        seed: hexToPacked('#ebe0be'),
        leafD: hexToPacked('#26662d'),
        leafM: hexToPacked('#469e43'),
        leafL: hexToPacked('#78cc58'),
        fruitD: hexToPacked('#b34b14'),
        fruitM: hexToPacked('#ed7521'),
        fruitL: hexToPacked('#ffaa4f'),
        flower: hexToPacked('#ffd147'),
      };
    default: {
      const def = getCropDef(crop);
      const leafHex = def?.foliageColor ?? '#48a846';
      const fruitHex = def?.accentColor ?? '#e0483e';
      const secHex = def?.secondaryColor ?? '#ffe680';
      return {
        seed: hexToPacked('#d4b97c'),
        leafD: shadePacked(leafHex, 0.68),
        leafM: hexToPacked(leafHex),
        leafL: shadePacked(leafHex, 1.3),
        fruitD: shadePacked(fruitHex, 0.72),
        fruitM: hexToPacked(fruitHex),
        fruitL: hexToPacked(secHex),
        flower: hexToPacked('#fff3b0'),
      };
    }
  }
}

function buildFruitTreeStageCanvas(def: CropDefinition, pal: CropPalette, stage: 0 | 1 | 2 | 3 | 4): HTMLCanvasElement {
  const b = new PixelBuffer(30, 38);
  const out = hexToPacked('#1a1f14');
  const cx = 15;
  const baseY = 34;
  const barkD = hexToPacked('#4d2e1b');
  const barkM = hexToPacked('#7d4d2f');
  const barkL = hexToPacked('#a36a43');

  if (stage === 0) {
    // Planted tree nut / sapling bud
    b.fillEllipse(cx, baseY - 1, 2.2, 1.4, barkM);
    b.fillRect(cx - 1, baseY - 3, 2, 2, pal.leafL);
    b.addOutline(out);
    return b.toCanvas(ART_SCALE);
  }

  if (stage === 1) {
    // Young sapling with woody twig + 3 leaves
    b.fillRect(cx - 1, baseY - 8, 2, 8, barkM);
    b.fillEllipse(cx, baseY - 9, 3.6, 2.5, pal.leafM);
    b.fillEllipse(cx - 1, baseY - 10, 2.0, 1.4, pal.leafL);
    b.addOutline(out);
    return b.toCanvas(ART_SCALE);
  }

  if (stage === 2) {
    // Juvenile orchard tree
    b.fillRect(cx - 1, baseY - 13, 3, 13, barkD);
    b.fillRect(cx - 1, baseY - 13, 2, 13, barkM);
    if (def.habit === 'palm') {
      for (const [dx, dy] of [[-5, -14], [5, -14], [-3, -16], [3, -16]]) {
        b.drawTaperedBranch(cx, baseY - 13, cx + dx, baseY + dy, 1.4, 0.6, pal.leafD, pal.leafM, pal.leafL);
      }
    } else {
      b.fillEllipse(cx, baseY - 15, 6.2, 5.0, pal.leafD);
      b.fillEllipse(cx - 1, baseY - 17, 4.8, 3.8, pal.leafM);
      b.fillEllipse(cx - 2, baseY - 18, 2.6, 2.0, pal.leafL);
    }
    b.addOutline(out);
    return b.toCanvas(ART_SCALE);
  }

  // Stage 3 & Stage 4: Full mature tree (stage 3 shows blossoms / regrowing canopy, stage 4 shows ripe fruit!)
  const trunkH = def.habit === 'palm' ? 20 : 16;
  b.fillRect(cx - 2, baseY - trunkH, 4, trunkH, barkD);
  b.fillRect(cx - 1, baseY - trunkH, 2, trunkH, barkM);
  b.fillRect(cx - 1, baseY - trunkH + 2, 1, trunkH - 4, barkL);

  if (def.habit === 'palm') {
    const fronds: Array<[number, number]> = [
      [-9, -18],
      [9, -18],
      [-7, -25],
      [7, -25],
      [0, -27],
    ];
    for (const [dx, dy] of fronds) {
      b.drawTaperedBranch(cx, baseY - trunkH, cx + dx, baseY + dy, 1.8, 0.7, pal.leafD, pal.leafM, pal.leafL);
    }
    if (stage === 3) {
      b.fillEllipse(cx, baseY - trunkH - 1, 2.5, 1.5, pal.flower ?? pal.leafL);
    } else {
      const fSpots: Array<[number, number]> = [
        [-2, -trunkH + 2],
        [2, -trunkH + 2],
        [0, -trunkH + 4],
      ];
      for (const [ox, oy] of fSpots) {
        b.fillEllipse(cx + ox, baseY + oy, 1.8, 1.9, pal.fruitM);
        b.set(cx + ox - 1, baseY + oy - 1, pal.fruitL);
      }
    }
  } else {
    b.fillEllipse(cx, baseY - 19, 8.8, 7.0, pal.leafD);
    b.fillEllipse(cx - 1, baseY - 21, 7.6, 5.8, pal.leafM);
    b.fillEllipse(cx - 3, baseY - 23, 4.6, 3.4, pal.leafL);

    if (stage === 3 && pal.flower) {
      for (const [ox, oy] of [[-4, -22], [3, -24], [0, -18], [5, -19], [-5, -17]]) {
        b.set(cx + ox, baseY + oy, pal.flower);
      }
    } else if (stage === 4) {
      const fSpots: Array<[number, number]> = [
        [-4, -22],
        [3, -23],
        [0, -17],
        [5, -19],
        [-5, -17],
      ];
      for (const [ox, oy] of fSpots) {
        b.fillEllipse(cx + ox, baseY + oy, 1.7, 1.6, pal.fruitM);
        b.set(cx + ox - 1, baseY + oy - 1, pal.fruitL);
      }
    }
  }

  b.addOutline(out);
  return b.toCanvas(ART_SCALE);
}

function buildCropStageCanvas(crop: CropKind, stage: 0 | 1 | 2 | 3 | 4): HTMLCanvasElement {
  const def = getCropDef(crop);
  const pal = getCropPalette(crop);

  // Fruit trees render taller orchard / palm tree sprites distinct from field crops!
  if (def?.isTreeCrop) {
    return buildFruitTreeStageCanvas(def, pal, stage);
  }

  const b = new PixelBuffer(22, 24);
  const out = hexToPacked('#1d2115');
  const cx = 11;
  const baseY = 20;

  if (stage === 0) {
    b.set(cx - 3, baseY - 1, pal.seed);
    b.set(cx, baseY - 2, pal.seed);
    b.set(cx + 3, baseY - 1, pal.seed);
    b.set(cx - 1, baseY, pal.seed);
    b.set(cx + 2, baseY, pal.seed);
    b.addOutline(out);
    return b.toCanvas(ART_SCALE);
  }

  if (stage === 1) {
    const spots = [-3, 0, 3];
    for (const sx of spots) {
      b.set(cx + sx, baseY - 1, pal.leafD);
      b.set(cx + sx, baseY - 2, pal.leafM);
      b.set(cx + sx - 1, baseY - 3, pal.leafL);
      b.set(cx + sx + 1, baseY - 3, pal.leafM);
    }
    b.addOutline(out);
    return b.toCanvas(ART_SCALE);
  }

  if (stage === 2) {
    if (crop === 'corn' || crop === 'wheat' || def?.habit === 'grain') {
      const xs = [-3, 0, 3];
      for (const sx of xs) {
        b.fillRect(cx + sx, baseY - 6, 1, 6, pal.leafD);
        b.set(cx + sx - 1, baseY - 4, pal.leafM);
        b.set(cx + sx + 1, baseY - 5, pal.leafL);
      }
    } else if (def?.habit === 'vine') {
      b.fillEllipse(cx - 3, baseY - 2, 3.2, 1.8, pal.leafM);
      b.fillEllipse(cx + 3, baseY - 2, 3.2, 1.8, pal.leafD);
      b.fillEllipse(cx, baseY - 3, 2.8, 1.8, pal.leafL);
    } else {
      b.fillEllipse(cx, baseY - 3, 5.2, 2.8, pal.leafM);
      b.fillEllipse(cx - 2, baseY - 5, 2.6, 1.8, pal.leafL);
      b.fillEllipse(cx + 2, baseY - 4, 2.4, 1.6, pal.leafD);
    }
    b.addOutline(out);
    return b.toCanvas(ART_SCALE);
  }

  if (stage === 3) {
    if (crop === 'corn' || crop === 'wheat' || def?.habit === 'grain') {
      const xs = [-4, 0, 4];
      for (const sx of xs) {
        b.fillRect(cx + sx, baseY - 10, 2, 10, pal.leafM);
        b.set(cx + sx - 1, baseY - 7, pal.leafL);
        b.set(cx + sx + 2, baseY - 6, pal.leafD);
        if (crop === 'wheat') {
          b.fillRect(cx + sx, baseY - 11, 2, 2, pal.leafL);
        }
      }
    } else if (
      crop === 'tomato' ||
      def?.id === 'grapes' ||
      def?.id === 'peas' ||
      def?.id === 'beans' ||
      def?.id === 'cucumber'
    ) {
      const stake = hexToPacked('#784c2b');
      b.fillRect(cx - 4, baseY - 12, 2, 12, stake);
      b.fillRect(cx + 3, baseY - 12, 2, 12, stake);
      b.fillEllipse(cx, baseY - 6, 5.0, 4.2, pal.leafM);
      b.fillEllipse(cx - 1, baseY - 8, 2.8, 2.2, pal.leafL);
      b.set(cx - 2, baseY - 7, pal.flower ?? pal.leafL);
      b.set(cx + 2, baseY - 5, pal.flower ?? pal.leafL);
    } else {
      b.fillEllipse(cx, baseY - 4, 6.0, 3.6, pal.leafM);
      b.fillEllipse(cx - 1.5, baseY - 6, 3.5, 2.2, pal.leafL);
      if (pal.flower) {
        b.set(cx - 2, baseY - 7, pal.flower);
        b.set(cx + 2, baseY - 5, pal.flower);
      }
    }
    b.addOutline(out);
    return b.toCanvas(ART_SCALE);
  }

  // Stage 4: Full lush harvest-ready crop!
  if (crop === 'carrot') {
    for (const sx of [-4, 0, 4]) {
      b.fillRect(cx + sx - 1, baseY - 3, 2, 3, pal.fruitM);
      b.set(cx + sx - 1, baseY - 3, pal.fruitL);
      b.drawTaperedBranch(cx + sx, baseY - 4, cx + sx - 2, baseY - 9, 0.9, 0.5, pal.leafD, pal.leafM, pal.leafL);
      b.drawTaperedBranch(cx + sx, baseY - 4, cx + sx + 2, baseY - 8, 0.9, 0.5, pal.leafD, pal.leafM, pal.leafL);
    }
  } else if (crop === 'potato') {
    b.fillEllipse(cx - 4, baseY - 1, 2.1, 1.5, pal.fruitM);
    b.set(cx - 4, baseY - 2, pal.fruitL);
    b.fillEllipse(cx + 4, baseY - 1, 2.1, 1.5, pal.fruitM);
    b.set(cx + 3, baseY - 2, pal.fruitL);
    b.fillEllipse(cx, baseY - 6, 6.0, 3.5, pal.leafM);
    b.fillEllipse(cx - 1, baseY - 7.5, 3.6, 2.0, pal.leafL);
    b.set(cx - 2, baseY - 8, pal.flower!);
    b.set(cx + 2, baseY - 6, pal.flower!);
  } else if (crop === 'tomato') {
    const stake = hexToPacked('#784c2b');
    b.fillRect(cx, baseY - 14, 2, 14, stake);
    b.fillEllipse(cx, baseY - 7, 5.2, 5.0, pal.leafM);
    b.fillEllipse(cx - 1, baseY - 9, 3.0, 2.5, pal.leafL);
    const spots: Array<[number, number]> = [[-3, -8], [3, -6], [-2, -4], [2, -10]];
    for (const [ox, oy] of spots) {
      b.fillEllipse(cx + ox, baseY + oy, 1.6, 1.5, pal.fruitM);
      b.set(cx + ox - 1, baseY + oy - 1, pal.fruitL);
    }
  } else if (crop === 'cabbage') {
    b.fillEllipse(cx - 4, baseY - 2, 2.6, 1.8, pal.leafD);
    b.fillEllipse(cx + 4, baseY - 2, 2.6, 1.8, pal.leafD);
    b.fillEllipse(cx, baseY - 4, 4.6, 3.8, pal.fruitM);
    b.fillEllipse(cx - 0.5, baseY - 5, 3.0, 2.4, pal.fruitL);
  } else if (crop === 'corn') {
    for (const sx of [-4, 0, 4]) {
      b.fillRect(cx + sx, baseY - 14, 2, 14, pal.leafM);
      b.set(cx + sx - 2, baseY - 8, pal.leafL);
      b.set(cx + sx + 2, baseY - 10, pal.leafD);
      b.fillRect(cx + sx + 1, baseY - 9, 2, 4, pal.fruitM);
      b.set(cx + sx + 1, baseY - 9, pal.fruitL);
      b.set(cx + sx, baseY - 15, pal.fruitD);
    }
  } else if (crop === 'onion') {
    for (const sx of [-4, 0, 4]) {
      b.fillEllipse(cx + sx, baseY - 2, 2.2, 2.0, pal.fruitM);
      b.set(cx + sx - 1, baseY - 3, pal.fruitL);
      b.fillRect(cx + sx, baseY - 8, 1, 5, pal.leafM);
      b.set(cx + sx, baseY - 9, pal.leafL);
    }
  } else if (crop === 'wheat') {
    for (const sx of [-5, -2, 1, 4]) {
      b.fillRect(cx + sx, baseY - 10, 1, 10, pal.fruitD);
      b.fillRect(cx + sx, baseY - 14, 2, 5, pal.fruitM);
      b.set(cx + sx, baseY - 14, pal.fruitL);
      b.set(cx + sx + 1, baseY - 12, pal.fruitL);
    }
  } else if (crop === 'pumpkin') {
    b.fillEllipse(cx - 5, baseY - 2, 3.2, 2.0, pal.leafM);
    b.fillEllipse(cx + 5, baseY - 2, 3.0, 1.8, pal.leafD);
    b.fillEllipse(cx, baseY - 4, 4.8, 3.6, pal.fruitM);
    b.fillEllipse(cx - 1, baseY - 5, 2.4, 2.2, pal.fruitL);
    b.fillRect(cx - 2, baseY - 6, 1, 5, pal.fruitD);
    b.fillRect(cx + 2, baseY - 6, 1, 5, pal.fruitD);
    b.fillRect(cx, baseY - 9, 2, 2, pal.leafD);
  } else if (def?.habit === 'bush') {
    b.fillEllipse(cx, baseY - 5, 6.2, 4.6, pal.leafD);
    b.fillEllipse(cx - 1, baseY - 6, 5.2, 3.8, pal.leafM);
    b.fillEllipse(cx - 2, baseY - 8, 3.0, 2.2, pal.leafL);
    for (const [ox, oy] of [[-3, -6], [3, -5], [0, -8], [-2, -3], [2, -7]]) {
      b.fillEllipse(cx + ox, baseY + oy, 1.5, 1.5, pal.fruitM);
      b.set(cx + ox - 1, baseY + oy - 1, pal.fruitL);
    }
  } else if (def?.habit === 'vine') {
    if (def.fruitShape === 'melon') {
      b.fillEllipse(cx - 5, baseY - 2, 3.0, 1.8, pal.leafM);
      b.fillEllipse(cx + 5, baseY - 2, 3.0, 1.8, pal.leafD);
      b.fillEllipse(cx, baseY - 4, 4.8, 3.6, pal.fruitM);
      b.fillEllipse(cx - 1, baseY - 5, 2.4, 2.0, pal.fruitL);
      b.fillRect(cx, baseY - 8, 2, 2, pal.leafD);
    } else {
      const stake = hexToPacked('#784c2b');
      b.fillRect(cx - 4, baseY - 14, 2, 14, stake);
      b.fillRect(cx + 3, baseY - 14, 2, 14, stake);
      b.fillEllipse(cx, baseY - 7, 5.4, 4.6, pal.leafM);
      for (const [ox, oy] of [[-2, -7], [2, -8], [0, -4]]) {
        b.fillEllipse(cx + ox, baseY + oy, 1.6, 2.0, pal.fruitM);
        b.set(cx + ox, baseY + oy - 1, pal.fruitL);
      }
    }
  } else if (def?.habit === 'root') {
    for (const sx of [-4, 0, 4]) {
      b.fillEllipse(cx + sx, baseY - 2, 2.1, 2.0, pal.fruitM);
      b.set(cx + sx - 1, baseY - 3, pal.fruitL);
      b.drawTaperedBranch(cx + sx, baseY - 4, cx + sx - 1, baseY - 10, 1.0, 0.5, pal.leafD, pal.leafM, pal.leafL);
      b.drawTaperedBranch(cx + sx, baseY - 4, cx + sx + 2, baseY - 9, 0.9, 0.5, pal.leafD, pal.leafM, pal.leafL);
    }
  } else {
    // Leafy / pineapple crown / cauliflower / broccoli
    b.fillEllipse(cx - 4, baseY - 2, 2.6, 1.8, pal.leafD);
    b.fillEllipse(cx + 4, baseY - 2, 2.6, 1.8, pal.leafD);
    b.fillEllipse(cx, baseY - 5, 4.4, 3.8, pal.fruitM);
    b.fillEllipse(cx - 1, baseY - 6, 2.8, 2.2, pal.fruitL);
    if (def?.id === 'pineapple') {
      b.fillRect(cx - 2, baseY - 11, 4, 3, pal.leafL);
    }
  }

  b.addOutline(out);
  return b.toCanvas(ART_SCALE);
}

export function registerFarmingTextures(scene: Phaser.Scene): void {
  reg(scene, getFarmSoilTextureKey(false), buildFarmSoilCanvas(false));
  reg(scene, getFarmSoilTextureKey(true), buildFarmSoilCanvas(true));
}
