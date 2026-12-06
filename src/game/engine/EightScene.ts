import Phaser from 'phaser';
import { HeldToolVisual } from '../assets/PlayerSpriteBuilder';
import { ensureGameTextures, resetGameTextureCache } from '../assets/TextureAtlasBuilder';
import {
  ensureDropTexture,
  ensureFenceTexture,
  ensureLanternTexture,
  ensureV5WorkstationTexture,
} from '../assets/V2PropsBuilder';
import {
  ensureBuildingTexture,
  ensureFurnitureTexture,
  ensureGateTexture,
  ensureLandmarkTexture,
  ensureTreasureChestTexture,
} from '../assets/V72SpriteBuilder';
import {
  getBuildingDef,
  getEffectiveBuildingStorageLimit,
  getRotatedBuildingMetrics,
  PlacedBuildingState,
} from '../buildings/BuildingCatalog';
import { getFurnitureDef } from '../buildings/FurnitureCatalog';
import { BALANCE_CONFIG } from '../config/balanceConfig';
import { WORLD_CONFIG } from '../config/worldConfig';
import {
  getItemDef,
  isFuelItem,
  isPlaceableTileItem,
  isPlaceableWorkstationItem,
  WorkstationKind,
} from '../data/ItemRegistry';
import {
  findExperimentalSpellMatch,
  findSeedProcessorRecipe,
  getRecipeDef,
  isValidFurnaceInputItem,
  isValidSeedProcessorInput,
  RecipeStation,
} from '../data/RecipeRegistry';
import { FarmingManager, FarmPlotInspection, WATERING_CAN_MAX_CHARGES } from '../farming/FarmingManager';
import { CropKind } from '../farming/FarmingSpriteBuilder';
import { getV72LandmarkDef } from '../landmarks/LandmarkCatalog';
import {
  discoverV72LandmarksAround,
  ensureV72LandmarksAndChestsGenerated,
  findStarterHouseSite,
} from '../landmarks/LandmarkPlacementSystem';
import {
  appendViewportLight,
  getDefaultLightConfigForId,
  MagicalLightConfig,
} from '../lighting/MagicalLightSystem';
import {
  rollChestLootDeterministic,
  TREASURE_TIER_META,
  TreasureChestState,
} from '../loot/TreasureLootSystem';
import {
  computeGroundDepth,
  getVisibleChunkRange,
  isChunkInViewRect,
  screenToTile,
  tileToScreen,
} from '../math/Isometric';
import { clamp } from '../math/Noise';
import { PlacementCategory, PlacementEngine } from '../placement/PlacementEngine';
import { WorldSaveDataV5 } from '../storage/WorldPersistence';
import { audioManager, AudioSettings } from '../systems/AudioManager';
import { ExplorationMapSystem } from '../systems/ExplorationMapSystem';
import { ClockSnapshot, GameClock } from '../systems/GameClock';
import {
  addItemToSlots,
  cloneSlot,
  cloneSlots,
  InventorySlot,
  moveOrMergeBetweenSlots,
  PlayerInventory,
  PlayerInventorySnapshot,
  quickTransferSlot,
  splitStackInSlots,
} from '../systems/InventorySystem';
import { getCropDef } from '../data/v5Crops';
import {
  isNonRenewableGatherNode,
  resolveWildCooldownGameMin,
  resolveWildPlantState,
} from '../systems/PlantLifecycleSystem';
import { SeasonalManager, SeasonId, SeasonSnapshot } from '../systems/SeasonalManager';
import { SurvivalSnapshot, SurvivalSystem } from '../systems/SurvivalSystem';
import {
  ActiveEffect,
  TemporaryEffectsManager,
} from '../systems/TemporaryEffectsManager';
import { WeatherAtmosphere, WeatherId, WeatherManager } from '../systems/WeatherManager';
import {
  CustomMapMarker,
  DroppedItem,
  PlacedObject,
  V72LandmarkInstance,
  WorldStateManager,
} from '../systems/WorldStateManager';
import { EcosystemManager } from '../ecosystem/EcosystemManager';
import { CatCompanionSystem } from '../wildlife/CatCompanionSystem';
import { WildlifeManager } from '../wildlife/WildlifeManager';
import { getRegenMinutesForNodeId } from '../world/VegetationGenerator';
import {
  BIOME_LABELS,
  BiomeId,
  DebugSnapshot,
  ExplorationSnapshot,
  TileFlag,
  WaterDepth,
  WaterType,
  WorldData,
} from '../world/types';
import { ChunkManager } from './ChunkRenderer';
import { DayNightRenderer, LightSourceScreen } from './DayNightRenderer';
import { EffectsSystem, SurfaceType } from './EffectsSystem';
import { EnvironmentAnimationManager } from './EnvironmentAnimationManager';
import { clearSharedInputState, SharedInputState } from './InputState';
import type { InteriorScene } from './InteriorScene';
import {
  FacingDirection,
  PlayerController,
  WORKSTATION_COLLISION_RADIUS,
} from './PlayerController';
import {
  directionToward,
  findBestInteractionTarget,
  findNearestWaterTile,
  InteractionTarget,
  TargetSummary,
} from './WorldInteractionSystem';

export interface PlacementPreviewState {
  active: boolean;
  kind: WorkstationKind | null;
  category: PlacementCategory | null;
  itemId: string | null;
  label: string;
  isTile: boolean;
  tileX: number;
  tileY: number;
  rotation: 0 | 1 | 2 | 3;
  footprintW: number;
  footprintH: number;
  valid: boolean;
  reason: string;
}

export interface LightCustomizerTarget {
  scope: 'exterior' | 'interior';
  buildingId?: string;
  targetId: string;
  label: string;
  config: MagicalLightConfig;
}

export interface SleepOverlayState {
  active: boolean;
  phase: 'idle' | 'fading_in' | 'holding' | 'fading_out';
  label: string;
}

export interface WaypointHudInfo {
  markerId: string;
  name: string;
  color: string;
  tileX: number;
  tileY: number;
  distanceTiles: number;
  bearingDeg: number;
}

export interface HudStateSnapshot {
  seed: string;
  biome: string;
  playerTileX: number;
  playerTileY: number;
  playerFacing: FacingDirection;
  exploration: ExplorationSnapshot;
  clock: ClockSnapshot;
  season: {
    season: SeasonId;
    label: string;
    dayOfSeason: number;
    daysPerSeason: number;
    year: number;
  };
  weather: {
    id: WeatherId;
    label: string;
    windSpeed: number;
    wetness: number;
    snowAccumulation: number;
  };
  cat: {
    bonded: boolean;
    affectionCount: number;
    hidden: boolean;
  };
  wateringCanCharges: number;
  survival: SurvivalSnapshot;
  inventory: PlayerInventorySnapshot;
  activeEffects: ActiveEffect[];
  respawnPoint: { tileX: number; tileY: number; label: string } | null;
  discoveredRecipes: string[];
  inspectedPlot: FarmPlotInspection | null;
  playerOnPlacedTile: string | null;
  target: TargetSummary | null;
  canFillWaterskin: boolean;
  canRefillWateringCan: boolean;
  emptyWaterskinCount: number;
  selectedQuickFoodId: string | null;
  isSleeping: boolean;
  isRunning: boolean;
  isSwimming: boolean;
  isBusyAction: boolean;
  actionProgress: number;
  placement: PlacementPreviewState;
  activeWorkstation: PlacedObject | null;
  inInterior: boolean;
  activeBuildingId: string | null;
  activeBuildingName: string | null;
  interiorTargetFurnitureId: string | null;
  activeWaypoint: WaypointHudInfo | null;
  customMarkers: CustomMapMarker[];
  buildingsCount: number;
  discoveredV72Landmarks: number;
  totalV72Landmarks: number;
  paused: boolean;
  zoom: number;
}

export interface SceneBridgeCallbacks {
  input: SharedInputState;
  onDebugUpdate: (snapshot: DebugSnapshot) => void;
  onHudUpdate: (snapshot: HudStateSnapshot) => void;
  onToast: (message: string, tone?: 'info' | 'gain' | 'warn') => void;
  onResourceGain?: (itemId: string, name: string, quantity: number) => void;
  onOpenWorkstation: (objectId: string | null, kind: WorkstationKind | null) => void;
  onOpenBuildingModal?: (buildingId: string | null) => void;
  onOpenChestModal?: (chestId: string | null) => void;
  onOpenLandmarkModal?: (landmarkId: string | null) => void;
  onOpenBuiltStorageModal?: (buildingId: string | null, furnitureId?: string | null) => void;
  onOpenToolRackModal?: (buildingId: string, furnitureId: string) => void;
  onOpenLightCustomizer?: (target: LightCustomizerTarget | null) => void;
  onSleepFade: (state: SleepOverlayState) => void;
  onSaveRequested: (data: WorldSaveDataV5, isManual?: boolean) => void;
  onToggleModal: (modal: 'inventory' | 'craft' | 'pause' | 'map' | 'build') => void;
  onExplorationChange?: (system: ExplorationMapSystem | null) => void;
  onContextLost?: () => void;
  onContextRestored?: () => void;
  onReady: (scene: EightScene) => void;
}

interface PlacedVisual {
  sprite: Phaser.GameObjects.Sprite;
  shadow: Phaser.GameObjects.Image;
  glow?: Phaser.GameObjects.Image;
  kind: WorkstationKind;
  isLit: boolean;
  glowScale: number;
}

interface DroppedVisual {
  sprite: Phaser.GameObjects.Image;
  shadow: Phaser.GameObjects.Image;
  baseY: number;
  phase: number;
  hopping: boolean;
}

const WATER_LABELS: Record<WaterType, string> = {
  [WaterType.None]: 'Dry Land',
  [WaterType.River]: 'River',
  [WaterType.Lake]: 'Lake',
  [WaterType.Pond]: 'Pond',
};

const DEPTH_LABELS: Record<WaterDepth, string> = {
  [WaterDepth.Land]: '',
  [WaterDepth.Shallow]: 'Shallow',
  [WaterDepth.Medium]: 'Medium',
  [WaterDepth.Deep]: 'Deep',
};

const WS_TEXTURE_IDLE: Record<WorkstationKind, string> = {
  campfire: 'ws_campfire_off',
  crafting_table: 'ws_crafting_table',
  storage_chest: 'ws_storage_chest_closed',
  bed: 'ws_bed',
  furnace: 'ws_furnace_off',
  seed_processor: 'ws_seed_processor_seed_processor',
  water_converter: 'ws_water_converter_water_converter',
  material_processor: 'ws_material_processor_material_processor',
  spell_maker: 'ws_spell_maker_spell_maker',
  respawn_shrine: 'ws_respawn_shrine_respawn_shrine',
  sprinkler: 'ws_sprinkler_sprinkler_basic',
  lantern: 'ws_lantern_iron_lantern',
  fence: 'ws_fence_wood_fence_0',
  gate: 'v72_gate_wood_gate_0_closed',
  decor: 'ws_decor_scarecrow',
};

interface BuildingVisual {
  sprite: Phaser.GameObjects.Image;
  shadow: Phaser.GameObjects.Image;
  doorPad?: Phaser.GameObjects.Graphics;
}

interface LandmarkVisual {
  sprite: Phaser.GameObjects.Image;
  shadow: Phaser.GameObjects.Image;
}

interface ChestVisual {
  sprite: Phaser.GameObjects.Image;
  shadow: Phaser.GameObjects.Image;
  glow?: Phaser.GameObjects.Image;
}

export class EightScene extends Phaser.Scene {
  private bridge!: SceneBridgeCallbacks;
  private world: WorldData | null = null;
  private chunkManager: ChunkManager | null = null;
  private playerController: PlayerController | null = null;
  private exploration: ExplorationMapSystem | null = null;
  private effects: EffectsSystem | null = null;
  private dayNight: DayNightRenderer | null = null;
  private envAnim: EnvironmentAnimationManager | null = null;
  private wildlife: WildlifeManager | null = null;
  private catCompanion: CatCompanionSystem | null = null;
  private farming: FarmingManager | null = null;
  private ecosystem: EcosystemManager | null = null;

  // Core V2-V7.2 single-source-of-truth simulation systems
  public readonly clock = new GameClock();
  public readonly seasonal = new SeasonalManager();
  public readonly weather = new WeatherManager();
  public readonly survival = new SurvivalSystem();
  public readonly inventory = new PlayerInventory();
  public readonly worldState = new WorldStateManager();
  public readonly spellEffects = new TemporaryEffectsManager();
  public readonly placementEngine = new PlacementEngine();

  // Dynamic world visuals
  private playerSprite: Phaser.GameObjects.Sprite | null = null;
  private playerShadow: Phaser.GameObjects.Image | null = null;
  private targetReticle: Phaser.GameObjects.Image | null = null;
  private placementGhost: Phaser.GameObjects.Image | null = null;
  private placementOverlayGraphics: Phaser.GameObjects.Graphics | null = null;
  private placedVisuals = new Map<string, PlacedVisual>();
  private droppedVisuals = new Map<string, DroppedVisual>();
  private buildingVisuals = new Map<string, BuildingVisual>();
  private landmarkVisuals = new Map<string, LandmarkVisual>();
  private chestVisuals = new Map<string, ChestVisual>();
  private detectorMarkers: Phaser.GameObjects.Image[] = [];

  // Camera & zoom
  private cameraTarget = { x: 0, y: 0 };
  private targetZoom: number = WORLD_CONFIG.CAMERA.defaultZoom;
  private lastAnimKey = '';

  // Keyboard bindings
  private cursors?: Phaser.Types.Input.Keyboard.CursorKeys;
  private keys?: {
    W: Phaser.Input.Keyboard.Key;
    A: Phaser.Input.Keyboard.Key;
    S: Phaser.Input.Keyboard.Key;
    D: Phaser.Input.Keyboard.Key;
    SHIFT: Phaser.Input.Keyboard.Key;
    SPACE: Phaser.Input.Keyboard.Key;
    E: Phaser.Input.Keyboard.Key;
    F: Phaser.Input.Keyboard.Key;
    Q: Phaser.Input.Keyboard.Key;
    R: Phaser.Input.Keyboard.Key;
    B: Phaser.Input.Keyboard.Key;
    I: Phaser.Input.Keyboard.Key;
    C: Phaser.Input.Keyboard.Key;
    M: Phaser.Input.Keyboard.Key;
    P: Phaser.Input.Keyboard.Key;
    ESC: Phaser.Input.Keyboard.Key;
  };

  // Multi-touch pinch zoom state
  private pinchStartDist = 0;
  private pinchStartZoom = 1;

  // Live interaction, quick-food & sleep state
  private currentTarget: InteractionTarget | null = null;
  private canFillWaterskinNow = false;
  private canRefillWateringCanNow = false;
  private selectedQuickFoodId: string | null = 'berry';
  private openWorkstationId: string | null = null;
  private paused = false;
  private modalBlocksMovement = false;
  private isSleepTransition = false;
  private sleepSession: {
    bedId: string;
    bedX: number;
    bedY: number;
    targetTotalGameMin: number;
    rateGameMinPerSec: number;
    phase: 'advancing' | 'holding';
    holdRemainingSec: number;
    recoveryApplied: boolean;
    uiSyncAccum: number;
  } | null = null;

  private placementKind: WorkstationKind | null = null;
  private placementItemId: string | null = null;
  private placementIsTile = false;
  private placementTileX = 0;
  private placementTileY = 0;
  private placementPinnedByPointer = false;
  private placementValid = false;
  private placementReason = '';
  private inspectedPlotCoords: { gx: number; gy: number } | null = null;

  // Periodic throttled timers
  private hudTimer = 0;
  private debugTimer = 0;
  private regenTimer = 0;
  private ambientTimer = 0;
  private prevTotalGameMin = 0;
  private lastWeatherVisualKey = '';
  private autoSaveTimer = 0;
  private dirtySaveTimer = -1;
  private hazardWarnCooldown = 0;
  private lastLavaToastAt = 0;
  private lastRevealX = -999;
  private lastRevealY = -999;
  private invFullWarnCooldownUntil = 0;
  private lastTargetHintKey = '';
  private targetHintCooldownUntil = 0;
  private survivalWarnCooldownUntil: Record<string, number> = {};
  private prevSurvivalWarnFlags: Record<string, boolean> = {};
  private glowPulseTime = 0;
  private smoothedFps = 60;
  private avgFrameMs = 16.6;
  private maxFrameMs = 16.6;
  private maxFrameResetTimer = 0;
  private lastUpdateMs = 0;
  private contextLostFlag = false;
  private detachCanvasListeners: (() => void) | null = null;
  private generationStatus = 'Initializing';
  private hudDirty = true;
  private lastWasDead = false;
  private craftCooldownUntil = 0;
  private debugOpen = false;
  private pausedLightRendered = false;
  private cachedPlayerHooks: Parameters<PlayerController['update']>[5] | null = null;
  private static readonly STEP_SFX_MAP: Record<
    SurfaceType,
    | 'step_grass'
    | 'step_sand'
    | 'step_snow'
    | 'step_stone'
    | 'step_mud'
    | 'step_ice'
    | 'step_ash'
    | 'step_water'
  > = {
    grass: 'step_grass',
    sand: 'step_sand',
    snow: 'step_snow',
    stone: 'step_stone',
    mud: 'step_mud',
    ice: 'step_ice',
    ash: 'step_ash',
    shallow_water: 'step_water',
    deep_water: 'step_water',
  };

  constructor() {
    super({ key: 'EightScene' });
  }

  public init(data: { bridge: SceneBridgeCallbacks }): void {
    this.bridge = data.bridge;
  }

  public create(): void {
    this.cameras.main.setBackgroundColor('#182420');
    this.cameras.main.roundPixels = true;

    const minDim = Math.min(this.scale.width, this.scale.height);
    this.targetZoom = minDim < 520 ? 1.1 : 1.0;
    this.cameras.main.setZoom(this.targetZoom);

    this.input.addPointer(2);

    // Build reusable nearest-neighbor V1 + V2 pixel-art textures & 64-clip player spritesheet
    ensureGameTextures(this);

    this.effects = new EffectsSystem(this);
    this.dayNight = new DayNightRenderer(this);

    this.targetReticle = this.add
      .image(0, 0, 'target_reticle')
      .setOrigin(0.5, 0.5)
      .setVisible(false);

    this.placementGhost = this.add
      .image(0, 0, 'ws_campfire_off')
      .setOrigin(0.5, 0.85)
      .setVisible(false);

    this.placementOverlayGraphics = this.add.graphics().setDepth(35000);

    // Setup desktop keyboard controls
    if (this.input.keyboard) {
      this.cursors = this.input.keyboard.createCursorKeys();
      const KC = Phaser.Input.Keyboard.KeyCodes;
      this.keys = {
        W: this.input.keyboard.addKey(KC.W, false),
        A: this.input.keyboard.addKey(KC.A, false),
        S: this.input.keyboard.addKey(KC.S, false),
        D: this.input.keyboard.addKey(KC.D, false),
        SHIFT: this.input.keyboard.addKey(KC.SHIFT, false),
        SPACE: this.input.keyboard.addKey(KC.SPACE, false),
        E: this.input.keyboard.addKey(KC.E, false),
        F: this.input.keyboard.addKey(KC.F, false),
        Q: this.input.keyboard.addKey(KC.Q, false),
        R: this.input.keyboard.addKey(KC.R, false),
        B: this.input.keyboard.addKey(KC.B, false),
        I: this.input.keyboard.addKey(KC.I, false),
        C: this.input.keyboard.addKey(KC.C, false),
        M: this.input.keyboard.addKey(KC.M, false),
        P: this.input.keyboard.addKey(KC.P, false),
        ESC: this.input.keyboard.addKey(KC.ESC, false),
      };
    }

    // Mouse wheel camera zoom
    this.input.on(
      'wheel',
      (
        _pointer: Phaser.Input.Pointer,
        _objs: Phaser.GameObjects.GameObject[],
        _dx: number,
        dy: number
      ) => {
        if (this.paused || this.modalBlocksMovement) return;
        if (Math.abs(dy) < 1) return;
        const dir = dy > 0 ? -1 : 1;
        this.adjustZoom(dir * 0.14);
      }
    );

    // Desktop hover updates placement tile preview
    this.input.on('pointermove', (pointer: Phaser.Input.Pointer) => {
      if ((!this.placementKind && !this.placementEngine.state) || !this.world || this.paused) return;
      if (this.bridge.input.joyActive) return;
      if (!pointer.wasTouch || pointer.isDown) {
        const tp = this.pointerToWorldTile(pointer);
        const gx = Math.floor(tp.tileX);
        const gy = Math.floor(tp.tileY);
        this.placementTileX = gx + 0.5;
        this.placementTileY = gy + 0.5;
        if (this.placementEngine.state) {
          this.placementEngine.state.tileX = gx;
          this.placementEngine.state.tileY = gy;
        }
        this.placementPinnedByPointer = true;
        this.hudDirty = true;
      }
    });

    // Tap / click directly on world canvas to place object OR interact with clicked nearby node
    this.input.on('pointerdown', (pointer: Phaser.Input.Pointer) => {
      audioManager.unlock();
      if (!this.world || !this.playerController || this.paused || this.modalBlocksMovement) {
        return;
      }
      if (this.isSleepTransition || this.survival.state.isDead) return;
      if (this.bridge.input.joyActive) return;
      // Ignore right-click
      if (pointer.rightButtonDown()) {
        if (this.placementKind || this.placementEngine.state) this.cancelPlacement();
        return;
      }
      // Only react if 1 pointer (don't trigger during 2-finger pinch zoom)
      if (this.input.pointer1.isDown && this.input.pointer2.isDown) return;

      const tp = this.pointerToWorldTile(pointer);
      if (this.placementKind || this.placementEngine.state) {
        const gx = Math.floor(tp.tileX);
        const gy = Math.floor(tp.tileY);
        const tx = gx + 0.5;
        const ty = gy + 0.5;
        const sameSpot = this.placementEngine.state
          ? this.placementEngine.state.tileX === gx && this.placementEngine.state.tileY === gy
          : Math.abs(tx - this.placementTileX) < 0.1 && Math.abs(ty - this.placementTileY) < 0.1;

        if (!pointer.wasTouch && sameSpot) {
          this.confirmPlacement();
        } else {
          this.placementTileX = tx;
          this.placementTileY = ty;
          if (this.placementEngine.state) {
            this.placementEngine.state.tileX = gx;
            this.placementEngine.state.tileY = gy;
          }
          this.placementPinnedByPointer = true;
          this.evaluatePlacementValidity();
          if (!pointer.wasTouch && this.placementValid) {
            this.confirmPlacement();
          }
          this.hudDirty = true;
        }
        return;
      }

      // Check if player tapped/clicked directly on a nearby interactive object/node
      if (this.chunkManager) {
        const st = this.playerController.state;
        const clicked = findBestInteractionTarget({
          world: this.world,
          worldState: this.worldState,
          nearbyProps: this.chunkManager.getNearbyProps(st.tileX, st.tileY),
          playerX: st.tileX,
          playerY: st.tileY,
          playerFacing: st.facing,
          totalGameMin: this.clock.totalGameMinutes,
          equippedTool: this.inventory.getEquippedTool(),
          equippedSeedCrop: this.getEquippedSeedCrop(),
          cat: this.catCompanion && !this.catCompanion.hidden ? this.catCompanion : null,
          farming: this.farming,
          hasFullWaterskin: this.inventory.countItem('waterskin_full') > 0,
          wateringCanCharges: this.farming?.wateringCanCharges ?? 0,
          eco: this.ecosystem ?? undefined,
          season: this.seasonal.getSnapshot(this.clock.day, this.clock.minuteOfDay).season,
          pointerTile: tp,
        });
        if (clicked) {
          this.currentTarget = clicked;
          this.executeInteraction(clicked);
        }
      }
    });

    // V8 WebGL context loss / restoration safety (fixes blank #182420 canvas on mobile resume)
    const canvas = this.game.canvas;
    if (canvas) {
      const handleLost = (e: Event) => {
        e.preventDefault();
        this.contextLostFlag = true;
        this.setPaused(true);
        audioManager.suspendForBackground();
        this.flushSaveNow();
        this.bridge.onContextLost?.();
      };
      const handleRestored = () => {
        this.verifyVisualRecovery(true);
        this.bridge.onContextRestored?.();
      };
      canvas.addEventListener('webglcontextlost', handleLost, false);
      canvas.addEventListener('webglcontextrestored', handleRestored, false);
      this.detachCanvasListeners = () => {
        canvas.removeEventListener('webglcontextlost', handleLost, false);
        canvas.removeEventListener('webglcontextrestored', handleRestored, false);
        this.detachCanvasListeners = null;
      };
    }

    // Responsive camera bounds & lightmap resize
    this.scale.on('resize', (gameSize: Phaser.Structs.Size) => {
      this.dayNight?.resize(gameSize.width, gameSize.height);
      if (this.world) {
        this.applyWorldCameraBounds(this.world);
      }
    });

    this.bridge.onReady(this);
  }

  private pointerToWorldTile(pointer: Phaser.Input.Pointer): { tileX: number; tileY: number } {
    const cam = this.cameras.main;
    const wp = cam.getWorldPoint(pointer.x, pointer.y);
    const pTier = this.playerController
      ? this.playerController.sampleTier(
          this.playerController.state.tileX,
          this.playerController.state.tileY
        )
      : 0;
    // Compensate for approximate player terrace elevation so picking feels accurate on hills
    const raw = screenToTile(wp.x, wp.y + pTier * WORLD_CONFIG.ELEV_STEP_PX);
    if (!this.world) return raw;
    const gx = clamp(Math.floor(raw.tileX), 0, this.world.size - 1);
    const gy = clamp(Math.floor(raw.tileY), 0, this.world.size - 1);
    const actualTier = this.world.elevTier[gy * this.world.size + gx];
    if (actualTier !== pTier) {
      return screenToTile(wp.x, wp.y + actualTier * WORLD_CONFIG.ELEV_STEP_PX);
    }
    return raw;
  }

