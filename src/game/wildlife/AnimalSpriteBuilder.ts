import Phaser from 'phaser';
import { WORLD_CONFIG } from '../config/worldConfig';
import { hexToPacked } from '../assets/palettes';
import { PixelBuffer } from '../assets/PixelCanvas';

const ART_SCALE = WORLD_CONFIG.ART_SCALE;

export type AnimalFrameName = 'idle' | 'move_a' | 'move_b' | 'rest';
const FRAME_NAMES: readonly AnimalFrameName[] = ['idle', 'move_a', 'move_b', 'rest'];

function reg(scene: Phaser.Scene, key: string, canvas: HTMLCanvasElement): void {
  if (scene.textures.exists(key)) return;
  const tex = scene.textures.addCanvas(key, canvas);
  if (tex) tex.setFilter(Phaser.Textures.FilterMode.NEAREST);
}

export function getAnimalTextureKey(speciesId: string, frame: AnimalFrameName): string {
  return `animal_${speciesId}_${frame}`;
}

export function getCatTextureKey(frame: AnimalFrameName | 'happy'): string {
  return `cat_companion_${frame}`;
}

interface QuadrupedStyle {
  w: number;
  h: number;
  bodyX: number;
  bodyY: number;
  bodyRx: number;
  bodyRy: number;
  headX: number;
  headY: number;
  headRx: number;
  headRy: number;
  legLen: number;
  out: number;
  dark: number;
  mid: number;
  light: number;
  belly?: number;
  spots?: number;
  striped?: boolean;
  antlers?: boolean;
  reindeerRack?: boolean;
  horns?: 'cow' | 'goat' | 'mountain';
  earStyle?: 'round' | 'pointed' | 'tall' | 'fennec' | 'short';
  tailStyle?: 'short' | 'bushy' | 'long' | 'cotton' | 'curled' | 'tuft';
  mane?: boolean;
  hump?: boolean;
  tusks?: boolean;
  fluffyWool?: boolean;
  collar?: number;
}

