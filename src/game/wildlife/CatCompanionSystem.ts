import Phaser from 'phaser';
import { computeGroundDepth, tileToScreen } from '../math/Isometric';
import type { SoundEffectId } from '../systems/AudioManager';
import { WorldStateManager } from '../systems/WorldStateManager';
import { TileFlag, WaterType, WorldData } from '../world/types';
import { AnimalFrameName, getCatTextureKey } from './AnimalSpriteBuilder';

export interface CatCompanionSavePayload {
  tx: number;
  ty: number;
  bonded: boolean;
  affectionCount: number;
  lastPetGameMin: number;
  hidden?: boolean;
}

interface FloatingHeart {
  sprite: Phaser.GameObjects.Image;
  active: boolean;
  age: number;
  lifetime: number;
  wx: number;
  wy: number;
  vx: number;
  vy: number;
}

interface CatAudioPlayer {
  play(id: SoundEffectId, intensity?: number): void;
}

/**
 * Special Immortal Cat Companion.
 * - Spawns once near the starting trail clearing.
 * - Exclusive petting interaction (the ONLY animal in the world that can be petted).
 * - Bonds on first pet and follows the player everywhere (teleporting safely behind
 *   if separated across water/cliffs/long sprints).
 * - Completely immortal (immune to lava, water, hunger, cold, heat, storms).
 */
export class CatCompanionSystem {
  private readonly world: WorldData;
  private readonly worldState: WorldStateManager;
  private readonly audio: CatAudioPlayer;

  public tx: number;
  public ty: number;
  public elevTier: number;
  public bonded: boolean;
  public affectionCount: number;
  public lastPetGameMin: number;
  public hidden: boolean;

  private facingRight = true;
  private happyTimer = 0;
  private sitIdleTimer = 0;
  private animTimer = 0;
  private frameKey: AnimalFrameName | 'happy' = 'idle';
  private wanderTarget: { x: number; y: number } | null = null;
  private wanderCooldown = 2.0;

  private readonly sprite: Phaser.GameObjects.Image;
  private readonly shadow: Phaser.GameObjects.Image;
  private readonly hearts: FloatingHeart[] = [];
  private heartCursor = 0;

  constructor(
    scene: Phaser.Scene,
    world: WorldData,
    worldState: WorldStateManager,
    audio: CatAudioPlayer,
    saved?: CatCompanionSavePayload
  ) {
    this.world = world;
    this.worldState = worldState;
    this.audio = audio;

    if (saved && Number.isFinite(saved.tx) && Number.isFinite(saved.ty)) {
      this.tx = Math.max(2, Math.min(world.size - 3, saved.tx));
      this.ty = Math.max(2, Math.min(world.size - 3, saved.ty));
      this.bonded = Boolean(saved.bonded);
      this.affectionCount = Math.max(0, Math.floor(saved.affectionCount ?? 0));
      this.lastPetGameMin = Number.isFinite(saved.lastPetGameMin) ? saved.lastPetGameMin : -1000;
      this.hidden = Boolean(saved.hidden);
    } else {
      const spot = this.findSafeTileNear(world.spawn.tileX + 2.4, world.spawn.tileY + 1.8);
      this.tx = spot.x;
      this.ty = spot.y;
      this.bonded = false;
      this.affectionCount = 0;
      this.lastPetGameMin = -1000;
      this.hidden = false;
    }

    const idx = Math.floor(this.ty) * world.size + Math.floor(this.tx);
    this.elevTier =
      world.elevTier[idx] ??
      world.elevTier[Math.floor(world.spawn.tileY) * world.size + Math.floor(world.spawn.tileX)];

    this.shadow = scene.add
      .image(0, 0, 'shadow_small')
      .setOrigin(0.5, 0.5)
      .setScale(0.7)
      .setAlpha(0.36)
      .setVisible(!this.hidden);

    this.sprite = scene.add
      .image(0, 0, getCatTextureKey('idle'))
      .setOrigin(0.5, 0.88)
      .setVisible(!this.hidden);

    for (let i = 0; i < 6; i++) {
      const hs = scene.add
        .image(0, 0, 'fx_heart')
        .setOrigin(0.5, 0.5)
        .setVisible(false);
      this.hearts.push({
        sprite: hs,
        active: false,
        age: 0,
        lifetime: 1.0,
        wx: 0,
        wy: 0,
        vx: 0,
        vy: 0,
      });
    }

    this.syncVisualPosition();
  }

