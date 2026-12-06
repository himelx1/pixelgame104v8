import Phaser from 'phaser';
import type { WildlifeEcosystemQuery } from '../ecosystem/EcosystemManager';
import { clamp } from '../math/Noise';
import { computeGroundDepth, tileToScreen } from '../math/Isometric';
import type { SeasonId } from '../systems/SeasonalManager';
import { WorldStateManager } from '../systems/WorldStateManager';
import { BiomeId, TileFlag, VegetationInstance, WaterType, WorldData } from '../world/types';
import {
  AnimalSpeciesConfig,
  AnimalState,
  getSpeciesEcologyTraits,
} from './AnimalSpeciesConfig';
import { AnimalFrameName, getAnimalTextureKey } from './AnimalSpriteBuilder';

export interface AnimalNeeds {
  hunger: number; // 0..100 (100 = full)
  thirst: number; // 0..100 (100 = hydrated)
  rest: number; // 0..100 (100 = rested)
  safety: number; // 0..100 (100 = safe)
  social: number; // 0..100 (100 = content)
}

export interface AnimalEntity {
  uid: string;
  species: AnimalSpeciesConfig;
  chunkKey: string;
  homeX: number;
  homeY: number;
  homeBiome: BiomeId;
  tx: number;
  ty: number;
  vx: number;
  vy: number;
  elevTier: number;
  facingRight: boolean;
  state: AnimalState;
  stateTimer: number;
  targetX: number;
  targetY: number;
  flyLiftPx: number;
  hopPhase: number;
  animTimer: number;
  frameName: AnimalFrameName;
  sprite: Phaser.GameObjects.Image;
  shadow: Phaser.GameObjects.Image;

  // V7.1 Biological & Ecosystem State
  ageStage: 'baby' | 'adult';
  ageGameMin: number;
  parentUid?: string;
  breedCooldownMin: number;
  needs: AnimalNeeds;
  digestingSeedSpecies?: string;
  seedDigestTimerMin: number;
  forageTargetId?: string;
  preyTargetUid?: string;
  targetLabel: string;
  removed?: boolean;
}

export interface AnimalUpdateContext {
  world: WorldData;
  worldState: WorldStateManager;
  playerX: number;
  playerY: number;
  isNight: boolean;
  isRaining: boolean;
  isStorm: boolean;
  season: SeasonId;
  currentGameMin: number;
  dtGameMin: number;
  neighbors: readonly AnimalEntity[];
  eco?: WildlifeEcosystemQuery;
  getNearbyProps?: (tx: number, ty: number) => readonly VegetationInstance[];
  getEffectivePropRadius?: (p: VegetationInstance) => number;
  canReproduceInRegion?: (a: AnimalEntity) => boolean;
  onSpawnOffspring?: (parent: AnimalEntity, mate: AnimalEntity) => void;
  onPredationDeath?: (prey: AnimalEntity, predator: AnimalEntity) => void;
}

export function isAnimalTilePassable(
  species: AnimalSpeciesConfig,
  world: WorldData,
  worldState: WorldStateManager,
  gx: number,
  gy: number,
  fromElev: number,
  isFlying: boolean,
  nearbyProps?: readonly VegetationInstance[],
  getEffectivePropRadius?: (p: VegetationInstance) => number,
  nx?: number,
  ny?: number
): boolean {
  if (gx < 2 || gy < 2 || gx >= world.size - 2 || gy >= world.size - 2) return false;
  const idx = gy * world.size + gx;
  const flags = world.tileFlags[idx];
  if ((flags & TileFlag.Lava) !== 0) return false;

  const water = world.waterType[idx];
  if (water !== WaterType.None && !species.canSwim && !isFlying) {
    return false;
  }

  const nextElev = world.elevTier[idx];
  if (!isFlying && Math.abs(nextElev - fromElev) > 1) return false;

  if (!isFlying && worldState.isSolidObstacleAt(gx, gy)) return false;

  if (!isFlying && nearbyProps && nx !== undefined && ny !== undefined) {
    for (let i = 0; i < nearbyProps.length; i++) {
      const p = nearbyProps[i];
      const r = getEffectivePropRadius ? getEffectivePropRadius(p) : p.collisionRadius;
      if (r <= 0) continue;
      if (Math.hypot(p.tileX - nx, p.tileY - ny) < r + 0.14) {
        return false;
      }
    }
  }
  return true;
}

