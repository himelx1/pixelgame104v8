import Phaser from 'phaser';
import {
  getBuildingDef,
  type PlacedBuildingState,
  type PlacedFurnitureState,
} from '../buildings/BuildingCatalog';
import { getFurnitureDef } from '../buildings/FurnitureCatalog';
import {
  ensureBuildingTexture,
  ensureFurnitureTexture,
} from '../assets/V72SpriteBuilder';
import { ensureDropTexture, ensureV5WorkstationTexture } from '../assets/V2PropsBuilder';
import { BALANCE_CONFIG } from '../config/balanceConfig';
import { WORLD_CONFIG } from '../config/worldConfig';
import { getItemDef, WorkstationKind } from '../data/ItemRegistry';
import {
  appendViewportLight,
  getDefaultLightConfigForId,
  MagicalLightConfig,
} from '../lighting/MagicalLightSystem';
import {
  computeGroundDepth,
  isoToTile,
  tileToIso,
} from '../math/Isometric';
import { clamp } from '../math/Noise';
import { audioManager } from '../systems/AudioManager';
import { DayNightRenderer, LightSourceScreen } from './DayNightRenderer';
import type { EightScene, SceneBridgeCallbacks } from './EightScene';
import type { FacingDirection } from './PlayerController';
import { directionToward, TargetSummary } from './WorldInteractionSystem';

export interface InteriorInitData {
  eight: EightScene;
  buildingId: string;
  bridge: SceneBridgeCallbacks;
  spawnTileX?: number;
  spawnTileY?: number;
}

export type InteriorInteractTarget =
  | {
      kind: 'exit_door';
      tileX: number;
      tileY: number;
      dist: number;
      label: string;
      sublabel: string;
    }
  | {
      kind: 'furniture';
      furniture: PlacedFurnitureState;
      fnKind: string;
      tileX: number;
      tileY: number;
      dist: number;
      label: string;
      sublabel: string;
    };

function hexToNumber(hex: string, fallback = 0x9e693a): number {
  const clean = hex.replace('#', '');
  const n = parseInt(clean, 16);
  return Number.isFinite(n) ? n : fallback;
}

function shadeHex(hex: string, factor: number): number {
  const clean = hex.replace('#', '');
  const n = parseInt(clean, 16);
  if (!Number.isFinite(n)) return 0x805530;
  const r = clamp(Math.round(((n >> 16) & 255) * factor), 0, 255);
  const g = clamp(Math.round(((n >> 8) & 255) * factor), 0, 255);
  const b = clamp(Math.round((n & 255) * factor), 0, 255);
  return (r << 16) | (g << 8) | b;
}

/**
 * Isolated V7.2 Building Interior Phaser Scene.
 * Sleeps EightScene cleanly without destroying terrain chunks, allowing smooth furnishing,
 * floor customization, animated magical lighting, bed sleep, storage, crafting & exit.
 */
export class InteriorScene extends Phaser.Scene {
  private eight!: EightScene;
  private bridge!: SceneBridgeCallbacks;
  private buildingId = '';

  private roomGraphics: Phaser.GameObjects.Graphics | null = null;
  private overlayGraphics: Phaser.GameObjects.Graphics | null = null;
  private furnitureSprites = new Map<string, Phaser.GameObjects.Image>();
  private lightGlows = new Map<string, { img: Phaser.GameObjects.Image; baseScale: number }>();

  private playerSprite: Phaser.GameObjects.Sprite | null = null;
  private playerShadow: Phaser.GameObjects.Image | null = null;
  private targetReticle: Phaser.GameObjects.Image | null = null;
  private placementGhost: Phaser.GameObjects.Image | null = null;

  private dayNight: DayNightRenderer | null = null;
  private playerX = 3.5;
  private playerY = 4.5;
  private playerFacing: FacingDirection = 'up';
  private isMoving = false;
  private isRunning = false;
  private lastAnimKey = '';

  private cameraTarget = { x: 0, y: 0 };
  private targetZoom = 1.25;
  private glowTime = 0;
  private hudTimer = 0;
  private currentTarget: InteriorInteractTarget | null = null;

  private cursors?: Phaser.Types.Input.Keyboard.CursorKeys;
  private keys?: {
    W: Phaser.Input.Keyboard.Key;
    A: Phaser.Input.Keyboard.Key;
    S: Phaser.Input.Keyboard.Key;
    D: Phaser.Input.Keyboard.Key;
    SHIFT: Phaser.Input.Keyboard.Key;
    E: Phaser.Input.Keyboard.Key;
    R: Phaser.Input.Keyboard.Key;
    B: Phaser.Input.Keyboard.Key;
    I: Phaser.Input.Keyboard.Key;
    C: Phaser.Input.Keyboard.Key;
    M: Phaser.Input.Keyboard.Key;
    P: Phaser.Input.Keyboard.Key;
    X: Phaser.Input.Keyboard.Key;
    ESC: Phaser.Input.Keyboard.Key;
  };

  private sleepSession: {
    furnitureId: string;
    bedX: number;
    bedY: number;
    targetTotalGameMin: number;
    rateGameMinPerSec: number;
    phase: 'advancing' | 'holding';
    holdRemainingSec: number;
    recoveryApplied: boolean;
    uiSyncAccum: number;
  } | null = null;

  private exitPadX = 3.5;
  private exitPadY = 5.5;
  private onResizeBound?: (size: Phaser.Structs.Size) => void;

  constructor() {
    super({ key: 'InteriorScene' });
  }

