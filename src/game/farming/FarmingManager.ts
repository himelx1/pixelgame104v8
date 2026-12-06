import Phaser from 'phaser';
import { BALANCE_CONFIG } from '../config/balanceConfig';
import { getCropDef, CROP_MAP } from '../data/v5Crops';
import { computeGroundDepth, tileToScreen } from '../math/Isometric';
import { SeasonSnapshot } from '../systems/SeasonalManager';
import { TemporaryEffectsManager } from '../systems/TemporaryEffectsManager';
import { WeatherId, WeatherManager } from '../systems/WeatherManager';
import { WorldStateManager } from '../systems/WorldStateManager';
import { BiomeId, TileFlag, WaterType, WorldData } from '../world/types';
import type { SoilSystem } from '../ecosystem/SoilSystem';
import {
  CropKind,
  ensureCropStageTexture,
  getFarmSoilTextureKey,
} from './FarmingSpriteBuilder';

export interface FarmPlotData {
  key: string;
  gx: number;
  gy: number;
  elevTier: number;
  crop: CropKind | null;
  stage: 0 | 1 | 2 | 3 | 4;
  growthProgress: number; // 0..1
  watered: boolean;
  moisture: number; // 0..1
  lastUpdatedGameMin: number;
  lastHarvestGameMin?: number;
  harvestCount?: number;
  fertilized?: boolean;
}

export interface FarmingSavePayload {
  plots: FarmPlotData[];
  wateringCanCharges: number;
}

export interface HarvestResult {
  ok: boolean;
  mode?: 'produce' | 'entire_plant';
  cropItemId?: string;
  cropQty?: number;
  seedItemId?: string;
  seedQty?: number;
  regrowing?: boolean;
}

export interface FarmPlotInspection {
  key: string;
  gx: number;
  gy: number;
  cropId: string | null;
  cropName: string | null;
  stage: number;
  progressPct: number;
  watered: boolean;
  moisturePct: number;
  remainingGameMin: number;
  remainingRealSec: number;
  harvestMode: 'single' | 'regrow' | null;
  supportsBothHarvestOptions: boolean;
  isMature: boolean;
  isTreeCrop: boolean;
}

interface PlotSprites {
  soil: Phaser.GameObjects.Image;
  crop: Phaser.GameObjects.Image | null;
}

export const WATERING_CAN_MAX_CHARGES = 8;

function randInt(min: number, max: number): number {
  if (max <= min) return min;
  return min + Math.floor(Math.random() * (max - min + 1));
}

/**
 * Deterministic, GameClock-driven agricultural system (V5 Expanded).
 * - Supports 48 fruit, vegetable, and grain crops (both single-harvest and regrowing cycles).
 * - Handles dual harvest actions (Harvest Produce vs Harvest Entire Plant),
 *   direct tile inspection, rain + sprinkler + manual watering, fertilizer & spell buffs.
 */
export class FarmingManager {
  private readonly scene: Phaser.Scene;
  private readonly world: WorldData;
  private readonly worldState: WorldStateManager;
  private readonly soil?: SoilSystem;

  public readonly plots = new Map<string, FarmPlotData>();
  private readonly plotSprites = new Map<string, PlotSprites>();
  public wateringCanCharges = WATERING_CAN_MAX_CHARGES;

  constructor(
    scene: Phaser.Scene,
    world: WorldData,
    worldState: WorldStateManager,
    saved?: FarmingSavePayload,
    soil?: SoilSystem
  ) {
    this.scene = scene;
    this.world = world;
    this.worldState = worldState;
    this.soil = soil;

    if (saved) {
      if (Number.isFinite(saved.wateringCanCharges)) {
        this.wateringCanCharges = Math.max(
          0,
          Math.min(WATERING_CAN_MAX_CHARGES, Math.floor(saved.wateringCanCharges))
        );
      }
      if (Array.isArray(saved.plots)) {
        for (const p of saved.plots) {
          if (!p || !Number.isFinite(p.gx) || !Number.isFinite(p.gy)) continue;
          const gx = Math.floor(p.gx);
          const gy = Math.floor(p.gy);
          if (gx < 1 || gy < 1 || gx >= world.size - 1 || gy >= world.size - 1) continue;
          const crop = p.crop && CROP_MAP.has(p.crop) ? (p.crop as CropKind) : null;
          const progress = Math.max(0, Math.min(1, Number(p.growthProgress) || 0));
          const stage = crop ? this.computeStageFromProgress(progress) : 0;
          const elevTier = world.elevTier[gy * world.size + gx];
          const key = `${gx}_${gy}`;
          const plot: FarmPlotData = {
            key,
            gx,
            gy,
            elevTier,
            crop,
            stage,
            growthProgress: progress,
            watered: Boolean(p.watered),
            moisture: Math.max(0, Math.min(1, Number(p.moisture) || 0)),
            lastUpdatedGameMin: Number.isFinite(p.lastUpdatedGameMin) ? p.lastUpdatedGameMin : 0,
            lastHarvestGameMin: Number.isFinite(p.lastHarvestGameMin) ? p.lastHarvestGameMin : undefined,
            harvestCount:
              typeof p.harvestCount === 'number' && p.harvestCount >= 0
                ? Math.floor(p.harvestCount)
                : 0,
            fertilized: Boolean(p.fertilized),
          };
          this.plots.set(key, plot);
          this.syncPlotSprites(plot);
        }
      }
    }
  }

