import { PlayerAnimState } from '../assets/PlayerSpriteBuilder';
import { BALANCE_CONFIG } from '../config/balanceConfig';
import { WORLD_CONFIG } from '../config/worldConfig';
import { WorkstationKind } from '../data/ItemRegistry';
import { getBuildingDef, getRotatedBuildingMetrics, type PlacedBuildingState } from '../buildings/BuildingCatalog';
import { getFurnitureDef } from '../buildings/FurnitureCatalog';
import type { TreasureChestState } from '../loot/TreasureLootSystem';
import { screenInputToIsoTileDir } from '../math/Isometric';
import { clamp } from '../math/Noise';
import { SurvivalSystem } from '../systems/SurvivalSystem';
import { PlacedObject } from '../systems/WorldStateManager';
import { getTileBiomeClimate } from '../world/BiomeClassifier';
import {
  BiomeId,
  TileFlag,
  VegetationInstance,
  WaterDepth,
  WorldData,
} from '../world/types';
import { SurfaceType } from './EffectsSystem';

export type FacingDirection = 'down' | 'up' | 'left' | 'right';

export type TimedActionKind =
  | 'chop'
  | 'mine'
  | 'gather'
  | 'eat'
  | 'drink'
  | 'craft'
  | 'interact';

export const WORKSTATION_COLLISION_RADIUS: Record<WorkstationKind, number> = {
  campfire: 0.36,
  crafting_table: 0.42,
  storage_chest: 0.38,
  bed: 0.46,
  furnace: 0.44,
  seed_processor: 0.4,
  water_converter: 0.4,
  material_processor: 0.42,
  spell_maker: 0.42,
  respawn_shrine: 0.42,
  sprinkler: 0.2,
  lantern: 0.22,
  fence: 0.3,
  gate: 0.36,
  decor: 0.34,
};

export interface PlayerState {
  tileX: number;
  tileY: number;
  /** Smoothly interpolated elevation tier for graceful terrace stepping */
  visualElevTier: number;
  facing: FacingDirection;
  animState: PlayerAnimState;
  isMoving: boolean;
  isRunning: boolean;
  isJumping: boolean;
  jumpHeightPx: number;
  inShallowWater: boolean;
  isSwimming: boolean;
  isSleeping: boolean;
  isBusyAction: boolean;
  activeActionKind: TimedActionKind | null;
  activeActionProgress: number; // 0..1
  surface: SurfaceType;
}

export interface PlayerUpdateHooks {
  getNearbyProps: (tileX: number, tileY: number) => VegetationInstance[];
  getEffectivePropRadius: (prop: VegetationInstance) => number;
  getPlacedObjects: () => Iterable<PlacedObject>;
  getFenceConnectionMask?: (gx: number, gy: number) => number;
  getPlacedBuildings?: () => Iterable<PlacedBuildingState>;
  getTreasureChests?: () => Iterable<TreasureChestState>;
  getPlacedTileSpeedMult?: (gx: number, gy: number) => number;
  speedBoostMultiplier?: number;
  survival: SurvivalSystem;
  onStep?: (surface: SurfaceType, isRunning: boolean, parity: number) => void;
  onSwimStroke?: (tileX: number, tileY: number, elevTier: number) => void;
  onJump?: (surface: SurfaceType) => void;
  onLand?: (surface: SurfaceType) => void;
  onWaterEnter?: (tileX: number, tileY: number, elevTier: number) => void;
  onWaterExit?: (tileX: number, tileY: number, elevTier: number) => void;
  onBlockedFeedback?: (reason: string) => void;
}

interface ActiveTimedAction {
  kind: TimedActionKind;
  elapsed: number;
  duration: number;
  impactFrac: number;
  impactFired: boolean;
  onImpact?: () => void;
  onComplete?: () => void;
}

const MV = BALANCE_CONFIG.MOVEMENT;

/**
 * Decoupled V2 player movement, swimming, jumping, biome-speed, collision,
 * and synchronized action state machine (independent of Phaser sprite objects).
 */
export class PlayerController {
  public readonly state: PlayerState;
  private world: WorldData;

  private activeAction: ActiveTimedAction | null = null;
  private jumpTimer = 0;
  private landTimer = 0;
  private waterTransTimer = 0;
  private waterTransState: 'enter_water' | 'exit_water' | null = null;

  private stepAccum = 0;
  private stepParity = 0;
  private swimStrokeTimer = 0;
  private lastBlockedFeedbackAt = 0;

