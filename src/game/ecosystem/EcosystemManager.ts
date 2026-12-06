import { getBuildingDef, getRotatedBuildingMetrics } from '../buildings/BuildingCatalog';
import { clamp } from '../math/Noise';
import { hashCoordsFloat } from '../math/SeedManager';
import type { SeasonId, SeasonSnapshot } from '../systems/SeasonalManager';
import type { WeatherAtmosphere } from '../systems/WeatherManager';
import { WorldStateManager } from '../systems/WorldStateManager';
import {
  BiomeId,
  TileFlag,
  VegetationInstance,
  WaterType,
  WorldData,
} from '../world/types';
import {
  EcoEntityRecord,
  EcoInspectorEntityInfo,
  EcoMacroRegion,
  EcoSimTelemetry,
  EcosystemSavePayload,
  FallenDecayStage,
  PlantStage,
  RuntimePropVisualState,
  StumpDecayStage,
  TreeSpeciesProfile,
  TreeStage,
} from './EcosystemTypes';
import { SoilSystem } from './SoilSystem';
import {
  classifyPropToPlantSpecies,
  classifyPropToTreeSpecies,
  getTreeTexturePrefix,
  isHarvestableWildFlora,
  isMineralNode,
  pickTreeSpeciesForBiome,
  PLANT_SPECIES_CATALOG,
  TREE_SPECIES_CATALOG,
} from './SpeciesCatalog';

const REGION_SIZE = 64;
const REGIONS_PER_SIDE = 16; // 16 * 64 = 1024
const MAX_DYNAMIC_ENTITIES = 650;
const MAX_SERIALIZED_ENTITIES = 1200;

export interface WildlifeEcosystemQuery {
  findForageTarget(
    tx: number,
    ty: number,
    radius: number,
    prefersFruit: boolean
  ): { id: string; tileX: number; tileY: number; nutrition: number; seedItemId?: string; speciesId: string } | null;
  findShelterTarget(
    tx: number,
    ty: number,
    radius: number,
    preferLog: boolean
  ): { id: string; tileX: number; tileY: number; kind: 'canopy' | 'log' } | null;
  consumeForageTarget(id: string, currentGameMin: number): { nutrition: number; seedSpeciesId?: string } | null;
  disperseSeedFromWildlife(tx: number, ty: number, speciesId: string, isTree: boolean, currentGameMin: number): boolean;
  depositOrganicWaste(tx: number, ty: number, amount: number, currentGameMin: number): void;
}

/**
 * Central V7.1 Living World & Ecosystem simulation engine.
 * Coordinates tree lifecycles, plant lifecycles, decay & nutrient cycling, seed dispersal,
 * clearing succession, weather & seasonal impacts, wildlife ecosystem coupling,
 * and 3-tier simulation (loaded chunks, warm unloaded catch-up, distant 64x64 macro regions).
 */
export class EcosystemManager implements WildlifeEcosystemQuery {
  private readonly world: WorldData;
  private readonly worldState: WorldStateManager;
  public readonly soil: SoilSystem;
  private readonly chunkSize: number;

  /** Unified registry of modified baseline nodes + dynamic entities */
  private readonly entities = new Map<string, EcoEntityRecord>();
  /** Fast spatial chunk lookup: "cx,cy" -> Set<entityId> */
  private readonly chunkIndex = new Map<string, Set<string>>();
  /** Base chunk prop lookup cache passed from ChunkManager during chunk loads */
  private readonly baselineChunkProps = new Map<string, VegetationInstance[]>();
  /** 16x16 macro region grid */
  private readonly macroRegions: EcoMacroRegion[] = [];
  /** Dirty node ids whose Phaser sprites need refresh */
  private readonly dirtyVisualIds = new Set<string>();
  /** Dirty chunks needing new dynamic sprite sync */
  private readonly dirtyChunkKeys = new Set<string>();

  private lastSimGameMin = 0;
  private macroCursor = 0;
  private loadedSimAccumulatorMin = 0;
  private dynamicSeq = 1;
  private lastTickMs = 0;
  private avgTickMs = 0;

  public totalBirths = 0;
  public totalDeaths = 0;
  public totalMigrations = 0;

  private activeWildlifeCount = 0;
  private farmPlotCheck?: (gx: number, gy: number) => boolean;

  constructor(
    world: WorldData,
    worldState: WorldStateManager,
    currentGameMin: number,
    saved?: EcosystemSavePayload,
    farmPlotCheck?: (gx: number, gy: number) => boolean
  ) {
    this.world = world;
    this.worldState = worldState;
    this.chunkSize = world.chunkSize;
    this.farmPlotCheck = farmPlotCheck;
    this.soil = new SoilSystem(world, saved?.soilDeltas);

    this.initMacroRegions(currentGameMin, saved);

    if (saved) {
      this.lastSimGameMin = Number.isFinite(saved.lastSimGameMin)
        ? saved.lastSimGameMin
        : currentGameMin;
      this.totalBirths = Math.max(0, saved.counters?.births ?? 0);
      this.totalDeaths = Math.max(0, saved.counters?.deaths ?? 0);
      this.totalMigrations = Math.max(0, saved.counters?.migrations ?? 0);

      for (const rec of saved.entities ?? []) {
        if (!rec || !rec.id) continue;
        this.putEntity({ ...rec });
        if (!rec.isBaselineNode && rec.id.startsWith('eco_')) {
          const n = Number.parseInt(rec.id.slice(4), 10);
          if (Number.isFinite(n) && n >= this.dynamicSeq) this.dynamicSeq = n + 1;
        }
      }
    } else {
      this.lastSimGameMin = currentGameMin;
    }
  }

  public setFarmPlotChecker(fn: (gx: number, gy: number) => boolean): void {
    this.farmPlotCheck = fn;
  }

  public getEntity(id: string): EcoEntityRecord | undefined {
    return this.entities.get(id);
  }

  public setActiveWildlifeCount(count: number): void {
    this.activeWildlifeCount = Math.max(0, count);
  }

  private getChunkKey(tx: number, ty: number): string {
    const cx = clamp(Math.floor(tx / this.chunkSize), 0, this.world.chunksPerSide - 1);
    const cy = clamp(Math.floor(ty / this.chunkSize), 0, this.world.chunksPerSide - 1);
    return `${cx},${cy}`;
  }

  private putEntity(rec: EcoEntityRecord): void {
    const prev = this.entities.get(rec.id);
    if (prev) {
      const oldKey = this.getChunkKey(prev.tileX, prev.tileY);
      this.chunkIndex.get(oldKey)?.delete(rec.id);
    }
    this.entities.set(rec.id, rec);
    const key = this.getChunkKey(rec.tileX, rec.tileY);
    let set = this.chunkIndex.get(key);
    if (!set) {
      set = new Set<string>();
      this.chunkIndex.set(key, set);
    }
    set.add(rec.id);
  }

  private deleteEntity(id: string): void {
    const rec = this.entities.get(id);
    if (!rec) return;
    const key = this.getChunkKey(rec.tileX, rec.tileY);
    this.chunkIndex.get(key)?.delete(id);
    this.entities.delete(id);
    this.dirtyVisualIds.add(id);
    this.dirtyChunkKeys.add(key);
  }

  private initMacroRegions(currentGameMin: number, saved?: EcosystemSavePayload): void {
    const savedMap = new Map<string, NonNullable<EcosystemSavePayload['macroRegions']>[number]>();
    if (saved?.macroRegions) {
      for (const r of saved.macroRegions) {
        savedMap.set(`${r.rx},${r.ry}`, r);
      }
    }

    const s = this.world.size;
    for (let ry = 0; ry < REGIONS_PER_SIDE; ry++) {
      for (let rx = 0; rx < REGIONS_PER_SIDE; rx++) {
        // Sample 8x8 points inside the 64x64 macro region
        let landCount = 0;
        let vegSum = 0;
        let moistSum = 0;
        const biomeCounts = new Uint16Array(9);

        for (let sy = 4; sy < REGION_SIZE; sy += 8) {
          const gy = ry * REGION_SIZE + sy;
          for (let sx = 4; sx < REGION_SIZE; sx += 8) {
            const gx = rx * REGION_SIZE + sx;
            const idx = gy * s + gx;
            biomeCounts[this.world.biome[idx]]++;
            if (this.world.waterType[idx] === WaterType.None && (this.world.tileFlags[idx] & TileFlag.Lava) === 0) {
              landCount++;
              vegSum += this.world.vegDensity[idx] / 255;
              moistSum += this.world.moisture[idx];
            }
          }
        }

        let domBiome = BiomeId.Forest;
        let bestCount = -1;
        for (let b = 0; b < 9; b++) {
          if (biomeCounts[b] > bestCount) {
            bestCount = biomeCounts[b];
            domBiome = b as BiomeId;
          }
        }

        const landFrac = landCount / 64;
        const avgVeg = landCount > 0 ? vegSum / landCount : 0;
        const avgMoist = landCount > 0 ? moistSum / landCount : 0.2;

        const biomeTreeMult =
          domBiome === BiomeId.Forest || domBiome === BiomeId.Jungle
            ? 1.35
            : domBiome === BiomeId.FruitGrove || domBiome === BiomeId.Swamp
              ? 1.05
              : domBiome === BiomeId.Desert || domBiome === BiomeId.Volcanic
                ? 0.22
                : 0.65;

        const treeCap = Math.max(4, Math.round(landFrac * 180 * avgVeg * biomeTreeMult));
        const plantCap = Math.max(8, Math.round(landFrac * 340 * (0.35 + avgVeg * 0.65)));
        const wildCap = Math.max(2, Math.round(landFrac * 14 * (0.4 + avgMoist * 0.6)));

        const prev = savedMap.get(`${rx},${ry}`);
        this.macroRegions.push({
          rx,
          ry,
          dominantBiome: domBiome,
          treeCount: prev ? prev.tc : Math.round(treeCap * 0.88),
          treeCapacity: treeCap,
          plantCount: prev ? prev.pc : Math.round(plantCap * 0.84),
          plantCapacity: plantCap,
          moistureBias: prev ? prev.mb : 0,
          organicRichness: prev ? prev.or : clamp(0.28 + avgVeg * 0.45, 0.08, 0.92),
          wildlifeCount: prev ? prev.wc : Math.round(wildCap * 0.65),
          wildlifeCapacity: wildCap,
          grazingPressure: prev ? prev.gp : 0.15,
          birthsAccum: 0,
          migrationsAccum: 0,
          lastSimGameMin: prev ? prev.lm : currentGameMin,
        });
      }
    }
  }

