import Phaser from 'phaser';
import { LightingSample } from '../systems/GameClock';
import { SeasonSnapshot } from '../systems/SeasonalManager';
import { WeatherAtmosphere } from '../systems/WeatherManager';

export interface LightSourceScreen {
  screenX: number;
  screenY: number;
  radiusPx: number;
  strength: number; // 0..1
  warm: boolean;
  colorRgb?: [number, number, number];
}

const DEFAULT_LIGHT_TEX_KEY = 'eight_daynight_lightmap';
const LIGHTMAP_SCALE = 0.25; // Low-res smooth screen-space lightmap (~1/16th pixel cost, blazing on mobile!)

/**
 * Efficient renderer-agnostic day/night lighting system (works identically in WebGL & Canvas).
 * Paints a quarter-resolution screen-space ambient overlay and punches soft radial cutouts
 * around active campfires, furnaces, magical lights, and a gentle readability halo around the player.
 */
export class DayNightRenderer {
  private readonly scene: Phaser.Scene;
  private readonly textureKey: string;
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private texture: Phaser.Textures.CanvasTexture;
  private overlay: Phaser.GameObjects.Image;
  private viewW = 1;
  private viewH = 1;

  constructor(scene: Phaser.Scene, textureKey = DEFAULT_LIGHT_TEX_KEY) {
    this.scene = scene;
    this.textureKey = textureKey;
    this.viewW = Math.max(64, scene.scale.width || 640);
    this.viewH = Math.max(64, scene.scale.height || 360);

    this.canvas = document.createElement('canvas');
    this.canvas.width = Math.max(64, Math.ceil(this.viewW * LIGHTMAP_SCALE));
    this.canvas.height = Math.max(64, Math.ceil(this.viewH * LIGHTMAP_SCALE));
    this.ctx = this.canvas.getContext('2d')!;

    if (scene.textures.exists(this.textureKey)) {
      scene.textures.remove(this.textureKey);
    }
    this.texture = scene.textures.addCanvas(this.textureKey, this.canvas)!;
    // Soft linear filtering specifically on the atmospheric lightmap keeps glows velvety
    // while all pixel-art terrain, trees, and sprites stay crisp NEAREST!
    this.texture.setFilter(Phaser.Textures.FilterMode.LINEAR);

    this.overlay = scene.add
      .image(0, 0, this.textureKey)
      .setOrigin(0, 0)
      .setScrollFactor(0)
      .setDepth(900000)
      .setDisplaySize(this.viewW, this.viewH);
  }

  public resize(width: number, height: number): void {
    this.viewW = Math.max(64, width);
    this.viewH = Math.max(64, height);
    const lw = Math.max(64, Math.ceil(this.viewW * LIGHTMAP_SCALE));
    const lh = Math.max(64, Math.ceil(this.viewH * LIGHTMAP_SCALE));
    if (this.canvas.width !== lw || this.canvas.height !== lh) {
      this.canvas.width = lw;
      this.canvas.height = lh;
      this.texture.setSize(lw, lh);
    }
    this.overlay.setDisplaySize(this.viewW, this.viewH);
  }

