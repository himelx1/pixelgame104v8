import { BALANCE_CONFIG } from '../config/balanceConfig';
import type { ResourceNodeState } from './WorldStateManager';
import type { SeasonId } from './SeasonalManager';
import type { VegetationInstance } from '../world/types';

export type PlantVisibleProduceState = 'ready' | 'budding' | 'regrowing' | 'bare' | 'depleted';
export type SeasonalSuitability = 'ideal' | 'slow' | 'dormant';

/**
 * V8 Universal Per-Plant Lifecycle State
 * Shared conceptual state model across naturally generated wild world plants
 * AND player-planted farm crops.
 */
export interface UniversalPlantState {
  readonly plantId: string;
  readonly speciesId: string;
  readonly source: 'wild' | 'farm';
  readonly tileX: number;
  readonly tileY: number;
  /** Normalized growth stage 0..4 (0=seed/just-cut, 1=sprout, 2=growing, 3=budding, 4=mature/ready) */
  readonly growthStage: 0 | 1 | 2 | 3 | 4;
  readonly harvestable: boolean;
  readonly harvestCount: number;
  /** Game-clock cooldown duration in in-game minutes (0 for permanent/non-renewable pickups) */
  readonly cooldownGameMin: number;
  /** Normalized regrowth progress [0..1] */
  readonly regrowthProgress: number;
  /** Remaining game-clock minutes until ready (0 when harvestable) */
  readonly remainingGameMin: number;
  readonly lastHarvestGameMin?: number;
  readonly seasonalSuitability: SeasonalSuitability;
  readonly visibleProduceState: PlantVisibleProduceState;
  readonly permanentDepleteOnHarvest: boolean;
  /** Visual scale multiplier for smooth multi-stage wild regrowth rendering */
  readonly regrowthScaleMult: number;
  /** Concise feedback string for HUD / target sublabel */
  readonly statusText: string;
}

/**
 * Format in-game minutes compactly for player-facing HUD cooldown labels.
 */
export function formatGameDuration(minutes: number): string {
  const m = Math.max(0, Math.ceil(minutes));
  if (m <= 0) return 'ready';
  const days = Math.floor(m / 1440);
  const remH = Math.floor((m % 1440) / 60);
  const remM = m % 60;
  if (days >= 1) {
    return remH > 0 ? `${days}d ${remH}h` : `${days}d`;
  }
  if (remH >= 1) {
    return remM >= 15 ? `${remH}h ${remM}m` : `${remH}h`;
  }
  return `${m}m`;
}

/**
 * Determine whether a wild resource node should permanently deplete on harvest
 * (non-renewable resources such as ancient relics & mined rocks/ores).
 */
export function isNonRenewableGatherNode(prop: VegetationInstance): boolean {
  if (prop.resourceKind === 'relic_pickup') return true;
  if (
    prop.resourceKind === 'rock' ||
    prop.resourceKind === 'coal_rock' ||
    prop.resourceKind === 'copper_rock' ||
    prop.resourceKind === 'iron_rock' ||
    prop.resourceKind === 'tin_rock' ||
    prop.resourceKind === 'silver_rock' ||
    prop.resourceKind === 'gold_rock' ||
    prop.resourceKind === 'crystal_rock' ||
    prop.resourceKind === 'mineral_rock'
  ) {
    return true;
  }
  return false;
}

/**
 * Resolve guaranteed valid cooldown duration (in in-game minutes) for any wild harvestable node.
 * Eliminates repeated-harvesting bugs caused by omitted or zero `regenGameMin` values
 * (such as shoreline cattails or legacy migrated nodes).
 */
export function resolveWildCooldownGameMin(prop: VegetationInstance): number {
  if (isNonRenewableGatherNode(prop)) return 0;

  const ic = BALANCE_CONFIG.INTERACTION;
  if (typeof prop.regenGameMin === 'number' && prop.regenGameMin > 0) {
    // Give rare magic flora a slightly longer natural recharge floor
    if (prop.resourceKind === 'magic_flora') {
      return Math.max(prop.regenGameMin, 1440);
    }
    return prop.regenGameMin;
  }

  switch (prop.resourceKind) {
    case 'fruit_tree':
    case 'banana_tree':
    case 'coconut_palm':
      return ic.FRUIT_REGEN_GAME_MIN;
    case 'berry_bush':
      return ic.BERRY_REGEN_GAME_MIN;
    case 'wild_fruit':
      return prop.kind === 'tree' ? ic.FRUIT_REGEN_GAME_MIN : ic.BERRY_REGEN_GAME_MIN;
    case 'carrot':
    case 'potato':
    case 'tomato':
    case 'cabbage':
    case 'corn':
    case 'onion':
    case 'mushroom':
    case 'wild_crop':
      return ic.VEG_REGEN_GAME_MIN;
    case 'magic_flora':
      return 1440;
    case 'fiber':
    case 'herb':
    case 'branch':
    case 'stone_pickup':
      return ic.GROUND_REGEN_GAME_MIN;
    default:
      return 0;
  }
}