  private isSafeGroundTile(gx: number, gy: number): boolean {
    if (gx < 2 || gy < 2 || gx >= this.world.size - 2 || gy >= this.world.size - 2) return false;
    const idx = gy * this.world.size + gx;
    if (this.world.waterType[idx] !== WaterType.None) return false;
    if ((this.world.tileFlags[idx] & TileFlag.Lava) !== 0) return false;
    if (this.worldState.isSolidObstacleAt(gx, gy)) return false;
    return true;
  }

  private findSafeTileNear(cx: number, cy: number): { x: number; y: number } {
    const bx = Math.round(cx);
    const by = Math.round(cy);
    if (this.isSafeGroundTile(bx, by)) {
      return { x: bx + 0.5, y: by + 0.5 };
    }
    for (let r = 1; r <= 6; r++) {
      for (let dy = -r; dy <= r; dy++) {
        for (let dx = -r; dx <= r; dx++) {
          if (Math.abs(dx) !== r && Math.abs(dy) !== r) continue;
          const gx = bx + dx;
          const gy = by + dy;
          if (this.isSafeGroundTile(gx, gy)) {
            return { x: gx + 0.5, y: gy + 0.5 };
          }
        }
      }
    }
    return { x: this.world.spawn.tileX + 0.5, y: this.world.spawn.tileY + 0.5 };
  }

  /**
   * Pet the cat companion! Only callable for this unique companion.
   * Returns a warm status message for HUD toast feedback.
   */
  public pet(currentGameMin: number): { newlyBonded: boolean; message: string } {
    const firstBond = !this.bonded;
    this.bonded = true;
    this.affectionCount += 1;
    this.lastPetGameMin = currentGameMin;
    this.happyTimer = 1.8;

    this.audio.play('pet_cat');
    this.spawnHeartBurst();

    if (firstBond) {
      return {
        newlyBonded: true,
        message: 'Cat bonded with you! Your companion will follow you everywhere.',
      };
    }
    const msgs = [
      'Your cat purrs contentedly ♥',
      'Soft purrs and gentle headbutts ♥',
      'Your cat leans warmly against your boots ♥',
    ];
    return {
      newlyBonded: false,
      message: msgs[this.affectionCount % msgs.length],
    };
  }

  private spawnHeartBurst(): void {
    const sp = tileToScreen(this.tx, this.ty, this.elevTier);
    const depth = computeGroundDepth(this.tx, this.ty, 1.8);
    for (let i = 0; i < 3; i++) {
      const h = this.hearts[this.heartCursor];
      this.heartCursor = (this.heartCursor + 1) % this.hearts.length;
      h.active = true;
      h.age = -i * 0.14;
      h.lifetime = 0.95;
      h.wx = sp.x + (i - 1) * 7;
      h.wy = sp.y - 22 - i * 3;
      h.vx = (i - 1) * 8;
      h.vy = -24;
      h.sprite
        .setPosition(Math.round(h.wx), Math.round(h.wy))
        .setScale(0.95)
        .setAlpha(0)
        .setDepth(depth)
        .setVisible(true);
    }
  }

  public snapToPlayerOnSleep(playerX: number, playerY: number): void {
    if (!this.bonded) return;
    const safe = this.findSafeTileNear(playerX - 1.3, playerY + 1.1);
    this.tx = safe.x;
    this.ty = safe.y;
    const idx = Math.floor(this.ty) * this.world.size + Math.floor(this.tx);
    this.elevTier = this.world.elevTier[idx] ?? this.elevTier;
    this.syncVisualPosition();
  }

