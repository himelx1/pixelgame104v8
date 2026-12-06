import Phaser from 'phaser';
import type { EcosystemManager } from '../ecosystem/EcosystemManager';
import type { EcoInspectorWildlifeInfo } from '../ecosystem/EcosystemTypes';
import { WORLD_CONFIG } from '../config/worldConfig';
import { clamp } from '../math/Noise';
import { hashCoordsFloat, hashCoordsUint32 } from '../math/SeedManager';
import type { SeasonSnapshot } from '../systems/SeasonalManager';
import { WorldStateManager } from '../systems/WorldStateManager';
import { BiomeId, TileFlag, VegetationInstance, WaterType, WorldData } from '../world/types';
import {
  AnimalEntity,
  AnimalNeeds,
  isAnimalTilePassable,
  stepAnimalAI,
} from './AnimalAI';
import {
  AnimalSpeciesConfig,
  getBiomeWildlifeCandidates,
  getSpeciesEcologyTraits,
  getWildlifeSpecies,
} from './AnimalSpeciesConfig';
import { getAnimalTextureKey } from './AnimalSpriteBuilder';

const CS = WORLD_CONFIG.CHUNK_SIZE;
const MAX_CHUNKS_CACHED = 160;

export interface PersistedAnimalRecord {
  uid: string;
  speciesId: string;
  tx: number;
  ty: number;
  homeX: number;
  homeY: number;
  homeBiome: BiomeId;
  facingRight: boolean;
  // V7.1 Optional biological fields (backward compatible with V5 saves)
  ageStage?: 'baby' | 'adult';
  ageGameMin?: number;
  parentUid?: string;
  breedCooldownMin?: number;
  needs?: AnimalNeeds;
  digestingSeedSpecies?: string;
}

export interface WildlifeSavePayload {
  chunkPopulations: Record<string, PersistedAnimalRecord[]>;
}

/**
 * Deterministic, chunk-based wildlife ecosystem coordinator (V7.1).
 * - Preserves chunk populations across load/unload transitions without duplication.
 * - Integrates species needs, lifecycle age (baby -> adult), reproduction under carrying capacity,
 *   foraging & seed dispersal, storm/winter shelter-seeking, and cross-chunk migration.
 */
export class WildlifeManager {
  private readonly scene: Phaser.Scene;
  private readonly world: WorldData;
  private readonly worldState: WorldStateManager;
  private eco?: EcosystemManager;
  private getNearbyProps?: (tx: number, ty: number) => readonly VegetationInstance[];
  private getEffectivePropRadius?: (p: VegetationInstance) => number;

  private readonly active = new Map<string, AnimalEntity[]>();
  private readonly chunkCache = new Map<string, PersistedAnimalRecord[]>();
  private readonly spritePool: Array<{
    sprite: Phaser.GameObjects.Image;
    shadow: Phaser.GameObjects.Image;
  }> = [];

  private distantAccum = 0;
  private offspringSeq = 1;

  constructor(
    scene: Phaser.Scene,
    world: WorldData,
    worldState: WorldStateManager,
    saved?: WildlifeSavePayload,
    eco?: EcosystemManager
  ) {
    this.scene = scene;
    this.world = world;
    this.worldState = worldState;
    this.eco = eco;

    if (saved?.chunkPopulations) {
      for (const [key, list] of Object.entries(saved.chunkPopulations)) {
        if (Array.isArray(list)) {
          this.chunkCache.set(key, list);
          for (const rec of list) {
            if (rec?.uid?.startsWith('wl_born_')) {
              const n = Number.parseInt(rec.uid.slice(8), 10);
              if (Number.isFinite(n) && n >= this.offspringSeq) this.offspringSeq = n + 1;
            }
          }
        }
      }
    }
  }

  public setEcosystemHooks(
    eco: EcosystemManager,
    getNearbyProps: (tx: number, ty: number) => readonly VegetationInstance[],
    getEffectivePropRadius: (p: VegetationInstance) => number
  ): void {
    this.eco = eco;
    this.getNearbyProps = getNearbyProps;
    this.getEffectivePropRadius = getEffectivePropRadius;
  }

