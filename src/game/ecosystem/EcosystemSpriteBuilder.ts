import Phaser from 'phaser';
import { WORLD_CONFIG } from '../config/worldConfig';
import { hexToPacked } from '../assets/palettes';
import { PixelBuffer } from '../assets/PixelCanvas';

const ART_SCALE = WORLD_CONFIG.ART_SCALE;

function registerNearest(scene: Phaser.Scene, key: string, canvas: HTMLCanvasElement): void {
  if (scene.textures.exists(key)) return;
  const tex = scene.textures.addCanvas(key, canvas);
  if (tex) tex.setFilter(Phaser.Textures.FilterMode.NEAREST);
}

function buildSeedSprite(isTree: boolean): HTMLCanvasElement {
  const buf = new PixelBuffer(12, 10);
  const out = hexToPacked('#2b1a10');
  const soil = hexToPacked('#6e482b');
  const shell = hexToPacked(isTree ? '#8f5932' : '#c9a653');
  const hi = hexToPacked(isTree ? '#b87b4b' : '#ecd07d');
  // Tiny mound of soil + nestled acorn/seed
  buf.fillEllipse(6, 7.2, 3.6, 1.5, soil);
  buf.set(5, 6, shell);
  buf.set(6, 5, hi);
  buf.set(6, 6, shell);
  buf.set(7, 6, shell);
  if (isTree) {
    buf.set(6, 4, hexToPacked('#59341b')); // acorn cap
  }
  buf.addOutline(out);
  return buf.toCanvas(ART_SCALE);
}

function buildSproutSprite(isTree: boolean): HTMLCanvasElement {
  const buf = new PixelBuffer(14, 14);
  const out = hexToPacked('#173322');
  const stem = hexToPacked(isTree ? '#7a5230' : '#4a9e44');
  const leafD = hexToPacked('#3a853c');
  const leafL = hexToPacked('#82db5c');
  // Stem
  buf.set(7, 11, stem);
  buf.set(7, 10, stem);
  buf.set(7, 9, stem);
  // Two tender cotyledon leaves
  buf.set(5, 8, leafD);
  buf.set(6, 8, leafL);
  buf.set(8, 8, leafL);
  buf.set(9, 8, leafD);
  buf.set(6, 7, leafL);
  buf.set(8, 7, leafD);
  buf.addOutline(out);
  return buf.toCanvas(ART_SCALE);
}

function buildSaplingSprite(family: 'deciduous' | 'pine' | 'palm' | 'arid'): HTMLCanvasElement {
  const buf = new PixelBuffer(18, 22);
  const out = hexToPacked(family === 'arid' ? '#362417' : '#163529');
  const barkD = hexToPacked('#5e3b24');
  const barkL = hexToPacked('#8c5938');
  const cx = 9;
  const gy = 19;

  // Slender whippy sapling stem
  buf.drawTaperedBranch(cx, gy, cx + 0.5, gy - 8, 1.0, 0.55, barkD, barkD, barkL);

  if (family === 'pine') {
    const lD = hexToPacked('#1f4f3c');
    const lM = hexToPacked('#317853');
    const lL = hexToPacked('#50a86d');
    for (let y = 5; y <= 15; y++) {
      const t = (y - 5) / 10;
      const span = 0.8 + t * 3.8;
      for (let x = Math.floor(cx - span); x <= Math.ceil(cx + span); x++) {
        buf.set(x, y, x < cx ? lL : y > 13 ? lD : lM);
      }
    }
  } else if (family === 'palm') {
    const lM = hexToPacked('#48a346');
    const lL = hexToPacked('#7cdb63');
    buf.drawTaperedBranch(cx, gy - 8, cx - 5, gy - 10, 0.95, 0.35, lM, lM, lL);
    buf.drawTaperedBranch(cx, gy - 8, cx + 5, gy - 10, 0.95, 0.35, lM, lM, lL);
    buf.drawTaperedBranch(cx, gy - 8, cx, gy - 12, 0.95, 0.35, lM, lM, lL);
  } else if (family === 'arid') {
    const lD = hexToPacked('#6e7c3e');
    const lL = hexToPacked('#9eb056');
    buf.drawTaperedBranch(cx, gy - 5, cx - 4, gy - 9, 0.75, 0.35, barkD, barkD, barkL);
    buf.drawTaperedBranch(cx, gy - 6, cx + 4, gy - 10, 0.75, 0.35, barkD, barkD, barkL);
    buf.fillEllipse(cx - 3.5, gy - 10, 2.5, 1.6, lD);
    buf.fillEllipse(cx + 3.5, gy - 10.5, 2.7, 1.7, lL);
  } else {
    const lD = hexToPacked('#2d7841');
    const lM = hexToPacked('#4cb34b');
    const lL = hexToPacked('#7fe05e');
    buf.fillEllipse(cx - 2, gy - 9, 3.2, 2.6, lD);
    buf.fillEllipse(cx + 2, gy - 9, 3.0, 2.5, lM);
    buf.fillEllipse(cx, gy - 11.5, 3.4, 2.9, lM);
    buf.fillEllipse(cx - 0.8, gy - 12.2, 2.1, 1.7, lL);
  }

  buf.addOutline(out);
  return buf.toCanvas(ART_SCALE);
}