function findNearbyWaterTarget(
  world: WorldData,
  tx: number,
  ty: number,
  radius: number
): { x: number; y: number } | null {
  const cx = Math.floor(tx);
  const cy = Math.floor(ty);
  let bestDist = Infinity;
  let best: { x: number; y: number } | null = null;
  for (let dy = -radius; dy <= radius; dy += 2) {
    for (let dx = -radius; dx <= radius; dx += 2) {
      const gx = cx + dx;
      const gy = cy + dy;
      if (gx < 2 || gy < 2 || gx >= world.size - 2 || gy >= world.size - 2) continue;
      const idx = gy * world.size + gx;
      if (world.waterType[idx] !== WaterType.None) {
        const d = dx * dx + dy * dy;
        if (d < bestDist) {
          bestDist = d;
          best = { x: gx + 0.5, y: gy + 0.5 };
        }
      }
    }
  }
  return best;
}

function findNearbyPreyTarget(
  predator: AnimalEntity,
  preyIds: readonly string[],
  neighbors: readonly AnimalEntity[],
  radius: number
): AnimalEntity | null {
  if (preyIds.length === 0) return null;
  let best: AnimalEntity | null = null;
  let bestDist = radius;
  for (let i = 0; i < neighbors.length; i++) {
    const n = neighbors[i];
    if (n === predator || n.removed) continue;
    if (!preyIds.includes(n.species.id)) continue;
    const d = Math.hypot(n.tx - predator.tx, n.ty - predator.ty);
    if (d < bestDist) {
      bestDist = d;
      best = n;
    }
  }
  return best;
}

function findNearbyMate(
  a: AnimalEntity,
  neighbors: readonly AnimalEntity[],
  radius: number
): AnimalEntity | null {
  for (let i = 0; i < neighbors.length; i++) {
    const n = neighbors[i];
    if (
      n !== a &&
      !n.removed &&
      n.species.id === a.species.id &&
      n.ageStage === 'adult' &&
      n.breedCooldownMin <= 0 &&
      n.needs.hunger >= 55 &&
      n.needs.safety >= 55 &&
      Math.hypot(n.tx - a.tx, n.ty - a.ty) <= radius
    ) {
      return n;
    }
  }
  return null;
}

