import Phaser from 'phaser';
import { WORLD_CONFIG } from '../config/worldConfig';
import { getItemDef, WorkstationKind } from '../data/ItemRegistry';
import { V5_CROPS_BY_ID } from '../data/v5Crops';
import { buildItemIconCanvas } from './ItemIconBuilder';
import { darken, hexToPacked, lighten, mixColor, packRgba, PixelBuffer } from './PixelCanvas';

const ART_SCALE = WORLD_CONFIG.ART_SCALE; // 2

function regTex(scene: Phaser.Scene, key: string, canvas: HTMLCanvasElement): string {
  if (!scene.textures.exists(key)) {
    const t = scene.textures.addCanvas(key, canvas);
    if (t) t.setFilter(Phaser.Textures.FilterMode.NEAREST);
  }
  return key;
}

/** Lazy on-demand ground drop icon registration so 450+ items load in <5ms */
export function ensureDropTexture(scene: Phaser.Scene, itemId: string): string {
  const key = `drop_${itemId}`;
  if (!scene.textures.exists(key)) {
    const canvas = buildItemIconCanvas(itemId);
    regTex(scene, key, canvas);
  }
  return key;
}

export function ensureLanternTexture(scene: Phaser.Scene, itemId: string): string {
  const key = `ws_lantern_${itemId}`;
  if (scene.textures.exists(key)) return key;

  const def = getItemDef(itemId);
  const spec = def?.lanternSpec;
  const glowHex = spec?.colorHex ?? '#ffb648';
  const glowCol = hexToPacked(glowHex);
  const glowHi = lighten(glowCol, 0.42);

  const b = new PixelBuffer(20, 28);
  const out = hexToPacked('#1d1924');
  const woodD = hexToPacked('#593b25');
  const woodL = hexToPacked('#8c613e');
  const ironD = hexToPacked('#3a3e48');
  const ironL = hexToPacked('#6b7280');
  const copper = hexToPacked('#c47448');
  const stoneM = hexToPacked('#7e828c');
  const stoneL = hexToPacked('#b2b6bf');

  if (itemId === 'wood_torch') {
    // Tall staked torch with crackling orange flame
    b.fillRect(9, 12, 2, 14, woodD);
    b.fillRect(9, 12, 1, 14, woodL);
    b.fillRect(8, 10, 4, 3, ironD);
    b.fillCircle(10, 8, 2.8, glowCol);
    b.fillCircle(10, 6.5, 1.8, glowHi);
  } else if (itemId === 'paper_lantern') {
    // Slim red-ribbed wooden post & suspended glowing paper shade
    b.fillRect(9, 8, 2, 18, woodD);
    b.fillRect(9, 5, 5, 2, woodL);
    b.fillRect(13, 7, 1, 2, ironD);
    b.fillEllipse(13, 11.5, 3.2, 4.2, glowCol);
    b.fillRect(11, 10, 4, 1, darken(glowCol, 0.25));
    b.fillRect(11, 13, 4, 1, darken(glowCol, 0.25));
    b.fillCircle(13, 11.5, 1.4, glowHi);
  } else if (itemId === 'stone_lantern') {
    // Japanese-style stone tōrō pedestal lantern
    b.fillRect(6, 23, 8, 3, stoneM);
    b.fillRect(8, 15, 4, 8, stoneM);
    b.fillRect(8, 15, 2, 8, stoneL);
    b.fillRect(6, 13, 8, 2, stoneL);
    b.fillRect(7, 8, 6, 5, glowCol);
    b.fillRect(9, 9, 2, 3, glowHi);
    b.fillRect(7, 8, 1, 5, stoneM);
    b.fillRect(12, 8, 1, 5, stoneM);
    b.fillEllipse(10, 6.5, 5.5, 2.2, stoneL);
  } else {
    // Metal / Crystal / Ember / Starlight / Moss post lanterns
    const bodyD =
      itemId === 'copper_lantern'
        ? copper
        : itemId === 'moss_lantern'
          ? hexToPacked('#4f7942')
          : ironD;
    const bodyL =
      itemId === 'copper_lantern'
        ? lighten(copper, 0.24)
        : itemId === 'moss_lantern'
          ? hexToPacked('#78a65a')
          : ironL;
    b.fillRect(9, 15, 2, 11, bodyD);
    b.fillRect(7, 24, 6, 2, bodyD);
    b.fillRect(6, 13, 8, 2, bodyL);
    b.fillRect(6, 7, 8, 6, glowCol);
    b.fillRect(8, 8, 4, 4, glowHi);
    b.fillRect(6, 7, 1, 6, bodyD);
    b.fillRect(13, 7, 1, 6, bodyD);
    b.fillEllipse(10, 6, 5, 1.8, bodyL);
    b.set(10, 4, bodyD);
  }

  b.addOutline(out);
  regTex(scene, key, b.toCanvas(ART_SCALE));
  return key;
}