  public computeStageFromProgress(progress: number): 0 | 1 | 2 | 3 | 4 {
    if (progress >= 1.0) return 4;
    if (progress >= 0.72) return 3;
    if (progress >= 0.44) return 2;
    if (progress >= 0.18) return 1;
    return 0;
  }

  public getPlotAt(gx: number, gy: number): FarmPlotData | undefined {
    return this.plots.get(`${gx}_${gy}`);
  }

  public canTillTile(gx: number, gy: number): { ok: boolean; reason?: string } {
    if (gx < 2 || gy < 2 || gx >= this.world.size - 2 || gy >= this.world.size - 2) {
      return { ok: false, reason: 'Too close to world edge.' };
    }
    const key = `${gx}_${gy}`;
    if (this.plots.has(key)) {
      return { ok: false, reason: 'Soil is already tilled.' };
    }
    const idx = gy * this.world.size + gx;
    const flags = this.world.tileFlags[idx];
    if (this.world.waterType[idx] !== WaterType.None) {
      return { ok: false, reason: 'Cannot till water.' };
    }
    if ((flags & TileFlag.Lava) !== 0) {
      return { ok: false, reason: 'Cannot till molten rock.' };
    }
    if ((flags & (TileFlag.Path | TileFlag.Landmark)) !== 0) {
      return { ok: false, reason: 'Cannot till trails or stone landmarks.' };
    }
    const biome = this.world.biome[idx] as BiomeId;
    if (biome === BiomeId.Volcanic || biome === BiomeId.Desert || biome === BiomeId.SnowyMountains) {
      return { ok: false, reason: 'Soil here is too barren/frozen to farm.' };
    }
    if (this.worldState.isSolidObstacleAt(gx, gy)) {
      return { ok: false, reason: 'Clear obstacles before tilling.' };
    }
    return { ok: true };
  }

  public tillSoil(gx: number, gy: number, currentGameMin: number): { ok: boolean; reason?: string } {
    const check = this.canTillTile(gx, gy);
    if (!check.ok) return check;
    const idx = gy * this.world.size + gx;
    const elevTier = this.world.elevTier[idx];
    const key = `${gx}_${gy}`;
    const plot: FarmPlotData = {
      key,
      gx,
      gy,
      elevTier,
      crop: null,
      stage: 0,
      growthProgress: 0,
      watered: false,
      moisture: 0,
      lastUpdatedGameMin: currentGameMin,
      fertilized: false,
    };
    this.plots.set(key, plot);
    this.syncPlotSprites(plot);
    return { ok: true };
  }

  public plantSeed(
    gx: number,
    gy: number,
    crop: CropKind,
    currentGameMin: number
  ): { ok: boolean; reason?: string } {
    const def = getCropDef(crop);
    if (!def) return { ok: false, reason: 'Unknown crop seed.' };
    const plot = this.plots.get(`${gx}_${gy}`);
    if (!plot) return { ok: false, reason: 'Till soil with a Hoe first.' };
    if (plot.crop) return { ok: false, reason: 'Crop already growing here.' };

    plot.crop = crop;
    plot.stage = 0;
    plot.growthProgress = 0;
    plot.lastUpdatedGameMin = currentGameMin;
    this.syncPlotSprites(plot);
    return { ok: true };
  }

  public waterPlot(gx: number, gy: number, currentGameMin = 0): boolean {
    const plot = this.plots.get(`${gx}_${gy}`);
    if (!plot) return false;
    plot.watered = true;
    plot.moisture = 1.0;
    this.soil?.addMoisture(gx, gy, 0.35, currentGameMin || plot.lastUpdatedGameMin);
    this.syncPlotSprites(plot);
    return true;
  }