  public getRegionForTile(gx: number, gy: number): EcoMacroRegion {
    const rx = clamp(Math.floor(gx / REGION_SIZE), 0, REGIONS_PER_SIDE - 1);
    const ry = clamp(Math.floor(gy / REGION_SIZE), 0, REGIONS_PER_SIDE - 1);
    return this.macroRegions[ry * REGIONS_PER_SIDE + rx];
  }

  public getWorldWildlifeCarryingCapacity(): number {
    let sum = 0;
    for (let i = 0; i < this.macroRegions.length; i++) {
      sum += this.macroRegions[i].wildlifeCapacity;
    }
    return sum;
  }

  public isTileProtectedByPlayer(gx: number, gy: number): boolean {
    if (this.farmPlotCheck?.(gx, gy)) return true;
    if (this.worldState.getPlacedTile(gx, gy)) return true;
    for (const obj of this.worldState.placedObjects.values()) {
      if (Math.abs(obj.tileX - gx) <= 2.4 && Math.abs(obj.tileY - gy) <= 2.4) {
        return true;
      }
    }
    for (const bld of this.worldState.placedBuildings.values()) {
      const def = getBuildingDef(bld.buildingId);
      const metrics = def
        ? getRotatedBuildingMetrics(def, bld.rotation)
        : { footprintW: 2, footprintH: 2 };
      if (
        gx >= bld.tileX - 1 &&
        gx <= bld.tileX + metrics.footprintW + 1 &&
        gy >= bld.tileY - 1 &&
        gy <= bld.tileY + metrics.footprintH + 1
      ) {
        return true;
      }
    }
    for (const lm of this.worldState.v72Landmarks.values()) {
      if (Math.hypot(lm.tileX - gx, lm.tileY - gy) <= lm.radius + 1.8) {
        return true;
      }
    }
    for (const ch of this.worldState.treasureChests.values()) {
      if (Math.hypot(ch.tileX - gx, ch.tileY - gy) <= 1.8) {
        return true;
      }
    }
    return false;
  }

  private canOccupyTile(gx: number, gy: number, avoidRadius: number): boolean {
    const s = this.world.size;
    if (gx < 2 || gy < 2 || gx >= s - 2 || gy >= s - 2) return false;
    const idx = gy * s + gx;
    if (this.world.waterType[idx] !== WaterType.None) return false;
    if ((this.world.tileFlags[idx] & (TileFlag.Lava | TileFlag.Path | TileFlag.MountainTrail)) !== 0) {
      return false;
    }
    if ((this.world.v6Data?.slopeMap[idx] ?? 0) > 0.34) return false;
    if (this.isTileProtectedByPlayer(gx, gy)) return false;

    const ck = this.getChunkKey(gx, gy);
    const dynamicSet = this.chunkIndex.get(ck);
    if (dynamicSet) {
      for (const id of dynamicSet) {
        const e = this.entities.get(id);
        if (!e || e.removed) continue;
        if (Math.hypot(e.tileX - (gx + 0.5), e.tileY - (gy + 0.5)) < avoidRadius) return false;
      }
    }
    const baseProps = this.baselineChunkProps.get(ck);
    if (baseProps) {
      for (let i = 0; i < baseProps.length; i++) {
        const bp = baseProps[i];
        const e = this.entities.get(bp.nodeId);
        if (e?.removed) continue;
        if (this.worldState.getNodeState(bp.nodeId)?.depleted) continue;
        if (bp.collisionRadius > 0 && Math.hypot(bp.tileX - (gx + 0.5), bp.tileY - (gy + 0.5)) < avoidRadius) {
          return false;
        }
      }
    }
    return true;
  }

  /**
   * Ensure a baseline V6 prop has a persistent EcoEntityRecord when we need to track
   * growth, decay, harvest, or damage on it.
   */
  public ensureBaselineEntity(prop: VegetationInstance, currentGameMin: number): EcoEntityRecord | null {
    const existing = this.entities.get(prop.nodeId);
    if (existing) return existing;
    if (prop.kind === 'rock' || isMineralNode(prop.resourceKind)) return null;
    if (prop.resourceKind === 'relic_pickup' || prop.resourceKind === 'stone_pickup') return null;

    if (prop.kind === 'tree') {
      const species = classifyPropToTreeSpecies(prop);
      const ns = this.worldState.getNodeState(prop.nodeId);
      const h = hashCoordsFloat(this.world.rootSeed ^ 0x55a1, Math.floor(prop.tileX), Math.floor(prop.tileY));
      // Deterministic baseline age distribution: mostly mature, some young, a few old
      const initialStage: TreeStage = ns?.isStump
        ? 'fallen'
        : h < 0.14
          ? 'young'
          : h < 0.88
            ? 'mature'
            : 'old';
      const rec: EcoEntityRecord = {
        id: prop.nodeId,
        isBaselineNode: true,
        kind: 'tree',
        speciesId: species.speciesId,
        resourceKind: prop.resourceKind,
        textureKey: prop.textureKey,
        emptyTextureKey: prop.emptyTextureKey,
        shadowKey: prop.shadowKey,
        tileX: prop.tileX,
        tileY: prop.tileY,
        elevTier: prop.elevTier,
        baseScale: prop.scale,
        flipX: prop.flipX,
        baseCollisionRadius: prop.collisionRadius,
        shadowScale: prop.shadowScale,
        maxHp: prop.maxHp,
        dropItemId: prop.dropItemId,
        seedItemId: prop.seedItemId,
        isRareNode: prop.isRareNode,
        harvestLabel: prop.harvestLabel,
        treeStage: ns?.isStump ? 'mature' : initialStage,
        isStump: Boolean(ns?.isStump),
        stumpDecay: ns?.isStump ? 0 : undefined,
        stageProgress: (h * 10) % 1,
        ageGameMin: initialStage === 'young' ? 1200 : initialStage === 'old' ? 14000 : 4800,
        health: 100,
        lastSeedGameMin: currentGameMin - h * 900,
        lastUpdateGameMin: currentGameMin,
      };
      this.putEntity(rec);
      return rec;
    }

    if (prop.kind === 'log') {
      const rec: EcoEntityRecord = {
        id: prop.nodeId,
        isBaselineNode: true,
        kind: 'log',
        speciesId: 'fallen_log',
        resourceKind: prop.resourceKind,
        textureKey: prop.textureKey,
        shadowKey: prop.shadowKey,
        tileX: prop.tileX,
        tileY: prop.tileY,
        elevTier: prop.elevTier,
        baseScale: prop.scale,
        flipX: prop.flipX,
        baseCollisionRadius: prop.collisionRadius,
        shadowScale: prop.shadowScale,
        maxHp: prop.maxHp,
        fallenDecay: 0,
        stageProgress: 0.15,
        ageGameMin: 200,
        health: 100,
        lastSeedGameMin: currentGameMin,
        lastUpdateGameMin: currentGameMin,
      };
      this.putEntity(rec);
      return rec;
    }

    if (isHarvestableWildFlora(prop)) {
      const species = classifyPropToPlantSpecies(prop);
      const ns = this.worldState.getNodeState(prop.nodeId);
      const h = hashCoordsFloat(this.world.rootSeed ^ 0x993b, Math.floor(prop.tileX), Math.floor(prop.tileY));
      const isHarvested = Boolean(ns?.harvestedAtGameMin !== undefined);
      const isFlower = species.speciesId === 'wild_flower';
      const initialStage: PlantStage = isHarvested
        ? 'growing'
        : isFlower
          ? 'flowering'
          : species.speciesId === 'berry_bush' || species.speciesId === 'wild_fruit' || species.speciesId === 'wild_veg'
            ? 'fruiting'
            : h < 0.2
              ? 'growing'
              : 'mature';

      const rec: EcoEntityRecord = {
        id: prop.nodeId,
        isBaselineNode: true,
        kind: 'plant',
        speciesId: species.speciesId,
        resourceKind: prop.resourceKind,
        textureKey: prop.textureKey,
        emptyTextureKey: prop.emptyTextureKey,
        shadowKey: prop.shadowKey,
        tileX: prop.tileX,
        tileY: prop.tileY,
        elevTier: prop.elevTier,
        baseScale: prop.scale,
        flipX: prop.flipX,
        baseCollisionRadius: prop.collisionRadius,
        shadowScale: prop.shadowScale,
        maxHp: prop.maxHp,
        dropItemId: prop.dropItemId,
        seedItemId: prop.seedItemId,
        isRareNode: prop.isRareNode,
        harvestLabel: prop.harvestLabel,
        plantStage: initialStage,
        stageProgress: (h * 7) % 1,
        ageGameMin: 600,
        health: 100,
        lastSeedGameMin: currentGameMin - h * 500,
        lastUpdateGameMin: currentGameMin,
      };
      this.putEntity(rec);
      return rec;
    }

    return null;
  }