  private allocVisuals(
    speciesId: string
  ): { sprite: Phaser.GameObjects.Image; shadow: Phaser.GameObjects.Image } {
    const recycled = this.spritePool.pop();
    if (recycled) {
      recycled.sprite
        .setTexture(getAnimalTextureKey(speciesId, 'idle'))
        .setOrigin(0.5, 0.88)
        .setScale(1)
        .setVisible(true)
        .setActive(true);
      recycled.shadow.setScale(1).setVisible(true).setActive(true);
      return recycled;
    }

    const shadow = this.scene.add
      .image(0, 0, 'shadow_small')
      .setOrigin(0.5, 0.5)
      .setAlpha(0.32);
    const sprite = this.scene.add
      .image(0, 0, getAnimalTextureKey(speciesId, 'idle'))
      .setOrigin(0.5, 0.88);
    return { sprite, shadow };
  }

  private releaseVisuals(a: AnimalEntity): void {
    a.sprite.setVisible(false).setActive(false);
    a.shadow.setVisible(false).setActive(false);
    if (this.spritePool.length < 96) {
      this.spritePool.push({ sprite: a.sprite, shadow: a.shadow });
    } else {
      a.sprite.destroy();
      a.shadow.destroy();
    }
  }

  private lastSyncedChunkRev = -1;
  private readonly wantedChunkScratch = new Set<string>();

  public syncLoadedChunks(
    loadedChunkKeys: Iterable<{ key: string; cx: number; cy: number }>,
    chunkRevision?: number
  ): void {
    if (chunkRevision !== undefined && chunkRevision === this.lastSyncedChunkRev) {
      return;
    }
    if (chunkRevision !== undefined) {
      this.lastSyncedChunkRev = chunkRevision;
    }
    const wanted = this.wantedChunkScratch;
    wanted.clear();
    for (const chunk of loadedChunkKeys) {
      wanted.add(chunk.key);
      if (!this.active.has(chunk.key)) {
        this.activateChunk(chunk.key, chunk.cx, chunk.cy);
      }
    }

    for (const [key, entities] of this.active) {
      if (!wanted.has(key)) {
        this.deactivateChunk(key, entities);
      }
    }
  }

  private createEntityFromRecord(key: string, rec: PersistedAnimalRecord): AnimalEntity | null {
    const sp = getWildlifeSpecies(rec.speciesId);
    if (!sp) return null;
    const gx = Math.max(2, Math.min(this.world.size - 3, Math.floor(rec.tx)));
    const gy = Math.max(2, Math.min(this.world.size - 3, Math.floor(rec.ty)));
    const elevTier = this.world.elevTier[gy * this.world.size + gx];
    const { sprite, shadow } = this.allocVisuals(sp.id);

    const ageStage = rec.ageStage ?? 'adult';
    const traits = getSpeciesEcologyTraits(sp);
    const ageGameMin =
      rec.ageGameMin ??
      (ageStage === 'baby' ? Math.round(traits.maturityAgeMin * 0.35) : traits.maturityAgeMin + 600);

    const needs: AnimalNeeds = rec.needs
      ? { ...rec.needs }
      : {
          hunger: 72 + Math.random() * 22,
          thirst: 72 + Math.random() * 22,
          rest: 78 + Math.random() * 18,
          safety: 95,
          social: 75 + Math.random() * 20,
        };

    const ent: AnimalEntity = {
      uid: rec.uid,
      species: sp,
      chunkKey: key,
      homeX: rec.homeX,
      homeY: rec.homeY,
      homeBiome: rec.homeBiome,
      tx: rec.tx,
      ty: rec.ty,
      vx: 0,
      vy: 0,
      elevTier,
      facingRight: rec.facingRight,
      state: 'idle',
      stateTimer: 0.4 + Math.random() * 1.8,
      targetX: rec.tx,
      targetY: rec.ty,
      flyLiftPx: sp.gait === 'fly' ? 10 : 0,
      hopPhase: Math.random() * Math.PI * 2,
      animTimer: Math.random() * 4,
      frameName: 'idle',
      sprite,
      shadow,
      ageStage,
      ageGameMin,
      parentUid: rec.parentUid,
      breedCooldownMin: rec.breedCooldownMin ?? 400,
      needs,
      digestingSeedSpecies: rec.digestingSeedSpecies,
      seedDigestTimerMin: 4,
      targetLabel: 'Idle',
    };
    if (ageStage === 'baby') {
      ent.sprite.setScale(0.68);
    }
    return ent;
  }

