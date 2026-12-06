import Phaser from 'phaser';
import { WORLD_CONFIG } from '../config/worldConfig';
import { computeGroundDepth, tileToScreen } from '../math/Isometric';
import { SeasonSnapshot } from '../systems/SeasonalManager';
import { WeatherAtmosphere } from '../systems/WeatherManager';
import { BiomeId, TileFlag, WorldData } from '../world/types';
import { ChunkManager, type LoadedChunk } from './ChunkRenderer';
import { EffectsSystem } from './EffectsSystem';

// Matches D8 neighbor order in WaterGenerator.ts (clockwise from East)
const D8_DX = [1, 1, 0, -1, -1, -1, 0, 1];
const D8_DY = [0, 1, 1, 1, 0, -1, -1, -1];

interface PrecipDrop {
  sprite: Phaser.GameObjects.Image;
  active: boolean;
  wx: number;
  wy: number;
  vx: number;
  vy: number;
  isSnow: boolean;
  phase: number;
}

interface AmbientMote {
  sprite: Phaser.GameObjects.Image;
  active: boolean;
  kind: 'leaf' | 'firefly' | 'petal' | 'dust';
  wx: number;
  wy: number;
  baseY: number;
  vx: number;
  vy: number;
  age: number;
  lifetime: number;
  phase: number;
}

type WaterShimmerKind = 'river_streak' | 'river_chevron' | 'ripple' | 'shore_foam' | 'glint';

interface WaterShimmer {
  sprite: Phaser.GameObjects.Image;
  active: boolean;
  kind: WaterShimmerKind;
  wx: number;
  wy: number;
  vx: number;
  vy: number;
  age: number;
  lifetime: number;
  baseScale: number;
  maxAlpha: number;
  lastTexKey: string;
}

const PRECIP_POOL = 84;
const AMBIENT_POOL = 42;
const WATER_POOL = 72;

/**
 * Coordinates living world environmental motion with fixed object pools:
 * 1. Wind-reactive swaying trees, tall grass, reeds, and plants.
 * 2. Weather-matched precipitation (rain drops + puddles splashes, fluttering snow).
 * 3. Seasonal & diurnal ambient life (autumn leaves, spring petals, desert dust, night fireflies).
 * 4. Directional animated river currents & lake glints from WaterGenerator flow vectors.
 */
export class EnvironmentAnimationManager {
  private readonly world: WorldData;
  private readonly chunkRenderer: ChunkManager;
  private readonly effects: EffectsSystem;

  private readonly precip: PrecipDrop[] = [];
  private readonly ambients: AmbientMote[] = [];
  private readonly waterShimmers: WaterShimmer[] = [];
  /** Preallocated scratch list to eliminate Array.from GC churn inside updateWaterShimmers */
  private readonly loadedChunkScratch: LoadedChunk[] = [];
  private readonly sceneRef: Phaser.Scene;

  private elapsedSec = 0;
  private swayAccumulator = 0;
  private rainSplashCooldown = 0;
  private waterfallMistCooldown = 0;
  private ambientSpawnCooldown = 0;
  private waterSpawnCooldown = 0;

  constructor(
    scene: Phaser.Scene,
    world: WorldData,
    chunkRenderer: ChunkManager,
    effects: EffectsSystem
  ) {
    this.sceneRef = scene;
    this.world = world;
    this.chunkRenderer = chunkRenderer;
    this.effects = effects;

    for (let i = 0; i < PRECIP_POOL; i++) {
      const sprite = scene.add
        .image(0, 0, 'fx_raindrop')
        .setDepth(899400)
        .setVisible(false);
      this.precip.push({
        sprite,
        active: false,
        wx: 0,
        wy: 0,
        vx: 0,
        vy: 0,
        isSnow: false,
        phase: Math.random() * Math.PI * 2,
      });
    }

    for (let i = 0; i < AMBIENT_POOL; i++) {
      const sprite = scene.add
        .image(0, 0, 'fx_leaf_orange')
        .setDepth(800000)
        .setVisible(false);
      this.ambients.push({
        sprite,
        active: false,
        kind: 'leaf',
        wx: 0,
        wy: 0,
        baseY: 0,
        vx: 0,
        vy: 0,
        age: 0,
        lifetime: 3,
        phase: Math.random() * Math.PI * 2,
      });
    }

    for (let i = 0; i < WATER_POOL; i++) {
      const sprite = scene.add
        .image(0, 0, 'fx_water_streak')
        .setDepth(1)
        .setVisible(false);
      this.waterShimmers.push({
        sprite,
        active: false,
        kind: 'river_streak',
        wx: 0,
        wy: 0,
        vx: 0,
        vy: 0,
        age: 0,
        lifetime: 1.2,
        baseScale: 0.9,
        maxAlpha: 0.55,
        lastTexKey: 'fx_water_streak',
      });
    }
  }