/**
 * Resolve regen cooldown duration directly from a persisted nodeId prefix (used by WorldStateManager.collectRegrownNodes).
 */
export function resolveCooldownFromNodeId(
  nodeId: string,
  storedCooldown?: number
): number {
  if (typeof storedCooldown === 'number' && storedCooldown > 0) {
    return storedCooldown;
  }
  const ic = BALANCE_CONFIG.INTERACTION;
  if (
    nodeId.startsWith('tf_') ||
    nodeId.startsWith('tfb_') ||
    nodeId.startsWith('tfc_') ||
    nodeId.startsWith('v5t_') ||
    nodeId.startsWith('tr_') // V6 fruit/banana/coconut trees share tr_ prefix
  ) {
    return ic.FRUIT_REGEN_GAME_MIN;
  }
  if (nodeId.startsWith('bb_') || nodeId.startsWith('v5f_')) return ic.BERRY_REGEN_GAME_MIN;
  if (nodeId.startsWith('vg_') || nodeId.startsWith('v5v_')) return ic.VEG_REGEN_GAME_MIN;
  if (nodeId.startsWith('v5m_')) return 1440;
  if (
    nodeId.startsWith('gr_') ||
    nodeId.startsWith('ct_') ||
    nodeId.startsWith('bm_') ||
    nodeId.startsWith('bs_')
  ) {
    return ic.GROUND_REGEN_GAME_MIN;
  }
  return 0;
}

/**
 * Evaluate seasonal suitability multiplier for wild flora regrowth.
 * Cold winter slows warm-season crops/fruits naturally without hard-locking survival essentials.
 */
export function evaluateWildSeasonalSuitability(
  prop: VegetationInstance,
  season?: SeasonId
): { suitability: SeasonalSuitability; rateMult: number } {
  if (!season) return { suitability: 'ideal', rateMult: 1.0 };
  if (season === 'winter') {
    if (
      prop.resourceKind === 'fruit_tree' ||
      prop.resourceKind === 'berry_bush' ||
      prop.resourceKind === 'tomato' ||
      prop.resourceKind === 'corn' ||
      prop.resourceKind === 'wild_fruit' ||
      prop.resourceKind === 'wild_crop'
    ) {
      return { suitability: 'slow', rateMult: 0.6 };
    }
  } else if (season === 'spring') {
    if (
      prop.resourceKind === 'herb' ||
      prop.resourceKind === 'fiber' ||
      prop.resourceKind === 'berry_bush' ||
      prop.resourceKind === 'mushroom'
    ) {
      return { suitability: 'ideal', rateMult: 1.15 };
    }
  }
  return { suitability: 'ideal', rateMult: 1.0 };
}

/**
 * Compute authoritative universal lifecycle state for a naturally generated wild plant/node.
 * Runs in O(1) directly from game-clock timestamp diff so unloaded chunks require zero CPU!
 */