  private activateChunk(key: string, cx: number, cy: number): void {
    let records = this.chunkCache.get(key);
    if (!records) {
      records = this.seedChunkWildlife(key, cx, cy);
      this.chunkCache.set(key, records);
    }

    // Deduplicate by uid defensively when loading
    const seenUids = new Set<string>();
    const spawned: AnimalEntity[] = [];
    for (const rec of records) {
      if (!rec?.uid || seenUids.has(rec.uid)) continue;
      seenUids.add(rec.uid);
      const ent = this.createEntityFromRecord(key, rec);
      if (ent) spawned.push(ent);
    }

    this.active.set(key, spawned);
  }

  private recordFromEntity(a: AnimalEntity): PersistedAnimalRecord {
    return {
      uid: a.uid,
      speciesId: a.species.id,
      tx: Number(a.tx.toFixed(2)),
      ty: Number(a.ty.toFixed(2)),
      homeX: a.homeX,
      homeY: a.homeY,
      homeBiome: a.homeBiome,
      facingRight: a.facingRight,
      ageStage: a.ageStage,
      ageGameMin: Math.round(a.ageGameMin),
      parentUid: a.parentUid,
      breedCooldownMin: Math.round(a.breedCooldownMin),
      needs: {
        hunger: Math.round(a.needs.hunger),
        thirst: Math.round(a.needs.thirst),
        rest: Math.round(a.needs.rest),
        safety: Math.round(a.needs.safety),
        social: Math.round(a.needs.social),
      },
      digestingSeedSpecies: a.digestingSeedSpecies,
    };
  }

  private deactivateChunk(key: string, entities: AnimalEntity[]): void {
    const records: PersistedAnimalRecord[] = [];
    for (const a of entities) {
      if (!a.removed) {
        records.push(this.recordFromEntity(a));
      }
      this.releaseVisuals(a);
    }
    this.chunkCache.set(key, records);
    this.active.delete(key);
  }