  public getActiveParticleCount(): number {
    let count = 0;
    for (let i = 0; i < this.precip.length; i++) if (this.precip[i].active) count++;
    for (let i = 0; i < this.ambients.length; i++) if (this.ambients[i].active) count++;
    for (let i = 0; i < this.waterShimmers.length; i++) if (this.waterShimmers[i].active) count++;
    return count;
  }

  public update(
    dtSec: number,
    camera: Phaser.Cameras.Scene2D.Camera,
    weather: WeatherAtmosphere,
    season: SeasonSnapshot,
    darkness: number,
    playerBiome: BiomeId
  ): void {
    if (dtSec <= 0) return;
    const clampedDt = Math.min(0.08, dtSec);
    this.elapsedSec += clampedDt;

    const view = camera.worldView;
    const viewMinX = view.x - 96;
    const viewMaxX = view.right + 96;
    const viewMinY = view.y - 96;
    const viewMaxY = view.bottom + 96;

    // 1. Wind-reactive swaying vegetation (~18 Hz for crisp motion + minimal CPU cost)
    this.swayAccumulator += clampedDt;
    if (this.swayAccumulator >= 0.055) {
      this.swayAccumulator = 0;
      this.updateSwayingFlora(
        viewMinX,
        viewMaxX,
        viewMinY,
        viewMaxY,
        weather.windSpeed,
        weather.windAngleRad
      );
    }

    // 2. Precipitation (rain streaks / snow flakes) + wet rain puddle rings
    this.updatePrecipitation(clampedDt, view, weather, playerBiome);

    // 3. Waterfall mist near visible cascades
    this.waterfallMistCooldown -= clampedDt;
    if (this.waterfallMistCooldown <= 0) {
      this.waterfallMistCooldown = 0.24;
      this.emitVisibleWaterfallMist(viewMinX, viewMaxX, viewMinY, viewMaxY);
    }

    // 4. V8 animated water surfaces (directional river chevrons/streaks, lake ripples, shore foam & sunlit glints)
    this.updateWaterShimmers(
      clampedDt,
      viewMinX,
      viewMaxX,
      viewMinY,
      viewMaxY,
      weather.windSpeed,
      darkness
    );

    // 5. Seasonal leaves, spring petals, desert dust, night fireflies
    this.updateAmbientMotes(
      clampedDt,
      view,
      weather,
      season,
      darkness,
      playerBiome
    );
  }

  private updateSwayingFlora(
    minX: number,
    maxX: number,
    minY: number,
    maxY: number,
    windSpeed: number,
    windAngleRad: number
  ): void {
    const t = this.elapsedSec;
    const leanBias = Math.cos(windAngleRad) * windSpeed * 0.042;
    const speedScale = 1.65 + windSpeed * 2.9;
    const ampScale = 0.42 + windSpeed * 1.45;

    for (const chunk of this.chunkRenderer.getLoadedChunksIterable()) {
      if (!chunk.inView) continue;
      const b = chunk.bounds;
      if (b.right < minX || b.left > maxX || b.bottom < minY || b.top > maxY) continue;
      const list = chunk.swayProps;
      for (let i = 0; i < list.length; i++) {
        const entry = list[i];
        const sp = entry.sprite;
        if (!sp.visible || !sp.active) continue;
        if (sp.x < minX || sp.x > maxX || sp.y < minY || sp.y > maxY) continue;

        const gust =
          Math.sin(t * speedScale + entry.phase + sp.x * 0.015) *
          entry.swayAmount *
          ampScale;
        const nextRot = entry.baseRot + leanBias + gust;
        if (Math.abs(sp.rotation - nextRot) >= 0.0025) {
          sp.setRotation(nextRot);
        }
      }
    }
  }

