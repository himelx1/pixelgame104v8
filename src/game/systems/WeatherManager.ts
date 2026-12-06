import { clamp, clamp01, lerp } from '../math/Noise';
import { BiomeId } from '../world/types';
import { SeasonId, SeasonSnapshot } from './SeasonalManager';

export type WeatherId =
  | 'sunny'
  | 'partly_cloudy'
  | 'cloudy'
  | 'light_rain'
  | 'heavy_rain'
  | 'fog'
  | 'light_snow'
  | 'heavy_snow'
  | 'windy'
  | 'thunderstorms';

export const ALL_WEATHER_IDS: readonly WeatherId[] = [
  'sunny',
  'partly_cloudy',
  'cloudy',
  'light_rain',
  'heavy_rain',
  'fog',
  'light_snow',
  'heavy_snow',
  'windy',
  'thunderstorms',
];

export const WEATHER_LABELS: Record<WeatherId, string> = {
  sunny: 'Sunny',
  partly_cloudy: 'Partly Cloudy',
  cloudy: 'Cloudy',
  light_rain: 'Light Rain',
  heavy_rain: 'Heavy Rain',
  fog: 'Fog',
  light_snow: 'Light Snow',
  heavy_snow: 'Heavy Snow',
  windy: 'Windy',
  thunderstorms: 'Thunderstorms',
};

export interface WeatherSaveState {
  current: WeatherId;
  target: WeatherId;
  transition: number;
  remainingGameMin: number;
  wetness: number;
  snowAccumulation: number;
  windAngleRad: number;
  windSpeed: number;
  rngState: number;
}

export type WeatherSavePayload = WeatherSaveState;

export interface WeatherAtmosphere {
  /** Global nominal weather */
  globalWeather: WeatherId;
  /** Biome + elevation adapted weather at current position */
  effectiveWeather: WeatherId;
  effectiveLabel: string;
  /** Smooth 0..1 transition into target weather */
  transition: number;
  /** Precipitation strengths [0..1] */
  rainIntensity: number;
  snowIntensity: number;
  fogIntensity: number;
  cloudiness: number;
  windSpeed: number; // 0..1
  windAngleRad: number;
  windDirX: number; // screen/world normalized drift vector
  windDirY: number;
  wetness: number; // 0..1 ground wetness & puddles
  snowAccumulation: number; // 0..1 ground snow buildup
  lightningFlash: number; // 0..1 sharp sky flash
  isStorm: boolean;
  tempOffset: number;
  staminaExertionDrain: number;
  visualKey: string;
}

const SEASON_WEATHER_WEIGHTS: Record<SeasonId, Record<WeatherId, number>> = {
  spring: {
    sunny: 24,
    partly_cloudy: 24,
    cloudy: 13,
    light_rain: 18,
    heavy_rain: 6,
    fog: 7,
    light_snow: 0,
    heavy_snow: 0,
    windy: 5,
    thunderstorms: 3,
  },
  summer: {
    sunny: 34,
    partly_cloudy: 24,
    cloudy: 8,
    light_rain: 8,
    heavy_rain: 6,
    fog: 3,
    light_snow: 0,
    heavy_snow: 0,
    windy: 10,
    thunderstorms: 7,
  },
  autumn: {
    sunny: 16,
    partly_cloudy: 20,
    cloudy: 18,
    light_rain: 16,
    heavy_rain: 7,
    fog: 10,
    light_snow: 2,
    heavy_snow: 0,
    windy: 9,
    thunderstorms: 2,
  },
  winter: {
    sunny: 12,
    partly_cloudy: 16,
    cloudy: 18,
    light_rain: 0,
    heavy_rain: 0,
    fog: 9,
    light_snow: 23,
    heavy_snow: 12,
    windy: 10,
    thunderstorms: 0,
  },
};

const WEATHER_PROFILE: Record<
  WeatherId,
  {
    cloud: number;
    rain: number;
    snow: number;
    fog: number;
    wind: number;
    storm: boolean;
    tempShift: number;
  }