  private seedChunkWildlife(
    key: string,
    cx: number,
    cy: number
  ): PersistedAnimalRecord[] {
    const out: PersistedAnimalRecord[] = [];
    const baseGx = cx * CS;
    const baseGy = cy * CS;
    const size = this.world.size;

    const landSpots: Array<{ gx: number; gy: number; biome: BiomeId; nearWater: boolean }> = [];
    for (let ly = 2; ly < CS - 2; ly += 4) {
      for (let lx = 2; lx < CS - 2; lx += 4) {
        const gx = baseGx + lx;
        const gy = baseGy + ly;
        if (gx < 3 || gy < 3 || gx >= size - 3 || gy >= size - 3) continue;
        const idx = gy * size + gx;
        if (this.world.waterType[idx] !== WaterType.None) continue;
        if ((this.world.tileFlags[idx] & TileFlag.Lava) !== 0) continue;
        if (this.worldState.isSolidObstacleAt(gx, gy)) continue;

        const dSpawn = Math.hypot(gx - this.world.spawn.tileX, gy - this.world.spawn.tileY);
        if (dSpawn < 4.5) continue;

        let nearWater = false;
        for (let dy = -2; dy <= 2 && !nearWater; dy += 2) {
          for (let dx = -2; dx <= 2; dx += 2) {
            const w = this.world.waterType[(gy + dy) * size + (gx + dx)];
            if (w !== WaterType.None) {
              nearWater = true;
              break;
            }
          }
        }
        landSpots.push({
          gx,
          gy,
          biome: this.world.biome[idx] as BiomeId,
          nearWater,
        });
      }
    }

    if (landSpots.length === 0) return out;

    const popRoll = hashCoordsFloat(this.world.rootSeed, cx, cy, 404);
    if (popRoll > 0.72) return out;

    const numPacks = popRoll < 0.25 && landSpots.length > 10 ? 2 : 1;
    let seq = 0;

    for (let p = 0; p < numPacks; p++) {
      const anchorRoll = hashCoordsUint32(this.world.rootSeed, cx * 7 + p, cy * 11, 405);
      const anchor = landSpots[anchorRoll % landSpots.length];
      const candidates = getBiomeWildlifeCandidates(anchor.biome);
      if (candidates.length === 0) continue;

      let totalW = 0;
      const weights = candidates.map((c) => {
        const mult = c.prefersWaterEdge ? (anchor.nearWater ? 2.8 : 0.22) : 1;
        const w = c.spawnWeight * mult;
        totalW += w;
        return w;
      });

      let pick = hashCoordsFloat(this.world.rootSeed, cx + p * 13, cy + p * 19, 406) * totalW;
      let chosen: AnimalSpeciesConfig = candidates[0];
      for (let i = 0; i < candidates.length; i++) {
        pick -= weights[i];
        if (pick <= 0) {
          chosen = candidates[i];
          break;
        }
      }

      const [minG, maxG] = chosen.groupSize;
      const span = Math.max(1, maxG - minG + 1);
      const count =
        minG +
        (hashCoordsUint32(this.world.rootSeed, cx + p * 5, cy, 407) % span);

      for (let m = 0; m < count; m++) {
        const ox =
          (hashCoordsFloat(this.world.rootSeed, anchor.gx + m * 3, anchor.gy, 408) - 0.5) * 3.5;
        const oy =
          (hashCoordsFloat(this.world.rootSeed, anchor.gx, anchor.gy + m * 3, 409) - 0.5) * 3.5;
        const gx = Math.max(3, Math.min(size - 4, Math.round(anchor.gx + ox)));
        const gy = Math.max(3, Math.min(size - 4, Math.round(anchor.gy + oy)));
        const idx = gy * size + gx;
        if (!isAnimalTilePassable(chosen, this.world, this.worldState, gx, gy, this.world.elevTier[idx], chosen.canFly)) {
          continue;
        }
        const traits = getSpeciesEcologyTraits(chosen);
        out.push({
          uid: `wl_${key}_${seq++}`,
          speciesId: chosen.id,
          tx: gx + 0.5,
          ty: gy + 0.5,
          homeX: anchor.gx + 0.5,
          homeY: anchor.gy + 0.5,
          homeBiome: anchor.biome,
          facingRight: (hashCoordsUint32(this.world.rootSeed, gx, gy, 410) & 1) === 0,
          ageStage: 'adult',
          ageGameMin: traits.maturityAgeMin + 600,
          breedCooldownMin: Math.round(hashCoordsFloat(this.world.rootSeed, gx, gy, 411) * 500),
          needs: {
            hunger: 70 + Math.round(hashCoordsFloat(this.world.rootSeed, gx, gy, 412) * 24),
            thirst: 72 + Math.round(hashCoordsFloat(this.world.rootSeed, gx, gy, 413) * 24),
            rest: 82,
            safety: 95,
            social: 76,
          },
        });
      }
    }

    return out;
  }

  private handleOffspringSpawn(parent: AnimalEntity): void {
    const chunkList = this.active.get(parent.chunkKey);
    if (!chunkList || chunkList.length >= 12) return;

    const uid = `wl_born_${this.offspringSeq++}`;
    const babyRec: PersistedAnimalRecord = {
      uid,
      speciesId: parent.species.id,
      tx: clamp(parent.tx + (Math.random() - 0.5) * 0.9, 2, this.world.size - 3),
      ty: clamp(parent.ty + (Math.random() - 0.5) * 0.9, 2, this.world.size - 3),
      homeX: parent.homeX,
      homeY: parent.homeY,
      homeBiome: parent.homeBiome,
      facingRight: parent.facingRight,
      ageStage: 'baby',
      ageGameMin: 0,
      parentUid: parent.uid,
      breedCooldownMin: getSpeciesEcologyTraits(parent.species).breedCooldownMin,
      needs: { hunger: 85, thirst: 85, rest: 92, safety: 90, social: 95 },
    };

    const baby = this.createEntityFromRecord(parent.chunkKey, babyRec);
    if (!baby) return;
    baby.state = 'follow_parent';
    baby.stateTimer = 3.0;
    chunkList.push(baby);
    if (this.eco) {
      this.eco.totalBirths += 1;
      const reg = this.eco.getRegionForTile(baby.tx, baby.ty);
      reg.wildlifeCount += 1;
      reg.birthsAccum += 1;
    }
  }