function buildYoungTreeSprite(family: 'deciduous' | 'pine' | 'palm' | 'arid'): HTMLCanvasElement {
  const buf = new PixelBuffer(26, 34);
  const out = hexToPacked(family === 'arid' ? '#362417' : '#163529');
  const barkD = hexToPacked('#593621');
  const barkM = hexToPacked('#7c4c2f');
  const barkL = hexToPacked('#a16842');
  const cx = 13;
  const gy = 31;

  buf.drawTaperedBranch(cx, gy, cx, gy - 11, 1.7, 0.95, barkD, barkM, barkL);

  if (family === 'pine') {
    const lD = hexToPacked('#1d4b3b');
    const lM = hexToPacked('#2d7350');
    const lL = hexToPacked('#4da168');
    const tiers = [
      [11, 22, 6.8],
      [7, 16, 5.4],
      [3, 11, 3.8],
    ];
    for (const [top, bot, maxW] of tiers) {
      for (let y = top; y <= bot; y++) {
        const v = (y - top) / (bot - top);
        const span = Math.max(0.9, v * maxW);
        for (let x = Math.floor(cx - span); x <= Math.ceil(cx + span); x++) {
          buf.set(x, y, x < cx - 0.5 ? lL : v > 0.78 ? lD : lM);
        }
      }
    }
  } else if (family === 'palm') {
    const lD = hexToPacked('#317d3b');
    const lL = hexToPacked('#6dd45b');
    const topY = gy - 12;
    buf.drawTaperedBranch(cx, topY, cx - 8, topY - 3, 1.2, 0.4, lD, lD, lL);
    buf.drawTaperedBranch(cx, topY, cx + 8, topY - 3, 1.2, 0.4, lD, lD, lL);
    buf.drawTaperedBranch(cx, topY, cx - 6, topY + 3, 1.1, 0.35, lD, lD, lL);
    buf.drawTaperedBranch(cx, topY, cx + 6, topY + 3, 1.1, 0.35, lD, lD, lL);
    buf.drawTaperedBranch(cx, topY, cx, topY - 7, 1.1, 0.35, lD, lD, lL);
  } else if (family === 'arid') {
    const lD = hexToPacked('#6b773f');
    const lM = hexToPacked('#8c9b52');
    const lL = hexToPacked('#b0be6d');
    buf.drawTaperedBranch(cx, gy - 7, cx - 6, gy - 14, 1.2, 0.45, barkD, barkM, barkL);
    buf.drawTaperedBranch(cx, gy - 8, cx + 6, gy - 14, 1.2, 0.45, barkD, barkM, barkL);
    buf.fillEllipse(cx - 6, gy - 15, 4.4, 2.2, lD);
    buf.fillEllipse(cx + 6, gy - 15.5, 4.5, 2.2, lM);
    buf.fillEllipse(cx, gy - 17, 5.2, 2.4, lM);
    buf.fillEllipse(cx - 1.2, gy - 17.8, 3.2, 1.5, lL);
  } else {
    const lDeep = hexToPacked('#1f5436');
    const lDark = hexToPacked('#2f8043');
    const lMid = hexToPacked('#4db34b');
    const lLight = hexToPacked('#7bdb58');
    buf.drawTaperedBranch(cx, gy - 8, cx - 4.5, gy - 13, 1.1, 0.4, barkD, barkM, barkL);
    buf.drawTaperedBranch(cx, gy - 8, cx + 4.5, gy - 13, 1.1, 0.4, barkD, barkM, barkL);
    const puffs: Array<[number, number, number, number, number]> = [
      [cx - 4.2, gy - 12.5, 4.6, 3.8, lDark],
      [cx + 4.2, gy - 12.5, 4.5, 3.6, lDeep],
      [cx, gy - 13.5, 5.2, 4.2, lMid],
      [cx - 1.4, gy - 17, 4.0, 3.4, lLight],
      [cx + 2.0, gy - 16.2, 3.6, 3.2, lMid],
    ];
    for (const [px, py, rx, ry, c] of puffs) {
      buf.fillEllipse(px, py, rx, ry, c);
    }
  }

  buf.addOutline(out);
  return buf.toCanvas(ART_SCALE);
}