function buildQuadrupedFrame(q: QuadrupedStyle, frame: AnimalFrameName): HTMLCanvasElement {
  const b = new PixelBuffer(q.w, q.h);
  const restDrop = frame === 'rest' ? Math.max(2, Math.round(q.legLen * 0.72)) : 0;
  const bounce = frame === 'move_a' ? -1 : 0;
  const bx = q.bodyX;
  const by = q.bodyY + restDrop + bounce;

  // Tail
  const tx = bx - q.bodyRx - 1;
  const ty = by - 1;
  if (q.tailStyle === 'cotton') {
    b.fillEllipse(tx, ty, 1.5, 1.5, q.belly ?? q.light);
  } else if (q.tailStyle === 'short') {
    b.set(tx, ty, q.dark);
    b.set(tx - 1, ty + 1, q.mid);
  } else if (q.tailStyle === 'bushy') {
    const lift = frame === 'rest' ? 2 : -1;
    b.drawTaperedBranch(tx + 1, ty, tx - 5, ty + lift, 1.8, 1.1, q.dark, q.mid, q.light);
    if (q.belly) b.fillEllipse(tx - 5, ty + lift, 1.4, 1.2, q.belly);
  } else if (q.tailStyle === 'long') {
    const sw = frame === 'move_a' ? -1 : frame === 'move_b' ? 1 : 0;
    b.drawTaperedBranch(tx + 1, ty, tx - 5, ty + 3 + sw, 1.1, 0.7, q.dark, q.mid, q.dark);
  } else if (q.tailStyle === 'curled') {
    b.drawTaperedBranch(tx + 1, ty, tx - 3, ty - 4, 1.1, 0.8, q.dark, q.mid, q.light);
    b.set(tx - 2, ty - 5, q.mid);
  } else if (q.tailStyle === 'tuft') {
    b.drawTaperedBranch(tx + 1, ty, tx - 4, ty + 3, 0.9, 0.6, q.dark, q.mid, q.dark);
    b.fillEllipse(tx - 4, ty + 3, 1.3, 1.2, q.dark);
  }

  // Legs (hidden/tucked on rest)
  const legTop = by + Math.max(1, Math.floor(q.bodyRy * 0.45));
  const footY = legTop + q.legLen;
  if (frame !== 'rest') {
    const strideA = frame === 'move_a' ? 2 : frame === 'move_b' ? -2 : 0;
    const strideB = -strideA;
    // Back leg pair
    b.fillRect(Math.round(bx - q.bodyRx * 0.55 + strideB * 0.5), legTop, 2, q.legLen, q.dark);
    b.fillRect(Math.round(bx + q.bodyRx * 0.45 + strideA * 0.5), legTop, 2, q.legLen, q.dark);
    // Front leg pair
    b.fillRect(Math.round(bx - q.bodyRx * 0.35 + strideA), legTop, 2, Math.max(1, q.legLen), q.mid);
    b.fillRect(Math.round(bx + q.bodyRx * 0.65 + strideB), legTop, 2, Math.max(1, q.legLen), q.mid);
  } else {
    b.fillRect(Math.round(bx - q.bodyRx * 0.4), footY - restDrop - 1, 2, 1, q.dark);
    b.fillRect(Math.round(bx + q.bodyRx * 0.4), footY - restDrop - 1, 2, 1, q.dark);
  }

  // Camel hump
  if (q.hump) {
    b.fillEllipse(bx - 1, by - q.bodyRy - 1.5, q.bodyRx * 0.52, 3.0, q.mid);
    b.fillEllipse(bx - 1.5, by - q.bodyRy - 2.2, q.bodyRx * 0.32, 1.4, q.light);
  }

  // Main torso
  if (q.fluffyWool) {
    b.fillEllipse(bx, by, q.bodyRx + 0.6, q.bodyRy + 0.5, q.mid);
    b.fillEllipse(bx - 2, by - 1, q.bodyRx * 0.55, q.bodyRy * 0.65, q.light);
    b.fillEllipse(bx + 2, by - 1, q.bodyRx * 0.5, q.bodyRy * 0.6, q.light);
    b.fillEllipse(bx, by + 1.5, q.bodyRx * 0.7, q.bodyRy * 0.4, q.dark);
  } else {
    b.fillEllipse(bx, by, q.bodyRx, q.bodyRy, q.mid);
    b.fillEllipse(bx - 0.5, by - q.bodyRy * 0.38, q.bodyRx * 0.75, q.bodyRy * 0.42, q.light);
    b.fillEllipse(bx, by + q.bodyRy * 0.42, q.bodyRx * 0.72, q.bodyRy * 0.36, q.belly ?? q.dark);
  }

  // Spots or Tiger stripes
  if (q.spots !== undefined) {
    b.fillEllipse(bx - 2, by - 1, 1.6, 1.2, q.spots);
    b.fillEllipse(bx + 2, by, 1.4, 1.1, q.spots);
    b.set(Math.round(bx), Math.round(by - 2), q.spots);
  }
  if (q.striped) {
    for (let sx = -3; sx <= 3; sx += 2) {
      b.fillRect(Math.round(bx + sx), Math.round(by - q.bodyRy * 0.7), 1, Math.round(q.bodyRy * 1.1), q.dark);
    }
  }

  // Head position (lowers to graze or tuck on rest)
  const headDrop = frame === 'rest' ? 2 : 0;
  const hx = q.headX + (frame === 'rest' ? 1 : 0);
  const hy = q.headY + restDrop + bounce + headDrop;

  // Neck bridge
  b.drawTaperedBranch(
    bx + q.bodyRx * 0.45,
    by - q.bodyRy * 0.25,
    hx,
    hy + q.headRy * 0.3,
    Math.max(1.5, q.headRx * 0.7),
    Math.max(1.3, q.headRx * 0.55),
    q.dark,
    q.mid,
    q.light
  );

  // Mane / ruff
  if (q.mane) {
    b.fillEllipse(hx - 2, hy + 1, 2.2, 3.0, q.dark);
  }

  // Head
  b.fillEllipse(hx, hy, q.headRx, q.headRy, q.mid);
  b.fillEllipse(hx - 0.5, hy - 0.8, q.headRx * 0.65, q.headRy * 0.5, q.light);
  if (q.collar !== undefined) {
    b.fillEllipse(hx - 2, hy + 2, 2.5, 1.8, q.collar);
  }

  // Snout / face detail + crisp eye
  b.set(Math.round(hx + q.headRx * 0.7), Math.round(hy), q.dark);
  if (frame !== 'rest') {
    b.setHex(Math.round(hx + 1), Math.round(hy - 1), '#1b1d24');
  } else {
    // Closed sleeping eye line
    b.set(Math.round(hx + 1), Math.round(hy), q.dark);
  }

  // Ears
  if (q.earStyle === 'tall') {
    b.fillRect(Math.round(hx - 2), Math.round(hy - q.headRy - 4), 2, 4, q.mid);
    b.fillRect(Math.round(hx), Math.round(hy - q.headRy - 3), 2, 3, q.light);
  } else if (q.earStyle === 'fennec') {
    b.drawTaperedBranch(hx - 1, hy - 2, hx - 4, hy - 7, 1.8, 0.7, q.dark, q.mid, q.light);
    b.drawTaperedBranch(hx + 1, hy - 2, hx + 2, hy - 7, 1.8, 0.7, q.dark, q.mid, q.light);
  } else if (q.earStyle === 'pointed') {
    b.fillRect(Math.round(hx - 2), Math.round(hy - q.headRy - 2), 2, 2, q.dark);
    b.fillRect(Math.round(hx), Math.round(hy - q.headRy - 2), 2, 2, q.mid);
  } else if (q.earStyle === 'round') {
    b.fillEllipse(hx - 1.5, hy - q.headRy, 1.4, 1.4, q.dark);
    b.fillEllipse(hx + 1, hy - q.headRy, 1.2, 1.2, q.mid);
  }

  // Horns / Antlers / Tusks
  if (q.antlers) {
    const ant = hexToPacked('#7a5332');
    b.drawTaperedBranch(hx - 1, hy - 3, hx - 4, hy - 8, 1.0, 0.6, ant, ant, ant);
    b.set(Math.round(hx - 2), Math.round(hy - 7), ant);
    b.drawTaperedBranch(hx + 1, hy - 3, hx + 3, hy - 8, 1.0, 0.6, ant, ant, ant);
  }
  if (q.reindeerRack) {
    const ant = hexToPacked('#d6c6ad');
    b.drawTaperedBranch(hx - 1, hy - 3, hx - 5, hy - 9, 1.1, 0.6, ant, ant, ant);
    b.drawTaperedBranch(hx - 3, hy - 6, hx - 6, hy - 7, 0.8, 0.5, ant, ant, ant);
    b.drawTaperedBranch(hx + 1, hy - 3, hx + 4, hy - 9, 1.1, 0.6, ant, ant, ant);
    b.set(Math.round(hx + 5), Math.round(hy - 7), ant);
  }
  if (q.horns === 'cow') {
    const horn = hexToPacked('#e8dec8');
    b.set(Math.round(hx - 2), Math.round(hy - 3), horn);
    b.set(Math.round(hx - 3), Math.round(hy - 4), horn);
    b.set(Math.round(hx + 2), Math.round(hy - 3), horn);
    b.set(Math.round(hx + 3), Math.round(hy - 4), horn);
  } else if (q.horns === 'goat' || q.horns === 'mountain') {
    const horn = hexToPacked(q.horns === 'mountain' ? '#383842' : '#8a7b66');
    b.drawTaperedBranch(hx - 1, hy - 2, hx - 4, hy - 5, 1.0, 0.6, horn, horn, horn);
  }
  if (q.tusks) {
    const tusk = hexToPacked('#f5eedc');
    b.set(Math.round(hx + 3), Math.round(hy + 1), tusk);
    b.set(Math.round(hx + 4), Math.round(hy), tusk);
  }

  b.addOutline(q.out);
  return b.toCanvas(ART_SCALE);
}

interface BirdStyle {
  w: number;
  h: number;
  bodyRx: number;
  bodyRy: number;
  neckH: number;
  legH: number;
  beakLen: number;
  beakCol: number;
  out: number;
  dark: number;
  mid: number;
  light: number;
  headCol?: number;
  wingAccent?: number;
  crestCol?: number;
  longTail?: boolean;
  owlTufts?: boolean;
  hunchedVulture?: boolean;
}