  private canReproduceInRegion(a: AnimalEntity): boolean {
    const chunkList = this.active.get(a.chunkKey);
    if (chunkList && chunkList.length >= 10) return false;
    if (this.eco) {
      const reg = this.eco.getRegionForTile(a.tx, a.ty);
      if (reg.wildlifeCount >= reg.wildlifeCapacity) return false;
    }
    return true;
  }

  public advanceElapsedGameMin(dtGameMin: number): void {
    if (dtGameMin <= 0) return;
    for (const entities of this.active.values()) {
      for (const a of entities) {
        if (a.removed) continue;
        a.ageGameMin += dtGameMin;
        if (a.ageStage === 'baby' && a.ageGameMin >= getSpeciesEcologyTraits(a.species).maturityAgeMin) {
          a.ageStage = 'adult';
        }
        if (a.breedCooldownMin > 0) {
          a.breedCooldownMin = Math.max(0, a.breedCooldownMin - dtGameMin);
        }
        // Restores rest gently over overnight sleep
        a.needs.rest = clamp(a.needs.rest + dtGameMin * 0.25, 0, 100);
      }
    }
    for (const records of this.chunkCache.values()) {
      for (const rec of records) {
        const sp = getWildlifeSpecies(rec.speciesId);
        if (!sp) continue;
        const mat = getSpeciesEcologyTraits(sp).maturityAgeMin;
        rec.ageGameMin = (rec.ageGameMin ?? mat) + dtGameMin;
        if (rec.ageStage === 'baby' && rec.ageGameMin >= mat) {
          rec.ageStage = 'adult';
        }
        if ((rec.breedCooldownMin ?? 0) > 0) {
          rec.breedCooldownMin = Math.max(0, (rec.breedCooldownMin ?? 0) - dtGameMin);
        }
      }
    }
  }

  public update(
    dtSec: number,
    playerX: number,
    playerY: number,
    isNight: boolean,
    isRaining: boolean,
    isStorm = false,
    season: SeasonSnapshot['season'] = 'spring',
    currentGameMin = 0,
    dtGameMin = 0
  ): void {
    if (dtSec <= 0) return;
    const clampedDt = Math.min(0.08, dtSec);
    this.distantAccum += clampedDt;
    const tickDistant = this.distantAccum >= 0.22;
    const distantDt = tickDistant ? this.distantAccum : 0;
    if (tickDistant) this.distantAccum = 0;

    const allActive: AnimalEntity[] = [];
    for (const list of this.active.values()) {
      for (let i = 0; i < list.length; i++) {
        if (!list[i].removed) allActive.push(list[i]);
      }
    }

    this.eco?.setActiveWildlifeCount(allActive.length);

    const ctx = {
      world: this.world,
      worldState: this.worldState,
      playerX,
      playerY,
      isNight,
      isRaining,
      isStorm,
      season,
      currentGameMin,
      dtGameMin,
      neighbors: allActive,
      eco: this.eco,
      getNearbyProps: this.getNearbyProps,
      getEffectivePropRadius: this.getEffectivePropRadius,
      canReproduceInRegion: (a: AnimalEntity) => this.canReproduceInRegion(a),
      onSpawnOffspring: (parent: AnimalEntity) => this.handleOffspringSpawn(parent),
      onPredationDeath: (prey: AnimalEntity) => {
        if (this.eco) {
          this.eco.totalDeaths += 1;
          const reg = this.eco.getRegionForTile(prey.tx, prey.ty);
          reg.wildlifeCount = Math.max(0, reg.wildlifeCount - 1);
        }
      },
    };

    for (let i = 0; i < allActive.length; i++) {
      const a = allActive[i];
      const dist = Math.hypot(a.tx - playerX, a.ty - playerY);
      if (dist <= 16.5) {
        stepAnimalAI(a, clampedDt, ctx);
      } else if (dist <= 30 && tickDistant) {
        stepAnimalAI(a, distantDt, ctx);
      }
    }

    // Reassign animals that migrated across chunk borders cleanly & clean up dead ones
    for (const [ck, list] of this.active) {
      for (let i = list.length - 1; i >= 0; i--) {
        const a = list[i];
        if (a.removed) {
          this.releaseVisuals(a);
          list.splice(i, 1);
          continue;
        }
        const ncx = clamp(Math.floor(a.tx / CS), 0, this.world.chunksPerSide - 1);
        const ncy = clamp(Math.floor(a.ty / CS), 0, this.world.chunksPerSide - 1);
        const targetKey = `${ncx}_${ncy}`;
        if (targetKey !== ck) {
          list.splice(i, 1);
          a.chunkKey = targetKey;
          const destActive = this.active.get(targetKey);
          if (destActive) {
            if (!destActive.some((existing) => existing.uid === a.uid)) {
              destActive.push(a);
            } else {
              this.releaseVisuals(a);
            }
          } else {
            const destCache = this.chunkCache.get(targetKey) ?? [];
            if (!destCache.some((existing) => existing.uid === a.uid)) {
              destCache.push(this.recordFromEntity(a));
            }
            this.chunkCache.set(targetKey, destCache);
            this.releaseVisuals(a);
          }
          if (this.eco) this.eco.totalMigrations += 1;
        }
      }
    }
  }