> = {
  sunny: { cloud: 0.0, rain: 0, snow: 0, fog: 0, wind: 0.14, storm: false, tempShift: 2.5 },
  partly_cloudy: { cloud: 0.24, rain: 0, snow: 0, fog: 0, wind: 0.22, storm: false, tempShift: 0.5 },
  cloudy: { cloud: 0.52, rain: 0, snow: 0, fog: 0.05, wind: 0.28, storm: false, tempShift: -1.5 },
  light_rain: { cloud: 0.68, rain: 0.45, snow: 0, fog: 0.12, wind: 0.36, storm: false, tempShift: -4.2 },
  heavy_rain: { cloud: 0.85, rain: 0.88, snow: 0, fog: 0.22, wind: 0.55, storm: false, tempShift: -7.0 },
  fog: { cloud: 0.48, rain: 0, snow: 0, fog: 0.85, wind: 0.12, storm: false, tempShift: -2.2 },
  light_snow: { cloud: 0.62, rain: 0, snow: 0.48, fog: 0.16, wind: 0.34, storm: false, tempShift: -6.5 },
  heavy_snow: { cloud: 0.84, rain: 0, snow: 0.94, fog: 0.32, wind: 0.72, storm: false, tempShift: -11.5 },
  windy: { cloud: 0.30, rain: 0, snow: 0, fog: 0, wind: 0.86, storm: false, tempShift: -3.0 },
  thunderstorms: { cloud: 0.94, rain: 1.0, snow: 0, fog: 0.26, wind: 0.90, storm: true, tempShift: -8.5 },
};

/**
 * Dynamic 10-state seasonal & biome-aware weather simulation with wetness, snow buildup,
 * wind vectors, lightning strikes, sleep fast-forwarding, and full save serialization.
 */
export class WeatherManager {
  public current: WeatherId = 'partly_cloudy';
  public target: WeatherId = 'partly_cloudy';
  public transition = 1;
  public remainingGameMin = 160;
  public wetness = 0;
  public snowAccumulation = 0;
  public windAngleRad = 0.45;
  public windSpeed = 0.22;
  private rngState = 0x9e3779b9;

  private lightningFlash = 0;
  private lightningCooldownSec = 11;
  private thunderPendingDelaySec = -1;
  private pendingThunderCb: (() => void) | null = null;

  public reset(seedHash = 0x517cc1b7, initialSeason: SeasonId = 'spring'): void {
    this.rngState = (seedHash ^ 0xa5a55a5a) >>> 0 || 1234567;
    this.current = initialSeason === 'winter' ? 'light_snow' : 'partly_cloudy';
    this.target = this.current;
    this.transition = 1;
    this.remainingGameMin = 120 + this.nextRand() * 140;
    this.wetness = 0;
    this.snowAccumulation = initialSeason === 'winter' ? 0.55 : 0;
    this.windAngleRad = 0.4 + this.nextRand() * 0.6;
    this.windSpeed = WEATHER_PROFILE[this.current].wind;
    this.lightningFlash = 0;
    this.lightningCooldownSec = 8 + this.nextRand() * 10;
    this.thunderPendingDelaySec = -1;
  }

  public loadFrom(saved?: Partial<WeatherSaveState> | null): void {
    if (!saved) return;
    if (saved.current && ALL_WEATHER_IDS.includes(saved.current)) {
      this.current = saved.current;
    }
    if (saved.target && ALL_WEATHER_IDS.includes(saved.target)) {
      this.target = saved.target;
    } else {
      this.target = this.current;
    }
    this.transition = clamp01(Number(saved.transition ?? 1));
    this.remainingGameMin = clamp(Number(saved.remainingGameMin ?? 140), 10, 480);
    this.wetness = clamp01(Number(saved.wetness ?? 0));
    this.snowAccumulation = clamp01(Number(saved.snowAccumulation ?? 0));
    this.windAngleRad = Number.isFinite(saved.windAngleRad) ? Number(saved.windAngleRad) : 0.5;
    this.windSpeed = clamp01(Number(saved.windSpeed ?? 0.22));
    this.rngState = (Number(saved.rngState) >>> 0) || 0x13579bdf;
    this.lightningFlash = 0;
    this.thunderPendingDelaySec = -1;
  }