function buildBirdFrame(bs: BirdStyle, frame: AnimalFrameName): HTMLCanvasElement {
  const b = new PixelBuffer(bs.w, bs.h);
  const cx = Math.floor(bs.w * 0.46);
  const footY = bs.h - 3;
  const flyLift = frame === 'move_b' ? -3 : frame === 'rest' ? 2 : 0;
  const by = footY - bs.legH - bs.bodyRy + flyLift;

  // Tail feathers
  const tailLen = bs.longTail ? 7 : 4;
  b.drawTaperedBranch(
    cx - bs.bodyRx + 1,
    by + 1,
    cx - bs.bodyRx - tailLen,
    by + (bs.longTail ? 4 : -1),
    1.5,
    0.7,
    bs.dark,
    bs.wingAccent ?? bs.mid,
    bs.light
  );

  // Legs
  if (frame !== 'rest' && bs.legH > 0) {
    const s = frame === 'move_a' ? 1 : frame === 'move_b' ? -1 : 0;
    const legC = hexToPacked('#d99b38');
    b.fillRect(cx - 1 + s, Math.round(by + bs.bodyRy * 0.5), 1, bs.legH, legC);
    b.fillRect(cx + 1 - s, Math.round(by + bs.bodyRy * 0.5), 1, bs.legH, legC);
  }

  // Body
  b.fillEllipse(cx, by, bs.bodyRx, bs.bodyRy, bs.mid);
  b.fillEllipse(cx - 0.5, by - 1, bs.bodyRx * 0.65, bs.bodyRy * 0.55, bs.light);

  // Wing (raised during move_b / flight!)
  const wingLift = frame === 'move_b' ? -4 : 0;
  b.fillEllipse(
    cx - 1,
    by + wingLift,
    bs.bodyRx * 0.72,
    bs.bodyRy * 0.55,
    bs.wingAccent ?? bs.dark
  );

  // Neck & Head
  const hx = cx + (bs.hunchedVulture ? 3 : 2);
  const hy = by - bs.bodyRy - bs.neckH + 2;
  if (bs.neckH > 2) {
    b.drawTaperedBranch(cx + 2, by - 1, hx, hy + 1, 1.3, 1.1, bs.dark, bs.mid, bs.light);
  }
  const hCol = bs.headCol ?? bs.mid;
  b.fillEllipse(hx, hy, 2.5, 2.3, hCol);
  if (bs.owlTufts) {
    b.set(hx - 2, hy - 3, bs.dark);
    b.set(hx + 2, hy - 3, bs.dark);
  }
  if (bs.crestCol !== undefined) {
    b.fillRect(hx - 1, Math.round(hy - 4), 3, 2, bs.crestCol);
  }

  // Beak
  b.fillRect(Math.round(hx + 2), Math.round(hy - 1), bs.beakLen, 2, bs.beakCol);
  if (bs.beakLen >= 4) {
    b.set(Math.round(hx + 2 + bs.beakLen), Math.round(hy), bs.beakCol);
  }

  // Eye
  if (frame !== 'rest') {
    b.setHex(Math.round(hx + 1), Math.round(hy - 1), '#1b1d24');
  }

  b.addOutline(bs.out);
  return b.toCanvas(ART_SCALE);
}

function buildButterflyFrame(frame: AnimalFrameName): HTMLCanvasElement {
  const b = new PixelBuffer(14, 12);
  const out = hexToPacked('#241814');
  const org = hexToPacked('#f28524');
  const hi = hexToPacked('#ffd15c');
  const blk = hexToPacked('#2e2629');

  const flap = frame === 'move_a' ? 2 : frame === 'move_b' ? 0 : 1;
  // Upper/lower wings
  b.fillEllipse(5, 4 + flap, 3.2, 2.6 - flap * 0.4, org);
  b.set(4, 3 + flap, hi);
  b.fillEllipse(9, 4 + flap, 3.2, 2.6 - flap * 0.4, org);
  b.set(10, 3 + flap, hi);
  b.fillRect(6, 4, 2, 5, blk);
  b.set(5, 2, blk);
  b.set(8, 2, blk);
  b.addOutline(out);
  return b.toCanvas(ART_SCALE);
}

function buildFrogFrame(frame: AnimalFrameName): HTMLCanvasElement {
  const b = new PixelBuffer(14, 12);
  const out = hexToPacked('#16331e');
  const dark = hexToPacked('#2c783c');
  const mid = hexToPacked('#54b550');
  const light = hexToPacked('#8de06e');
  const eye = hexToPacked('#ffe670');

  const jump = frame === 'move_a' ? -3 : 0;
  // Hind haunches
  b.fillEllipse(4, 8 + jump, 2.4, 2.0, dark);
  if (frame === 'move_a') {
    b.drawTaperedBranch(4, 8 + jump, 2, 11, 1.1, 0.7, dark, mid, mid);
  }
  // Squat body & head
  b.fillEllipse(7, 8 + jump, 3.4, 2.4, mid);
  b.fillEllipse(8, 6 + jump, 2.3, 1.8, light);
  b.set(9, 5 + jump, eye);
  b.set(7, 5 + jump, eye);
  b.set(10, 8 + jump, dark);
  b.addOutline(out);
  return b.toCanvas(ART_SCALE);
}

function buildTurtleFrame(frame: AnimalFrameName): HTMLCanvasElement {
  const b = new PixelBuffer(18, 13);
  const out = hexToPacked('#1d2e1b');
  const shellD = hexToPacked('#3b5e36');
  const shellM = hexToPacked('#598247');
  const shellL = hexToPacked('#8ab063');
  const skin = hexToPacked('#789c54');

  const tucked = frame === 'rest';
  const step = frame === 'move_a' ? 1 : frame === 'move_b' ? -1 : 0;
  if (!tucked) {
    b.fillRect(5 + step, 9, 2, 2, skin);
    b.fillRect(10 - step, 9, 2, 2, skin);
    b.fillEllipse(13, 8, 2.2, 1.6, skin);
    b.setHex(14, 7, '#1b1d24');
  }
  // Domed patterned carapace
  b.fillEllipse(8, 7, 5.2, 3.5, shellM);
  b.fillEllipse(8, 5.5, 3.5, 1.8, shellL);
  b.fillRect(4, 9, 9, 1, shellD);
  b.set(6, 7, shellD);
  b.set(10, 7, shellD);
  b.addOutline(out);
  return b.toCanvas(ART_SCALE);
}