  /**
   * Load or hot-swap a deterministic procedural world cleanly.
   * Pass `save` when restoring an existing V3/V4 world; omit when generating a fresh seed.
   */
  public loadWorld(worldData: WorldData, save?: WorldSaveDataV5 | null): void {
    this.sleepSession = null;
    this.isSleepTransition = false;
    this.bridge.onSleepFade({ active: false, phase: 'idle', label: '' });
    this.cancelPlacement(true);
    this.setOpenWorkstation(null, false);
    this.inspectedPlotCoords = null;
    this.clearDynamicVisuals();
    this.effects?.clearAll();

    this.wildlife?.destroy();
    this.wildlife = null;
    this.catCompanion?.destroy();
    this.catCompanion = null;
    this.farming?.destroy();
    this.farming = null;
    this.envAnim?.destroy();
    this.envAnim = null;
    this.ecosystem = null;

    this.world = worldData;
    this.generationStatus = `Ready · ${worldData.generationMs}ms`;

    const sameSeed = Boolean(save && save.seed === worldData.seed);
    if (sameSeed && save) {
      this.clock.reset(save.clock.day, save.clock.minuteOfDay);
      this.survival.loadFrom(save.player.survival);
      this.inventory.loadFrom(save.player.inventory, save.player.equipment);
      this.worldState.hydrate(save.changes);
      this.spellEffects.hydrate(save.effects);
      this.selectedQuickFoodId = save.player.selectedQuickFoodId ?? null;
    } else {
      this.clock.reset(BALANCE_CONFIG.CLOCK.START_DAY, BALANCE_CONFIG.CLOCK.START_MINUTE);
      this.survival.reset();
      this.inventory.initNewGame();
      this.worldState.clear();
      this.spellEffects.clear();
      this.selectedQuickFoodId = 'berry';
    }

    const initialSeason = this.seasonal.getSnapshot(this.clock.day, this.clock.minuteOfDay);
    if (sameSeed && save?.weather) {
      this.weather.loadFrom(save.weather);
    } else {
      this.weather.reset(worldData.rootSeed, initialSeason.season);
    }
    this.prevTotalGameMin = this.clock.totalGameMinutes;
    this.lastWeatherVisualKey = '';

    this.exploration = new ExplorationMapSystem(
      worldData,
      sameSeed ? save?.exploration : null
    );
    this.bridge.onExplorationChange?.(this.exploration);

    const totalMin = this.clock.totalGameMinutes;
    this.ecosystem = new EcosystemManager(
      worldData,
      this.worldState,
      totalMin,
      sameSeed ? save?.ecosystem : undefined
    );

    if (!this.chunkManager) {
      this.chunkManager = new ChunkManager(this, worldData, this.worldState, totalMin, this.ecosystem);
    } else {
      this.chunkManager.setWorld(worldData, totalMin, this.ecosystem);
    }
    const spawnWeather = this.weather.sampleAtmosphere(
      worldData.biome[worldData.spawn.tileY * worldData.size + worldData.spawn.tileX] as BiomeId,
      worldData.spawn.elevTier,
      initialSeason
    );
    this.chunkManager.setEcosystemContext(this.ecosystem, initialSeason, spawnWeather);

    const rx = sameSeed && save ? save.player.tileX : undefined;
    const ry = sameSeed && save ? save.player.tileY : undefined;
    const rf = sameSeed && save ? save.player.facing : 'down';

    if (!this.playerController) {
      this.playerController = new PlayerController(worldData, rx, ry, rf);
    } else {
      this.playerController.resetWorld(worldData, rx, ry, rf);
    }

    // Create player shadow & sprite once, reuse across seed regenerations
    if (!this.playerShadow) {
      this.playerShadow = this.add.image(0, 0, 'shadow_player').setOrigin(0.5, 0.5);
    }
    if (!this.playerSprite) {
      this.playerSprite = this.add
        .sprite(0, 0, 'player_sheet', 0)
        .setOrigin(0.5, 0.9);
    }
    this.lastAnimKey = '';
    this.lastWasDead = this.survival.state.isDead;

    // Instantiate V7.2 Landmarks, Treasure Chests & Starter House cleanly on V6 terrain
    ensureV72LandmarksAndChestsGenerated(worldData, this.worldState);

    let starterBldId: string | null = null;
    if (!sameSeed) {
      const site = findStarterHouseSite(worldData, this.worldState);
      if (site) {
        const starter = this.worldState.createPlacedBuilding(
          'starter_house',
          site.tileX,
          site.tileY,
          site.elevTier,
          0,
          this.clock.day,
          { isStarterHouse: true, populateStarter: true }
        );
        if (starter) {
          starterBldId = starter.id;
          const bDef = getBuildingDef('starter_house')!;
          const metrics = getRotatedBuildingMetrics(bDef, starter.rotation);
          const returnX = starter.tileX + metrics.entranceDX + 0.5;
          const returnY = starter.tileY + metrics.entranceDY + 0.5;
          this.playerController.teleportSafe(returnX, returnY, 'down');
          this.worldState.respawnPoint = {
            tileX: returnX,
            tileY: returnY,
            elevTier: starter.elevTier,
          };
          this.worldState.activeInterior = {
            buildingId: starter.id,
            returnTileX: returnX,
            returnTileY: returnY,
            returnFacing: 'down',
          };
        }
      }
    }

    // Instantiate sprites for all restored placed workstations, buildings, landmarks, chests & dropped items
    for (const obj of this.worldState.placedObjects.values()) {
      this.createPlacedVisual(obj);
    }
    for (const bld of this.worldState.placedBuildings.values()) {
      this.createBuildingVisual(bld);
    }
    for (const lm of this.worldState.v72Landmarks.values()) {
      this.createLandmarkVisual(lm);
    }
    for (const ch of this.worldState.treasureChests.values()) {
      this.createChestVisual(ch);
    }
    for (const drop of this.worldState.droppedItems.values()) {
      this.createDroppedVisual(drop);
    }

    // Initialize V4-V7.1 Living World managers (wildlife, immortal cat companion, farming, ecosystem, ambient FX)
    this.wildlife = new WildlifeManager(
      this,
      worldData,
      this.worldState,
      sameSeed ? save?.wildlife : undefined,
      this.ecosystem
    );
    this.wildlife.setEcosystemHooks(
      this.ecosystem,
      (tx, ty) => this.chunkManager!.getNearbyProps(tx, ty),
      (p) => this.chunkManager!.getEffectiveCollisionRadius(p)
    );
    this.catCompanion = new CatCompanionSystem(
      this,
      worldData,
      this.worldState,
      audioManager,
      sameSeed ? save?.cat : undefined
    );
    this.farming = new FarmingManager(
      this,
      worldData,
      this.worldState,
      sameSeed ? save?.farming : undefined,
      this.ecosystem.soil
    );
    this.ecosystem.setFarmPlotChecker((gx, gy) => Boolean(this.farming?.getPlotAt(gx, gy)));
    this.envAnim = new EnvironmentAnimationManager(
      this,
      worldData,
      this.chunkManager,
      this.effects!
    );

    this.applyWorldCameraBounds(worldData);

    // Snap camera immediately to player position & reveal initial map area
    const st = this.playerController.state;
    this.exploration.revealAround(
      st.tileX,
      st.tileY,
      this.playerController.sampleTier(st.tileX, st.tileY)
    );
    discoverV72LandmarksAround(this.worldState, st.tileX, st.tileY, this.clock.day, 14);
    this.lastRevealX = st.tileX;
    this.lastRevealY = st.tileY;

    const pGx = clamp(Math.floor(st.tileX), 0, worldData.size - 1);
    const pGy = clamp(Math.floor(st.tileY), 0, worldData.size - 1);
    const pIdx = pGy * worldData.size + pGx;
    const initWeather = this.weather.sampleAtmosphere(
      worldData.biome[pIdx] as BiomeId,
      worldData.elevTier[pIdx],
      initialSeason
    );
    this.syncChunkAppearance(initialSeason, initWeather);

    const sp = tileToScreen(st.tileX, st.tileY, st.visualElevTier);
    this.cameraTarget.x = sp.x;
    this.cameraTarget.y = sp.y - 22;
    this.cameras.main.centerOn(Math.round(this.cameraTarget.x), Math.round(this.cameraTarget.y));

    this.syncPlayerVisuals();

    // Synchronously bake ONLY tight on-screen diamond chunks so frame 1 is complete & instant;
    // the surrounding preload ring streams smoothly 1 chunk per frame right after.
    const cam = this.cameras.main;
    const wv = cam.worldView;
    const range = getVisibleChunkRange(
      wv.left,
      wv.top,
      wv.right,
      wv.bottom,
      0,
      112,
      140,
      220
    );
    for (let cy = range.minCy; cy <= range.maxCy; cy++) {
      for (let cx = range.minCx; cx <= range.maxCx; cx++) {
        if (isChunkInViewRect(cx, cy, wv.left, wv.top, wv.right, wv.bottom, 112, 140, 220)) {
          this.chunkManager.loadChunkImmediate(cx, cy, true);
        }
      }
    }

    this.wildlife.syncLoadedChunks(
      this.chunkManager.getLoadedChunksIterable(),
      this.chunkManager.getRevision()
    );

    this.autoSaveTimer = 0;
    this.dirtySaveTimer = -1;
    this.refreshInteractionTarget();
    this.emitHudSnapshot();
    this.emitDebugSnapshot();

    // If restarting fresh world inside Starter House OR resuming a saved interior session, launch InteriorScene cleanly
    const resumeBuildingId =
      starterBldId ??
      (this.worldState.activeInterior && this.worldState.placedBuildings.has(this.worldState.activeInterior.buildingId)
        ? this.worldState.activeInterior.buildingId
        : null);
    if (resumeBuildingId) {
      this.enterBuilding(resumeBuildingId, true);
    }
  }

  public getExplorationSystem(): ExplorationMapSystem | null {
    return this.exploration;
  }

  public setGenerationStatus(label: string): void {
    this.generationStatus = label;
    if (this.world) this.emitDebugSnapshot();
  }

  public setPaused(next: boolean): void {
    this.paused = next;
    this.pausedLightRendered = false;
    if (next) {
      clearSharedInputState(this.bridge.input);
      this.input.keyboard?.resetKeys();
    }
    this.hudDirty = true;
    this.emitHudSnapshot();
  }

  /**
   * V8 visual recovery hook: verifies procedural textures & loaded chunk ground canvases
   * after mobile app resume or WebGL context restoration so the player never sees a blank green screen.
   */
  public verifyVisualRecovery(force = false): void {
    const missingBase =
      !this.textures.exists('tree_stump') ||
      !this.textures.exists('shadow_tree') ||
      !this.textures.exists('target_reticle');
    if (force || this.contextLostFlag || missingBase) {
      this.contextLostFlag = false;
      try {
        resetGameTextureCache(this.game);
        ensureGameTextures(this, true);
        this.chunkManager?.rebuildAllChunkGroundTextures();
        if (this.playerSprite && this.textures.exists('player_sheet')) {
          this.lastAnimKey = '';
          this.syncPlayerVisuals();
        }
      } catch {
        // Guard against partial recovery while GPU context is still initializing
      }
    }
    try {
      this.scale.refresh();
      this.dayNight?.resize(this.scale.width, this.scale.height);
      if (this.world) {
        this.applyWorldCameraBounds(this.world);
      }
    } catch {
      // Ignore resize edge cases during teardown
    }
  }

  public setModalOpenState(anyBlockingModalOpen: boolean): void {
    this.modalBlocksMovement = anyBlockingModalOpen;
    if (anyBlockingModalOpen && this.placementKind) {
      this.cancelPlacement(true);
    }
  }

  public setDebugOpen(open: boolean): void {
    this.debugOpen = open;
    if (open && this.world) this.emitDebugSnapshot();
  }

  public setOpenWorkstation(objId: string | null, notifyReact = true): void {
    const prevId = this.openWorkstationId;
    if (prevId && prevId !== objId) {
      const prevObj = this.worldState.placedObjects.get(prevId);
      const prevVis = this.placedVisuals.get(prevId);
      if (prevObj?.kind === 'storage_chest' && prevVis) {
        prevVis.sprite.setTexture('ws_storage_chest_closed');
        audioManager.play('chest_close');
      }
    }

    this.openWorkstationId = objId;
    if (objId) {
      const obj = this.worldState.placedObjects.get(objId);
      const vis = this.placedVisuals.get(objId);
      if (obj?.kind === 'storage_chest' && vis) {
        vis.sprite.setTexture('ws_storage_chest_open');
        audioManager.play('chest_open');
      }
      if (notifyReact && obj) {
        this.bridge.onOpenWorkstation(obj.id, obj.kind);
      }
    } else if (notifyReact) {
      this.bridge.onOpenWorkstation(null, null);
    }
    this.hudDirty = true;
    this.emitHudSnapshot();
  }

  public adjustZoom(delta: number): number {
    this.targetZoom = clamp(
      Math.round((this.targetZoom + delta) * 100) / 100,
      WORLD_CONFIG.CAMERA.minZoom,
      WORLD_CONFIG.CAMERA.maxZoom
    );
    this.hudDirty = true;
    return this.targetZoom;
  }

  public getZoomLevel(): number {
    return this.targetZoom;
  }

  public updateAudioSettings(next: Partial<AudioSettings>): AudioSettings {
    return audioManager.updateSettings(next);
  }

  // --- Save Serialization ---

  public buildSaveData(): WorldSaveDataV5 | null {
    if (!this.world || !this.playerController) return null;
    const st = this.playerController.state;
    return {
      schemaVersion: BALANCE_CONFIG.SAVE_VERSION,
      worldGenVersion: this.world.worldGenVersion ?? BALANCE_CONFIG.WORLD_GEN_VERSION,
      seed: this.world.seed,
      worldSize: this.world.size,
      chunkSize: this.world.chunkSize,
      clock: {
        day: this.clock.day,
        minuteOfDay: this.clock.minuteOfDay,
      },
      player: {
        tileX: Math.round(st.tileX * 1000) / 1000,
        tileY: Math.round(st.tileY * 1000) / 1000,
        facing: st.facing,
        survival: { ...this.survival.state },
        inventory: cloneSlots(this.inventory.slots),
        equipment: {
          mainHand: cloneSlot(this.inventory.equipment.mainHand),
          offHand: cloneSlot(this.inventory.equipment.offHand),
        },
        selectedQuickFoodId: this.selectedQuickFoodId,
      },
      changes: this.worldState.serialize(),
      exploration: this.exploration?.serialize(),
      weather: this.weather.serialize(),
      cat: this.catCompanion?.serialize(),
      farming: this.farming?.serialize(),
      wildlife: this.wildlife?.serialize(),
      effects: this.spellEffects.serialize(),
      ecosystem: this.ecosystem?.buildSavePayload(),
      updatedAt: Date.now(),
    };
  }

  public markSaveDirty(): void {
    if (this.dirtySaveTimer < 0 || this.dirtySaveTimer > 2.5) {
      this.dirtySaveTimer = 2.5;
    }
  }

  /** Lightweight debounce for continuous exploration fog-of-war reveals while walking */
  private markExplorationDirty(): void {
    if (this.dirtySaveTimer < 0) {
      this.dirtySaveTimer = 10.0;
    }
  }

  public triggerManualSave(): void {
    const data = this.buildSaveData();
    if (!data) return;
    this.dirtySaveTimer = -1;
    this.autoSaveTimer = 0;
    this.bridge.onSaveRequested(data, true);
  }

  private flushSaveNow(): void {
    const data = this.buildSaveData();
    if (!data) return;
    this.dirtySaveTimer = -1;
    this.autoSaveTimer = 0;
    this.bridge.onSaveRequested(data, false);
  }

  // --- Inventory & Equipment Actions (called by React UI) ---

  private findValidDropSpot(
    originX: number,
    originY: number,
    originTier: number,
    scatterIndex: number,
    totalCount: number
  ): { tileX: number; tileY: number; elevTier: number } {
    if (!this.world) return { tileX: originX, tileY: originY, elevTier: originTier };
    const s = this.world.size;
    const baseAngle = scatterIndex * 2.39996 + (totalCount > 1 ? 0.35 : 0);

    for (let attempt = 0; attempt < 10; attempt++) {
      const ang = baseAngle + attempt * (Math.PI * 0.25);
      const dist = attempt === 0 && totalCount === 1 ? 0.38 : 0.48 + (attempt % 3) * 0.22;
      const tx = clamp(originX + Math.cos(ang) * dist, 2, s - 2);
      const ty = clamp(originY + Math.sin(ang) * dist, 2, s - 2);
      const gx = Math.floor(tx);
      const gy = Math.floor(ty);
      const idx = gy * s + gx;
      if (this.world.waterType[idx] !== WaterType.None) continue;
      const tier = this.world.elevTier[idx];
      if (Math.abs(tier - originTier) > 1) continue;
      return { tileX: tx, tileY: ty, elevTier: tier };
    }

    const gx = clamp(Math.floor(originX), 2, s - 2);
    const gy = clamp(Math.floor(originY), 2, s - 2);
    return {
      tileX: clamp(originX, 2, s - 2),
      tileY: clamp(originY, 2, s - 2),
      elevTier: this.world.elevTier[gy * s + gx],
    };
  }

  private spawnWorldDropBatch(
    itemId: string,
    quantity: number,
    originX: number,
    originY: number,
    originTier: number,
    slotOffset = 0,
    totalSlots = 1
  ): void {
    const qty = Math.max(0, Math.floor(quantity));
    if (qty <= 0) return;

    const pieces = Math.min(qty, 4);
    const basePerPiece = Math.floor(qty / pieces);
    let rem = qty % pieces;
    const delayMs = BALANCE_CONFIG.INTERACTION.DROP_PICKUP_DELAY_SEC * 1000;

    for (let i = 0; i < pieces; i++) {
      const pieceQty = basePerPiece + (rem > 0 ? 1 : 0);
      if (rem > 0) rem--;
      const spot = this.findValidDropSpot(
        originX,
        originY,
        originTier,
        slotOffset + i,
        Math.max(totalSlots, pieces)
      );
      const drop = this.worldState.spawnDroppedItem(
        itemId,
        pieceQty,
        spot.tileX,
        spot.tileY,
        spot.elevTier,
        delayMs
      );
      this.createDroppedVisual(drop, { tileX: originX, tileY: originY, elevTier: originTier });
    }
  }

  private giveOrDropItem(itemId: string, quantity: number): { added: number; dropped: number } {
    const res = this.inventory.addItem(itemId, quantity);
    if (res.added > 0) {
      const def = getItemDef(itemId);
      this.bridge.onResourceGain?.(itemId, def?.name ?? itemId, res.added);
    }
    if (res.overflow > 0 && this.playerController && this.world) {
      const st = this.playerController.state;
      const tier = this.playerController.sampleTier(st.tileX, st.tileY);
      this.spawnWorldDropBatch(itemId, res.overflow, st.tileX, st.tileY, tier);
    }
    return { added: res.added, dropped: res.overflow };
  }

  public selectQuickFood(itemId: string | null): void {
    if (itemId === null) {
      this.selectedQuickFoodId = null;
      this.markSaveDirty();
      this.emitHudSnapshot();
      return;
    }
    const def = getItemDef(itemId);
    if (!def || (def.category !== 'food' && def.category !== 'drink') || !def.consume) return;
    this.selectedQuickFoodId = def.id;
    this.bridge.onToast(`Quick Slot: ${def.name}`, 'info');
    this.markSaveDirty();
    this.emitHudSnapshot();
  }

  public consumeQuickFood(): boolean {
    if (this.paused || this.survival.state.isDead || this.isSleepTransition) return false;
    if (!this.selectedQuickFoodId) {
      audioManager.play('blocked');
      this.bridge.onToast('Hold Food slot to choose food', 'warn');
      return false;
    }
    const def = getItemDef(this.selectedQuickFoodId);
    const slotIdx = this.inventory.slots.findIndex(
      (s) => s !== null && s.itemId === this.selectedQuickFoodId
    );
    if (slotIdx === -1) {
      audioManager.play('blocked');
      this.bridge.onToast(
        `No ${def?.name ?? 'food'} in bag — hold Food slot to switch`,
        'warn'
      );
      return false;
    }
    return this.consumeInventorySlot(slotIdx);
  }

  public consumeInventorySlot(slotIndex: number): boolean {
    if (this.survival.state.isDead || this.isSleepTransition) return false;
    const slot = this.inventory.slots[slotIndex];
    if (!slot) return false;
    const def = getItemDef(slot.itemId);
    if (!def?.consume) return false;

    const isDrink = def.category === 'drink' || def.subCategory === 'magical_drinks';
    const hasBuffs = Boolean(def.consume.effects && def.consume.effects.length > 0);
    // Enforce hunger-full validation for pure foods (drinks & spells can always be drunk for hydration/buffs)
    if (!isDrink && !hasBuffs && (def.consume.hunger ?? 0) > 0 && this.survival.isHungerFull()) {
      audioManager.play('blocked');
      this.bridge.onToast('Hunger is full', 'warn');
      return false;
    }

    const consumedId = this.inventory.consumeFromSlot(slotIndex);
    if (!consumedId) {
      audioManager.play('blocked');
      this.bridge.onToast('Inventory full — cannot hold empty container', 'warn');
      return false;
    }

    this.survival.applyConsumeEffect(def.consume);
    const buffNotes: string[] = [];
    if (def.consume.effects && def.consume.effects.length > 0) {
      for (const effApp of def.consume.effects) {
        const applied = this.spellEffects.applyEffect(effApp);
        buffNotes.push(`${applied.label} (${Math.round(applied.remainingSec)}s)`);
      }
    }

    audioManager.play(isDrink ? 'drink' : 'eat');

    if (this.playerController && !this.playerController.state.isSwimming) {
      this.playerController.startAction(
        isDrink ? 'drink' : 'eat',
        isDrink ? BALANCE_CONFIG.INTERACTION.DRINK_SEC : BALANCE_CONFIG.INTERACTION.EAT_SEC
      );
    }

    const parts: string[] = [];
    if (def.consume.hunger) parts.push(`+${def.consume.hunger} food`);
    if (def.consume.thirst) parts.push(`+${def.consume.thirst} water`);
    if (def.consume.stamina) parts.push(`+${def.consume.stamina} stam`);
    if (def.consume.health) parts.push(`+${def.consume.health} hp`);
    if (buffNotes.length > 0) parts.push(...buffNotes);
    this.bridge.onToast(`${def.name}: ${parts.join(', ') || 'Active'}`, 'gain');

    this.markSaveDirty();
    this.emitHudSnapshot();
    return true;
  }

  public equipInventorySlot(
    slotIndex: number,
    target: 'mainHand' | 'offHand' = 'mainHand'
  ): void {
    if (this.inventory.equipFromSlot(slotIndex, target)) {
      audioManager.play('pickup');
      this.markSaveDirty();
      this.refreshInteractionTarget();
      this.emitHudSnapshot();
    } else {
      audioManager.play('blocked');
      this.bridge.onToast('Cannot equip that item there', 'warn');
    }
  }

  public unequipSlot(target: 'mainHand' | 'offHand'): void {
    if (this.inventory.unequip(target)) {
      audioManager.play('pickup');
      this.markSaveDirty();
      this.refreshInteractionTarget();
      this.emitHudSnapshot();
    } else {
      audioManager.play('blocked');
      this.bridge.onToast('Bag is full — free a slot first', 'warn');
    }
  }

  public moveInventorySlot(srcIdx: number, dstIdx: number): void {
    if (moveOrMergeBetweenSlots(this.inventory.slots, srcIdx, this.inventory.slots, dstIdx)) {
      this.markSaveDirty();
      this.emitHudSnapshot();
    }
  }

  public splitInventorySlot(idx: number): void {
    if (splitStackInSlots(this.inventory.slots, idx)) {
      audioManager.play('pickup', 0.6);
      this.markSaveDirty();
      this.emitHudSnapshot();
    } else {
      audioManager.play('blocked', 0.5);
      this.bridge.onToast('Need an empty slot & stack >= 2 to split', 'warn');
    }
  }

  public dropInventorySlot(idx: number): void {
    if (!this.playerController || !this.world) return;
    const s = this.inventory.slots[idx];
    if (!s) return;
    const st = this.playerController.state;
    const tier = this.playerController.sampleTier(st.tileX, st.tileY);
    const off = this.facingOffset(st.facing, 0.72);
    const tx = clamp(st.tileX + off.dx, 2, this.world.size - 2);
    const ty = clamp(st.tileY + off.dy, 2, this.world.size - 2);
    const drop = this.worldState.spawnDroppedItem(s.itemId, s.quantity, tx, ty, tier);
    this.inventory.slots[idx] = null;
    this.createDroppedVisual(drop);
    audioManager.play('place_object', 0.6);
    const def = getItemDef(s.itemId);
    this.bridge.onToast(`Dropped ${def?.name ?? s.itemId} ×${s.quantity}`, 'info');
    this.markSaveDirty();
    this.emitHudSnapshot();
  }

  // --- Crafting (Hand & Crafting Table) ---

  public craftRecipe(recipeId: string, station: RecipeStation): boolean {
    if (this.survival.state.isDead || this.isSleepTransition) return false;
    const now = performance.now();
    if (now < this.craftCooldownUntil) return false;

    const recipe = getRecipeDef(recipeId);
    if (!recipe) return false;
    if (station === 'hand' && recipe.station !== 'hand') return false;
    if (
      station === 'crafting_table' &&
      recipe.station !== 'hand' &&
      recipe.station !== 'crafting_table'
    ) {
      return false;
    }

    // Verify exact required ingredients before removing anything
    for (const ing of recipe.ingredients) {
      if (this.inventory.countItem(ing.itemId) < ing.quantity) {
        audioManager.play('blocked');
        this.bridge.onToast('Missing required materials', 'warn');
        return false;
      }
    }

    // Consume ingredients atomically
    for (const ing of recipe.ingredients) {
      this.inventory.removeItem(ing.itemId, ing.quantity);
    }

    // Deliver result safely (overflow drops on ground, never lost)
    const outRes = this.giveOrDropItem(recipe.outputItemId, recipe.outputQuantity);
    if (recipe.byproductItemId && recipe.byproductQuantity) {
      this.giveOrDropItem(recipe.byproductItemId, recipe.byproductQuantity);
    }

    this.craftCooldownUntil = now + 220;
    audioManager.play('craft');

    if (this.playerController && !this.playerController.state.isSwimming) {
      this.playerController.startAction('craft', BALANCE_CONFIG.INTERACTION.CRAFT_ANIM_SEC);
    }

    const outDef = getItemDef(recipe.outputItemId);
    const dropNote = outRes.dropped > 0 ? ` (${outRes.dropped} dropped)` : '';
    this.bridge.onToast(
      `Crafted ${outDef?.name ?? recipe.name} ×${recipe.outputQuantity}${dropNote}`,
      'gain'
    );

    this.markSaveDirty();
    this.emitHudSnapshot();
    return true;
  }

  // --- Unified V7.2 Placement System (Buildings, Furniture, Workstations, Fences, Gates, Floor Tiles & Lights) ---

  private getFloorTileCatalogCost(tileItemId: string): Array<{ itemId: string; quantity: number }> {
    const recipe = getRecipeDef(`craft_${tileItemId}`) ?? getRecipeDef(tileItemId);
    if (recipe && recipe.ingredients.length > 0) {
      return recipe.ingredients.map((i) => ({ itemId: i.itemId, quantity: Math.max(1, Math.ceil(i.quantity / Math.max(1, recipe.outputQuantity))) }));
    }
    const spec = getItemDef(tileItemId)?.tileSpec;
    if (spec?.pattern === 'wood') return [{ itemId: 'plank', quantity: 1 }];
    if (spec?.pattern === 'brick' || spec?.pattern === 'stone' || spec?.pattern === 'cobble' || spec?.pattern === 'marble') {
      return [{ itemId: 'stone', quantity: 1 }];
    }
    return [{ itemId: 'dirt', quantity: 1 }];
  }

  public startPlacement(itemIdOrKind: string): boolean {
    if (this.survival.state.isDead || this.isSleepTransition) return false;
    if (this.inventory.countItem(itemIdOrKind) < 1) {
      audioManager.play('blocked');
      this.bridge.onToast('You do not have that item', 'warn');
      return false;
    }

    const inInt = Boolean(this.worldState.activeInterior);
    if (this.placementEngine.startItemPlacement(itemIdOrKind, inInt)) {
      const peSt = this.placementEngine.state!;
      if (peSt.category === 'building' && inInt) {
        this.placementEngine.cancel();
        this.bridge.onToast('Place buildings outdoors in the world', 'warn');
        return false;
      }
      this.setOpenWorkstation(null, true);
      this.inspectedPlotCoords = null;
      this.placementKind = getItemDef(itemIdOrKind)?.workstationKind ?? 'decor';
      this.placementItemId = itemIdOrKind;
      this.placementIsTile = peSt.category === 'tile';
      this.placementPinnedByPointer = false;
      if (inInt) {
        this.snapInteriorPlacementAheadOfPlayer();
      } else {
        this.snapPlacementAheadOfPlayer();
      }
      this.evaluatePlacementValidity();
      this.hudDirty = true;
      this.emitActiveHudSnapshot();
      return true;
    }

    audioManager.play('blocked');
    this.bridge.onToast('That item cannot be placed here', 'warn');
    return false;
  }

  public startBuildingPlacement(buildingId: string): boolean {
    if (this.survival.state.isDead || this.isSleepTransition) return false;
    if (this.worldState.activeInterior) {
      audioManager.play('blocked');
      this.bridge.onToast('Exit building to place exterior structures', 'warn');
      return false;
    }
    const bDef = getBuildingDef(buildingId);
    if (!bDef) return false;
    for (const c of bDef.cost) {
      if (this.inventory.countItem(c.itemId) < c.quantity) {
        audioManager.play('blocked');
        this.bridge.onToast(`Missing ${getItemDef(c.itemId)?.name ?? c.itemId}`, 'warn');
        return false;
      }
    }

    this.setOpenWorkstation(null, true);
    this.inspectedPlotCoords = null;
    this.placementEngine.startBuildingPlacement(buildingId);
    this.placementKind = 'decor';
    this.placementItemId = buildingId;
    this.placementIsTile = false;
    this.placementPinnedByPointer = false;
    this.snapPlacementAheadOfPlayer();
    this.evaluatePlacementValidity();
    this.hudDirty = true;
    this.emitHudSnapshot();
    return true;
  }

  public startFurnitureCatalogPlacement(furnitureId: string): boolean {
    if (this.survival.state.isDead || this.isSleepTransition) return false;
    const fDef = getFurnitureDef(furnitureId);
    if (!fDef) return false;
    const inInt = Boolean(this.worldState.activeInterior);
    if (!inInt && !fDef.canPlaceOutdoors) {
      audioManager.play('blocked');
      this.bridge.onToast('Enter a building interior to place this furniture', 'warn');
      return false;
    }
    for (const c of fDef.cost) {
      if (this.inventory.countItem(c.itemId) < c.quantity) {
        audioManager.play('blocked');
        this.bridge.onToast(`Missing ${getItemDef(c.itemId)?.name ?? c.itemId}`, 'warn');
        return false;
      }
    }

    this.setOpenWorkstation(null, true);
    this.inspectedPlotCoords = null;
    this.placementEngine.startFurniturePlacement(fDef, 'catalog', inInt);
    this.placementKind = getItemDef(furnitureId)?.workstationKind ?? 'decor';
    this.placementItemId = furnitureId;
    this.placementIsTile = false;
    this.placementPinnedByPointer = false;
    if (inInt) {
      this.snapInteriorPlacementAheadOfPlayer();
    } else {
      this.snapPlacementAheadOfPlayer();
    }
    this.evaluatePlacementValidity();
    this.hudDirty = true;
    this.emitActiveHudSnapshot();
    return true;
  }

  public startFloorTileCatalogPlacement(tileItemId: string): boolean {
    if (this.survival.state.isDead || this.isSleepTransition) return false;
    const def = getItemDef(tileItemId);
    if (!def?.tileSpec) return false;
    const costs = this.getFloorTileCatalogCost(tileItemId);
    for (const c of costs) {
      if (this.inventory.countItem(c.itemId) < c.quantity) {
        audioManager.play('blocked');
        this.bridge.onToast(`Need ${getItemDef(c.itemId)?.name ?? c.itemId} ×${c.quantity}`, 'warn');
        return false;
      }
    }
    const inInt = Boolean(this.worldState.activeInterior);
    this.placementEngine.state = {
      active: true,
      category: 'tile',
      targetId: tileItemId,
      label: def.name,
      sourceMode: 'catalog',
      tileX: 0,
      tileY: 0,
      rotation: 0,
      footprintW: 1,
      footprintH: 1,
      valid: false,
      reason: 'Choose tile',
      elevTier: 0,
      inInterior: inInt,
    };
    this.placementKind = 'decor';
    this.placementItemId = tileItemId;
    this.placementIsTile = true;
    this.placementPinnedByPointer = false;
    if (inInt) {
      this.snapInteriorPlacementAheadOfPlayer();
    } else {
      this.snapPlacementAheadOfPlayer();
    }
    this.evaluatePlacementValidity();
    this.hudDirty = true;
    this.emitActiveHudSnapshot();
    return true;
  }