  private updatePrecipitation(
    dtSec: number,
    view: Phaser.Geom.Rectangle,
    weather: WeatherAtmosphere,
    playerBiome: BiomeId
  ): void {
    const rainInt = weather.rainIntensity;
    const snowInt = weather.snowIntensity;
    const isRain = rainInt >= snowInt && rainInt > 0.04;
    const isSnow = snowInt > rainInt && snowInt > 0.04;

    const targetCount = isRain
      ? Math.round(rainInt * PRECIP_POOL)
      : isSnow
        ? Math.round(snowInt * PRECIP_POOL)
        : 0;

    // Suppress rain splashes cleanly in extreme desert dry-wind edge cases (effective biome weather handles actual precipitation)
    const pad = 48;
    const spanW = Math.max(120, view.width + pad * 2);
    const spanH = Math.max(120, view.height + pad * 2);
    const windCos = Math.cos(weather.windAngleRad);

    for (let i = 0; i < this.precip.length; i++) {
      const p = this.precip[i];
      if (i >= targetCount) {
        if (p.active) {
          p.active = false;
          p.sprite.setVisible(false);
        }
        continue;
      }

      if (!p.active || p.isSnow !== isSnow) {
        p.active = true;
        p.isSnow = isSnow;
        p.wx = view.x - pad + Math.random() * spanW;
        p.wy = view.y - pad + Math.random() * spanH;
        p.sprite.setTexture(isSnow ? 'fx_snowflake' : 'fx_raindrop').setVisible(true);
      }

      if (isSnow) {
        const flutter = Math.sin(this.elapsedSec * 2.4 + p.phase) * 18;
        p.vx = windCos * (26 + weather.windSpeed * 42) + flutter;
        p.vy = 48 + snowInt * 44;
        p.sprite.setAlpha(0.72 + Math.sin(this.elapsedSec * 3 + p.phase) * 0.16);
        p.sprite.setRotation(0);
      } else {
        p.vx = -52 + windCos * (35 + weather.windSpeed * 56);
        p.vy = 290 + rainInt * 170;
        p.sprite.setAlpha(0.45 + rainInt * 0.28);
        p.sprite.setRotation(Math.atan2(p.vx, -p.vy) * 0.35);
      }

      p.wx += p.vx * dtSec;
      p.wy += p.vy * dtSec;

      if (p.wy > view.bottom + pad) {
        p.wy = view.y - pad;
        p.wx = view.x - pad + Math.random() * spanW;
      } else if (p.wy < view.y - pad) {
        p.wy = view.bottom + pad;
      }
      if (p.wx > view.right + pad) {
        p.wx -= spanW;
      } else if (p.wx < view.x - pad) {
        p.wx += spanW;
      }

      p.sprite.setPosition(Math.round(p.wx), Math.round(p.wy));
    }

    // Subtle puddle splash rings during active rainfall
    if (isRain && playerBiome !== BiomeId.Desert) {
      this.rainSplashCooldown -= dtSec;
      if (this.rainSplashCooldown <= 0) {
        this.rainSplashCooldown = 0.06 + (1 - rainInt) * 0.12;
        const gx = Math.floor(
          (view.centerX / WORLD_CONFIG.TILE_WIDTH +
            view.centerY / WORLD_CONFIG.TILE_HEIGHT) *
            0.5 +
            (Math.random() - 0.5) * 18
        );
        const gy = Math.floor(
          (view.centerY / WORLD_CONFIG.TILE_HEIGHT -
            view.centerX / WORLD_CONFIG.TILE_WIDTH) *
            0.5 +
            (Math.random() - 0.5) * 18
        );
        if (gx >= 1 && gy >= 1 && gx < this.world.size - 1 && gy < this.world.size - 1) {
          const idx = gy * this.world.size + gx;
          if ((this.world.tileFlags[idx] & TileFlag.Lava) === 0) {
            this.effects.spawnWaterRing(gx, gy, this.world.elevTier[idx] - 0.1, 0.42);
          }
        }
      }
    }
  }

