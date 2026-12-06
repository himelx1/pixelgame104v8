import { clamp } from '../math/Noise';
import type { SeasonSnapshot } from '../systems/SeasonalManager';
import type { WeatherAtmosphere } from '../systems/WeatherManager';
import { BiomeId, TileFlag, WaterType, WorldData } from '../world/types';
import {
  PlantSpeciesProfile,
  SoilDelta,
  SoilSample,
  SoilType,
  SuitabilityResult,
  TreeSpeciesProfile,
} from './EcosystemTypes';

const CELL_SHIFT = 1; // 2x2 tile soil cells -> 512x512 virtual cells, sparse map only stores modified cells

const SOIL_TRAITS: Record<
  SoilType,
  { retention: number; drainage: number; baseFertility: number; baseNutrients: number; baseOrganic: number }
> = {
  loam: { retention: 1.0, drainage: 1.0, baseFertility: 0.68, baseNutrients: 0.65, baseOrganic: 0.58 },
  alluvial: { retention: 1.12, drainage: 0.92, baseFertility: 0.82, baseNutrients: 0.78, baseOrganic: 0.72 },
  peat: { retention: 1.32, drainage: 0.62, baseFertility: 0.62, baseNutrients: 0.55, baseOrganic: 0.86 },
  clay: { retention: 1.24, drainage: 0.68, baseFertility: 0.56, baseNutrients: 0.62, baseOrganic: 0.45 },
  sandy: { retention: 0.46, drainage: 1.72, baseFertility: 0.24, baseNutrients: 0.22, baseOrganic: 0.16 },
  alpine_rock: { retention: 0.6, drainage: 1.4, baseFertility: 0.26, baseNutrients: 0.28, baseOrganic: 0.2 },
  volcanic_ash: { retention: 0.74, drainage: 1.25, baseFertility: 0.48, baseNutrients: 0.66, baseOrganic: 0.22 },
};

/**
 * Spatial soil and ground ecosystem for EIGHT V7.1.
 * - Deterministic baseline soil properties derived from V6 world maps.
 * - Sparse persistent SoilDelta cells tracking rainfall soak, evaporation, organic matter
 *   decomposition (fallen trees, leaf litter, dead flora), nutrient consumption, and fertilizer.
 */
export class SoilSystem {
  private readonly world: WorldData;
  private readonly cellSide: number;
  private readonly deltas = new Map<number, SoilDelta>();

  constructor(world: WorldData, savedDeltas?: SoilDelta[]) {
    this.world = world;
    this.cellSide = Math.ceil(world.size >> CELL_SHIFT);
    if (savedDeltas && Array.isArray(savedDeltas)) {
      for (const d of savedDeltas) {
        if (!d || typeof d.cellKey !== 'number') continue;
        this.deltas.set(d.cellKey, {
          cellKey: d.cellKey,
          moistureDelta: clamp(d.moistureDelta ?? 0, -0.7, 0.7),
          organicDelta: clamp(d.organicDelta ?? 0, -0.4, 0.6),
          nutrientDelta: clamp(d.nutrientDelta ?? 0, -0.5, 0.5),
          lastGameMin: Number.isFinite(d.lastGameMin) ? d.lastGameMin : 0,
        });
      }
    }
  }

  public getModifiedCellCount(): number {
    return this.deltas.size;
  }

  private getCellKey(gx: number, gy: number): number {
    const cx = clamp(gx >> CELL_SHIFT, 0, this.cellSide - 1);
    const cy = clamp(gy >> CELL_SHIFT, 0, this.cellSide - 1);
    return cy * this.cellSide + cx;
  }