  public fertilizePlot(gx: number, gy: number, currentGameMin = 0): boolean {
    const plot = this.plots.get(`${gx}_${gy}`);
    if (!plot || plot.fertilized) return false;
    plot.fertilized = true;
    this.soil?.addOrganicMatter(gx, gy, 0.16, 0.14, currentGameMin || plot.lastUpdatedGameMin);
    return true;
  }

  public refillWateringCan(): boolean {
    if (this.wateringCanCharges >= WATERING_CAN_MAX_CHARGES) return false;
    this.wateringCanCharges = WATERING_CAN_MAX_CHARGES;
    return true;
  }

  /**
   * Primary harvest action:
   * - Single-harvest crops yield produce + seeds and clear the tile.
   * - Regrowing crops yield produce and remain in the ground at regrowResetProgress!
   */
  public harvestProduce(
    gx: number,
    gy: number,
    extraYieldBonus = 0,
    currentGameMin?: number
  ): HarvestResult {
    const plot = this.plots.get(`${gx}_${gy}`);
    if (!plot || !plot.crop || plot.stage < 4 || plot.growthProgress < 0.999) {
      return { ok: false };
    }
    const stamp = currentGameMin ?? plot.lastUpdatedGameMin;
    if (plot.lastHarvestGameMin !== undefined && stamp <= plot.lastHarvestGameMin) {
      return { ok: false };
    }
    const def = getCropDef(plot.crop);
    if (!def) return { ok: false };

    const baseQty = randInt(def.produceYield[0], def.produceYield[1]);
    const cropQty = Math.max(1, baseQty + Math.max(0, extraYieldBonus));
    plot.lastHarvestGameMin = stamp;
    plot.harvestCount = (plot.harvestCount ?? 0) + 1;

    if (def.harvestMode === 'regrow') {
      const rareSeed = Math.random() < 0.25 ? 1 : 0;
      const resetProg = Math.max(0.2, Math.min(0.85, def.regrowResetProgress));
      plot.growthProgress = resetProg;
      plot.stage = this.computeStageFromProgress(resetProg);
      if (plot.stage >= 4) plot.stage = 3;
      this.syncPlotSprites(plot);
      return {
        ok: true,
        mode: 'produce',
        cropItemId: def.produceItemId,
        cropQty,
        seedItemId: rareSeed > 0 ? def.seedItemId : undefined,
        seedQty: rareSeed > 0 ? rareSeed : undefined,
        regrowing: true,
      };
    }

    const seedQty = randInt(def.bonusSeedYield[0], def.bonusSeedYield[1]);
    this.soil?.consumeNutrients(gx, gy, 0.045, plot.lastUpdatedGameMin);
    plot.crop = null;
    plot.stage = 0;
    plot.growthProgress = 0;
    plot.fertilized = false;
    this.syncPlotSprites(plot);

    return {
      ok: true,
      mode: 'produce',
      cropItemId: def.produceItemId,
      cropQty,
      seedItemId: def.seedItemId,
      seedQty,
      regrowing: false,
    };
  }

  /**
   * Harvest entire plant (uprooting): works on both single-harvest and regrowing crops when mature.
   * Clears the tile completely and yields produce + extra seeds/sapling!
   */
  public harvestEntirePlant(
    gx: number,
    gy: number,
    extraYieldBonus = 0,
    currentGameMin?: number
  ): HarvestResult {
    const plot = this.plots.get(`${gx}_${gy}`);
    if (!plot || !plot.crop || plot.stage < 4 || plot.growthProgress < 0.999) {
      return { ok: false };
    }
    const stamp = currentGameMin ?? plot.lastUpdatedGameMin;
    if (plot.lastHarvestGameMin !== undefined && stamp <= plot.lastHarvestGameMin) {
      return { ok: false };
    }
    const def = getCropDef(plot.crop);
    if (!def) return { ok: false };

    const baseQty = randInt(def.produceYield[0], def.produceYield[1]);
    const cropQty = Math.max(1, baseQty + Math.max(0, extraYieldBonus));
    const seedQty = Math.max(1, randInt(def.bonusSeedYield[0], def.bonusSeedYield[1]) + (def.harvestMode === 'regrow' ? 1 : 0));

    plot.lastHarvestGameMin = stamp;
    plot.harvestCount = (plot.harvestCount ?? 0) + 1;
    plot.crop = null;
    plot.stage = 0;
    plot.growthProgress = 0;
    plot.fertilized = false;
    this.syncPlotSprites(plot);

    return {
      ok: true,
      mode: 'entire_plant',
      cropItemId: def.produceItemId,
      cropQty,
      seedItemId: def.seedItemId,
      seedQty,
      regrowing: false,
    };
  }