  constructor(world: WorldData, startX?: number, startY?: number, startFacing?: FacingDirection) {
    this.world = world;
    const valid = this.validatePosition(
      startX ?? world.spawn.tileX,
      startY ?? world.spawn.tileY
    );
    const tier = this.sampleTier(valid.tileX, valid.tileY);
    const wd = this.sampleWaterDepth(valid.tileX, valid.tileY);
    this.state = {
      tileX: valid.tileX,
      tileY: valid.tileY,
      visualElevTier: tier,
      facing: startFacing ?? 'down',
      animState: 'idle',
      isMoving: false,
      isRunning: false,
      isJumping: false,
      jumpHeightPx: 0,
      inShallowWater: wd === WaterDepth.Shallow,
      isSwimming: wd >= WaterDepth.Medium,
      isSleeping: false,
      isBusyAction: false,
      activeActionKind: null,
      activeActionProgress: 0,
      surface: this.sampleSurface(valid.tileX, valid.tileY),
    };
  }

  public resetWorld(
    world: WorldData,
    startX?: number,
    startY?: number,
    startFacing?: FacingDirection
  ): void {
    this.world = world;
    this.cancelAction();
    this.jumpTimer = 0;
    this.landTimer = 0;
    this.waterTransTimer = 0;
    this.waterTransState = null;
    this.stepAccum = 0;
    this.swimStrokeTimer = 0;

    const valid = this.validatePosition(
      startX ?? world.spawn.tileX,
      startY ?? world.spawn.tileY
    );
    const wd = this.sampleWaterDepth(valid.tileX, valid.tileY);
    this.state.tileX = valid.tileX;
    this.state.tileY = valid.tileY;
    this.state.visualElevTier = this.sampleTier(valid.tileX, valid.tileY);
    this.state.facing = startFacing ?? 'down';
    this.state.animState = 'idle';
    this.state.isMoving = false;
    this.state.isRunning = false;
    this.state.isJumping = false;
    this.state.jumpHeightPx = 0;
    this.state.inShallowWater = wd === WaterDepth.Shallow;
    this.state.isSwimming = wd >= WaterDepth.Medium;
    this.state.isSleeping = false;
    this.state.isBusyAction = false;
    this.state.activeActionKind = null;
    this.state.activeActionProgress = 0;
    this.state.surface = this.sampleSurface(valid.tileX, valid.tileY);
  }

  public teleportSafe(tileX: number, tileY: number, facing: FacingDirection = 'down'): void {
    this.cancelAction();
    this.jumpTimer = 0;
    this.landTimer = 0;
    this.waterTransTimer = 0;
    this.waterTransState = null;
    const valid = this.validatePosition(tileX, tileY);
    const wd = this.sampleWaterDepth(valid.tileX, valid.tileY);
    this.state.tileX = valid.tileX;
    this.state.tileY = valid.tileY;
    this.state.visualElevTier = this.sampleTier(valid.tileX, valid.tileY);
    this.state.facing = facing;
    this.state.isJumping = false;
    this.state.jumpHeightPx = 0;
    this.state.inShallowWater = wd === WaterDepth.Shallow;
    this.state.isSwimming = false;
    this.state.isSleeping = false;
    this.state.surface = this.sampleSurface(valid.tileX, valid.tileY);
    this.state.animState = 'idle';
  }

  public setSleeping(sleeping: boolean, bedTileX?: number, bedTileY?: number): void {
    this.state.isSleeping = sleeping;
    if (sleeping) {
      this.cancelAction();
      this.state.isMoving = false;
      this.state.isRunning = false;
      this.state.isJumping = false;
      this.state.jumpHeightPx = 0;
      if (bedTileX !== undefined && bedTileY !== undefined) {
        this.state.tileX = bedTileX;
        this.state.tileY = bedTileY;
        this.state.visualElevTier = this.sampleTier(bedTileX, bedTileY) + 0.35;
      }
      this.state.facing = 'down';
      this.state.animState = 'sleep';
    } else {
      this.state.animState = 'idle';
    }
  }