  /**
   * Called by ChunkManager when loading or streaming a chunk `(cx, cy)`.
   * Merges deterministic baseline V6 props with EcosystemManager's active lifecycle states
   * and dynamic entities, fast-forwarding unloaded entities cleanly with zero duplicates.
   */
  public getMergedChunkProps(
    cx: number,
    cy: number,
    baselineProps: VegetationInstance[],
    currentGameMin: number,
    season?: SeasonSnapshot,
    weather?: WeatherAtmosphere
  ): VegetationInstance[] {
    const ck = `${cx},${cy}`;
    this.baselineChunkProps.set(ck, baselineProps);

    // Build merged prop list in one pass without duplicating any baseline nodeId
    const seenIds = new Set<string>();
    const merged: VegetationInstance[] = [];

    for (let i = 0; i < baselineProps.length; i++) {
      const bp = baselineProps[i];
      seenIds.add(bp.nodeId);

      // Minerals/rocks are strictly non-renewable once depleted
      if (isMineralNode(bp.resourceKind)) {
        merged.push(bp);
        continue;
      }

      const tracked = this.entities.get(bp.nodeId);
      if (tracked) {
        if (currentGameMin > tracked.lastUpdateGameMin + 8) {
          this.stepSingleEntity(tracked, currentGameMin, season, weather, false);
        }
        if (tracked.removed) continue;
        merged.push(this.recordToVegetationInstance(tracked, bp.id));
      } else {
        merged.push(bp);
      }
    }

    // Add any dynamic entities (seedlings, fallen trees, succession plants) in this chunk
    const chunkIds = this.chunkIndex.get(ck);
    if (chunkIds) {
      let dynIdx = 900000;
      for (const id of chunkIds) {
        if (seenIds.has(id)) continue;
        const rec = this.entities.get(id);
        if (!rec || rec.removed) continue;
        if (currentGameMin > rec.lastUpdateGameMin + 8) {
          this.stepSingleEntity(rec, currentGameMin, season, weather, false);
        }
        if (rec.removed) continue;
        merged.push(this.recordToVegetationInstance(rec, dynIdx++));
      }
    }

    return merged;
  }

  public releaseBaselineChunkCache(cx: number, cy: number): void {
    this.baselineChunkProps.delete(`${cx},${cy}`);
  }

  private recordToVegetationInstance(rec: EcoEntityRecord, numericId: number): VegetationInstance {
    const vis = this.resolveEntityVisual(rec);
    return {
      id: numericId,
      nodeId: rec.id,
      kind: rec.kind === 'log' || rec.treeStage === 'fallen' ? 'log' : rec.kind === 'tree' ? 'tree' : rec.resourceKind === 'berry_bush' ? 'bush' : 'plant',
      resourceKind: rec.resourceKind,
      textureKey: vis.textureKey,
      emptyTextureKey: rec.emptyTextureKey,
      shadowKey: rec.shadowKey,
      tileX: rec.tileX,
      tileY: rec.tileY,
      elevTier: rec.elevTier,
      scale: rec.baseScale * vis.scaleMult,
      flipX: rec.flipX,
      collisionRadius: vis.collisionRadius,
      shadowScale: rec.shadowScale * vis.scaleMult,
      maxHp: rec.maxHp,
      dropItemId: rec.dropItemId,
      seedItemId: rec.seedItemId,
      isRareNode: rec.isRareNode,
      harvestLabel: rec.harvestLabel,
    };
  }

  public resolvePropVisualState(
    prop: VegetationInstance,
    season?: SeasonSnapshot
  ): RuntimePropVisualState {
    const tracked = this.entities.get(prop.nodeId);
    if (!tracked) {
      // Unmodified baseline node: preserve full V6 mature behavior + seasonal look
      return {
        prop,
        stageLabel: prop.kind === 'tree' ? 'Mature' : prop.kind === 'log' ? 'Fallen Log' : 'Mature',
        isWalkable: prop.collisionRadius <= 0,
        isHarvestableFlora: isHarvestableWildFlora(prop),
        scaleMult: 1,
        alpha: 1,
      };
    }

    const vis = this.resolveEntityVisual(tracked, season);
    return {
      prop: {
        ...prop,
        textureKey: vis.textureKey,
        collisionRadius: vis.collisionRadius,
        kind: tracked.kind === 'log' || tracked.treeStage === 'fallen' ? 'log' : prop.kind,
      },
      stageLabel: vis.stageLabel,
      isWalkable: vis.collisionRadius <= 0,
      isHarvestableFlora: vis.isHarvestable,
      scaleMult: vis.scaleMult,
      tintHex: vis.tintHex,
      alpha: vis.alpha,
    };
  }

  private resolveEntityVisual(
    rec: EcoEntityRecord,
    _season?: SeasonSnapshot
  ): {
    textureKey: string;
    scaleMult: number;
    collisionRadius: number;
    stageLabel: string;
    isHarvestable: boolean;
    tintHex?: number;
    alpha: number;
  } {
    if (rec.isStump) {
      const sd = rec.stumpDecay ?? 0;
      return {
        textureKey: `eco_stump_decay_${sd}`,
        scaleMult: 1,
        collisionRadius: 0.28,
        stageLabel: sd === 0 ? 'Fresh Stump' : sd === 1 ? 'Mossy Stump' : 'Decaying Stump',
        isHarvestable: false,
        alpha: sd === 2 ? 0.92 : 1,
      };
    }

    if (rec.kind === 'log' || rec.treeStage === 'fallen') {
      const fd = rec.fallenDecay ?? 0;
      return {
        textureKey: `eco_log_decay_${fd}`,
        scaleMult: fd === 3 ? 0.9 : 1,
        collisionRadius: fd === 3 ? 0 : 0.34,
        stageLabel:
          fd === 0
            ? 'Fallen Log'
            : fd === 1
              ? 'Weathered Log'
              : fd === 2
                ? 'Rotting Log'
                : 'Humus Mound',
        isHarvestable: fd <= 2,
        alpha: fd === 3 ? 0.85 : 1,
      };
    }

    if (rec.kind === 'tree') {
      const species = TREE_SPECIES_CATALOG[rec.speciesId] ?? TREE_SPECIES_CATALOG.normal_green;
      const fam =
        species.styleFamily === 'pine'
          ? 'pine'
          : species.styleFamily === 'palm'
            ? 'palm'
            : species.styleFamily === 'arid' || species.styleFamily === 'volcanic'
              ? 'arid'
              : 'deciduous';
      const st = rec.treeStage ?? 'mature';

      if (st === 'seed') {
        return {
          textureKey: 'eco_tree_seed',
          scaleMult: 0.95,
          collisionRadius: 0,
          stageLabel: 'Seed',
          isHarvestable: false,
          alpha: 1,
        };
      }
      if (st === 'sprout') {
        return {
          textureKey: 'eco_tree_sprout',
          scaleMult: 1.0,
          collisionRadius: 0,
          stageLabel: 'Sprout',
          isHarvestable: false,
          alpha: 1,
        };
      }
      if (st === 'sapling') {
        return {
          textureKey: `eco_sapling_${fam}`,
          scaleMult: 0.95,
          collisionRadius: 0.14,
          stageLabel: 'Sapling',
          isHarvestable: false,
          alpha: 1,
        };
      }
      if (st === 'young') {
        return {
          textureKey: `eco_young_${fam}`,
          scaleMult: 1.0,
          collisionRadius: 0.24,
          stageLabel: 'Young Tree',
          isHarvestable: false,
          alpha: 1,
        };
      }
      if (st === 'dead') {
        const deadKey = fam === 'pine' ? 'eco_dead_pine' : fam === 'palm' ? 'eco_dead_palm' : 'eco_dead_deciduous';
        return {
          textureKey: deadKey,
          scaleMult: 1.0,
          collisionRadius: Math.max(0.28, rec.baseCollisionRadius),
          stageLabel: 'Dead Tree',
          isHarvestable: false,
          alpha: 0.96,
        };
      }
      if (st === 'old') {
        return {
          textureKey: rec.textureKey,
          scaleMult: 1.08,
          collisionRadius: Math.max(0.32, rec.baseCollisionRadius),
          stageLabel: 'Old Tree',
          isHarvestable: true,
          tintHex: 0xdccda8,
          alpha: 1,
        };
      }
      return {
        textureKey: rec.textureKey,
        scaleMult: 1.0,
        collisionRadius: rec.baseCollisionRadius,
        stageLabel: 'Mature Tree',
        isHarvestable: true,
        alpha: 1,
      };
    }

    // Plant lifecycle visuals
    const ps = rec.plantStage ?? 'mature';
    const isBush =
      rec.speciesId === 'berry_bush' ||
      rec.speciesId === 'wild_fruit' ||
      rec.speciesId === 'hardy_shrub';

    if (ps === 'seed') {
      return {
        textureKey: 'eco_plant_seed',
        scaleMult: 0.9,
        collisionRadius: 0,
        stageLabel: 'Seed',
        isHarvestable: false,
        alpha: 1,
      };
    }
    if (ps === 'sprout') {
      return {
        textureKey: 'eco_plant_sprout',
        scaleMult: 0.95,
        collisionRadius: 0,
        stageLabel: 'Sprout',
        isHarvestable: false,
        alpha: 1,
      };
    }
    if (ps === 'small') {
      return {
        textureKey: isBush ? 'eco_plant_small_bush' : 'eco_plant_small_leaf',
        scaleMult: 0.95,
        collisionRadius: 0,
        stageLabel: 'Small Plant',
        isHarvestable: false,
        alpha: 1,
      };
    }
    if (ps === 'growing') {
      return {
        textureKey: rec.emptyTextureKey ?? (isBush ? 'eco_plant_small_bush' : rec.textureKey),
        scaleMult: rec.emptyTextureKey ? 0.85 : 0.72,
        collisionRadius: isBush ? 0.18 : 0,
        stageLabel: 'Growing',
        isHarvestable: false,
        alpha: 1,
      };
    }
    if (ps === 'flowering') {
      return {
        textureKey: isBush ? 'eco_plant_flowering_bush' : 'eco_plant_flowering_leaf',
        scaleMult: 1.0,
        collisionRadius: rec.baseCollisionRadius,
        stageLabel: 'Flowering',
        isHarvestable: rec.speciesId === 'wild_flower' || rec.speciesId === 'herb',
        alpha: 1,
      };
    }
    if (ps === 'withered') {
      return {
        textureKey: rec.dormant ? (rec.emptyTextureKey ?? 'eco_plant_withered') : 'eco_plant_withered',
        scaleMult: 0.92,
        collisionRadius: isBush ? 0.2 : 0,
        stageLabel: rec.dormant ? 'Winter Dormant' : 'Withered',
        isHarvestable: false,
        tintHex: 0xb8a384,
        alpha: 0.92,
      };
    }
    if (ps === 'dead') {
      return {
        textureKey: 'eco_plant_dead',
        scaleMult: 0.88,
        collisionRadius: 0,
        stageLabel: 'Dead Plant',
        isHarvestable: false,
        alpha: 0.86,
      };
    }
    if (ps === 'fruiting') {
      return {
        textureKey: rec.textureKey,
        scaleMult: 1.02,
        collisionRadius: rec.baseCollisionRadius,
        stageLabel: 'Fruiting',
        isHarvestable: true,
        alpha: 1,
      };
    }

    return {
      textureKey: rec.emptyTextureKey && (rec.speciesId === 'berry_bush' || rec.speciesId === 'wild_fruit')
        ? rec.emptyTextureKey
        : rec.textureKey,
      scaleMult: 1.0,
      collisionRadius: rec.baseCollisionRadius,
      stageLabel: 'Mature',
      isHarvestable: rec.speciesId !== 'berry_bush' && rec.speciesId !== 'wild_fruit',
      alpha: 1,
    };
  }