  public determineSoilType(gx: number, gy: number): SoilType {
    const s = this.world.size;
    const x = clamp(gx, 0, s - 1);
    const y = clamp(gy, 0, s - 1);
    const idx = y * s + x;
    const biome = this.world.biome[idx] as BiomeId;
    const moisture = this.world.moisture[idx];
    const slope = this.world.v6Data?.slopeMap[idx] ?? 0;
    const elev = this.world.elevation[idx];

    if (biome === BiomeId.Volcanic || this.world.volcanicHeat[idx] > 45) {
      return 'volcanic_ash';
    }
    if (biome === BiomeId.Desert) {
      return moisture > 0.62 ? 'alluvial' : 'sandy';
    }
    if (biome === BiomeId.Swamp) {
      return 'peat';
    }
    if (biome === BiomeId.SnowyMountains || biome === BiomeId.RockyHighlands) {
      if (slope > 0.26 || elev > 0.68) return 'alpine_rock';
      return moisture > 0.58 ? 'peat' : 'clay';
    }
    if (this.world.flowAccum[idx] > 10 || (moisture > 0.66 && slope < 0.14)) {
      return 'alluvial';
    }
    if (biome === BiomeId.Jungle) {
      return moisture > 0.72 ? 'alluvial' : 'clay';
    }
    return slope > 0.24 ? 'clay' : 'loam';
  }

  /**
   * Sample real-time soil properties at tile (gx, gy), factoring in weather rain/evap,
   * seasonal temperature, volcanic geothermal heat, and local persistent soil deltas.
   */
  public sampleSoil(
    gx: number,
    gy: number,
    currentGameMin: number,
    season?: SeasonSnapshot,
    weather?: WeatherAtmosphere
  ): SoilSample {
    const s = this.world.size;
    const x = clamp(Math.floor(gx), 0, s - 1);
    const y = clamp(Math.floor(gy), 0, s - 1);
    const idx = y * s + x;

    const soilType = this.determineSoilType(x, y);
    const traits = SOIL_TRAITS[soilType];
    const baseMapMoist = this.world.moisture[idx]; // 0..1
    const baseTemp01 = this.world.temperature[idx]; // 0..1
    const vHeat = this.world.volcanicHeat[idx] / 255;
    const isWater = this.world.waterType[idx] !== WaterType.None;
    const isPath = (this.world.tileFlags[idx] & (TileFlag.Path | TileFlag.MountainTrail)) !== 0;

    // Baseline ambient temperature in °C (-15..45)
    let tempNorm = clamp(baseTemp01 * 88 + (season?.tempOffset ?? 0) * 1.1 + vHeat * 34, 0, 100);
    if (weather && (weather.rainIntensity > 0.15 || weather.isStorm)) tempNorm -= 5;
    if (weather && weather.snowIntensity > 0.15) tempNorm -= 9;
    const isHotSunny = Boolean(weather && weather.effectiveWeather === 'sunny' && (season?.tempOffset ?? 0) >= 6);
    if (isHotSunny) tempNorm += 11;
    tempNorm = clamp(tempNorm, 0, 100);
    const tempC = Math.round((tempNorm / 100) * 60 - 15);

    const key = this.getCellKey(x, y);
    const delta = this.deltas.get(key);

    // Compute passive relaxation of soil moisture delta over elapsed game time
    let mDelta = delta?.moistureDelta ?? 0;
    const oDelta = delta?.organicDelta ?? 0;
    const nDelta = delta?.nutrientDelta ?? 0;

    if (delta && currentGameMin > delta.lastGameMin) {
      const dtMin = currentGameMin - delta.lastGameMin;
      const evapScale = (0.55 + Math.max(0, tempC) / 36) * traits.drainage * 0.00055;
      mDelta *= Math.exp(-dtMin * evapScale);
    }

    // Weather precipitation recharge / dryness effect
    let weatherMoistMod = 0;
    if (weather) {
      const rainGain = weather.rainIntensity * 0.24 * traits.retention;
      const snowMeltGain = season?.season === 'spring' ? 0.08 * traits.retention : 0;
      const heatDry = isHotSunny ? -0.14 * traits.drainage : 0;
      weatherMoistMod = rainGain + snowMeltGain + heatDry;
    }

    const moisture = isWater
      ? 1.0
      : clamp(baseMapMoist * 0.85 + 0.08 * traits.retention + mDelta + weatherMoistMod, 0.03, 0.99);

    // Path tiles are compacted -> slightly lower organic matter & fertility
    const pathPenalty = isPath ? 0.16 : 0;
    const vegBonus = (this.world.vegDensity[idx] / 255) * 0.14;

    const organicMatter = clamp(traits.baseOrganic + vegBonus + oDelta - pathPenalty, 0.04, 0.99);
    const nutrients = clamp(traits.baseNutrients + nDelta + organicMatter * 0.18 - pathPenalty * 0.5, 0.05, 0.99);
    const fertility = clamp(
      traits.baseFertility * 0.45 + organicMatter * 0.3 + nutrients * 0.25 - (moisture < 0.12 ? 0.12 : 0),
      0.05,
      0.99
    );

    return {
      gx: x,
      gy: y,
      soilType,
      moisture,
      fertility,
      nutrients,
      organicMatter,
      temperatureC: tempC,
      temperatureNorm: tempNorm,
      retention: traits.retention,
      drainage: traits.drainage,
    };
  }