  public rotatePlacement(): void {
    const st = this.placementEngine.state;
    if (!st) return;
    if (this.placementEngine.rotateCW()) {
      audioManager.play('pickup', 0.45);
      this.evaluatePlacementValidity();
      this.hudDirty = true;
      this.emitActiveHudSnapshot();
    } else {
      this.bridge.onToast('Rotation not needed for this object', 'info');
    }
  }

  public updateInteriorPlacementCoords(gx: number, gy: number): void {
    const peSt = this.placementEngine.state;
    if (!peSt) return;
    peSt.tileX = gx;
    peSt.tileY = gy;
    this.placementTileX = gx + 0.5;
    this.placementTileY = gy + 0.5;
    this.placementPinnedByPointer = true;
    this.evaluatePlacementValidity();
    this.emitActiveHudSnapshot();
  }

  private snapInteriorPlacementAheadOfPlayer(): void {
    const intScene = this.getActiveInteriorScene();
    const peSt = this.placementEngine.state;
    if (!intScene || !peSt) return;
    const bld = intScene.getBuilding();
    if (!bld) return;
    const p = intScene.getPlayerPosition();
    const off = this.facingOffset(p.facing, 1.45);
    const gx = clamp(Math.floor(p.tileX + off.dx), 0, Math.max(0, bld.interior.width - peSt.footprintW));
    const gy = clamp(Math.floor(p.tileY + off.dy), 0, Math.max(0, bld.interior.height - peSt.footprintH));
    peSt.tileX = gx;
    peSt.tileY = gy;
    this.placementTileX = gx + 0.5;
    this.placementTileY = gy + 0.5;
  }

  public cancelPlacement(silent = false): void {
    const hadAny = Boolean(this.placementKind || this.placementEngine.state);
    if (!hadAny) return;
    this.placementEngine.cancel();
    this.placementKind = null;
    this.placementItemId = null;
    this.placementIsTile = false;
    this.placementPinnedByPointer = false;
    this.placementGhost?.setVisible(false);
    this.placementOverlayGraphics?.clear();
    this.hudDirty = true;
    if (!silent) this.emitActiveHudSnapshot();
  }

  public confirmPlacement(): boolean {
    const peSt = this.placementEngine.state;
    if (!peSt) return false;
    this.evaluatePlacementValidity();
    if (!peSt.valid) {
      audioManager.play('blocked');
      this.bridge.onToast(peSt.reason || 'Invalid placement spot', 'warn');
      return false;
    }

    // Check & deduct costs ONLY ON CONFIRM!
    const consumeCatalogCosts = (costs: ReadonlyArray<{ itemId: string; quantity: number }>): boolean => {
      for (const c of costs) {
        if (this.inventory.countItem(c.itemId) < c.quantity) {
          audioManager.play('blocked');
          this.bridge.onToast(`Missing ${getItemDef(c.itemId)?.name ?? c.itemId}`, 'warn');
          return false;
        }
      }
      for (const c of costs) {
        this.inventory.removeItem(c.itemId, c.quantity);
      }
      return true;
    };

    const hasRemainingCost = (): boolean => {
      if (peSt.sourceMode === 'inventory') return this.inventory.countItem(peSt.targetId) >= 1;
      if (peSt.category === 'tile') {
        return this.getFloorTileCatalogCost(peSt.targetId).every((c) => this.inventory.countItem(c.itemId) >= c.quantity);
      }
      const fDef = getFurnitureDef(peSt.targetId);
      if (fDef) return fDef.cost.every((c) => this.inventory.countItem(c.itemId) >= c.quantity);
      return false;
    };

    // --- A. Interior Placement ---
    if (peSt.inInterior && this.worldState.activeInterior) {
      const bldId = this.worldState.activeInterior.buildingId;
      const bld = this.worldState.placedBuildings.get(bldId);
      const intScene = this.getActiveInteriorScene();
      if (!bld || !intScene) return false;

      if (peSt.category === 'tile') {
        if (peSt.sourceMode === 'inventory') {
          if (!this.inventory.removeItem(peSt.targetId, 1)) return false;
        } else {
          if (!consumeCatalogCosts(this.getFloorTileCatalogCost(peSt.targetId))) return false;
        }
        const existingIdx = bld.interior.floorTiles.findIndex((f) => f.gx === peSt.tileX && f.gy === peSt.tileY);
        if (existingIdx >= 0) {
          bld.interior.floorTiles[existingIdx].tileItemId = peSt.targetId;
        } else {
          bld.interior.floorTiles.push({ gx: peSt.tileX, gy: peSt.tileY, tileItemId: peSt.targetId });
        }
        intScene.refreshRoomLayout();
        audioManager.play('place_object');
        this.bridge.onToast(`Laid ${peSt.label}`, 'gain');
      } else {
        const furnDef = getFurnitureDef(peSt.targetId);
        if (peSt.sourceMode === 'inventory') {
          if (!this.inventory.removeItem(peSt.targetId, 1)) return false;
        } else if (furnDef) {
          if (!consumeCatalogCosts(furnDef.cost)) return false;
        } else {
          return false;
        }
        this.worldState.addFurnitureToBuilding(bld.id, peSt.targetId, peSt.tileX, peSt.tileY, peSt.rotation);
        intScene.refreshFurnitureVisuals();
        audioManager.play('place_object');
        this.bridge.onToast(`Placed ${peSt.label}`, 'gain');
      }

      const continuous = peSt.category === 'tile' || peSt.category === 'light';
      if (!continuous || !hasRemainingCost()) {
        this.cancelPlacement(true);
      } else {
        this.evaluatePlacementValidity();
      }
      this.markSaveDirty();
      this.emitActiveHudSnapshot();
      return true;
    }

    // --- B. Exterior Placement ---
    if (!this.world || !this.playerController) return false;

    if (peSt.category === 'building') {
      const bDef = getBuildingDef(peSt.targetId);
      if (!bDef) return false;
      if (!consumeCatalogCosts(bDef.cost)) return false;
      const bld = this.worldState.createPlacedBuilding(
        bDef.id,
        peSt.tileX,
        peSt.tileY,
        peSt.elevTier,
        peSt.rotation,
        this.clock.day
      );
      if (bld) {
        this.createBuildingVisual(bld);
        const metrics = getRotatedBuildingMetrics(bDef, bld.rotation);
        this.effects?.spawnHarvestPuff(
          bld.tileX + metrics.footprintW * 0.5,
          bld.tileY + metrics.footprintH * 0.5,
          bld.elevTier,
          0xe2c799
        );
      }
      audioManager.play('place_object');
      this.bridge.onToast(`Built ${bDef.name}!`, 'gain');
      this.cancelPlacement(true);
      this.markSaveDirty();
      this.refreshInteractionTarget();
      this.emitHudSnapshot();
      return true;
    }

    if (peSt.category === 'tile') {
      if (peSt.sourceMode === 'inventory') {
        if (!this.inventory.removeItem(peSt.targetId, 1)) return false;
      } else {
        if (!consumeCatalogCosts(this.getFloorTileCatalogCost(peSt.targetId))) return false;
      }
      this.worldState.setPlacedTile(peSt.tileX, peSt.tileY, peSt.targetId);
      this.chunkManager?.invalidateChunkAtTile(peSt.tileX, peSt.tileY);
      audioManager.play('place_object');
      this.effects?.spawnHarvestPuff(peSt.tileX + 0.5, peSt.tileY + 0.5, peSt.elevTier, 0xb8b2a6);
      this.bridge.onToast(`Laid ${peSt.label}`, 'gain');
    } else {
      const furnDef = getFurnitureDef(peSt.targetId);
      if (peSt.sourceMode === 'inventory') {
        if (!this.inventory.removeItem(peSt.targetId, 1)) return false;
      } else if (furnDef) {
        if (!consumeCatalogCosts(furnDef.cost)) return false;
      } else {
        return false;
      }
      const def = getItemDef(peSt.targetId);
      const kind: WorkstationKind =
        def?.workstationKind ??
        (furnDef?.fnKind === 'light'
          ? 'lantern'
          : furnDef?.fnKind === 'sleep'
            ? 'bed'
            : furnDef?.fnKind === 'storage'
              ? 'storage_chest'
              : 'decor');
      const obj = this.worldState.createPlacedObject(
        kind,
        peSt.tileX + 0.5,
        peSt.tileY + 0.5,
        peSt.elevTier,
        peSt.targetId,
        peSt.rotation
      );
      this.createPlacedVisual(obj);
      if (kind === 'fence' || kind === 'gate') {
        this.resyncAdjacentFenceVisuals(peSt.tileX, peSt.tileY);
      }
      audioManager.play('place_object');
      this.effects?.spawnHarvestPuff(obj.tileX, obj.tileY, peSt.elevTier, 0xd8c39e);
      this.bridge.onToast(`Placed ${peSt.label}`, 'gain');
    }

    const continuous =
      peSt.category === 'tile' ||
      peSt.category === 'fence' ||
      peSt.category === 'gate' ||
      peSt.category === 'light';
    if (!continuous || !hasRemainingCost()) {
      this.cancelPlacement(true);
    } else {
      this.evaluatePlacementValidity();
    }

    this.markSaveDirty();
    this.refreshInteractionTarget();
    this.emitHudSnapshot();
    return true;
  }

  private facingOffset(dir: FacingDirection, dist: number): { dx: number; dy: number } {
    // 2:1 isometric visual cardinal directions in tile coordinates
    switch (dir) {
      case 'right':
        return { dx: dist * 0.707, dy: -dist * 0.707 };
      case 'left':
        return { dx: -dist * 0.707, dy: dist * 0.707 };
      case 'up':
        return { dx: -dist * 0.707, dy: -dist * 0.707 };
      case 'down':
      default:
        return { dx: dist * 0.707, dy: dist * 0.707 };
    }
  }

  private snapPlacementAheadOfPlayer(): void {
    if (!this.playerController || !this.world) return;
    const st = this.playerController.state;
    const peSt = this.placementEngine.state;
    const dist = peSt?.category === 'building' ? 2.6 : 1.55;
    const off = this.facingOffset(st.facing, dist);
    const gx = clamp(Math.floor(st.tileX + off.dx), 2, this.world.size - 3);
    const gy = clamp(Math.floor(st.tileY + off.dy), 2, this.world.size - 3);
    this.placementTileX = gx + 0.5;
    this.placementTileY = gy + 0.5;
    if (peSt) {
      peSt.tileX = gx;
      peSt.tileY = gy;
    }
  }

  private evaluatePlacementValidity(): void {
    const peSt = this.placementEngine.state;
    if (!peSt) {
      this.placementValid = false;
      this.placementReason = 'Unavailable';
      return;
    }
    if (peSt.inInterior && this.worldState.activeInterior) {
      const bld = this.worldState.placedBuildings.get(this.worldState.activeInterior.buildingId);
      const intScene = this.getActiveInteriorScene();
      if (!bld || !intScene) {
        peSt.valid = false;
        peSt.reason = 'Interior unavailable';
        this.placementValid = false;
        this.placementReason = peSt.reason;
        return;
      }
      const pad = intScene.getExitPadCoords();
      this.placementEngine.evaluateInterior({
        building: bld,
        exitPadTileX: pad.tileX,
        exitPadTileY: pad.tileY,
      });
      this.placementValid = peSt.valid;
      this.placementReason = peSt.reason;
      return;
    }

    if (!this.world || !this.playerController || !this.chunkManager) {
      peSt.valid = false;
      peSt.reason = 'World unavailable';
      this.placementValid = false;
      this.placementReason = peSt.reason;
      return;
    }

    this.placementEngine.evaluateExterior(
      {
        world: this.world,
        worldState: this.worldState,
        farming: this.farming!,
        ecosystem: this.ecosystem ?? undefined,
        getChunkPropsAt: (gx, gy) => this.chunkManager!.getNearbyProps(gx + 0.5, gy + 0.5),
      },
      this.playerController.state.tileX,
      this.playerController.state.tileY
    );
    this.placementValid = peSt.valid;
    this.placementReason = peSt.reason;
  }

  private resyncAdjacentFenceVisuals(centerGx: number, centerGy: number): void {
    const offsets: Array<[number, number]> = [
      [0, 0],
      [0, -1],
      [1, 0],
      [0, 1],
      [-1, 0],
    ];
    for (const [ox, oy] of offsets) {
      const gx = centerGx + ox;
      const gy = centerGy + oy;
      for (const obj of this.worldState.placedObjects.values()) {
        if ((obj.kind === 'fence' || obj.kind === 'gate') && Math.floor(obj.tileX) === gx && Math.floor(obj.tileY) === gy) {
          const vis = this.placedVisuals.get(obj.id);
          if (vis) {
            const mask = this.worldState.getFenceConnectionMask(gx, gy);
            if (obj.kind === 'gate') {
              vis.sprite.setTexture(ensureGateTexture(this, obj.itemId ?? 'wood_gate', mask, Boolean(obj.gateOpen)));
            } else {
              vis.sprite.setTexture(ensureFenceTexture(this, obj.itemId ?? 'wood_fence', mask));
            }
          }
        }
      }
    }
  }

  public removePlacedTileAtPlayer(): void {
    if (!this.playerController) return;
    const gx = Math.floor(this.playerController.state.tileX);
    const gy = Math.floor(this.playerController.state.tileY);
    const removed = this.worldState.removePlacedTile(gx, gy);
    if (!removed) return;
    this.chunkManager?.invalidateChunkAtTile(gx, gy);
    this.giveOrDropItem(removed.tileItemId, 1);
    audioManager.play('pickup');
    const def = getItemDef(removed.tileItemId);
    this.bridge.onToast(`Lifted ${def?.name ?? removed.tileItemId}`, 'info');
    this.markSaveDirty();
    this.emitHudSnapshot();
  }

  public removeWorkstation(objId: string): void {
    const { removed, returnedItems } = this.worldState.removePlacedObject(objId);
    if (!removed) return;

    this.destroyPlacedVisual(objId);
    if (removed.kind === 'fence' || removed.kind === 'gate') {
      this.resyncAdjacentFenceVisuals(Math.floor(removed.tileX), Math.floor(removed.tileY));
    }
    if (this.openWorkstationId === objId) {
      this.setOpenWorkstation(null, true);
    }

    let droppedAny = 0;
    for (const item of returnedItems) {
      const r = this.giveOrDropItem(item.itemId, item.quantity);
      droppedAny += r.dropped;
    }

    audioManager.play('pickup');
    const itemId = removed.itemId ?? removed.kind;
    const def = getItemDef(itemId);
    this.bridge.onToast(
      droppedAny > 0
        ? `Picked up ${def?.name ?? itemId} (${droppedAny} overflow dropped)`
        : `Picked up ${def?.name ?? itemId}`,
      'info'
    );
    this.markSaveDirty();
    this.refreshInteractionTarget();
    this.emitHudSnapshot();
  }

  // --- V7.2 Interior Scene, Building, Chest, Landmark, Light & Map Marker APIs ---

  public isPausedState(): boolean {
    return this.paused;
  }

  public isPausedOrModalBlocked(): boolean {
    return this.paused || this.modalBlocksMovement || this.isSleepTransition;
  }

  public getActiveInteriorScene(): InteriorScene | null {
    if (!this.worldState.activeInterior || !this.scene.isActive('InteriorScene')) {
      return null;
    }
    return this.scene.get('InteriorScene') as InteriorScene;
  }

  public emitActiveHudSnapshot(): void {
    const intScene = this.getActiveInteriorScene();
    if (intScene) {
      intScene.emitInteriorHud();
    } else {
      this.emitHudSnapshot();
    }
  }

  public enterBuilding(buildingId: string, skipSaveFlush = false): boolean {
    if (!this.world || !this.playerController || this.survival.state.isDead || this.isSleepTransition) {
      return false;
    }
    const bld = this.worldState.placedBuildings.get(buildingId);
    const def = bld ? getBuildingDef(bld.buildingId) : undefined;
    if (!bld || !def) return false;
    if (!def.hasInterior) {
      this.bridge.onOpenBuildingModal?.(buildingId);
      return false;
    }

    this.cancelPlacement(true);
    this.setOpenWorkstation(null, true);
    this.inspectedPlotCoords = null;
    this.bridge.onOpenBuildingModal?.(null);

    const st = this.playerController.state;
    const metrics = getRotatedBuildingMetrics(def, bld.rotation);
    const doorX = bld.tileX + metrics.entranceDX + 0.5;
    const doorY = bld.tileY + metrics.entranceDY + 0.5;
    if (!skipSaveFlush || !this.worldState.activeInterior) {
      this.worldState.activeInterior = {
        buildingId: bld.id,
        returnTileX: skipSaveFlush ? doorX : st.tileX,
        returnTileY: skipSaveFlush ? doorY : st.tileY,
        returnFacing: skipSaveFlush ? 'down' : st.facing,
      };
    }

    if (this.scene.isActive('InteriorScene')) {
      this.scene.stop('InteriorScene');
    }
    this.scene.sleep('EightScene');
    this.scene.launch('InteriorScene', {
      eight: this,
      buildingId: bld.id,
      bridge: this.bridge,
      spawnTileX: bld.interior.spawnTileX,
      spawnTileY: bld.interior.spawnTileY,
    });

    if (!skipSaveFlush) {
      audioManager.play('pickup', 0.78);
      this.markSaveDirty();
    }
    return true;
  }

  public exitInterior(): void {
    const active = this.worldState.activeInterior;
    this.cancelPlacement(true);
    this.bridge.onOpenBuiltStorageModal?.(null, null);
    this.bridge.onOpenLightCustomizer?.(null);
    this.bridge.onOpenBuildingModal?.(null);
    this.setOpenWorkstation(null, false);
    this.worldState.activeInterior = null;

    if (this.scene.isActive('InteriorScene') || this.scene.isSleeping('InteriorScene')) {
      this.scene.stop('InteriorScene');
    }
    if (this.scene.isSleeping('EightScene')) {
      this.scene.wake('EightScene');
    }

    if (this.playerController && this.world && active) {
      const bld = this.worldState.placedBuildings.get(active.buildingId);
      const bDef = bld ? getBuildingDef(bld.buildingId) : undefined;
      let rx = active.returnTileX;
      let ry = active.returnTileY;
      if (bld && bDef) {
        const m = getRotatedBuildingMetrics(bDef, bld.rotation);
        rx = bld.tileX + m.entranceDX + 0.5;
        ry = bld.tileY + m.entranceDY + 0.5;
      }
      const safe = this.playerController.validatePosition(rx, ry);
      this.playerController.teleportSafe(safe.tileX, safe.tileY, 'down');
      this.catCompanion?.snapToPlayerOnSleep(safe.tileX, safe.tileY);
      const sp = tileToScreen(safe.tileX, safe.tileY, this.playerController.state.visualElevTier);
      this.cameraTarget.x = sp.x;
      this.cameraTarget.y = sp.y - 22;
      this.cameras.main.centerOn(Math.round(this.cameraTarget.x), Math.round(this.cameraTarget.y));
      this.syncPlayerVisuals();
    }

    audioManager.play('pickup', 0.7);
    this.refreshInteractionTarget();
    this.markSaveDirty();
    this.emitHudSnapshot();
  }

  public stepSimulationFromInterior(rawDt: number): void {
    if (!this.world || this.paused || this.isSleepTransition || this.survival.state.isDead) {
      return;
    }
    this.clock.advance(rawDt);
    this.chunkManager?.setCurrentGameMin(this.clock.totalGameMinutes);

    const curTotalGameMin = this.clock.totalGameMinutes;
    const gameMinDelta = Math.max(0, curTotalGameMin - this.prevTotalGameMin);
    this.prevTotalGameMin = curTotalGameMin;
    const seasonSnap = this.seasonal.getSnapshot(this.clock.day, this.clock.minuteOfDay);

    if (this.spellEffects.tick(rawDt)) {
      this.hudDirty = true;
    }
    this.weather.update(rawDt, gameMinDelta, seasonSnap);
    if (gameMinDelta > 0) {
      this.farming?.tickGameMinutes(curTotalGameMin, seasonSnap, this.weather.current, this.spellEffects);
      if (this.ecosystem && this.chunkManager && this.playerController) {
        const pst = this.playerController.state;
        const sgx = clamp(Math.floor(pst.tileX), 0, this.world.size - 1);
        const sgy = clamp(Math.floor(pst.tileY), 0, this.world.size - 1);
        const sIdx = sgy * this.world.size + sgx;
        const extWeather = this.weather.sampleAtmosphere(
          this.world.biome[sIdx] as BiomeId,
          this.world.elevTier[sIdx],
          seasonSnap
        );
        this.ecosystem.advanceElapsedGameMin(
          gameMinDelta,
          curTotalGameMin,
          this.chunkManager.getLoadedEcoChunkKeys(),
          seasonSnap,
          extWeather
        );
      }
    }

    // Sheltered indoor survival step (no rain/cold/heat exposure)
    this.survival.update({
      dtSec: rawDt,
      biomeTempBase: 54,
      desertExposure: 0,
      clockTempOffset: 0,
      weatherTempOffset: 0,
      weatherExertionDrain: 0,
      inShallowWater: false,
      isSwimming: false,
      isRunning: false,
      isMoving: false,
      isBusyAction: false,
      nearbyHeatBonus: 12,
      onLava: false,
      effects: this.spellEffects,
    });

    const wsTick = this.worldState.tickWorkstations(rawDt);
    for (const changedId of wsTick.litStateChangedIds) {
      this.syncPlacedVisualLit(changedId);
      this.markSaveDirty();
    }

    this.regenTimer += rawDt;
    if (this.regenTimer >= 2.0) {
      this.regenTimer = 0;
      const regrown = this.worldState.collectRegrownNodes(curTotalGameMin, getRegenMinutesForNodeId);
      for (const id of regrown) this.chunkManager?.refreshNodeVisual(id);
    }

    if (this.dirtySaveTimer >= 0) {
      this.dirtySaveTimer -= rawDt;
      if (this.dirtySaveTimer <= 0) this.flushSaveNow();
    }
    this.autoSaveTimer += rawDt;
    if (this.autoSaveTimer >= BALANCE_CONFIG.AUTO_SAVE_INTERVAL_SEC) {
      this.flushSaveNow();
    }
  }

  public openInteriorFurnitureStorage(buildingId: string, furnitureId: string): void {
    audioManager.play('chest_open');
    this.bridge.onOpenBuiltStorageModal?.(buildingId, furnitureId);
    this.emitActiveHudSnapshot();
  }

  public openInteriorToolRack(buildingId: string, furnitureId: string): void {
    audioManager.play('pickup', 0.7);
    this.bridge.onOpenToolRackModal?.(buildingId, furnitureId);
    this.emitActiveHudSnapshot();
  }

  public openInteriorCraftingStation(): void {
    audioManager.play('pickup', 0.7);
    this.bridge.onToggleModal('craft');
  }

  public openLightCustomizer(req: LightCustomizerTarget): void {
    this.bridge.onOpenLightCustomizer?.(req);
  }

  public upgradeBuilding(buildingId: string): boolean {
    const bld = this.worldState.placedBuildings.get(buildingId);
    const def = bld ? getBuildingDef(bld.buildingId) : undefined;
    if (!bld || !def) return false;
    const nextTier = def.upgrades.find((u) => u.level === bld.level + 1);
    if (!nextTier) {
      audioManager.play('blocked');
      this.bridge.onToast('Building is already at maximum level', 'warn');
      return false;
    }

    for (const c of nextTier.cost) {
      if (this.inventory.countItem(c.itemId) < c.quantity) {
        audioManager.play('blocked');
        this.bridge.onToast(`Missing ${getItemDef(c.itemId)?.name ?? c.itemId}`, 'warn');
        return false;
      }
    }
    for (const c of nextTier.cost) {
      this.inventory.removeItem(c.itemId, c.quantity);
    }

    const res = this.worldState.upgradePlacedBuilding(buildingId);
    if (!res.ok) return false;

    this.refreshBuildingVisual(buildingId);
    const intScene = this.getActiveInteriorScene();
    if (intScene && intScene.getBuilding()?.id === buildingId) {
      intScene.refreshRoomLayout();
    }
    audioManager.play('craft');
    this.bridge.onToast(`Upgraded ${bld.customName || def.name} to Lv ${res.newLevel}!`, 'gain');
    this.markSaveDirty();
    this.emitActiveHudSnapshot();
    return true;
  }

  public renameBuilding(buildingId: string, name: string): void {
    const bld = this.worldState.placedBuildings.get(buildingId);
    if (!bld) return;
    const trimmed = name.trim().slice(0, 28);
    bld.customName = trimmed.length > 0 ? trimmed : undefined;
    this.markSaveDirty();
    this.emitActiveHudSnapshot();
  }

  public demolishBuilding(buildingId: string): boolean {
    const bld = this.worldState.placedBuildings.get(buildingId);
    if (!bld) return false;
    if (bld.isStarterHouse) {
      audioManager.play('blocked');
      this.bridge.onToast('Starter House cannot be demolished', 'warn');
      return false;
    }
    if (this.worldState.activeInterior?.buildingId === buildingId) {
      this.exitInterior();
    }
    const def = getBuildingDef(bld.buildingId);
    if (def) {
      for (const c of def.cost) {
        this.giveOrDropItem(c.itemId, Math.max(1, Math.floor(c.quantity * 0.75)));
      }
    }
    for (const s of bld.builtStorageSlots) {
      if (s && s.quantity > 0) this.giveOrDropItem(s.itemId, s.quantity);
    }
    for (const ft of bld.interior.floorTiles) {
      this.giveOrDropItem(ft.tileItemId, 1);
    }
    for (const furn of bld.interior.furniture) {
      this.giveOrDropItem(furn.furnitureId, 1);
      if (furn.slots) {
        for (const s of furn.slots) {
          if (s && s.quantity > 0) this.giveOrDropItem(s.itemId, s.quantity);
        }
      }
    }

    this.worldState.placedBuildings.delete(buildingId);
    this.destroyBuildingVisual(buildingId);
    if (this.worldState.activeWaypointMarkerId === `bld:${buildingId}`) {
      this.worldState.activeWaypointMarkerId = null;
    }
    this.bridge.onOpenBuildingModal?.(null);
    audioManager.play('pickup');
    this.bridge.onToast(`Dismantled ${bld.customName || def?.name || 'Building'}`, 'info');
    this.markSaveDirty();
    this.refreshInteractionTarget();
    this.emitHudSnapshot();
    return true;
  }

  private resolveStorageSlots(buildingId: string, furnitureId: string | null): InventorySlot[] | null {
    const bld = this.worldState.placedBuildings.get(buildingId);
    if (!bld) return null;
    if (!furnitureId) return bld.builtStorageSlots;
    const furn = bld.interior.furniture.find((f) => f.id === furnitureId);
    return furn?.slots ?? null;
  }

  public builtStorageMoveOrMerge(
    buildingId: string,
    furnitureId: string | null,
    srcArea: 'bag' | 'storage',
    srcIdx: number,
    dstArea: 'bag' | 'storage',
    dstIdx: number
  ): void {
    const storageSlots = this.resolveStorageSlots(buildingId, furnitureId);
    if (!storageSlots) return;
    const src = srcArea === 'bag' ? this.inventory.slots : storageSlots;
    const dst = dstArea === 'bag' ? this.inventory.slots : storageSlots;
    if (moveOrMergeBetweenSlots(src, srcIdx, dst, dstIdx)) {
      this.markSaveDirty();
      this.emitActiveHudSnapshot();
    }
  }

  public builtStorageQuickTransfer(
    buildingId: string,
    furnitureId: string | null,
    srcArea: 'bag' | 'storage',
    srcIdx: number
  ): void {
    const storageSlots = this.resolveStorageSlots(buildingId, furnitureId);
    if (!storageSlots) return;
    const src = srcArea === 'bag' ? this.inventory.slots : storageSlots;
    const dst = srcArea === 'bag' ? storageSlots : this.inventory.slots;
    const res = quickTransferSlot(src, srcIdx, dst);
    if (res.moved > 0) {
      audioManager.play('pickup', 0.65);
      this.markSaveDirty();
      this.emitActiveHudSnapshot();
    } else {
      audioManager.play('blocked', 0.6);
      this.bridge.onToast(srcArea === 'bag' ? 'Storage is full' : 'Bag is full', 'warn');
    }
  }

  public builtStorageSplitSlot(
    buildingId: string,
    furnitureId: string | null,
    area: 'bag' | 'storage',
    idx: number
  ): void {
    const storageSlots = this.resolveStorageSlots(buildingId, furnitureId);
    if (!storageSlots) return;
    const arr = area === 'bag' ? this.inventory.slots : storageSlots;
    if (splitStackInSlots(arr, idx)) {
      audioManager.play('pickup', 0.55);
      this.markSaveDirty();
      this.emitActiveHudSnapshot();
    }
  }

  public toolRackDepositFromBag(buildingId: string, furnitureId: string, bagSlotIdx: number): void {
    const rackSlots = this.resolveStorageSlots(buildingId, furnitureId);
    const bagSlot = this.inventory.slots[bagSlotIdx];
    if (!rackSlots || !bagSlot) return;
    const def = getItemDef(bagSlot.itemId);
    if (!def?.toolType && def?.category !== 'tool' && def?.subCategory !== 'tools' && def?.subCategory !== 'farming_equipment') {
      audioManager.play('blocked');
      this.bridge.onToast('Store tools or equipment on racks', 'warn');
      return;
    }
    const emptyIdx = rackSlots.findIndex((s) => s === null);
    if (emptyIdx === -1) {
      audioManager.play('blocked');
      this.bridge.onToast('Rack is full', 'warn');
      return;
    }
    rackSlots[emptyIdx] = cloneSlot(bagSlot);
    this.inventory.slots[bagSlotIdx] = null;
    audioManager.play('pickup', 0.75);
    this.markSaveDirty();
    this.emitActiveHudSnapshot();
  }