function buildDeadSnagSprite(style: 'deciduous' | 'pine' | 'palm'): HTMLCanvasElement {
  const buf = new PixelBuffer(28, 40);
  const out = hexToPacked('#261d19');
  const d = hexToPacked('#54463d');
  const m = hexToPacked('#736256');
  const l = hexToPacked('#948274');
  const cx = 14;
  const gy = 37;

  buf.drawTaperedBranch(cx - 0.8, gy, cx - 3.4, gy + 1.4, 1.2, 0.45, d, m, l);
  buf.drawTaperedBranch(cx + 0.8, gy, cx + 3.4, gy + 1.4, 1.2, 0.45, d, m, l);
  buf.drawTaperedBranch(cx, gy, cx + (style === 'palm' ? 2 : -0.6), gy - 23, 2.4, 0.8, d, m, l);

  if (style === 'deciduous') {
    buf.drawTaperedBranch(cx - 0.5, gy - 11, cx - 8.5, gy - 20, 1.3, 0.4, d, m, l);
    buf.drawTaperedBranch(cx, gy - 14, cx + 8, gy - 22, 1.2, 0.4, d, m, l);
    buf.drawTaperedBranch(cx - 4.5, gy - 16, cx - 9, gy - 14, 0.7, 0.3, d, m, l);
    buf.drawTaperedBranch(cx + 4.5, gy - 18, cx + 9, gy - 17, 0.7, 0.3, d, m, l);
  } else if (style === 'pine') {
    for (let y = 8; y <= 24; y += 4.5) {
      const span = 2.2 + ((y - 8) / 16) * 5;
      buf.drawTaperedBranch(cx, gy - y, cx - span, gy - y + 2, 0.75, 0.3, d, m, l);
      buf.drawTaperedBranch(cx, gy - y, cx + span, gy - y + 2, 0.75, 0.3, d, m, l);
    }
  } else {
    buf.drawTaperedBranch(cx + 2, gy - 22, cx - 3, gy - 19, 0.8, 0.35, d, m, l);
    buf.drawTaperedBranch(cx + 2, gy - 22, cx + 6, gy - 18, 0.8, 0.35, d, m, l);
  }

  buf.addOutline(out);
  return buf.toCanvas(ART_SCALE);
}