  /** Legacy alias preserving V4 callers */
  public harvestPlot(gx: number, gy: number, extraYieldBonus = 0): HarvestResult {
    return this.harvestProduce(gx, gy, extraYieldBonus);
  }

  private getEffectiveGrowthRatePerMin(
    plot: FarmPlotData,
    biome: BiomeId,
    seasonSnap: SeasonSnapshot,
    effects?: TemporaryEffectsManager
  ): number {
    if (!plot.crop) return 0;
    const def = getCropDef(plot.crop);
    if (!def) return 0;
    const baseDur =
      def.harvestMode === 'regrow' && plot.growthProgress >= def.regrowResetProgress && def.regrowthMinutes > 0
        ? def.regrowthMinutes / Math.max(0.15, 1 - def.regrowResetProgress)
        : def.growthMinutes;
    const waterMult = plot.watered ? 1.65 : 0.55;
    const fertMult = plot.fertilized ? 1.35 : 1.0;
    const spellMult = effects ? effects.getCropGrowthMult() : 1.0;

    let biomeFertility =
      biome === BiomeId.FruitGrove || biome === BiomeId.Meadow
        ? 1.18
        : biome === BiomeId.Jungle
          ? 1.12
          : biome === BiomeId.RockyHighlands
            ? 0.85
            : 1.0;
    if (def.preferredBiomes.includes(biome)) {
      biomeFertility *= 1.12;
    }

    const baseSeasonMult =
      biome === BiomeId.Jungle || biome === BiomeId.FruitGrove
        ? Math.max(0.75, seasonSnap.cropGrowthMult)
        : seasonSnap.cropGrowthMult;
    const seasonBonus = def.preferredSeasons.some((s) => s.toLowerCase() === seasonSnap.season)
      ? 1.15
      : 1.0;
    const soilFactor = this.soil
      ? 0.78 + this.soil.sampleSoil(plot.gx, plot.gy, plot.lastUpdatedGameMin, seasonSnap).fertility * 0.44
      : 1.0;

    return (1 / baseDur) * waterMult * fertMult * spellMult * biomeFertility * baseSeasonMult * seasonBonus * soilFactor;
  }

  public getPlotInspection(
    gx: number,
    gy: number,
    seasonSnap: SeasonSnapshot,
    effects?: TemporaryEffectsManager
  ): FarmPlotInspection | null {
    const plot = this.plots.get(`${gx}_${gy}`);
    if (!plot) return null;
    const def = plot.crop ? getCropDef(plot.crop) : undefined;
    const idx = gy * this.world.size + gx;
    const biome = this.world.biome[idx] as BiomeId;
    let remGameMin = 0;
    if (plot.crop && plot.stage < 4) {
      const rate = this.getEffectiveGrowthRatePerMin(plot, biome, seasonSnap, effects);
      remGameMin = rate > 0 ? Math.max(0, Math.ceil((1 - plot.growthProgress) / rate)) : 999;
    }
    const realSecPerGameMin = BALANCE_CONFIG.CLOCK.DAY_DURATION_REAL_SEC / BALANCE_CONFIG.CLOCK.MINUTES_PER_DAY;
    return {
      key: plot.key,
      gx: plot.gx,
      gy: plot.gy,
      cropId: def?.id ?? null,
      cropName: def?.name ?? null,
      stage: plot.stage,
      progressPct: Math.round(plot.growthProgress * 100),
      watered: plot.watered,
      moisturePct: Math.round(plot.moisture * 100),
      remainingGameMin: remGameMin,
      remainingRealSec: Math.ceil(remGameMin * realSecPerGameMin),
      harvestMode: def?.harvestMode ?? null,
      supportsBothHarvestOptions: Boolean(def?.supportsBothHarvestOptions),
      isMature: Boolean(plot.crop && plot.stage >= 4),
      isTreeCrop: Boolean(def?.isTreeCrop),
    };
  }