  /**
   * Locate a safe, unobstructed walkable tile immediately adjacent to an anchor (e.g. a Bed on wake-up).
   */
  public findAdjacentSafeTile(
    anchorTileX: number,
    anchorTileY: number,
    hooks: Pick<PlayerUpdateHooks, 'getNearbyProps' | 'getEffectivePropRadius' | 'getPlacedObjects'>
  ): { tileX: number; tileY: number } {
    const anchorTier = this.sampleTier(anchorTileX, anchorTileY);
    const radius = WORLD_CONFIG.PLAYER.collisionRadius;
    const margin = WORLD_CONFIG.PLAYER.worldEdgeMargin;
    const candidates: ReadonlyArray<readonly [number, number]> = [
      [0, 1.05],
      [1.05, 0],
      [-1.05, 0],
      [0.85, 0.85],
      [-0.85, 0.85],
      [0.85, -0.85],
      [-0.85, -0.85],
      [0, -1.05],
      [0, 1.5],
      [1.5, 0],
      [-1.5, 0],
      [0, -1.5],
    ];

    const isFree = (cx: number, cy: number, maxWaterDepth: WaterDepth): boolean => {
      if (cx < margin || cy < margin || cx > this.world.size - margin || cy > this.world.size - margin) {
        return false;
      }
      if (this.sampleWaterDepth(cx, cy) > maxWaterDepth) return false;
      if (this.isOnLava(cx, cy)) return false;
      if (Math.abs(this.sampleTier(cx, cy) - anchorTier) > 1) return false;
      const props = hooks.getNearbyProps(cx, cy);
      for (let i = 0; i < props.length; i++) {
        const pr = hooks.getEffectivePropRadius(props[i]);
        if (pr <= 0) continue;
        if (Math.hypot(cx - props[i].tileX, cy - props[i].tileY) < pr + radius) {
          return false;
        }
      }
      for (const obj of hooks.getPlacedObjects()) {
        const or = WORKSTATION_COLLISION_RADIUS[obj.kind] ?? 0.36;
        if (Math.hypot(cx - obj.tileX, cy - obj.tileY) < or + radius) {
          return false;
        }
      }
      return true;
    };

    // Pass 1: prefer completely dry unobstructed tile
    for (const [ox, oy] of candidates) {
      const tx = anchorTileX + ox;
      const ty = anchorTileY + oy;
      if (isFree(tx, ty, WaterDepth.Land)) return { tileX: tx, tileY: ty };
    }
    // Pass 2: allow shallow shore if bed was placed near edge
    for (const [ox, oy] of candidates) {
      const tx = anchorTileX + ox;
      const ty = anchorTileY + oy;
      if (isFree(tx, ty, WaterDepth.Shallow)) return { tileX: tx, tileY: ty };
    }
    return this.validatePosition(anchorTileX + 0.9, anchorTileY + 0.9);
  }

  /**
   * Start a stationary timed character action (chop, mine, gather, eat, drink, craft, interact).
   * Prevents overlapping incompatible actions and synchronizes sound/FX on impact + reward on completion.
   */
  public startAction(
    kind: TimedActionKind,
    durationSec: number,
    faceDir?: FacingDirection,
    onImpact?: () => void,
    onComplete?: () => void,
    impactFrac = 0.52
  ): boolean {
    if (this.activeAction || this.state.isSleeping || this.state.isJumping) {
      return false;
    }
    if (faceDir) {
      this.state.facing = faceDir;
    }
    this.activeAction = {
      kind,
      elapsed: 0,
      duration: Math.max(0.12, durationSec),
      impactFrac: clamp(impactFrac, 0.1, 0.95),
      impactFired: false,
      onImpact,
      onComplete,
    };
    this.state.isBusyAction = true;
    this.state.activeActionKind = kind;
    this.state.activeActionProgress = 0;
    this.state.isMoving = false;
    this.state.isRunning = false;
    this.state.animState = kind;
    return true;
  }

  public cancelAction(): void {
    this.activeAction = null;
    this.state.isBusyAction = false;
    this.state.activeActionKind = null;
    this.state.activeActionProgress = 0;
  }

  public sampleTier(tileX: number, tileY: number): number {
    const gx = clamp(Math.floor(tileX), 0, this.world.size - 1);
    const gy = clamp(Math.floor(tileY), 0, this.world.size - 1);
    return this.world.elevTier[gy * this.world.size + gx];
  }

  public sampleWaterDepth(tileX: number, tileY: number): WaterDepth {
    const gx = clamp(Math.floor(tileX), 0, this.world.size - 1);
    const gy = clamp(Math.floor(tileY), 0, this.world.size - 1);
    const idx = gy * this.world.size + gx;
    // Solid glacial frozen lakes/rivers act as walkable solid ice, never water/swim
    if ((this.world.tileFlags[idx] & TileFlag.FrozenWater) !== 0) {
      return WaterDepth.Land;
    }
    return this.world.waterDepth[idx] as WaterDepth;
  }

  public isOnFrozenIce(tileX: number, tileY: number): boolean {
    const gx = clamp(Math.floor(tileX), 0, this.world.size - 1);
    const gy = clamp(Math.floor(tileY), 0, this.world.size - 1);
    return (this.world.tileFlags[gy * this.world.size + gx] & TileFlag.FrozenWater) !== 0;
  }

  public isOnLava(tileX: number, tileY: number): boolean {
    const gx = clamp(Math.floor(tileX), 0, this.world.size - 1);
    const gy = clamp(Math.floor(tileY), 0, this.world.size - 1);
    return (this.world.tileFlags[gy * this.world.size + gx] & TileFlag.Lava) !== 0;
  }