function buildDecayingStumpSprite(stage: 0 | 1 | 2): HTMLCanvasElement {
  const buf = new PixelBuffer(22, 18);
  const out = hexToPacked('#2b170e');
  const bDark = hexToPacked(stage === 2 ? '#3d281c' : '#593521');
  const bMid = hexToPacked(stage === 2 ? '#593c2a' : '#825032');
  const bLight = hexToPacked(stage === 2 ? '#6e4d37' : '#ab7048');
  const cutWood = hexToPacked(stage === 0 ? '#d9a46c' : stage === 1 ? '#b08253' : '#735036');
  const ringCol = hexToPacked('#8c5935');
  const moss = hexToPacked('#4da848');
  const mossD = hexToPacked('#327834');
  const shroomCap = hexToPacked('#d97a4a');
  const shroomHi = hexToPacked('#f2a679');

  const cx = 11;
  const topY = stage === 2 ? 9 : 7;
  const botY = 14;

  // Trunk cylinder & flared roots
  buf.drawTaperedBranch(cx - 2, botY - 2, cx - 6, botY + 1, 1.6, 0.6, bDark, bMid, bLight);
  buf.drawTaperedBranch(cx + 2, botY - 2, cx + 6, botY + 1, 1.6, 0.6, bDark, bMid, bLight);
  for (let y = topY; y <= botY; y++) {
    const r = 4.2 + (y - topY) * 0.16;
    for (let x = Math.floor(cx - r); x <= Math.ceil(cx + r); x++) {
      const nx = (x - cx) / r;
      buf.set(x, y, nx < -0.25 ? bLight : nx > 0.3 ? bDark : bMid);
    }
  }

  // Top cut face
  buf.fillEllipse(cx, topY, 4.2, 2.2, cutWood);
  if (stage === 0) {
    buf.fillEllipse(cx, topY, 2.2, 1.1, ringCol);
    buf.fillEllipse(cx, topY, 1.1, 0.5, cutWood);
  }
  if (stage >= 1) {
    // Moss creeping up sides & rim
    buf.set(cx - 4, botY - 1, moss);
    buf.set(cx - 3, botY - 2, moss);
    buf.set(cx - 3, botY - 1, mossD);
    buf.set(cx + 3, topY + 1, moss);
    buf.set(cx + 4, topY + 2, mossD);
  }
  if (stage === 2) {
    // Crumbling hollow + shelf mushroom decomposing wood
    buf.fillEllipse(cx, topY, 2.2, 1.1, hexToPacked('#3b2419'));
    buf.set(cx + 4, botY - 3, shroomCap);
    buf.set(cx + 5, botY - 3, shroomHi);
    buf.set(cx + 4, botY - 2, bDark);
    buf.set(cx - 2, topY + 1, moss);
  }

  buf.addOutline(out);
  return buf.toCanvas(ART_SCALE);
}

function buildDecayingLogSprite(stage: 0 | 1 | 2 | 3): HTMLCanvasElement {
  const buf = new PixelBuffer(26, 18);
  const out = hexToPacked('#2b170e');
  const bDark = hexToPacked(stage >= 2 ? '#422819' : '#593521');
  const bMid = hexToPacked(stage >= 2 ? '#613e28' : '#825032');
  const bLight = hexToPacked(stage >= 2 ? '#7d5438' : '#ab7048');
  const cutWood = hexToPacked(stage === 0 ? '#cf9863' : '#8f6340');
  const hole = hexToPacked('#382217');
  const moss = hexToPacked('#52b54c');
  const mossD = hexToPacked('#378038');
  const fungi = hexToPacked('#e38a52');
  const humus = hexToPacked('#4f3723');

  if (stage === 3) {
    // Low decomposed humus ridge returning into fertile soil
    buf.fillEllipse(13, 11, 8.2, 3.2, humus);
    buf.fillEllipse(12, 10.5, 6.2, 2.2, bDark);
    buf.set(10, 9, moss);
    buf.set(11, 9, moss);
    buf.set(15, 10, mossD);
    buf.set(13, 8, fungi);
    buf.addOutline(out);
    return buf.toCanvas(ART_SCALE);
  }

  for (let s = 0; s <= 18; s++) {
    const t = s / 18;
    const px = 7 + t * 12;
    const py = 12 - t * 6;
    const halfH = stage === 2 ? 2 : 3;
    for (let oy = -halfH; oy <= halfH; oy++) {
      const ix = Math.round(px);
      const iy = Math.round(py + oy);
      let col = bMid;
      if (oy <= -halfH + 1) col = bLight;
      else if (oy >= halfH) col = bDark;
      buf.set(ix, iy, col);
    }
  }
  buf.fillEllipse(6.5, 12, 2.8, stage === 2 ? 2.4 : 3.2, cutWood);
  buf.fillEllipse(6.3, 12.2, 1.5, 1.7, hole);

  if (stage >= 1) {
    // Moss patches along upper ridge
    for (const [mx, my] of [[10, 8], [11, 8], [14, 6], [15, 6], [12, 11], [17, 9]]) {
      buf.set(mx, my, (mx + my) % 2 === 0 ? moss : mossD);
    }
  }
  if (stage >= 2) {
    // Bracket fungi growing on rotting bark
    buf.set(13, 6, fungi);
    buf.set(14, 5, fungi);
    buf.set(17, 7, fungi);
    buf.set(9, 10, humus);
  }

  buf.addOutline(out);
  return buf.toCanvas(ART_SCALE);
}