  private emitVisibleWaterfallMist(
    minX: number,
    maxX: number,
    minY: number,
    maxY: number
  ): void {
    for (const chunk of this.chunkRenderer.getLoadedChunksIterable()) {
      if (!chunk.inView || chunk.waterfalls.length === 0) continue;
      for (let i = 0; i < chunk.waterfalls.length; i++) {
        const wf = chunk.waterfalls[i];
        const sp = tileToScreen(wf.tileX, wf.tileY, wf.elevTier);
        if (sp.x >= minX && sp.x <= maxX && sp.y >= minY && sp.y <= maxY) {
          if (Math.random() < 0.65) {
            this.effects.spawnWaterfallMist(wf.tileX, wf.tileY, wf.elevTier);
          }
        }
      }
    }
  }

  private updateWaterShimmers(
    dtSec: number,
    minX: number,
    maxX: number,
    minY: number,
    maxY: number,
    windSpeed: number,
    darkness: number
  ): void {
    const texMgr = this.sceneRef.textures;
    const hasRipples = texMgr.exists('fx_water_ripple_0');
    const hasFoam = texMgr.exists('fx_shore_foam_0');
    const hasGlint = texMgr.exists('fx_water_glint_0');
    const hasChevron = texMgr.exists('fx_river_chevron_0');
    const sharedFrame3 = Math.floor(this.elapsedSec * 2.8) % 3;
    const sharedFrame2 = Math.floor(this.elapsedSec * 3.4) % 2;

    for (let i = 0; i < this.waterShimmers.length; i++) {
      const s = this.waterShimmers[i];
      if (!s.active) continue;
      s.age += dtSec;
      if (s.age >= s.lifetime) {
        s.active = false;
        s.sprite.setVisible(false);
        continue;
      }
      s.wx += s.vx * dtSec;
      s.wy += s.vy * dtSec;
      const t = s.age / s.lifetime;
      const alpha = Math.sin(t * Math.PI) * s.maxAlpha;

      if (s.kind === 'ripple' && hasRipples) {
        const f = t < 0.34 ? 0 : t < 0.68 ? 1 : 2;
        const nextKey = f === 0 ? 'fx_water_ripple_0' : f === 1 ? 'fx_water_ripple_1' : 'fx_water_ripple_2';
        if (nextKey !== s.lastTexKey) {
          s.lastTexKey = nextKey;
          s.sprite.setTexture(nextKey);
        }
        s.sprite.setScale(s.baseScale * (0.85 + t * 0.25));
      } else if (s.kind === 'shore_foam' && hasFoam) {
        const f = (sharedFrame3 + (i % 3)) % 3;
        const nextKey = f === 0 ? 'fx_shore_foam_0' : f === 1 ? 'fx_shore_foam_1' : 'fx_shore_foam_2';
        if (nextKey !== s.lastTexKey) {
          s.lastTexKey = nextKey;
          s.sprite.setTexture(nextKey);
        }
      } else if (s.kind === 'glint' && hasGlint) {
        const f = (sharedFrame2 + (i & 1)) & 1;
        const nextKey = f === 0 ? 'fx_water_glint_0' : 'fx_water_glint_1';
        if (nextKey !== s.lastTexKey) {
          s.lastTexKey = nextKey;
          s.sprite.setTexture(nextKey);
        }
      } else if (s.kind === 'river_chevron' && hasChevron) {
        const f = (sharedFrame2 + (i & 1)) & 1;
        const nextKey = f === 0 ? 'fx_river_chevron_0' : 'fx_river_chevron_1';
        if (nextKey !== s.lastTexKey) {
          s.lastTexKey = nextKey;
          s.sprite.setTexture(nextKey);
        }
      }

      s.sprite.setPosition(Math.round(s.wx), Math.round(s.wy)).setAlpha(alpha);
    }

    this.waterSpawnCooldown -= dtSec;
    if (this.waterSpawnCooldown > 0) return;
    this.waterSpawnCooldown = 0.045;

    // Allocation-free refresh of visible loaded chunks only
    const loaded = this.loadedChunkScratch;
    loaded.length = 0;
    for (const c of this.chunkRenderer.getLoadedChunksIterable()) {
      if (c.inView) loaded.push(c);
    }
    if (loaded.length === 0) return;

    const sunBoost = Math.max(0.25, 1 - darkness * 0.9);

    for (let attempt = 0; attempt < 5; attempt++) {
      const chunk = loaded[Math.floor(Math.random() * loaded.length)];
      const roll = Math.random();

      if (hasFoam && chunk.shoreWaterTiles.length > 0 && roll < 0.28) {
        const sh = chunk.shoreWaterTiles[Math.floor(Math.random() * chunk.shoreWaterTiles.length)];
        const sp = tileToScreen(sh.tileX, sh.tileY, sh.elevTier - 0.16);
        if (sp.x < minX || sp.x > maxX || sp.y < minY || sp.y > maxY) continue;
        this.allocWaterShimmer(
          'shore_foam',
          'fx_shore_foam_0',
          sp.x + (Math.random() - 0.5) * 14,
          sp.y + (Math.random() - 0.5) * 7,
          (Math.random() - 0.5) * 2.5,
          (Math.random() - 0.5) * 1.2,
          computeGroundDepth(sh.tileX, sh.tileY, 0.07),
          0,
          0.9 + Math.random() * 0.2,
          0.52 * sunBoost + 0.12,
          1.35 + Math.random() * 0.65
        );
        break;
      }

      const spawnRiver =
        chunk.riverTiles.length > 0 && (chunk.lakeTiles.length === 0 || roll < 0.66);
      if (spawnRiver) {
        const r = chunk.riverTiles[Math.floor(Math.random() * chunk.riverTiles.length)];
        const sp = tileToScreen(r.tileX, r.tileY, r.elevTier - 0.16);
        if (sp.x < minX || sp.x > maxX || sp.y < minY || sp.y > maxY) continue;

        const dir = r.flowDir >= 0 && r.flowDir < 8 ? r.flowDir : 1;
        const dx = D8_DX[dir];
        const dy = D8_DY[dir];
        const isoVx = (dx - dy) * 24;
        const isoVy = (dx + dy) * 12;
        const len = Math.hypot(isoVx, isoVy) || 1;
        const speed = 20 + windSpeed * 9;
        const useChev = hasChevron && Math.random() < 0.55;

        this.allocWaterShimmer(
          useChev ? 'river_chevron' : 'river_streak',
          useChev ? 'fx_river_chevron_0' : 'fx_water_streak',
          sp.x + (Math.random() - 0.5) * 12,
          sp.y + (Math.random() - 0.5) * 6,
          (isoVx / len) * speed,
          (isoVy / len) * speed,
          computeGroundDepth(r.tileX, r.tileY, 0.08),
          Math.atan2(isoVy, isoVx),
          useChev ? 0.92 : 0.95,
          useChev ? 0.56 : 0.58,
          0.85 + Math.random() * 0.5
        );
        break;
      } else if (chunk.lakeTiles.length > 0) {
        const lk = chunk.lakeTiles[Math.floor(Math.random() * chunk.lakeTiles.length)];
        const sp = tileToScreen(lk.tileX, lk.tileY, lk.elevTier - 0.16);
        if (sp.x < minX || sp.x > maxX || sp.y < minY || sp.y > maxY) continue;

        if (hasGlint && darkness < 0.45 && Math.random() < 0.34) {
          this.allocWaterShimmer(
            'glint',
            'fx_water_glint_0',
            sp.x + (Math.random() - 0.5) * 18,
            sp.y + (Math.random() - 0.5) * 9,
            1.5 + windSpeed * 2.2,
            0,
            computeGroundDepth(lk.tileX, lk.tileY, 0.09),
            0,
            0.9,
            0.78 * sunBoost,
            0.55 + Math.random() * 0.35
          );
        } else if (hasRipples) {
          this.allocWaterShimmer(
            'ripple',
            'fx_water_ripple_0',
            sp.x + (Math.random() - 0.5) * 16,
            sp.y + (Math.random() - 0.5) * 8,
            3.2 + windSpeed * 4.5,
            0,
            computeGroundDepth(lk.tileX, lk.tileY, 0.08),
            0,
            0.88 + Math.random() * 0.25,
            0.46 * sunBoost + 0.08,
            1.15 + Math.random() * 0.55
          );
        } else {
          this.allocWaterShimmer(
            'river_streak',
            'fx_water_streak',
            sp.x + (Math.random() - 0.5) * 14,
            sp.y + (Math.random() - 0.5) * 7,
            5 + windSpeed * 6,
            0,
            computeGroundDepth(lk.tileX, lk.tileY, 0.08),
            0,
            0.72,
            0.45,
            0.7 + Math.random() * 0.45
          );
        }
        break;
      }
    }
  }