  public sampleClimateAndBiome(tileX: number, tileY: number): {
    biome: BiomeId;
    secondaryBiome: BiomeId;
    secondaryBlend: number;
    baseTemp: number;
    speedMult: number;
    flags: number;
  } {
    const gx = clamp(Math.floor(tileX), 0, this.world.size - 1);
    const gy = clamp(Math.floor(tileY), 0, this.world.size - 1);
    const idx = gy * this.world.size + gx;
    const climate = getTileBiomeClimate(this.world, idx);
    return {
      biome: this.world.biome[idx] as BiomeId,
      secondaryBiome: this.world.secondaryBiome[idx] as BiomeId,
      secondaryBlend: this.world.secondaryBlend[idx] / 255,
      baseTemp: climate.baseTemp,
      speedMult: climate.speedMult,
      flags: this.world.tileFlags[idx],
    };
  }

  public sampleSurface(tileX: number, tileY: number): SurfaceType {
    const gx = clamp(Math.floor(tileX), 0, this.world.size - 1);
    const gy = clamp(Math.floor(tileY), 0, this.world.size - 1);
    const idx = gy * this.world.size + gx;
    const flags = this.world.tileFlags[idx];
    if ((flags & TileFlag.FrozenWater) !== 0) return 'ice';

    const wd = this.world.waterDepth[idx] as WaterDepth;
    if (wd >= WaterDepth.Medium) return 'deep_water';
    if (wd === WaterDepth.Shallow) return 'shallow_water';

    if ((flags & (TileFlag.MountainTrail | TileFlag.PassRamp | TileFlag.Landmark)) !== 0) {
      return 'stone';
    }

    const b = this.world.biome[idx] as BiomeId;
    if (b === BiomeId.Desert) return 'sand';
    if (b === BiomeId.SnowyMountains) return 'snow';
    if (b === BiomeId.Swamp) return 'mud';
    if (b === BiomeId.Volcanic) return 'ash';
    if (b === BiomeId.RockyHighlands) return 'stone';
    return 'grass';
  }

  /**
   * Ensure a restored/requested position is inside world bounds and on dry/shallow safe ground.
   */
  public validatePosition(tileX: number, tileY: number): { tileX: number; tileY: number } {
    const margin = WORLD_CONFIG.PLAYER.worldEdgeMargin;
    if (!Number.isFinite(tileX) || !Number.isFinite(tileY)) {
      return { tileX: this.world.spawn.tileX, tileY: this.world.spawn.tileY };
    }
    const cx = clamp(tileX, margin, this.world.size - margin);
    const cy = clamp(tileY, margin, this.world.size - margin);
    const depth = this.sampleWaterDepth(cx, cy);
    if (depth >= WaterDepth.Medium || this.isOnLava(cx, cy)) {
      // Search a small spiral for nearest dry/shallow shore before falling back to world spawn
      for (let r = 1; r <= 6; r++) {
        for (let oy = -r; oy <= r; oy++) {
          for (let ox = -r; ox <= r; ox++) {
            const tx = clamp(cx + ox, margin, this.world.size - margin);
            const ty = clamp(cy + oy, margin, this.world.size - margin);
            if (this.sampleWaterDepth(tx, ty) <= WaterDepth.Shallow && !this.isOnLava(tx, ty)) {
              return { tileX: tx, tileY: ty };
            }
          }
        }
      }
      return { tileX: this.world.spawn.tileX, tileY: this.world.spawn.tileY };
    }
    return { tileX: cx, tileY: cy };
  }

  private emitBlocked(hooks: PlayerUpdateHooks, msg: string): void {
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    if (now - this.lastBlockedFeedbackAt < 1400) return;
    this.lastBlockedFeedbackAt = now;
    hooks.onBlockedFeedback?.(msg);
  }