function buildSmallPlantSprite(isBush: boolean): HTMLCanvasElement {
  const buf = new PixelBuffer(16, 15);
  const out = hexToPacked('#163529');
  const d = hexToPacked('#2b733d');
  const m = hexToPacked('#4cb34b');
  const l = hexToPacked('#7fe05e');
  if (isBush) {
    buf.fillEllipse(8, 10, 4.6, 3.3, d);
    buf.fillEllipse(7, 9, 3.6, 2.8, m);
    buf.fillEllipse(9, 8.5, 2.6, 2.0, l);
  } else {
    buf.drawTaperedBranch(8, 12, 5, 7, 1.0, 0.5, d, m, l);
    buf.drawTaperedBranch(8, 12, 11, 7, 1.0, 0.5, d, m, l);
    buf.drawTaperedBranch(8, 12, 8, 5, 1.1, 0.5, d, m, l);
  }
  buf.addOutline(out);
  return buf.toCanvas(ART_SCALE);
}

function buildFloweringPlantSprite(isBush: boolean): HTMLCanvasElement {
  const buf = new PixelBuffer(20, 17);
  const out = hexToPacked('#163529');
  const d = hexToPacked('#2b733d');
  const m = hexToPacked('#4cb34b');
  const l = hexToPacked('#7fe05e');
  const petalA = hexToPacked('#f5c94c');
  const petalB = hexToPacked('#f27999');
  const white = hexToPacked('#fff4db');

  if (isBush) {
    buf.fillEllipse(10, 11, 6.0, 4.2, d);
    buf.fillEllipse(9, 9.5, 5.2, 3.8, m);
    buf.fillEllipse(11, 9, 4.0, 3.0, l);
    for (const [fx, fy] of [[7, 8], [12, 7], [10, 11], [14, 10]]) {
      buf.set(fx, fy, white);
      buf.set(fx - 1, fy, petalB);
      buf.set(fx + 1, fy, petalB);
    }
  } else {
    buf.drawTaperedBranch(10, 14, 6, 8, 1.0, 0.5, d, m, l);
    buf.drawTaperedBranch(10, 14, 14, 8, 1.0, 0.5, d, m, l);
    buf.drawTaperedBranch(10, 14, 10, 6, 1.1, 0.5, d, m, l);
    for (const [fx, fy, c] of [[6, 7, petalA], [14, 7, petalB], [10, 5, white]] as Array<[number, number, number]>) {
      buf.set(fx, fy, petalA);
      buf.set(fx - 1, fy, c);
      buf.set(fx + 1, fy, c);
      buf.set(fx, fy - 1, c);
    }
  }
  buf.addOutline(out);
  return buf.toCanvas(ART_SCALE);
}