  /**
   * Called when player chops down a standing tree or fallen log.
   */
  public notifyTreeChopped(prop: VegetationInstance, currentGameMin: number): { extraSeedItem?: string } {
    const species = classifyPropToTreeSpecies(prop);
    const gx = Math.floor(prop.tileX);
    const gy = Math.floor(prop.tileY);

    if (prop.kind === 'log') {
      const rec = this.ensureBaselineEntity(prop, currentGameMin);
      if (rec) {
        rec.removed = true;
        this.dirtyVisualIds.add(rec.id);
      }
      this.soil.addOrganicMatter(gx, gy, 0.04, 0.03, currentGameMin);
      return {};
    }

    const rec = this.ensureBaselineEntity(prop, currentGameMin);
    if (rec) {
      rec.isStump = true;
      rec.stumpDecay = 0;
      rec.stageProgress = 0;
      rec.lastUpdateGameMin = currentGameMin;
      this.dirtyVisualIds.add(rec.id);
    }

    // Small sawdust organic touch & regional tree count update
    this.soil.addOrganicMatter(gx, gy, 0.03, 0.02, currentGameMin);
    const region = this.getRegionForTile(gx, gy);
    region.treeCount = Math.max(0, region.treeCount - 1);

    // 45% chance a mature/old felled tree sheds a seed item
    const extraSeedItem =
      (rec?.treeStage === 'mature' || rec?.treeStage === 'old' || !rec) && Math.random() < 0.45
        ? species.seedItemId
        : undefined;

    return { extraSeedItem };
  }

  /**
   * Called when player mines any stone/ore/mineral node — strictly permanent depletion!
   */
  public notifyMineralMined(prop: VegetationInstance): void {
    // Mineral rocks never enter EcosystemManager regeneration loops
    this.dirtyVisualIds.add(prop.nodeId);
  }

  /**
   * Called when player harvests a wild plant / bush / fruit tree.
   */
  public notifyFloraHarvested(
    prop: VegetationInstance,
    currentGameMin: number
  ): { permanentRemoved: boolean } {
    const gx = Math.floor(prop.tileX);
    const gy = Math.floor(prop.tileY);

    if (prop.kind === 'tree') {
      // Fruit/banana/coconut trees stay mature, just enter seasonal fruit recharge
      this.soil.consumeNutrients(gx, gy, 0.015, currentGameMin);
      return { permanentRemoved: false };
    }

    const rec = this.ensureBaselineEntity(prop, currentGameMin);
    if (!rec) return { permanentRemoved: false };

    const species = PLANT_SPECIES_CATALOG[rec.speciesId] ?? PLANT_SPECIES_CATALOG.fiber;
    this.soil.consumeNutrients(gx, gy, 0.02, currentGameMin);

    if (!species.regrowsAfterHarvest) {
      // Single-harvest wild vegetables: consumed on harvest, root residue adds small organic matter
      rec.removed = true;
      this.soil.addOrganicMatter(gx, gy, 0.03, 0.015, currentGameMin);
      this.dirtyVisualIds.add(rec.id);
      if (!rec.isBaselineNode) {
        this.deleteEntity(rec.id);
      }
      return { permanentRemoved: true };
    }

    // Perennial / regrowing bush or grass: drops back to growing stage
    rec.plantStage = 'growing';
    rec.stageProgress = 0.2;
    rec.lastUpdateGameMin = currentGameMin;
    this.dirtyVisualIds.add(rec.id);
    return { permanentRemoved: false };
  }

  public consumeDirtyVisualIds(): string[] {
    if (this.dirtyVisualIds.size === 0) return [];
    const list = Array.from(this.dirtyVisualIds);
    this.dirtyVisualIds.clear();
    return list;
  }

  public consumeDirtyChunkKeys(): string[] {
    if (this.dirtyChunkKeys.size === 0) return [];
    const list = Array.from(this.dirtyChunkKeys);
    this.dirtyChunkKeys.clear();
    return list;
  }

  /**
   * Main per-frame update called from EightScene.
   * Budgeted for mobile browsers: advances loaded chunk entities incrementally and steps 2 macro regions.
   */
  public update(
    dtSec: number,
    dtGameMin: number,
    currentGameMin: number,
    loadedChunkKeys: Iterable<string>,
    season: SeasonSnapshot,
    weather: WeatherAtmosphere
  ): void {
    const t0 = performance.now();

    // 1. Update 2 distant macro-regions per frame so all 256 cycle continuously
    for (let r = 0; r < 2; r++) {
      this.stepMacroRegion(this.macroRegions[this.macroCursor], currentGameMin, season, weather);
      this.macroCursor = (this.macroCursor + 1) % this.macroRegions.length;
    }

    this.loadedSimAccumulatorMin += dtGameMin;

    // 2. Periodically step detailed lifecycle inside loaded chunks (every ~1.5 game-min or ~0.5s real time)
    if (this.loadedSimAccumulatorMin >= 1.2 || dtSec === 0) {
      const stepMin = Math.max(dtGameMin, this.loadedSimAccumulatorMin);
      this.loadedSimAccumulatorMin = 0;

      for (const ck of loadedChunkKeys) {
        const [cxStr, cyStr] = ck.split(',');
        const cx = Number.parseInt(cxStr, 10);
        const cy = Number.parseInt(cyStr, 10);

        // Weather soak/dryness pulse on loaded chunk soil
        this.soil.applyRegionalWeatherPulse(
          cx,
          cy,
          this.chunkSize,
          weather.rainIntensity,
          weather.effectiveWeather === 'sunny' && season.season === 'summer',
          stepMin,
          currentGameMin
        );

        // Advance active tracked entities in this loaded chunk
        const ids = this.chunkIndex.get(ck);
        if (ids && ids.size > 0) {
          let budget = 18;
          for (const id of ids) {
            const rec = this.entities.get(id);
            if (!rec || rec.removed) continue;
            if (currentGameMin - rec.lastUpdateGameMin < 1.0) continue;
            this.stepSingleEntity(rec, currentGameMin, season, weather, true);
            if (--budget <= 0) break;
          }
        }

        // Seed 1-2 baseline flora/trees lazily per loaded chunk tick for slow natural evolution & succession
        this.sampleLoadedChunkNaturalProcesses(cx, cy, ck, currentGameMin, season, weather);
      }
    }

    this.lastSimGameMin = currentGameMin;
    const elapsed = performance.now() - t0;
    this.lastTickMs = elapsed;
    this.avgTickMs = this.avgTickMs === 0 ? elapsed : this.avgTickMs * 0.9 + elapsed * 0.1;
  }

  /**
   * Fast-forward ecosystem when sleeping overnight or advancing clock rapidly.
   */
  public advanceElapsedGameMin(
    elapsedGameMin: number,
    currentGameMin: number,
    loadedChunkKeys: Iterable<string>,
    season: SeasonSnapshot,
    weather: WeatherAtmosphere
  ): void {
    if (elapsedGameMin <= 0) return;

    // Update all 256 macro regions across elapsed time
    for (let i = 0; i < this.macroRegions.length; i++) {
      this.stepMacroRegion(this.macroRegions[i], currentGameMin, season, weather);
    }

    // Apply rainfall/heat to loaded chunks and fast-forward all tracked entities in loaded chunks
    for (const ck of loadedChunkKeys) {
      const [cxStr, cyStr] = ck.split(',');
      const cx = Number.parseInt(cxStr, 10);
      const cy = Number.parseInt(cyStr, 10);
      this.soil.applyRegionalWeatherPulse(
        cx,
        cy,
        this.chunkSize,
        weather.rainIntensity,
        weather.effectiveWeather === 'sunny' && season.season === 'summer',
        elapsedGameMin,
        currentGameMin
      );
      const ids = this.chunkIndex.get(ck);
      if (!ids) continue;
      for (const id of Array.from(ids)) {
        const rec = this.entities.get(id);
        if (!rec || rec.removed) continue;
        this.stepSingleEntity(rec, currentGameMin, season, weather, true);
      }
    }

    this.lastSimGameMin = currentGameMin;
  }

  private sampleLoadedChunkNaturalProcesses(
    cx: number,
    cy: number,
    ck: string,
    currentGameMin: number,
    season: SeasonSnapshot,
    weather: WeatherAtmosphere
  ): void {
    const baseProps = this.baselineChunkProps.get(ck);
    if (!baseProps || baseProps.length === 0) return;

    // Pick 2 deterministic-random props per chunk check to activate lifecycle or attempt dispersal
    const seed = ((cx * 73856093) ^ (cy * 19349663) ^ Math.floor(currentGameMin * 3)) >>> 0;
    const count = Math.min(2, baseProps.length);
    for (let i = 0; i < count; i++) {
      const idx = (seed + i * 17) % baseProps.length;
      const bp = baseProps[idx];
      if (isMineralNode(bp.resourceKind)) continue;
      const rec = this.ensureBaselineEntity(bp, currentGameMin);
      if (rec && !rec.removed) {
        this.stepSingleEntity(rec, currentGameMin, season, weather, true);
      }
    }

    // Occasional natural clearing succession onto open fertile land (never near player builds/farms)
    if (this.getDynamicEntityCount() < MAX_DYNAMIC_ENTITIES && (seed & 15) === 0) {
      const gx = cx * this.chunkSize + (seed % this.chunkSize);
      const gy = cy * this.chunkSize + ((seed >> 5) % this.chunkSize);
      this.trySuccessionSprout(gx, gy, currentGameMin, season, weather);
    }
  }