  public update(
    dtSec: number,
    playerX: number,
    playerY: number,
    playerMoving: boolean,
    isNight: boolean
  ): void {
    if (dtSec <= 0) return;
    const clampedDt = Math.min(0.08, dtSec);
    this.animTimer += clampedDt;

    if (this.happyTimer > 0) {
      this.happyTimer = Math.max(0, this.happyTimer - clampedDt);
    }

    const dist = Math.hypot(playerX - this.tx, playerY - this.ty);
    let movingNow = false;

    if (this.bonded) {
      // Safe catch-up teleport if separated far across cliffs/water
      if (dist > 15.5) {
        const safe = this.findSafeTileNear(playerX - 1.5, playerY - 1.0);
        this.tx = safe.x;
        this.ty = safe.y;
        const idx = Math.floor(this.ty) * this.world.size + Math.floor(this.tx);
        this.elevTier = this.world.elevTier[idx] ?? this.elevTier;
      } else if (dist > 2.25) {
        this.sitIdleTimer = 0;
        const speed = dist > 5.5 ? 4.4 : dist > 3.4 ? 3.2 : 2.35;
        const dx = playerX - this.tx;
        const dy = playerY - this.ty;
        const nx = this.tx + (dx / dist) * speed * clampedDt;
        const ny = this.ty + (dy / dist) * speed * clampedDt;
        const ngx = Math.floor(nx);
        const ngy = Math.floor(ny);
        const nextIdx = ngy * this.world.size + ngx;

        if (
          this.isSafeGroundTile(ngx, ngy) &&
          Math.abs((this.world.elevTier[nextIdx] ?? this.elevTier) - this.elevTier) <= 1
        ) {
          const isoDx = nx - this.tx - (ny - this.ty);
          if (Math.abs(isoDx) > 0.004) this.facingRight = isoDx >= 0;
          this.tx = nx;
          this.ty = ny;
          this.elevTier = this.world.elevTier[nextIdx];
          movingNow = true;
        } else {
          // Try sliding along X or Y axis cleanly
          const altX = Math.floor(this.tx + (dx / dist) * speed * clampedDt);
          const altY = Math.floor(this.ty + (dy / dist) * speed * clampedDt);
          if (this.isSafeGroundTile(altX, Math.floor(this.ty))) {
            this.tx += (dx / dist) * speed * clampedDt;
            movingNow = true;
          } else if (this.isSafeGroundTile(Math.floor(this.tx), altY)) {
            this.ty += (dy / dist) * speed * clampedDt;
            movingNow = true;
          } else if (dist > 6.5) {
            const safe = this.findSafeTileNear(playerX - 1.5, playerY - 1.0);
            this.tx = safe.x;
            this.ty = safe.y;
            const sIdx = Math.floor(this.ty) * this.world.size + Math.floor(this.tx);
            this.elevTier = this.world.elevTier[sIdx] ?? this.elevTier;
          }
        }
      } else {
        if (!playerMoving) {
          this.sitIdleTimer += clampedDt;
        } else {
          this.sitIdleTimer = 0;
        }
        // Turn affectionately toward player when settled
        const isoLook = playerX - this.tx - (playerY - this.ty);
        if (Math.abs(isoLook) > 0.15) this.facingRight = isoLook >= 0;
      }
    } else {
      // Unbonded curious cat stays near starting trail
      this.wanderCooldown -= clampedDt;
      if (this.wanderCooldown <= 0 && !this.wanderTarget) {
        const ang = Math.random() * Math.PI * 2;
        const r = 1.2 + Math.random() * 2.2;
        const wx = this.world.spawn.tileX + Math.cos(ang) * r;
        const wy = this.world.spawn.tileY + Math.sin(ang) * r;
        if (this.isSafeGroundTile(Math.floor(wx), Math.floor(wy))) {
          this.wanderTarget = { x: wx, y: wy };
        }
        this.wanderCooldown = 3.0 + Math.random() * 3.5;
      }

      if (this.wanderTarget) {
        const dx = this.wanderTarget.x - this.tx;
        const dy = this.wanderTarget.y - this.ty;
        const d = Math.hypot(dx, dy);
        if (d < 0.25) {
          this.wanderTarget = null;
        } else {
          const step = 1.35 * clampedDt;
          const nx = this.tx + (dx / d) * step;
          const ny = this.ty + (dy / d) * step;
          const ngx = Math.floor(nx);
          const ngy = Math.floor(ny);
          if (this.isSafeGroundTile(ngx, ngy)) {
            const isoDx = nx - this.tx - (ny - this.ty);
            if (Math.abs(isoDx) > 0.004) this.facingRight = isoDx >= 0;
            this.tx = nx;
            this.ty = ny;
            this.elevTier = this.world.elevTier[ngy * this.world.size + ngx];
            movingNow = true;
          } else {
            this.wanderTarget = null;
          }
        }
      } else if (dist < 4.5) {
        const isoLook = playerX - this.tx - (playerY - this.ty);
        if (Math.abs(isoLook) > 0.1) this.facingRight = isoLook >= 0;
      }
    }

    // Select expression/animation frame
    let nextFrame: AnimalFrameName | 'happy' = 'idle';
    if (this.happyTimer > 0) {
      nextFrame = 'happy';
    } else if (movingNow) {
      nextFrame = Math.floor(this.animTimer * 7.5) % 2 === 0 ? 'move_a' : 'move_b';
    } else if ((this.sitIdleTimer > 4.5 && !playerMoving) || (isNight && !playerMoving && this.sitIdleTimer > 2.2)) {
      nextFrame = 'rest';
    }

    if (nextFrame !== this.frameKey) {
      this.frameKey = nextFrame;
      this.sprite.setTexture(getCatTextureKey(nextFrame));
    }

    this.syncVisualPosition();
    this.updateHearts(clampedDt);
  }