function pickWeightedBehavior(
  a: AnimalEntity,
  ctx: AnimalUpdateContext
): { state: AnimalState; duration: number } {
  const sp = a.species;
  const traits = getSpeciesEcologyTraits(sp);
  const w = sp.behaviorWeights;
  const preferSleep =
    (sp.diurnal === 'day' && ctx.isNight) ||
    (sp.diurnal === 'night' && !ctx.isNight) ||
    (ctx.season === 'winter' && traits.hibernatesInWinter);

  // 1. Storm / heavy rain sheltering behavior
  if ((ctx.isStorm || ctx.isRaining) && ctx.eco && Math.random() < (ctx.isStorm ? 0.78 : 0.42)) {
    const shelter = ctx.eco.findShelterTarget(a.tx, a.ty, 10, traits.preferLogShelter);
    if (shelter) {
      a.targetX = shelter.tileX + (Math.random() - 0.5) * 0.9;
      a.targetY = shelter.tileY + (Math.random() - 0.5) * 0.9;
      a.targetLabel = shelter.kind === 'log' ? 'Hollow Log Shelter' : 'Tree Canopy';
      return { state: 'seek_shelter', duration: 5.0 + Math.random() * 4.0 };
    }
  }

  // 2. Baby animal instinctively follows parent if nearby
  if (a.ageStage === 'baby' && a.parentUid) {
    const parent = ctx.neighbors.find((n) => n.uid === a.parentUid && !n.removed);
    if (parent && Math.hypot(parent.tx - a.tx, parent.ty - a.ty) > 1.8) {
      a.targetX = parent.tx + (Math.random() - 0.5) * 1.1;
      a.targetY = parent.ty + (Math.random() - 0.5) * 1.1;
      a.targetLabel = `Parent (${parent.species.name})`;
      return { state: 'follow_parent', duration: 2.5 + Math.random() * 1.8 };
    }
  }

  // 3. Urgent thirst
  if (a.needs.thirst < 42 && w.drink > 0) {
    const waterSpot = findNearbyWaterTarget(ctx.world, a.tx, a.ty, 10);
    if (waterSpot) {
      a.targetX = waterSpot.x;
      a.targetY = waterSpot.y;
      a.targetLabel = 'Water Source';
      return { state: 'drink', duration: 3.0 + Math.random() * 2.0 };
    }
  }

  // 4. Hunger -> real flora foraging or hunting prey
  if (a.needs.hunger < 54) {
    if (traits.diet === 'carnivore') {
      const prey = findNearbyPreyTarget(a, traits.preyIds, ctx.neighbors, 11);
      if (prey) {
        a.preyTargetUid = prey.uid;
        a.targetX = prey.tx;
        a.targetY = prey.ty;
        a.targetLabel = `Hunting ${prey.species.name}`;
        return { state: 'forage', duration: 4.5 };
      }
    } else if (ctx.eco && traits.diet !== 'insectivore') {
      const forage = ctx.eco.findForageTarget(a.tx, a.ty, 10, traits.diet === 'frugivore');
      if (forage) {
        a.forageTargetId = forage.id;
        a.targetX = forage.tileX;
        a.targetY = forage.tileY;
        a.targetLabel = `Foraging ${forage.speciesId.replace('_', ' ')}`;
        return { state: traits.diet === 'herbivore' ? 'graze' : 'forage', duration: 4.2 };
      }
    }
    a.targetLabel = 'Grazing Area';
    return { state: 'graze', duration: 2.4 + Math.random() * 1.8 };
  }

  // 5. Reproduction check when adults are well-fed, safe, and in breeding season
  if (
    a.ageStage === 'adult' &&
    a.breedCooldownMin <= 0 &&
    a.needs.hunger >= 66 &&
    a.needs.thirst >= 58 &&
    a.needs.safety >= 68 &&
    traits.breedingSeasons.includes(ctx.season) &&
    (!ctx.canReproduceInRegion || ctx.canReproduceInRegion(a))
  ) {
    const mate = findNearbyMate(a, ctx.neighbors, 7.5);
    if (mate && Math.random() < 0.28) {
      a.targetX = mate.tx;
      a.targetY = mate.ty;
      a.targetLabel = `Mate (${mate.species.name})`;
      return { state: 'reproduce', duration: 2.8 };
    }
  }

  // 6. Tired -> sleep or rest
  if (a.needs.rest < 28 || preferSleep) {
    a.targetLabel = preferSleep && traits.hibernatesInWinter ? 'Winter Shelter' : 'Resting Spot';
    return {
      state: 'sleep',
      duration: preferSleep ? 6.5 + Math.random() * 5.0 : 3.4 + Math.random() * 2.4,
    };
  }

  // 7. Socialize with groupmates if social need dips
  if (sp.herdFactor > 0.3 && a.needs.social < 55) {
    const friend = ctx.neighbors.find(
      (n) => n !== a && !n.removed && n.species.id === sp.id && Math.hypot(n.tx - a.tx, n.ty - a.ty) < 8
    );
    if (friend) {
      a.targetX = friend.tx + (Math.random() - 0.5) * 1.4;
      a.targetY = friend.ty + (Math.random() - 0.5) * 1.4;
      a.targetLabel = `Herd (${friend.species.name})`;
      return { state: 'socialize', duration: 2.6 + Math.random() * 1.8 };
    }
  }

  // Fallback weighted behavior
  const wanderW = preferSleep ? w.wander * 0.35 : w.wander;
  const eatW = w.eat;
  const drinkW = w.drink;
  const restW = ctx.isRaining ? w.rest * 1.45 : w.rest;
  const sleepW = preferSleep ? Math.max(25, w.sleep * 4.5) : w.sleep;

  const total = wanderW + eatW + drinkW + restW + sleepW;
  let roll = Math.random() * total;

  if ((roll -= wanderW) < 0) {
    a.targetLabel = Math.random() < 0.25 ? 'Exploring Habitat' : 'Wandering';
    return { state: Math.random() < 0.22 ? 'explore' : 'wander', duration: 2.2 + Math.random() * 2.8 };
  }
  if ((roll -= eatW) < 0) {
    a.targetLabel = 'Grazing';
    return { state: 'graze', duration: 2.0 + Math.random() * 2.4 };
  }
  if ((roll -= drinkW) < 0) {
    const waterSpot = findNearbyWaterTarget(ctx.world, a.tx, a.ty, 8);
    if (waterSpot) {
      a.targetX = waterSpot.x;
      a.targetY = waterSpot.y;
      a.targetLabel = 'Water Source';
      return { state: 'drink', duration: 2.6 + Math.random() * 1.8 };
    }
    a.targetLabel = 'Grazing';
    return { state: 'graze', duration: 2.0 + Math.random() * 1.6 };
  }
  if ((roll -= restW) < 0) {
    a.targetLabel = 'Resting';
    return { state: 'rest', duration: 2.6 + Math.random() * 3.4 };
  }
  a.targetLabel = 'Sleeping';
  return { state: 'sleep', duration: 3.4 + Math.random() * 2.8 };
}