  /**
   * Advance all farm plots cleanly using elapsed GameMinutes.
   */
  public tickGameMinutes(
    currentGameMin: number,
    seasonSnap: SeasonSnapshot,
    globalWeatherId: WeatherId,
    effects?: TemporaryEffectsManager
  ): void {
    const globalRain =
      globalWeatherId === 'light_rain' ||
      globalWeatherId === 'heavy_rain' ||
      globalWeatherId === 'thunderstorms';

    // Gather placed sprinklers once
    const sprinklers: Array<{ x: number; y: number }> = [];
    for (const obj of this.worldState.placedObjects.values()) {
      if (obj.kind === 'sprinkler') {
        sprinklers.push({ x: obj.tileX, y: obj.tileY });
      }
    }

    for (const plot of this.plots.values()) {
      const elapsed = Math.max(0, currentGameMin - plot.lastUpdatedGameMin);
      plot.lastUpdatedGameMin = currentGameMin;
      if (elapsed <= 0) continue;

      const idx = plot.gy * this.world.size + plot.gx;
      const biome = this.world.biome[idx] as BiomeId;
      const effWeather = WeatherManager.resolveEffectiveWeather(
        globalWeatherId,
        biome,
        plot.elevTier,
        seasonSnap
      );
      const isRainingHere =
        globalRain &&
        (effWeather === 'light_rain' ||
          effWeather === 'heavy_rain' ||
          effWeather === 'thunderstorms');

      const nearSprinkler = sprinklers.some(
        (s) => Math.abs(s.x - (plot.gx + 0.5)) <= 2.1 && Math.abs(s.y - (plot.gy + 0.5)) <= 2.1
      );

      let visualChanged = false;
      const wasWatered = plot.watered;

      if (isRainingHere || nearSprinkler) {
        plot.moisture = 1.0;
        plot.watered = true;
      } else if (plot.moisture > 0) {
        const def = plot.crop ? getCropDef(plot.crop) : undefined;
        const needMult = def?.waterNeedMultiplier ?? 1.0;
        const evapPerMin =
          (seasonSnap.season === 'summer' ? 1 / 720 : seasonSnap.season === 'winter' ? 1 / 1400 : 1 / 960) *
          needMult;
        plot.moisture = Math.max(0, plot.moisture - elapsed * evapPerMin);
        plot.watered = plot.moisture > 0.12;
      } else {
        plot.watered = false;
      }
      if (wasWatered !== plot.watered) visualChanged = true;

      // Growth advancement
      if (plot.crop && plot.stage < 4) {
        const ratePerMin = this.getEffectiveGrowthRatePerMin(plot, biome, seasonSnap, effects);
        plot.growthProgress = Math.min(1.0, plot.growthProgress + elapsed * ratePerMin);
        const nextStage = this.computeStageFromProgress(plot.growthProgress);
        if (nextStage !== plot.stage) {
          plot.stage = nextStage;
          visualChanged = true;
        }
      }

      if (visualChanged) {
        this.syncPlotSprites(plot);
      }
    }
  }

  private syncPlotSprites(plot: FarmPlotData): void {
    if (!this.scene?.add) return;

    const sp = tileToScreen(plot.gx + 0.5, plot.gy + 0.5, plot.elevTier);
    const groundDepth = computeGroundDepth(plot.gx, plot.gy, 0.04);
    const def = plot.crop ? getCropDef(plot.crop) : undefined;
    const cropDepth = computeGroundDepth(plot.gx, plot.gy, def?.isTreeCrop ? 0.52 : 0.38);

    let bundle = this.plotSprites.get(plot.key);
    if (!bundle) {
      const soil = this.scene.add
        .image(Math.round(sp.x), Math.round(sp.y), getFarmSoilTextureKey(plot.watered))
        .setOrigin(0.5, 0.5)
        .setDepth(groundDepth);
      bundle = { soil, crop: null };
      this.plotSprites.set(plot.key, bundle);
    } else {
      bundle.soil
        .setTexture(getFarmSoilTextureKey(plot.watered))
        .setPosition(Math.round(sp.x), Math.round(sp.y))
        .setDepth(groundDepth);
    }

    if (plot.crop) {
      const texKey = ensureCropStageTexture(this.scene, plot.crop, plot.stage);
      if (!bundle.crop) {
        bundle.crop = this.scene.add
          .image(Math.round(sp.x), Math.round(sp.y + 4), texKey)
          .setOrigin(0.5, 0.9)
          .setDepth(cropDepth);
      } else {
        bundle.crop
          .setTexture(texKey)
          .setPosition(Math.round(sp.x), Math.round(sp.y + 4))
          .setDepth(cropDepth)
          .setVisible(true);
      }
    } else if (bundle.crop) {
      bundle.crop.setVisible(false);
    }
  }

  public serialize(): FarmingSavePayload {
    return {
      wateringCanCharges: this.wateringCanCharges,
      plots: Array.from(this.plots.values()).map((p) => ({
        ...p,
        growthProgress: Number(p.growthProgress.toFixed(4)),
        moisture: Number(p.moisture.toFixed(3)),
      })),
    };
  }

  public destroy(): void {
    for (const bundle of this.plotSprites.values()) {
      bundle.soil.destroy();
      bundle.crop?.destroy();
    }
    this.plotSprites.clear();
  }
}