  private trySuccessionSprout(
    gx: number,
    gy: number,
    currentGameMin: number,
    season: SeasonSnapshot,
    weather: WeatherAtmosphere
  ): void {
    if (season.season === 'winter') return;
    if (!this.canOccupyTile(gx, gy, 1.5)) return;

    const soil = this.soil.sampleSoil(gx, gy, currentGameMin, season, weather);
    if (soil.fertility < 0.22 || soil.moisture < 0.18) return;

    const idx = gy * this.world.size + gx;
    const biome = this.world.biome[idx] as BiomeId;
    if (biome === BiomeId.Volcanic || biome === BiomeId.SnowyMountains) return;

    const h = hashCoordsFloat(this.world.rootSeed ^ Math.floor(currentGameMin), gx, gy);
    if (h < 0.22 && soil.organicMatter > 0.42 && biome !== BiomeId.Desert) {
      // Succession tree seedling!
      const species = pickTreeSpeciesForBiome(biome, soil.moisture, (h * 4.3) % 1);
      this.spawnDynamicTreeSeed(gx + 0.5, gy + 0.5, species, currentGameMin);
    } else if (h < 0.72) {
      // Pioneer wild grass / flower / herb succession
      const plantSp =
        h < 0.42
          ? PLANT_SPECIES_CATALOG.fiber
          : h < 0.58 && biome !== BiomeId.Desert
            ? PLANT_SPECIES_CATALOG.wild_flower
            : PLANT_SPECIES_CATALOG.herb;
      this.spawnDynamicPlantSeed(gx + 0.5, gy + 0.5, plantSp.speciesId, currentGameMin);
    }
  }

  public stepSingleEntity(
    rec: EcoEntityRecord,
    currentGameMin: number,
    season?: SeasonSnapshot,
    weather?: WeatherAtmosphere,
    allowDispersal = true
  ): void {
    const dtMin = Math.max(0, currentGameMin - rec.lastUpdateGameMin);
    if (dtMin <= 0) return;
    rec.lastUpdateGameMin = currentGameMin;
    rec.ageGameMin += dtMin;

    const gx = Math.floor(rec.tileX);
    const gy = Math.floor(rec.tileY);
    const soil = this.soil.sampleSoil(gx, gy, currentGameMin, season, weather);

    // --- 1. Stump decay ---
    if (rec.isStump) {
      const moistBoost = 0.65 + soil.moisture * 0.8 + (soil.temperatureC > 12 ? 0.3 : 0);
      rec.stageProgress += (dtMin / 1600) * moistBoost;
      if (rec.stageProgress >= 1) {
        rec.stageProgress -= 1;
        const cur = rec.stumpDecay ?? 0;
        if (cur < 2) {
          rec.stumpDecay = (cur + 1) as StumpDecayStage;
          this.soil.addOrganicMatter(gx, gy, 0.08, 0.05, currentGameMin);
          this.dirtyVisualIds.add(rec.id);
        } else {
          // Completely decomposed stump enriches soil humus and frees tile!
          rec.removed = true;
          this.soil.addOrganicMatter(gx, gy, 0.14, 0.1, currentGameMin);
          this.dirtyVisualIds.add(rec.id);
          if (!rec.isBaselineNode) this.deleteEntity(rec.id);
        }
      }
      return;
    }

    // --- 2. Fallen log decay ---
    if (rec.kind === 'log' || rec.treeStage === 'fallen') {
      const moistBoost = 0.6 + soil.moisture * 0.9 + (soil.temperatureC > 14 ? 0.3 : 0);
      rec.stageProgress += (dtMin / 2400) * moistBoost;
      if (rec.stageProgress >= 1) {
        rec.stageProgress -= 1;
        const cur = rec.fallenDecay ?? 0;
        if (cur < 3) {
          rec.fallenDecay = (cur + 1) as FallenDecayStage;
          this.soil.addOrganicMatter(gx, gy, 0.1, 0.07, currentGameMin);
          this.dirtyVisualIds.add(rec.id);
        } else {
          rec.removed = true;
          this.soil.addOrganicMatter(gx, gy, 0.16, 0.12, currentGameMin);
          this.dirtyVisualIds.add(rec.id);
          if (!rec.isBaselineNode) this.deleteEntity(rec.id);
        }
      }
      return;
    }

    // --- 3. Tree lifecycle ---
    if (rec.kind === 'tree') {
      const species = TREE_SPECIES_CATALOG[rec.speciesId] ?? TREE_SPECIES_CATALOG.normal_green;
      const suit = this.soil.evaluateTreeSuitability(soil, species, season);
      const st = rec.treeStage ?? 'mature';

      // Storm hazard can fell old or dead trees occasionally
      if (
        weather?.isStorm &&
        (st === 'dead' || st === 'old') &&
        dtMin > 5 &&
        hashCoordsFloat(Math.floor(currentGameMin), gx, gy) < (st === 'dead' ? 0.06 : 0.012)
      ) {
        rec.treeStage = 'fallen';
        rec.fallenDecay = 0;
        rec.stageProgress = 0;
        this.dirtyVisualIds.add(rec.id);
        this.soil.addOrganicMatter(gx, gy, 0.05, 0.03, currentGameMin);
        return;
      }

      if (st === 'dead') {
        rec.stageProgress += dtMin / species.stageDurationsMin.dead;
        if (rec.stageProgress >= 1) {
          rec.treeStage = 'fallen';
          rec.fallenDecay = 0;
          rec.stageProgress = 0;
          this.dirtyVisualIds.add(rec.id);
        }
        return;
      }

      // Crowding slowdown when too many trees are tightly packed around young stages
      let crowdingMult = 1.0;
      if (st === 'seed' || st === 'sprout' || st === 'sapling') {
        const nearbyTrees = this.countNearbyTrees(rec.tileX, rec.tileY, species.crowdingRadius, rec.id);
        if (nearbyTrees >= 2) crowdingMult = 0.4;
      }

      const dur = species.stageDurationsMin[st];
      const deltaProgress = (dtMin / Math.max(60, dur)) * suit.score * crowdingMult * species.growthSpeedMult;
      rec.stageProgress += deltaProgress;

      // Growing trees consume small amount of soil nutrients & water
      if (st === 'sprout' || st === 'sapling' || st === 'young') {
        this.soil.consumeNutrients(gx, gy, dtMin * 0.000018, currentGameMin);
      }

      if (rec.stageProgress >= 1) {
        rec.stageProgress = 0;
        const order: TreeStage[] = ['seed', 'sprout', 'sapling', 'young', 'mature', 'old', 'dead', 'fallen'];
        const curIdx = order.indexOf(st);
        if (curIdx >= 0 && curIdx < order.length - 1) {
          const nextStage = order[curIdx + 1];
          rec.treeStage = nextStage;
          if (nextStage === 'fallen') {
            rec.fallenDecay = 0;
          }
          if (nextStage === 'dead') {
            const region = this.getRegionForTile(gx, gy);
            region.treeCount = Math.max(0, region.treeCount - 1);
          }
          this.dirtyVisualIds.add(rec.id);
        }
      }

      // Tree seed dispersal while mature or old during fruiting season
      if (
        allowDispersal &&
        (rec.treeStage === 'mature' || rec.treeStage === 'old') &&
        (!season || species.fruitingSeasons.includes(season.season)) &&
        currentGameMin - rec.lastSeedGameMin >= species.seedIntervalGameMin &&
        this.getDynamicEntityCount() < MAX_DYNAMIC_ENTITIES
      ) {
        rec.lastSeedGameMin = currentGameMin;
        if (suit.score > 0.6) {
          this.tryDisperseTreeSeed(rec, species, currentGameMin);
        }
      }
      return;
    }

    // --- 4. Plant lifecycle ---
    if (rec.kind === 'plant') {
      const species = PLANT_SPECIES_CATALOG[rec.speciesId] ?? PLANT_SPECIES_CATALOG.fiber;
      const suit = this.soil.evaluatePlantSuitability(soil, species, season);
      const ps = rec.plantStage ?? 'mature';

      // Winter seasonal response
      if (season?.season === 'winter') {
        if (species.winterBehavior === 'die' && ps !== 'seed' && ps !== 'dead') {
          rec.plantStage = 'dead';
          rec.stageProgress = 0;
          this.dirtyVisualIds.add(rec.id);
          return;
        }
        if (species.winterBehavior === 'dormant' && ps !== 'seed' && ps !== 'withered' && ps !== 'dead') {
          rec.dormant = true;
          rec.plantStage = 'withered';
          rec.stageProgress = 0;
          this.dirtyVisualIds.add(rec.id);
          return;
        }
      } else if (rec.dormant && season?.season === 'spring') {
        // Perennial wakes up in Spring!
        rec.dormant = false;
        rec.plantStage = 'sprout';
        rec.stageProgress = 0.25;
        this.dirtyVisualIds.add(rec.id);
        return;
      }

      if (ps === 'dead') {
        rec.stageProgress += dtMin / 500;
        if (rec.stageProgress >= 1) {
          rec.removed = true;
          this.soil.addOrganicMatter(gx, gy, 0.05, 0.03, currentGameMin);
          this.dirtyVisualIds.add(rec.id);
          if (!rec.isBaselineNode) this.deleteEntity(rec.id);
        }
        return;
      }

      if (ps === 'withered') {
        if (!rec.dormant) {
          rec.stageProgress += dtMin / species.stageDurationsMin.withered;
          if (rec.stageProgress >= 1) {
            rec.plantStage = species.biologyType === 'annual' ? 'dead' : 'sprout';
            rec.stageProgress = 0;
            this.dirtyVisualIds.add(rec.id);
          }
        }
        return;
      }

      // Storm damage on delicate sprouts or blooms
      if (
        weather?.isStorm &&
        (ps === 'sprout' || ps === 'flowering') &&
        dtMin > 5 &&
        hashCoordsFloat(Math.floor(currentGameMin), gx, gy) < 0.05
      ) {
        rec.health = Math.max(20, rec.health - 22);
        if (rec.health <= 25) {
          rec.plantStage = 'withered';
          rec.stageProgress = 0;
          this.dirtyVisualIds.add(rec.id);
          return;
        }
      }

      const stageDur = species.stageDurationsMin[ps as keyof typeof species.stageDurationsMin] ?? 400;
      rec.stageProgress += (dtMin / Math.max(40, stageDur)) * suit.score;

      if (rec.stageProgress >= 1) {
        rec.stageProgress = 0;
        let next: PlantStage = ps;
        if (ps === 'seed') next = 'sprout';
        else if (ps === 'sprout') next = 'small';
        else if (ps === 'small') next = 'growing';
        else if (ps === 'growing') next = 'mature';
        else if (ps === 'mature') {
          next =
            !season || species.floweringSeasons.includes(season.season)
              ? 'flowering'
              : !season || species.fruitingSeasons.includes(season.season)
                ? 'fruiting'
                : 'mature';
        } else if (ps === 'flowering') {
          next = 'fruiting';
        } else if (ps === 'fruiting') {
          // Drop seed at end of fruiting
          if (allowDispersal && this.getDynamicEntityCount() < MAX_DYNAMIC_ENTITIES && Math.random() < species.seedDispersalChance) {
            this.tryDispersePlantSeed(rec, species, currentGameMin);
          }
          next = species.biologyType === 'annual' ? 'withered' : 'mature';
        }

        if (next !== ps) {
          rec.plantStage = next;
          this.dirtyVisualIds.add(rec.id);
        }
      }
    }
  }