function pickWanderTarget(a: AnimalEntity, ctx: AnimalUpdateContext): void {
  const distFromHome = Math.hypot(a.tx - a.homeX, a.ty - a.homeY);
  if (distFromHome > 13) {
    a.targetX = a.homeX + (Math.random() - 0.5) * 3;
    a.targetY = a.homeY + (Math.random() - 0.5) * 3;
    a.state = 'return_to_habitat';
    a.targetLabel = 'Home Territory';
    a.stateTimer = 4.5;
    return;
  }

  let herdPullX = 0;
  let herdPullY = 0;
  if (a.species.herdFactor > 0.25) {
    let count = 0;
    for (let i = 0; i < ctx.neighbors.length; i++) {
      const n = ctx.neighbors[i];
      if (n !== a && !n.removed && n.species.id === a.species.id) {
        const d = Math.hypot(n.tx - a.tx, n.ty - a.ty);
        if (d > 2.2 && d < 10) {
          herdPullX += (n.tx - a.tx) * a.species.herdFactor * 0.45;
          herdPullY += (n.ty - a.ty) * a.species.herdFactor * 0.45;
          count++;
        }
      }
    }
    if (count > 0) {
      herdPullX /= count;
      herdPullY /= count;
    }
  }

  const angle = Math.random() * Math.PI * 2;
  const dist = a.species.sizeCategory === 'tiny' ? 1.8 + Math.random() * 2.8 : 2.8 + Math.random() * 4.8;
  a.targetX = a.tx + Math.cos(angle) * dist + herdPullX;
  a.targetY = a.ty + Math.sin(angle) * dist + herdPullY;
}