  public serialize(): WeatherSaveState {
    return {
      current: this.current,
      target: this.target,
      transition: Math.round(this.transition * 1000) / 1000,
      remainingGameMin: Math.round(this.remainingGameMin * 10) / 10,
      wetness: Math.round(this.wetness * 1000) / 1000,
      snowAccumulation: Math.round(this.snowAccumulation * 1000) / 1000,
      windAngleRad: Math.round(this.windAngleRad * 1000) / 1000,
      windSpeed: Math.round(this.windSpeed * 1000) / 1000,
      rngState: this.rngState >>> 0,
    };
  }

  public setWeatherImmediate(weather: WeatherId): void {
    this.current = weather;
    this.target = weather;
    this.transition = 1;
    this.remainingGameMin = 150 + this.nextRand() * 110;
    this.windSpeed = WEATHER_PROFILE[weather].wind;
    const p = WEATHER_PROFILE[weather];
    if (p.rain > 0) this.wetness = Math.max(this.wetness, 0.55);
    if (p.snow > 0) this.snowAccumulation = Math.max(this.snowAccumulation, 0.55);
  }

  /**
   * Resolve how global weather expresses itself at a specific biome & elevation tier.
   * Prevents snow in hot deserts, volcanic craters, and tropical jungles; converts cold
   * alpine precipitation into snow.
   */
  public static resolveEffectiveWeather(
    weather: WeatherId,
    biome: BiomeId,
    elevTier: number,
    seasonSnap: SeasonSnapshot
  ): WeatherId {
    // 1. Hot / Tropical biomes never snow
    if (biome === BiomeId.Desert || biome === BiomeId.Volcanic) {
      if (weather === 'light_snow') return 'partly_cloudy';
      if (weather === 'heavy_snow') return 'windy';
      if (weather === 'light_rain') return 'cloudy';
      if (weather === 'fog' && biome === BiomeId.Desert) return 'windy';
      if (weather === 'heavy_rain' && biome === BiomeId.Desert) return 'light_rain';
      return weather;
    }

    if (biome === BiomeId.Jungle) {
      if (weather === 'light_snow') return 'light_rain';
      if (weather === 'heavy_snow') return 'heavy_rain';
      return weather;
    }

    // 2. Alpine peaks & snowy mountains turn rain into snow (or heavier snow)
    const highAlpine = elevTier >= 8 + Math.round(seasonSnap.snowlineTierShift);
    if (biome === BiomeId.SnowyMountains || highAlpine) {
      if (weather === 'light_rain') return 'light_snow';
      if (weather === 'heavy_rain' || weather === 'thunderstorms') return 'heavy_snow';
      return weather;
    }

    // 3. Winter chill in Swamp mixes frost/fog or freezing sleet rather than blizzards
    if (biome === BiomeId.Swamp && weather === 'heavy_snow') {
      return 'light_snow';
    }

    return weather;
  }

  public resolveEffectiveWeather(
    weather: WeatherId,
    biome: BiomeId,
    elevTier: number,
    seasonSnap: SeasonSnapshot
  ): WeatherId {
    return WeatherManager.resolveEffectiveWeather(weather, biome, elevTier, seasonSnap);
  }