  /**
   * Update the day/night overlay with smooth ambient color + localized radial light cutouts.
   */
  public render(
    sample: LightingSample,
    lights: readonly LightSourceScreen[],
    camera: Phaser.Cameras.Scene2D.Camera,
    weather?: WeatherAtmosphere | null,
    season?: SeasonSnapshot | null
  ): void {
    // Keep camera zoom inverse-neutral on fixed screen overlay
    const z = camera.zoom || 1;
    const invZ = 1 / z;
    const halfW = this.viewW * 0.5;
    const halfH = this.viewH * 0.5;
    this.overlay
      .setOrigin(0.5, 0.5)
      .setPosition(halfW, halfH)
      .setDisplaySize(this.viewW * invZ + 4, this.viewH * invZ + 4);

    const cloud = weather ? weather.cloudiness : 0;
    const fog = weather ? weather.fogIntensity : 0;
    const flash = weather ? weather.lightningFlash : 0;

    // Combine base day/night tint with overcast gloom + subtle seasonal color hue
    let r = sample.r;
    let g = sample.g;
    let b = sample.b;
    let alpha = sample.alpha;

    if (season && sample.darkness < 0.5) {
      if (season.autumnWeight > 0.35) {
        r = Math.min(255, Math.round(r + 8 * season.autumnWeight));
        g = Math.max(0, Math.round(g - 4 * season.autumnWeight));
        alpha = Math.max(alpha, 0.04 * season.autumnWeight);
      } else if (season.winterWeight > 0.35) {
        b = Math.min(255, Math.round(b + 12 * season.winterWeight));
        alpha = Math.max(alpha, 0.05 * season.winterWeight);
      }
    }

    if (cloud > 0.05) {
      const overcastAlpha = cloud * 0.24 * (1 - sample.darkness * 0.5);
      const ovR = 62;
      const ovG = 78;
      const ovB = 98;
      const mixT = Math.min(0.85, overcastAlpha / Math.max(0.05, alpha + overcastAlpha));
      r = Math.round(r + (ovR - r) * mixT);
      g = Math.round(g + (ovG - g) * mixT);
      b = Math.round(b + (ovB - b) * mixT);
      alpha = Math.min(0.72, alpha + overcastAlpha);
    }

    if (fog > 0.04) {
      const fogAlpha = fog * (0.28 + (1 - sample.darkness) * 0.14);
      const fogR = sample.isNight ? 96 : 196;
      const fogG = sample.isNight ? 112 : 210;
      const fogB = sample.isNight ? 132 : 216;
      const mixF = Math.min(0.85, fogAlpha / Math.max(0.05, alpha + fogAlpha));
      r = Math.round(r + (fogR - r) * mixF);
      g = Math.round(g + (fogG - g) * mixF);
      b = Math.round(b + (fogB - b) * mixF);
      alpha = Math.min(0.68, alpha + fogAlpha * 0.72);
    }

    if (flash > 0.02) {
      alpha = Math.max(0, alpha * (1 - flash * 0.85));
    }

    if (alpha < 0.006 && flash < 0.03 && fog < 0.04 && lights.length === 0) {
      this.overlay.setVisible(false);
      return;
    }
    this.overlay.setVisible(true);

    const w = this.canvas.width;
    const h = this.canvas.height;
    const ctx = this.ctx;

    // 1. Fill global smooth ambient tint
    ctx.globalCompositeOperation = 'source-over';
    ctx.clearRect(0, 0, w, h);
    if (alpha > 0.005) {
      ctx.fillStyle = `rgba(${r}, ${g}, ${b}, ${alpha.toFixed(3)})`;
      ctx.fillRect(0, 0, w, h);
    }
    if (flash > 0.03) {
      ctx.fillStyle = `rgba(218, 236, 255, ${(flash * 0.42).toFixed(3)})`;
      ctx.fillRect(0, 0, w, h);
    }

    // 2. Punch smooth light halos out of darkness / fog around campfires, furnaces & player
    const cutoutStrength = Math.max(sample.darkness, fog * 0.85);
    if (cutoutStrength > 0.08 && lights.length > 0) {
      ctx.globalCompositeOperation = 'destination-out';
      for (let i = 0; i < lights.length; i++) {
        const l = lights[i];
        const lx = l.screenX * LIGHTMAP_SCALE;
        const ly = l.screenY * LIGHTMAP_SCALE;
        const lr = Math.max(4, l.radiusPx * LIGHTMAP_SCALE);
        if (lx + lr < 0 || ly + lr < 0 || lx - lr > w || ly - lr > h) continue;

        const gGrad = ctx.createRadialGradient(lx, ly, lr * 0.06, lx, ly, lr);
        const punch = Math.min(0.94, l.strength * (0.35 + cutoutStrength * 0.65));
        gGrad.addColorStop(0, `rgba(0, 0, 0, ${punch.toFixed(3)})`);
        gGrad.addColorStop(0.5, `rgba(0, 0, 0, ${(punch * 0.48).toFixed(3)})`);
        gGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
        ctx.fillStyle = gGrad;
        ctx.beginPath();
        ctx.arc(lx, ly, lr, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalCompositeOperation = 'source-over';
      for (let i = 0; i < lights.length; i++) {
        const l = lights[i];
        if (!l.colorRgb) continue;
        const lx = l.screenX * LIGHTMAP_SCALE;
        const ly = l.screenY * LIGHTMAP_SCALE;
        const lr = Math.max(4, l.radiusPx * LIGHTMAP_SCALE * 0.9);
        if (lx + lr < 0 || ly + lr < 0 || lx - lr > w || ly - lr > h) continue;

        const [cr, cg, cb] = l.colorRgb;
        const cGrad = ctx.createRadialGradient(lx, ly, lr * 0.05, lx, ly, lr);
        const tintAlpha = Math.min(0.28, l.strength * cutoutStrength * 0.34);
        cGrad.addColorStop(0, `rgba(${cr}, ${cg}, ${cb}, ${tintAlpha.toFixed(3)})`);
        cGrad.addColorStop(0.55, `rgba(${cr}, ${cg}, ${cb}, ${(tintAlpha * 0.35).toFixed(3)})`);
        cGrad.addColorStop(1, `rgba(${cr}, ${cg}, ${cb}, 0)`);
        ctx.fillStyle = cGrad;
        ctx.beginPath();
        ctx.arc(lx, ly, lr, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    this.texture.refresh();
  }

  public destroy(): void {
    this.overlay.destroy();
    if (this.scene.textures.exists(this.textureKey)) {
      this.scene.textures.remove(this.textureKey);
    }
  }
}