function buildSnakeFrame(frame: AnimalFrameName): HTMLCanvasElement {
  const b = new PixelBuffer(20, 12);
  const out = hexToPacked('#142e1b');
  const dark = hexToPacked('#276b38');
  const mid = hexToPacked('#46ab4a');
  const light = hexToPacked('#8ee063');

  const wave = frame === 'move_a' ? 1.5 : frame === 'move_b' ? -1.5 : 0;
  for (let i = 0; i <= 12; i++) {
    const t = i / 12;
    const x = 3 + t * 13;
    const y =
      frame === 'rest'
        ? 8 - Math.sin(t * Math.PI * 2) * 1.4
        : 8 + Math.sin(t * Math.PI * 2 + wave) * 1.8;
    const r = 0.8 + t * 0.9;
    b.fillEllipse(x, y, r, r, i % 3 === 0 ? dark : mid);
    if (i % 2 === 0) b.set(Math.round(x), Math.round(y - 1), light);
  }
  b.setHex(17, 7, '#ffd84d');
  b.addOutline(out);
  return b.toCanvas(ART_SCALE);
}

function buildCrocodileFrame(frame: AnimalFrameName): HTMLCanvasElement {
  const b = new PixelBuffer(28, 13);
  const out = hexToPacked('#152414');
  const dark = hexToPacked('#2b4a26');
  const mid = hexToPacked('#48733a');
  const light = hexToPacked('#739c57');

  const step = frame === 'move_a' ? 1 : frame === 'move_b' ? -1 : 0;
  // Legs
  b.fillRect(10 + step, 9, 2, 2, dark);
  b.fillRect(18 - step, 9, 2, 2, dark);
  // Long armored tail & body
  b.drawTaperedBranch(3, 8, 12, 7.5, 1.0, 2.6, dark, mid, light);
  b.fillEllipse(14, 7.5, 5.2, 2.3, mid);
  // Long flat snout
  b.fillRect(18, 6, 8, 3, mid);
  b.fillRect(19, 6, 6, 1, light);
  // Scute ridges
  for (let rx = 8; rx <= 18; rx += 2) b.set(rx, 5, dark);
  b.setHex(20, 6, '#e8d04a');
  b.addOutline(out);
  return b.toCanvas(ART_SCALE);
}

function buildScorpionFrame(frame: AnimalFrameName): HTMLCanvasElement {
  const b = new PixelBuffer(16, 13);
  const out = hexToPacked('#261710');
  const dark = hexToPacked('#6e4425');
  const mid = hexToPacked('#9e683a');
  const light = hexToPacked('#cc9252');

  const s = frame === 'move_a' ? 1 : 0;
  // Segmented body
  b.fillEllipse(8, 8, 3.6, 2.0, mid);
  // Legs
  for (let lx = 6; lx <= 10; lx += 2) {
    b.set(lx, 10 + (lx % 4 === 0 ? s : 0), dark);
  }
  // Front pincers
  b.drawTaperedBranch(10, 8, 13, 6, 1.0, 0.8, dark, mid, light);
  b.drawTaperedBranch(10, 9, 13, 10, 1.0, 0.8, dark, mid, light);
  // Curled stinger tail overhead!
  b.drawTaperedBranch(5, 8, 3, 4, 1.2, 0.7, dark, mid, light);
  b.set(4, 3, light);
  b.set(6, 3, hexToPacked('#f2493d'));
  b.addOutline(out);
  return b.toCanvas(ART_SCALE);
}

function buildLizardFrame(frame: AnimalFrameName): HTMLCanvasElement {
  const b = new PixelBuffer(18, 11);
  const out = hexToPacked('#332011');
  const dark = hexToPacked('#a3672e');
  const mid = hexToPacked('#d99945');
  const light = hexToPacked('#f5cf73');

  const s = frame === 'move_a' ? 1 : frame === 'move_b' ? -1 : 0;
  b.drawTaperedBranch(2, 7, 8, 7, 0.6, 1.6, dark, mid, light);
  b.fillEllipse(10, 6.5, 3.5, 1.7, mid);
  b.fillEllipse(14, 6, 1.9, 1.4, light);
  b.fillRect(8 + s, 8, 1, 2, dark);
  b.fillRect(12 - s, 8, 1, 2, dark);
  b.setHex(14, 5, '#1b1d24');
  b.addOutline(out);
  return b.toCanvas(ART_SCALE);
}

function buildOtterFrame(frame: AnimalFrameName): HTMLCanvasElement {
  const b = new PixelBuffer(22, 14);
  const out = hexToPacked('#241710');
  const dark = hexToPacked('#593b28');
  const mid = hexToPacked('#875c3e');
  const light = hexToPacked('#b58562');
  const belly = hexToPacked('#d6b898');

  const drop = frame === 'rest' ? 2 : 0;
  b.drawTaperedBranch(3, 9 + drop, 8, 8 + drop, 1.1, 2.0, dark, mid, mid);
  b.fillEllipse(12, 8 + drop, 4.8, 2.4, mid);
  b.fillEllipse(12, 9.5 + drop, 3.6, 1.3, belly);
  if (frame !== 'rest') {
    const s = frame === 'move_a' ? 1 : -1;
    b.fillRect(9 + s, 10, 2, 2, dark);
    b.fillRect(14 - s, 10, 2, 2, dark);
  }
  b.fillEllipse(16, 6 + drop, 2.5, 2.2, mid);
  b.fillEllipse(17, 6.5 + drop, 1.5, 1.3, belly);
  b.set(14, 4 + drop, dark);
  b.setHex(17, 5 + drop, '#1b1d24');
  b.addOutline(out);
  return b.toCanvas(ART_SCALE);
}

function buildMonkeyFrame(frame: AnimalFrameName): HTMLCanvasElement {
  const b = new PixelBuffer(18, 18);
  const out = hexToPacked('#261710');
  const dark = hexToPacked('#6b4128');
  const mid = hexToPacked('#99603c');
  const light = hexToPacked('#c4865a');
  const face = hexToPacked('#edd0aa');

  const hop = frame === 'move_a' ? -2 : 0;
  // Curled prehensile tail
  b.drawTaperedBranch(5, 12 + hop, 2, 7 + hop, 1.0, 0.8, dark, mid, mid);
  b.set(3, 6 + hop, mid);
  // Legs & crouched torso
  if (frame !== 'rest') {
    const s = frame === 'move_a' ? 1 : -1;
    b.fillRect(7 + s, 13 + hop, 2, 3, dark);
    b.fillRect(11 - s, 13 + hop, 2, 3, mid);
  }
  b.fillEllipse(9, 10 + hop, 3.4, 3.6, mid);
  // Head + round ears + pale face mask
  b.fillEllipse(11, 6 + hop, 3.0, 2.8, mid);
  b.fillEllipse(8, 6 + hop, 1.3, 1.4, face);
  b.fillEllipse(12, 6.5 + hop, 2.0, 1.8, face);
  b.setHex(12, 6 + hop, '#1b1d24');
  b.set(13, 5 + hop, light);
  b.addOutline(out);
  return b.toCanvas(ART_SCALE);
}

