import { clamp01, smoothstep } from '../math/Noise';
import { BiomeId } from '../world/types';

export type SeasonId = 'spring' | 'summer' | 'autumn' | 'winter';

export const SEASON_ORDER: readonly SeasonId[] = ['spring', 'summer', 'autumn', 'winter'];

export const SEASON_LABELS: Record<SeasonId, string> = {
  spring: 'Spring',
  summer: 'Summer',
  autumn: 'Autumn',
  winter: 'Winter',
};

export const DAYS_PER_SEASON = 7;
export const DAYS_PER_YEAR = DAYS_PER_SEASON * SEASON_ORDER.length;

export interface SeasonSnapshot {
  season: SeasonId;
  label: string;
  year: number;
  dayOfSeason: number; // 1..DAYS_PER_SEASON
  daysPerSeason: number;
  /** Progress through the current season [0..1) */
  seasonProgress: number;
  /** Smooth 0..1 seasonal visual weights */
  springWeight: number;
  summerWeight: number;
  autumnWeight: number;
  winterWeight: number;
  /** Global seasonal temperature offset in survival comfort units */
  tempOffset: number;
  /** Elevation tier shift for alpine snowline (negative = lower snowline in winter) */
  snowlineTierShift: number;
  /** Base crop growth multiplier for current season */
  cropGrowthMult: number;
  /** Quantized bucket (0..3) per season for chunk texture refresh pacing */
  visualPhaseKey: string;
}

/**
 * Deterministic 4-season simulation driven cleanly by GameClock day + minuteOfDay.
 * Produces smooth multi-day transitions for foliage colors, snow cover, temperature,
 * snowline elevation, and farming growth rates while preserving distinct biome identities.
 */
export class SeasonalManager {
  public getSnapshot(day: number, minuteOfDay: number): SeasonSnapshot {
    const safeDay = Math.max(1, Math.floor(day));
    const dayFrac = clamp01(minuteOfDay / 1440);
    const totalDaysElapsed = safeDay - 1 + dayFrac;

    const year = Math.floor(totalDaysElapsed / DAYS_PER_YEAR) + 1;
    const dayInYear = totalDaysElapsed % DAYS_PER_YEAR;
    const seasonIdx = Math.floor(dayInYear / DAYS_PER_SEASON) % SEASON_ORDER.length;
    const season = SEASON_ORDER[seasonIdx];

    const dayInSeasonFloat = dayInYear - seasonIdx * DAYS_PER_SEASON; // [0..DAYS_PER_SEASON)
    const dayOfSeason = Math.floor(dayInSeasonFloat) + 1;
    const seasonProgress = clamp01(dayInSeasonFloat / DAYS_PER_SEASON);

    // Smooth seasonal curves peaking in mid-season and blending softly across borders
    let springWeight = 0;
    let summerWeight = 0;
    let autumnWeight = 0;
    let winterWeight = 0;

    if (season === 'spring') {
      springWeight = 0.55 + 0.45 * Math.sin(seasonProgress * Math.PI);
      winterWeight = smoothstep(0.28, 0.0, seasonProgress) * 0.48;
      summerWeight = smoothstep(0.68, 1.0, seasonProgress) * 0.45;
    } else if (season === 'summer') {
      summerWeight = 0.65 + 0.35 * Math.sin(seasonProgress * Math.PI);
      springWeight = smoothstep(0.22, 0.0, seasonProgress) * 0.35;
      autumnWeight = smoothstep(0.72, 1.0, seasonProgress) * 0.38;
    } else if (season === 'autumn') {
      autumnWeight = 0.55 + 0.45 * Math.sin(seasonProgress * Math.PI);
      summerWeight = smoothstep(0.24, 0.0, seasonProgress) * 0.35;
      winterWeight = smoothstep(0.68, 1.0, seasonProgress) * 0.45;
    } else {
      winterWeight = 0.60 + 0.40 * Math.sin(seasonProgress * Math.PI);
      autumnWeight = smoothstep(0.22, 0.0, seasonProgress) * 0.38;
      springWeight = smoothstep(0.72, 1.0, seasonProgress) * 0.36;
    }

    const totalW = Math.max(1e-4, springWeight + summerWeight + autumnWeight + winterWeight);
    springWeight /= totalW;
    summerWeight /= totalW;
    autumnWeight /= totalW;
    winterWeight /= totalW;

    const tempOffset =
      springWeight * 0.5 +
      summerWeight * 6.5 +
      autumnWeight * -3.5 +
      winterWeight * -14.5;

    const snowlineTierShift =
      springWeight * 0.5 +
      summerWeight * 2.0 +
      autumnWeight * -0.5 +
      winterWeight * -3.2;

    const cropGrowthMult =
      springWeight * 1.25 +
      summerWeight * 1.15 +
      autumnWeight * 0.90 +
      winterWeight * 0.45;

    // 4 smooth sub-steps per season -> avoids per-frame chunk re-bakes while transitions feel organic
    const subBucket = Math.min(3, Math.floor(seasonProgress * 4));
    const visualPhaseKey = `${season}_${subBucket}`;

    return {
      season,
      label: SEASON_LABELS[season],
      year,
      dayOfSeason,
      daysPerSeason: DAYS_PER_SEASON,
      seasonProgress,
      springWeight,
      summerWeight,
      autumnWeight,
      winterWeight,
      tempOffset,
      snowlineTierShift,
      cropGrowthMult,
      visualPhaseKey,
    };
  }

  /**
   * How strongly a specific biome transforms visually with temperate seasons
   * (Desert, Volcanic, and Jungle preserve their core climate identity).
   */
  public static getBiomeSeasonalSensitivity(biome: BiomeId): {
    autumnFoliage: number;
    winterSnow: number;
    springBloom: number;
  } {
    switch (biome) {
      case BiomeId.Forest:
      case BiomeId.Meadow:
      case BiomeId.FruitGrove:
        return { autumnFoliage: 1.0, winterSnow: 1.0, springBloom: 1.0 };
      case BiomeId.RockyHighlands:
        return { autumnFoliage: 0.45, winterSnow: 0.92, springBloom: 0.4 };
      case BiomeId.Swamp:
        return { autumnFoliage: 0.55, winterSnow: 0.48, springBloom: 0.45 };
      case BiomeId.SnowyMountains:
        return { autumnFoliage: 0.0, winterSnow: 1.0, springBloom: 0.1 };
      case BiomeId.Jungle:
        return { autumnFoliage: 0.05, winterSnow: 0.0, springBloom: 0.35 };
      case BiomeId.Desert:
        return { autumnFoliage: 0.0, winterSnow: 0.0, springBloom: 0.08 };
      case BiomeId.Volcanic:
        return { autumnFoliage: 0.0, winterSnow: 0.04, springBloom: 0.0 };
      default:
        return { autumnFoliage: 0.6, winterSnow: 0.6, springBloom: 0.6 };
    }
  }
}