  public toolRackWithdrawToBag(buildingId: string, furnitureId: string, rackSlotIdx: number): void {
    const rackSlots = this.resolveStorageSlots(buildingId, furnitureId);
    if (!rackSlots) return;
    const slot = rackSlots[rackSlotIdx];
    if (!slot) return;
    const res = this.inventory.addItem(slot.itemId, slot.quantity);
    if (res.added <= 0) {
      audioManager.play('blocked');
      this.bridge.onToast('Bag is full', 'warn');
      return;
    }
    rackSlots[rackSlotIdx] = res.overflow > 0 ? { itemId: slot.itemId, quantity: res.overflow } : null;
    audioManager.play('pickup');
    this.markSaveDirty();
    this.emitActiveHudSnapshot();
  }

  public toolRackEquipSwapMainHand(buildingId: string, furnitureId: string, rackSlotIdx: number): void {
    const rackSlots = this.resolveStorageSlots(buildingId, furnitureId);
    if (!rackSlots) return;
    const rackSlot = rackSlots[rackSlotIdx];
    if (!rackSlot) return;
    const prevMain = cloneSlot(this.inventory.equipment.mainHand);
    this.inventory.equipment.mainHand = cloneSlot(rackSlot);
    rackSlots[rackSlotIdx] = prevMain;
    audioManager.play('pickup');
    this.bridge.onToast(`Equipped ${getItemDef(rackSlot.itemId)?.name ?? rackSlot.itemId}`, 'gain');
    this.markSaveDirty();
    this.emitActiveHudSnapshot();
  }

  public removeInteriorFurniture(buildingId: string, furnitureId: string): boolean {
    const removed = this.worldState.removeFurnitureFromBuilding(buildingId, furnitureId);
    if (!removed) return false;
    this.giveOrDropItem(removed.furnitureId, 1);
    if (removed.slots) {
      for (const s of removed.slots) {
        if (s && s.quantity > 0) this.giveOrDropItem(s.itemId, s.quantity);
      }
    }
    const intScene = this.getActiveInteriorScene();
    if (intScene && intScene.getBuilding()?.id === buildingId) {
      intScene.refreshFurnitureVisuals();
      intScene.emitInteriorHud();
    }
    audioManager.play('pickup');
    const fDef = getFurnitureDef(removed.furnitureId);
    this.bridge.onToast(`Picked up ${fDef?.name ?? removed.furnitureId}`, 'info');
    this.markSaveDirty();
    return true;
  }

  public updateLightConfig(target: LightCustomizerTarget, nextCfg: MagicalLightConfig): void {
    const clean: MagicalLightConfig = {
      colorHex: nextCfg.colorHex,
      radiusTiles: clamp(Number(nextCfg.radiusTiles) || 6, 3, 12),
      brightness: clamp(Number(nextCfg.brightness) || 0.95, 0.35, 1.35),
      animation: nextCfg.animation,
      enabled: Boolean(nextCfg.enabled),
    };

    if (target.scope === 'interior' && target.buildingId) {
      const bld = this.worldState.placedBuildings.get(target.buildingId);
      const furn = bld?.interior.furniture.find((f) => f.id === target.targetId);
      if (furn) {
        furn.lightConfig = clean;
        this.getActiveInteriorScene()?.refreshFurnitureVisuals();
      }
    } else {
      const obj = this.worldState.placedObjects.get(target.targetId);
      if (obj) {
        obj.lightConfig = clean;
        const vis = this.placedVisuals.get(obj.id);
        if (vis?.glow) {
          const tint = parseInt(clean.colorHex.replace('#', ''), 16) || 0xffcc66;
          vis.glowScale = Math.max(1.2, clean.radiusTiles * 0.34);
          vis.isLit = clean.enabled;
          vis.glow.setTint(tint).setScale(vis.glowScale).setVisible(clean.enabled);
        }
      }
    }
    this.markSaveDirty();
    this.emitActiveHudSnapshot();
  }

  public openTreasureChest(chestId: string): void {
    const ch = this.worldState.treasureChests.get(chestId);
    if (!ch || !this.world) return;
    if (!ch.lootInitialized) {
      rollChestLootDeterministic(this.world.seed, ch);
    }
    ch.opened = true;
    this.refreshChestVisual(chestId);
    audioManager.play('chest_open');
    this.bridge.onOpenChestModal?.(chestId);
    this.markSaveDirty();
    this.emitHudSnapshot();
  }

  public takeTreasureSlot(chestId: string, slotIdx: number): void {
    const ch = this.worldState.treasureChests.get(chestId);
    if (!ch) return;
    const s = ch.slots[slotIdx];
    if (!s) return;
    const res = this.inventory.addItem(s.itemId, s.quantity);
    if (res.added <= 0) {
      audioManager.play('blocked');
      this.bridge.onToast('Bag is full — make space before looting', 'warn');
      return;
    }
    const def = getItemDef(s.itemId);
    if (res.overflow <= 0) {
      ch.slots[slotIdx] = null;
      this.bridge.onToast(`Looted ${def?.name ?? s.itemId} ×${res.added}`, 'gain');
    } else {
      s.quantity = res.overflow;
      this.bridge.onToast('Bag is full — remainder kept in chest', 'warn');
    }
    audioManager.play('pickup');
    this.markSaveDirty();
    this.emitHudSnapshot();
  }

  public takeAllTreasure(chestId: string): void {
    const ch = this.worldState.treasureChests.get(chestId);
    if (!ch) return;
    let movedAny = 0;
    let hadOverflow = false;
    for (let i = 0; i < ch.slots.length; i++) {
      const s = ch.slots[i];
      if (!s) continue;
      const res = this.inventory.addItem(s.itemId, s.quantity);
      if (res.added > 0) movedAny += res.added;
      if (res.overflow <= 0) {
        ch.slots[i] = null;
      } else {
        s.quantity = res.overflow;
        hadOverflow = true;
      }
    }
    if (movedAny > 0) {
      audioManager.play('pickup');
      this.bridge.onToast(
        hadOverflow ? 'Bag is full — unclaimed items remain in chest' : 'Collected all chest treasure!',
        hadOverflow ? 'warn' : 'gain'
      );
      this.markSaveDirty();
      this.emitHudSnapshot();
    } else if (hadOverflow) {
      audioManager.play('blocked');
      this.bridge.onToast('Bag is full!', 'warn');
    }
  }

  public claimLandmarkAction(landmarkId: string): boolean {
    const lm = this.worldState.v72Landmarks.get(landmarkId);
    if (!lm) return false;
    if (!lm.discovered) {
      lm.discovered = true;
      lm.discoveredAtDay = this.clock.day;
    }
    if (lm.interacted) {
      this.bridge.onToast('Landmark reward already claimed', 'info');
      return false;
    }
    const def = getV72LandmarkDef(lm.kind);
    if (!def) return false;
    lm.interacted = true;
    for (const r of def.inspectReward) {
      this.giveOrDropItem(r.itemId, r.quantity);
    }
    audioManager.play('pickup');
    this.bridge.onToast(def.inspectOutcomeText || `Claimed ${lm.name} reward!`, 'gain');
    this.markSaveDirty();
    this.emitHudSnapshot();
    return true;
  }

  public createMapMarker(input: Omit<CustomMapMarker, 'id' | 'createdAt'>): CustomMapMarker {
    const marker = this.worldState.createCustomMarker(input);
    audioManager.play('pickup', 0.7);
    this.markSaveDirty();
    this.emitActiveHudSnapshot();
    return marker;
  }

  public updateMapMarker(
    markerId: string,
    patch: Partial<Pick<CustomMapMarker, 'name' | 'description' | 'icon' | 'color'>>
  ): boolean {
    const m = this.worldState.customMarkers.get(markerId);
    if (!m) return false;
    if (patch.name !== undefined) m.name = patch.name.trim().slice(0, 32) || m.name;
    if (patch.description !== undefined) m.description = patch.description.trim().slice(0, 96);
    if (patch.icon !== undefined) m.icon = patch.icon;
    if (patch.color !== undefined) m.color = patch.color;
    this.markSaveDirty();
    this.emitActiveHudSnapshot();
    return true;
  }

  public deleteMapMarker(markerId: string): boolean {
    const deleted = this.worldState.customMarkers.delete(markerId);
    if (!deleted) return false;
    if (this.worldState.activeWaypointMarkerId === markerId) {
      this.worldState.activeWaypointMarkerId = null;
    }
    this.markSaveDirty();
    this.emitActiveHudSnapshot();
    return true;
  }

  public setWaypointMarker(markerId: string | null): void {
    this.worldState.activeWaypointMarkerId = markerId;
    audioManager.play('pickup', 0.55);
    this.markSaveDirty();
    this.emitActiveHudSnapshot();
  }

  private createBuildingVisual(bld: PlacedBuildingState): void {
    const def = getBuildingDef(bld.buildingId);
    if (!def) return;
    const metrics = getRotatedBuildingMetrics(def, bld.rotation);
    const wTiles = metrics.footprintW;
    const hTiles = metrics.footprintH;
    const artH = (wTiles + hTiles) * 8 + 62;
    const cy = artH - Math.floor((wTiles + hTiles) * 8 * 0.5) - 6;
    const cxTile = bld.tileX + wTiles * 0.5;
    const cyTile = bld.tileY + hTiles * 0.5;
    const sp = tileToScreen(cxTile, cyTile, bld.elevTier);
    const rx = Math.round(sp.x);
    const ry = Math.round(sp.y);

    const shadow = this.add
      .image(rx + 6, ry + 5, 'shadow_medium')
      .setOrigin(0.5, 0.5)
      .setScale(Math.max(1.4, (wTiles + hTiles) * 0.55))
      .setAlpha(0.75)
      .setDepth(-50000 + computeGroundDepth(cxTile, cyTile) * 0.01);

    const texKey = ensureBuildingTexture(this, bld.buildingId, bld.rotation, bld.level);
    const sprite = this.add
      .image(rx, ry, texKey)
      .setOrigin(0.5, cy / artH)
      .setDepth(computeGroundDepth(cxTile, cyTile, 0.25));

    let doorPad: Phaser.GameObjects.Graphics | undefined;
    if (def.hasInterior) {
      const ex = bld.tileX + metrics.entranceDX;
      const ey = bld.tileY + metrics.entranceDY;
      const eTier =
        this.world &&
        ex >= 0 &&
        ey >= 0 &&
        ex < this.world.size &&
        ey < this.world.size
          ? this.world.elevTier[ey * this.world.size + ex]
          : bld.elevTier;
      const pN = tileToScreen(ex, ey, eTier);
      const pE = tileToScreen(ex + 1, ey, eTier);
      const pS = tileToScreen(ex + 1, ey + 1, eTier);
      const pW = tileToScreen(ex, ey + 1, eTier);
      doorPad = this.add.graphics().setDepth(-45000 + computeGroundDepth(ex + 0.5, ey + 0.5) * 0.01);
      doorPad.fillStyle(0xffdf7a, 0.26);
      doorPad.beginPath();
      doorPad.moveTo(pN.x, pN.y);
      doorPad.lineTo(pE.x, pE.y);
      doorPad.lineTo(pS.x, pS.y);
      doorPad.lineTo(pW.x, pW.y);
      doorPad.closePath();
      doorPad.fillPath();
      doorPad.lineStyle(1.5, 0xffe89c, 0.85);
      doorPad.strokePath();
    }

    this.buildingVisuals.set(bld.id, { sprite, shadow, doorPad });
  }

  private refreshBuildingVisual(buildingId: string): void {
    this.destroyBuildingVisual(buildingId);
    const bld = this.worldState.placedBuildings.get(buildingId);
    if (bld) this.createBuildingVisual(bld);
  }

  private destroyBuildingVisual(buildingId: string): void {
    const vis = this.buildingVisuals.get(buildingId);
    if (!vis) return;
    vis.sprite.destroy();
    vis.shadow.destroy();
    vis.doorPad?.destroy();
    this.buildingVisuals.delete(buildingId);
  }

  private createLandmarkVisual(lm: V72LandmarkInstance): void {
    const sp = tileToScreen(lm.tileX, lm.tileY, lm.elevTier);
    const rx = Math.round(sp.x);
    const ry = Math.round(sp.y);
    const shadow = this.add
      .image(rx + 4, ry + 4, 'shadow_medium')
      .setOrigin(0.5, 0.5)
      .setScale(Math.max(1.3, lm.radius * 0.6))
      .setAlpha(0.75)
      .setDepth(-50000 + computeGroundDepth(lm.tileX, lm.tileY) * 0.01);

    const sprite = this.add
      .image(rx, ry, ensureLandmarkTexture(this, lm.kind))
      .setOrigin(0.5, 54 / 68)
      .setDepth(computeGroundDepth(lm.tileX, lm.tileY, 0.28));

    this.landmarkVisuals.set(lm.id, { sprite, shadow });
  }

  private createChestVisual(ch: TreasureChestState): void {
    const sp = tileToScreen(ch.tileX, ch.tileY, ch.elevTier);
    const rx = Math.round(sp.x);
    const ry = Math.round(sp.y);
    const shadow = this.add
      .image(rx + 2, ry + 2, 'shadow_small')
      .setOrigin(0.5, 0.5)
      .setScale(0.9)
      .setDepth(-50000 + computeGroundDepth(ch.tileX, ch.tileY) * 0.01);

    const sprite = this.add
      .image(rx, ry, ensureTreasureChestTexture(this, ch.rarity, ch.opened))
      .setOrigin(0.5, 0.75)
      .setDepth(computeGroundDepth(ch.tileX, ch.tileY, 0.16));

    let glow: Phaser.GameObjects.Image | undefined;
    if (ch.rarity !== 'normal' && ch.rarity !== 'uncommon') {
      const meta = TREASURE_TIER_META[ch.rarity];
      const tint = parseInt(meta.badgeColor.replace('#', ''), 16) || 0xffdf70;
      glow = this.add
        .image(rx, ry - 12, 'warm_glow')
        .setOrigin(0.5, 0.5)
        .setTint(tint)
        .setBlendMode(Phaser.BlendModes.ADD)
        .setScale(ch.rarity === 'treasure' || ch.rarity === 'legendary' ? 1.45 : 1.05)
        .setAlpha(0.45)
        .setVisible(!ch.opened)
        .setDepth(computeGroundDepth(ch.tileX, ch.tileY, 1.4));
    }

    this.chestVisuals.set(ch.id, { sprite, shadow, glow });
  }

  private refreshChestVisual(chestId: string): void {
    const ch = this.worldState.treasureChests.get(chestId);
    const vis = this.chestVisuals.get(chestId);
    if (!ch || !vis) return;
    vis.sprite.setTexture(ensureTreasureChestTexture(this, ch.rarity, ch.opened));
    vis.glow?.setVisible(!ch.opened);
  }

  // --- V5 Cat Companion Toggle, Respawn Shrine, Seed Processor, Machines & Direct Farming Controls ---

  public toggleCatVisibility(): boolean {
    if (!this.catCompanion) return false;
    const nextHidden = !this.catCompanion.hidden;
    this.catCompanion.setHidden(nextHidden);
    audioManager.play('pickup', 0.65);
    this.bridge.onToast(
      nextHidden ? 'Cat companion hidden cleanly' : 'Cat companion returned nearby',
      'info'
    );
    this.markSaveDirty();
    this.refreshInteractionTarget();
    this.emitHudSnapshot();
    return nextHidden;
  }

  public activateRespawnShrine(objId: string): boolean {
    if (!this.world || !this.playerController || !this.chunkManager) return false;
    const shrine = this.worldState.placedObjects.get(objId);
    if (!shrine || shrine.kind !== 'respawn_shrine') return false;

    const spot = this.playerController.findAdjacentSafeTile(shrine.tileX, shrine.tileY, {
      getNearbyProps: (tx, ty) => this.chunkManager!.getNearbyProps(tx, ty),
      getEffectivePropRadius: (p) => this.chunkManager!.getEffectiveCollisionRadius(p),
      getPlacedObjects: () => this.worldState.placedObjects.values(),
    });
    const gx = Math.floor(spot.tileX);
    const gy = Math.floor(spot.tileY);
    const idx = gy * this.world.size + gx;
    const tier = this.world.elevTier[idx];

    this.worldState.respawnPoint = {
      tileX: Math.round(spot.tileX * 100) / 100,
      tileY: Math.round(spot.tileY * 100) / 100,
      elevTier: tier,
      shrineId: shrine.id,
    };

    for (const [id, obj] of this.worldState.placedObjects) {
      if (obj.kind === 'respawn_shrine') {
        const active = id === objId;
        const vis = this.placedVisuals.get(id);
        if (vis) {
          vis.isLit = active;
          vis.sprite.setTexture(
            ensureV5WorkstationTexture(this, 'respawn_shrine', 'respawn_shrine', active)
          );
          vis.glow?.setVisible(active);
        }
      }
    }

    audioManager.play('wake_up');
    this.effects?.spawnHarvestPuff(shrine.tileX, shrine.tileY, shrine.elevTier, 0x4ff0d8);
    this.bridge.onToast('Respawn point bound to this Shrine!', 'gain');
    this.markSaveDirty();
    this.refreshInteractionTarget();
    this.emitHudSnapshot();
    return true;
  }

  public seedProcessorInsertFromBag(
    objId: string,
    bagSlotIdx: number,
    quantity?: number
  ): void {
    const obj = this.worldState.placedObjects.get(objId);
    if (!obj?.seedProcessor) return;
    const bagSlot = this.inventory.slots[bagSlotIdx];
    if (!bagSlot) return;

    if (!isValidSeedProcessorInput(bagSlot.itemId)) {
      audioManager.play('blocked');
      this.bridge.onToast('Insert a harvested fruit, vegetable, or grain crop', 'warn');
      return;
    }

    const recipe = findSeedProcessorRecipe(bagSlot.itemId, bagSlot.quantity);
    if (!recipe) return;

    const sp = obj.seedProcessor;
    if (sp.outputSlot) {
      audioManager.play('blocked');
      this.bridge.onToast('Collect extracted seeds first', 'warn');
      return;
    }

    const maxStack = getItemDef(bagSlot.itemId)?.maxStack ?? 64;
    const req = clamp(Math.floor(quantity ?? bagSlot.quantity), 1, bagSlot.quantity);
    if (sp.inputSlot && sp.inputSlot.itemId !== bagSlot.itemId) {
      audioManager.play('blocked');
      this.bridge.onToast('Seed Processor already holds a different crop', 'warn');
      return;
    }
    const existing = sp.inputSlot?.quantity ?? 0;
    const canAdd = Math.min(req, maxStack - existing);
    if (canAdd <= 0) {
      audioManager.play('blocked');
      return;
    }

    sp.inputSlot = { itemId: bagSlot.itemId, quantity: existing + canAdd };
    if (!sp.activeRecipeId) {
      sp.activeRecipeId = recipe.id;
      sp.processElapsedSec = 0;
      sp.processDurationSec = recipe.durationSec;
    }

    bagSlot.quantity -= canAdd;
    if (bagSlot.quantity <= 0) this.inventory.slots[bagSlotIdx] = null;
    audioManager.play('pickup', 0.75);
    this.markSaveDirty();
    this.emitHudSnapshot();
  }

  public seedProcessorTakeSlot(objId: string, source: 'input' | 'output'): void {
    const obj = this.worldState.placedObjects.get(objId);
    const sp = obj?.seedProcessor;
    if (!sp) return;
    const slot = source === 'input' ? sp.inputSlot : sp.outputSlot;
    if (!slot) return;

    const res = this.inventory.addItem(slot.itemId, slot.quantity);
    if (res.added <= 0) {
      audioManager.play('blocked');
      this.bridge.onToast('Bag is full!', 'warn');
      return;
    }
    if (res.overflow <= 0) {
      if (source === 'input') {
        sp.inputSlot = null;
        sp.activeRecipeId = null;
        sp.processElapsedSec = 0;
      } else {
        sp.outputSlot = null;
      }
    } else {
      slot.quantity = res.overflow;
    }
    audioManager.play('pickup');
    this.markSaveDirty();
    this.emitHudSnapshot();
  }

  public startMachineJob(objId: string, recipeId: string): boolean {
    const obj = this.worldState.placedObjects.get(objId);
    const machine = obj?.machine;
    const recipe = getRecipeDef(recipeId);
    if (!obj || !machine || !recipe || recipe.station !== obj.kind) return false;

    if (machine.activeJob) {
      audioManager.play('blocked');
      this.bridge.onToast('Station is already processing', 'warn');
      return false;
    }
    if (machine.readySlot) {
      audioManager.play('blocked');
      this.bridge.onToast('Collect completed output first', 'warn');
      return false;
    }

    for (const ing of recipe.ingredients) {
      if (this.inventory.countItem(ing.itemId) < ing.quantity) {
        audioManager.play('blocked');
        this.bridge.onToast('Missing required ingredients', 'warn');
        return false;
      }
    }
    for (const ing of recipe.ingredients) {
      this.inventory.removeItem(ing.itemId, ing.quantity);
    }

    machine.activeJob = {
      recipeId: recipe.id,
      elapsedSec: 0,
      durationSec: recipe.durationSec,
    };
    audioManager.play('craft', 0.8);
    this.markSaveDirty();
    this.emitHudSnapshot();
    return true;
  }

  public collectMachineReady(objId: string): void {
    const obj = this.worldState.placedObjects.get(objId);
    const machine = obj?.machine;
    if (!machine?.readySlot) return;

    const slot = machine.readySlot;
    const res = this.inventory.addItem(slot.itemId, slot.quantity);
    if (res.added <= 0) {
      audioManager.play('blocked');
      this.bridge.onToast('Bag is full!', 'warn');
      return;
    }
    if (res.overflow <= 0) {
      machine.readySlot = null;
    } else {
      slot.quantity = res.overflow;
    }
    if (machine.byproductSlot) {
      this.giveOrDropItem(machine.byproductSlot.itemId, machine.byproductSlot.quantity);
      machine.byproductSlot = null;
    }
    audioManager.play('pickup');
    const def = getItemDef(slot.itemId);
    this.bridge.onToast(`Collected ${def?.name ?? slot.itemId} ×${res.added}`, 'gain');
    this.markSaveDirty();
    this.emitHudSnapshot();
  }

  public brewExperimentalSpell(objId: string, ingredientIds: string[]): boolean {
    const obj = this.worldState.placedObjects.get(objId);
    const machine = obj?.machine;
    if (!obj || obj.kind !== 'spell_maker' || !machine) return false;

    if (machine.activeJob || machine.readySlot) {
      audioManager.play('blocked');
      this.bridge.onToast('Finish or collect current brew first', 'warn');
      return false;
    }

    const match = findExperimentalSpellMatch(ingredientIds);
    if (!match) {
      audioManager.play('blocked');
      this.bridge.onToast('Ingredients did not harmonize into a known spell', 'warn');
      return false;
    }

    // Verify player actually holds all required quantities atomically
    for (const ing of match.ingredients) {
      if (this.inventory.countItem(ing.itemId) < ing.quantity) {
        audioManager.play('blocked');
        this.bridge.onToast('Missing one of the selected ingredients', 'warn');
        return false;
      }
    }
    for (const ing of match.ingredients) {
      this.inventory.removeItem(ing.itemId, ing.quantity);
    }

    this.worldState.discoveredRecipes.add(match.id);
    machine.activeJob = {
      recipeId: match.id,
      elapsedSec: 0,
      durationSec: match.durationSec,
    };
    audioManager.play('craft', 0.9);
    const outDef = getItemDef(match.outputItemId);
    this.bridge.onToast(`Discovered & Brewing: ${outDef?.name ?? match.name}!`, 'gain');
    this.markSaveDirty();
    this.emitHudSnapshot();
    return true;
  }

  public openFarmPlotInspector(gx: number, gy: number): void {
    if (!this.farming?.getPlotAt(gx, gy)) return;
    this.inspectedPlotCoords = { gx, gy };
    this.hudDirty = true;
    this.emitHudSnapshot();
  }

  public closeFarmPlotInspector(): void {
    this.inspectedPlotCoords = null;
    this.hudDirty = true;
    this.emitHudSnapshot();
  }

  public plantSeedOnPlot(gx: number, gy: number, cropId: CropKind): boolean {
    if (!this.farming) return false;
    const cropDef = getCropDef(cropId);
    const seedItemId = cropDef?.seedItemId ?? `${cropId}_seed`;
    if (this.inventory.countItem(seedItemId) < 1) {
      audioManager.play('blocked');
      this.bridge.onToast('You do not have that seed', 'warn');
      return false;
    }
    const res = this.farming.plantSeed(gx, gy, cropId, this.clock.totalGameMinutes);
    if (!res.ok) {
      audioManager.play('blocked');
      this.bridge.onToast(res.reason || 'Cannot plant here', 'warn');
      return false;
    }
    this.inventory.removeItem(seedItemId, 1);
    audioManager.play('pickup', 0.78);
    const tileCenter = { x: gx + 0.5, y: gy + 0.5 };
    const tier = this.playerController?.sampleTier(tileCenter.x, tileCenter.y) ?? 0;
    this.effects?.spawnHarvestPuff(tileCenter.x, tileCenter.y, tier, 0x84dc62);
    this.markSaveDirty();
    this.refreshInteractionTarget();
    this.emitHudSnapshot();
    return true;
  }

  public waterFarmPlotAction(gx: number, gy: number): boolean {
    if (!this.farming) return false;
    const plot = this.farming.getPlotAt(gx, gy);
    if (!plot) return false;

    const equipped = this.inventory.getEquippedTool();
    const useCan =
      (equipped === 'watering_can' || this.hasAnyWateringCan()) &&
      this.farming.wateringCanCharges > 0;
    const hasWaterskin = this.inventory.countItem('waterskin_full') > 0;

    if (!useCan && !hasWaterskin) {
      audioManager.play('blocked');
      this.bridge.onToast('Watering Can empty — refill at river/lake (F)', 'warn');
      return false;
    }

    if (useCan) {
      this.farming.wateringCanCharges = Math.max(0, this.farming.wateringCanCharges - 1);
      this.farming.waterPlot(gx, gy, this.clock.totalGameMinutes);
    } else if (this.inventory.removeItem('waterskin_full', 1)) {
      this.giveOrDropItem('waterskin_empty', 1);
      this.farming.waterPlot(gx, gy, this.clock.totalGameMinutes);
    }
    audioManager.play('water_pour');
    this.effects?.spawnWaterRing(gx + 0.5, gy + 0.5, plot.elevTier, 0.85);
    this.markSaveDirty();
    this.refreshInteractionTarget();
    this.emitHudSnapshot();
    return true;
  }

  public fertilizeFarmPlotAction(gx: number, gy: number): boolean {
    if (!this.farming) return false;
    const fertId =
      this.inventory.countItem('ash_fertilizer') > 0
        ? 'ash_fertilizer'
        : this.inventory.countItem('fertilizer_pouch') > 0
          ? 'fertilizer_pouch'
          : this.inventory.countItem('compost') > 0
            ? 'compost'
            : null;
    if (!fertId) {
      audioManager.play('blocked');
      this.bridge.onToast('Need Compost, Ash Fertilizer, or Fertilizer Pouch', 'warn');
      return false;
    }
    const ok = this.farming.fertilizePlot(gx, gy, this.clock.totalGameMinutes);
    if (!ok) {
      audioManager.play('blocked');
      this.bridge.onToast('Plot is already fertilized or unavailable', 'warn');
      return false;
    }
    this.inventory.removeItem(fertId, 1);
    audioManager.play('pickup', 0.8);
    this.bridge.onToast('Soil fertilized! (+growth & yield)', 'gain');
    this.markSaveDirty();
    this.emitHudSnapshot();
    return true;
  }

  private computeCropBonusYield(): number {
    return (
      this.spellEffects.getHarvestYieldBonus() +
      this.spellEffects.getCropYieldBonus() +
      (Math.random() < this.spellEffects.getFortuneChance() ? 1 : 0)
    );
  }

  public harvestFarmPlotOption(
    gx: number,
    gy: number,
    option: 'produce' | 'entire'
  ): boolean {
    if (!this.farming) return false;
    const plot = this.farming.getPlotAt(gx, gy);
    if (!plot) return false;
    if (!plot.crop || plot.stage < 4) {
      audioManager.play('blocked');
      this.bridge.onToast('Crop is not mature yet — wait until full growth', 'warn');
      return false;
    }

    const extraYield = this.computeCropBonusYield();
    const res =
      option === 'produce'
        ? this.farming.harvestProduce(gx, gy, extraYield, this.clock.totalGameMinutes)
        : this.farming.harvestEntirePlant(gx, gy, extraYield, this.clock.totalGameMinutes);

    if (!res.ok) {
      audioManager.play('blocked');
      this.bridge.onToast('Crop is not ready to harvest', 'warn');
      return false;
    }

    if (res.cropItemId && res.cropQty) {
      this.giveOrDropItem(res.cropItemId, res.cropQty);
    }
    if (res.seedItemId && res.seedQty) {
      this.giveOrDropItem(res.seedItemId, res.seedQty);
    }
    audioManager.play('harvest_crop');
    this.effects?.spawnHarvestPuff(gx + 0.5, gy + 0.5, plot.elevTier, 0xe8be43);
    if (res.regrowing) {
      this.bridge.onToast('Harvested produce (plant remains regrowing)', 'gain');
    } else if (option === 'entire') {
      this.inspectedPlotCoords = null;
    }
    this.markSaveDirty();
    this.refreshInteractionTarget();
    this.emitHudSnapshot();
    return true;
  }

  // --- Campfire Controls ---