  private allocWaterShimmer(
    kind: WaterShimmerKind,
    texKey: string,
    wx: number,
    wy: number,
    vx: number,
    vy: number,
    depth: number,
    rot: number,
    baseScale: number,
    maxAlpha: number,
    lifetime: number
  ): void {
    for (let i = 0; i < this.waterShimmers.length; i++) {
      const s = this.waterShimmers[i];
      if (s.active) continue;
      s.active = true;
      s.kind = kind;
      s.wx = wx;
      s.wy = wy;
      s.vx = vx;
      s.vy = vy;
      s.age = 0;
      s.lifetime = lifetime;
      s.baseScale = baseScale;
      s.maxAlpha = maxAlpha;
      if (s.lastTexKey !== texKey) {
        s.lastTexKey = texKey;
        s.sprite.setTexture(texKey);
      }
      s.sprite
        .setPosition(Math.round(wx), Math.round(wy))
        .setRotation(rot)
        .setScale(baseScale)
        .setAlpha(0)
        .setVisible(true);
      if (Math.abs(s.sprite.depth - depth) > 0.08) {
        s.sprite.setDepth(depth);
      }
      return;
    }
  }

  private updateAmbientMotes(
    dtSec: number,
    view: Phaser.Geom.Rectangle,
    weather: WeatherAtmosphere,
    season: SeasonSnapshot,
    darkness: number,
    playerBiome: BiomeId
  ): void {
    for (let i = 0; i < this.ambients.length; i++) {
      const m = this.ambients[i];
      if (!m.active) continue;
      m.age += dtSec;
      if (m.age >= m.lifetime) {
        m.active = false;
        m.sprite.setVisible(false);
        continue;
      }

      const lifeT = m.age / m.lifetime;
      if (m.kind === 'firefly') {
        m.wx += Math.cos(this.elapsedSec * 1.4 + m.phase) * 14 * dtSec;
        m.wy += Math.sin(this.elapsedSec * 2.1 + m.phase) * 10 * dtSec;
        const pulse = 0.45 + Math.sin(this.elapsedSec * 5.2 + m.phase) * 0.45;
        m.sprite.setAlpha(Math.sin(lifeT * Math.PI) * Math.max(0.15, pulse));
      } else if (m.kind === 'leaf' || m.kind === 'petal') {
        const swayX = Math.sin(this.elapsedSec * 2.5 + m.phase) * 20;
        m.wx += (m.vx + swayX + Math.cos(weather.windAngleRad) * weather.windSpeed * 28) * dtSec;
        m.wy += m.vy * dtSec;
        m.sprite.setRotation(Math.sin(this.elapsedSec * 3.1 + m.phase) * 0.45);
        m.sprite.setAlpha(Math.sin(lifeT * Math.PI) * 0.88);
      } else {
        m.wx += m.vx * dtSec;
        m.wy += m.vy * dtSec;
        m.sprite.setAlpha(Math.sin(lifeT * Math.PI) * 0.55);
      }

      m.sprite.setPosition(Math.round(m.wx), Math.round(m.wy));
    }

    this.ambientSpawnCooldown -= dtSec;
    if (this.ambientSpawnCooldown > 0) return;
    this.ambientSpawnCooldown = 0.18;

    // Night Fireflies in lush humid biomes when not storming
    const isCalmNight =
      darkness > 0.35 &&
      weather.rainIntensity < 0.25 &&
      weather.snowIntensity < 0.2 &&
      (playerBiome === BiomeId.Forest ||
        playerBiome === BiomeId.Meadow ||
        playerBiome === BiomeId.FruitGrove ||
        playerBiome === BiomeId.Jungle ||
        playerBiome === BiomeId.Swamp);

    if (isCalmNight && Math.random() < 0.72) {
      this.spawnAmbientMote(
        'firefly',
        'fx_firefly',
        view.x + Math.random() * view.width,
        view.y + Math.random() * view.height,
        0,
        0,
        2.8 + Math.random() * 2.2,
        899350
      );
      return;
    }

    // Falling autumn leaves in temperate woods & fruit groves
    if (
      season.autumnWeight > 0.35 &&
      (playerBiome === BiomeId.Forest ||
        playerBiome === BiomeId.Meadow ||
        playerBiome === BiomeId.FruitGrove)
    ) {
      const tex = Math.random() < 0.55 ? 'fx_leaf_orange' : 'fx_leaf_yellow';
      this.spawnAmbientMote(
        'leaf',
        tex,
        view.x + Math.random() * view.width,
        view.y + Math.random() * view.height * 0.5,
        12,
        26 + Math.random() * 14,
        2.6 + Math.random() * 1.4,
        899300
      );
      return;
    }

    // Spring blossoms / pollen drift in bloom biomes
    if (
      season.springWeight > 0.45 &&
      weather.rainIntensity < 0.1 &&
      (playerBiome === BiomeId.Meadow ||
        playerBiome === BiomeId.FruitGrove ||
        playerBiome === BiomeId.Forest)
    ) {
      this.spawnAmbientMote(
        'petal',
        'fx_petal',
        view.x + Math.random() * view.width,
        view.y + Math.random() * view.height * 0.5,
        10,
        18 + Math.random() * 10,
        2.6 + Math.random() * 1.2,
        899300
      );
      return;
    }

    // Desert / Highland wind dust
    if (
      (playerBiome === BiomeId.Desert || weather.windSpeed > 0.55) &&
      weather.rainIntensity < 0.1
    ) {
      this.spawnAmbientMote(
        'dust',
        'fx_dust',
        view.x + Math.random() * view.width * 0.6,
        view.y + Math.random() * view.height,
        36 + weather.windSpeed * 54,
        -4 + (Math.random() - 0.5) * 10,
        1.8 + Math.random() * 1.0,
        899300
      );
    }
  }

  private spawnAmbientMote(
    kind: AmbientMote['kind'],
    textureKey: string,
    wx: number,
    wy: number,
    vx: number,
    vy: number,
    lifetime: number,
    depth: number
  ): void {
    for (let i = 0; i < this.ambients.length; i++) {
      const m = this.ambients[i];
      if (m.active) continue;
      m.active = true;
      m.kind = kind;
      m.wx = wx;
      m.wy = wy;
      m.baseY = wy;
      m.vx = vx;
      m.vy = vy;
      m.age = 0;
      m.lifetime = lifetime;
      m.phase = Math.random() * Math.PI * 2;
      m.sprite
        .setTexture(textureKey)
        .setPosition(Math.round(wx), Math.round(wy))
        .setDepth(depth)
        .setRotation(0)
        .setAlpha(0)
        .setVisible(true);
      return;
    }
  }

  public destroy(): void {
    for (const p of this.precip) p.sprite.destroy();
    for (const m of this.ambients) m.sprite.destroy();
    for (const s of this.waterShimmers) s.sprite.destroy();
    this.precip.length = 0;
    this.ambients.length = 0;
    this.waterShimmers.length = 0;
  }
}