  public inspectNearestAnimal(tx: number, ty: number): EcoInspectorWildlifeInfo | null {
    let best: AnimalEntity | null = null;
    let bestDist = 14;
    for (const list of this.active.values()) {
      for (let i = 0; i < list.length; i++) {
        const a = list[i];
        if (a.removed) continue;
        const d = Math.hypot(a.tx - tx, a.ty - ty);
        if (d < bestDist) {
          bestDist = d;
          best = a;
        }
      }
    }
    if (!best) return null;
    return {
      uid: best.uid,
      speciesLabel: best.species.name,
      ageStage: best.ageStage,
      aiState: best.state,
      hunger: Math.round(best.needs.hunger),
      thirst: Math.round(best.needs.thirst),
      rest: Math.round(best.needs.rest),
      safety: Math.round(best.needs.safety),
      social: Math.round(best.needs.social),
      targetLabel: best.targetLabel,
      tileX: Math.round(best.tx * 10) / 10,
      tileY: Math.round(best.ty * 10) / 10,
      distTiles: Math.round(bestDist * 10) / 10,
    };
  }

  public getAllActiveAnimals(): readonly AnimalEntity[] {
    const out: AnimalEntity[] = [];
    for (const list of this.active.values()) {
      for (let i = 0; i < list.length; i++) {
        if (!list[i].removed) out.push(list[i]);
      }
    }
    return out;
  }

  public getChunkDebugCount(key: string): number {
    return this.active.get(key)?.length ?? this.chunkCache.get(key)?.length ?? 0;
  }

  public serialize(): WildlifeSavePayload {
    for (const [key, entities] of this.active) {
      this.chunkCache.set(
        key,
        entities.filter((a) => !a.removed).map((a) => this.recordFromEntity(a))
      );
    }

    const entries = Array.from(this.chunkCache.entries());
    const sliced = entries.length > MAX_CHUNKS_CACHED ? entries.slice(entries.length - MAX_CHUNKS_CACHED) : entries;
    const chunkPopulations: Record<string, PersistedAnimalRecord[]> = {};
    for (const [k, v] of sliced) {
      chunkPopulations[k] = v;
    }
    return { chunkPopulations };
  }

  public destroy(): void {
    for (const list of this.active.values()) {
      for (const a of list) {
        a.sprite.destroy();
        a.shadow.destroy();
      }
    }
    for (const pooled of this.spritePool) {
      pooled.sprite.destroy();
      pooled.shadow.destroy();
    }
    this.active.clear();
    this.spritePool.length = 0;
  }
}