  public addCampfireFuel(objId: string, itemId: string): void {
    if (!isFuelItem(itemId)) return;
    const obj = this.worldState.placedObjects.get(objId);
    if (!obj?.campfire) return;
    if (!this.inventory.removeItem(itemId, 1)) {
      audioManager.play('blocked');
      return;
    }
    const wasLit = obj.campfire.isLit;
    this.worldState.addCampfireFuel(objId, itemId);
    this.syncPlacedVisualLit(objId);
    audioManager.play(wasLit ? 'pickup' : 'fire_ignite');
    const def = getItemDef(itemId);
    this.bridge.onToast(
      `Added ${def?.name ?? itemId} (+${def?.fuelBurnSec ?? 0}s burn)`,
      'gain'
    );
    this.markSaveDirty();
    this.emitHudSnapshot();
  }

  public startCampfireCook(objId: string, recipeId: string): void {
    const obj = this.worldState.placedObjects.get(objId);
    const cf = obj?.campfire;
    const recipe = getRecipeDef(recipeId);
    if (!cf || !recipe || recipe.station !== 'campfire') return;

    if (!cf.isLit || cf.burnRemainingSec <= 0) {
      audioManager.play('blocked');
      this.bridge.onToast('Add fuel to light the campfire first', 'warn');
      return;
    }
    if (cf.cookJob) {
      audioManager.play('blocked');
      this.bridge.onToast('Already cooking — wait for completion', 'warn');
      return;
    }
    if (
      cf.readySlot &&
      (cf.readySlot.itemId !== recipe.outputItemId ||
        cf.readySlot.quantity + recipe.outputQuantity >
          (getItemDef(recipe.outputItemId)?.maxStack ?? 64))
    ) {
      audioManager.play('blocked');
      this.bridge.onToast('Collect cooked food first', 'warn');
      return;
    }

    for (const ing of recipe.ingredients) {
      if (this.inventory.countItem(ing.itemId) < ing.quantity) {
        audioManager.play('blocked');
        this.bridge.onToast('Missing ingredients', 'warn');
        return;
      }
    }
    for (const ing of recipe.ingredients) {
      this.inventory.removeItem(ing.itemId, ing.quantity);
    }
    if (recipe.byproductItemId && recipe.byproductQuantity) {
      this.giveOrDropItem(recipe.byproductItemId, recipe.byproductQuantity);
    }

    cf.cookJob = {
      recipeId: recipe.id,
      elapsedSec: 0,
      durationSec: recipe.durationSec,
    };
    audioManager.play('fire_ignite', 0.55);
    this.markSaveDirty();
    this.emitHudSnapshot();
  }

  public collectCampfireReady(objId: string): void {
    const obj = this.worldState.placedObjects.get(objId);
    const cf = obj?.campfire;
    if (!cf?.readySlot) return;

    const { itemId, quantity } = cf.readySlot;
    const res = this.inventory.addItem(itemId, quantity);
    if (res.added <= 0) {
      audioManager.play('blocked');
      this.bridge.onToast('Bag is full!', 'warn');
      return;
    }
    if (res.overflow <= 0) {
      cf.readySlot = null;
    } else {
      cf.readySlot.quantity = res.overflow;
    }
    audioManager.play('pickup');
    const def = getItemDef(itemId);
    this.bridge.onToast(`Collected ${def?.name ?? itemId} ×${res.added}`, 'gain');
    this.markSaveDirty();
    this.emitHudSnapshot();
  }

  // --- Furnace Controls ---

  public furnaceInsertFromBag(
    objId: string,
    bagSlotIdx: number,
    target: 'input' | 'fuel',
    quantity?: number
  ): void {
    const bagSlot = this.inventory.slots[bagSlotIdx];
    if (!bagSlot) return;
    if (target === 'fuel' && !isFuelItem(bagSlot.itemId)) {
      audioManager.play('blocked');
      this.bridge.onToast('Only fuel items (wood, coal, charcoal) go in fuel', 'warn');
      return;
    }
    if (target === 'input' && !isValidFurnaceInputItem(bagSlot.itemId)) {
      audioManager.play('blocked');
      this.bridge.onToast('That item cannot be processed in a furnace', 'warn');
      return;
    }

    const req = clamp(Math.floor(quantity ?? bagSlot.quantity), 1, bagSlot.quantity);
    const res = this.worldState.insertFurnaceSlot(objId, target, bagSlot.itemId, req);
    if (res.added <= 0) {
      audioManager.play('blocked');
      this.bridge.onToast('Furnace slot occupied or full', 'warn');
      return;
    }

    bagSlot.quantity -= res.added;
    if (bagSlot.quantity <= 0) this.inventory.slots[bagSlotIdx] = null;
    audioManager.play('pickup', 0.7);
    this.markSaveDirty();
    this.emitHudSnapshot();
  }

  public furnaceTakeSlot(objId: string, source: 'input' | 'fuel' | 'output'): void {
    const obj = this.worldState.placedObjects.get(objId);
    const fn = obj?.furnace;
    if (!fn) return;
    const slot: InventorySlot =
      source === 'input' ? fn.inputSlot : source === 'fuel' ? fn.fuelSlot : fn.outputSlot;
    if (!slot) return;

    const res = this.inventory.addItem(slot.itemId, slot.quantity);
    if (res.added <= 0) {
      audioManager.play('blocked');
      this.bridge.onToast('Bag is full!', 'warn');
      return;
    }
    if (res.overflow <= 0) {
      if (source === 'input') fn.inputSlot = null;
      else if (source === 'fuel') fn.fuelSlot = null;
      else fn.outputSlot = null;
    } else {
      slot.quantity = res.overflow;
    }
    audioManager.play('pickup');
    this.markSaveDirty();
    this.emitHudSnapshot();
  }

  // --- Storage Chest Controls (exact 16 independent slots x 64 max stack) ---

  public chestMoveOrMerge(
    objId: string,
    srcArea: 'bag' | 'chest',
    srcIdx: number,
    dstArea: 'bag' | 'chest',
    dstIdx: number
  ): void {
    const obj = this.worldState.placedObjects.get(objId);
    if (!obj?.chest) return;
    const src = srcArea === 'bag' ? this.inventory.slots : obj.chest.slots;
    const dst = dstArea === 'bag' ? this.inventory.slots : obj.chest.slots;
    if (moveOrMergeBetweenSlots(src, srcIdx, dst, dstIdx)) {
      this.markSaveDirty();
      this.emitHudSnapshot();
    }
  }

  public chestQuickTransfer(objId: string, srcArea: 'bag' | 'chest', srcIdx: number): void {
    const obj = this.worldState.placedObjects.get(objId);
    if (!obj?.chest) return;
    const src = srcArea === 'bag' ? this.inventory.slots : obj.chest.slots;
    const dst = srcArea === 'bag' ? obj.chest.slots : this.inventory.slots;
    const res = quickTransferSlot(src, srcIdx, dst);
    if (res.moved > 0) {
      audioManager.play('pickup', 0.65);
      this.markSaveDirty();
      this.emitHudSnapshot();
    } else {
      audioManager.play('blocked', 0.6);
      this.bridge.onToast(
        srcArea === 'bag' ? 'Chest is full (16 slots max)' : 'Bag is full',
        'warn'
      );
    }
  }

  public chestSplitSlot(objId: string, area: 'bag' | 'chest', idx: number): void {
    const obj = this.worldState.placedObjects.get(objId);
    if (!obj?.chest) return;
    const arr = area === 'bag' ? this.inventory.slots : obj.chest.slots;
    if (splitStackInSlots(arr, idx)) {
      audioManager.play('pickup', 0.55);
      this.markSaveDirty();
      this.emitHudSnapshot();
    } else {
      audioManager.play('blocked', 0.5);
    }
  }

  // --- Bed Sleeping System (Strictly 8:00 PM through 5:59 AM, accelerated to 6:00 AM) ---

  public startSleep(bedObjId: string): boolean {
    if (
      this.isSleepTransition ||
      this.sleepSession !== null ||
      this.survival.state.isDead ||
      !this.playerController
    ) {
      return false;
    }
    const bed = this.worldState.placedObjects.get(bedObjId);
    if (!bed || bed.kind !== 'bed') return false;

    const st = this.playerController.state;
    if (
      Math.hypot(st.tileX - bed.tileX, st.tileY - bed.tileY) >
      BALANCE_CONFIG.INTERACTION.WORKSTATION_RANGE_TILES + 1.0
    ) {
      audioManager.play('blocked');
      this.bridge.onToast('Move closer to your bed to sleep', 'warn');
      return false;
    }

    if (!this.clock.canSleep()) {
      audioManager.play('blocked');
      this.bridge.onToast('Sleep is only allowed between 8:00 PM and 6:00 AM', 'warn');
      return false;
    }

    const targetTotalGameMin = this.clock.getWakeTargetTotalGameMinutes();
    const remainingGameMin = Math.max(1, targetTotalGameMin - this.clock.totalGameMinutes);
    const rateGameMinPerSec = remainingGameMin / BALANCE_CONFIG.CLOCK.SLEEP_DURATION_SEC;

    this.isSleepTransition = true;
    this.cancelPlacement(true);
    this.setOpenWorkstation(null, true);
    this.playerController.setSleeping(true, bed.tileX, bed.tileY);
    this.syncPlayerVisuals();
    audioManager.play('sleep_start');

    this.sleepSession = {
      bedId: bed.id,
      bedX: bed.tileX,
      bedY: bed.tileY,
      targetTotalGameMin,
      rateGameMinPerSec,
      phase: 'advancing',
      holdRemainingSec: BALANCE_CONFIG.CLOCK.SLEEP_WAKE_HOLD_SEC,
      recoveryApplied: false,
      uiSyncAccum: 0,
    };

    const snap = this.clock.getSnapshot();
    this.bridge.onSleepFade({
      active: true,
      phase: 'fading_in',
      label: `Sleeping · Day ${snap.day} · ${snap.formattedTime}`,
    });
    this.emitHudSnapshot();
    return true;
  }

  private finishSleepSession(): void {
    if (!this.sleepSession || !this.playerController) return;
    const sess = this.sleepSession;
    const bed = this.worldState.placedObjects.get(sess.bedId);
    const anchorX = bed ? bed.tileX : sess.bedX;
    const anchorY = bed ? bed.tileY : sess.bedY;

    this.playerController.setSleeping(false);
    const wakeSpot = this.playerController.findAdjacentSafeTile(anchorX, anchorY, {
      getNearbyProps: (tx, ty) => this.chunkManager!.getNearbyProps(tx, ty),
      getEffectivePropRadius: (p) => this.chunkManager!.getEffectiveCollisionRadius(p),
      getPlacedObjects: () => this.worldState.placedObjects.values(),
    });
    this.playerController.teleportSafe(wakeSpot.tileX, wakeSpot.tileY, 'down');
    this.catCompanion?.snapToPlayerOnSleep(wakeSpot.tileX, wakeSpot.tileY);

    this.sleepSession = null;
    this.isSleepTransition = false;
    this.syncPlayerVisuals();
    this.refreshInteractionTarget();
    this.bridge.onSleepFade({ active: false, phase: 'idle', label: '' });
    this.bridge.onToast('Woke rested at 6:00 AM (+50 stamina)', 'gain');
    this.flushSaveNow();
    this.emitHudSnapshot();
  }

  // --- Secondary Waterskin & Watering Can Filling Action ---

  private getEquippedSeedCrop(): CropKind | null {
    const main = this.inventory.equipment.mainHand;
    if (!main) return null;
    const def = getItemDef(main.itemId);
    return def?.category === 'seed' && def.cropKind ? (def.cropKind as CropKind) : null;
  }

  private hasAnyWateringCan(): boolean {
    return (
      this.inventory.getEquippedTool() === 'watering_can' ||
      this.inventory.equipment.offHand?.itemId === 'watering_can' ||
      this.inventory.countItem('watering_can') > 0
    );
  }

  public fillWaterskinAtTarget(): boolean {
    if (
      !this.world ||
      !this.playerController ||
      this.survival.state.isDead ||
      this.isSleepTransition ||
      this.playerController.state.isBusyAction
    ) {
      return false;
    }

    const hasEmptyFlask = this.inventory.countItem('waterskin_empty') > 0;
    const canNeedsRefill =
      this.hasAnyWateringCan() &&
      Boolean(this.farming && this.farming.wateringCanCharges < WATERING_CAN_MAX_CHARGES);

    if (!hasEmptyFlask && !canNeedsRefill) {
      audioManager.play('blocked');
      this.bridge.onToast('No empty waterskin or dry watering can to refill', 'warn');
      return false;
    }

    const st = this.playerController.state;
    const water = findNearestWaterTile(this.world, st.tileX, st.tileY);
    if (!water) {
      audioManager.play('blocked');
      this.bridge.onToast('Move beside a river, lake, or pond to fill', 'warn');
      return false;
    }

    const dir = directionToward(st.tileX, st.tileY, water.tileX, water.tileY, st.facing);
    this.playerController.startAction(
      'gather',
      0.42,
      dir,
      () => {
        audioManager.play('water_pour', 0.9);
        this.effects?.spawnWaterRing(water.tileX, water.tileY, water.elevTier - 0.25, 1.0);
      },
      () => {
        let filledFlask = false;
        let droppedFlask = 0;
        if (this.inventory.removeItem('waterskin_empty', 1)) {
          const r = this.giveOrDropItem('waterskin_full', 1);
          filledFlask = true;
          droppedFlask = r.dropped;
        }
        const refilledCan =
          this.hasAnyWateringCan() && this.farming ? this.farming.refillWateringCan() : false;

        if (!filledFlask && !refilledCan) return;
        audioManager.play('pickup');
        if (refilledCan && filledFlask) {
          this.bridge.onToast('Refilled Watering Can (8/8) & Waterskin', 'gain');
        } else if (refilledCan) {
          this.bridge.onToast('Refilled Watering Can (8/8)', 'gain');
        } else {
          this.bridge.onToast(
            droppedFlask > 0 ? 'Filled waterskin (dropped nearby)' : 'Filled Fresh Waterskin',
            'gain'
          );
        }
        this.markSaveDirty();
        this.refreshInteractionTarget();
        this.emitHudSnapshot();
      },
      0.45
    );
    return true;
  }

  // --- Primary Contextual World Interaction ---

  public triggerPrimaryInteract(): void {
    if (this.paused || this.modalBlocksMovement || this.isSleepTransition) return;
    if (this.survival.state.isDead) return;
    if (this.placementKind) {
      this.confirmPlacement();
      return;
    }
    this.refreshInteractionTarget();
    if (!this.currentTarget) return;
    this.executeInteraction(this.currentTarget);
  }

  private executeInteraction(target: InteractionTarget): void {
    if (!this.playerController || !this.world || !this.chunkManager) return;
    const st = this.playerController.state;
    if (st.isBusyAction || st.isJumping || st.isSleeping || this.survival.state.isDead) return;

    const faceDir = directionToward(st.tileX, st.tileY, target.tileX, target.tileY, st.facing);

    // 0. Pet the Immortal Cat Companion (ONLY pettable animal in the world!)
    if (target.kind === 'cat') {
      if (!this.catCompanion) return;
      st.facing = faceDir;
      const res = this.catCompanion.pet(this.clock.totalGameMinutes);
      this.bridge.onToast(res.message, 'gain');
      this.markSaveDirty();
      this.refreshInteractionTarget();
      this.emitHudSnapshot();
      return;
    }

    // 0b. Farming: Inspect tilled/growing plot directly on click/tap
    if (target.kind === 'farm_inspect') {
      st.facing = faceDir;
      this.openFarmPlotInspector(target.gx, target.gy);
      return;
    }

    // 0c. Farming: Till Soil
    if (target.kind === 'farm_till') {
      if (!this.farming || this.inventory.getEquippedTool() !== 'hoe') {
        audioManager.play('blocked');
        this.bridge.onToast('Equip Hoe', 'warn');
        return;
      }
      if (!this.survival.canLightGather()) {
        audioManager.play('blocked');
        this.bridge.onToast('Exhausted — rest to recover stamina', 'warn');
        return;
      }
      const stamCost = this.spellEffects.hasDurabilityProtection()
        ? Math.ceil(BALANCE_CONFIG.SURVIVAL.STAMINA_FARM_COST * 0.5)
        : BALANCE_CONFIG.SURVIVAL.STAMINA_FARM_COST;
      this.survival.consumeStamina(stamCost);
      const speedMult = this.spellEffects.getGatherSpeedMult() * (1 + (this.inventory.getEquippedToolTier() - 1) * 0.15);
      this.playerController.startAction(
        'gather',
        0.36 / speedMult,
        faceDir,
        () => {
          audioManager.play('hoe_till');
          this.effects?.spawnHarvestPuff(target.tileX, target.tileY, target.elevTier, 0x785133);
        },
        () => {
          const res = this.farming?.tillSoil(target.gx, target.gy, this.clock.totalGameMinutes);
          if (res && !res.ok && res.reason) {
            this.bridge.onToast(res.reason, 'warn');
          }
          this.markSaveDirty();
          this.refreshInteractionTarget();
          this.emitHudSnapshot();
        },
        0.5
      );
      return;
    }

    // 0d. Farming: Plant Equipped Seed
    if (target.kind === 'farm_plant') {
      if (!this.farming) return;
      this.playerController.startAction(
        'gather',
        0.26 / this.spellEffects.getGatherSpeedMult(),
        faceDir,
        () => {
          audioManager.play('pickup', 0.72);
          this.effects?.spawnHarvestPuff(target.tileX, target.tileY, target.elevTier, 0x84dc62);
        },
        () => {
          const res = this.farming?.plantSeed(
            target.gx,
            target.gy,
            target.crop,
            this.clock.totalGameMinutes
          );
          if (res?.ok) {
            this.inventory.consumeEquippedSeed();
          } else if (res?.reason) {
            this.bridge.onToast(res.reason, 'warn');
          }
          this.markSaveDirty();
          this.refreshInteractionTarget();
          this.emitHudSnapshot();
        },
        0.5
      );
      return;
    }

    // 0e. Farming: Water Plot (Watering Can preferred, or Fresh Waterskin)
    if (target.kind === 'farm_water') {
      if (!this.farming) return;
      const equippedTool = this.inventory.getEquippedTool();
      const useCan = equippedTool === 'watering_can' && this.farming.wateringCanCharges > 0;
      const canWaterskin = this.inventory.countItem('waterskin_full') > 0;

      if (!useCan && !canWaterskin) {
        audioManager.play('blocked');
        this.bridge.onToast('Watering Can empty — refill at river or lake (F)', 'warn');
        return;
      }

      this.playerController.startAction(
        'gather',
        0.32 / this.spellEffects.getGatherSpeedMult(),
        faceDir,
        () => {
          audioManager.play('water_pour');
          this.effects?.spawnWaterRing(target.tileX, target.tileY, target.elevTier, 0.8);
        },
        () => {
          if (!this.farming) return;
          if (useCan) {
            this.farming.wateringCanCharges = Math.max(0, this.farming.wateringCanCharges - 1);
            this.farming.waterPlot(target.gx, target.gy);
          } else if (this.inventory.removeItem('waterskin_full', 1)) {
            this.giveOrDropItem('waterskin_empty', 1);
            this.farming.waterPlot(target.gx, target.gy);
          }
          this.markSaveDirty();
          this.refreshInteractionTarget();
          this.emitHudSnapshot();
        },
        0.48
      );
      return;
    }

    // 0f. Farming: Harvest Mature Crop (supports Sickle 3x3 sweep & Regrowing vs Single Harvest)
    if (target.kind === 'farm_harvest') {
      if (!this.farming) return;
      const plotCheck = this.farming.getPlotAt(target.gx, target.gy);
      if (!plotCheck?.crop || plotCheck.stage < 4) {
        audioManager.play('blocked');
        this.bridge.onToast('Crop is still growing — cannot harvest yet', 'warn');
        return;
      }
      const usingSickle = this.inventory.getEquippedTool() === 'sickle';
      this.playerController.startAction(
        'gather',
        0.34 / this.spellEffects.getGatherSpeedMult(),
        faceDir,
        () => {
          audioManager.play('harvest_crop');
          this.effects?.spawnHarvestPuff(target.tileX, target.tileY, target.elevTier, 0xe8be43);
        },
        () => {
          if (!this.farming) return;
          const coords: Array<[number, number]> = usingSickle
            ? [
                [target.gx, target.gy],
                [target.gx - 1, target.gy],
                [target.gx + 1, target.gy],
                [target.gx, target.gy - 1],
                [target.gx, target.gy + 1],
                [target.gx - 1, target.gy - 1],
                [target.gx + 1, target.gy + 1],
                [target.gx - 1, target.gy + 1],
                [target.gx + 1, target.gy - 1],
              ]
            : [[target.gx, target.gy]];

          let harvestedCount = 0;
          let keptAny = false;
          for (const [cx, cy] of coords) {
            const p = this.farming.getPlotAt(cx, cy);
            if (!p?.crop || p.stage < 4) continue;
            const bonus = this.computeCropBonusYield();
            const h = this.farming.harvestProduce(cx, cy, bonus, this.clock.totalGameMinutes);
            if (h.ok && h.cropItemId) {
              harvestedCount++;
              if (h.regrowing) keptAny = true;
              this.giveOrDropItem(h.cropItemId, h.cropQty ?? 1);
              if (h.seedItemId && h.seedQty) {
                this.giveOrDropItem(h.seedItemId, h.seedQty);
              }
            }
          }
          if (usingSickle && harvestedCount > 1) {
            this.bridge.onToast(`Sickle harvested ${harvestedCount} mature crops!`, 'gain');
          } else if (keptAny) {
            this.bridge.onToast('Harvested produce (plant remains regrowing)', 'gain');
          }
          this.markSaveDirty();
          this.refreshInteractionTarget();
          this.emitHudSnapshot();
        },
        0.5
      );
      return;
    }

    // 1. Open placed workstation, toggle Gate, or bind Respawn Shrine
    if (target.kind === 'workstation') {
      const obj = this.worldState.placedObjects.get(target.object.id);
      if (!obj) return;
      st.facing = faceDir;
      if (obj.kind === 'gate') {
        obj.gateOpen = !obj.gateOpen;
        this.resyncAdjacentFenceVisuals(Math.floor(obj.tileX), Math.floor(obj.tileY));
        audioManager.play('pickup', 0.72);
        this.bridge.onToast(obj.gateOpen ? 'Opened Gate' : 'Closed Gate', 'info');
        this.markSaveDirty();
        this.refreshInteractionTarget();
        this.emitHudSnapshot();
        return;
      }
      if (obj.kind === 'respawn_shrine' && this.worldState.respawnPoint?.shrineId !== obj.id) {
        this.activateRespawnShrine(obj.id);
        return;
      }
      this.setOpenWorkstation(obj.id, true);
      return;
    }

    // 1b. Enter or Manage V7.2 Prebuilt Building
    if (target.kind === 'building') {
      st.facing = faceDir;
      const bDef = getBuildingDef(target.building.buildingId);
      if (target.atDoorway && bDef?.hasInterior) {
        this.enterBuilding(target.building.id);
      } else {
        this.bridge.onOpenBuildingModal?.(target.building.id);
      }
      return;
    }

    // 1c. Open V7.2 Treasure Chest (6 Rarity Tiers)
    if (target.kind === 'treasure_chest') {
      st.facing = faceDir;
      this.openTreasureChest(target.chest.id);
      return;
    }

    // 1d. Inspect V7.2 Landmark & Claim Bonus
    if (target.kind === 'v72_landmark') {
      st.facing = faceDir;
      if (!target.landmark.discovered) {
        target.landmark.discovered = true;
        target.landmark.discoveredAtDay = this.clock.day;
        this.bridge.onToast(`Discovered: ${target.landmark.name}!`, 'gain');
        this.markSaveDirty();
      }
      this.bridge.onOpenLandmarkModal?.(target.landmark.id);
      this.emitHudSnapshot();
      return;
    }

    // 2. Pick up dropped item bundle
    if (target.kind === 'dropped') {
      const drop = this.worldState.droppedItems.get(target.dropped.id);
      if (!drop) return;
      const def = getItemDef(drop.itemId);
      const res = this.inventory.addItem(drop.itemId, drop.quantity);
      if (res.added <= 0) {
        audioManager.play('blocked');
        this.bridge.onToast('Inventory full', 'warn');
        return;
      }
      if (res.overflow <= 0) {
        this.worldState.droppedItems.delete(drop.id);
        this.destroyDroppedVisual(drop.id);
      } else {
        drop.quantity = res.overflow;
      }
      audioManager.play('pickup');
      this.bridge.onResourceGain?.(drop.itemId, def?.name ?? drop.itemId, res.added);
      this.markSaveDirty();
      this.refreshInteractionTarget();
      this.emitHudSnapshot();
      return;
    }

    // 3. Direct safe fresh-water drinking
    if (target.kind === 'water') {
      if (st.isSwimming) {
        audioManager.play('drink');
        this.survival.applyDirectDrink(BALANCE_CONFIG.INTERACTION.DIRECT_DRINK_THIRST);
        this.bridge.onToast(
          `Drank fresh water (+${BALANCE_CONFIG.INTERACTION.DIRECT_DRINK_THIRST} water)`,
          'gain'
        );
        this.markSaveDirty();
        this.emitHudSnapshot();
        return;
      }
      this.playerController.startAction(
        'drink',
        BALANCE_CONFIG.INTERACTION.DRINK_SEC,
        faceDir,
        () => {
          audioManager.play('drink');
          this.effects?.spawnWaterRing(target.tileX, target.tileY, target.elevTier - 0.25, 0.9);
        },
        () => {
          this.survival.applyDirectDrink(BALANCE_CONFIG.INTERACTION.DIRECT_DRINK_THIRST);
          this.bridge.onToast(
            `Drank fresh water (+${BALANCE_CONFIG.INTERACTION.DIRECT_DRINK_THIRST} water)`,
            'gain'
          );
          this.markSaveDirty();
          this.emitHudSnapshot();
        },
        0.4
      );
      return;
    }

    // 4. Dry desert sand scooping
    if (target.kind === 'sand') {
      if (!this.survival.canLightGather()) {
        audioManager.play('blocked');
        this.bridge.onToast('Exhausted — rest to recover stamina', 'warn');
        return;
      }
      this.survival.consumeStamina(BALANCE_CONFIG.SURVIVAL.STAMINA_GATHER_COST);
      this.playerController.startAction(
        'gather',
        BALANCE_CONFIG.INTERACTION.GATHER_SEC / this.spellEffects.getGatherSpeedMult(),
        faceDir,
        () => {
          audioManager.play('step_sand', 1.0);
          this.effects?.spawnHarvestPuff(target.tileX, target.tileY, target.elevTier, 0xe8c97d);
        },
        () => {
          this.spawnWorldDropBatch('sand', 2, target.tileX, target.tileY, target.elevTier);
          this.markSaveDirty();
          this.emitHudSnapshot();
        },
        0.5
      );
      return;
    }

    // 5. Resource node actions
    if (target.kind === 'node') {
      if (st.isSwimming) {
        audioManager.play('blocked');
        this.bridge.onToast('Cannot gather while swimming', 'warn');
        return;
      }
      const prop = target.prop;
      const ic = BALANCE_CONFIG.INTERACTION;
      const speedMult = this.spellEffects.getGatherSpeedMult();
      const durProt = this.spellEffects.hasDurabilityProtection();

      if (target.action === 'inspect_cooldown') {
        this.bridge.onToast(`${target.label}: ${target.sublabel}`, 'info');
        return;
      }

      if (target.action === 'chop') {
        if (this.inventory.getEquippedTool() !== 'axe') {
          audioManager.play('blocked');
          this.bridge.onToast('Equip Axe', 'warn');
          return;
        }
        if (!this.survival.canPerformStrenuous()) {
          audioManager.play('blocked');
          this.bridge.onToast('Need >50% stamina to chop', 'warn');
          return;
        }
        const cost = durProt
          ? Math.ceil(BALANCE_CONFIG.SURVIVAL.STAMINA_CHOP_COST * 0.5)
          : BALANCE_CONFIG.SURVIVAL.STAMINA_CHOP_COST;
        this.survival.consumeStamina(cost);
        const maxHp = prop.maxHp ?? ic.TREE_HP;
        const dmg = Math.max(1, this.inventory.getEquippedToolTier() + this.spellEffects.getWoodcutDamageBonus());

        this.playerController.startAction(
          'chop',
          ic.CHOP_SWING_SEC / speedMult,
          faceDir,
          () => {
            audioManager.play('axe_hit');
            this.chunkManager?.shakeNode(prop.nodeId);
            this.effects?.spawnWoodChips(prop.tileX, prop.tileY, prop.elevTier, false);
          },
          () => {
            const cur = this.worldState.getNodeState(prop.nodeId);
            if (cur?.depleted || cur?.isStump) return;
            const nextHp = (cur?.hp ?? maxHp) - dmg;
            if (nextHp <= 0) {
              const isStandingTree = prop.kind === 'tree';
              this.worldState.setNodeState({
                nodeId: prop.nodeId,
                hp: 0,
                depleted: !isStandingTree,
                isStump: isStandingTree,
              });
              const chopOut = this.ecosystem?.notifyTreeChopped(prop, this.clock.totalGameMinutes);
              this.chunkManager?.refreshNodeVisual(prop.nodeId);
              this.chunkManager?.syncEcosystemVisualChanges();
              audioManager.play('tree_fall');
              this.effects?.spawnWoodChips(prop.tileX, prop.tileY, prop.elevTier, true);

              const bonusWood =
                this.spellEffects.getWoodYieldBonus() +
                (Math.random() < this.spellEffects.getFortuneChance() ? 1 : 0);
              const woodQty = (isStandingTree ? 3 : 2) + bonusWood;
              const tk = prop.textureKey;
              const tv = prop.treeVariant;
              const isPalm =
                prop.resourceKind === 'banana_tree' ||
                prop.resourceKind === 'coconut_palm' ||
                tk.includes('banana') ||
                tk.includes('coconut');
              const isHardwood =
                tv === 'oak' ||
                tv === 'normal_deep' ||
                tv === 'jungle_canopy' ||
                tv === 'swamp_willow' ||
                tk.includes('oak') ||
                tk.includes('normal_deep') ||
                tk.includes('jungle') ||
                tk.includes('willow');
              const isPine =
                tv === 'pine' ||
                tv === 'pine_snow' ||
                tk.includes('pine');
              const speciesBonus: Array<{ id: string; qty: number }> = [];
              if (isStandingTree && isPalm) {
                speciesBonus.push({ id: 'palm_wood', qty: 2 });
              } else if (isStandingTree && isHardwood) {
                speciesBonus.push({ id: 'hardwood_log', qty: 1 + (Math.random() < 0.45 ? 1 : 0) });
              }
              if (isStandingTree && isPine) {
                speciesBonus.push({ id: 'pine_resin', qty: 1 + (Math.random() < 0.35 ? 1 : 0) });
              }
              let totalSlots =
                woodQty + (isStandingTree ? 1 : 0) + (chopOut?.extraSeedItem ? 1 : 0);
              for (const b of speciesBonus) totalSlots += b.qty;
              let cursor = 0;
              this.spawnWorldDropBatch('wood', woodQty, prop.tileX, prop.tileY, prop.elevTier, cursor, totalSlots);
              cursor += woodQty;
              for (const b of speciesBonus) {
                this.spawnWorldDropBatch(b.id, b.qty, prop.tileX, prop.tileY, prop.elevTier, cursor, totalSlots);
                cursor += b.qty;
              }
              if (isStandingTree) {
                this.spawnWorldDropBatch('branch', 1, prop.tileX, prop.tileY, prop.elevTier, cursor, totalSlots);
                cursor += 1;
              }
              if (chopOut?.extraSeedItem) {
                this.spawnWorldDropBatch(chopOut.extraSeedItem, 1, prop.tileX, prop.tileY, prop.elevTier, cursor, totalSlots);
              }
            } else {
              this.worldState.setNodeState({
                ...cur,
                nodeId: prop.nodeId,
                hp: nextHp,
              });
            }
            this.markSaveDirty();
            this.refreshInteractionTarget();
            this.emitHudSnapshot();
          },
          0.52
        );
        return;
      }

      if (target.action === 'mine') {
        if (this.inventory.getEquippedTool() !== 'pickaxe') {
          audioManager.play('blocked');
          this.bridge.onToast('Need Pickaxe', 'warn');
          return;
        }
        if (!this.survival.canPerformStrenuous()) {
          audioManager.play('blocked');
          this.bridge.onToast('Need >50% stamina to mine', 'warn');
          return;
        }
        const cost = durProt
          ? Math.ceil(BALANCE_CONFIG.SURVIVAL.STAMINA_MINE_COST * 0.5)
          : BALANCE_CONFIG.SURVIVAL.STAMINA_MINE_COST;
        this.survival.consumeStamina(cost);
        const isCoal = prop.resourceKind === 'coal_rock';
        const maxHp = prop.maxHp ?? (isCoal || prop.dropItemId ? ic.COAL_ROCK_HP : ic.ROCK_HP);
        const dmg = Math.max(1, this.inventory.getEquippedToolTier() + this.spellEffects.getMiningDamageBonus());

        this.playerController.startAction(
          'mine',
          ic.MINE_SWING_SEC / speedMult,
          faceDir,
          () => {
            audioManager.play('pickaxe_hit');
            this.chunkManager?.shakeNode(prop.nodeId);
            this.effects?.spawnRockSparks(prop.tileX, prop.tileY, prop.elevTier, false);
          },
          () => {
            const cur = this.worldState.getNodeState(prop.nodeId);
            if (cur?.depleted) return;
            const nextHp = (cur?.hp ?? maxHp) - dmg;
            if (nextHp <= 0) {
              this.worldState.setNodeState({
                nodeId: prop.nodeId,
                hp: 0,
                depleted: true,
              });
              this.ecosystem?.notifyMineralMined(prop);
              this.chunkManager?.refreshNodeVisual(prop.nodeId);
              audioManager.play('rock_break');
              this.effects?.spawnRockSparks(prop.tileX, prop.tileY, prop.elevTier, true);

              const bonusOre =
                this.spellEffects.getMiningYieldBonus() +
                (Math.random() < this.spellEffects.getFortuneChance() ? 1 : 0);

              if (prop.dropItemId) {
                const oreQty = 2 + bonusOre;
                this.spawnWorldDropBatch('stone', 1, prop.tileX, prop.tileY, prop.elevTier, 0, oreQty + 1);
                this.spawnWorldDropBatch(prop.dropItemId, oreQty, prop.tileX, prop.tileY, prop.elevTier, 1, oreQty + 1);
              } else if (isCoal) {
                this.spawnWorldDropBatch('stone', 2, prop.tileX, prop.tileY, prop.elevTier, 0, 4 + bonusOre);
                this.spawnWorldDropBatch('coal', 2 + bonusOre, prop.tileX, prop.tileY, prop.elevTier, 2, 4 + bonusOre);
              } else {
                this.spawnWorldDropBatch('stone', 3 + bonusOre, prop.tileX, prop.tileY, prop.elevTier, 0, 3 + bonusOre);
              }
            } else {
              this.worldState.setNodeState({
                ...cur,
                nodeId: prop.nodeId,
                hp: nextHp,
              });
            }
            this.markSaveDirty();
            this.refreshInteractionTarget();
            this.emitHudSnapshot();
          },
          0.52
        );
        return;
      }

      // Light hand harvest or ground pickup
      if (!this.survival.canLightGather()) {
        audioManager.play('blocked');
        this.bridge.onToast('Exhausted — pause to recover stamina', 'warn');
        return;
      }
      const gCost = durProt
        ? Math.ceil(BALANCE_CONFIG.SURVIVAL.STAMINA_GATHER_COST * 0.5)
        : BALANCE_CONFIG.SURVIVAL.STAMINA_GATHER_COST;
      this.survival.consumeStamina(gCost);

      const isPickup = target.action === 'pickup';
      const dur = (isPickup ? ic.PICKUP_SEC : ic.GATHER_SEC) / speedMult;

      const rewardTable: Record<
        string,
        { itemId: string; qty: number; sfx: 'gather_berry' | 'harvest_veg' | 'pickup'; puff: number }
      > = {
        fruit_tree: { itemId: 'apple', qty: 2, sfx: 'gather_berry', puff: 0xe0483e },
        banana_tree: { itemId: 'banana', qty: 2, sfx: 'gather_berry', puff: 0xf7cf46 },
        coconut_palm: { itemId: 'coconut', qty: 2, sfx: 'gather_berry', puff: 0x8f5d38 },
        berry_bush: { itemId: 'berry', qty: 3, sfx: 'gather_berry', puff: 0xd94149 },
        carrot: { itemId: 'carrot', qty: 2, sfx: 'harvest_veg', puff: 0xed8432 },
        potato: { itemId: 'potato', qty: 2, sfx: 'harvest_veg', puff: 0xc9a165 },
        tomato: { itemId: 'tomato', qty: 2, sfx: 'harvest_veg', puff: 0xe04338 },
        cabbage: { itemId: 'cabbage', qty: 1, sfx: 'harvest_veg', puff: 0x6ecf5f },
        corn: { itemId: 'corn', qty: 2, sfx: 'harvest_veg', puff: 0xf5cf47 },
        onion: { itemId: 'onion', qty: 2, sfx: 'harvest_veg', puff: 0xb86694 },
        mushroom: { itemId: 'mushroom', qty: 2, sfx: 'harvest_veg', puff: 0xc9624c },
        branch: { itemId: 'branch', qty: 2, sfx: 'pickup', puff: 0x9c623a },
        stone_pickup: { itemId: 'stone', qty: 2, sfx: 'pickup', puff: 0xaab0c0 },
        fiber: { itemId: 'fiber', qty: 2, sfx: 'harvest_veg', puff: 0x76cc58 },
        herb: { itemId: 'herb', qty: 1, sfx: 'harvest_veg', puff: 0x54b878 },
      };

      const v5Reward = prop.dropItemId
        ? {
            itemId: prop.dropItemId,
            qty: prop.resourceKind === 'relic_pickup' ? 1 : 2,
            sfx: (prop.resourceKind === 'relic_pickup'
              ? 'pickup'
              : prop.resourceKind === 'wild_fruit'
                ? 'gather_berry'
                : 'harvest_veg') as 'gather_berry' | 'harvest_veg' | 'pickup',
            puff: prop.resourceKind === 'magic_flora' ? 0x9d6eff : prop.resourceKind === 'relic_pickup' ? 0xffd15c : 0x7be062,
          }
        : undefined;

      const reward = v5Reward ?? rewardTable[prop.resourceKind];
      if (!reward) return;

      this.playerController.startAction(
        'gather',
        dur,
        faceDir,
        () => {
          audioManager.play(reward.sfx);
          this.effects?.spawnHarvestPuff(prop.tileX, prop.tileY, prop.elevTier, reward.puff);
        },
        () => {
          const prev = this.worldState.getNodeState(prop.nodeId);
          const seasonId = this.seasonal.getSnapshot(this.clock.day, this.clock.minuteOfDay).season;
          const plantState = resolveWildPlantState(
            prop,
            prev,
            this.clock.totalGameMinutes,
            seasonId
          );
          if (!plantState.harvestable) {
            return;
          }

          const isNonRenewable = isNonRenewableGatherNode(prop);
          const harvOut = isNonRenewable
            ? undefined
            : this.ecosystem?.notifyFloraHarvested(prop, this.clock.totalGameMinutes);
          const permanentRemoved = isNonRenewable || Boolean(harvOut?.permanentRemoved);
          const cooldownGameMin = permanentRemoved
            ? undefined
            : resolveWildCooldownGameMin(prop);

          this.worldState.setNodeState({
            ...prev,
            nodeId: prop.nodeId,
            harvestedAtGameMin: this.clock.totalGameMinutes,
            cooldownGameMin,
            harvestCount: (prev?.harvestCount ?? 0) + 1,
            depleted: permanentRemoved ? true : prev?.depleted,
          });
          this.chunkManager?.refreshNodeVisual(prop.nodeId);
          this.chunkManager?.syncEcosystemVisualChanges();

          const bonusGather =
            prop.resourceKind === 'relic_pickup'
              ? 0
              : this.spellEffects.getHarvestYieldBonus() +
                (Math.random() < this.spellEffects.getFortuneChance() ? 1 : 0);
          const dropQty = reward.qty + bonusGather;

          this.spawnWorldDropBatch(
            reward.itemId,
            dropQty,
            prop.tileX,
            prop.tileY,
            prop.elevTier
          );

          if (prop.seedItemId) {
            this.spawnWorldDropBatch(
              prop.seedItemId,
              1,
              prop.tileX,
              prop.tileY,
              prop.elevTier,
              dropQty,
              dropQty + 1
            );
          } else if (
            prop.resourceKind === 'carrot' ||
            prop.resourceKind === 'potato' ||
            prop.resourceKind === 'tomato' ||
            prop.resourceKind === 'cabbage' ||
            prop.resourceKind === 'corn' ||
            prop.resourceKind === 'onion'
          ) {
            this.spawnWorldDropBatch(
              `${prop.resourceKind}_seed`,
              1,
              prop.tileX,
              prop.tileY,
              prop.elevTier,
              dropQty,
              dropQty + 1
            );
          } else if (prop.resourceKind === 'fiber' && !prop.dropItemId && Math.random() < 0.25) {
            const wildGrainSeed = Math.random() < 0.68 ? 'wheat_seed' : 'pumpkin_seed';
            this.spawnWorldDropBatch(
              wildGrainSeed,
              1,
              prop.tileX,
              prop.tileY,
              prop.elevTier,
              dropQty,
              dropQty + 1
            );
          }

          // V8 natural beeswax foraging yield on flowering/fruiting flora & herbs
          if (
            (prop.resourceKind === 'berry_bush' ||
              prop.resourceKind === 'fruit_tree' ||
              prop.resourceKind === 'wild_fruit' ||
              prop.resourceKind === 'herb') &&
            Math.random() < 0.3
          ) {
            this.spawnWorldDropBatch(
              'beeswax',
              1,
              prop.tileX,
              prop.tileY,
              prop.elevTier,
              dropQty + 1,
              dropQty + 2
            );
          }

          this.markSaveDirty();
          this.refreshInteractionTarget();
          this.emitHudSnapshot();
        },
        0.5
      );
    }
  }