/**
 * Render an isometric 4-neighbor auto-connecting fence sprite.
 * mask bits: 1 = N (-Y), 2 = E (+X), 4 = S (+Y), 8 = W (-X).
 */
export function ensureFenceTexture(
  scene: Phaser.Scene,
  itemId: string,
  mask: number
): string {
  const m = mask & 15;
  const key = `ws_fence_${itemId}_${m}`;
  if (scene.textures.exists(key)) return key;

  const def = getItemDef(itemId);
  const spec = def?.fenceSpec;
  const baseCol = hexToPacked(spec?.midColor ?? '#8b5e3c');
  const lightCol = lighten(baseCol, 0.22);
  const darkCol = darken(baseCol, 0.28);
  const accentCol = itemId === 'hedge_fence'
    ? hexToPacked('#e86b92')
    : itemId === 'iron_fence' || itemId === 'gold_fence'
      ? lighten(baseCol, 0.35)
      : darkCol;

  // 34 x 28 art canvas with post bottom centered at (17, 20) matching 32x16 tile diamond center
  const b = new PixelBuffer(34, 28);
  const out = hexToPacked('#221c20');
  const cx = 17;
  const cy = 19;

  const drawRail = (tx: number, ty: number) => {
    // Draw lower & upper isometric rail from center toward tile neighbor direction
    for (const hOff of [-9, -4]) {
      const steps = 10;
      for (let i = 1; i <= steps; i++) {
        const px = Math.round(cx + (tx * i) / steps);
        const py = Math.round(cy + hOff + (ty * i) / steps);
        b.set(px, py - 1, lightCol);
        b.set(px, py, baseCol);
        b.set(px, py + 1, darkCol);
      }
    }
    if (itemId === 'hedge_fence') {
      const steps = 10;
      for (let i = 1; i <= steps; i++) {
        const px = Math.round(cx + (tx * i) / steps);
        const py = Math.round(cy - 6 + (ty * i) / steps);
        b.fillCircle(px, py, 2.2, i % 3 === 0 ? lightCol : baseCol);
        if (i === 5) b.set(px, py - 1, accentCol);
      }
    }
  };

  // Back arms first so center post layers cleanly on top
  if (m & 1) drawRail(10, -5); // N (-Y in iso -> up-right)
  if (m & 8) drawRail(-10, -5); // W (-X in iso -> up-left)

  // Center post
  if (itemId === 'hedge_fence') {
    b.fillEllipse(cx, cy - 5, 4.4, 5.2, baseCol);
    b.fillEllipse(cx - 1, cy - 7, 2.6, 3.0, lightCol);
    b.set(cx + 1, cy - 6, accentCol);
  } else if (itemId === 'stone_wall' || itemId === 'brick_wall') {
    b.fillRect(cx - 3, cy - 12, 6, 13, baseCol);
    b.fillRect(cx - 3, cy - 12, 2, 13, lightCol);
    b.fillRect(cx + 1, cy - 12, 2, 13, darkCol);
    b.fillRect(cx - 4, cy - 13, 8, 2, lightCol);
  } else {
    b.fillRect(cx - 2, cy - 14, 4, 15, baseCol);
    b.fillRect(cx - 2, cy - 14, 1, 15, lightCol);
    b.fillRect(cx + 1, cy - 14, 1, 15, darkCol);
    b.fillRect(cx - 2, cy - 15, 4, 1, accentCol);
  }

  // Front arms
  if (m & 2) drawRail(10, 5); // E (+X in iso -> down-right)
  if (m & 4) drawRail(-10, 5); // S (+Y in iso -> down-left)

  b.addOutline(out);
  regTex(scene, key, b.toCanvas(ART_SCALE));
  return key;
}