function buildWitheredPlantSprite(isDead: boolean): HTMLCanvasElement {
  const buf = new PixelBuffer(18, 14);
  const out = hexToPacked('#2b1e14');
  const d = hexToPacked(isDead ? '#4f4033' : '#735734');
  const m = hexToPacked(isDead ? '#695645' : '#9c7847');
  const l = hexToPacked(isDead ? '#806a56' : '#baa05f');
  buf.drawTaperedBranch(9, 11, 4, 8, 1.1, 0.4, d, m, l);
  buf.drawTaperedBranch(9, 11, 14, 9, 1.0, 0.4, d, m, l);
  buf.drawTaperedBranch(9, 11, 8, 6, 1.0, 0.4, d, m, l);
  buf.set(13, 10, d);
  buf.set(5, 9, d);
  buf.addOutline(out);
  return buf.toCanvas(ART_SCALE);
}

function buildLeafLitterSprite(variant: 0 | 1): HTMLCanvasElement {
  const buf = new PixelBuffer(18, 12);
  const c1 = hexToPacked(variant === 0 ? '#a85f2c' : '#80572c');
  const c2 = hexToPacked(variant === 0 ? '#cf8538' : '#a8863c');
  const c3 = hexToPacked('#6e4023');
  const spots: Array<[number, number, number]> = [
    [4, 6, c1], [5, 6, c2], [8, 4, c2], [9, 5, c3],
    [12, 7, c1], [13, 7, c2], [7, 8, c3], [10, 8, c1],
    [14, 5, c2], [6, 5, c1],
  ];
  for (const [x, y, c] of spots) buf.set(x, y, c);
  return buf.toCanvas(ART_SCALE);
}

let builtEcoForGame = new WeakSet<Phaser.Game>();

export function registerEcosystemTextures(scene: Phaser.Scene): void {
  if (builtEcoForGame.has(scene.game)) return;
  builtEcoForGame.add(scene.game);

  registerNearest(scene, 'eco_tree_seed', buildSeedSprite(true));
  registerNearest(scene, 'eco_tree_sprout', buildSproutSprite(true));

  const families = ['deciduous', 'pine', 'palm', 'arid'] as const;
  for (const fam of families) {
    registerNearest(scene, `eco_sapling_${fam}`, buildSaplingSprite(fam));
    registerNearest(scene, `eco_young_${fam}`, buildYoungTreeSprite(fam));
  }

  registerNearest(scene, 'eco_dead_deciduous', buildDeadSnagSprite('deciduous'));
  registerNearest(scene, 'eco_dead_pine', buildDeadSnagSprite('pine'));
  registerNearest(scene, 'eco_dead_palm', buildDeadSnagSprite('palm'));

  registerNearest(scene, 'eco_stump_decay_0', buildDecayingStumpSprite(0));
  registerNearest(scene, 'eco_stump_decay_1', buildDecayingStumpSprite(1));
  registerNearest(scene, 'eco_stump_decay_2', buildDecayingStumpSprite(2));

  registerNearest(scene, 'eco_log_decay_0', buildDecayingLogSprite(0));
  registerNearest(scene, 'eco_log_decay_1', buildDecayingLogSprite(1));
  registerNearest(scene, 'eco_log_decay_2', buildDecayingLogSprite(2));
  registerNearest(scene, 'eco_log_decay_3', buildDecayingLogSprite(3));

  registerNearest(scene, 'eco_plant_seed', buildSeedSprite(false));
  registerNearest(scene, 'eco_plant_sprout', buildSproutSprite(false));
  registerNearest(scene, 'eco_plant_small_leaf', buildSmallPlantSprite(false));
  registerNearest(scene, 'eco_plant_small_bush', buildSmallPlantSprite(true));
  registerNearest(scene, 'eco_plant_flowering_leaf', buildFloweringPlantSprite(false));
  registerNearest(scene, 'eco_plant_flowering_bush', buildFloweringPlantSprite(true));
  registerNearest(scene, 'eco_plant_withered', buildWitheredPlantSprite(false));
  registerNearest(scene, 'eco_plant_dead', buildWitheredPlantSprite(true));
  registerNearest(scene, 'eco_leaf_litter_0', buildLeafLitterSprite(0));
  registerNearest(scene, 'eco_leaf_litter_1', buildLeafLitterSprite(1));
}