  /**
   * Advance movement, swimming, jumping, collision, and active action timers one frame.
   */
  public update(
    screenInputX: number,
    screenInputY: number,
    wantsRun: boolean,
    wantsJump: boolean,
    dtSeconds: number,
    hooks: PlayerUpdateHooks
  ): void {
    const dt = Math.min(0.06, Math.max(0, dtSeconds));
    if (dt <= 0) return;

    // Sleep state locks everything cleanly
    if (this.state.isSleeping) {
      this.state.animState = 'sleep';
      this.state.isMoving = false;
      this.state.isRunning = false;
      return;
    }

    // Dead state cancels any pending action and locks movement
    if (hooks.survival.state.isDead) {
      this.cancelAction();
      this.state.isMoving = false;
      this.state.isRunning = false;
      this.state.isJumping = false;
      this.state.jumpHeightPx = 0;
      this.state.animState = 'idle';
      return;
    }

    // 1. Advance active stationary timed action (chop, mine, gather, eat, drink, craft, interact)
    if (this.activeAction) {
      const act = this.activeAction;
      act.elapsed += dt;
      this.state.activeActionProgress = clamp(act.elapsed / act.duration, 0, 1);
      this.state.animState = act.kind;
      this.state.isMoving = false;
      this.state.isRunning = false;

      if (!act.impactFired && act.elapsed >= act.duration * act.impactFrac) {
        act.impactFired = true;
        act.onImpact?.();
      }
      if (act.elapsed >= act.duration) {
        const done = act.onComplete;
        this.activeAction = null;
        this.state.isBusyAction = false;
        this.state.activeActionKind = null;
        this.state.activeActionProgress = 0;
        done?.();
      }
      this.updateVisualElevation(dt);
      return;
    }

    // 2. Advance brief water entry/exit and landing timers
    if (this.landTimer > 0) {
      this.landTimer = Math.max(0, this.landTimer - dt);
    }
    if (this.waterTransTimer > 0) {
      this.waterTransTimer = Math.max(0, this.waterTransTimer - dt);
      if (this.waterTransTimer <= 0) {
        this.waterTransState = null;
      }
    }

    // 3. Jump request & parabola physics (only when on land or shallow shore)
    if (wantsJump && !this.state.isJumping && !this.state.isSwimming) {
      if (hooks.survival.canJump()) {
        hooks.survival.consumeStamina(BALANCE_CONFIG.SURVIVAL.STAMINA_JUMP_COST);
        this.state.isJumping = true;
        this.jumpTimer = 0;
        this.landTimer = 0;
        hooks.onJump?.(this.state.surface);
      } else {
        this.emitBlocked(hooks, 'Low stamina — cannot jump');
      }
    }

    if (this.state.isJumping) {
      this.jumpTimer += dt;
      const t = this.jumpTimer / MV.JUMP_DURATION_SEC;
      if (t >= 1) {
        this.state.isJumping = false;
        this.state.jumpHeightPx = 0;
        this.landTimer = MV.LAND_DURATION_SEC;
        const surf = this.sampleSurface(this.state.tileX, this.state.tileY);
        this.state.surface = surf;
        hooks.onLand?.(surf);
      } else {
        // Crisp parabolic arc
        this.state.jumpHeightPx = Math.round(4 * t * (1 - t) * MV.JUMP_PEAK_PX);
      }
    }

    // 4. Screen-space input -> normalized isometric tile velocity
    const margin = WORLD_CONFIG.PLAYER.worldEdgeMargin;
    const radius = WORLD_CONFIG.PLAYER.collisionRadius;
    const { dx, dy } = screenInputToIsoTileDir(screenInputX, screenInputY);
    const mag = Math.hypot(dx, dy);

    const prevSwimming = this.state.isSwimming;
    const curDepth = this.sampleWaterDepth(this.state.tileX, this.state.tileY);
    const curInDeep = curDepth >= WaterDepth.Medium;

    // Can we enter deep water from dry/shallow? Exact V2 rule: stamina > 50%
    const allowEnterDeep = curInDeep || hooks.survival.canPerformStrenuous();
    let blockedBySwimStamina = false;

    if (mag > 0.01) {
      // Update 4-direction facing from dominant screen-space axis
      if (Math.abs(screenInputX) >= Math.abs(screenInputY) * 1.15) {
        this.state.facing = screenInputX < 0 ? 'left' : 'right';
      } else {
        this.state.facing = screenInputY < 0 ? 'up' : 'down';
      }

      // Check running eligibility (exact V2 rule: stamina < 20% disables running)
      let running = false;
      if (wantsRun && !curInDeep) {
        if (hooks.survival.canRun()) {
          running = true;
        } else {
          this.emitBlocked(hooks, 'Stamina below 20% — running disabled');
        }
      }
      this.state.isRunning = running;

      // 9-biome, path, frozen ice, uphill & water movement speed modifiers
      const info = this.sampleClimateAndBiome(this.state.tileX, this.state.tileY);
      let speedMult = info.speedMult;

      if ((info.flags & TileFlag.FrozenWater) !== 0) {
        speedMult *= MV.FROZEN_ICE_MULT;
      }

      if (curDepth >= WaterDepth.Medium) {
        speedMult = MV.DEEP_WATER_SWIM_MULT;
        // Never trap player in deep water at 0 stamina: allow slow emergency paddle toward shore
        if (hooks.survival.state.stamina <= 0) {
          speedMult *= MV.EMERGENCY_SWIM_MULT;
        }
      } else if (curDepth === WaterDepth.Shallow) {
        speedMult *= MV.SHALLOW_WATER_MULT;
      }

      const curX = this.state.tileX;
      const curY = this.state.tileY;
      const curTier = this.sampleTier(curX, curY);

      // Gentle uphill slope factor when stepping onto a higher elevation tier
      const probeX = clamp(curX + dx * 0.45, margin, this.world.size - margin);
      const probeY = clamp(curY + dy * 0.45, margin, this.world.size - margin);
      if (this.sampleTier(probeX, probeY) > curTier) {
        speedMult *= MV.UPHILL_SLOPE_MULT;
      }

      if (running) {
        speedMult *= MV.RUN_SPEED_MULT;
      }
      if (!curInDeep) {
        speedMult *= hooks.survival.getMovementPenaltyMultiplier();
      }
      // Player-placed roads / stone walkways speed bonus
      if (hooks.getPlacedTileSpeedMult) {
        speedMult *= hooks.getPlacedTileSpeedMult(Math.floor(curX), Math.floor(curY));
      }
      // Spell / magical drink speed boost applies uniformly to both keyboard and touch joystick input!
      if (hooks.speedBoostMultiplier && hooks.speedBoostMultiplier > 0) {
        speedMult *= hooks.speedBoostMultiplier;
      }

      const stepDist = MV.BASE_WALK_SPEED * speedMult * dt;

      let nextX = clamp(curX + dx * stepDist, margin, this.world.size - margin);
      let nextY = clamp(curY + dy * stepDist, margin, this.world.size - margin);

      // Axis-separated terrain/water check so player slides smoothly along banks & cliffs
      const checkX = this.checkTerrainPassable(nextX, curY, curTier, radius, allowEnterDeep);
      if (!checkX.ok) {
        if (checkX.swimStaminaBlocked) blockedBySwimStamina = true;
        nextX = curX;
      }
      const checkY = this.checkTerrainPassable(nextX, nextY, curTier, radius, allowEnterDeep);
      if (!checkY.ok) {
        if (checkY.swimStaminaBlocked) blockedBySwimStamina = true;
        nextY = curY;
      }

      if (blockedBySwimStamina && Math.hypot(nextX - curX, nextY - curY) < stepDist * 0.25) {
        this.emitBlocked(hooks, 'Need >50% stamina to enter deep water');
      }

      // Circle-vs-circle pushout against living props (respecting chopped stumps & mined rocks!)
      const props = hooks.getNearbyProps(nextX, nextY);
      for (let i = 0; i < props.length; i++) {
        const p = props[i];
        const pRad = hooks.getEffectivePropRadius(p);
        if (pRad <= 0) continue;
        const ox = nextX - p.tileX;
        const oy = nextY - p.tileY;
        const minD = radius + pRad;
        const dSq = ox * ox + oy * oy;
        if (dSq < minD * minD) {
          const d = Math.sqrt(dSq);
          if (d > 1e-4) {
            const push = minD - d;
            const candX = clamp(nextX + (ox / d) * push, margin, this.world.size - margin);
            const candY = clamp(nextY + (oy / d) * push, margin, this.world.size - margin);
            if (this.checkTerrainPassable(candX, candY, curTier, radius * 0.8, allowEnterDeep).ok) {
              nextX = candX;
              nextY = candY;
            }
          } else {
            nextX = curX;
            nextY = curY;
          }
        }
      }

      // Connection-aware & solid-AABB pushout against placed workstations, fences, gates, chests & buildings
      const pushCircleOutAabb = (minX: number, maxX: number, minY: number, maxY: number) => {
        const clX = clamp(nextX, minX, maxX);
        const clY = clamp(nextY, minY, maxY);
        const ox = nextX - clX;
        const oy = nextY - clY;
        const dSq = ox * ox + oy * oy;
        if (dSq >= radius * radius) return;
        let candX = nextX;
        let candY = nextY;
        if (dSq > 1e-6) {
          const d = Math.sqrt(dSq);
          const push = radius - d;
          candX = clamp(nextX + (ox / d) * push, margin, this.world.size - margin);
          candY = clamp(nextY + (oy / d) * push, margin, this.world.size - margin);
        } else {
          // Center inside AABB: eject out of nearest face
          const dL = Math.abs(nextX - minX);
          const dR = Math.abs(maxX - nextX);
          const dT = Math.abs(nextY - minY);
          const dB = Math.abs(maxY - nextY);
          const m = Math.min(dL, dR, dT, dB);
          if (m === dL) candX = minX - radius;
          else if (m === dR) candX = maxX + radius;
          else if (m === dT) candY = minY - radius;
          else candY = maxY + radius;
          candX = clamp(candX, margin, this.world.size - margin);
          candY = clamp(candY, margin, this.world.size - margin);
        }
        if (this.checkTerrainPassable(candX, candY, curTier, radius * 0.8, allowEnterDeep).ok) {
          nextX = candX;
          nextY = candY;
        }
      };

      for (const obj of hooks.getPlacedObjects()) {
        if (obj.kind === 'decor' && obj.itemId === 'woven_rug') continue;
        if (obj.kind === 'gate' && obj.gateOpen) continue;

        if (obj.kind === 'fence' || obj.kind === 'gate') {
          const gx = Math.floor(obj.tileX);
          const gy = Math.floor(obj.tileY);
          const cx = gx + 0.5;
          const cy = gy + 0.5;
          if (Math.abs(nextX - cx) > 1.35 || Math.abs(nextY - cy) > 1.35) continue;

          if (obj.kind === 'gate') {
            const mask = hooks.getFenceConnectionMask ? hooks.getFenceConnectionMask(gx, gy) : 0;
            const vertical = (mask & 5) !== 0 && (mask & 10) === 0;
            if (vertical) {
              pushCircleOutAabb(cx - 0.18, cx + 0.18, gy, gy + 1);
            } else {
              pushCircleOutAabb(gx, gx + 1, cy - 0.18, cy + 0.18);
            }
          } else {
            const mask = hooks.getFenceConnectionMask ? hooks.getFenceConnectionMask(gx, gy) : 0;
            // Solid center post (guarantees zero tiny diagonal corner gaps)
            pushCircleOutAabb(cx - 0.2, cx + 0.2, cy - 0.2, cy + 0.2);
            // Continuous rail segments bridging cleanly all the way to tile edges!
            if (mask & 1) pushCircleOutAabb(cx - 0.16, cx + 0.16, gy, cy); // N (-Y)
            if (mask & 4) pushCircleOutAabb(cx - 0.16, cx + 0.16, cy, gy + 1); // S (+Y)
            if (mask & 2) pushCircleOutAabb(cx, gx + 1, cy - 0.16, cy + 0.16); // E (+X)
            if (mask & 8) pushCircleOutAabb(gx, cx, cy - 0.16, cy + 0.16); // W (-X)
          }
          continue;
        }

        const furnDef = obj.itemId ? getFurnitureDef(obj.itemId) : undefined;
        if (furnDef && !furnDef.blocksMovement) continue;
        const oRad = WORKSTATION_COLLISION_RADIUS[obj.kind] ?? 0.36;
        const ox = nextX - obj.tileX;
        const oy = nextY - obj.tileY;
        const minD = radius + oRad;
        const dSq = ox * ox + oy * oy;
        if (dSq < minD * minD) {
          const d = Math.sqrt(dSq);
          if (d > 1e-4) {
            const push = minD - d;
            const candX = clamp(nextX + (ox / d) * push, margin, this.world.size - margin);
            const candY = clamp(nextY + (oy / d) * push, margin, this.world.size - margin);
            if (this.checkTerrainPassable(candX, candY, curTier, radius * 0.8, allowEnterDeep).ok) {
              nextX = candX;
              nextY = candY;
            }
          }
        }
      }

      if (hooks.getPlacedBuildings) {
        for (const bld of hooks.getPlacedBuildings()) {
          const def = getBuildingDef(bld.buildingId);
          if (!def) continue;
          const metrics = getRotatedBuildingMetrics(def, bld.rotation);
          pushCircleOutAabb(
            bld.tileX + 0.08,
            bld.tileX + metrics.footprintW - 0.08,
            bld.tileY + 0.08,
            bld.tileY + metrics.footprintH - 0.08
          );
        }
      }

      if (hooks.getTreasureChests) {
        for (const ch of hooks.getTreasureChests()) {
          const ox = nextX - ch.tileX;
          const oy = nextY - ch.tileY;
          const minD = radius + 0.36;
          const dSq = ox * ox + oy * oy;
          if (dSq < minD * minD) {
            const d = Math.sqrt(dSq);
            if (d > 1e-4) {
              const push = minD - d;
              const candX = clamp(nextX + (ox / d) * push, margin, this.world.size - margin);
              const candY = clamp(nextY + (oy / d) * push, margin, this.world.size - margin);
              if (this.checkTerrainPassable(candX, candY, curTier, radius * 0.8, allowEnterDeep).ok) {
                nextX = candX;
                nextY = candY;
              }
            }
          }
        }
      }

      const moved = Math.hypot(nextX - curX, nextY - curY);
      this.state.tileX = nextX;
      this.state.tileY = nextY;
      this.state.isMoving = moved > 1e-4;
      if (!this.state.isMoving) {
        this.state.isRunning = false;
      }

      // Update surface & emit footsteps / swim strokes cleanly
      const newSurf = this.sampleSurface(nextX, nextY);
      this.state.surface = newSurf;

      if (this.state.isMoving && !this.state.isJumping) {
        if (newSurf === 'deep_water') {
          this.swimStrokeTimer += dt;
          if (this.swimStrokeTimer >= 0.52) {
            this.swimStrokeTimer = 0;
            hooks.onSwimStroke?.(nextX, nextY, this.sampleTier(nextX, nextY));
          }
        } else {
          const stride = running
            ? BALANCE_CONFIG.EFFECTS.FOOTPRINT_STEP_DIST * 0.88
            : BALANCE_CONFIG.EFFECTS.FOOTPRINT_STEP_DIST;
          this.stepAccum += moved;
          if (this.stepAccum >= stride) {
            this.stepAccum -= stride;
            this.stepParity = 1 - this.stepParity;
            hooks.onStep?.(newSurf, running, this.stepParity);
          }
        }
      }
    } else {
      this.state.isMoving = false;
      this.state.isRunning = false;
      this.state.surface = this.sampleSurface(this.state.tileX, this.state.tileY);
    }

    // 5. Swimming transition detection
    const newDepth = this.sampleWaterDepth(this.state.tileX, this.state.tileY);
    this.state.inShallowWater = newDepth === WaterDepth.Shallow;
    this.state.isSwimming = newDepth >= WaterDepth.Medium;

    if (!prevSwimming && this.state.isSwimming) {
      this.state.isJumping = false;
      this.state.jumpHeightPx = 0;
      this.waterTransState = 'enter_water';
      this.waterTransTimer = MV.WATER_TRANSITION_SEC;
      this.swimStrokeTimer = 0;
      hooks.onWaterEnter?.(
        this.state.tileX,
        this.state.tileY,
        this.sampleTier(this.state.tileX, this.state.tileY)
      );
    } else if (prevSwimming && !this.state.isSwimming) {
      this.waterTransState = 'exit_water';
      this.waterTransTimer = MV.WATER_TRANSITION_SEC;
      hooks.onWaterExit?.(
        this.state.tileX,
        this.state.tileY,
        this.sampleTier(this.state.tileX, this.state.tileY)
      );
    }

    // 6. Select unified animation state from clear priority stack
    if (this.waterTransState) {
      this.state.animState = this.waterTransState;
    } else if (this.state.isSwimming) {
      this.state.animState = 'swim';
    } else if (this.state.isJumping) {
      this.state.animState = 'jump';
    } else if (this.landTimer > 0 && !this.state.isMoving) {
      this.state.animState = 'land';
    } else if (this.state.isRunning && this.state.isMoving) {
      this.state.animState = 'run';
    } else if (this.state.isMoving) {
      this.state.animState = 'walk';
    } else {
      this.state.animState = 'idle';
    }

    this.updateVisualElevation(dt);
  }