function buildHedgehogFrame(frame: AnimalFrameName): HTMLCanvasElement {
  const b = new PixelBuffer(16, 12);
  const out = hexToPacked('#241a14');
  const spineD = hexToPacked('#4f3b2e');
  const spineM = hexToPacked('#785c49');
  const spineL = hexToPacked('#a8866b');
  const face = hexToPacked('#d9bfa3');

  const curl = frame === 'rest';
  if (!curl) {
    const s = frame === 'move_a' ? 1 : 0;
    b.fillRect(5 + s, 9, 2, 1, spineD);
    b.fillRect(9 - s, 9, 2, 1, spineD);
    b.fillEllipse(12, 8, 2.2, 1.8, face);
    b.setHex(13, 7, '#1b1d24');
    b.setHex(14, 8, '#1b1d24');
  }
  b.fillEllipse(7, 7, 4.8, 3.2, spineM);
  b.fillEllipse(7, 5.5, 3.6, 2.0, spineL);
  b.set(5, 4, spineD);
  b.set(8, 4, spineD);
  b.set(10, 5, spineD);
  b.addOutline(out);
  return b.toCanvas(ART_SCALE);
}

/**
 * Special Immortal Cat Companion: warm cream & ginger tabby patches, pointed ears,
 * emerald eyes, and expressive curled tail.
 */
function buildCatCompanionFrame(frame: AnimalFrameName | 'happy'): HTMLCanvasElement {
  const b = new PixelBuffer(18, 17);
  const out = hexToPacked('#2e1c14');
  const dark = hexToPacked('#b5622a');
  const mid = hexToPacked('#e8944a');
  const light = hexToPacked('#ffbe75');
  const cream = hexToPacked('#fff2db');
  const nose = hexToPacked('#f28ca2');
  const eye = hexToPacked('#52d178');

  const isRest = frame === 'rest';
  const bounce = frame === 'move_a' ? -1 : 0;
  const by = (isRest ? 12 : 10) + bounce;

  // Expressive curled tail
  const tailWag = frame === 'happy' ? -2 : frame === 'move_a' ? -1 : 0;
  b.drawTaperedBranch(5, by + 1, 2, by - 4 + tailWag, 1.2, 0.9, dark, mid, light);
  b.set(2, by - 5 + tailWag, cream);

  // Paws
  if (!isRest) {
    const s = frame === 'move_a' ? 1 : frame === 'move_b' ? -1 : 0;
    b.fillRect(7 + s, 12 + bounce, 2, 3, cream);
    b.fillRect(10 - s, 12 + bounce, 2, 3, mid);
  } else {
    b.fillRect(8, 13, 5, 1, cream);
  }

  // Torso
  b.fillEllipse(9, by, 4.0, isRest ? 2.5 : 3.2, mid);
  b.fillEllipse(10, by + 1, 2.4, 1.8, cream);
  b.set(8, by - 2, dark);
  b.set(10, by - 2, dark);

  // Head
  const hx = 12;
  const hy = (isRest ? 9 : 6) + bounce;
  b.fillEllipse(hx, hy, 3.2, 2.8, mid);
  b.fillEllipse(hx + 1, hy + 1, 2.0, 1.4, cream);

  // Pointed cat ears with pink inner tips
  b.fillRect(hx - 2, hy - 4, 2, 2, dark);
  b.fillRect(hx + 1, hy - 4, 2, 2, mid);
  b.set(hx - 1, hy - 3, nose);
  b.set(hx + 2, hy - 3, nose);

  // Eyes + pink nose
  if (frame === 'happy') {
    // Happy curved squint eyes (^ ^)
    b.set(hx + 1, hy - 1, out);
    b.set(hx + 2, hy, dark);
  } else if (isRest) {
    b.set(hx + 1, hy, dark);
  } else {
    b.set(hx + 1, hy - 1, eye);
    b.set(hx + 2, hy - 1, out);
  }
  b.set(hx + 3, hy + 1, nose);

  b.addOutline(out);
  return b.toCanvas(ART_SCALE);
}

/**
 * Registers crisp NEAREST pixel-art spritesheets & animations for all 42 distinct wildlife species
 * plus the immortal Cat Companion.
 */