  public setHidden(hidden: boolean): void {
    this.hidden = hidden;
    this.sprite.setVisible(!hidden);
    this.shadow.setVisible(!hidden);
    if (hidden) {
      for (const h of this.hearts) {
        h.active = false;
        h.sprite.setVisible(false);
      }
    } else {
      this.syncVisualPosition();
    }
  }

  private syncVisualPosition(): void {
    this.sprite.setVisible(!this.hidden);
    this.shadow.setVisible(!this.hidden);
    if (this.hidden) return;
    const sp = tileToScreen(this.tx, this.ty, this.elevTier);
    const bounce = this.happyTimer > 0 ? Math.abs(Math.sin(this.animTimer * 9)) * 3 : 0;
    const nextDepth = computeGroundDepth(this.tx, this.ty, 0.22);
    this.sprite
      .setPosition(Math.round(sp.x), Math.round(sp.y - bounce))
      .setFlipX(!this.facingRight);
    if (Math.abs(this.sprite.depth - nextDepth) > 0.08) {
      this.sprite.setDepth(nextDepth);
    }
    const nextShDepth = -50000 + computeGroundDepth(this.tx, this.ty) * 0.01;
    this.shadow.setPosition(Math.round(sp.x), Math.round(sp.y + 1));
    if (Math.abs(this.shadow.depth - nextShDepth) > 0.08) {
      this.shadow.setDepth(nextShDepth);
    }
  }

  private updateHearts(dtSec: number): void {
    if (this.hidden) return;
    for (let i = 0; i < this.hearts.length; i++) {
      const h = this.hearts[i];
      if (!h.active) continue;
      h.age += dtSec;
      if (h.age < 0) continue;
      if (h.age >= h.lifetime) {
        h.active = false;
        h.sprite.setVisible(false);
        continue;
      }
      h.wx += h.vx * dtSec;
      h.wy += h.vy * dtSec;
      const t = h.age / h.lifetime;
      h.sprite
        .setPosition(Math.round(h.wx), Math.round(h.wy))
        .setAlpha(Math.sin(t * Math.PI))
        .setVisible(true);
    }
  }

  public serialize(): CatCompanionSavePayload {
    return {
      tx: Number(this.tx.toFixed(2)),
      ty: Number(this.ty.toFixed(2)),
      bonded: this.bonded,
      affectionCount: this.affectionCount,
      lastPetGameMin: this.lastPetGameMin,
      hidden: this.hidden,
    };
  }

  public destroy(): void {
    this.sprite.destroy();
    this.shadow.destroy();
    for (const h of this.hearts) h.sprite.destroy();
    this.hearts.length = 0;
  }
}