  public update(
    dtSec: number,
    gameMinDelta: number,
    seasonSnap: SeasonSnapshot,
    onLightningStrike?: () => void,
    onThunderBoom?: () => void
  ): void {
    const dt = Math.min(0.25, Math.max(0, dtSec));

    // Smooth weather transition (~14 real seconds)
    if (this.current !== this.target) {
      this.transition = Math.min(1, this.transition + dt / 14);
      if (this.transition >= 1) {
        this.current = this.target;
      }
    }

    // Countdown spell duration in game minutes
    if (gameMinDelta > 0) {
      this.remainingGameMin -= gameMinDelta;
      if (this.remainingGameMin <= 0) {
        const nextW = this.pickNextWeather(seasonSnap);
        if (nextW !== this.target) {
          this.current = this.transition > 0.65 ? this.target : this.current;
          this.target = nextW;
          this.transition = 0;
        }
        this.remainingGameMin = 95 + this.nextRand() * 175;
      }
    }

    const pCur = WEATHER_PROFILE[this.current];
    const pTgt = WEATHER_PROFILE[this.target];
    const rainLevel = lerp(pCur.rain, pTgt.rain, this.transition);
    const snowLevel = lerp(pCur.snow, pTgt.snow, this.transition);
    const targetWind = lerp(pCur.wind, pTgt.wind, this.transition);

    // Subtle organic wind drift
    this.windAngleRad += Math.sin(dt * 0.6 + this.windSpeed * 4) * 0.04 * dt;
    this.windSpeed = lerp(this.windSpeed, targetWind, clamp01(dt * 0.45));

    // Wetness builds up with rain & dries faster in sun/wind
    if (rainLevel > 0.05) {
      this.wetness = clamp01(this.wetness + rainLevel * 0.035 * dt);
    } else {
      const dryRate =
        (seasonSnap.season === 'summer' ? 0.014 : 0.008) *
        (0.75 + this.windSpeed * 0.6) *
        (pTgt.cloud < 0.3 ? 1.5 : 0.7);
      this.wetness = clamp01(this.wetness - dryRate * dt);
    }

    // Global snow cover builds up in snow weather/winter and melts smoothly in spring/summer
    if (snowLevel > 0.05) {
      this.snowAccumulation = clamp01(this.snowAccumulation + snowLevel * 0.025 * dt);
    } else if (seasonSnap.season === 'winter') {
      this.snowAccumulation = clamp01(
        lerp(this.snowAccumulation, 0.42 + seasonSnap.winterWeight * 0.48, clamp01(dt * 0.04))
      );
    } else {
      const meltRate =
        seasonSnap.season === 'summer'
          ? 0.04
          : seasonSnap.season === 'spring'
            ? 0.022
            : 0.01;
      this.snowAccumulation = clamp01(this.snowAccumulation - meltRate * dt);
    }

    // Lightning & Thunder state during thunderstorms
    if (this.lightningFlash > 0) {
      this.lightningFlash = Math.max(0, this.lightningFlash - dt * 2.4);
    }
    if (this.thunderPendingDelaySec >= 0) {
      this.thunderPendingDelaySec -= dt;
      if (this.thunderPendingDelaySec <= 0) {
        this.thunderPendingDelaySec = -1;
        this.pendingThunderCb?.();
        this.pendingThunderCb = null;
      }
    }

    const stormActive = this.current === 'thunderstorms' || (this.target === 'thunderstorms' && this.transition > 0.45);
    if (stormActive) {
      this.lightningCooldownSec -= dt;
      if (this.lightningCooldownSec <= 0) {
        this.lightningCooldownSec = 6 + this.nextRand() * 14;
        this.lightningFlash = 0.85 + this.nextRand() * 0.15;
        onLightningStrike?.();
        this.thunderPendingDelaySec = 0.2 + this.nextRand() * 0.7;
        this.pendingThunderCb = onThunderBoom ?? null;
      }
    }
  }

  /**
   * Deterministic step for overnight sleep so weather, puddles, and snow evolve while sleeping.
   */
  public advanceFromSleep(elapsedGameMin: number, seasonSnap: SeasonSnapshot): void {
    if (elapsedGameMin <= 0) return;
    let rem = elapsedGameMin;
    while (rem > 0) {
      const step = Math.min(rem, this.remainingGameMin);
      rem -= step;
      this.remainingGameMin -= step;
      const p = WEATHER_PROFILE[this.target];
      if (p.rain > 0) {
        this.wetness = clamp01(this.wetness + p.rain * (step / 60) * 0.55);
      } else {
        this.wetness = clamp01(this.wetness - (step / 120) * 0.4);
      }
      if (p.snow > 0) {
        this.snowAccumulation = clamp01(this.snowAccumulation + p.snow * (step / 80) * 0.5);
      } else if (seasonSnap.season !== 'winter') {
        this.snowAccumulation = clamp01(this.snowAccumulation - (step / 120) * 0.35);
      }
      if (this.remainingGameMin <= 0.1) {
        this.current = this.pickNextWeather(seasonSnap);
        this.target = this.current;
        this.transition = 1;
        this.remainingGameMin = 100 + this.nextRand() * 170;
      }
    }
    this.windSpeed = WEATHER_PROFILE[this.current].wind;
  }