export function registerWildlifeTextures(scene: Phaser.Scene): void {
  const specs: Record<string, (f: AnimalFrameName) => HTMLCanvasElement> = {
    // Forest & Woodland
    deer: (f) =>
      buildQuadrupedFrame(
        {
          w: 24,
          h: 24,
          bodyX: 11,
          bodyY: 13,
          bodyRx: 4.5,
          bodyRy: 2.8,
          headX: 17,
          headY: 8,
          headRx: 2.5,
          headRy: 2.0,
          legLen: 5,
          out: hexToPacked('#2b1a10'),
          dark: hexToPacked('#7a4b2a'),
          mid: hexToPacked('#ad6e42'),
          light: hexToPacked('#d49663'),
          belly: hexToPacked('#f2dec2'),
          antlers: true,
          earStyle: 'pointed',
          tailStyle: 'cotton',
        },
        f
      ),
    rabbit: (f) =>
      buildQuadrupedFrame(
        {
          w: 16,
          h: 15,
          bodyX: 7,
          bodyY: 9,
          bodyRx: 3.1,
          bodyRy: 2.2,
          headX: 10,
          headY: 7,
          headRx: 2.0,
          headRy: 1.8,
          legLen: 2,
          out: hexToPacked('#2b1e16'),
          dark: hexToPacked('#82634c'),
          mid: hexToPacked('#b59277'),
          light: hexToPacked('#debfa6'),
          belly: hexToPacked('#fff5eb'),
          earStyle: 'tall',
          tailStyle: 'cotton',
        },
        f
      ),
    fox: (f) =>
      buildQuadrupedFrame(
        {
          w: 22,
          h: 18,
          bodyX: 11,
          bodyY: 11,
          bodyRx: 4.0,
          bodyRy: 2.3,
          headX: 16,
          headY: 8,
          headRx: 2.4,
          headRy: 1.9,
          legLen: 3,
          out: hexToPacked('#29150d'),
          dark: hexToPacked('#8f3817'),
          mid: hexToPacked('#d96627'),
          light: hexToPacked('#f59445'),
          belly: hexToPacked('#fff2de'),
          earStyle: 'pointed',
          tailStyle: 'bushy',
        },
        f
      ),
    wolf: (f) =>
      buildQuadrupedFrame(
        {
          w: 24,
          h: 20,
          bodyX: 12,
          bodyY: 11,
          bodyRx: 4.6,
          bodyRy: 2.6,
          headX: 17,
          headY: 8,
          headRx: 2.6,
          headRy: 2.1,
          legLen: 4,
          out: hexToPacked('#1e2129'),
          dark: hexToPacked('#4f5666'),
          mid: hexToPacked('#788091'),
          light: hexToPacked('#a8b1c2'),
          belly: hexToPacked('#d9dfe8'),
          earStyle: 'pointed',
          tailStyle: 'bushy',
          mane: true,
        },
        f
      ),
    bear: (f) =>
      buildQuadrupedFrame(
        {
          w: 26,
          h: 22,
          bodyX: 12,
          bodyY: 12,
          bodyRx: 6.0,
          bodyRy: 4.0,
          headX: 18,
          headY: 9,
          headRx: 3.1,
          headRy: 2.7,
          legLen: 4,
          out: hexToPacked('#21130d'),
          dark: hexToPacked('#4f2e1d'),
          mid: hexToPacked('#73462c'),
          light: hexToPacked('#996240'),
          earStyle: 'round',
          tailStyle: 'short',
        },
        f
      ),
    squirrel: (f) =>
      buildQuadrupedFrame(
        {
          w: 16,
          h: 16,
          bodyX: 8,
          bodyY: 10,
          bodyRx: 2.4,
          bodyRy: 2.0,
          headX: 11,
          headY: 7,
          headRx: 1.8,
          headRy: 1.6,
          legLen: 2,
          out: hexToPacked('#2b150c'),
          dark: hexToPacked('#7d3b1b'),
          mid: hexToPacked('#b55d2c'),
          light: hexToPacked('#db8346'),
          belly: hexToPacked('#f2d7b3'),
          earStyle: 'pointed',
          tailStyle: 'curled',
        },
        f
      ),
    hedgehog: buildHedgehogFrame,
    owl: (f) =>
      buildBirdFrame(
        {
          w: 16,
          h: 17,
          bodyRx: 3.1,
          bodyRy: 3.5,
          neckH: 1,
          legH: 2,
          beakLen: 1,
          beakCol: hexToPacked('#e3a83b'),
          out: hexToPacked('#241810'),
          dark: hexToPacked('#5e412c'),
          mid: hexToPacked('#8f6848'),
          light: hexToPacked('#ccb28f'),
          owlTufts: true,
        },
        f
      ),
    woodpecker: (f) =>
      buildBirdFrame(
        {
          w: 16,
          h: 15,
          bodyRx: 2.4,
          bodyRy: 2.5,
          neckH: 1,
          legH: 2,
          beakLen: 3,
          beakCol: hexToPacked('#78808a'),
          out: hexToPacked('#1a1c24'),
          dark: hexToPacked('#282c36'),
          mid: hexToPacked('#3f4654'),
          light: hexToPacked('#f2f4f7'),
          crestCol: hexToPacked('#e0342b'),
          wingAccent: hexToPacked('#f0f0f5'),
        },
        f
      ),
    wild_boar: (f) =>
      buildQuadrupedFrame(
        {
          w: 22,
          h: 18,
          bodyX: 11,
          bodyY: 10,
          bodyRx: 4.8,
          bodyRy: 3.1,
          headX: 16,
          headY: 9,
          headRx: 2.6,
          headRy: 2.3,
          legLen: 3,
          out: hexToPacked('#211714'),
          dark: hexToPacked('#42312a'),
          mid: hexToPacked('#664c40'),
          light: hexToPacked('#8c6b5b'),
          earStyle: 'short',
          tailStyle: 'short',
          tusks: true,
        },
        f
      ),

    // Meadow & Fruit Grove
    cow: (f) =>
      buildQuadrupedFrame(
        {
          w: 26,
          h: 22,
          bodyX: 12,
          bodyY: 11,
          bodyRx: 5.8,
          bodyRy: 3.6,
          headX: 18,
          headY: 9,
          headRx: 2.9,
          headRy: 2.5,
          legLen: 4,
          out: hexToPacked('#222429'),
          dark: hexToPacked('#b5b3ad'),
          mid: hexToPacked('#f2efe6'),
          light: hexToPacked('#ffffff'),
          spots: hexToPacked('#2e2b29'),
          horns: 'cow',
          tailStyle: 'tuft',
        },
        f
      ),
    sheep: (f) =>
      buildQuadrupedFrame(
        {
          w: 20,
          h: 18,
          bodyX: 9,
          bodyY: 10,
          bodyRx: 4.4,
          bodyRy: 3.2,
          headX: 15,
          headY: 9,
          headRx: 2.2,
          headRy: 2.0,
          legLen: 3,
          out: hexToPacked('#24252b'),
          dark: hexToPacked('#403e42'),
          mid: hexToPacked('#e8e4d8'),
          light: hexToPacked('#ffffff'),
          fluffyWool: true,
          earStyle: 'short',
          tailStyle: 'short',
        },
        f
      ),
    goat: (f) =>
      buildQuadrupedFrame(
        {
          w: 22,
          h: 20,
          bodyX: 10,
          bodyY: 11,
          bodyRx: 4.3,
          bodyRy: 2.8,
          headX: 15,
          headY: 8,
          headRx: 2.3,
          headRy: 2.0,
          legLen: 4,
          out: hexToPacked('#29221c'),
          dark: hexToPacked('#7a6552'),
          mid: hexToPacked('#c7b49b'),
          light: hexToPacked('#ede0cc'),
          horns: 'goat',
          tailStyle: 'short',
        },
        f
      ),
    horse: (f) =>
      buildQuadrupedFrame(
        {
          w: 26,
          h: 25,
          bodyX: 12,
          bodyY: 13,
          bodyRx: 5.2,
          bodyRy: 3.0,
          headX: 18,
          headY: 7,
          headRx: 2.6,
          headRy: 2.1,
          legLen: 6,
          out: hexToPacked('#24160f'),
          dark: hexToPacked('#593520'),
          mid: hexToPacked('#8c5534'),
          light: hexToPacked('#ba784c'),
          mane: true,
          earStyle: 'pointed',
          tailStyle: 'long',
        },
        f
      ),
    hare: (f) =>
      buildQuadrupedFrame(
        {
          w: 18,
          h: 17,
          bodyX: 8,
          bodyY: 10,
          bodyRx: 3.3,
          bodyRy: 2.1,
          headX: 12,
          headY: 7,
          headRx: 2.0,
          headRy: 1.8,
          legLen: 3,
          out: hexToPacked('#2b1e12'),
          dark: hexToPacked('#8c653a'),
          mid: hexToPacked('#bf8e52'),
          light: hexToPacked('#e3b878'),
          earStyle: 'tall',
          tailStyle: 'short',
        },
        f
      ),
    chicken: (f) =>
      buildBirdFrame(
        {
          w: 15,
          h: 15,
          bodyRx: 2.8,
          bodyRy: 2.5,
          neckH: 1,
          legH: 2,
          beakLen: 2,
          beakCol: hexToPacked('#eb9b2d'),
          out: hexToPacked('#2b1c12'),
          dark: hexToPacked('#c4986c'),
          mid: hexToPacked('#f5eedc'),
          light: hexToPacked('#ffffff'),
          crestCol: hexToPacked('#e0342b'),
        },
        f
      ),
    duck: (f) =>
      buildBirdFrame(
        {
          w: 16,
          h: 15,
          bodyRx: 3.1,
          bodyRy: 2.2,
          neckH: 2,
          legH: 2,
          beakLen: 2,
          beakCol: hexToPacked('#f0ab35'),
          out: hexToPacked('#16241a'),
          dark: hexToPacked('#5c4e43'),
          mid: hexToPacked('#8c7868'),
          light: hexToPacked('#c2b29f'),
          headCol: hexToPacked('#227545'),
          wingAccent: hexToPacked('#3b6cb5'),
        },
        f
      ),
    goose: (f) =>
      buildBirdFrame(
        {
          w: 18,
          h: 19,
          bodyRx: 3.4,
          bodyRy: 2.5,
          neckH: 5,
          legH: 3,
          beakLen: 2,
          beakCol: hexToPacked('#f28524'),
          out: hexToPacked('#23252b'),
          dark: hexToPacked('#9e9ca3'),
          mid: hexToPacked('#e3e1e8'),
          light: hexToPacked('#ffffff'),
        },
        f
      ),
    butterfly: buildButterflyFrame,
    songbird: (f) =>
      buildBirdFrame(
        {
          w: 14,
          h: 14,
          bodyRx: 2.2,
          bodyRy: 2.0,
          neckH: 1,
          legH: 2,
          beakLen: 1,
          beakCol: hexToPacked('#e0a63a'),
          out: hexToPacked('#172330'),
          dark: hexToPacked('#2f648f'),
          mid: hexToPacked('#4e9cd4'),
          light: hexToPacked('#e37844'),
          wingAccent: hexToPacked('#234c6e'),
        },
        f
      ),

    // Jungle & Tropical
    monkey: buildMonkeyFrame,
    parrot: (f) =>
      buildBirdFrame(
        {
          w: 18,
          h: 18,
          bodyRx: 2.6,
          bodyRy: 3.1,
          neckH: 1,
          legH: 2,
          beakLen: 2,
          beakCol: hexToPacked('#f2e5b8'),
          out: hexToPacked('#291316'),
          dark: hexToPacked('#a82026'),
          mid: hexToPacked('#e63532'),
          light: hexToPacked('#ff6e59'),
          wingAccent: hexToPacked('#3578db'),
          longTail: true,
        },
        f
      ),
    toucan: (f) =>
      buildBirdFrame(
        {
          w: 18,
          h: 17,
          bodyRx: 2.7,
          bodyRy: 3.0,
          neckH: 1,
          legH: 2,
          beakLen: 4,
          beakCol: hexToPacked('#ff9d1c'),
          out: hexToPacked('#14151c'),
          dark: hexToPacked('#1f222b'),
          mid: hexToPacked('#313642'),
          light: hexToPacked('#ffe663'),
        },
        f
      ),
    tiger: (f) =>
      buildQuadrupedFrame(
        {
          w: 25,
          h: 20,
          bodyX: 12,
          bodyY: 11,
          bodyRx: 5.2,
          bodyRy: 2.9,
          headX: 18,
          headY: 8,
          headRx: 2.7,
          headRy: 2.3,
          legLen: 4,
          out: hexToPacked('#24130a'),
          dark: hexToPacked('#261a14'),
          mid: hexToPacked('#eb7d23'),
          light: hexToPacked('#ffac4d'),
          belly: hexToPacked('#fff0db'),
          striped: true,
          earStyle: 'round',
          tailStyle: 'long',
        },
        f
      ),
    leopard: (f) =>
      buildQuadrupedFrame(
        {
          w: 24,
          h: 19,
          bodyX: 12,
          bodyY: 11,
          bodyRx: 4.8,
          bodyRy: 2.6,
          headX: 17,
          headY: 8,
          headRx: 2.4,
          headRy: 2.1,
          legLen: 4,
          out: hexToPacked('#261b0e'),
          dark: hexToPacked('#946c29'),
          mid: hexToPacked('#dba846'),
          light: hexToPacked('#f5cf73'),
          belly: hexToPacked('#fae8be'),
          spots: hexToPacked('#3b2816'),
          earStyle: 'round',
          tailStyle: 'long',
        },
        f
      ),
    snake: buildSnakeFrame,
    crocodile: buildCrocodileFrame,

    // Desert & Volcanic
    camel: (f) =>
      buildQuadrupedFrame(
        {
          w: 26,
          h: 26,
          bodyX: 11,
          bodyY: 13,
          bodyRx: 5.0,
          bodyRy: 3.1,
          headX: 18,
          headY: 6,
          headRx: 2.3,
          headRy: 1.9,
          legLen: 6,
          out: hexToPacked('#302010'),
          dark: hexToPacked('#9e7442'),
          mid: hexToPacked('#cf9e61'),
          light: hexToPacked('#ebc188'),
          hump: true,
          earStyle: 'short',
          tailStyle: 'tuft',
        },
        f
      ),
    desert_fox: (f) =>
      buildQuadrupedFrame(
        {
          w: 18,
          h: 17,
          bodyX: 9,
          bodyY: 11,
          bodyRx: 3.1,
          bodyRy: 2.0,
          headX: 13,
          headY: 8,
          headRx: 2.0,
          headRy: 1.7,
          legLen: 3,
          out: hexToPacked('#302216'),
          dark: hexToPacked('#b59062'),
          mid: hexToPacked('#e3c18f'),
          light: hexToPacked('#fae4bd'),
          earStyle: 'fennec',
          tailStyle: 'bushy',
        },
        f
      ),
    scorpion: buildScorpionFrame,
    desert_lizard: buildLizardFrame,
    vulture: (f) =>
      buildBirdFrame(
        {
          w: 19,
          h: 18,
          bodyRx: 3.5,
          bodyRy: 3.1,
          neckH: 2,
          legH: 3,
          beakLen: 3,
          beakCol: hexToPacked('#b5aa9c'),
          out: hexToPacked('#1d1717'),
          dark: hexToPacked('#382b29'),
          mid: hexToPacked('#594440'),
          light: hexToPacked('#7d635c'),
          headCol: hexToPacked('#c97a78'),
          hunchedVulture: true,
        },
        f
      ),

    // Snowy Mountains & Highlands
    mountain_goat: (f) =>
      buildQuadrupedFrame(
        {
          w: 22,
          h: 20,
          bodyX: 10,
          bodyY: 11,
          bodyRx: 4.5,
          bodyRy: 3.1,
          headX: 15,
          headY: 8,
          headRx: 2.3,
          headRy: 2.0,
          legLen: 4,
          out: hexToPacked('#242933'),
          dark: hexToPacked('#aeb8c7'),
          mid: hexToPacked('#e8eff7'),
          light: hexToPacked('#ffffff'),
          fluffyWool: true,
          horns: 'mountain',
          tailStyle: 'short',
        },
        f
      ),
    snow_fox: (f) =>
      buildQuadrupedFrame(
        {
          w: 20,
          h: 17,
          bodyX: 10,
          bodyY: 10,
          bodyRx: 3.6,
          bodyRy: 2.2,
          headX: 14,
          headY: 8,
          headRx: 2.2,
          headRy: 1.9,
          legLen: 3,
          out: hexToPacked('#293342'),
          dark: hexToPacked('#b5c7db'),
          mid: hexToPacked('#e8f2fc'),
          light: hexToPacked('#ffffff'),
          earStyle: 'round',
          tailStyle: 'bushy',
        },
        f
      ),
    arctic_hare: (f) =>
      buildQuadrupedFrame(
        {
          w: 16,
          h: 15,
          bodyX: 7,
          bodyY: 9,
          bodyRx: 3.1,
          bodyRy: 2.3,
          headX: 10,
          headY: 7,
          headRx: 2.0,
          headRy: 1.8,
          legLen: 2,
          out: hexToPacked('#2a3547'),
          dark: hexToPacked('#c2d3e6'),
          mid: hexToPacked('#f0f7ff'),
          light: hexToPacked('#ffffff'),
          earStyle: 'tall',
          tailStyle: 'cotton',
        },
        f
      ),
    reindeer: (f) =>
      buildQuadrupedFrame(
        {
          w: 26,
          h: 25,
          bodyX: 12,
          bodyY: 14,
          bodyRx: 5.0,
          bodyRy: 3.1,
          headX: 18,
          headY: 9,
          headRx: 2.6,
          headRy: 2.1,
          legLen: 5,
          out: hexToPacked('#241d1a'),
          dark: hexToPacked('#6b5a4d'),
          mid: hexToPacked('#8f7b6b'),
          light: hexToPacked('#b5a392'),
          collar: hexToPacked('#e8e4dc'),
          reindeerRack: true,
          earStyle: 'pointed',
          tailStyle: 'short',
        },
        f
      ),
    eagle: (f) =>
      buildBirdFrame(
        {
          w: 20,
          h: 18,
          bodyRx: 3.3,
          bodyRy: 3.0,
          neckH: 2,
          legH: 3,
          beakLen: 3,
          beakCol: hexToPacked('#f2c029'),
          out: hexToPacked('#211711'),
          dark: hexToPacked('#4d3423'),
          mid: hexToPacked('#785236'),
          light: hexToPacked('#a3744f'),
          headCol: hexToPacked('#f7f5f0'),
        },
        f
      ),
    snow_owl: (f) =>
      buildBirdFrame(
        {
          w: 17,
          h: 17,
          bodyRx: 3.2,
          bodyRy: 3.5,
          neckH: 1,
          legH: 2,
          beakLen: 1,
          beakCol: hexToPacked('#3b3d47'),
          out: hexToPacked('#263040'),
          dark: hexToPacked('#b0c0d4'),
          mid: hexToPacked('#eef5fc'),
          light: hexToPacked('#ffffff'),
          wingAccent: hexToPacked('#94a6bd'),
        },
        f
      ),

    // Wetlands & Rivers
    frog: buildFrogFrame,
    turtle: buildTurtleFrame,
    heron: (f) =>
      buildBirdFrame(
        {
          w: 20,
          h: 23,
          bodyRx: 3.0,
          bodyRy: 2.4,
          neckH: 6,
          legH: 6,
          beakLen: 4,
          beakCol: hexToPacked('#e6ad3c'),
          out: hexToPacked('#1d2733'),
          dark: hexToPacked('#6e7f91'),
          mid: hexToPacked('#a5b5c7'),
          light: hexToPacked('#e8f0f7'),
          crestCol: hexToPacked('#2b3340'),
        },
        f
      ),
    otter: buildOtterFrame,
  };

  for (const [id, builder] of Object.entries(specs)) {
    for (const frame of FRAME_NAMES) {
      reg(scene, getAnimalTextureKey(id, frame), builder(frame));
    }
  }

  // Register Special Immortal Cat Companion frames
  for (const frame of [...FRAME_NAMES, 'happy'] as const) {
    reg(scene, getCatTextureKey(frame), buildCatCompanionFrame(frame));
  }
}
