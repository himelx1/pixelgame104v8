import type { LightSourceScreen } from '../engine/DayNightRenderer';

export type MagicalLightAnimation = 'static' | 'pulse' | 'flicker' | 'float';

export interface MagicalLightConfig {
  colorHex: string;
  radiusTiles: number;
  brightness: number; // 0.35 .. 1.4
  animation: MagicalLightAnimation;
  enabled: boolean;
}

export interface MagicalLightPreset {
  id: string;
  label: string;
  colorHex: string;
  radiusTiles: number;
  brightness: number;
  animation: MagicalLightAnimation;
}

export const MAGICAL_LIGHT_PALETTES: ReadonlyArray<{ label: string; hex: string }> = [
  { label: 'Warm Candle', hex: '#ffbf5e' },
  { label: 'Lantern Amber', hex: '#ff9638' },
  { label: 'Arcane Cyan', hex: '#54f0e8' },
  { label: 'Moonlight Blue', hex: '#6cb8ff' },
  { label: 'Violet Aether', hex: '#b875ff' },
  { label: 'Emerald Grove', hex: '#63f08d' },
  { label: 'Ruby Hearth', hex: '#ff6b6b' },
  { label: 'Starlight White', hex: '#eef6ff' },
];

export const MAGICAL_LIGHT_PRESETS: Record<string, MagicalLightConfig> = {
  floor_lamp: {
    colorHex: '#ffbf5e',
    radiusTiles: 5.5,
    brightness: 0.92,
    animation: 'flicker',
    enabled: true,
  },
  magical_lantern: {
    colorHex: '#54f0e8',
    radiusTiles: 7.2,
    brightness: 1.05,
    animation: 'pulse',
    enabled: true,
  },
  floating_orb: {
    colorHex: '#b875ff',
    radiusTiles: 6.8,
    brightness: 1.02,
    animation: 'float',
    enabled: true,
  },
  magical_crystal: {
    colorHex: '#6cb8ff',
    radiusTiles: 7.6,
    brightness: 1.12,
    animation: 'pulse',
    enabled: true,
  },
  area_light_device: {
    colorHex: '#eef6ff',
    radiusTiles: 10.5,
    brightness: 1.25,
    animation: 'static',
    enabled: true,
  },
  wooden_lantern: { colorHex: '#ffbe59', radiusTiles: 6.0, brightness: 0.9, animation: 'flicker', enabled: true },
  iron_lantern: { colorHex: '#ffd980', radiusTiles: 6.8, brightness: 0.96, animation: 'static', enabled: true },
  copper_lantern: { colorHex: '#ffa84d', radiusTiles: 7.0, brightness: 0.98, animation: 'flicker', enabled: true },
  gold_lantern: { colorHex: '#fff08a', radiusTiles: 8.2, brightness: 1.05, animation: 'pulse', enabled: true },
  blue_lantern: { colorHex: '#5cc4ff', radiusTiles: 7.0, brightness: 0.95, animation: 'pulse', enabled: true },
  green_lantern: { colorHex: '#5ce68a', radiusTiles: 7.0, brightness: 0.95, animation: 'pulse', enabled: true },
  yellow_lantern: { colorHex: '#ffe85c', radiusTiles: 6.5, brightness: 0.92, animation: 'flicker', enabled: true },
  crystal_lantern: { colorHex: '#cc85ff', radiusTiles: 8.5, brightness: 1.05, animation: 'pulse', enabled: true },
  torch_post: { colorHex: '#ff9638', radiusTiles: 5.5, brightness: 0.9, animation: 'flicker', enabled: true },
  arcane_brazier: { colorHex: '#70ffe8', radiusTiles: 9.2, brightness: 1.1, animation: 'flicker', enabled: true },
};

export function hexToRgbTuple(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  if (clean.length === 3) {
    const r = parseInt(clean[0] + clean[0], 16) || 255;
    const g = parseInt(clean[1] + clean[1], 16) || 200;
    const b = parseInt(clean[2] + clean[2], 16) || 120;
    return [r, g, b];
  }
  const n = parseInt(clean, 16);
  if (!Number.isFinite(n)) return [255, 196, 98];
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export function getDefaultLightConfigForId(id?: string): MagicalLightConfig {
  if (id && MAGICAL_LIGHT_PRESETS[id]) {
    return { ...MAGICAL_LIGHT_PRESETS[id] };
  }
  return {
    colorHex: '#ffbf5e',
    radiusTiles: 6.2,
    brightness: 0.95,
    animation: 'flicker',
    enabled: true,
  };
}

export function computeAnimatedLightFactors(
  anim: MagicalLightAnimation,
  timeSec: number,
  seedOffset = 0
): { radiusScale: number; strengthScale: number; bobPx: number } {
  const t = timeSec + seedOffset;
  if (anim === 'pulse') {
    const wave = Math.sin(t * 2.4);
    return {
      radiusScale: 1 + wave * 0.06,
      strengthScale: 0.94 + wave * 0.08,
      bobPx: 0,
    };
  }
  if (anim === 'flicker') {
    const f1 = Math.sin(t * 9.5) * 0.035;
    const f2 = Math.cos(t * 15.3) * 0.025;
    return {
      radiusScale: 1 + f1 + f2,
      strengthScale: 0.95 + f1 * 1.4,
      bobPx: 0,
    };
  }
  if (anim === 'float') {
    const wave = Math.sin(t * 2.1);
    return {
      radiusScale: 1 + wave * 0.04,
      strengthScale: 0.96 + wave * 0.06,
      bobPx: Math.round(wave * 3),
    };
  }
  return { radiusScale: 1, strengthScale: 1, bobPx: 0 };
}

export function appendViewportLight(
  out: LightSourceScreen[],
  worldX: number,
  worldY: number,
  camScrollX: number,
  camScrollY: number,
  camZoom: number,
  viewW: number,
  viewH: number,
  config: MagicalLightConfig,
  timeSec: number,
  seedOffset = 0,
  tilePixelSpan = 48
): void {
  if (!config.enabled) return;
  const screenX = (worldX - camScrollX) * camZoom + viewW * 0.5 * (1 - camZoom);
  const screenY = (worldY - camScrollY) * camZoom + viewH * 0.5 * (1 - camZoom);
  const anim = computeAnimatedLightFactors(config.animation, timeSec, seedOffset);
  const radiusPx = Math.max(24, config.radiusTiles * tilePixelSpan * anim.radiusScale * camZoom);

  // Strict viewport culling to maintain 60fps even with dozens of lights placed
  if (
    screenX + radiusPx < -32 ||
    screenY + radiusPx < -32 ||
    screenX - radiusPx > viewW + 32 ||
    screenY - radiusPx > viewH + 32
  ) {
    return;
  }

  out.push({
    screenX,
    screenY: screenY + anim.bobPx * camZoom,
    radiusPx,
    strength: Math.max(0.2, Math.min(1.0, config.brightness * anim.strengthScale)),
    warm: config.colorHex.toLowerCase().startsWith('#ff'),
    colorRgb: hexToRgbTuple(config.colorHex),
  });
}