  private updateVisualElevation(dt: number): void {
    const recess = this.state.isSwimming ? 0.52 : this.state.inShallowWater ? 0.34 : 0;
    const targetTier = this.sampleTier(this.state.tileX, this.state.tileY) - recess;
    const lerpRate = 1 - Math.exp(-16 * dt);
    this.state.visualElevTier += (targetTier - this.state.visualElevTier) * lerpRate;
  }

  private checkTerrainPassable(
    tx: number,
    ty: number,
    fromTier: number,
    r: number,
    allowEnterDeep: boolean
  ): { ok: boolean; swimStaminaBlocked: boolean } {
    const curGx = clamp(Math.floor(this.state.tileX), 0, this.world.size - 1);
    const curGy = clamp(Math.floor(this.state.tileY), 0, this.world.size - 1);
    const curIdx = curGy * this.world.size + curGx;

    const offsets: ReadonlyArray<readonly [number, number]> = [
      [0, 0],
      [r, 0],
      [-r, 0],
      [0, r],
      [0, -r],
    ];
    for (let i = 0; i < offsets.length; i++) {
      const sx = tx + offsets[i][0];
      const sy = ty + offsets[i][1];
      const gx = Math.floor(sx);
      const gy = Math.floor(sy);
      if (gx < 1 || gy < 1 || gx >= this.world.size - 1 || gy >= this.world.size - 1) {
        return { ok: false, swimStaminaBlocked: false };
      }
      const idx = gy * this.world.size + gx;
      const isFrozen = (this.world.tileFlags[idx] & TileFlag.FrozenWater) !== 0;
      if (!isFrozen && this.world.waterDepth[idx] >= WaterDepth.Medium && !allowEnterDeep) {
        return { ok: false, swimStaminaBlocked: true };
      }
      // Block crossing active vertical waterfall drop faces between water tiers
      if (
        this.world.elevTier[idx] !== fromTier &&
        (this.world.waterfallMask[curIdx] !== 0 || this.world.waterfallMask[idx] !== 0)
      ) {
        return { ok: false, swimStaminaBlocked: false };
      }
      // Block sheer cliffs (> 1 discrete terrace step)
      if (Math.abs(this.world.elevTier[idx] - fromTier) > 1) {
        return { ok: false, swimStaminaBlocked: false };
      }
    }
    return { ok: true, swimStaminaBlocked: false };
  }
}