  // --- Respawn after Defeat ---

  public respawnPlayer(): void {
    if (!this.world || !this.playerController) return;
    this.survival.respawn();
    this.lastWasDead = false;

    const rp = this.worldState.respawnPoint;
    const lastBed = this.worldState.getLastPlacedBed();
    let tx = this.world.spawn.tileX;
    let ty = this.world.spawn.tileY;
    let msg = 'Recovered at clearing spawn';

    if (rp) {
      const safe = this.playerController.validatePosition(rp.tileX, rp.tileY);
      tx = safe.tileX;
      ty = safe.tileY;
      msg = 'Recovered at Respawn Shrine';
    } else if (lastBed) {
      tx = lastBed.tileX + 0.9;
      ty = lastBed.tileY + 0.9;
      msg = 'Recovered beside your bed';
    }

    this.playerController.teleportSafe(tx, ty, 'down');
    this.catCompanion?.snapToPlayerOnSleep(tx, ty);

    audioManager.play('wake_up');
    this.bridge.onToast(msg, 'info');
    this.syncPlayerVisuals();
    this.flushSaveNow();
    this.emitHudSnapshot();
  }

  // --- Visual Lifecycle for Placed Workstations & Dropped Bundles ---

  private resolvePlacedTextureKey(obj: PlacedObject): string {
    if (obj.kind === 'fence') {
      const mask = this.worldState.getFenceConnectionMask(Math.floor(obj.tileX), Math.floor(obj.tileY));
      return ensureFenceTexture(this, obj.itemId ?? 'wood_fence', mask);
    }
    if (obj.kind === 'gate') {
      const mask = this.worldState.getFenceConnectionMask(Math.floor(obj.tileX), Math.floor(obj.tileY));
      return ensureGateTexture(this, obj.itemId ?? 'wood_gate', mask, Boolean(obj.gateOpen));
    }
    if (obj.itemId && getFurnitureDef(obj.itemId)) {
      return ensureFurnitureTexture(this, obj.itemId, obj.rotation ?? 0);
    }
    if (obj.kind === 'lantern') {
      return ensureLanternTexture(this, obj.itemId ?? 'iron_lantern');
    }
    if (
      obj.kind === 'seed_processor' ||
      obj.kind === 'water_converter' ||
      obj.kind === 'material_processor' ||
      obj.kind === 'spell_maker' ||
      obj.kind === 'respawn_shrine' ||
      obj.kind === 'sprinkler' ||
      obj.kind === 'decor'
    ) {
      const active = obj.kind === 'respawn_shrine' && this.worldState.respawnPoint?.shrineId === obj.id;
      return ensureV5WorkstationTexture(this, obj.kind, obj.itemId ?? obj.kind, active);
    }
    return WS_TEXTURE_IDLE[obj.kind] ?? 'ws_crafting_table';
  }

  private createPlacedVisual(obj: PlacedObject): void {
    const sp = tileToScreen(obj.tileX, obj.tileY, obj.elevTier);
    const rx = Math.round(sp.x);
    const ry = Math.round(sp.y);
    const isFurnitureSprite = Boolean(obj.itemId && getFurnitureDef(obj.itemId));

    const shadow = this.add
      .image(rx + 4, ry + 3, obj.kind === 'bed' ? 'shadow_medium' : 'shadow_small')
      .setOrigin(0.5, 0.5)
      .setScale(obj.kind === 'bed' ? 1.0 : obj.kind === 'fence' || obj.kind === 'gate' ? 0.6 : 0.9)
      .setDepth(-50000 + computeGroundDepth(obj.tileX, obj.tileY) * 0.01);

    const def = obj.itemId ? getItemDef(obj.itemId) : undefined;
    const isLit = Boolean(
      obj.campfire?.isLit ||
        (obj.furnace && obj.furnace.burnRemainingSec > 0) ||
        (obj.kind === 'lantern' && (obj.lightConfig?.enabled ?? true)) ||
        (obj.lightConfig && obj.lightConfig.enabled) ||
        (obj.kind === 'respawn_shrine' && this.worldState.respawnPoint?.shrineId === obj.id)
    );
    const sprite = this.add
      .sprite(rx, ry, this.resolvePlacedTextureKey(obj))
      .setOrigin(0.5, obj.kind === 'gate' ? 19 / 28 : isFurnitureSprite ? 23 / 30 : 0.85)
      .setDepth(computeGroundDepth(obj.tileX, obj.tileY, 0.15));

    let glow: Phaser.GameObjects.Image | undefined;
    let glowScale = 2.0;
    if (obj.kind === 'campfire' || obj.kind === 'furnace') {
      glowScale = obj.kind === 'campfire' ? 2.4 : 1.75;
      glow = this.add
        .image(rx, ry - 14, 'warm_glow')
        .setOrigin(0.5, 0.5)
        .setBlendMode(Phaser.BlendModes.ADD)
        .setDepth(computeGroundDepth(obj.tileX, obj.tileY, 1.5))
        .setScale(glowScale)
        .setVisible(isLit);
    } else if (obj.lightConfig || (obj.kind === 'lantern' && def?.lanternSpec)) {
      const lCfg = obj.lightConfig ?? getDefaultLightConfigForId(obj.itemId);
      glowScale = Math.max(1.2, lCfg.radiusTiles * 0.34);
      const tint = parseInt(lCfg.colorHex.replace('#', ''), 16) || 0xffcc66;
      glow = this.add
        .image(rx, ry - 18, 'warm_glow')
        .setOrigin(0.5, 0.5)
        .setTint(tint)
        .setBlendMode(Phaser.BlendModes.ADD)
        .setDepth(computeGroundDepth(obj.tileX, obj.tileY, 1.5))
        .setScale(glowScale)
        .setVisible(lCfg.enabled);
    } else if (obj.kind === 'respawn_shrine') {
      glowScale = 1.65;
      glow = this.add
        .image(rx, ry - 18, 'warm_glow')
        .setOrigin(0.5, 0.5)
        .setTint(0x4ef0d8)
        .setBlendMode(Phaser.BlendModes.ADD)
        .setDepth(computeGroundDepth(obj.tileX, obj.tileY, 1.5))
        .setScale(glowScale)
        .setVisible(isLit);
    }

    this.placedVisuals.set(obj.id, { sprite, shadow, glow, kind: obj.kind, isLit, glowScale });
    this.syncPlacedVisualLit(obj.id);
  }

  private syncPlacedVisualLit(objId: string): void {
    const obj = this.worldState.placedObjects.get(objId);
    const vis = this.placedVisuals.get(objId);
    if (!obj || !vis) return;

    if (obj.kind === 'campfire' && obj.campfire) {
      vis.isLit = obj.campfire.isLit;
      if (vis.isLit) {
        if (this.anims.exists('campfire_burn')) {
          vis.sprite.play('campfire_burn', true);
        }
      } else {
        vis.sprite.stop();
        vis.sprite.setTexture('ws_campfire_off');
      }
      vis.glow?.setVisible(vis.isLit);
    } else if (obj.kind === 'furnace' && obj.furnace) {
      vis.isLit = obj.furnace.burnRemainingSec > 0;
      if (vis.isLit) {
        if (this.anims.exists('furnace_burn')) {
          vis.sprite.play('furnace_burn', true);
        }
      } else {
        vis.sprite.stop();
        vis.sprite.setTexture('ws_furnace_off');
      }
      vis.glow?.setVisible(vis.isLit);
    } else if (obj.kind === 'respawn_shrine') {
      vis.isLit = this.worldState.respawnPoint?.shrineId === obj.id;
      vis.glow?.setVisible(vis.isLit);
    }
  }

  private destroyPlacedVisual(objId: string): void {
    const vis = this.placedVisuals.get(objId);
    if (!vis) return;
    vis.sprite.destroy();
    vis.shadow.destroy();
    vis.glow?.destroy();
    this.placedVisuals.delete(objId);
  }

  private createDroppedVisual(
    drop: DroppedItem,
    popFrom?: { tileX: number; tileY: number; elevTier: number }
  ): void {
    const sp = tileToScreen(drop.tileX, drop.tileY, drop.elevTier);
    const rx = Math.round(sp.x);
    const ry = Math.round(sp.y);
    const texKey = ensureDropTexture(this, drop.itemId);
    const isItemIcon = texKey !== 'dropped_bundle';

    const shadow = this.add
      .image(rx + 1, ry + 2, 'shadow_small')
      .setOrigin(0.5, 0.5)
      .setScale(0.38)
      .setDepth(-50000 + computeGroundDepth(drop.tileX, drop.tileY) * 0.01);

    const baseY = ry - 2;
    const sprite = this.add
      .image(rx, baseY, texKey)
      .setOrigin(0.5, 0.85)
      .setScale(isItemIcon ? 0.58 : 1)
      .setDepth(computeGroundDepth(drop.tileX, drop.tileY, 0.05));

    const vis: DroppedVisual = {
      sprite,
      shadow,
      baseY,
      phase: Math.random() * Math.PI * 2,
      hopping: false,
    };
    this.droppedVisuals.set(drop.id, vis);

    if (popFrom) {
      const startSp = tileToScreen(popFrom.tileX, popFrom.tileY, popFrom.elevTier);
      vis.hopping = true;
      sprite.setPosition(Math.round(startSp.x), Math.round(startSp.y - 12));
      this.tweens.add({
        targets: sprite,
        x: rx,
        y: baseY - 12,
        duration: 145,
        ease: 'Quad.easeOut',
        onComplete: () => {
          if (!sprite.scene) return;
          this.tweens.add({
            targets: sprite,
            y: baseY,
            duration: 155,
            ease: 'Bounce.easeOut',
            onComplete: () => {
              vis.hopping = false;
            },
          });
        },
      });
    }
  }

  private destroyDroppedVisual(dropId: string): void {
    const vis = this.droppedVisuals.get(dropId);
    if (!vis) return;
    vis.sprite.destroy();
    vis.shadow.destroy();
    this.droppedVisuals.delete(dropId);
  }

  private clearDynamicVisuals(): void {
    for (const vis of this.placedVisuals.values()) {
      vis.sprite.destroy();
      vis.shadow.destroy();
      vis.glow?.destroy();
    }
    this.placedVisuals.clear();
    for (const vis of this.buildingVisuals.values()) {
      vis.sprite.destroy();
      vis.shadow.destroy();
      vis.doorPad?.destroy();
    }
    this.buildingVisuals.clear();
    for (const vis of this.landmarkVisuals.values()) {
      vis.sprite.destroy();
      vis.shadow.destroy();
    }
    this.landmarkVisuals.clear();
    for (const vis of this.chestVisuals.values()) {
      vis.sprite.destroy();
      vis.shadow.destroy();
      vis.glow?.destroy();
    }
    this.chestVisuals.clear();
    for (const vis of this.droppedVisuals.values()) {
      vis.sprite.destroy();
      vis.shadow.destroy();
    }
    this.droppedVisuals.clear();
    for (const m of this.detectorMarkers) {
      m.destroy();
    }
    this.detectorMarkers = [];
  }

  private applyWorldCameraBounds(world: WorldData): void {
    const s = world.size;
    const left = -s * WORLD_CONFIG.TILE_HALF_W - 128;
    const width = s * WORLD_CONFIG.TILE_WIDTH + 256;
    const top = -WORLD_CONFIG.MAX_ELEV_TIER * WORLD_CONFIG.ELEV_STEP_PX - 160;
    const height = s * WORLD_CONFIG.TILE_HEIGHT + 360;
    this.cameras.main.setBounds(left, top, width, height);
  }

  // --- Main Frame Loop ---