  private ensureDelta(gx: number, gy: number, currentGameMin: number): SoilDelta {
    const key = this.getCellKey(gx, gy);
    let d = this.deltas.get(key);
    if (!d) {
      d = {
        cellKey: key,
        moistureDelta: 0,
        organicDelta: 0,
        nutrientDelta: 0,
        lastGameMin: currentGameMin,
      };
      this.deltas.set(key, d);
    } else if (currentGameMin > d.lastGameMin) {
      const dt = currentGameMin - d.lastGameMin;
      d.moistureDelta *= Math.exp(-dt * 0.0005);
      // Natural slow microbial nutrient cycling from organic matter
      if (d.organicDelta > 0.02 && d.nutrientDelta < 0.35) {
        d.nutrientDelta = clamp(d.nutrientDelta + Math.min(0.05, dt * 0.00004 * d.organicDelta), -0.5, 0.5);
      }
      d.lastGameMin = currentGameMin;
    }
    return d;
  }

  public addMoisture(gx: number, gy: number, amount: number, currentGameMin: number): void {
    if (!Number.isFinite(amount) || Math.abs(amount) < 0.002) return;
    const d = this.ensureDelta(gx, gy, currentGameMin);
    d.moistureDelta = clamp(d.moistureDelta + amount, -0.65, 0.65);
    this.pruneIfNeutral(d);
  }

  public addOrganicMatter(gx: number, gy: number, organicAmount: number, nutrientAmount: number, currentGameMin: number): void {
    const d = this.ensureDelta(gx, gy, currentGameMin);
    d.organicDelta = clamp(d.organicDelta + organicAmount, -0.4, 0.6);
    d.nutrientDelta = clamp(d.nutrientDelta + nutrientAmount, -0.5, 0.5);
    this.pruneIfNeutral(d);
  }

  public consumeNutrients(gx: number, gy: number, amount: number, currentGameMin: number): void {
    if (amount <= 0) return;
    const d = this.ensureDelta(gx, gy, currentGameMin);
    d.nutrientDelta = clamp(d.nutrientDelta - amount, -0.5, 0.5);
    this.pruneIfNeutral(d);
  }

  /**
   * Apply weather soak/dryness pulse across a chunk or region efficiently.
   */
  public applyRegionalWeatherPulse(
    cx: number,
    cy: number,
    chunkSize: number,
    rainIntensity: number,
    isHeatwave: boolean,
    dtGameMin: number,
    currentGameMin: number
  ): void {
    if (dtGameMin <= 0) return;
    if (rainIntensity > 0.15) {
      // Sample 4 representative cells per chunk to keep mobile CPU negligible
      const gain = clamp(rainIntensity * dtGameMin * 0.0022, 0, 0.16);
      const half = chunkSize >> 1;
      const pts = [
        [cx * chunkSize + (half >> 1), cy * chunkSize + (half >> 1)],
        [cx * chunkSize + half + (half >> 1), cy * chunkSize + (half >> 1)],
        [cx * chunkSize + (half >> 1), cy * chunkSize + half + (half >> 1)],
        [cx * chunkSize + half + (half >> 1), cy * chunkSize + half + (half >> 1)],
      ];
      for (const [tx, ty] of pts) {
        this.addMoisture(tx, ty, gain, currentGameMin);
      }
    } else if (isHeatwave) {
      const loss = -clamp(dtGameMin * 0.0014, 0, 0.12);
      const half = chunkSize >> 1;
      this.addMoisture(cx * chunkSize + half, cy * chunkSize + half, loss, currentGameMin);
    }
  }