  private countNearbyTrees(tx: number, ty: number, radius: number, excludeId?: string): number {
    let count = 0;
    const ck = this.getChunkKey(tx, ty);
    const base = this.baselineChunkProps.get(ck);
    if (base) {
      for (let i = 0; i < base.length; i++) {
        const bp = base[i];
        if (bp.kind !== 'tree' || bp.nodeId === excludeId) continue;
        const ov = this.entities.get(bp.nodeId);
        if (ov?.removed || ov?.isStump || ov?.treeStage === 'fallen') continue;
        if (Math.hypot(bp.tileX - tx, bp.tileY - ty) <= radius) count++;
      }
    }
    const ids = this.chunkIndex.get(ck);
    if (ids) {
      for (const id of ids) {
        if (id === excludeId) continue;
        const e = this.entities.get(id);
        if (!e || e.removed || e.kind !== 'tree' || e.isStump || e.treeStage === 'fallen') continue;
        if (Math.hypot(e.tileX - tx, e.tileY - ty) <= radius) count++;
      }
    }
    return count;
  }

  private tryDisperseTreeSeed(
    parent: EcoEntityRecord,
    species: TreeSpeciesProfile,
    currentGameMin: number
  ): void {
    const r =
      species.seedDispersalMethod === 'wind'
        ? 2.8 + Math.random() * species.seedDispersalRadius
        : 2.0 + Math.random() * (species.seedDispersalRadius * 0.7);
    const ang = Math.random() * Math.PI * 2;
    const gx = Math.floor(parent.tileX + Math.cos(ang) * r);
    const gy = Math.floor(parent.tileY + Math.sin(ang) * r);

    if (!this.canOccupyTile(gx, gy, species.crowdingRadius * 0.85)) return;
    if (this.countNearbyTrees(gx + 0.5, gy + 0.5, species.crowdingRadius) >= 2) return;

    this.spawnDynamicTreeSeed(gx + 0.5, gy + 0.5, species, currentGameMin);
  }

  private spawnDynamicTreeSeed(
    tx: number,
    ty: number,
    species: TreeSpeciesProfile,
    currentGameMin: number
  ): EcoEntityRecord | null {
    const gx = Math.floor(tx);
    const gy = Math.floor(ty);
    const s = this.world.size;
    if (gx < 2 || gy < 2 || gx >= s - 2 || gy >= s - 2) return null;
    const elevTier = this.world.elevTier[gy * s + gx];
    const id = `eco_${this.dynamicSeq++}`;
    const prefix = getTreeTexturePrefix(species.speciesId);
    const textureKey =
      species.speciesId === 'apple_tree'
        ? 'tree_apple_0'
        : species.speciesId === 'banana_tree'
          ? 'tree_banana_ready'
          : species.speciesId === 'coconut_palm'
            ? 'tree_coconut_ready'
            : `tree_${prefix}_0`;

    const rec: EcoEntityRecord = {
      id,
      isBaselineNode: false,
      kind: 'tree',
      speciesId: species.speciesId,
      resourceKind:
        species.speciesId === 'apple_tree'
          ? 'fruit_tree'
          : species.speciesId === 'banana_tree'
            ? 'banana_tree'
            : species.speciesId === 'coconut_palm'
              ? 'coconut_palm'
              : 'tree',
      textureKey,
      emptyTextureKey:
        species.speciesId === 'apple_tree'
          ? 'tree_normal_green_0'
          : species.speciesId === 'banana_tree'
            ? 'tree_banana_empty'
            : species.speciesId === 'coconut_palm'
              ? 'tree_coconut_empty'
              : undefined,
      shadowKey: 'shadow_tree',
      tileX: tx,
      tileY: ty,
      elevTier,
      baseScale: species.maxScale,
      flipX: Math.random() < 0.5,
      baseCollisionRadius: 0.36,
      shadowScale: 1.0,
      maxHp: 4,
      treeStage: 'seed',
      stageProgress: 0,
      ageGameMin: 0,
      health: 100,
      lastSeedGameMin: currentGameMin,
      lastUpdateGameMin: currentGameMin,
    };

    this.putEntity(rec);
    this.dirtyChunkKeys.add(this.getChunkKey(tx, ty));
    this.getRegionForTile(gx, gy).treeCount += 1;
    return rec;
  }

  private tryDispersePlantSeed(
    parent: EcoEntityRecord,
    species: (typeof PLANT_SPECIES_CATALOG)[string],
    currentGameMin: number
  ): void {
    const r = 1.4 + Math.random() * species.spreadRadius;
    const ang = Math.random() * Math.PI * 2;
    const gx = Math.floor(parent.tileX + Math.cos(ang) * r);
    const gy = Math.floor(parent.tileY + Math.sin(ang) * r);
    if (!this.canOccupyTile(gx, gy, species.crowdingRadius)) return;
    this.spawnDynamicPlantSeed(gx + 0.5, gy + 0.5, species.speciesId, currentGameMin);
  }

  private spawnDynamicPlantSeed(
    tx: number,
    ty: number,
    speciesId: string,
    currentGameMin: number
  ): EcoEntityRecord | null {
    const gx = Math.floor(tx);
    const gy = Math.floor(ty);
    const s = this.world.size;
    if (gx < 2 || gy < 2 || gx >= s - 2 || gy >= s - 2) return null;
    const elevTier = this.world.elevTier[gy * s + gx];
    const id = `eco_${this.dynamicSeq++}`;

    const textureMap: Record<string, { rk: EcoEntityRecord['resourceKind']; tex: string; empty?: string; drop?: string }> = {
      berry_bush: { rk: 'berry_bush', tex: 'bush_berry', empty: 'bush_green_0', drop: 'berry' },
      wild_flower: { rk: 'herb', tex: 'bush_flower', drop: 'herb' },
      fiber: { rk: 'fiber', tex: 'plant_fiber', drop: 'fiber' },
      herb: { rk: 'herb', tex: 'plant_herb', drop: 'herb' },
      mushroom: { rk: 'mushroom', tex: 'plant_mushroom', drop: 'mushroom' },
      wild_veg: { rk: 'carrot', tex: 'plant_carrot', drop: 'carrot' },
      wild_fruit: { rk: 'wild_fruit', tex: 'bush_berry', empty: 'bush_green_1', drop: 'berry' },
    };
    const info = textureMap[speciesId] ?? textureMap.fiber;

    const rec: EcoEntityRecord = {
      id,
      isBaselineNode: false,
      kind: 'plant',
      speciesId,
      resourceKind: info.rk,
      textureKey: info.tex,
      emptyTextureKey: info.empty,
      shadowKey: 'shadow_small',
      tileX: tx,
      tileY: ty,
      elevTier,
      baseScale: 1.0,
      flipX: Math.random() < 0.5,
      baseCollisionRadius: info.rk === 'berry_bush' ? 0.24 : 0,
      shadowScale: 0.72,
      dropItemId: info.drop,
      plantStage: 'seed',
      stageProgress: 0,
      ageGameMin: 0,
      health: 100,
      lastSeedGameMin: currentGameMin,
      lastUpdateGameMin: currentGameMin,
    };

    this.putEntity(rec);
    this.dirtyChunkKeys.add(this.getChunkKey(tx, ty));
    this.getRegionForTile(gx, gy).plantCount += 1;
    return rec;
  }