export function resolveWildPlantState(
  prop: VegetationInstance,
  nodeState: ResourceNodeState | undefined,
  currentTotalGameMin: number,
  season?: SeasonId
): UniversalPlantState {
  const permanent = isNonRenewableGatherNode(prop);
  const speciesId = prop.dropItemId ?? prop.resourceKind;
  const harvestCount = nodeState?.harvestCount ?? (nodeState?.harvestedAtGameMin !== undefined ? 1 : 0);
  const { suitability, rateMult } = evaluateWildSeasonalSuitability(prop, season);

  if (nodeState?.depleted || nodeState?.isStump) {
    return {
      plantId: prop.nodeId,
      speciesId,
      source: 'wild',
      tileX: prop.tileX,
      tileY: prop.tileY,
      growthStage: 0,
      harvestable: false,
      harvestCount,
      cooldownGameMin: 0,
      regrowthProgress: 0,
      remainingGameMin: 0,
      lastHarvestGameMin: nodeState?.harvestedAtGameMin,
      seasonalSuitability: suitability,
      visibleProduceState: 'depleted',
      permanentDepleteOnHarvest: true,
      regrowthScaleMult: 1,
      statusText: nodeState.isStump ? 'Tree Stump' : 'Depleted',
    };
  }

  const baseCooldown = nodeState?.cooldownGameMin ?? resolveWildCooldownGameMin(prop);
  const effectiveCooldown = baseCooldown > 0 ? Math.round(baseCooldown / rateMult) : 0;
  const lastHarvest = nodeState?.harvestedAtGameMin;

  if (lastHarvest !== undefined && (effectiveCooldown > 0 || permanent)) {
    if (permanent) {
      return {
        plantId: prop.nodeId,
        speciesId,
        source: 'wild',
        tileX: prop.tileX,
        tileY: prop.tileY,
        growthStage: 0,
        harvestable: false,
        harvestCount: Math.max(1, harvestCount),
        cooldownGameMin: 0,
        regrowthProgress: 0,
        remainingGameMin: 0,
        lastHarvestGameMin: lastHarvest,
        seasonalSuitability: suitability,
        visibleProduceState: 'depleted',
        permanentDepleteOnHarvest: true,
        regrowthScaleMult: 1,
        statusText: 'Collected',
      };
    }

    const elapsed = Math.max(0, currentTotalGameMin - lastHarvest);
    if (elapsed < effectiveCooldown) {
      const progress = Math.max(0, Math.min(0.999, elapsed / effectiveCooldown));
      const remaining = Math.max(1, effectiveCooldown - elapsed);
      let stage: 0 | 1 | 2 | 3 = 0;
      let vis: PlantVisibleProduceState = 'bare';
      let scaleMult = 0.78;
      if (progress >= 0.72) {
        stage = 3;
        vis = 'budding';
        scaleMult = 0.96;
      } else if (progress >= 0.38) {
        stage = 2;
        vis = 'regrowing';
        scaleMult = 0.89;
      } else if (progress >= 0.14) {
        stage = 1;
        vis = 'regrowing';
        scaleMult = 0.83;
      }
      // Keep full trees at full trunk scale while fruit buds regenerate
      if (prop.kind === 'tree') scaleMult = 1.0;

      const pct = Math.floor(progress * 100);
      const labelWord = stage === 3 ? 'Budding' : 'Regrowing';
      return {
        plantId: prop.nodeId,
        speciesId,
        source: 'wild',
        tileX: prop.tileX,
        tileY: prop.tileY,
        growthStage: stage,
        harvestable: false,
        harvestCount: Math.max(1, harvestCount),
        cooldownGameMin: effectiveCooldown,
        regrowthProgress: progress,
        remainingGameMin: remaining,
        lastHarvestGameMin: lastHarvest,
        seasonalSuitability: suitability,
        visibleProduceState: vis,
        permanentDepleteOnHarvest: false,
        regrowthScaleMult: scaleMult,
        statusText: `${labelWord} · ${pct}% (~${formatGameDuration(remaining)})`,
      };
    }
  }

  return {
    plantId: prop.nodeId,
    speciesId,
    source: 'wild',
    tileX: prop.tileX,
    tileY: prop.tileY,
    growthStage: 4,
    harvestable: true,
    harvestCount,
    cooldownGameMin: effectiveCooldown,
    regrowthProgress: 1,
    remainingGameMin: 0,
    lastHarvestGameMin: lastHarvest,
    seasonalSuitability: suitability,
    visibleProduceState: 'ready',
    permanentDepleteOnHarvest: permanent,
    regrowthScaleMult: 1,
    statusText: 'Ready to harvest',
  };
}

/**
 * Convenience helper for player-facing harvest lock validation.
 */
export function isWildNodeOnCooldown(
  prop: VegetationInstance,
  nodeState: ResourceNodeState | undefined,
  currentTotalGameMin: number,
  season?: SeasonId
): boolean {
  const st = resolveWildPlantState(prop, nodeState, currentTotalGameMin, season);
  return !st.harvestable;
}