export function ensureV5WorkstationTexture(
  scene: Phaser.Scene,
  kind: WorkstationKind,
  itemId?: string,
  active = false
): string {
  if (kind === 'lantern') {
    return ensureLanternTexture(scene, itemId ?? 'iron_lantern');
  }
  const suffix = active ? '_on' : '';
  const safeId = itemId ?? kind;
  const key = `ws_${kind}_${safeId}${suffix}`;
  if (scene.textures.exists(key)) return key;

  const b = new PixelBuffer(30, 32);
  const out = hexToPacked('#1d1924');
  const woodD = hexToPacked('#614127');
  const woodM = hexToPacked('#8f633e');
  const woodL = hexToPacked('#b88959');
  const stoneD = hexToPacked('#4e525d');
  const stoneM = hexToPacked('#787d8a');
  const stoneL = hexToPacked('#a8adb9');
  const copper = hexToPacked('#cf7c4e');
  const gold = hexToPacked('#ebb446');
  const crystal = hexToPacked('#6dd8f2');
  const waterB = hexToPacked('#4ea8de');
  const magicP = hexToPacked('#a86be8');

  if (kind === 'seed_processor') {
    // Timber hopper + rotating brass sieve + green seed chute
    b.fillRect(5, 16, 20, 12, woodD);
    b.fillRect(6, 17, 18, 9, woodM);
    b.fillRect(7, 10, 16, 7, woodL);
    b.fillRect(9, 7, 12, 4, stoneL);
    b.fillRect(10, 8, 10, 2, stoneD);
    b.fillRect(12, 18, 6, 7, stoneM);
    b.fillCircle(15, 21, 2.5, gold);
    b.fillRect(21, 20, 4, 5, active ? hexToPacked('#73d455') : woodD);
  } else if (kind === 'water_converter') {
    // Azure cistern basin + copper condenser coil + crystal filter
    b.fillRect(5, 22, 20, 6, stoneD);
    b.fillRect(6, 12, 18, 11, stoneM);
    b.fillRect(7, 13, 16, 4, waterB);
    b.fillRect(9, 14, 8, 2, lighten(waterB, 0.35));
    b.fillRect(11, 6, 8, 7, copper);
    b.fillCircle(15, 9, 2.4, crystal);
    if (active) {
      b.fillCircle(15, 15, 2.2, hexToPacked('#9bf2ff'));
    }
  } else if (kind === 'material_processor') {
    // Sturdy anvil press + copper gears + mineral crusher table
    b.fillRect(4, 21, 22, 7, stoneD);
    b.fillRect(5, 15, 20, 7, stoneM);
    b.fillRect(6, 14, 18, 2, stoneL);
    b.fillRect(8, 8, 5, 7, hexToPacked('#535968'));
    b.fillCircle(18, 11, 3.6, copper);
    b.fillCircle(18, 11, 1.5, gold);
    if (active) {
      b.fillRect(12, 16, 6, 3, hexToPacked('#ffae42'));
    }
  } else if (kind === 'spell_maker') {
    // Carved violet/obsidian alchemy lectern + glowing crystal orb + alembic coil
    b.fillRect(5, 22, 20, 6, hexToPacked('#3a3248'));
    b.fillRect(7, 13, 16, 10, stoneD);
    b.fillRect(9, 13, 12, 2, gold);
    b.fillCircle(11, 10, 3.5, active ? lighten(magicP, 0.35) : magicP);
    b.fillCircle(10, 9, 1.3, hexToPacked('#ffe6ff'));
    b.fillCircle(19, 10, 2.6, active ? lighten(crystal, 0.25) : crystal);
    b.fillRect(14, 11, 3, 2, gold);
  } else if (kind === 'respawn_shrine') {
    // Stepped ancient marble plinth + rune obelisk + glowing teal-gold spirit beacon when active
    b.fillRect(5, 24, 20, 5, stoneM);
    b.fillRect(7, 21, 16, 4, stoneL);
    b.fillRect(10, 7, 10, 15, hexToPacked('#c8ced8'));
    b.fillRect(11, 7, 4, 15, hexToPacked('#e8ecf2'));
    b.fillRect(13, 11, 4, 8, active ? hexToPacked('#4ff0d8') : hexToPacked('#566c7a'));
    if (active) {
      b.fillCircle(15, 7, 3.2, hexToPacked('#82fff0'));
      b.fillCircle(15, 7, 1.4, hexToPacked('#ffffff'));
    }
  } else if (kind === 'sprinkler') {
    // Brass & copper rotating garden sprinkler
    b.fillRect(12, 21, 6, 6, copper);
    b.fillRect(14, 13, 2, 9, stoneL);
    b.fillRect(9, 13, 12, 2, gold);
    b.fillCircle(9, 14, 1.4, crystal);
    b.fillCircle(21, 14, 1.4, crystal);
  } else if (itemId === 'scarecrow') {
    b.fillRect(14, 12, 2, 17, woodD);
    b.fillRect(7, 14, 16, 2, woodL);
    b.fillRect(11, 13, 8, 9, hexToPacked('#4e6b9c'));
    b.fillCircle(15, 9, 3.5, hexToPacked('#e3b44c'));
    b.fillEllipse(15, 6, 6, 1.8, woodM);
  } else if (itemId === 'flower_planter') {
    b.fillRect(6, 19, 18, 8, woodM);
    b.fillRect(7, 18, 16, 2, woodL);
    b.fillRect(8, 16, 14, 3, hexToPacked('#4f3622'));
    for (const fx of [10, 15, 20]) {
      b.fillRect(fx, 12, 1, 5, hexToPacked('#459c3e'));
      b.fillCircle(fx, 11, 2.2, fx === 15 ? hexToPacked('#f2d04e') : hexToPacked('#e85d88'));
    }
  } else if (itemId === 'signpost') {
    b.fillRect(14, 15, 2, 13, woodD);
    b.fillRect(7, 9, 16, 7, woodL);
    b.fillRect(9, 11, 12, 1, woodD);
    b.fillRect(9, 13, 9, 1, woodD);
  } else {
    // Stone Fountain or fallback decor
    b.fillEllipse(15, 23, 10, 4.5, stoneM);
    b.fillEllipse(15, 22, 8, 3.5, waterB);
    b.fillRect(13, 11, 4, 11, stoneL);
    b.fillEllipse(15, 11, 5, 2, waterB);
    b.set(14, 9, crystal);
    b.set(16, 9, crystal);
  }

  b.addOutline(out);
  regTex(scene, key, b.toCanvas(ART_SCALE));
  return key;
}