  private pruneIfNeutral(d: SoilDelta): void {
    if (
      Math.abs(d.moistureDelta) < 0.005 &&
      Math.abs(d.organicDelta) < 0.005 &&
      Math.abs(d.nutrientDelta) < 0.005
    ) {
      this.deltas.delete(d.cellKey);
    }
  }

  /**
   * Evaluate environmental suitability for a tree species at a given soil sample.
   */
  public evaluateTreeSuitability(
    soil: SoilSample,
    species: TreeSpeciesProfile,
    season?: SeasonSnapshot
  ): SuitabilityResult {
    let score = 1.0;
    let limitingFactor = 'Optimal';
    let worstPenalty = 0;

    // 1. Moisture check
    const [mMin, mMax] = species.preferredMoisture;
    if (soil.moisture < mMin) {
      const gap = mMin - soil.moisture;
      const p = clamp(gap * 2.2, 0, 0.72);
      score *= 1 - p;
      if (p > worstPenalty) {
        worstPenalty = p;
        limitingFactor = 'Dry Soil';
      }
    } else if (soil.moisture > mMax) {
      const gap = soil.moisture - mMax;
      const p = clamp(gap * 1.4, 0, 0.48);
      score *= 1 - p;
      if (p > worstPenalty) {
        worstPenalty = p;
        limitingFactor = 'Waterlogged';
      }
    } else {
      score *= 1.08;
    }

    // 2. Fertility & Organic Matter
    if (soil.fertility < species.preferredFertility) {
      const gap = species.preferredFertility - soil.fertility;
      const p = clamp(gap * 1.5, 0, 0.5);
      score *= 1 - p;
      if (p > worstPenalty) {
        worstPenalty = p;
        limitingFactor = 'Poor Soil Fertility';
      }
    } else {
      score *= 1 + (soil.fertility - species.preferredFertility) * 0.42;
    }

    // 3. Temperature check
    const [tMin, tMax] = species.preferredTempC;
    if (soil.temperatureC < tMin) {
      const gap = tMin - soil.temperatureC;
      const p = clamp(gap * 0.045, 0, 0.78);
      score *= 1 - p;
      if (p > worstPenalty) {
        worstPenalty = p;
        limitingFactor = soil.temperatureC <= 1 ? 'Freezing Cold' : 'Cool Climate';
      }
    } else if (soil.temperatureC > tMax) {
      const gap = soil.temperatureC - tMax;
      const p = clamp(gap * 0.04, 0, 0.65);
      score *= 1 - p;
      if (p > worstPenalty) {
        worstPenalty = p;
        limitingFactor = 'Heat Stress';
      }
    }

    // 4. Soil type affinity
    if (species.preferredSoils.includes(soil.soilType)) {
      score *= 1.1;
    } else {
      score *= 0.85;
      if (worstPenalty < 0.14) {
        limitingFactor = `Suboptimal Soil (${soil.soilType.replace('_', ' ')})`;
      }
    }

    // 5. Seasonal dormancy modulation (deciduous slow way down in winter, pines keep growing slowly)
    if (season?.season === 'winter' && !species.isEvergreen) {
      score *= 0.18;
      limitingFactor = 'Winter Dormancy';
    } else if (season?.season === 'spring') {
      score *= 1.18;
    }

    return {
      score: clamp(score, 0.08, 1.5),
      limitingFactor,
    };
  }