  public sampleAtmosphere(
    biome: BiomeId,
    elevTier: number,
    seasonSnap: SeasonSnapshot
  ): WeatherAtmosphere {
    const effCur = this.resolveEffectiveWeather(this.current, biome, elevTier, seasonSnap);
    const effTgt = this.resolveEffectiveWeather(this.target, biome, elevTier, seasonSnap);
    const effectiveWeather = this.transition >= 0.5 ? effTgt : effCur;

    const pCur = WEATHER_PROFILE[effCur];
    const pTgt = WEATHER_PROFILE[effTgt];
    const t = this.transition;

    const rainIntensity = lerp(pCur.rain, pTgt.rain, t);
    const snowIntensity = lerp(pCur.snow, pTgt.snow, t);
    const fogIntensity = lerp(pCur.fog, pTgt.fog, t) * (biome === BiomeId.Swamp ? 1.25 : 1.0);
    const cloudiness = lerp(pCur.cloud, pTgt.cloud, t);
    const isStorm = effCur === 'thunderstorms' || (effTgt === 'thunderstorms' && t > 0.5);
    const tempShift = lerp(pCur.tempShift, pTgt.tempShift, t);
    const windChill = this.windSpeed > 0.55 ? -(this.windSpeed - 0.55) * (this.wetness > 0.3 ? 6 : 3.2) : 0;

    // Slight flash only if thunderstorm isn't frozen into blizzard on alpine mountain
    const lightningFlash = isStorm ? this.lightningFlash : this.lightningFlash * 0.25;

    const wetQ = Math.round(this.wetness * 3);
    const snowQ = Math.round(this.snowAccumulation * 3);
    const visualKey = `${wetQ}_${snowQ}`;

    return {
      globalWeather: this.transition >= 0.5 ? this.target : this.current,
      effectiveWeather,
      effectiveLabel: WEATHER_LABELS[effectiveWeather],
      transition: this.transition,
      rainIntensity,
      snowIntensity,
      fogIntensity: clamp01(fogIntensity),
      cloudiness,
      windSpeed: this.windSpeed,
      windAngleRad: this.windAngleRad,
      windDirX: Math.cos(this.windAngleRad),
      windDirY: Math.sin(this.windAngleRad),
      wetness: this.wetness,
      snowAccumulation: this.snowAccumulation,
      lightningFlash,
      isStorm,
      tempOffset: tempShift + windChill,
      staminaExertionDrain:
        effectiveWeather === 'heavy_snow'
          ? 0.22
          : effectiveWeather === 'thunderstorms' || effectiveWeather === 'heavy_rain'
            ? 0.12
            : 0,
      visualKey,
    };
  }

  public isWetWeatherAt(biome: BiomeId, elevTier: number, seasonSnap: SeasonSnapshot): boolean {
    const eff = this.resolveEffectiveWeather(
      this.transition >= 0.5 ? this.target : this.current,
      biome,
      elevTier,
      seasonSnap
    );
    return eff === 'light_rain' || eff === 'heavy_rain' || eff === 'thunderstorms';
  }

  private pickNextWeather(seasonSnap: SeasonSnapshot): WeatherId {
    const weights = SEASON_WEATHER_WEIGHTS[seasonSnap.season];
    let total = 0;
    for (let i = 0; i < ALL_WEATHER_IDS.length; i++) {
      const id = ALL_WEATHER_IDS[i];
      // Prevent repeating identical long storm spells back to back
      const penalty = id === this.current ? 0.45 : 1.0;
      total += (weights[id] ?? 0) * penalty;
    }
    let roll = this.nextRand() * total;
    for (let i = 0; i < ALL_WEATHER_IDS.length; i++) {
      const id = ALL_WEATHER_IDS[i];
      const penalty = id === this.current ? 0.45 : 1.0;
      roll -= (weights[id] ?? 0) * penalty;
      if (roll <= 0) return id;
    }
    return 'partly_cloudy';
  }

  private nextRand(): number {
    // Mulberry32 single step
    let t = (this.rngState += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
}
