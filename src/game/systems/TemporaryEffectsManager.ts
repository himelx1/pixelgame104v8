import {
  V5_SPELL_SPECS,
  type EffectId,
  type EffectLevel,
  type SpellEffectApplication,
} from '../data/v5Spells';

export interface ActiveEffect {
  effectId: EffectId;
  level: EffectLevel;
  remainingSec: number;
  maxDurationSec: number;
  label: string;
  accentColor: string;
}

export interface SerializedEffectsPayload {
  active: Array<{
    effectId: EffectId;
    level: EffectLevel;
    remainingSec: number;
    maxDurationSec: number;
  }>;
}

const SPELL_META_MAP = new Map(V5_SPELL_SPECS.map((s) => [s.effectId, s]));
const VALID_EFFECT_IDS = new Set<string>(V5_SPELL_SPECS.map((s) => s.effectId));

/** Maximum cap when extending an active effect duration (25 real minutes) */
const MAX_EFFECT_DURATION_SEC = 1500;

/**
 * Centralized manager for all active V5 Magical Drink and Multi-Level Spell effects.
 * Enforces:
 * - Same effect extends remaining time cleanly without auto-upgrading tier/strength.
 * - Different effects remain active in parallel with independent timers.
 * - Centralized multiplier getters prevent double-stacking bugs.
 */
export class TemporaryEffectsManager {
  private readonly effects = new Map<EffectId, ActiveEffect>();

  public applyEffect(app: SpellEffectApplication): ActiveEffect {
    const meta = SPELL_META_MAP.get(app.effectId);
    const label = meta?.shortLabel ?? app.effectId;
    const accentColor = meta?.accentColor ?? '#66d9ff';
    const existing = this.effects.get(app.effectId);

    if (existing) {
      // Never auto-upgrade strength from repeated casts of same/lower tier;
      // extend remaining time cleanly! If a strictly higher-tier elixir was drunk, keep the higher level.
      const nextLevel = (app.level > existing.level ? app.level : existing.level) as EffectLevel;
      const nextRemaining = Math.min(
        MAX_EFFECT_DURATION_SEC,
        existing.remainingSec + app.durationSec
      );
      const updated: ActiveEffect = {
        effectId: app.effectId,
        level: nextLevel,
        remainingSec: nextRemaining,
        maxDurationSec: Math.max(existing.maxDurationSec, nextRemaining),
        label,
        accentColor,
      };
      this.effects.set(app.effectId, updated);
      return updated;
    }

    const created: ActiveEffect = {
      effectId: app.effectId,
      level: app.level,
      remainingSec: Math.min(MAX_EFFECT_DURATION_SEC, app.durationSec),
      maxDurationSec: Math.min(MAX_EFFECT_DURATION_SEC, app.durationSec),
      label,
      accentColor,
    };
    this.effects.set(app.effectId, created);
    return created;
  }

  public applyMany(apps: readonly SpellEffectApplication[]): void {
    for (const a of apps) {
      this.applyEffect(a);
    }
  }

  public tick(dtSec: number): boolean {
    if (dtSec <= 0 || this.effects.size === 0) return false;
    let changed = false;
    for (const [id, eff] of this.effects) {
      eff.remainingSec -= dtSec;
      if (eff.remainingSec <= 0) {
        this.effects.delete(id);
        changed = true;
      }
    }
    return changed;
  }

  public clear(): void {
    this.effects.clear();
  }

  public getLevel(id: EffectId): 0 | EffectLevel {
    return this.effects.get(id)?.level ?? 0;
  }

  public hasEffect(id: EffectId): boolean {
    return this.effects.has(id);
  }

  public getActiveList(): ActiveEffect[] {
    return Array.from(this.effects.values()).sort((a, b) => a.remainingSec - b.remainingSec);
  }

  // ===================== CENTRALIZED GAMEPLAY MULTIPLIER GETTERS =====================

  public getSpeedMultiplier(): number {
    const lvl = this.getLevel('speed');
    if (lvl === 1) return 1.45;
    if (lvl === 2) return 2.0; // Exact 2x speed works for both keyboard & joystick!
    if (lvl === 3) return 2.25;
    return 1.0;
  }

  public getWarmthTempBonus(): number {
    const lvl = this.getLevel('warmth');
    if (lvl === 1) return 10;
    if (lvl === 2) return 18;
    if (lvl === 3) return 28;
    return 0;
  }

  public getColdResistanceFactor(): number {
    const lvl = this.getLevel('frost_resist');
    const nature = this.getLevel('nature_protect');
    const f = lvl === 3 ? 1.0 : lvl === 2 ? 0.78 : lvl === 1 ? 0.52 : 0;
    return Math.max(f, nature > 0 ? 0.35 : 0);
  }

  public getHeatResistanceFactor(): number {
    const lvl = this.getLevel('heat_resist');
    const nature = this.getLevel('nature_protect');
    const h = lvl === 3 ? 1.0 : lvl === 2 ? 0.78 : lvl === 1 ? 0.52 : 0;
    return Math.max(h, nature > 0 ? 0.35 : 0);
  }