const ORE_PALETTES: Record<string, { rockD: string; rockM: string; rockL: string; vein: string; hi: string }> = {
  copper: { rockD: '#5b5856', rockM: '#7e7874', rockL: '#a29a94', vein: '#d67442', hi: '#ffa870' },
  iron: { rockD: '#4c515c', rockM: '#6e7582', rockL: '#929aa8', vein: '#b5bec9', hi: '#e3ecfa' },
  tin: { rockD: '#585c60', rockM: '#7a7e84', rockL: '#9da2aa', vein: '#c9d2d8', hi: '#eef6fc' },
  silver: { rockD: '#4c5564', rockM: '#707b8e', rockL: '#95a1b6', vein: '#d8e4f2', hi: '#ffffff' },
  gold: { rockD: '#5b564c', rockM: '#80796c', rockL: '#a49b8c', vein: '#ebb038', hi: '#ffe478' },
  crystal: { rockD: '#444b62', rockM: '#616b8a', rockL: '#8894b8', vein: '#5be2f5', hi: '#d4fcff' },
  mineral: { rockD: '#4a4752', rockM: '#6d6978', rockL: '#9591a2', vein: '#c474eb', hi: '#f2c8ff' },
};

export function ensureV5OreTexture(scene: Phaser.Scene, variant: string, vIdx = 0): string {
  const key = `rock_${variant}_${vIdx}`;
  if (scene.textures.exists(key)) return key;

  const pal = ORE_PALETTES[variant] ?? ORE_PALETTES.iron;
  const out = hexToPacked('#242530');
  const d = hexToPacked(pal.rockD);
  const m = hexToPacked(pal.rockM);
  const l = hexToPacked(pal.rockL);
  const v = hexToPacked(pal.vein);
  const hi = hexToPacked(pal.hi);

  const b = new PixelBuffer(24, 22);
  b.fillEllipse(12, 14, 8.5, 6.2, d);
  b.fillEllipse(11.5, 13, 7.2, 5.2, m);
  b.fillEllipse(10, 11, 4.5, 3.0, l);

  // Sharp faceted veins or crystal shards
  if (variant === 'crystal' || variant === 'mineral') {
    b.fillRect(10, 5, 3, 7, v);
    b.fillRect(14, 7, 3, 6, v);
    b.fillRect(7, 9, 2, 5, v);
    b.set(11, 6, hi);
    b.set(15, 8, hi);
  } else {
    const off = vIdx % 2;
    b.fillRect(7 + off, 11, 3, 2, v);
    b.fillRect(13 - off, 13, 3, 2, v);
    b.fillRect(10, 9, 2, 2, v);
    b.set(8 + off, 11, hi);
    b.set(14 - off, 13, hi);
  }

  b.addOutline(out);
  regTex(scene, key, b.toCanvas(ART_SCALE));
  return key;
}