  /**
   * Distant 64x64 macro-region statistical simulation (Tier 3).
   */
  private stepMacroRegion(
    region: EcoMacroRegion,
    currentGameMin: number,
    season: SeasonSnapshot,
    weather: WeatherAtmosphere
  ): void {
    const dtMin = Math.max(0, currentGameMin - region.lastSimGameMin);
    if (dtMin < 15) return;
    region.lastSimGameMin = currentGameMin;

    const dayFrac = dtMin / 1440;

    // 1. Moisture & organic matter drift
    const rainDelta = (weather.rainIntensity - 0.15) * 0.08 * dayFrac;
    const heatDry = weather.effectiveWeather === 'sunny' && season.season === 'summer' ? -0.06 * dayFrac : 0;
    region.moistureBias = clamp(region.moistureBias * Math.exp(-dayFrac * 0.5) + rainDelta + heatDry, -0.25, 0.28);

    const decayGain = 0.025 * (region.treeCount / Math.max(1, region.treeCapacity)) * dayFrac;
    const floraUptake = 0.015 * dayFrac;
    region.organicRichness = clamp(region.organicRichness + decayGain - floraUptake, 0.08, 0.95);

    // 2. Seasonal plant & tree recovery toward regional carrying capacity
    const seasonVigor =
      season.season === 'spring'
        ? 1.35
        : season.season === 'summer'
          ? 1.15
          : season.season === 'autumn'
            ? 0.75
            : 0.22;

    if (region.plantCount < region.plantCapacity) {
      const regrow = Math.max(0, (region.plantCapacity - region.plantCount) * 0.12 * seasonVigor * dayFrac);
      region.plantCount = Math.min(region.plantCapacity, region.plantCount + regrow);
    }
    if (season.season === 'winter') {
      region.plantCount = Math.max(region.plantCapacity * 0.35, region.plantCount - region.plantCapacity * 0.08 * dayFrac);
    }

    if (region.treeCount < region.treeCapacity) {
      const forestRegen = Math.max(0, (region.treeCapacity - region.treeCount) * 0.045 * seasonVigor * dayFrac);
      region.treeCount = Math.min(region.treeCapacity, region.treeCount + forestRegen);
    }

    // 3. Regional wildlife carrying capacity coupled to food & organic health
    const foodRatio = clamp(region.plantCount / Math.max(1, region.plantCapacity), 0.2, 1.2);
    const targetWildlife = Math.max(1, Math.round(region.wildlifeCapacity * (0.45 + 0.55 * foodRatio)));

    if (region.wildlifeCount < targetWildlife && (season.season === 'spring' || season.season === 'summer')) {
      const birthProb = clamp(0.14 * dayFrac * foodRatio, 0, 0.5);
      if (Math.random() < birthProb) {
        region.wildlifeCount += 1;
        region.birthsAccum += 1;
        this.totalBirths += 1;
      }
    } else if (region.wildlifeCount > targetWildlife + 2) {
      // Migration pressure outward when overcrowded
      if (Math.random() < clamp(0.2 * dayFrac, 0, 0.6)) {
        region.wildlifeCount = Math.max(1, region.wildlifeCount - 1);
        region.migrationsAccum += 1;
        this.totalMigrations += 1;
        // Shift 1 animal to an adjacent under-capacity region
        const nrx = clamp(region.rx + (Math.random() < 0.5 ? -1 : 1), 0, REGIONS_PER_SIDE - 1);
        const nry = clamp(region.ry + (Math.random() < 0.5 ? -1 : 1), 0, REGIONS_PER_SIDE - 1);
        const nb = this.macroRegions[nry * REGIONS_PER_SIDE + nrx];
        if (nb.wildlifeCount < nb.wildlifeCapacity) nb.wildlifeCount += 1;
      }
    }

    region.grazingPressure = clamp(
      region.wildlifeCount / Math.max(1, region.wildlifeCapacity) * (1 / Math.max(0.3, foodRatio)),
      0.05,
      1.0
    );
  }

  // --- WildlifeEcosystemQuery implementation ---