  public init(data: InteriorInitData): void {
    this.eight = data.eight;
    this.buildingId = data.buildingId;
    this.bridge = data.bridge;

    const bld = this.eight.worldState.placedBuildings.get(this.buildingId);
    const iw = bld?.interior.width ?? 6;
    const ih = bld?.interior.height ?? 6;
    this.exitPadX = Math.floor(iw * 0.5) + 0.5;
    this.exitPadY = ih - 0.5;
    this.playerX = clamp(data.spawnTileX ?? this.exitPadX, 0.55, iw - 0.55);
    this.playerY = clamp(data.spawnTileY ?? Math.max(1.2, ih - 1.35), 0.55, ih - 0.55);
    this.playerFacing = 'up';
    this.sleepSession = null;
  }

  public create(): void {
    this.cameras.main.setBackgroundColor('#0b0d14');
    this.cameras.main.roundPixels = true;

    const minDim = Math.min(this.scale.width, this.scale.height);
    this.targetZoom = minDim < 520 ? 1.32 : 1.22;
    this.cameras.main.setZoom(this.targetZoom);
    this.input.addPointer(2);

    this.dayNight = new DayNightRenderer(this, 'interior_daynight_lightmap');
    this.roomGraphics = this.add.graphics().setDepth(-80000);
    this.overlayGraphics = this.add.graphics().setDepth(42000);

    this.targetReticle = this.add
      .image(0, 0, 'target_reticle')
      .setOrigin(0.5, 0.5)
      .setVisible(false);

    this.placementGhost = this.add
      .image(0, 0, 'target_reticle')
      .setOrigin(0.5, 23 / 30)
      .setVisible(false);

    this.playerShadow = this.add.image(0, 0, 'shadow_player').setOrigin(0.5, 0.5);
    this.playerSprite = this.add.sprite(0, 0, 'player_sheet', 0).setOrigin(0.5, 0.9);
    this.lastAnimKey = '';

    if (this.input.keyboard) {
      this.cursors = this.input.keyboard.createCursorKeys();
      const KC = Phaser.Input.Keyboard.KeyCodes;
      this.keys = {
        W: this.input.keyboard.addKey(KC.W, false),
        A: this.input.keyboard.addKey(KC.A, false),
        S: this.input.keyboard.addKey(KC.S, false),
        D: this.input.keyboard.addKey(KC.D, false),
        SHIFT: this.input.keyboard.addKey(KC.SHIFT, false),
        E: this.input.keyboard.addKey(KC.E, false),
        R: this.input.keyboard.addKey(KC.R, false),
        B: this.input.keyboard.addKey(KC.B, false),
        I: this.input.keyboard.addKey(KC.I, false),
        C: this.input.keyboard.addKey(KC.C, false),
        M: this.input.keyboard.addKey(KC.M, false),
        P: this.input.keyboard.addKey(KC.P, false),
        X: this.input.keyboard.addKey(KC.X, false),
        ESC: this.input.keyboard.addKey(KC.ESC, false),
      };
    }

    this.input.on(
      'wheel',
      (_p: Phaser.Input.Pointer, _o: Phaser.GameObjects.GameObject[], _dx: number, dy: number) => {
        if (this.eight.isPausedOrModalBlocked() || Math.abs(dy) < 1) return;
        this.targetZoom = clamp(this.targetZoom + (dy > 0 ? -0.1 : 0.1), 0.85, 2.2);
      }
    );

    this.input.on('pointermove', (pointer: Phaser.Input.Pointer) => {
      const pe = this.eight.placementEngine;
      if (!pe.state || this.eight.isPausedOrModalBlocked() || this.bridge.input.joyActive) return;
      if (!pointer.wasTouch || pointer.isDown) {
        const tp = this.pointerToInteriorTile(pointer);
        this.eight.updateInteriorPlacementCoords(Math.floor(tp.tileX), Math.floor(tp.tileY));
      }
    });

    this.input.on('pointerdown', (pointer: Phaser.Input.Pointer) => {
      audioManager.unlock();
      if (this.eight.isPausedOrModalBlocked() || this.sleepSession) return;
      if (this.bridge.input.joyActive) return;
      if (pointer.rightButtonDown()) {
        if (this.eight.placementEngine.state) this.eight.cancelPlacement();
        return;
      }
      if (this.input.pointer1.isDown && this.input.pointer2.isDown) return;

      const tp = this.pointerToInteriorTile(pointer);
      const pe = this.eight.placementEngine;
      if (pe.state) {
        const gx = Math.floor(tp.tileX);
        const gy = Math.floor(tp.tileY);
        if (
          !pointer.wasTouch &&
          pe.state.tileX === gx &&
          pe.state.tileY === gy
        ) {
          this.eight.confirmPlacement();
        } else {
          this.eight.updateInteriorPlacementCoords(gx, gy);
          if (!pointer.wasTouch && pe.state.valid) {
            this.eight.confirmPlacement();
          }
        }
        return;
      }

      // Direct tap on Exit Doorway or Furniture
      const bld = this.getBuilding();
      if (!bld) return;
      const dDoor = Math.hypot(tp.tileX - this.exitPadX, tp.tileY - this.exitPadY);
      if (dDoor <= 1.25 && Math.hypot(this.playerX - this.exitPadX, this.playerY - this.exitPadY) <= 2.4) {
        this.eight.exitInterior();
        return;
      }

      const furn = this.findNearestFurnitureAtPoint(bld, tp.tileX, tp.tileY, 1.35);
      if (furn && Math.hypot(furn.tileX - this.playerX, furn.tileY - this.playerY) <= 2.6) {
        this.executeFurnitureInteraction(furn.furniture);
      }
    });

    this.onResizeBound = (gameSize: Phaser.Structs.Size) => {
      this.dayNight?.resize(gameSize.width, gameSize.height);
    };
    this.scale.on('resize', this.onResizeBound);

    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      if (this.onResizeBound) {
        this.scale.off('resize', this.onResizeBound);
      }
      this.clearVisuals();
      this.dayNight?.destroy();
      this.dayNight = null;
    });

    this.refreshRoomLayout();
    const startIso = tileToIso(this.playerX, this.playerY);
    this.cameraTarget.x = startIso.x;
    this.cameraTarget.y = startIso.y - 18;
    this.cameras.main.centerOn(Math.round(this.cameraTarget.x), Math.round(this.cameraTarget.y));
    this.syncPlayerVisuals();
    this.refreshInteractionTarget();
    this.emitInteriorHud();
  }

  public getBuilding(): PlacedBuildingState | undefined {
    return this.eight.worldState.placedBuildings.get(this.buildingId);
  }

  public getExitPadCoords(): { tileX: number; tileY: number } {
    return { tileX: this.exitPadX, tileY: this.exitPadY };
  }

  public getPlayerPosition(): { tileX: number; tileY: number; facing: FacingDirection } {
    return { tileX: this.playerX, tileY: this.playerY, facing: this.playerFacing };
  }

  public getCurrentTarget(): InteriorInteractTarget | null {
    return this.currentTarget;
  }

  public refreshRoomLayout(): void {
    const bld = this.getBuilding();
    if (!bld || !this.roomGraphics) return;

    const iw = bld.interior.width;
    const ih = bld.interior.height;
    this.exitPadX = Math.floor(iw * 0.5) + 0.5;
    this.exitPadY = ih - 0.5;
    this.playerX = clamp(this.playerX, 0.55, iw - 0.55);
    this.playerY = clamp(this.playerY, 0.55, ih - 0.55);

    const def = getBuildingDef(bld.buildingId);
    const floorLookup = new Map<string, string>();
    for (const ft of bld.interior.floorTiles) {
      floorLookup.set(`${ft.gx},${ft.gy}`, ft.tileItemId);
    }

    const g = this.roomGraphics;
    g.clear();

    const defaultFloorId = def?.defaultFloorTileId ?? 'tile_plank_deck';
    const wallBaseHex = def?.accentColor ?? '#8f6239';
    const wallTop = shadeHex(wallBaseHex, 0.72);
    const wallMid = hexToNumber(wallBaseHex, 0x8f6239);
    const wallDark = shadeHex(wallBaseHex, 0.65);
    const wallHeightPx = 42;

    // 1. Isometric Floor Tiles
    for (let gy = 0; gy < ih; gy++) {
      for (let gx = 0; gx < iw; gx++) {
        const itemId = floorLookup.get(`${gx},${gy}`) ?? defaultFloorId;
        const spec = getItemDef(itemId)?.tileSpec;
        const baseHex = spec?.baseColor ?? '#b07b47';
        const accHex = spec?.accentColor ?? '#cfa06b';
        const brdHex = spec?.borderColor ?? '#7d522b';
        const checker = ((gx + gy) & 1) === 0;
        const fillCol = hexToNumber(checker ? baseHex : accHex, 0xa87442);
        const lineCol = hexToNumber(brdHex, 0x6b4523);

        const pN = tileToIso(gx, gy);
        const pE = tileToIso(gx + 1, gy);
        const pS = tileToIso(gx + 1, gy + 1);
        const pW = tileToIso(gx, gy + 1);

        g.fillStyle(fillCol, 1);
        g.beginPath();
        g.moveTo(pN.x, pN.y);
        g.lineTo(pE.x, pE.y);
        g.lineTo(pS.x, pS.y);
        g.lineTo(pW.x, pW.y);
        g.closePath();
        g.fillPath();

        g.lineStyle(1, lineCol, 0.65);
        g.strokePath();

        // Subtle plank or tile inner detail
        if (spec?.pattern === 'wood') {
          g.lineStyle(1, lineCol, 0.32);
          g.beginPath();
          g.moveTo((pN.x + pW.x) * 0.5, (pN.y + pW.y) * 0.5);
          g.lineTo((pE.x + pS.x) * 0.5, (pE.y + pS.y) * 0.5);
          g.strokePath();
        }
      }
    }

    // 2. Back Isometric Interior Walls (along y=0 and x=0)
    // Left back wall (along x = 0..iw, y = 0)
    for (let gx = 0; gx < iw; gx++) {
      const a = tileToIso(gx, 0);
      const b = tileToIso(gx + 1, 0);
      g.fillStyle(wallMid, 1);
      g.beginPath();
      g.moveTo(a.x, a.y);
      g.lineTo(b.x, b.y);
      g.lineTo(b.x, b.y - wallHeightPx);
      g.lineTo(a.x, a.y - wallHeightPx);
      g.closePath();
      g.fillPath();

      // Baseboard trim & cornice
      g.fillStyle(wallDark, 1);
      g.beginPath();
      g.moveTo(a.x, a.y);
      g.lineTo(b.x, b.y);
      g.lineTo(b.x, b.y - 8);
      g.lineTo(a.x, a.y - 8);
      g.closePath();
      g.fillPath();

      g.fillStyle(wallTop, 1);
      g.beginPath();
      g.moveTo(a.x, a.y - wallHeightPx);
      g.lineTo(b.x, b.y - wallHeightPx);
      g.lineTo(b.x, b.y - wallHeightPx - 5);
      g.lineTo(a.x, a.y - wallHeightPx - 5);
      g.closePath();
      g.fillPath();

      // Warm window in middle back wall
      if (gx === Math.floor(iw * 0.5)) {
        const mx = (a.x + b.x) * 0.5;
        const my = (a.y + b.y) * 0.5 - 24;
        g.fillStyle(0x4f301b, 1);
        g.fillRect(mx - 8, my - 8, 16, 14);
        g.fillStyle(0xffdf80, 0.92);
        g.fillRect(mx - 6, my - 6, 12, 10);
      }
    }

    // Right back wall (along x = 0, y = 0..ih)
    for (let gy = 0; gy < ih; gy++) {
      const a = tileToIso(0, gy);
      const b = tileToIso(0, gy + 1);
      g.fillStyle(wallDark, 1);
      g.beginPath();
      g.moveTo(a.x, a.y);
      g.lineTo(b.x, b.y);
      g.lineTo(b.x, b.y - wallHeightPx);
      g.lineTo(a.x, a.y - wallHeightPx);
      g.closePath();
      g.fillPath();

      g.fillStyle(wallTop, 1);
      g.beginPath();
      g.moveTo(a.x, a.y - wallHeightPx);
      g.lineTo(b.x, b.y - wallHeightPx);
      g.lineTo(b.x, b.y - wallHeightPx - 5);
      g.lineTo(a.x, a.y - wallHeightPx - 5);
      g.closePath();
      g.fillPath();

      g.lineStyle(1, 0x1d161b, 0.65);
      g.beginPath();
      g.moveTo(a.x, a.y);
      g.lineTo(a.x, a.y - wallHeightPx);
      g.strokePath();
    }

    // 3. Glowing Exit Doorway Threshold Pad at bottom tile
    const exGx = Math.floor(this.exitPadX);
    const exGy = Math.floor(this.exitPadY);
    const eN = tileToIso(exGx, exGy);
    const eE = tileToIso(exGx + 1, exGy);
    const eS = tileToIso(exGx + 1, exGy + 1);
    const eW = tileToIso(exGx, exGy + 1);
    g.fillStyle(0xffe07d, 0.34);
    g.beginPath();
    g.moveTo(eN.x, eN.y);
    g.lineTo(eE.x, eE.y);
    g.lineTo(eS.x, eS.y);
    g.lineTo(eW.x, eW.y);
    g.closePath();
    g.fillPath();
    g.lineStyle(2, 0xffea99, 0.95);
    g.strokePath();

    // Update camera bounds generously for interior scrolling
    const maxIsoW = (iw + ih) * 20 + 240;
    const maxIsoH = (iw + ih) * 12 + 240;
    this.cameras.main.setBounds(-maxIsoW * 0.5, -140, maxIsoW, maxIsoH);

    this.refreshFurnitureVisuals();
  }

  public refreshFurnitureVisuals(): void {
    const bld = this.getBuilding();
    for (const img of this.furnitureSprites.values()) img.destroy();
    this.furnitureSprites.clear();
    for (const g of this.lightGlows.values()) g.img.destroy();
    this.lightGlows.clear();

    if (!bld) return;

    for (const furn of bld.interior.furniture) {
      const def = getFurnitureDef(furn.furnitureId);
      const texKey = def
        ? ensureFurnitureTexture(this, furn.furnitureId, furn.rotation)
        : ensureV5WorkstationTexture(this, (getItemDef(furn.furnitureId)?.workstationKind ?? 'decor') as WorkstationKind, furn.furnitureId);

      const gx = Math.floor(furn.tileX);
      const gy = Math.floor(furn.tileY);
      const odd = furn.rotation === 1 || furn.rotation === 3;
      const fw = def ? (odd ? def.sizeH : def.sizeW) : 1;
      const fh = def ? (odd ? def.sizeW : def.sizeH) : 1;
      const cx = gx + fw * 0.5;
      const cy = gy + fh * 0.5;
      const iso = tileToIso(cx, cy);

      const isRug = furn.furnitureId === 'woven_rug' || (def && !def.blocksMovement && def.category === 'decorative');
      const depth = isRug ? -40000 + computeGroundDepth(cx, cy) * 0.01 : computeGroundDepth(cx, cy, 0.16);

      const img = this.add
        .image(Math.round(iso.x), Math.round(iso.y), texKey)
        .setOrigin(0.5, 23 / 30)
        .setDepth(depth);
      this.furnitureSprites.set(furn.id, img);

      if (furn.lightConfig && furn.lightConfig.enabled) {
        const tint = hexToNumber(furn.lightConfig.colorHex, 0xffbf5e);
        const baseScale = Math.max(1.1, furn.lightConfig.radiusTiles * 0.32);
        const glow = this.add
          .image(Math.round(iso.x), Math.round(iso.y - 16), 'warm_glow')
          .setOrigin(0.5, 0.5)
          .setTint(tint)
          .setBlendMode(Phaser.BlendModes.ADD)
          .setScale(baseScale)
          .setAlpha(0.35)
          .setDepth(computeGroundDepth(cx, cy, 1.5));
        this.lightGlows.set(furn.id, { img: glow, baseScale });
      }
    }
  }

  private clearVisuals(): void {
    this.roomGraphics?.destroy();
    this.roomGraphics = null;
    this.overlayGraphics?.destroy();
    this.overlayGraphics = null;
    for (const img of this.furnitureSprites.values()) img.destroy();
    this.furnitureSprites.clear();
    for (const g of this.lightGlows.values()) g.img.destroy();
    this.lightGlows.clear();
  }

  private pointerToInteriorTile(pointer: Phaser.Input.Pointer): { tileX: number; tileY: number } {
    const wp = this.cameras.main.getWorldPoint(pointer.x, pointer.y);
    return isoToTile(wp.x, wp.y);
  }

  private findNearestFurnitureAtPoint(
    bld: PlacedBuildingState,
    tx: number,
    ty: number,
    maxDist: number
  ): { furniture: PlacedFurnitureState; tileX: number; tileY: number; dist: number } | null {
    let best: { furniture: PlacedFurnitureState; tileX: number; tileY: number; dist: number } | null = null;
    for (const furn of bld.interior.furniture) {
      const def = getFurnitureDef(furn.furnitureId);
      const gx = Math.floor(furn.tileX);
      const gy = Math.floor(furn.tileY);
      const odd = furn.rotation === 1 || furn.rotation === 3;
      const fw = def ? (odd ? def.sizeH : def.sizeW) : 1;
      const fh = def ? (odd ? def.sizeW : def.sizeH) : 1;
      const cx = gx + fw * 0.5;
      const cy = gy + fh * 0.5;
      const d = Math.hypot(tx - cx, ty - cy);
      if (d <= maxDist && (!best || d < best.dist)) {
        best = { furniture: furn, tileX: cx, tileY: cy, dist: d };
      }
    }
    return best;
  }

  public startSleepInBed(furn: PlacedFurnitureState): boolean {
    if (this.sleepSession) return false;
    if (!this.eight.clock.canSleep()) {
      audioManager.play('blocked');
      this.bridge.onToast('Sleep is only allowed between 8:00 PM and 6:00 AM', 'warn');
      return false;
    }

    const targetTotalGameMin = this.eight.clock.getWakeTargetTotalGameMinutes();
    const remainingGameMin = Math.max(1, targetTotalGameMin - this.eight.clock.totalGameMinutes);
    const rateGameMinPerSec = remainingGameMin / BALANCE_CONFIG.CLOCK.SLEEP_DURATION_SEC;

    this.eight.cancelPlacement(true);
    this.playerX = clamp(furn.tileX, 0.6, (this.getBuilding()?.interior.width ?? 6) - 0.6);
    this.playerY = clamp(furn.tileY, 0.6, (this.getBuilding()?.interior.height ?? 6) - 0.6);
    audioManager.play('sleep_start');

    this.sleepSession = {
      furnitureId: furn.id,
      bedX: furn.tileX,
      bedY: furn.tileY,
      targetTotalGameMin,
      rateGameMinPerSec,
      phase: 'advancing',
      holdRemainingSec: BALANCE_CONFIG.CLOCK.SLEEP_WAKE_HOLD_SEC,
      recoveryApplied: false,
      uiSyncAccum: 0,
    };

    const snap = this.eight.clock.getSnapshot();
    this.bridge.onSleepFade({
      active: true,
      phase: 'fading_in',
      label: `Sleeping Indoors · Day ${snap.day} · ${snap.formattedTime}`,
    });
    this.emitInteriorHud();
    return true;
  }

  public triggerPrimaryInteract(): void {
    if (this.eight.isPausedOrModalBlocked() || this.sleepSession) return;
    if (this.eight.placementEngine.state) {
      this.eight.confirmPlacement();
      return;
    }
    this.refreshInteractionTarget();
    if (!this.currentTarget) return;

    if (this.currentTarget.kind === 'exit_door') {
      this.eight.exitInterior();
      return;
    }
    this.executeFurnitureInteraction(this.currentTarget.furniture);
  }

  private executeFurnitureInteraction(furn: PlacedFurnitureState): void {
    const def = getFurnitureDef(furn.furnitureId);
    const fnKind = def?.fnKind ?? 'decor';
    this.playerFacing = directionToward(this.playerX, this.playerY, furn.tileX, furn.tileY, this.playerFacing);

    if (fnKind === 'sleep') {
      this.startSleepInBed(furn);
    } else if (fnKind === 'storage') {
      this.eight.openInteriorFurnitureStorage(this.buildingId, furn.id);
    } else if (fnKind === 'tool_rack') {
      this.eight.openInteriorToolRack(this.buildingId, furn.id);
    } else if (fnKind === 'craft') {
      this.eight.openInteriorCraftingStation();
    } else if (fnKind === 'seat') {
      const stam = def?.restBonusStamina ?? 12;
      this.eight.survival.state.stamina = Math.min(100, this.eight.survival.state.stamina + stam);
      audioManager.play('pickup', 0.7);
      this.bridge.onToast(`Rested on ${def?.name ?? 'Seat'} (+${stam} Stamina)`, 'gain');
      this.eight.markSaveDirty();
      this.emitInteriorHud();
    } else if (fnKind === 'light') {
      this.eight.openLightCustomizer({
        scope: 'interior',
        buildingId: this.buildingId,
        targetId: furn.id,
        label: def?.name ?? 'Light',
        config: furn.lightConfig ?? getDefaultLightConfigForId(furn.furnitureId),
      });
    } else {
      this.bridge.onToast(`${def?.name ?? furn.furnitureId} — Press Pick Up or Furnish to rearrange`, 'info');
    }
  }

  public update(_time: number, deltaMs: number): void {
    const bld = this.getBuilding();
    if (!bld) {
      this.eight.exitInterior();
      return;
    }

    const rawDt = Math.min(0.1, Math.max(0, deltaMs / 1000));
    this.glowTime += rawDt;

    const activeEl = typeof document !== 'undefined' ? document.activeElement : null;
    const isTyping =
      activeEl !== null &&
      (activeEl.tagName === 'INPUT' || activeEl.tagName === 'TEXTAREA');

    if (!isTyping && this.keys && !this.sleepSession) {
      if (Phaser.Input.Keyboard.JustDown(this.keys.ESC)) {
        if (this.eight.placementEngine.state) {
          this.eight.cancelPlacement();
        } else {
          this.bridge.onToggleModal('pause');
        }
      } else if (Phaser.Input.Keyboard.JustDown(this.keys.P)) {
        this.bridge.onToggleModal('pause');
      } else if (Phaser.Input.Keyboard.JustDown(this.keys.B)) {
        this.bridge.onToggleModal('build');
      } else if (Phaser.Input.Keyboard.JustDown(this.keys.I)) {
        this.bridge.onToggleModal('inventory');
      } else if (Phaser.Input.Keyboard.JustDown(this.keys.C)) {
        this.bridge.onToggleModal('craft');
      } else if (Phaser.Input.Keyboard.JustDown(this.keys.M)) {
        this.bridge.onToggleModal('map');
      } else if (Phaser.Input.Keyboard.JustDown(this.keys.R)) {
        this.eight.rotatePlacement();
      }
    }

    // Advance sleep or normal sheltered simulation on EightScene
    if (this.sleepSession) {
      const sess = this.sleepSession;
      if (sess.phase === 'advancing') {
        const reached = this.eight.clock.stepTowardTotalMinutes(
          sess.targetTotalGameMin,
          sess.rateGameMinPerSec * rawDt
        );
        sess.uiSyncAccum += rawDt;
        if (reached) {
          sess.phase = 'holding';
          sess.holdRemainingSec = BALANCE_CONFIG.CLOCK.SLEEP_WAKE_HOLD_SEC;
          if (!sess.recoveryApplied) {
            sess.recoveryApplied = true;
            this.eight.survival.applySleepRecovery();
            audioManager.play('wake_up');
          }
          this.bridge.onSleepFade({
            active: true,
            phase: 'fading_out',
            label: `Day ${this.eight.clock.day} · 6:00 AM`,
          });
        } else if (sess.uiSyncAccum >= 0.07) {
          sess.uiSyncAccum = 0;
          const snap = this.eight.clock.getSnapshot();
          this.bridge.onSleepFade({
            active: true,
            phase: 'holding',
            label: `Sleeping Indoors · Day ${snap.day} · ${snap.formattedTime}`,
          });
        }
      } else {
        sess.holdRemainingSec -= rawDt;
        if (sess.holdRemainingSec <= 0) {
          const bx = sess.bedX;
          const by = sess.bedY;
          this.sleepSession = null;
          this.playerY = clamp(by + 0.9, 0.6, bld.interior.height - 0.6);
          this.playerX = clamp(bx, 0.6, bld.interior.width - 0.6);
          this.bridge.onSleepFade({ active: false, phase: 'idle', label: '' });
          this.bridge.onToast('Woke rested indoors at 6:00 AM!', 'gain');
          this.eight.triggerManualSave();
        }
      }
    } else if (!this.eight.isPausedState()) {
      this.eight.stepSimulationFromInterior(rawDt);
    }

    if (this.eight.isPausedState()) {
      this.renderInteriorLighting();
      return;
    }

    // Handle movement inside room bounds + furniture collision
    let ix = 0;
    let iy = 0;
    let wantsRun = this.bridge.input.runHeld || this.bridge.input.runToggle;
    const canControl = !this.eight.isPausedOrModalBlocked() && !this.sleepSession && !this.eight.survival.state.isDead;

    if (canControl) {
      if (!isTyping && this.cursors && this.keys) {
        if (this.cursors.left.isDown || this.keys.A.isDown) ix -= 1;
        if (this.cursors.right.isDown || this.keys.D.isDown) ix += 1;
        if (this.cursors.up.isDown || this.keys.W.isDown) iy -= 1;
        if (this.cursors.down.isDown || this.keys.S.isDown) iy += 1;
        if (this.keys.SHIFT.isDown) wantsRun = true;
        if (Phaser.Input.Keyboard.JustDown(this.keys.E)) {
          this.triggerPrimaryInteract();
        }
      }
      if (this.bridge.input.joyActive) {
        ix = this.bridge.input.joyX;
        iy = this.bridge.input.joyY;
      }
      if (this.bridge.input.interactQueued) {
        this.bridge.input.interactQueued = false;
        this.triggerPrimaryInteract();
      }
    } else {
      this.bridge.input.jumpQueued = false;
      this.bridge.input.interactQueued = false;
    }

    this.stepInteriorMovement(bld, ix, iy, wantsRun, rawDt);

    // Sync light glow pulses & placement overlay
    for (const g of this.lightGlows.values()) {
      g.img.setScale(g.baseScale + Math.sin(this.glowTime * 4.2) * 0.08);
    }
    this.syncPlayerVisuals();
    this.refreshInteractionTarget();
    this.syncTargetReticle();
    this.syncPlacementVisuals(bld);

    // Smooth camera
    const cam = this.cameras.main;
    const sp = tileToIso(this.playerX, this.playerY);
    const followT = 1 - Math.exp(-10 * Math.min(0.05, rawDt));
    this.cameraTarget.x += (sp.x - this.cameraTarget.x) * followT;
    this.cameraTarget.y += (sp.y - 18 - this.cameraTarget.y) * followT;
    cam.centerOn(Math.round(this.cameraTarget.x), Math.round(this.cameraTarget.y));
    if (Math.abs(cam.zoom - this.targetZoom) > 0.002) {
      cam.setZoom(cam.zoom + (this.targetZoom - cam.zoom) * (1 - Math.exp(-12 * rawDt)));
    }

    this.renderInteriorLighting();

    this.hudTimer += rawDt;
    if (this.hudTimer >= 0.16) {
      this.hudTimer = 0;
      this.emitInteriorHud();
    }
  }

  private stepInteriorMovement(
    bld: PlacedBuildingState,
    inputX: number,
    inputY: number,
    wantsRun: boolean,
    dt: number
  ): void {
    const mag = Math.hypot(inputX, inputY);
    if (mag < 0.05) {
      this.isMoving = false;
      this.isRunning = false;
      return;
    }
    const nx = inputX / mag;
    const ny = inputY / mag;
    // Project screen directional input to 2:1 isometric tile space (same feel as EightScene!)
    const tx = nx * 0.5 + ny;
    const ty = ny - nx * 0.5;
    const tMag = Math.hypot(tx, ty) || 1;
    const dx = tx / tMag;
    const dy = ty / tMag;

    if (Math.abs(nx) >= Math.abs(ny) * 1.1) {
      this.playerFacing = nx < 0 ? 'left' : 'right';
    } else {
      this.playerFacing = ny < 0 ? 'up' : 'down';
    }

    const canRun = wantsRun && this.eight.survival.canRun();
    this.isRunning = canRun;
    const speed =
      BALANCE_CONFIG.MOVEMENT.BASE_WALK_SPEED *
      (canRun ? BALANCE_CONFIG.MOVEMENT.RUN_SPEED_MULT : 1.0) *
      this.eight.spellEffects.getSpeedMultiplier();

    const margin = 0.42;
    let nextX = clamp(this.playerX + dx * speed * dt, margin, bld.interior.width - margin);
    let nextY = clamp(this.playerY + dy * speed * dt, margin, bld.interior.height - margin);

    const pRad = WORLD_CONFIG.PLAYER.collisionRadius * 0.85;
    for (const furn of bld.interior.furniture) {
      const def = getFurnitureDef(furn.furnitureId);
      if (def && !def.blocksMovement) continue;
      const gx = Math.floor(furn.tileX);
      const gy = Math.floor(furn.tileY);
      const odd = furn.rotation === 1 || furn.rotation === 3;
      const fw = def ? (odd ? def.sizeH : def.sizeW) : 1;
      const fh = def ? (odd ? def.sizeW : def.sizeH) : 1;
      const minX = gx + 0.14;
      const maxX = gx + fw - 0.14;
      const minY = gy + 0.14;
      const maxY = gy + fh - 0.14;
      const clX = clamp(nextX, minX, maxX);
      const clY = clamp(nextY, minY, maxY);
      const ox = nextX - clX;
      const oy = nextY - clY;
      const dSq = ox * ox + oy * oy;
      if (dSq < pRad * pRad && dSq > 1e-6) {
        const d = Math.sqrt(dSq);
        const push = pRad - d;
        nextX = clamp(nextX + (ox / d) * push, margin, bld.interior.width - margin);
        nextY = clamp(nextY + (oy / d) * push, margin, bld.interior.height - margin);
      }
    }

    this.isMoving = Math.hypot(nextX - this.playerX, nextY - this.playerY) > 1e-4;
    this.playerX = nextX;
    this.playerY = nextY;

    if (this.isMoving && !this.eight.placementEngine.state?.active) {
      // keep snapped interior placement updated if moving without pointer
    } else if (this.isMoving) {
      const off = this.facingVector(this.playerFacing);
      this.eight.updateInteriorPlacementCoords(
        Math.floor(this.playerX + off.dx * 1.4),
        Math.floor(this.playerY + off.dy * 1.4)
      );
    }
  }

  private facingVector(dir: FacingDirection): { dx: number; dy: number } {
    switch (dir) {
      case 'right':
        return { dx: 0.707, dy: -0.707 };
      case 'left':
        return { dx: -0.707, dy: 0.707 };
      case 'up':
        return { dx: -0.707, dy: -0.707 };
      default:
        return { dx: 0.707, dy: 0.707 };
    }
  }

  private syncPlayerVisuals(): void {
    if (!this.playerSprite || !this.playerShadow) return;
    const sp = tileToIso(this.playerX, this.playerY);
    const rx = Math.round(sp.x);
    const ry = Math.round(sp.y);
    this.playerShadow
      .setPosition(rx + 4, ry + 2)
      .setAlpha(this.sleepSession ? 0 : 0.9)
      .setDepth(-50000 + computeGroundDepth(this.playerX, this.playerY) * 0.01);

    this.playerSprite
      .setPosition(rx, ry)
      .setDepth(computeGroundDepth(this.playerX, this.playerY, 0.25));

    const animState = this.sleepSession ? 'idle' : this.isMoving ? (this.isRunning ? 'run' : 'walk') : 'idle';
    const animKey = `player_none_${animState}_${this.playerFacing}`;
    const fallbackKey = `player_${animState}_${this.playerFacing}`;
    const chosen = this.anims.exists(animKey) ? animKey : fallbackKey;
    if (chosen !== this.lastAnimKey && this.anims.exists(chosen)) {
      this.lastAnimKey = chosen;
      this.playerSprite.play(chosen, true);
    }
  }

  private refreshInteractionTarget(): void {
    const bld = this.getBuilding();
    if (!bld) {
      this.currentTarget = null;
      return;
    }
    const doorDist = Math.hypot(this.exitPadX - this.playerX, this.exitPadY - this.playerY);
    const furnHit = this.findNearestFurnitureAtPoint(bld, this.playerX, this.playerY, 1.95);

    if (furnHit && (!doorDist || furnHit.dist < doorDist + 0.15)) {
      const def = getFurnitureDef(furnHit.furniture.furnitureId);
      const fnKind = def?.fnKind ?? 'decor';
      const subMap: Record<string, string> = {
        sleep: 'Sleep 8PM–6AM',
        storage: `${def?.storageSlots ?? 16} slots`,
        tool_rack: 'Swap tools & gear',
        craft: 'Workbench recipes',
        seat: `+${def?.restBonusStamina ?? 12} stamina`,
        light: 'Customize glow & FX',
        decor: 'Interior decor',
      };
      this.currentTarget = {
        kind: 'furniture',
        furniture: furnHit.furniture,
        fnKind,
        tileX: furnHit.tileX,
        tileY: furnHit.tileY,
        dist: furnHit.dist,
        label: def?.name ?? furnHit.furniture.furnitureId,
        sublabel: subMap[fnKind] ?? 'Use',
      };
      return;
    }

    if (doorDist <= 1.85) {
      this.currentTarget = {
        kind: 'exit_door',
        tileX: this.exitPadX,
        tileY: this.exitPadY,
        dist: doorDist,
        label: 'Exit Building',
        sublabel: 'Return outside',
      };
      return;
    }

    this.currentTarget = null;
  }

  private syncTargetReticle(): void {
    if (!this.targetReticle) return;
    if (!this.currentTarget || this.eight.placementEngine.state || this.sleepSession) {
      this.targetReticle.setVisible(false);
      return;
    }
    const sp = tileToIso(this.currentTarget.tileX, this.currentTarget.tileY);
    this.targetReticle
      .setPosition(Math.round(sp.x), Math.round(sp.y))
      .setScale(0.95 + Math.sin(this.glowTime * 5) * 0.05)
      .setDepth(-38000 + computeGroundDepth(this.currentTarget.tileX, this.currentTarget.tileY) * 0.01)
      .setVisible(true);
  }

  private syncPlacementVisuals(bld: PlacedBuildingState): void {
    const pe = this.eight.placementEngine;
    if (!this.overlayGraphics || !this.placementGhost) return;
    if (!pe.state) {
      this.overlayGraphics.clear();
      this.placementGhost.setVisible(false);
      return;
    }
    pe.evaluateInterior({
      building: bld,
      exitPadTileX: this.exitPadX,
      exitPadTileY: this.exitPadY,
    });
    pe.drawFootprintOverlay(this.overlayGraphics, 0);

    const st = pe.state;
    const cx = st.tileX + st.footprintW * 0.5;
    const cy = st.tileY + st.footprintH * 0.5;
    const sp = tileToIso(cx, cy);
    let texKey = 'target_reticle';
    if (st.category === 'tile') {
      texKey = ensureDropTexture(this, st.targetId);
    } else if (getFurnitureDef(st.targetId)) {
      texKey = ensureFurnitureTexture(this, st.targetId, st.rotation);
    } else {
      const ws = getItemDef(st.targetId)?.workstationKind;
      if (ws) texKey = ensureV5WorkstationTexture(this, ws, st.targetId, false);
    }

    this.placementGhost
      .setTexture(texKey)
      .setPosition(Math.round(sp.x), Math.round(sp.y))
      .setOrigin(0.5, st.category === 'tile' ? 0.5 : 23 / 30)
      .setScale(st.category === 'tile' ? 0.85 : 1)
      .setTint(st.valid ? 0x80ff9e : 0xff6b6b)
      .setAlpha(st.valid ? 0.86 : 0.72)
      .setDepth(computeGroundDepth(cx, cy, 4))
      .setVisible(true);
  }

  private renderInteriorLighting(): void {
    if (!this.dayNight) return;
    const bld = this.getBuilding();
    const cam = this.cameras.main;
    const z = cam.zoom || 1;
    const w = cam.width;
    const h = cam.height;

    const lights: LightSourceScreen[] = [];
    const pIso = tileToIso(this.playerX, this.playerY);
    const playerCfg: MagicalLightConfig = {
      colorHex: '#ffe3ad',
      radiusTiles: 4.5,
      brightness: 0.72,
      animation: 'static',
      enabled: true,
    };
    appendViewportLight(lights, pIso.x, pIso.y - 20, cam.scrollX, cam.scrollY, z, w, h, playerCfg, this.glowTime, 0, 42);

    if (bld) {
      for (let i = 0; i < bld.interior.furniture.length; i++) {
        const furn = bld.interior.furniture[i];
        const cfg = furn.lightConfig;
        if (!cfg || !cfg.enabled) continue;
        const iso = tileToIso(furn.tileX, furn.tileY);
        appendViewportLight(
          lights,
          iso.x,
          iso.y - 16,
          cam.scrollX,
          cam.scrollY,
          z,
          w,
          h,
          cfg,
          this.glowTime,
          i * 1.7,
          44
        );
      }
    }

    const clockDarkness = this.eight.clock.sampleLighting(0, 0, 0).darkness;
    const interiorSample = {
      r: 12,
      g: 14,
      b: 24,
      alpha: 0.3 + clockDarkness * 0.28,
      darkness: 0.45 + clockDarkness * 0.35,
      isNight: clockDarkness > 0.3,
      phase: 'Midday' as const,
      tempOffset: 10,
    };
    this.dayNight.render(interiorSample, lights, cam, null, null);
  }

  public emitInteriorHud(): void {
    const t = this.currentTarget;
    const targetSummary: TargetSummary | null = t
      ? {
          kind: t.kind === 'exit_door' ? 'building' : 'workstation',
          label: t.label,
          sublabel: t.sublabel,
        }
      : null;
    this.eight.emitInteriorHudSnapshot(this.buildingId, targetSummary, t?.kind === 'furniture' ? t.furniture.id : null);
  }
}