export function ensureV5PlantTexture(
  scene: Phaser.Scene,
  itemId: string,
  ready: boolean
): string {
  const key = `v5_plant_${itemId}_${ready ? 'ready' : 'empty'}`;
  if (scene.textures.exists(key)) return key;

  const def = getItemDef(itemId);
  const cropSpec = V5_CROPS_BY_ID.get(itemId);
  const accentHex = cropSpec?.accentColor ?? '#f07452';
  const leafHex = cropSpec?.foliageColor ?? '#4ba846';
  const col = hexToPacked(accentHex);
  const hi = lighten(col, 0.34);
  const leafM = hexToPacked(leafHex);
  const leafD = darken(leafM, 0.3);
  const leafL = lighten(leafM, 0.25);
  const out = hexToPacked('#1d2a1b');

  // If tall/tree wild fruit crop (e.g. pear, peach, orange, mango) draw compact orchard tree
  if (cropSpec?.isTreeCrop) {
    const b = new PixelBuffer(26, 36);
    const trunkD = hexToPacked('#593b25');
    const trunkL = hexToPacked('#82593b');
    b.fillRect(11, 22, 4, 12, trunkD);
    b.fillRect(12, 22, 1, 11, trunkL);
    b.fillCircle(13, 14, 9.2, leafD);
    b.fillCircle(12, 13, 7.6, leafM);
    b.fillCircle(10, 10, 4.5, leafL);
    if (ready) {
      for (const [fx, fy] of [
        [9, 13],
        [15, 11],
        [17, 16],
        [11, 18],
      ]) {
        b.fillCircle(fx, fy, 1.8, col);
        b.set(fx, fy - 1, hi);
      }
    }
    b.addOutline(out);
    regTex(scene, key, b.toCanvas(ART_SCALE));
    return key;
  }

  // Otherwise crisp 18x18 wild patch / bush / glowing magic flora
  const b = new PixelBuffer(18, 18);
  if (def?.subCategory === 'magical_ingredients' || def?.subCategory === 'spell_ingredients') {
    const stem = hexToPacked('#3c8a5a');
    b.fillRect(8, 10, 2, 6, stem);
    b.fillEllipse(6, 13, 2.5, 1.4, stem);
    b.fillEllipse(12, 13, 2.5, 1.4, stem);
    if (ready) {
      const mCol = itemId.includes('moon')
        ? hexToPacked('#8cb4ff')
        : itemId.includes('frost')
          ? hexToPacked('#7ce8ff')
          : itemId.includes('ember')
            ? hexToPacked('#ff7238')
            : itemId.includes('sun')
              ? hexToPacked('#ffd84a')
              : hexToPacked('#c474f0');
      b.fillCircle(9, 7, 3.6, mCol);
      b.fillCircle(9, 7, 1.6, lighten(mCol, 0.45));
    }
  } else if (def?.subCategory === 'collectibles') {
    // Shimmering ancient relic / shell / fossil perched on stone/sand
    const gold = hexToPacked('#ebb244');
    const stone = hexToPacked('#8a8e99');
    b.fillEllipse(9, 13, 4.5, 2.2, stone);
    b.fillCircle(9, 10, 3.2, gold);
    b.set(8, 9, hexToPacked('#fff3b0'));
  } else {
    // Wild V5 berry bush or vegetable tuft
    b.fillEllipse(9, 12, 6.2, 4.2, leafD);
    b.fillEllipse(9, 11, 5.0, 3.4, leafM);
    b.fillEllipse(8, 10, 3.0, 2.0, leafL);
    if (ready) {
      b.fillCircle(6, 11, 1.6, col);
      b.fillCircle(11, 12, 1.6, col);
      b.fillCircle(9, 9, 1.6, col);
      b.set(9, 8, hi);
    }
  }
  b.addOutline(out);
  regTex(scene, key, b.toCanvas(ART_SCALE));
  return key;
}

export function buildFenceColorPreviewMix(a: string, bHex: string): string {
  const c = mixColor(hexToPacked(a), hexToPacked(bHex), 0.5);
  return `#${((c >> 0) & 255).toString(16).padStart(2, '0')}`;
}