  /**
   * Evaluate environmental suitability for wild plants.
   */
  public evaluatePlantSuitability(
    soil: SoilSample,
    species: PlantSpeciesProfile,
    season?: SeasonSnapshot
  ): SuitabilityResult {
    let score = 1.0;
    let limitingFactor = 'Optimal';
    let worstPenalty = 0;

    const [mMin, mMax] = species.preferredMoisture;
    if (soil.moisture < mMin) {
      const p = clamp((mMin - soil.moisture) * 2.4, 0, 0.75);
      score *= 1 - p;
      worstPenalty = p;
      limitingFactor = 'Low Soil Moisture';
    } else if (soil.moisture > mMax) {
      const p = clamp((soil.moisture - mMax) * 1.4, 0, 0.5);
      score *= 1 - p;
      worstPenalty = p;
      limitingFactor = 'Oversaturated Soil';
    }

    if (soil.fertility < species.preferredFertility) {
      const p = clamp((species.preferredFertility - soil.fertility) * 1.4, 0, 0.5);
      score *= 1 - p;
      if (p > worstPenalty) {
        worstPenalty = p;
        limitingFactor = 'Low Nutrients';
      }
    } else {
      score *= 1 + (soil.fertility - species.preferredFertility) * 0.45;
    }

    const [tMin, tMax] = species.preferredTempC;
    if (soil.temperatureC < tMin) {
      const p = clamp((tMin - soil.temperatureC) * 0.05, 0, 0.85);
      score *= 1 - p;
      if (p > worstPenalty) {
        worstPenalty = p;
        limitingFactor = 'Frost / Cold';
      }
    } else if (soil.temperatureC > tMax) {
      const p = clamp((soil.temperatureC - tMax) * 0.04, 0, 0.65);
      score *= 1 - p;
      if (p > worstPenalty) {
        worstPenalty = p;
        limitingFactor = 'Excess Heat';
      }
    }

    if (season?.season === 'winter') {
      if (species.winterBehavior === 'dormant') {
        score *= 0.1;
        limitingFactor = 'Winter Dormant';
      } else if (species.winterBehavior === 'die') {
        score *= 0.05;
        limitingFactor = 'Winter Frost';
      } else {
        score *= 0.65;
      }
    } else if (season?.season === 'spring') {
      score *= 1.24;
    }

    return {
      score: clamp(score, 0.05, 1.5),
      limitingFactor,
    };
  }

  /**
   * Build 256x256 Uint8Array layer snapshot for Developer World Inspector.
   */
  public buildInspectorLayer(
    kind: 'soil_moisture' | 'soil_fertility',
    currentGameMin: number,
    season?: SeasonSnapshot,
    weather?: WeatherAtmosphere
  ): Uint8Array {
    const dim = 256;
    const out = new Uint8Array(dim * dim);
    const step = this.world.size / dim;
    for (let y = 0; y < dim; y++) {
      const gy = Math.floor(y * step);
      for (let x = 0; x < dim; x++) {
        const gx = Math.floor(x * step);
        const s = this.sampleSoil(gx, gy, currentGameMin, season, weather);
        const v = kind === 'soil_moisture' ? s.moisture : s.fertility;
        out[y * dim + x] = clamp(Math.round(v * 255), 0, 255);
      }
    }
    return out;
  }

  public serialize(maxEntries = 1400): SoilDelta[] {
    if (this.deltas.size <= maxEntries) {
      return Array.from(this.deltas.values()).map((d) => ({
        cellKey: d.cellKey,
        moistureDelta: Math.round(d.moistureDelta * 1000) / 1000,
        organicDelta: Math.round(d.organicDelta * 1000) / 1000,
        nutrientDelta: Math.round(d.nutrientDelta * 1000) / 1000,
        lastGameMin: Math.round(d.lastGameMin),
      }));
    }
    // Prioritize cells with largest ecological impact
    const sorted = Array.from(this.deltas.values()).sort(
      (a, b) =>
        Math.abs(b.organicDelta) +
        Math.abs(b.nutrientDelta) +
        Math.abs(b.moistureDelta) -
        (Math.abs(a.organicDelta) + Math.abs(a.nutrientDelta) + Math.abs(a.moistureDelta))
    );
    return sorted.slice(0, maxEntries).map((d) => ({
      cellKey: d.cellKey,
      moistureDelta: Math.round(d.moistureDelta * 1000) / 1000,
      organicDelta: Math.round(d.organicDelta * 1000) / 1000,
      nutrientDelta: Math.round(d.nutrientDelta * 1000) / 1000,
      lastGameMin: Math.round(d.lastGameMin),
    }));
  }
}