  public update(_time: number, deltaMs: number): void {
    if (!this.world || !this.chunkManager || !this.playerController) return;

    const updateStartMs = performance.now();
    // Strict per-step 50ms clamp prevents tunneling; keep up to 100ms for smooth 2-substep movement on slow frames
    const frameDtSec = Math.min(0.1, Math.max(0, deltaMs / 1000));
    const rawDt = Math.min(0.05, frameDtSec);
    if (deltaMs > 0) {
      const clampedMs = Math.min(250, deltaMs);
      const instFps = Math.min(144, 1000 / Math.max(1, clampedMs));
      this.smoothedFps = this.smoothedFps * 0.9 + instFps * 0.1;
      this.avgFrameMs = this.avgFrameMs * 0.92 + clampedMs * 0.08;
      if (clampedMs > this.maxFrameMs) this.maxFrameMs = clampedMs;
      this.maxFrameResetTimer += rawDt;
      if (this.maxFrameResetTimer >= 3.0) {
        this.maxFrameResetTimer = 0;
        this.maxFrameMs = this.avgFrameMs;
      }
    }

    // Check keyboard modal toggles even while modals are open
    const activeEl = typeof document !== 'undefined' ? document.activeElement : null;
    const isTyping =
      activeEl !== null &&
      (activeEl.tagName === 'INPUT' || activeEl.tagName === 'TEXTAREA');

    if (!isTyping && this.keys && !this.isSleepTransition) {
      if (Phaser.Input.Keyboard.JustDown(this.keys.ESC)) {
        if (this.placementKind || this.placementEngine.state) {
          this.cancelPlacement();
        } else {
          this.bridge.onToggleModal('pause');
        }
      } else if (Phaser.Input.Keyboard.JustDown(this.keys.P)) {
        this.bridge.onToggleModal('pause');
      } else if (Phaser.Input.Keyboard.JustDown(this.keys.R) && !this.paused && (this.placementKind || this.placementEngine.state)) {
        this.rotatePlacement();
      } else if (Phaser.Input.Keyboard.JustDown(this.keys.B) && !this.paused) {
        this.bridge.onToggleModal('build');
      } else if (Phaser.Input.Keyboard.JustDown(this.keys.I) && !this.paused) {
        this.bridge.onToggleModal('inventory');
      } else if (Phaser.Input.Keyboard.JustDown(this.keys.C) && !this.paused) {
        this.bridge.onToggleModal('craft');
      } else if (Phaser.Input.Keyboard.JustDown(this.keys.M) && !this.paused) {
        this.bridge.onToggleModal('map');
      }
    }

    // If paused, render lighting once on pause entry & mute ambient without burning GPU every frame
    if (this.paused) {
      this.ambientTimer += rawDt;
      if (this.ambientTimer >= 0.15) {
        this.ambientTimer = 0;
        audioManager.updateAmbience(audioManager.getLastMix(), 0.15, true);
      }
      if (!this.pausedLightRendered) {
        this.pausedLightRendered = true;
        const pSt = this.playerController.state;
        const pGx = clamp(Math.floor(pSt.tileX), 0, this.world.size - 1);
        const pGy = clamp(Math.floor(pSt.tileY), 0, this.world.size - 1);
        const pIdx = pGy * this.world.size + pGx;
        const pausedSeason = this.seasonal.getSnapshot(this.clock.day, this.clock.minuteOfDay);
        const pausedWeather = this.weather.sampleAtmosphere(
          this.world.biome[pIdx] as BiomeId,
          this.world.elevTier[pIdx],
          pausedSeason
        );
        this.renderLightingOverlay(undefined, pausedWeather, pausedSeason);
      }
      return;
    }

    // 1. Two-finger pinch-to-zoom
    this.handlePinchZoom();

    // 2. Accelerated Sleep Time State Machine OR Normal FPS-independent Game Clock
    if (this.sleepSession) {
      const sess = this.sleepSession;
      if (sess.phase === 'advancing') {
        const reached = this.clock.stepTowardTotalMinutes(
          sess.targetTotalGameMin,
          sess.rateGameMinPerSec * rawDt
        );
        this.chunkManager.setCurrentGameMin(this.clock.totalGameMinutes);
        sess.uiSyncAccum += rawDt;

        if (reached) {
          sess.phase = 'holding';
          sess.holdRemainingSec = BALANCE_CONFIG.CLOCK.SLEEP_WAKE_HOLD_SEC;
          if (!sess.recoveryApplied) {
            sess.recoveryApplied = true;
            this.survival.applySleepRecovery();
            const totalMin = this.clock.totalGameMinutes;
            const regrown = this.worldState.collectRegrownNodes(totalMin, getRegenMinutesForNodeId);
            for (const id of regrown) this.chunkManager.refreshNodeVisual(id);
            audioManager.play('wake_up');
          }
          this.bridge.onSleepFade({
            active: true,
            phase: 'fading_out',
            label: `Day ${this.clock.day} · 6:00 AM`,
          });
          this.emitHudSnapshot();
        } else if (sess.uiSyncAccum >= 0.07) {
          sess.uiSyncAccum = 0;
          const snap = this.clock.getSnapshot();
          this.bridge.onSleepFade({
            active: true,
            phase: 'holding',
            label: `Sleeping · Day ${snap.day} · ${snap.formattedTime}`,
          });
          this.hudDirty = true;
        }
      } else {
        sess.holdRemainingSec -= rawDt;
        if (sess.holdRemainingSec <= 0) {
          this.finishSleepSession();
        }
      }
    } else if (!this.isSleepTransition && !this.survival.state.isDead) {
      this.clock.advance(rawDt);
      this.chunkManager.setCurrentGameMin(this.clock.totalGameMinutes);
    }

    // 2b. Advance V4 SeasonalManager, WeatherManager, and FarmingManager deterministically
    const curTotalGameMin = this.clock.totalGameMinutes;
    const gameMinDelta = Math.max(0, curTotalGameMin - this.prevTotalGameMin);
    this.prevTotalGameMin = curTotalGameMin;
    const seasonSnap = this.seasonal.getSnapshot(this.clock.day, this.clock.minuteOfDay);

    if (this.sleepSession) {
      if (gameMinDelta > 0) {
        this.weather.advanceFromSleep(gameMinDelta, seasonSnap);
        this.farming?.tickGameMinutes(curTotalGameMin, seasonSnap, this.weather.current, this.spellEffects);
        if (this.ecosystem) {
          const pst = this.playerController.state;
          const sgx = clamp(Math.floor(pst.tileX), 0, this.world.size - 1);
          const sgy = clamp(Math.floor(pst.tileY), 0, this.world.size - 1);
          const sIdx = sgy * this.world.size + sgx;
          const sleepWeather = this.weather.sampleAtmosphere(
            this.world.biome[sIdx] as BiomeId,
            this.world.elevTier[sIdx],
            seasonSnap
          );
          this.chunkManager.setEcosystemContext(this.ecosystem, seasonSnap, sleepWeather);
          this.ecosystem.advanceElapsedGameMin(
            gameMinDelta,
            curTotalGameMin,
            this.chunkManager.getLoadedEcoChunkKeys(),
            seasonSnap,
            sleepWeather
          );
          this.chunkManager.syncEcosystemVisualChanges();
        }
        this.wildlife?.advanceElapsedGameMin(gameMinDelta);
      }
    } else if (!this.isSleepTransition && !this.survival.state.isDead) {
      if (this.spellEffects.tick(rawDt)) {
        this.hudDirty = true;
      }
      this.weather.update(
        rawDt,
        gameMinDelta,
        seasonSnap,
        undefined,
        () => {
          audioManager.play('thunder', 0.9);
          this.cameras.main.shake(180, 0.004);
        }
      );
      if (this.ecosystem) {
        const pst = this.playerController.state;
        const ugx = clamp(Math.floor(pst.tileX), 0, this.world.size - 1);
        const ugy = clamp(Math.floor(pst.tileY), 0, this.world.size - 1);
        const uIdx = ugy * this.world.size + ugx;
        const curWeather = this.weather.sampleAtmosphere(
          this.world.biome[uIdx] as BiomeId,
          this.world.elevTier[uIdx],
          seasonSnap
        );
        this.chunkManager.setEcosystemContext(this.ecosystem, seasonSnap, curWeather);
        this.ecosystem.update(
          rawDt,
          gameMinDelta,
          curTotalGameMin,
          this.chunkManager.getLoadedEcoChunkKeys(),
          seasonSnap,
          curWeather
        );
        this.chunkManager.syncEcosystemVisualChanges();
      }
      if (gameMinDelta > 0) {
        this.farming?.tickGameMinutes(curTotalGameMin, seasonSnap, this.weather.current, this.spellEffects);
      }
    }

    // 3. Gather directional + action inputs
    let ix = 0;
    let iy = 0;
    let wantsRun = this.bridge.input.runHeld || this.bridge.input.runToggle;
    let wantsJump = false;

    const canControl = !this.modalBlocksMovement && !this.isSleepTransition && !this.survival.state.isDead;
    if (canControl) {
      if (!isTyping && this.cursors && this.keys) {
        if (this.cursors.left.isDown || this.keys.A.isDown) ix -= 1;
        if (this.cursors.right.isDown || this.keys.D.isDown) ix += 1;
        if (this.cursors.up.isDown || this.keys.W.isDown) iy -= 1;
        if (this.cursors.down.isDown || this.keys.S.isDown) iy += 1;
        if (this.keys.SHIFT.isDown) wantsRun = true;
        if (Phaser.Input.Keyboard.JustDown(this.keys.SPACE)) wantsJump = true;
        if (Phaser.Input.Keyboard.JustDown(this.keys.E)) {
          this.triggerPrimaryInteract();
        }
        if (Phaser.Input.Keyboard.JustDown(this.keys.F)) {
          this.fillWaterskinAtTarget();
        }
        if (Phaser.Input.Keyboard.JustDown(this.keys.Q)) {
          this.consumeQuickFood();
        }
      }

      if (this.bridge.input.joyActive) {
        ix = this.bridge.input.joyX;
        iy = this.bridge.input.joyY;
      }
      if (this.bridge.input.jumpQueued) {
        this.bridge.input.jumpQueued = false;
        wantsJump = true;
      }
      if (this.bridge.input.interactQueued) {
        this.bridge.input.interactQueued = false;
        this.triggerPrimaryInteract();
      }
    } else {
      // Clear queued one-shot inputs while locked
      this.bridge.input.jumpQueued = false;
      this.bridge.input.interactQueued = false;
    }

    // 4. Advance decoupled V2-V5 player physics using reusable hooks & safe anti-tunneling substepping
    const st = this.playerController.state;
    if (!this.cachedPlayerHooks) {
      this.cachedPlayerHooks = {
        getNearbyProps: (tx, ty) => this.chunkManager!.getNearbyProps(tx, ty),
        getEffectivePropRadius: (p) => this.chunkManager!.getEffectiveCollisionRadius(p),
        getPlacedObjects: () => this.worldState.placedObjects.values(),
        getFenceConnectionMask: (gx, gy) => this.worldState.getFenceConnectionMask(gx, gy),
        getPlacedBuildings: () => this.worldState.placedBuildings.values(),
        getTreasureChests: () => this.worldState.treasureChests.values(),
        getPlacedTileSpeedMult: (gx, gy) => {
          const pt = this.worldState.getPlacedTile(gx, gy);
          return pt ? (getItemDef(pt.tileItemId)?.tileSpec?.speedMult ?? 1) : 1;
        },
        speedBoostMultiplier: 1,
        survival: this.survival,
        onStep: (surface: SurfaceType, isRunning: boolean, parity: number) => {
          const cur = this.playerController!.state;
          const tier = this.playerController!.sampleTier(cur.tileX, cur.tileY);
          this.effects?.spawnFootprint(cur.tileX, cur.tileY, tier, surface, isRunning, parity);
          audioManager.play(EightScene.STEP_SFX_MAP[surface], isRunning ? 1.0 : 0.72);
        },
        onSwimStroke: (tx, ty, tier) => {
          this.effects?.spawnWaterRing(tx, ty, tier - 0.28, 1.05);
          audioManager.play('swim', 0.85);
        },
        onJump: (surface) => {
          const cur = this.playerController!.state;
          const tier = this.playerController!.sampleTier(cur.tileX, cur.tileY);
          this.effects?.spawnJumpOrLand(cur.tileX, cur.tileY, tier, surface, false);
          audioManager.play('jump');
        },
        onLand: (surface) => {
          const cur = this.playerController!.state;
          const tier = this.playerController!.sampleTier(cur.tileX, cur.tileY);
          this.effects?.spawnJumpOrLand(cur.tileX, cur.tileY, tier, surface, true);
          audioManager.play(
            surface === 'shallow_water' || surface === 'deep_water' ? 'land_water' : 'land'
          );
        },
        onWaterEnter: (tx, ty, tier) => {
          this.effects?.spawnWaterSplash(tx, ty, tier);
          audioManager.play('water_enter');
        },
        onWaterExit: (tx, ty, tier) => {
          this.effects?.spawnWaterRing(tx, ty, tier - 0.25, 1.15);
          audioManager.play('water_exit');
        },
        onBlockedFeedback: (reason) => {
          audioManager.play('blocked', 0.7);
          this.bridge.onToast(reason, 'warn');
        },
      };
    }
    this.cachedPlayerHooks.speedBoostMultiplier = this.spellEffects.getSpeedMultiplier();
    if (frameDtSec > 0.05) {
      const halfDt = frameDtSec * 0.5;
      this.playerController.update(ix, iy, wantsRun, wantsJump, halfDt, this.cachedPlayerHooks);
      this.playerController.update(ix, iy, wantsRun, false, halfDt, this.cachedPlayerHooks);
    } else {
      this.playerController.update(ix, iy, wantsRun, wantsJump, frameDtSec, this.cachedPlayerHooks);
    }

    // If stamina dropped below 20%, automatically clear touch run toggle so player isn't spammed
    if (this.bridge.input.runToggle && !this.survival.canRun()) {
      this.bridge.input.runToggle = false;
    }

    // 5. Tick active campfires & furnaces
    const wsTick = this.worldState.tickWorkstations(rawDt);
    for (const changedId of wsTick.litStateChangedIds) {
      this.syncPlacedVisualLit(changedId);
      this.markSaveDirty();
    }
    if (wsTick.anyUiDirty && this.openWorkstationId) {
      this.hudDirty = true;
    }

    // Sync any newly dropped overflow items spawned by campfire completion
    if (this.worldState.droppedItems.size !== this.droppedVisuals.size) {
      for (const drop of this.worldState.droppedItems.values()) {
        if (!this.droppedVisuals.has(drop.id)) this.createDroppedVisual(drop);
      }
    }

    // 5b. Proximity auto-pickup for ready ground drops
    if (
      !this.isSleepTransition &&
      !this.survival.state.isDead &&
      !st.isSwimming &&
      this.worldState.droppedItems.size > 0
    ) {
      const nowMs = performance.now();
      const pickupR = BALANCE_CONFIG.INTERACTION.DROP_PICKUP_RADIUS_TILES;
      let pickedAny = false;
      let hitFull = false;

      for (const drop of Array.from(this.worldState.droppedItems.values())) {
        if (drop.pickupReadyAtMs !== undefined && nowMs < drop.pickupReadyAtMs) {
          continue;
        }
        const dist = Math.hypot(drop.tileX - st.tileX, drop.tileY - st.tileY);
        if (dist > pickupR) continue;

        const res = this.inventory.addItem(drop.itemId, drop.quantity);
        if (res.added > 0) {
          const def = getItemDef(drop.itemId);
          this.bridge.onResourceGain?.(drop.itemId, def?.name ?? drop.itemId, res.added);
          if (res.overflow <= 0) {
            this.worldState.droppedItems.delete(drop.id);
            this.destroyDroppedVisual(drop.id);
          } else {
            drop.quantity = res.overflow;
            hitFull = true;
          }
          pickedAny = true;
        } else {
          hitFull = true;
        }
      }

      if (pickedAny) {
        audioManager.play('pickup');
        this.markSaveDirty();
        this.hudDirty = true;
      }
      if (hitFull && nowMs >= this.invFullWarnCooldownUntil) {
        this.invFullWarnCooldownUntil = nowMs + 2800;
        audioManager.play('blocked', 0.65);
        this.bridge.onToast('Inventory full', 'warn');
      }
    }

    // 5c. Reveal exploration fog of war & discover landmarks as player travels
    if (
      this.exploration &&
      Math.hypot(st.tileX - this.lastRevealX, st.tileY - this.lastRevealY) >= 0.75
    ) {
      this.lastRevealX = st.tileX;
      this.lastRevealY = st.tileY;
      const rev = this.exploration.revealAround(
        st.tileX,
        st.tileY,
        this.playerController.sampleTier(st.tileX, st.tileY)
      );
      if (rev.newlyDiscovered.length > 0) {
        audioManager.play('pickup', 0.85);
        for (const lm of rev.newlyDiscovered) {
          this.bridge.onToast(`Discovered: ${lm.name}`, 'gain');
        }
      }
      const lmNew = discoverV72LandmarksAround(this.worldState, st.tileX, st.tileY, this.clock.day);
      if (lmNew.length > 0) {
        audioManager.play('pickup', 0.9);
        for (const lm of lmNew) {
          this.bridge.onToast(`Landmark Discovered: ${lm.name}!`, 'gain');
        }
        this.hudDirty = true;
        this.markSaveDirty();
      }
      if (rev.revealedAny) {
        // Let normal ~5.5 Hz HUD tick refresh minimap & debounce exploration-only saves to 10s
        this.markExplorationDirty();
      }
    }

    // 6. Sample local seasonal weather & advance 5 survival meters (paused while sleeping or dead)
    const exp = this.computeBiomeExposure(st.tileX, st.tileY);
    const lighting = this.clock.sampleLighting(exp.desert, exp.snow, exp.volcanic);
    const pGx = clamp(Math.floor(st.tileX), 0, this.world.size - 1);
    const pGy = clamp(Math.floor(st.tileY), 0, this.world.size - 1);
    const pIdx = pGy * this.world.size + pGx;
    const playerBiome = this.world.biome[pIdx] as BiomeId;
    const weatherAtPlayer = this.weather.sampleAtmosphere(
      playerBiome,
      this.world.elevTier[pIdx],
      seasonSnap
    );
    this.syncChunkAppearance(seasonSnap, weatherAtPlayer);

    if (!this.isSleepTransition && !this.survival.state.isDead) {
      const heatBonus = this.worldState.computeHeatBonusAt(st.tileX, st.tileY);
      const onLava = this.playerController.isOnLava(st.tileX, st.tileY);
      const survRes = this.survival.update({
        dtSec: rawDt,
        biomeTempBase: exp.baseTemp,
        desertExposure: exp.desert,
        clockTempOffset: lighting.tempOffset,
        weatherTempOffset: weatherAtPlayer.tempOffset + seasonSnap.tempOffset,
        weatherExertionDrain: weatherAtPlayer.staminaExertionDrain,
        inShallowWater: st.inShallowWater,
        isSwimming: st.isSwimming,
        isRunning: st.isRunning,
        isMoving: st.isMoving,
        isBusyAction: st.isBusyAction,
        nearbyHeatBonus: heatBonus,
        onLava,
        effects: this.spellEffects,
      });
      if (onLava) {
        const nowMs = performance.now();
        if (Math.random() < 0.35) {
          this.effects?.spawnLavaEmberBurst(
            st.tileX,
            st.tileY,
            this.playerController.sampleTier(st.tileX, st.tileY)
          );
        }
        if (nowMs - this.lastLavaToastAt >= 1600) {
          this.lastLavaToastAt = nowMs;
          audioManager.play('lava_burn', 0.9);
          this.bridge.onToast('Molten lava — move away!', 'warn');
        }
      } else if (survRes.tookHazardDamage) {
        this.hazardWarnCooldown -= rawDt;
        if (this.hazardWarnCooldown <= 0) {
          this.hazardWarnCooldown = 3.5;
          audioManager.play('warning', 0.65);
        }
      }
      this.checkSurvivalThresholdAlerts();
      if (!this.lastWasDead && this.survival.state.isDead) {
        this.lastWasDead = true;
        this.cancelPlacement(true);
        this.setOpenWorkstation(null, true);
        this.inspectedPlotCoords = null;
        this.hudDirty = true;
        this.emitHudSnapshot();
      }
    }

    if (this.inspectedPlotCoords) {
      const distPlot = Math.hypot(
        this.inspectedPlotCoords.gx + 0.5 - st.tileX,
        this.inspectedPlotCoords.gy + 0.5 - st.tileY
      );
      if (distPlot > 3.2 || !this.farming?.getPlotAt(this.inspectedPlotCoords.gx, this.inspectedPlotCoords.gy)) {
        this.inspectedPlotCoords = null;
        this.hudDirty = true;
      }
    }

    // 7. Update pooled footprints/particles, living flora/weather, wildlife & cat companion
    this.effects?.update(rawDt);
    this.glowPulseTime += rawDt;

    for (const vis of this.droppedVisuals.values()) {
      if (!vis.hopping) {
        vis.sprite.y = Math.round(vis.baseY + Math.sin(this.glowPulseTime * 3.1 + vis.phase) * 2);
      }
    }

    // Subtle warm fire, lantern & shrine glow pulse
    for (const vis of this.placedVisuals.values()) {
      if (vis.glow && vis.isLit) {
        const flicker = Math.sin(this.glowPulseTime * 6.8 + vis.sprite.x) * 0.08;
        vis.glow.setScale(vis.glowScale + flicker);
        const minAlpha = vis.kind === 'lantern' ? 0.3 : 0.22;
        vis.glow.setAlpha(minAlpha + lighting.darkness * 0.42);
      }
    }

    // 8. Sync player sprite, detector pulse rings, placement ghost & interaction reticle
    this.syncPlayerVisuals();
    this.syncDetectorMarkers();
    this.refreshInteractionTarget();
    this.syncTargetReticle();
    this.syncPlacementGhost(st.isMoving);

    // 9. Smooth camera follow, pixel-aligned zoom & V8 player-behind-canopy alpha fade
    const cam = this.cameras.main;
    const sp = tileToScreen(st.tileX, st.tileY, st.visualElevTier);
    this.chunkManager.updateTreeCanopyOcclusion(
      st.tileX,
      st.tileY,
      sp.x,
      sp.y,
      this.playerSprite?.depth ?? computeGroundDepth(st.tileX, st.tileY),
      rawDt
    );
    const followT = 1 - Math.exp(-9.5 * Math.min(0.05, rawDt));
    this.cameraTarget.x += (sp.x - this.cameraTarget.x) * followT;
    this.cameraTarget.y += (sp.y - 22 - this.cameraTarget.y) * followT;
    cam.centerOn(Math.round(this.cameraTarget.x), Math.round(this.cameraTarget.y));

    if (Math.abs(cam.zoom - this.targetZoom) > 0.002) {
      const zLerp = 1 - Math.exp(-12 * Math.min(0.05, rawDt));
      cam.setZoom(cam.zoom + (this.targetZoom - cam.zoom) * zLerp);
    } else if (cam.zoom !== this.targetZoom) {
      cam.setZoom(this.targetZoom);
    }

    // 10. Exact isometric diamond chunk streaming & DisplayList frustum culling
    const wv = cam.worldView;
    const focusCx = Math.floor(st.tileX / this.world.chunkSize);
    const focusCy = Math.floor(st.tileY / this.world.chunkSize);
    this.chunkManager.updateStreamingForView(
      wv.left,
      wv.top,
      wv.right,
      wv.bottom,
      focusCx,
      focusCy,
      WORLD_CONFIG.STREAMING.maxChunkBakesPerFrame
    );

    // 10b. Living world wildlife, cat companion & weather/water/sway particles
    this.wildlife?.syncLoadedChunks(
      this.chunkManager.getLoadedChunksIterable(),
      this.chunkManager.getRevision()
    );
    this.wildlife?.update(
      rawDt,
      st.tileX,
      st.tileY,
      lighting.isNight,
      weatherAtPlayer.rainIntensity > 0.2,
      weatherAtPlayer.effectiveWeather === 'thunderstorms',
      seasonSnap.season,
      curTotalGameMin,
      gameMinDelta
    );
    this.catCompanion?.update(
      rawDt,
      st.tileX,
      st.tileY,
      st.isMoving,
      lighting.isNight
    );
    this.envAnim?.update(
      rawDt,
      cam,
      weatherAtPlayer,
      seasonSnap,
      lighting.darkness,
      playerBiome
    );

    // 11. Render quarter-res day/night lighting + overcast/fog/lightning overlay
    this.renderLightingOverlay(lighting, weatherAtPlayer, seasonSnap);

    // 12. Periodic resource node regrowth check (~every 2s)
    this.regenTimer += rawDt;
    if (this.regenTimer >= 2.0) {
      this.regenTimer = 0;
      const regrown = this.worldState.collectRegrownNodes(
        this.clock.totalGameMinutes,
        getRegenMinutesForNodeId
      );
      for (const id of regrown) {
        this.chunkManager.refreshNodeVisual(id);
      }
    }

    // 13. Smooth ambient audio crossfade (~6 Hz) including waterfall, rain & wind proximity
    this.ambientTimer += rawDt;
    if (this.ambientTimer >= 0.16) {
      const dtAmb = this.ambientTimer;
      this.ambientTimer = 0;
      const nearW = findNearestWaterTile(this.world, st.tileX, st.tileY, 6.5);
      const cfDist = this.worldState.getNearestLitCampfireDist(st.tileX, st.tileY);
      const fnDist = this.worldState.getNearestLitFurnaceDist(st.tileX, st.tileY);

      let minWfDist = Infinity;
      const wfs = this.chunkManager.getLoadedWaterfalls();
      for (let i = 0; i < wfs.length; i++) {
        const d = Math.hypot(wfs[i].tileX - st.tileX, wfs[i].tileY - st.tileY);
        if (d < minWfDist) minWfDist = d;
      }

      audioManager.updateAmbience(
        {
          forestWeight: exp.forest,
          desertWeight: exp.desert,
          snowWeight: exp.snow,
          volcanicWeight: exp.volcanic,
          isNight: lighting.isNight,
          nearWaterFactor: nearW ? clamp(1 - nearW.dist / 6.5, 0, 1) : 0,
          nearWaterfallFactor: Number.isFinite(minWfDist) ? clamp(1 - minWfDist / 9.5, 0, 1) : 0,
          nearCampfireFactor: Number.isFinite(cfDist) ? clamp(1 - cfDist / 7.0, 0, 1) : 0,
          nearFurnaceFactor: Number.isFinite(fnDist) ? clamp(1 - fnDist / 5.5, 0, 1) : 0,
          rainIntensity: weatherAtPlayer.rainIntensity,
          windIntensity: weatherAtPlayer.windSpeed,
        },
        dtAmb,
        false
      );
    }

    // 14. Throttled React HUD snapshot (~5 Hz or immediately when dirty)
    this.hudTimer += rawDt;
    if (this.hudTimer >= 0.18 || (this.hudDirty && this.hudTimer >= 0.05)) {
      this.hudTimer = 0;
      this.hudDirty = false;
      this.emitHudSnapshot();
    }

    // 15. Throttled debug panel update (only active if panel toggled open)
    if (this.debugOpen) {
      this.debugTimer += rawDt;
      if (this.debugTimer >= 0.2) {
        this.debugTimer = 0;
        this.emitDebugSnapshot();
      }
    }

    // 16. Reliable debounced mutation save & periodic auto-save (every 20s)
    if (this.dirtySaveTimer >= 0) {
      this.dirtySaveTimer -= rawDt;
      if (this.dirtySaveTimer <= 0) {
        this.flushSaveNow();
      }
    }
    this.autoSaveTimer += rawDt;
    if (this.autoSaveTimer >= BALANCE_CONFIG.AUTO_SAVE_INTERVAL_SEC) {
      this.flushSaveNow();
    }

    this.lastUpdateMs = this.lastUpdateMs * 0.8 + (performance.now() - updateStartMs) * 0.2;
  }

  private computeBiomeExposure(tileX: number, tileY: number): {
    forest: number;
    desert: number;
    snow: number;
    volcanic: number;
    baseTemp: number;
  } {
    if (!this.playerController) {
      return { forest: 1, desert: 0, snow: 0, volcanic: 0, baseTemp: 50 };
    }
    const info = this.playerController.sampleClimateAndBiome(tileX, tileY);
    let forest = 0;
    let desert = 0;
    let snow = 0;
    let volcanic = 0;

    const addWeight = (b: BiomeId, w: number) => {
      if (b === BiomeId.Desert) desert += w;
      else if (b === BiomeId.SnowyMountains) snow += w;
      else if (b === BiomeId.Volcanic) volcanic += w;
      else forest += w;
    };
    addWeight(info.biome, 1 - info.secondaryBlend);
    addWeight(info.secondaryBiome, info.secondaryBlend);
    return { forest, desert, snow, volcanic, baseTemp: info.baseTemp };
  }

  private syncChunkAppearance(
    seasonSnap: SeasonSnapshot,
    weatherAtPlayer: WeatherAtmosphere
  ): void {
    if (!this.chunkManager) return;
    const key = `${seasonSnap.visualPhaseKey}_${weatherAtPlayer.visualKey}`;
    if (key === this.lastWeatherVisualKey) return;
    this.lastWeatherVisualKey = key;
    this.chunkManager.setAppearanceState({
      season: seasonSnap.season,
      springWeight: seasonSnap.springWeight,
      summerWeight: seasonSnap.summerWeight,
      autumnWeight: seasonSnap.autumnWeight,
      winterWeight: seasonSnap.winterWeight,
      wetness: weatherAtPlayer.wetness,
      snowAccumulation: weatherAtPlayer.snowAccumulation,
      key,
    });
  }

  private syncDetectorMarkers(): void {
    if (!this.playerController || !this.chunkManager) return;
    const equippedDetector = this.inventory.getEquippedTool() === 'detector';
    const resRadius = this.spellEffects.getResourceDetectRadius();
    const rareRadius = this.spellEffects.getRareDetectRadius();
    const activeRadius = Math.max(equippedDetector ? 20 : 0, resRadius, rareRadius);

    if (activeRadius <= 0 || this.paused || this.survival.state.isDead) {
      for (const m of this.detectorMarkers) m.setVisible(false);
      return;
    }

    const st = this.playerController.state;
    const props = this.chunkManager.getNearbyProps(st.tileX, st.tileY);
    const hits: Array<{ tileX: number; tileY: number; elevTier: number; tint: number }> = [];
    const wantRareOnly = rareRadius > 0 && resRadius === 0 && !equippedDetector;

    for (let i = 0; i < props.length && hits.length < 14; i++) {
      const p = props[i];
      const rk = p.resourceKind;
      const isOre =
        rk === 'copper_rock' ||
        rk === 'iron_rock' ||
        rk === 'tin_rock' ||
        rk === 'silver_rock' ||
        rk === 'gold_rock' ||
        rk === 'crystal_rock' ||
        rk === 'mineral_rock' ||
        rk === 'coal_rock';
      const isRare =
        rk === 'gold_rock' ||
        rk === 'silver_rock' ||
        rk === 'crystal_rock' ||
        rk === 'magic_flora' ||
        rk === 'relic_pickup';
      if (!isOre && !isRare) continue;
      if (wantRareOnly && !isRare) continue;
      const nodeSt = this.worldState.getNodeState(p.nodeId);
      if (nodeSt?.depleted) continue;
      const d = Math.hypot(p.tileX - st.tileX, p.tileY - st.tileY);
      if (d > activeRadius || d < 1.2) continue;
      hits.push({
        tileX: p.tileX,
        tileY: p.tileY,
        elevTier: p.elevTier,
        tint: isRare ? 0xd875ff : 0x57e8ff,
      });
    }

    while (this.detectorMarkers.length < hits.length) {
      const img = this.add
        .image(0, 0, 'target_reticle')
        .setOrigin(0.5, 0.5)
        .setBlendMode(Phaser.BlendModes.ADD);
      this.detectorMarkers.push(img);
    }

    const pulse = 0.65 + Math.sin(this.glowPulseTime * 5.5) * 0.2;
    for (let i = 0; i < this.detectorMarkers.length; i++) {
      const m = this.detectorMarkers[i];
      if (i < hits.length) {
        const h = hits[i];
        const sp = tileToScreen(h.tileX, h.tileY, h.elevTier);
        const nextDepth = computeGroundDepth(h.tileX, h.tileY, 2.5);
        m.setPosition(Math.round(sp.x), Math.round(sp.y - 6))
          .setTint(h.tint)
          .setScale(pulse)
          .setAlpha(0.75)
          .setVisible(true);
        if (Math.abs(m.depth - nextDepth) > 0.08) m.setDepth(nextDepth);
      } else {
        m.setVisible(false);
      }
    }
  }

  private renderLightingOverlay(
    precomputed?: ReturnType<GameClock['sampleLighting']>,
    weatherAtPlayer?: WeatherAtmosphere,
    seasonSnap?: SeasonSnapshot
  ): void {
    if (!this.dayNight || !this.playerController) return;
    const cam = this.cameras.main;
    const st = this.playerController.state;
    const exp = this.computeBiomeExposure(st.tileX, st.tileY);
    const rawSample = precomputed ?? this.clock.sampleLighting(exp.desert, exp.snow, exp.volcanic);
    const nv = this.spellEffects.getNightVisionFactor();
    const sample =
      nv > 0
        ? { ...rawSample, darkness: rawSample.darkness * (1 - nv * 0.86) }
        : rawSample;

    const lights: LightSourceScreen[] = [];
    if (sample.darkness > 0.08 || (weatherAtPlayer?.fogIntensity ?? 0) > 0.1 || nv > 0) {
      const z = cam.zoom || 1;
      const toScreen = (wx: number, wy: number) => ({
        x: (wx - cam.scrollX - cam.width * 0.5) * z + cam.width * 0.5,
        y: (wy - cam.scrollY - cam.height * 0.5) * z + cam.height * 0.5,
      });

      // Gentle readability halo around player (expanded by Night Vision spell)
      const pWorld = tileToScreen(st.tileX, st.tileY, st.visualElevTier);
      const ps = toScreen(pWorld.x, pWorld.y - 24);
      lights.push({
        screenX: ps.x,
        screenY: ps.y,
        radiusPx: (140 + nv * 180) * z,
        strength: Math.min(0.95, 0.42 + nv * 0.45),
        warm: false,
      });

      // Campfires, furnaces, 10 colored lanterns & active respawn shrines punch light cleanly
      const flicker = Math.sin(this.glowPulseTime * 6.8) * 10;
      for (const obj of this.worldState.placedObjects.values()) {
        if (obj.campfire?.isLit) {
          const w = tileToScreen(obj.tileX, obj.tileY, obj.elevTier);
          const s = toScreen(w.x, w.y - 14);
          lights.push({
            screenX: s.x,
            screenY: s.y,
            radiusPx: (245 + flicker) * z,
            strength: 0.94,
            warm: true,
          });
        } else if (obj.furnace && obj.furnace.burnRemainingSec > 0) {
          const w = tileToScreen(obj.tileX, obj.tileY, obj.elevTier);
          const s = toScreen(w.x, w.y - 14);
          lights.push({
            screenX: s.x,
            screenY: s.y,
            radiusPx: (170 + flicker * 0.6) * z,
            strength: 0.82,
            warm: true,
          });
        } else if (obj.lightConfig || obj.kind === 'lantern') {
          const cfg = obj.lightConfig ?? getDefaultLightConfigForId(obj.itemId);
          if (cfg.enabled) {
            const w = tileToScreen(obj.tileX, obj.tileY, obj.elevTier);
            appendViewportLight(
              lights,
              w.x,
              w.y - 18,
              cam.scrollX,
              cam.scrollY,
              z,
              cam.width,
              cam.height,
              cfg,
              this.glowPulseTime,
              w.x * 0.01,
              34
            );
          }
        } else if (obj.kind === 'respawn_shrine' && this.worldState.respawnPoint?.shrineId === obj.id) {
          const w = tileToScreen(obj.tileX, obj.tileY, obj.elevTier);
          const s = toScreen(w.x, w.y - 18);
          lights.push({
            screenX: s.x,
            screenY: s.y,
            radiusPx: (115 + flicker * 0.3) * z,
            strength: 0.72,
            warm: false,
            colorRgb: [90, 240, 220],
          });
        }
      }

      // Subtle magical glow on arcane V7.2 landmarks
      for (const lm of this.worldState.v72Landmarks.values()) {
        const lDef = getV72LandmarkDef(lm.kind);
        if (!lDef?.glowHex) continue;
        const w = tileToScreen(lm.tileX, lm.tileY, lm.elevTier);
        appendViewportLight(
          lights,
          w.x,
          w.y - 22,
          cam.scrollX,
          cam.scrollY,
          z,
          cam.width,
          cam.height,
          {
            colorHex: lDef.glowHex,
            radiusTiles: lm.radius + 3.5,
            brightness: 0.82,
            animation: 'pulse',
            enabled: true,
          },
          this.glowPulseTime,
          lm.tileX,
          34
        );
      }
    }

    this.dayNight.render(sample, lights, cam, weatherAtPlayer, seasonSnap);
  }