export function stepAnimalAI(
  a: AnimalEntity,
  dtSec: number,
  ctx: AnimalUpdateContext
): void {
  if (a.removed) return;
  const sp = a.species;
  const traits = getSpeciesEcologyTraits(sp);

  // Advance biological age, breeding cooldown, & needs
  const gameMinStep = Math.max(dtSec * 0.18, ctx.dtGameMin);
  a.ageGameMin += gameMinStep;
  if (a.ageStage === 'baby' && a.ageGameMin >= traits.maturityAgeMin) {
    a.ageStage = 'adult';
  }
  if (a.breedCooldownMin > 0) {
    a.breedCooldownMin = Math.max(0, a.breedCooldownMin - gameMinStep);
  }

  // Need decay
  const rateScale = dtSec * 0.25;
  a.needs.hunger = clamp(a.needs.hunger - rateScale * (a.state === 'run' || a.state === 'flee' ? 1.6 : 0.85), 0, 100);
  a.needs.thirst = clamp(a.needs.thirst - rateScale * (a.state === 'flee' ? 1.5 : 0.72), 0, 100);
  if (a.state === 'sleep' || a.state === 'rest' || a.state === 'seek_shelter') {
    a.needs.rest = clamp(a.needs.rest + dtSec * 3.4, 0, 100);
  } else {
    a.needs.rest = clamp(a.needs.rest - rateScale * 0.65, 0, 100);
  }

  // Digesting seed dispersal by herbivores/frugivores
  if (a.digestingSeedSpecies && ctx.eco) {
    a.seedDigestTimerMin -= gameMinStep;
    if (a.seedDigestTimerMin <= 0) {
      const seedId = a.digestingSeedSpecies;
      a.digestingSeedSpecies = undefined;
      ctx.eco.disperseSeedFromWildlife(a.tx, a.ty, seedId, false, ctx.currentGameMin);
      ctx.eco.depositOrganicWaste(a.tx, a.ty, 0.025, ctx.currentGameMin);
    }
  }

  const distToPlayer = Math.hypot(a.tx - ctx.playerX, a.ty - ctx.playerY);
  if (distToPlayer < sp.fleeRadius) {
    a.needs.safety = clamp(a.needs.safety - dtSec * 24, 0, 100);
  } else {
    a.needs.safety = clamp(a.needs.safety + dtSec * 4.5, 0, 100);
  }

  // Threat reaction check (player proximity or predator proximity for small herbivores)
  let nearestThreatX = ctx.playerX;
  let nearestThreatY = ctx.playerY;
  let isThreatened = distToPlayer < sp.fleeRadius;

  if (!isThreatened && traits.diet !== 'carnivore' && sp.sizeCategory !== 'large') {
    for (let i = 0; i < ctx.neighbors.length; i++) {
      const n = ctx.neighbors[i];
      if (n === a || n.removed) continue;
      if (getSpeciesEcologyTraits(n.species).preyIds.includes(sp.id)) {
        const d = Math.hypot(n.tx - a.tx, n.ty - a.ty);
        if (d < 4.5) {
          isThreatened = true;
          nearestThreatX = n.tx;
          nearestThreatY = n.ty;
          a.needs.safety = Math.min(a.needs.safety, 30);
          break;
        }
      }
    }
  }

  if (isThreatened && a.state !== 'flee') {
    if (sp.fleeStyle === 'defensive_curl') {
      a.state = 'rest';
      a.targetLabel = 'Defensive Curl';
      a.stateTimer = 2.4;
      a.vx = 0;
      a.vy = 0;
    } else {
      a.state = 'flee';
      a.targetLabel = 'Fleeing Threat';
      a.stateTimer = 2.6 + Math.random() * 1.4;
      const awayX = a.tx - nearestThreatX;
      const awayY = a.ty - nearestThreatY;
      const len = Math.hypot(awayX, awayY) || 1;
      let fleeX = a.tx + (awayX / len) * 6.5 + (Math.random() - 0.5) * 2.2;
      let fleeY = a.ty + (awayY / len) * 6.5 + (Math.random() - 0.5) * 2.2;

      if (sp.fleeStyle === 'dive_water') {
        const w = findNearbyWaterTarget(ctx.world, a.tx, a.ty, 7);
        if (w) {
          fleeX = w.x;
          fleeY = w.y;
        }
      }
      a.targetX = fleeX;
      a.targetY = fleeY;
    }
  } else if (
    distToPlayer < sp.alertRadius &&
    distToPlayer >= sp.fleeRadius &&
    a.state !== 'flee' &&
    a.state !== 'alert' &&
    a.state !== 'return_to_habitat'
  ) {
    a.state = 'alert';
    a.targetLabel = 'Alert';
    a.stateTimer = 1.0 + Math.random() * 0.8;
    a.vx = 0;
    a.vy = 0;
    const isoDx = ctx.playerX - a.tx - (ctx.playerY - a.ty);
    if (Math.abs(isoDx) > 0.1) a.facingRight = isoDx >= 0;
  }

  // Update dynamic target for predator chase
  if (a.state === 'forage' && a.preyTargetUid) {
    const prey = ctx.neighbors.find((n) => n.uid === a.preyTargetUid && !n.removed);
    if (prey) {
      a.targetX = prey.tx;
      a.targetY = prey.ty;
      if (Math.hypot(prey.tx - a.tx, prey.ty - a.ty) < 0.85) {
        a.needs.hunger = clamp(a.needs.hunger + 62, 0, 100);
        prey.removed = true;
        ctx.onPredationDeath?.(prey, a);
        ctx.eco?.depositOrganicWaste(prey.tx, prey.ty, 0.05, ctx.currentGameMin);
        a.preyTargetUid = undefined;
        a.state = 'eat';
        a.targetLabel = 'Feeding';
        a.stateTimer = 2.5;
      }
    } else {
      a.preyTargetUid = undefined;
    }
  }

  // State timer & transitions
  a.stateTimer -= dtSec;
  if (a.stateTimer <= 0) {
    if (a.state === 'flee') {
      const distHome = Math.hypot(a.tx - a.homeX, a.ty - a.homeY);
      if (distHome > 13) {
        a.state = 'return_to_habitat';
        a.targetX = a.homeX;
        a.targetY = a.homeY;
        a.targetLabel = 'Home Territory';
        a.stateTimer = 4.5;
      } else {
        a.state = 'idle';
        a.targetLabel = 'Idle';
        a.stateTimer = 1.0 + Math.random() * 1.3;
      }
    } else if (a.state === 'alert') {
      if (distToPlayer < sp.fleeRadius * 1.1) {
        a.state = 'flee';
        a.targetLabel = 'Fleeing';
        a.stateTimer = 2.4;
      } else {
        a.state = 'idle';
        a.targetLabel = 'Idle';
        a.stateTimer = 1.1;
      }
    } else if (
      a.state === 'wander' ||
      a.state === 'explore' ||
      a.state === 'walk' ||
      a.state === 'run' ||
      a.state === 'return_to_habitat' ||
      a.state === 'follow_parent' ||
      a.state === 'migrate'
    ) {
      a.state = 'idle';
      a.targetLabel = 'Idle';
      a.stateTimer = 0.9 + Math.random() * 1.8;
    } else {
      const next = pickWeightedBehavior(a, ctx);
      a.state = next.state;
      a.stateTimer = next.duration;
      if (a.state === 'wander' || a.state === 'explore') {
        pickWanderTarget(a, ctx);
      }
    }
  }

  const movingToTarget =
    a.state === 'wander' ||
    a.state === 'explore' ||
    a.state === 'walk' ||
    a.state === 'run' ||
    a.state === 'flee' ||
    a.state === 'return_to_habitat' ||
    a.state === 'follow_parent' ||
    a.state === 'migrate' ||
    ((a.state === 'drink' || a.state === 'graze' || a.state === 'forage' || a.state === 'seek_shelter' || a.state === 'socialize' || a.state === 'reproduce') &&
      Math.hypot(a.targetX - a.tx, a.targetY - a.ty) > 0.78);

  const isAirborne = (sp.canFly && a.state === 'flee') || sp.gait === 'fly';
  const nearbyProps = ctx.getNearbyProps ? ctx.getNearbyProps(a.tx, a.ty) : undefined;

  if (movingToTarget) {
    const dx = a.targetX - a.tx;
    const dy = a.targetY - a.ty;
    const dist = Math.hypot(dx, dy);

    if (dist < 0.78) {
      // Arrived at ecological target!
      a.vx = 0;
      a.vy = 0;
      if (a.state === 'drink') {
        a.needs.thirst = clamp(a.needs.thirst + dtSec * 36, 0, 100);
      } else if ((a.state === 'graze' || a.state === 'forage') && a.forageTargetId && ctx.eco) {
        const res = ctx.eco.consumeForageTarget(a.forageTargetId, ctx.currentGameMin);
        a.forageTargetId = undefined;
        if (res) {
          a.needs.hunger = clamp(a.needs.hunger + res.nutrition, 0, 100);
          if (res.seedSpeciesId && Math.random() < 0.55) {
            a.digestingSeedSpecies = res.seedSpeciesId;
            a.seedDigestTimerMin = 3.5 + Math.random() * 5.0;
          }
          a.state = 'eat';
          a.stateTimer = 2.0;
        }
      } else if (a.state === 'reproduce') {
        const mate = findNearbyMate(a, ctx.neighbors, 2.4);
        if (mate && a.breedCooldownMin <= 0 && (!ctx.canReproduceInRegion || ctx.canReproduceInRegion(a))) {
          a.breedCooldownMin = traits.breedCooldownMin;
          mate.breedCooldownMin = traits.breedCooldownMin;
          a.needs.hunger = Math.max(25, a.needs.hunger - 14);
          ctx.onSpawnOffspring?.(a, mate);
        }
        a.state = 'care_offspring';
        a.stateTimer = 2.4;
      } else if (a.state === 'socialize') {
        a.needs.social = clamp(a.needs.social + 35, 0, 100);
      } else if (a.state !== 'seek_shelter') {
        a.state = 'idle';
        a.stateTimer = 1.0 + Math.random() * 1.4;
      }
    } else {
      let speed =
        a.state === 'flee' || a.state === 'run' || (a.state === 'forage' && a.preyTargetUid)
          ? sp.runSpeed
          : sp.walkSpeed;
      if (a.ageStage === 'baby') speed *= 0.85;

      if (sp.gait === 'hop' && a.state !== 'flee') {
        a.hopPhase += dtSec * 6.5;
        speed *= 0.45 + Math.max(0.15, Math.sin(a.hopPhase)) * 0.85;
      }

      const baseAng = Math.atan2(dy, dx);
      const stepDist = speed * dtSec;
      const probeOffsets = [0, 0.58, -0.58, 1.15, -1.15];
      let moved = false;

      for (let pi = 0; pi < probeOffsets.length; pi++) {
        const ang = baseAng + probeOffsets[pi];
        const stepX = Math.cos(ang) * stepDist;
        const stepY = Math.sin(ang) * stepDist;
        const nx = a.tx + stepX;
        const ny = a.ty + stepY;
        const ngx = Math.floor(nx);
        const ngy = Math.floor(ny);
        if (
          isAnimalTilePassable(
            sp,
            ctx.world,
            ctx.worldState,
            ngx,
            ngy,
            a.elevTier,
            isAirborne,
            nearbyProps,
            ctx.getEffectivePropRadius,
            nx,
            ny
          )
        ) {
          a.tx = nx;
          a.ty = ny;
          a.vx = stepX / Math.max(0.001, dtSec);
          a.vy = stepY / Math.max(0.001, dtSec);
          a.elevTier = ctx.world.elevTier[ngy * ctx.world.size + ngx];
          const isoDx = stepX - stepY;
          if (Math.abs(isoDx) > 0.004) a.facingRight = isoDx >= 0;
          moved = true;
          break;
        }
      }

      if (!moved) {
        if (a.state === 'flee') {
          const altAngle = Math.random() * Math.PI * 2;
          a.targetX = a.tx + Math.cos(altAngle) * 5;
          a.targetY = a.ty + Math.sin(altAngle) * 5;
        } else {
          a.forageTargetId = undefined;
          a.preyTargetUid = undefined;
          a.state = 'idle';
          a.stateTimer = 0.8 + Math.random() * 1.1;
          a.vx = 0;
          a.vy = 0;
        }
      }
    }
  } else {
    a.vx = 0;
    a.vy = 0;
    if (a.state === 'eat' || a.state === 'graze') {
      a.needs.hunger = clamp(a.needs.hunger + dtSec * 8.0, 0, 100);
    } else if (a.state === 'drink') {
      a.needs.thirst = clamp(a.needs.thirst + dtSec * 25.0, 0, 100);
    } else if (a.state === 'socialize' || a.state === 'care_offspring') {
      a.needs.social = clamp(a.needs.social + dtSec * 14.0, 0, 100);
    }
  }

  const targetLift =
    sp.gait === 'fly'
      ? a.state === 'rest' || a.state === 'sleep'
        ? 0
        : 10 + Math.sin(a.animTimer * 4.5) * 3
      : isAirborne
        ? 22
        : 0;
  a.flyLiftPx += (targetLift - a.flyLiftPx) * Math.min(1, dtSec * 5.5);

  a.animTimer += dtSec;
  let frameName: AnimalFrameName = 'idle';
  if (a.state === 'rest' || a.state === 'sleep' || a.state === 'seek_shelter') {
    frameName = 'rest';
  } else if (a.state === 'eat' || a.state === 'graze' || a.state === 'drink') {
    frameName = Math.floor(a.animTimer * 2.2) % 2 === 0 ? 'rest' : 'idle';
  } else if (movingToTarget || isAirborne) {
    const rate = a.state === 'flee' ? 9.5 : 5.5;
    frameName = Math.floor(a.animTimer * rate) % 2 === 0 ? 'move_a' : 'move_b';
  }

  if (frameName !== a.frameName) {
    a.frameName = frameName;
    a.sprite.setTexture(getAnimalTextureKey(sp.id, frameName));
  }

  const idx = Math.floor(a.ty) * ctx.world.size + Math.floor(a.tx);
  const inWater =
    idx >= 0 &&
    idx < ctx.world.waterType.length &&
    ctx.world.waterType[idx] !== WaterType.None &&
    !isAirborne;
  const spPos = tileToScreen(a.tx, a.ty, a.elevTier - (inWater ? 0.22 : 0));
  const babyScale = a.ageStage === 'baby' ? 0.68 : 1.0;

  const nextDepth = computeGroundDepth(a.tx, a.ty, isAirborne ? 1.5 : 0.14);
  a.sprite.setPosition(
    Math.round(spPos.x),
    Math.round(spPos.y - a.flyLiftPx + (inWater ? 3 : 0))
  );
  if (a.sprite.flipX !== !a.facingRight) a.sprite.setFlipX(!a.facingRight);
  if (a.sprite.scaleX !== babyScale) a.sprite.setScale(babyScale);
  if (Math.abs(a.sprite.depth - nextDepth) > 0.08) a.sprite.setDepth(nextDepth);

  const baseShadow =
    sp.sizeCategory === 'large'
      ? 1.1
      : sp.sizeCategory === 'medium'
        ? 0.85
        : sp.sizeCategory === 'small'
          ? 0.65
          : 0.45;
  const shScale = baseShadow * babyScale;
  const shDepth = -50000 + computeGroundDepth(a.tx, a.ty) * 0.01;
  a.shadow
    .setPosition(Math.round(spPos.x), Math.round(spPos.y + 1))
    .setAlpha(inWater ? 0.16 : Math.max(0.14, 0.36 - a.flyLiftPx * 0.008));
  if (a.shadow.scaleX !== shScale) a.shadow.setScale(shScale);
  if (Math.abs(a.shadow.depth - shDepth) > 0.08) a.shadow.setDepth(shDepth);
}