  public findForageTarget(
    tx: number,
    ty: number,
    radius: number,
    prefersFruit: boolean
  ): { id: string; tileX: number; tileY: number; nutrition: number; seedItemId?: string; speciesId: string } | null {
    const cx = clamp(Math.floor(tx / this.chunkSize), 0, this.world.chunksPerSide - 1);
    const cy = clamp(Math.floor(ty / this.chunkSize), 0, this.world.chunksPerSide - 1);

    let best: { id: string; tileX: number; tileY: number; nutrition: number; seedItemId?: string; speciesId: string; dist: number } | null = null;

    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        const ncx = cx + dx;
        const ncy = cy + dy;
        if (ncx < 0 || ncy < 0 || ncx >= this.world.chunksPerSide || ncy >= this.world.chunksPerSide) continue;
        const ck = `${ncx},${ncy}`;
        const base = this.baselineChunkProps.get(ck);
        if (base) {
          for (let i = 0; i < base.length; i++) {
            const bp = base[i];
            if (!isHarvestableWildFlora(bp)) continue;
            const d = Math.hypot(bp.tileX - tx, bp.tileY - ty);
            if (d > radius) continue;
            const ov = this.entities.get(bp.nodeId);
            if (ov?.removed) continue;
            if (ov && (ov.plantStage === 'seed' || ov.plantStage === 'sprout' || ov.plantStage === 'dead' || ov.plantStage === 'withered')) {
              continue;
            }
            const sp = classifyPropToPlantSpecies(bp);
            if (!sp.wildlifeEdible) continue;
            if (prefersFruit && sp.speciesId !== 'berry_bush' && sp.speciesId !== 'wild_fruit' && best && best.dist < d + 3) {
              continue;
            }
            if (!best || d < best.dist) {
              best = {
                id: bp.nodeId,
                tileX: bp.tileX,
                tileY: bp.tileY,
                nutrition: sp.wildlifeNutrition,
                seedItemId: bp.seedItemId,
                speciesId: sp.speciesId,
                dist: d,
              };
            }
          }
        }
        const ids = this.chunkIndex.get(ck);
        if (ids) {
          for (const id of ids) {
            const e = this.entities.get(id);
            if (!e || e.removed || e.kind !== 'plant') continue;
            if (e.plantStage === 'seed' || e.plantStage === 'sprout' || e.plantStage === 'dead' || e.plantStage === 'withered') {
              continue;
            }
            const sp = PLANT_SPECIES_CATALOG[e.speciesId];
            if (!sp?.wildlifeEdible) continue;
            const d = Math.hypot(e.tileX - tx, e.tileY - ty);
            if (d > radius) continue;
            if (!best || d < best.dist) {
              best = {
                id: e.id,
                tileX: e.tileX,
                tileY: e.tileY,
                nutrition: sp.wildlifeNutrition,
                seedItemId: e.seedItemId,
                speciesId: sp.speciesId,
                dist: d,
              };
            }
          }
        }
      }
    }

    if (!best) return null;
    return {
      id: best.id,
      tileX: best.tileX,
      tileY: best.tileY,
      nutrition: best.nutrition,
      seedItemId: best.seedItemId,
      speciesId: best.speciesId,
    };
  }

  public findShelterTarget(
    tx: number,
    ty: number,
    radius: number,
    preferLog: boolean
  ): { id: string; tileX: number; tileY: number; kind: 'canopy' | 'log' } | null {
    const cx = clamp(Math.floor(tx / this.chunkSize), 0, this.world.chunksPerSide - 1);
    const cy = clamp(Math.floor(ty / this.chunkSize), 0, this.world.chunksPerSide - 1);
    let best: { id: string; tileX: number; tileY: number; kind: 'canopy' | 'log'; score: number } | null = null;

    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        const ncx = cx + dx;
        const ncy = cy + dy;
        if (ncx < 0 || ncy < 0 || ncx >= this.world.chunksPerSide || ncy >= this.world.chunksPerSide) continue;
        const base = this.baselineChunkProps.get(`${ncx},${ncy}`);
        if (!base) continue;
        for (let i = 0; i < base.length; i++) {
          const bp = base[i];
          if (bp.kind !== 'tree' && bp.kind !== 'log') continue;
          const ov = this.entities.get(bp.nodeId);
          if (ov?.removed || ov?.isStump || ov?.treeStage === 'seed' || ov?.treeStage === 'sprout' || ov?.treeStage === 'dead') {
            continue;
          }
          const d = Math.hypot(bp.tileX - tx, bp.tileY - ty);
          if (d > radius) continue;
          const kind: 'canopy' | 'log' = bp.kind === 'log' || ov?.treeStage === 'fallen' ? 'log' : 'canopy';
          const bonus = preferLog && kind === 'log' ? -2.5 : !preferLog && kind === 'canopy' ? -1.5 : 0;
          const score = d + bonus;
          if (!best || score < best.score) {
            best = { id: bp.nodeId, tileX: bp.tileX, tileY: bp.tileY, kind, score };
          }
        }
      }
    }

    if (!best) return null;
    return { id: best.id, tileX: best.tileX, tileY: best.tileY, kind: best.kind };
  }

  public consumeForageTarget(
    id: string,
    currentGameMin: number
  ): { nutrition: number; seedSpeciesId?: string } | null {
    let rec = this.entities.get(id);
    if (!rec) {
      // Look up baseline prop across loaded caches
      for (const list of this.baselineChunkProps.values()) {
        const bp = list.find((p) => p.nodeId === id);
        if (bp) {
          rec = this.ensureBaselineEntity(bp, currentGameMin) ?? undefined;
          break;
        }
      }
    }
    if (!rec || rec.removed || rec.kind !== 'plant') return null;
    const sp = PLANT_SPECIES_CATALOG[rec.speciesId] ?? PLANT_SPECIES_CATALOG.fiber;

    if (!sp.regrowsAfterHarvest) {
      rec.removed = true;
      this.soil.addOrganicMatter(Math.floor(rec.tileX), Math.floor(rec.tileY), 0.02, 0.01, currentGameMin);
      this.dirtyVisualIds.add(rec.id);
      if (!rec.isBaselineNode) this.deleteEntity(rec.id);
    } else {
      // Grazed down to small/growing stage -> recovers over time!
      rec.plantStage = 'small';
      rec.stageProgress = 0;
      rec.lastUpdateGameMin = currentGameMin;
      this.dirtyVisualIds.add(rec.id);
    }

    return {
      nutrition: sp.wildlifeNutrition,
      seedSpeciesId: rec.speciesId,
    };
  }

  public disperseSeedFromWildlife(
    tx: number,
    ty: number,
    speciesId: string,
    isTree: boolean,
    currentGameMin: number
  ): boolean {
    if (this.getDynamicEntityCount() >= MAX_DYNAMIC_ENTITIES) return false;
    const gx = Math.floor(tx);
    const gy = Math.floor(ty);
    if (!this.canOccupyTile(gx, gy, 1.4)) return false;

    if (isTree) {
      const sp = TREE_SPECIES_CATALOG[speciesId];
      if (!sp) return false;
      return Boolean(this.spawnDynamicTreeSeed(gx + 0.5, gy + 0.5, sp, currentGameMin));
    } else {
      const sp = PLANT_SPECIES_CATALOG[speciesId] ?? PLANT_SPECIES_CATALOG.berry_bush;
      return Boolean(this.spawnDynamicPlantSeed(gx + 0.5, gy + 0.5, sp.speciesId, currentGameMin));
    }
  }

  public depositOrganicWaste(tx: number, ty: number, amount: number, currentGameMin: number): void {
    this.soil.addOrganicMatter(Math.floor(tx), Math.floor(ty), amount, amount * 0.75, currentGameMin);
  }

  // --- Inspection & Telemetry ---

  public getDynamicEntityCount(): number {
    let n = 0;
    for (const e of this.entities.values()) {
      if (!e.isBaselineNode && !e.removed) n++;
    }
    return n;
  }

  public inspectNearestEntity(
    tx: number,
    ty: number,
    currentGameMin: number,
    season?: SeasonSnapshot,
    weather?: WeatherAtmosphere
  ): EcoInspectorEntityInfo | null {
    const cx = clamp(Math.floor(tx / this.chunkSize), 0, this.world.chunksPerSide - 1);
    const cy = clamp(Math.floor(ty / this.chunkSize), 0, this.world.chunksPerSide - 1);

    let bestProp: VegetationInstance | null = null;
    let bestRec: EcoEntityRecord | null = null;
    let bestDist = 7.5;

    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        const ck = `${cx + dx},${cy + dy}`;
        const base = this.baselineChunkProps.get(ck);
        if (base) {
          for (let i = 0; i < base.length; i++) {
            const bp = base[i];
            const rec = this.entities.get(bp.nodeId) ?? null;
            if (rec?.removed) continue;
            if (this.worldState.getNodeState(bp.nodeId)?.depleted) continue;
            const d = Math.hypot(bp.tileX - tx, bp.tileY - ty);
            if (d < bestDist) {
              bestDist = d;
              bestProp = bp;
              bestRec = rec;
            }
          }
        }
        const ids = this.chunkIndex.get(ck);
        if (ids) {
          for (const id of ids) {
            const rec = this.entities.get(id);
            if (!rec || rec.removed || rec.isBaselineNode) continue;
            const d = Math.hypot(rec.tileX - tx, rec.tileY - ty);
            if (d < bestDist) {
              bestDist = d;
              bestRec = rec;
              bestProp = this.recordToVegetationInstance(rec, 999);
            }
          }
        }
      }
    }

    if (!bestProp && !bestRec) return null;
    const px = bestRec?.tileX ?? bestProp!.tileX;
    const py = bestRec?.tileY ?? bestProp!.tileY;
    const soil = this.soil.sampleSoil(px, py, currentGameMin, season, weather);

    if (bestProp && (bestProp.kind === 'rock' || isMineralNode(bestProp.resourceKind))) {
      return {
        id: bestProp.nodeId,
        kind: 'rock',
        speciesLabel: bestProp.harvestLabel ?? bestProp.resourceKind.replace('_', ' '),
        stageLabel: 'Non-Renewable Deposit',
        progressPct: 100,
        health: 100,
        suitabilityScore: 1,
        limitingFactor: 'Finite Mineral',
        tileX: Math.round(px * 10) / 10,
        tileY: Math.round(py * 10) / 10,
        distTiles: Math.round(bestDist * 10) / 10,
        isBaseline: true,
      };
    }

    if (bestRec?.isStump) {
      return {
        id: bestRec.id,
        kind: 'stump',
        speciesLabel: `${TREE_SPECIES_CATALOG[bestRec.speciesId]?.label ?? 'Tree'} Stump`,
        stageLabel: `Decay ${bestRec.stumpDecay ?? 0}/2`,
        progressPct: Math.round(bestRec.stageProgress * 100),
        health: bestRec.health,
        suitabilityScore: 1,
        limitingFactor: 'Decomposing into Soil',
        tileX: Math.round(px * 10) / 10,
        tileY: Math.round(py * 10) / 10,
        distTiles: Math.round(bestDist * 10) / 10,
        isBaseline: bestRec.isBaselineNode,
      };
    }

    const isLog = bestRec?.kind === 'log' || bestRec?.treeStage === 'fallen' || bestProp?.kind === 'log';
    if (isLog) {
      const fd = bestRec?.fallenDecay ?? 0;
      return {
        id: bestRec?.id ?? bestProp!.nodeId,
        kind: 'log',
        speciesLabel: 'Fallen Hollow Log',
        stageLabel: `Decay Stage ${fd}/3`,
        progressPct: Math.round((bestRec?.stageProgress ?? 0) * 100),
        health: bestRec?.health ?? 100,
        suitabilityScore: 1,
        limitingFactor: 'Enriching Humus',
        tileX: Math.round(px * 10) / 10,
        tileY: Math.round(py * 10) / 10,
        distTiles: Math.round(bestDist * 10) / 10,
        isBaseline: bestRec?.isBaselineNode ?? true,
      };
    }

    const isTree = bestRec?.kind === 'tree' || bestProp?.kind === 'tree';
    if (isTree) {
      const sp = bestRec
        ? TREE_SPECIES_CATALOG[bestRec.speciesId] ?? TREE_SPECIES_CATALOG.normal_green
        : classifyPropToTreeSpecies(bestProp!);
      const suit = this.soil.evaluateTreeSuitability(soil, sp, season);
      const vis = bestRec
        ? this.resolveEntityVisual(bestRec, season)
        : { stageLabel: 'Mature Tree' };
      return {
        id: bestRec?.id ?? bestProp!.nodeId,
        kind: 'tree',
        speciesLabel: sp.label,
        stageLabel: vis.stageLabel,
        progressPct: Math.round((bestRec?.stageProgress ?? 0.5) * 100),
        health: bestRec?.health ?? 100,
        suitabilityScore: Math.round(suit.score * 100) / 100,
        limitingFactor: suit.limitingFactor,
        tileX: Math.round(px * 10) / 10,
        tileY: Math.round(py * 10) / 10,
        distTiles: Math.round(bestDist * 10) / 10,
        isBaseline: bestRec?.isBaselineNode ?? true,
      };
    }

    const pSp = bestRec
      ? PLANT_SPECIES_CATALOG[bestRec.speciesId] ?? PLANT_SPECIES_CATALOG.fiber
      : classifyPropToPlantSpecies(bestProp!);
    const suit = this.soil.evaluatePlantSuitability(soil, pSp, season);
    const vis = bestRec ? this.resolveEntityVisual(bestRec, season) : { stageLabel: 'Mature' };
    return {
      id: bestRec?.id ?? bestProp!.nodeId,
      kind: 'plant',
      speciesLabel: pSp.label,
      stageLabel: vis.stageLabel,
      progressPct: Math.round((bestRec?.stageProgress ?? 0.5) * 100),
      health: bestRec?.health ?? 100,
      suitabilityScore: Math.round(suit.score * 100) / 100,
      limitingFactor: suit.limitingFactor,
      tileX: Math.round(px * 10) / 10,
      tileY: Math.round(py * 10) / 10,
      distTiles: Math.round(bestDist * 10) / 10,
      isBaseline: bestRec?.isBaselineNode ?? true,
    };
  }

  public getTelemetry(
    loadedChunks: number,
    loadedChunkKeys: Iterable<string>,
    season: SeasonId,
    weatherWetness: number
  ): EcoSimTelemetry {
    let activeLoaded = 0;
    for (const ck of loadedChunkKeys) {
      activeLoaded += (this.chunkIndex.get(ck)?.size ?? 0) + (this.baselineChunkProps.get(ck)?.length ?? 0);
    }
    return {
      totalTrackedNodes: this.entities.size,
      dynamicEntities: this.getDynamicEntityCount(),
      activeEntitiesInLoadedChunks: activeLoaded,
      loadedChunkCount: loadedChunks,
      macroRegionsSimulated: this.macroRegions.length,
      modifiedSoilCells: this.soil.getModifiedCellCount(),
      activeWildlifeCount: this.activeWildlifeCount,
      worldWildlifeCarryingCapacity: this.getWorldWildlifeCarryingCapacity(),
      totalBirths: this.totalBirths,
      totalDeaths: this.totalDeaths,
      totalMigrations: this.totalMigrations,
      lastTickMs: Math.round(this.lastTickMs * 100) / 100,
      avgTickMs: Math.round(this.avgTickMs * 100) / 100,
      currentSeason: season,
      weatherWetness: Math.round(weatherWetness * 100) / 100,
    };
  }

  public buildSavePayload(): EcosystemSavePayload {
    const all = Array.from(this.entities.values());
    // Prioritize stumps, dynamic seedlings, decaying logs, and modified plants
    const priority = all
      .filter((e) => !e.removed || e.isBaselineNode)
      .sort((a, b) => {
        const scoreA = (a.isBaselineNode ? 0 : 10) + (a.isStump ? 6 : 0) + (a.treeStage === 'fallen' ? 5 : 0);
        const scoreB = (b.isBaselineNode ? 0 : 10) + (b.isStump ? 6 : 0) + (b.treeStage === 'fallen' ? 5 : 0);
        return scoreB - scoreA || b.lastUpdateGameMin - a.lastUpdateGameMin;
      })
      .slice(0, MAX_SERIALIZED_ENTITIES)
      .map((e) => ({
        ...e,
        tileX: Math.round(e.tileX * 100) / 100,
        tileY: Math.round(e.tileY * 100) / 100,
        stageProgress: Math.round(e.stageProgress * 1000) / 1000,
        ageGameMin: Math.round(e.ageGameMin),
        lastSeedGameMin: Math.round(e.lastSeedGameMin),
        lastUpdateGameMin: Math.round(e.lastUpdateGameMin),
      }));

    return {
      version: 1,
      lastSimGameMin: Math.round(this.lastSimGameMin),
      entities: priority,
      soilDeltas: this.soil.serialize(),
      macroRegions: this.macroRegions.map((r) => ({
        rx: r.rx,
        ry: r.ry,
        tc: Math.round(r.treeCount * 10) / 10,
        pc: Math.round(r.plantCount * 10) / 10,
        mb: Math.round(r.moistureBias * 1000) / 1000,
        or: Math.round(r.organicRichness * 1000) / 1000,
        wc: Math.round(r.wildlifeCount),
        gp: Math.round(r.grazingPressure * 100) / 100,
        lm: Math.round(r.lastSimGameMin),
      })),
      counters: {
        births: this.totalBirths,
        deaths: this.totalDeaths,
        migrations: this.totalMigrations,
      },
    };
  }
}