  private refreshInteractionTarget(): void {
    if (!this.world || !this.chunkManager || !this.playerController) {
      this.currentTarget = null;
      this.canFillWaterskinNow = false;
      this.canRefillWateringCanNow = false;
      return;
    }
    const st = this.playerController.state;
    const nearby = this.chunkManager.getNearbyProps(st.tileX, st.tileY);
    const equippedTool = this.inventory.getEquippedTool();
    this.currentTarget = findBestInteractionTarget({
      world: this.world,
      worldState: this.worldState,
      nearbyProps: nearby,
      playerX: st.tileX,
      playerY: st.tileY,
      playerFacing: st.facing,
      totalGameMin: this.clock.totalGameMinutes,
      equippedTool,
      equippedSeedCrop: this.getEquippedSeedCrop(),
      cat: this.catCompanion && !this.catCompanion.hidden ? this.catCompanion : null,
      farming: this.farming,
      hasFullWaterskin: this.inventory.countItem('waterskin_full') > 0,
      wateringCanCharges: this.farming?.wateringCanCharges ?? 0,
      eco: this.ecosystem ?? undefined,
      season: this.seasonal.getSnapshot(this.clock.day, this.clock.minuteOfDay).season,
    });

    // Notify in centralized HUD area (with cooldown) when approaching a tool-gated node bare-handed
    const t = this.currentTarget;
    if (
      t &&
      t.kind === 'node' &&
      t.needsTool &&
      equippedTool !== t.needsTool &&
      !this.modalBlocksMovement &&
      !this.isSleepTransition &&
      !this.placementKind
    ) {
      const hintKey = `${t.prop.nodeId}:${t.needsTool}`;
      const nowMs = Date.now();
      if (hintKey !== this.lastTargetHintKey || nowMs >= this.targetHintCooldownUntil) {
        this.lastTargetHintKey = hintKey;
        this.targetHintCooldownUntil = nowMs + 4200;
        this.bridge.onToast(
          t.needsTool === 'axe' ? 'Equip Axe' : 'Need Pickaxe',
          'warn'
        );
      }
    } else if (!t || t.kind !== 'node' || !t.needsTool || equippedTool === t.needsTool) {
      this.lastTargetHintKey = '';
    }

    const nearWater = findNearestWaterTile(this.world, st.tileX, st.tileY) !== null;
    const hasEmpty = this.inventory.countItem('waterskin_empty') > 0;
    const canNeedsRefill =
      this.hasAnyWateringCan() &&
      Boolean(this.farming && this.farming.wateringCanCharges < WATERING_CAN_MAX_CHARGES);
    this.canRefillWateringCanNow = nearWater && canNeedsRefill;
    this.canFillWaterskinNow = nearWater && (hasEmpty || canNeedsRefill);
  }

  private checkSurvivalThresholdAlerts(): void {
    if (this.modalBlocksMovement || this.isSleepTransition || this.survival.state.isDead) return;
    const w = this.survival.getSnapshot().warnings;
    const checks: Array<[string, boolean, string]> = [
      ['lowHealth', w.lowHealth, 'Low Health — recover soon'],
      ['lowHunger', w.lowHunger, 'Hunger Low — eat food'],
      ['lowThirst', w.lowThirst, 'Thirst Low — drink water'],
      ['extremeCold', w.extremeCold, 'Freezing — seek warmth'],
      ['extremeHot', w.extremeHot, 'Overheating — seek shade or water'],
      ['exhausted', w.exhausted, 'Exhausted — rest to recover stamina'],
    ];
    const nowMs = Date.now();
    for (const [key, active, msg] of checks) {
      const wasActive = Boolean(this.prevSurvivalWarnFlags[key]);
      this.prevSurvivalWarnFlags[key] = active;
      if (active && !wasActive) {
        const nextAllowed = this.survivalWarnCooldownUntil[key] ?? 0;
        if (nowMs >= nextAllowed) {
          this.survivalWarnCooldownUntil[key] = nowMs + 12000;
          this.bridge.onToast(msg, 'warn');
        }
      }
    }
  }

  private syncTargetReticle(): void {
    if (!this.targetReticle) return;
    if (
      !this.currentTarget ||
      this.placementKind ||
      this.isSleepTransition ||
      this.survival.state.isDead ||
      this.currentTarget.kind === 'sand'
    ) {
      this.targetReticle.setVisible(false);
      return;
    }

    const t = this.currentTarget;
    const sp = tileToScreen(t.tileX, t.tileY, t.elevTier);
    const pulse = 0.94 + Math.sin(this.glowPulseTime * 5.2) * 0.06;
    const nextRetDepth = -40000 + computeGroundDepth(t.tileX, t.tileY) * 0.01;
    this.targetReticle
      .setPosition(Math.round(sp.x), Math.round(sp.y))
      .setScale(pulse)
      .setAlpha(0.85)
      .setVisible(true);
    if (Math.abs(this.targetReticle.depth - nextRetDepth) > 0.08) {
      this.targetReticle.setDepth(nextRetDepth);
    }
  }

  private syncPlacementGhost(playerMoved: boolean): void {
    const peSt = this.placementEngine.state;
    if (!this.placementGhost || (!this.placementKind && !peSt) || !this.playerController) {
      this.placementGhost?.setVisible(false);
      this.placementOverlayGraphics?.clear();
      return;
    }
    if (playerMoved && !this.placementPinnedByPointer) {
      this.snapPlacementAheadOfPlayer();
    }
    this.evaluatePlacementValidity();

    const activeState = this.placementEngine.state;
    if (activeState && this.placementOverlayGraphics) {
      this.placementEngine.drawFootprintOverlay(
        this.placementOverlayGraphics,
        activeState.elevTier * WORLD_CONFIG.ELEV_STEP_PX
      );
    }

    if (activeState?.category === 'building') {
      const bDef = getBuildingDef(activeState.targetId);
      const cxTile = activeState.tileX + activeState.footprintW * 0.5;
      const cyTile = activeState.tileY + activeState.footprintH * 0.5;
      const sp = tileToScreen(cxTile, cyTile, activeState.elevTier);
      const artH = (activeState.footprintW + activeState.footprintH) * 8 + 62;
      const cy = artH - Math.floor((activeState.footprintW + activeState.footprintH) * 8 * 0.5) - 6;
      const ghostTex = ensureBuildingTexture(this, activeState.targetId, activeState.rotation, 1);

      this.placementGhost
        .setTexture(ghostTex)
        .setPosition(Math.round(sp.x), Math.round(sp.y))
        .setOrigin(0.5, cy / artH)
        .setScale(1.0)
        .setTint(activeState.valid ? 0x80ff9e : 0xff6b6b)
        .setAlpha(activeState.valid ? 0.85 : 0.72)
        .setDepth(computeGroundDepth(cxTile, cyTile, 4))
        .setVisible(Boolean(bDef));
      return;
    }

    const tier = this.playerController.sampleTier(this.placementTileX, this.placementTileY);
    const sp = tileToScreen(this.placementTileX, this.placementTileY, tier);
    const itemId = activeState?.targetId ?? this.placementItemId ?? undefined;
    const isFurn = Boolean(itemId && getFurnitureDef(itemId));
    const gx = Math.floor(this.placementTileX);
    const gy = Math.floor(this.placementTileY);
    const mask = this.worldState.getFenceConnectionMask(gx, gy);

    const ghostTex = this.placementIsTile && itemId
      ? ensureDropTexture(this, itemId)
      : this.placementKind === 'gate'
        ? ensureGateTexture(this, itemId ?? 'wood_gate', mask, false)
        : this.placementKind === 'fence'
          ? ensureFenceTexture(this, itemId ?? 'wood_fence', mask)
          : isFurn && itemId
            ? ensureFurnitureTexture(this, itemId, activeState?.rotation ?? 0)
            : this.placementKind === 'lantern'
              ? ensureLanternTexture(this, itemId ?? 'iron_lantern')
              : ensureV5WorkstationTexture(
                  this,
                  this.placementKind ?? 'decor',
                  itemId,
                  false
                );

    this.placementGhost
      .setTexture(ghostTex)
      .setPosition(Math.round(sp.x), Math.round(sp.y))
      .setOrigin(0.5, this.placementIsTile ? 0.5 : this.placementKind === 'gate' ? 19 / 28 : isFurn ? 23 / 30 : 0.85)
      .setScale(this.placementIsTile ? 0.9 : 1.0)
      .setTint(this.placementValid ? 0x80ff9e : 0xff6b6b)
      .setAlpha(this.placementValid ? 0.85 : 0.72)
      .setDepth(computeGroundDepth(this.placementTileX, this.placementTileY, 4))
      .setVisible(true);
  }

  private handlePinchZoom(): void {
    if (this.bridge.input.joyActive) {
      this.pinchStartDist = 0;
      return;
    }
    const p1 = this.input.pointer1;
    const p2 = this.input.pointer2;
    if (p1.isDown && p2.isDown) {
      const dist = Math.hypot(p1.x - p2.x, p1.y - p2.y);
      if (this.pinchStartDist === 0) {
        this.pinchStartDist = dist;
        this.pinchStartZoom = this.targetZoom;
      } else if (this.pinchStartDist > 12) {
        const factor = dist / this.pinchStartDist;
        this.targetZoom = clamp(
          this.pinchStartZoom * factor,
          WORLD_CONFIG.CAMERA.minZoom,
          WORLD_CONFIG.CAMERA.maxZoom
        );
      }
    } else {
      this.pinchStartDist = 0;
    }
  }

  private syncPlayerVisuals(): void {
    if (!this.playerController || !this.playerSprite || !this.playerShadow) return;
    const st = this.playerController.state;
    const sp = tileToScreen(st.tileX, st.tileY, st.visualElevTier);
    const rx = Math.round(sp.x);
    const ry = Math.round(sp.y);

    const shadowScale = st.isJumping
      ? clamp(1 - st.jumpHeightPx / 52, 0.52, 1.0)
      : 1.0;
    const shadowAlpha = st.isSwimming ? 0.15 : st.inShallowWater ? 0.35 : st.isSleeping ? 0 : 1.0;

    const nextShDepth = -50000 + computeGroundDepth(st.tileX, st.tileY) * 0.01;
    this.playerShadow
      .setPosition(rx + 4, ry + 2)
      .setScale(shadowScale)
      .setAlpha(shadowAlpha);
    if (Math.abs(this.playerShadow.depth - nextShDepth) > 0.08) {
      this.playerShadow.setDepth(nextShDepth);
    }

    const waterSink = st.isSwimming ? 6 : st.inShallowWater ? 2 : 0;
    const depthBias = st.isSleeping ? 0.8 : 0.25;
    const nextPlDepth = computeGroundDepth(st.tileX, st.tileY, depthBias);
    this.playerSprite.setPosition(rx, ry + waterSink - st.jumpHeightPx);
    if (Math.abs(this.playerSprite.depth - nextPlDepth) > 0.08) {
      this.playerSprite.setDepth(nextPlDepth);
    }

    const equipped = this.inventory.getEquippedTool();
    const toolVisual: HeldToolVisual =
      equipped === 'axe' ? 'axe' : equipped === 'pickaxe' ? 'pickaxe' : 'none';
    const toolAnimKey = `player_${toolVisual}_${st.animState}_${st.facing}`;
    const animKey = this.anims.exists(toolAnimKey)
      ? toolAnimKey
      : `player_${st.animState}_${st.facing}`;
    if (animKey !== this.lastAnimKey && this.anims.exists(animKey)) {
      this.lastAnimKey = animKey;
      this.playerSprite.play(animKey, true);
    }
  }

  private buildTargetSummary(): TargetSummary | null {
    const t = this.currentTarget;
    if (!t) return null;
    return {
      kind: t.kind,
      label: t.label,
      sublabel: t.sublabel,
      needsTool: t.kind === 'node' ? t.needsTool : undefined,
    };
  }

  private clonePlacedObject(obj: PlacedObject | undefined): PlacedObject | null {
    if (!obj) return null;
    return {
      id: obj.id,
      kind: obj.kind,
      itemId: obj.itemId,
      tileX: obj.tileX,
      tileY: obj.tileY,
      elevTier: obj.elevTier,
      campfire: obj.campfire
        ? {
            burnRemainingSec: obj.campfire.burnRemainingSec,
            maxBurnSec: obj.campfire.maxBurnSec,
            isLit: obj.campfire.isLit,
            cookJob: obj.campfire.cookJob ? { ...obj.campfire.cookJob } : null,
            readySlot: cloneSlot(obj.campfire.readySlot),
          }
        : undefined,
      furnace: obj.furnace
        ? {
            inputSlot: cloneSlot(obj.furnace.inputSlot),
            fuelSlot: cloneSlot(obj.furnace.fuelSlot),
            outputSlot: cloneSlot(obj.furnace.outputSlot),
            burnRemainingSec: obj.furnace.burnRemainingSec,
            maxBurnSec: obj.furnace.maxBurnSec,
            processElapsedSec: obj.furnace.processElapsedSec,
            processDurationSec: obj.furnace.processDurationSec,
            activeRecipeId: obj.furnace.activeRecipeId,
          }
        : undefined,
      chest: obj.chest ? { slots: cloneSlots(obj.chest.slots) } : undefined,
      seedProcessor: obj.seedProcessor
        ? {
            inputSlot: cloneSlot(obj.seedProcessor.inputSlot),
            outputSlot: cloneSlot(obj.seedProcessor.outputSlot),
            processElapsedSec: obj.seedProcessor.processElapsedSec,
            processDurationSec: obj.seedProcessor.processDurationSec,
            activeRecipeId: obj.seedProcessor.activeRecipeId,
          }
        : undefined,
      machine: obj.machine
        ? {
            activeJob: obj.machine.activeJob ? { ...obj.machine.activeJob } : null,
            readySlot: cloneSlot(obj.machine.readySlot),
            byproductSlot: cloneSlot(obj.machine.byproductSlot),
          }
        : undefined,
    };
  }

  private computeActiveWaypoint(curX: number, curY: number): WaypointHudInfo | null {
    const wid = this.worldState.activeWaypointMarkerId;
    if (!wid || !this.world) return null;

    let name = '';
    let color = '#ffd447';
    let wx = 0;
    let wy = 0;
    let found = false;

    const custom = this.worldState.customMarkers.get(wid);
    if (custom) {
      name = custom.name;
      color = custom.color;
      wx = custom.tileX + 0.5;
      wy = custom.tileY + 0.5;
      found = true;
    } else if (wid === 'spawn') {
      name = 'World Spawn';
      color = '#5eead4';
      wx = this.world.spawn.tileX;
      wy = this.world.spawn.tileY;
      found = true;
    } else if (wid.startsWith('bld:')) {
      const bld = this.worldState.placedBuildings.get(wid.slice(4));
      if (bld) {
        const def = getBuildingDef(bld.buildingId);
        name = bld.customName || def?.name || 'Building';
        color = bld.isStarterHouse ? '#4ade80' : '#f59e0b';
        wx = bld.tileX + 1.5;
        wy = bld.tileY + 1.5;
        found = true;
      }
    } else if (wid.startsWith('lm:')) {
      const lm = this.worldState.v72Landmarks.get(wid.slice(3));
      if (lm) {
        const def = getV72LandmarkDef(lm.kind);
        name = lm.name;
        color = def?.mapColor ?? '#ffd447';
        wx = lm.tileX;
        wy = lm.tileY;
        found = true;
      }
    }

    if (!found) return null;
    const dx = wx - curX;
    const dy = wy - curY;
    const distanceTiles = Math.round(Math.hypot(dx, dy));
    // Screen-space isometric bearing where 0deg points UP on screen
    const screenDx = (dx - dy) * WORLD_CONFIG.TILE_HALF_W;
    const screenDy = (dx + dy) * WORLD_CONFIG.TILE_HALF_H;
    const bearingDeg = Math.round(Math.atan2(screenDx, -screenDy) * (180 / Math.PI));

    return {
      markerId: wid,
      name,
      color,
      tileX: Math.round(wx),
      tileY: Math.round(wy),
      distanceTiles,
      bearingDeg,
    };
  }

  private buildHudSnapshot(
    targetSummary: TargetSummary | null,
    interiorBuildingId: string | null = null,
    interiorTargetFurnitureId: string | null = null
  ): HudStateSnapshot | null {
    if (!this.world || !this.playerController) return null;
    const st = this.playerController.state;
    const gx = clamp(Math.floor(st.tileX), 0, this.world.size - 1);
    const gy = clamp(Math.floor(st.tileY), 0, this.world.size - 1);
    const pIdx = gy * this.world.size + gx;
    const biomeId = this.world.biome[pIdx] as BiomeId;
    const seasonSnap = this.seasonal.getSnapshot(this.clock.day, this.clock.minuteOfDay);
    const weatherSnap = this.weather.sampleAtmosphere(
      biomeId,
      this.world.elevTier[pIdx],
      seasonSnap
    );

    const activeWs = this.openWorkstationId
      ? this.clonePlacedObject(this.worldState.placedObjects.get(this.openWorkstationId))
      : null;

    const inspectedPlot =
      this.inspectedPlotCoords && this.farming
        ? this.farming.getPlotInspection(
            this.inspectedPlotCoords.gx,
            this.inspectedPlotCoords.gy,
            seasonSnap,
            this.spellEffects
          )
        : null;

    const peSt = this.placementEngine.state;
    const activeBld = interiorBuildingId ? this.worldState.placedBuildings.get(interiorBuildingId) : undefined;
    const activeBldDef = activeBld ? getBuildingDef(activeBld.buildingId) : undefined;
    let discoveredLmCount = 0;
    for (const lm of this.worldState.v72Landmarks.values()) {
      if (lm.discovered) discoveredLmCount++;
    }

    return {
      seed: this.world.seed,
      biome: BIOME_LABELS[biomeId],
      playerTileX: Math.round(st.tileX * 10) / 10,
      playerTileY: Math.round(st.tileY * 10) / 10,
      playerFacing: st.facing,
      exploration: this.exploration?.getSnapshot() ?? {
        gridSize: WORLD_CONFIG.EXPLORATION.GRID_SIZE,
        exploredPct: 0,
        discoveredLandmarks: [],
      },
      clock: this.clock.getSnapshot(),
      season: {
        season: seasonSnap.season,
        label: seasonSnap.label,
        dayOfSeason: seasonSnap.dayOfSeason,
        daysPerSeason: seasonSnap.daysPerSeason,
        year: seasonSnap.year,
      },
      weather: {
        id: weatherSnap.effectiveWeather,
        label: weatherSnap.effectiveLabel,
        windSpeed: weatherSnap.windSpeed,
        wetness: weatherSnap.wetness,
        snowAccumulation: weatherSnap.snowAccumulation,
      },
      cat: {
        bonded: this.catCompanion?.bonded ?? false,
        affectionCount: this.catCompanion?.affectionCount ?? 0,
        hidden: this.catCompanion?.hidden ?? false,
      },
      wateringCanCharges: this.farming?.wateringCanCharges ?? WATERING_CAN_MAX_CHARGES,
      survival: this.survival.getSnapshot(),
      inventory: this.inventory.getSnapshot(),
      activeEffects: this.spellEffects.getActiveList(),
      respawnPoint: this.worldState.respawnPoint
        ? {
            tileX: this.worldState.respawnPoint.tileX,
            tileY: this.worldState.respawnPoint.tileY,
            label: this.worldState.respawnPoint.shrineId ? 'Respawn Shrine' : 'Home Bind',
          }
        : null,
      discoveredRecipes: Array.from(this.worldState.discoveredRecipes),
      inspectedPlot,
      playerOnPlacedTile: interiorBuildingId ? null : (this.worldState.getPlacedTile(gx, gy)?.tileItemId ?? null),
      target: targetSummary,
      canFillWaterskin: !interiorBuildingId && this.canFillWaterskinNow,
      canRefillWateringCan: !interiorBuildingId && this.canRefillWateringCanNow,
      emptyWaterskinCount: this.inventory.countItem('waterskin_empty'),
      selectedQuickFoodId: this.selectedQuickFoodId,
      isSleeping: this.isSleepTransition,
      isRunning: st.isRunning,
      isSwimming: !interiorBuildingId && st.isSwimming,
      isBusyAction: st.isBusyAction,
      actionProgress: st.activeActionProgress,
      placement: {
        active: Boolean(peSt || this.placementKind),
        kind: this.placementKind,
        category: peSt?.category ?? null,
        itemId: peSt?.targetId ?? this.placementItemId,
        label: peSt?.label ?? (this.placementItemId ? (getItemDef(this.placementItemId)?.name ?? this.placementItemId) : ''),
        isTile: this.placementIsTile,
        tileX: peSt ? peSt.tileX : this.placementTileX,
        tileY: peSt ? peSt.tileY : this.placementTileY,
        rotation: peSt?.rotation ?? 0,
        footprintW: peSt?.footprintW ?? 1,
        footprintH: peSt?.footprintH ?? 1,
        valid: peSt ? peSt.valid : this.placementValid,
        reason: peSt ? peSt.reason : this.placementReason,
      },
      activeWorkstation: activeWs,
      inInterior: Boolean(interiorBuildingId),
      activeBuildingId: interiorBuildingId,
      activeBuildingName: activeBld ? (activeBld.customName || activeBldDef?.name || 'Building') : null,
      interiorTargetFurnitureId,
      activeWaypoint: this.computeActiveWaypoint(st.tileX, st.tileY),
      customMarkers: Array.from(this.worldState.customMarkers.values()),
      buildingsCount: this.worldState.placedBuildings.size,
      discoveredV72Landmarks: discoveredLmCount,
      totalV72Landmarks: this.worldState.v72Landmarks.size,
      paused: this.paused,
      zoom: Math.round(this.targetZoom * 100) / 100,
    };
  }

  private emitHudSnapshot(): void {
    const snap = this.buildHudSnapshot(this.buildTargetSummary(), null, null);
    if (snap) this.bridge.onHudUpdate(snap);
  }

  public emitInteriorHudSnapshot(
    buildingId: string,
    target: TargetSummary | null,
    interiorTargetFurnitureId: string | null
  ): void {
    const snap = this.buildHudSnapshot(target, buildingId, interiorTargetFurnitureId);
    if (snap) this.bridge.onHudUpdate(snap);
  }

  private emitDebugSnapshot(): void {
    if (!this.world || !this.playerController || !this.chunkManager) return;
    const st = this.playerController.state;
    const gx = clamp(Math.floor(st.tileX), 0, this.world.size - 1);
    const gy = clamp(Math.floor(st.tileY), 0, this.world.size - 1);
    const idx = gy * this.world.size + gx;

    const biomeId = this.world.biome[idx] as BiomeId;
    const secId = this.world.secondaryBiome[idx] as BiomeId;
    const blendPct = Math.round((this.world.secondaryBlend[idx] / 255) * 100);
    const wt = this.world.waterType[idx] as WaterType;
    const wd = this.world.waterDepth[idx] as WaterDepth;
    const flags = this.world.tileFlags[idx];
    const waterLabel =
      (flags & TileFlag.Lava) !== 0
        ? 'Molten Lava'
        : (flags & TileFlag.FrozenWater) !== 0
          ? 'Frozen Ice'
          : wt === WaterType.None
            ? WATER_LABELS[wt]
            : `${DEPTH_LABELS[wd]} ${WATER_LABELS[wt]}`;

    const features: string[] = [];
    if ((flags & TileFlag.Path) !== 0) features.push('Path');
    if ((flags & TileFlag.MountainTrail) !== 0) features.push('Mtn Trail');
    if ((flags & TileFlag.PassRamp) !== 0) features.push('Pass Ramp');
    if ((flags & TileFlag.Landmark) !== 0) features.push('Landmark');
    if ((flags & TileFlag.Clearing) !== 0) features.push('Clearing');

    let ecosystemDebug: DebugSnapshot['ecosystem'];
    if (this.ecosystem && this.debugOpen) {
      const ecoSeason = this.seasonal.getSnapshot(this.clock.day, this.clock.minuteOfDay);
      const ecoWeatherAtPlayer = this.weather.sampleAtmosphere(
        biomeId,
        this.world.elevTier[idx],
        ecoSeason
      );
      const reg = this.ecosystem.getRegionForTile(gx, gy);
      ecosystemDebug = {
        soil: this.ecosystem.soil.sampleSoil(
          gx,
          gy,
          this.clock.totalGameMinutes,
          ecoSeason,
          ecoWeatherAtPlayer
        ),
        nearestEntity: this.ecosystem.inspectNearestEntity(
          st.tileX,
          st.tileY,
          this.clock.totalGameMinutes,
          ecoSeason,
          ecoWeatherAtPlayer
        ),
        nearestAnimal: this.wildlife?.inspectNearestAnimal(st.tileX, st.tileY) ?? null,
        telemetry: this.ecosystem.getTelemetry(
          this.chunkManager.loadedCount,
          this.chunkManager.getLoadedEcoChunkKeys(),
          ecoSeason.season,
          ecoWeatherAtPlayer.wetness
        ),
        regionSummary: {
          rx: reg.rx,
          ry: reg.ry,
          trees: String(Math.round(reg.treeCount)),
          plants: String(Math.round(reg.plantCount)),
          wildlife: String(Math.round(reg.wildlifeCount)),
          organicPct: Math.round(reg.organicRichness * 100),
        },
      };
    }

    const chunkPerf = this.chunkManager.getPerformanceStats();
    const perfMem = (
      performance as unknown as {
        memory?: { usedJSHeapSize: number; jsHeapSizeLimit: number };
      }
    ).memory;

    this.bridge.onDebugUpdate({
      seed: this.world.seed,
      tileX: Math.round(st.tileX * 10) / 10,
      tileY: Math.round(st.tileY * 10) / 10,
      elevTier: this.world.elevTier[idx],
      biome: BIOME_LABELS[biomeId],
      secondaryBiome: BIOME_LABELS[secId],
      biomeBlendPct: blendPct,
      waterLabel,
      tileFeature: features.length > 0 ? features.join(' · ') : 'Wilderness',
      chunkX: Math.floor(gx / this.world.chunkSize),
      chunkY: Math.floor(gy / this.world.chunkSize),
      loadedChunks: this.chunkManager.loadedCount,
      totalChunks: this.world.chunksPerSide * this.world.chunksPerSide,
      fps: Math.round(this.smoothedFps),
      generationStatus: `${this.generationStatus} · ${st.animState}`,
      rendererType: this.game.renderer.type === Phaser.WEBGL ? 'WebGL' : 'Canvas',
      zoom: Math.round(this.targetZoom * 100) / 100,
      exploredPct: this.exploration?.getExploredPercentage() ?? 0,
      stats: this.world.stats,
      ecosystem: ecosystemDebug,
      avgFrameMs: Math.round(this.avgFrameMs * 10) / 10,
      maxFrameMs: Math.round(this.maxFrameMs * 10) / 10,
      updateMs: Math.round(this.lastUpdateMs * 100) / 100,
      visibleSprites: chunkPerf.visibleSprites,
      activeParticles: this.envAnim?.getActiveParticleCount() ?? 0,
      heapUsedMb: perfMem ? Math.round((perfMem.usedJSHeapSize / (1024 * 1024)) * 10) / 10 : undefined,
      heapLimitMb: perfMem ? Math.round((perfMem.jsHeapSizeLimit / (1024 * 1024)) * 10) / 10 : undefined,
    });
  }

  public shutdownCleanup(): void {
    this.detachCanvasListeners?.();
    this.sleepSession = null;
    this.clearDynamicVisuals();
    this.wildlife?.destroy();
    this.wildlife = null;
    this.catCompanion?.destroy();
    this.catCompanion = null;
    this.farming?.destroy();
    this.farming = null;
    this.envAnim?.destroy();
    this.envAnim = null;
    this.ecosystem = null;
    this.effects?.destroy();
    this.dayNight?.destroy();
    this.chunkManager?.clearAll();
  }
}