  public hasWaterBreathing(): boolean {
    return this.getLevel('water_breathing') > 0;
  }

  public getNightVisionFactor(): number {
    const lvl = this.getLevel('night_vision');
    if (lvl === 1) return 0.48;
    if (lvl === 2) return 0.75;
    if (lvl === 3) return 0.94;
    return 0;
  }

  public getWoodcutDamageBonus(): number {
    const str = this.getLevel('strength');
    const wc = this.getLevel('woodcutting');
    return (str >= 3 ? 2 : str >= 1 ? 1 : 0) + wc;
  }

  public getMiningDamageBonus(): number {
    const str = this.getLevel('strength');
    const min = this.getLevel('mining');
    return (str >= 3 ? 2 : str >= 1 ? 1 : 0) + min;
  }

  public getWoodYieldBonus(): number {
    const wc = this.getLevel('woodcutting');
    return wc;
  }

  public getMiningYieldBonus(): number {
    const min = this.getLevel('mining');
    return min;
  }

  public getHarvestYieldBonus(): number {
    return this.getLevel('harvesting');
  }

  public getCropGrowthMult(): number {
    const lvl = this.getLevel('crop_growth');
    if (lvl === 1) return 1.65;
    if (lvl === 2) return 2.35;
    if (lvl === 3) return 3.2;
    return 1.0;
  }

  public getCropYieldBonus(): number {
    return this.getLevel('crop_yield');
  }

  public getFortuneChance(): number {
    const lvl = this.getLevel('fortune');
    if (lvl === 1) return 0.25;
    if (lvl === 2) return 0.5;
    if (lvl === 3) return 0.85;
    return 0;
  }

  public getResourceDetectRadius(): number {
    const lvl = this.getLevel('resource_detection');
    if (lvl === 1) return 14;
    if (lvl === 2) return 22;
    if (lvl === 3) return 32;
    return 0;
  }

  public getRareDetectRadius(): number {
    const lvl = this.getLevel('rare_detection');
    if (lvl === 1) return 20;
    if (lvl === 2) return 32;
    if (lvl === 3) return 48;
    return 0;
  }

  public getStaminaDrainMult(): number {
    const stam = this.getLevel('stamina_restore');
    const dur = this.getLevel('durability_protect');
    const best = Math.max(stam, dur);
    if (best === 1) return 0.65;
    if (best === 2) return 0.42;
    if (best === 3) return 0.18;
    return 1.0;
  }

  public getHealthRegenBonusPerSec(): number {
    const lvl = this.getLevel('health_restore');
    if (lvl === 1) return 0.45;
    if (lvl === 2) return 0.95;
    if (lvl === 3) return 1.65;
    return 0;
  }

  public getThirstDrainMult(): number {
    const lvl = this.getLevel('water_restore');
    if (lvl === 1) return 0.65;
    if (lvl === 2) return 0.4;
    if (lvl === 3) return 0.18;
    return 1.0;
  }

  public getHungerDrainMult(): number {
    const lvl = this.getLevel('hunger_restore');
    if (lvl === 1) return 0.65;
    if (lvl === 2) return 0.4;
    if (lvl === 3) return 0.18;
    return 1.0;
  }

  public getGatherSpeedMult(): number {
    const ge = this.getLevel('gathering_efficiency');
    if (ge === 1) return 1.35;
    if (ge === 2) return 1.7;
    if (ge === 3) return 2.15;
    return 1.0;
  }

  public hasDurabilityProtection(): boolean {
    return this.getLevel('durability_protect') > 0;
  }

  public hasNatureProtection(): boolean {
    return this.getLevel('nature_protect') > 0;
  }

  public serialize(): SerializedEffectsPayload {
    return {
      active: Array.from(this.effects.values()).map((e) => ({
        effectId: e.effectId,
        level: e.level,
        remainingSec: Math.round(e.remainingSec * 100) / 100,
        maxDurationSec: Math.round(e.maxDurationSec * 100) / 100,
      })),
    };
  }

  public hydrate(raw: Partial<SerializedEffectsPayload> | undefined): void {
    this.clear();
    if (!raw || !Array.isArray(raw.active)) return;
    for (const item of raw.active) {
      if (!item || !VALID_EFFECT_IDS.has(item.effectId)) continue;
      const lvl = Math.max(1, Math.min(3, Math.floor(Number(item.level) || 1))) as EffectLevel;
      const rem = Math.max(0, Number(item.remainingSec) || 0);
      if (rem <= 0) continue;
      const meta = SPELL_META_MAP.get(item.effectId);
      const maxDur = Math.max(rem, Number(item.maxDurationSec) || rem);
      this.effects.set(item.effectId, {
        effectId: item.effectId,
        level: lvl,
        remainingSec: Math.min(MAX_EFFECT_DURATION_SEC, rem),
        maxDurationSec: Math.min(MAX_EFFECT_DURATION_SEC, maxDur),
        label: meta?.shortLabel ?? item.effectId,
        accentColor: meta?.accentColor ?? '#66d9ff',
      });
    }
  }
}
