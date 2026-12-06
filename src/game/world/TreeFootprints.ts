import { TreeVariant, VegetationInstance } from './types';

/**
 * V8 Independent Tree Footprint Specification.
 * Cleanly separates visual sprite dimensions, canopy occlusion bounds,
 * trunk geometry, physical collision radius, player interaction range,
 * and procedural placement spacing so trees can grow closely in natural
 * clusters while letting the player walk smoothly beneath and between canopies.
 */
export interface TreeFootprintSpec {
  /** Logical species/silhouette group label */
  readonly id: string;
  /** Approximate art-pixel width & height at 1x (multiply by ART_SCALE=2 for screen px) */
  readonly spriteArtW: number;
  readonly spriteArtH: number;
  /** Visual canopy half-width in screen pixels (used for player-behind-canopy fade) */
  readonly canopyHalfWidthPx: number;
  /** Vertical canopy zone above trunk anchor in screen pixels [bottomPx, topPx] */
  readonly canopyMinHeightPx: number;
  readonly canopyMaxHeightPx: number;
  /** Visual trunk base radius in isometric tiles */
  readonly trunkRadiusTiles: number;
  /** Tight solid collision radius around trunk base ONLY (never full canopy) */
  readonly collisionRadiusTiles: number;
  /** Generous chop/harvest interaction reach around trunk */
  readonly interactionRadiusTiles: number;
  /** Minimum preferred spacing to neighboring mature tree in standard forest (tiles) */
  readonly placementRadiusTiles: number;
  /** Shadow sprite scale multiplier */
  readonly shadowScale: number;
  /** True if player can comfortably walk behind/under the overhanging crown */
  readonly allowsUnderCanopyWalk: boolean;
}

const DEFAULT_FOOTPRINT: TreeFootprintSpec = {
  id: 'woodland',
  spriteArtW: 36,
  spriteArtH: 46,
  canopyHalfWidthPx: 30,
  canopyMinHeightPx: 20,
  canopyMaxHeightPx: 86,
  trunkRadiusTiles: 0.14,
  collisionRadiusTiles: 0.17,
  interactionRadiusTiles: 1.55,
  placementRadiusTiles: 1.55,
  shadowScale: 0.88,
  allowsUnderCanopyWalk: true,
};

export const TREE_FOOTPRINTS: Record<TreeVariant | 'apple' | 'banana' | 'coconut', TreeFootprintSpec> = {
  normal_green: {
    ...DEFAULT_FOOTPRINT,
    id: 'normal_green',
    spriteArtW: 36,
    spriteArtH: 46,
    canopyHalfWidthPx: 30,
    canopyMinHeightPx: 22,
    canopyMaxHeightPx: 84,
    trunkRadiusTiles: 0.14,
    collisionRadiusTiles: 0.17,
    placementRadiusTiles: 1.5,
    shadowScale: 0.88,
  },
  normal_deep: {
    ...DEFAULT_FOOTPRINT,
    id: 'normal_deep',
    spriteArtW: 36,
    spriteArtH: 50,
    canopyHalfWidthPx: 31,
    canopyMinHeightPx: 24,
    canopyMaxHeightPx: 92,
    trunkRadiusTiles: 0.15,
    collisionRadiusTiles: 0.18,
    placementRadiusTiles: 1.55,
    shadowScale: 0.92,
  },
  oak: {
    ...DEFAULT_FOOTPRINT,
    id: 'oak',
    spriteArtW: 42,
    spriteArtH: 48,
    canopyHalfWidthPx: 36,
    canopyMinHeightPx: 20,
    canopyMaxHeightPx: 88,
    trunkRadiusTiles: 0.18,
    collisionRadiusTiles: 0.21,
    interactionRadiusTiles: 1.65,
    placementRadiusTiles: 1.85,
    shadowScale: 1.04,
  },
  birch: {
    ...DEFAULT_FOOTPRINT,
    id: 'birch',
    spriteArtW: 28,
    spriteArtH: 50,
    canopyHalfWidthPx: 22,
    canopyMinHeightPx: 24,
    canopyMaxHeightPx: 92,
    trunkRadiusTiles: 0.11,
    collisionRadiusTiles: 0.14,
    placementRadiusTiles: 1.28,
    shadowScale: 0.72,
  },
  pine: {
    ...DEFAULT_FOOTPRINT,
    id: 'pine',
    spriteArtW: 30,
    spriteArtH: 52,
    canopyHalfWidthPx: 24,
    canopyMinHeightPx: 14,
    canopyMaxHeightPx: 96,
    trunkRadiusTiles: 0.12,
    collisionRadiusTiles: 0.16,
    placementRadiusTiles: 1.32,
    shadowScale: 0.78,
  },
  pine_snow: {
    ...DEFAULT_FOOTPRINT,
    id: 'pine_snow',
    spriteArtW: 30,
    spriteArtH: 52,
    canopyHalfWidthPx: 24,
    canopyMinHeightPx: 14,
    canopyMaxHeightPx: 96,
    trunkRadiusTiles: 0.12,
    collisionRadiusTiles: 0.16,
    placementRadiusTiles: 1.35,
    shadowScale: 0.8,
  },
  autumn_orange: {
    ...DEFAULT_FOOTPRINT,
    id: 'autumn_orange',
    spriteArtW: 36,
    spriteArtH: 46,
    canopyHalfWidthPx: 30,
    canopyMinHeightPx: 22,
    canopyMaxHeightPx: 84,
    trunkRadiusTiles: 0.14,
    collisionRadiusTiles: 0.17,
    placementRadiusTiles: 1.5,
    shadowScale: 0.88,
  },
  autumn_yellow: {
    ...DEFAULT_FOOTPRINT,
    id: 'autumn_yellow',
    spriteArtW: 36,
    spriteArtH: 46,
    canopyHalfWidthPx: 30,
    canopyMinHeightPx: 22,
    canopyMaxHeightPx: 84,
    trunkRadiusTiles: 0.14,
    collisionRadiusTiles: 0.17,
    placementRadiusTiles: 1.5,
    shadowScale: 0.88,
  },
  jungle_canopy: {
    ...DEFAULT_FOOTPRINT,
    id: 'jungle_canopy',
    spriteArtW: 40,
    spriteArtH: 54,
    canopyHalfWidthPx: 35,
    canopyMinHeightPx: 28,
    canopyMaxHeightPx: 100,
    trunkRadiusTiles: 0.15,
    collisionRadiusTiles: 0.17,
    interactionRadiusTiles: 1.6,
    placementRadiusTiles: 1.38,
    shadowScale: 0.96,
  },
  swamp_willow: {
    ...DEFAULT_FOOTPRINT,
    id: 'swamp_willow',
    spriteArtW: 38,
    spriteArtH: 46,
    canopyHalfWidthPx: 32,
    canopyMinHeightPx: 16,
    canopyMaxHeightPx: 84,
    trunkRadiusTiles: 0.15,
    collisionRadiusTiles: 0.18,
    placementRadiusTiles: 1.58,
    shadowScale: 0.92,
  },
  desert_dry: {
    ...DEFAULT_FOOTPRINT,
    id: 'desert_dry',
    spriteArtW: 36,
    spriteArtH: 38,
    canopyHalfWidthPx: 30,
    canopyMinHeightPx: 18,
    canopyMaxHeightPx: 70,
    trunkRadiusTiles: 0.13,
    collisionRadiusTiles: 0.16,
    placementRadiusTiles: 1.75,
    shadowScale: 0.84,
  },
  desert_sparse: {
    ...DEFAULT_FOOTPRINT,
    id: 'desert_sparse',
    spriteArtW: 30,
    spriteArtH: 34,
    canopyHalfWidthPx: 22,
    canopyMinHeightPx: 16,
    canopyMaxHeightPx: 62,
    trunkRadiusTiles: 0.12,
    collisionRadiusTiles: 0.15,
    placementRadiusTiles: 1.65,
    shadowScale: 0.72,
  },
  snow_frosted: {
    ...DEFAULT_FOOTPRINT,
    id: 'snow_frosted',
    spriteArtW: 36,
    spriteArtH: 46,
    canopyHalfWidthPx: 30,
    canopyMinHeightPx: 20,
    canopyMaxHeightPx: 84,
    trunkRadiusTiles: 0.14,
    collisionRadiusTiles: 0.17,
    placementRadiusTiles: 1.52,
    shadowScale: 0.88,
  },
  winter_bare: {
    ...DEFAULT_FOOTPRINT,
    id: 'winter_bare',
    spriteArtW: 34,
    spriteArtH: 44,
    canopyHalfWidthPx: 24,
    canopyMinHeightPx: 20,
    canopyMaxHeightPx: 80,
    trunkRadiusTiles: 0.13,
    collisionRadiusTiles: 0.16,
    placementRadiusTiles: 1.48,
    shadowScale: 0.72,
  },
  volcanic_scorched: {
    ...DEFAULT_FOOTPRINT,
    id: 'volcanic_scorched',
    spriteArtW: 30,
    spriteArtH: 42,
    canopyHalfWidthPx: 20,
    canopyMinHeightPx: 18,
    canopyMaxHeightPx: 76,
    trunkRadiusTiles: 0.14,
    collisionRadiusTiles: 0.17,
    placementRadiusTiles: 1.62,
    shadowScale: 0.74,
  },
  apple: {
    ...DEFAULT_FOOTPRINT,
    id: 'apple',
    spriteArtW: 36,
    spriteArtH: 46,
    canopyHalfWidthPx: 30,
    canopyMinHeightPx: 20,
    canopyMaxHeightPx: 84,
    trunkRadiusTiles: 0.14,
    collisionRadiusTiles: 0.17,
    interactionRadiusTiles: 1.65,
    placementRadiusTiles: 1.52,
    shadowScale: 0.88,
  },
  banana: {
    ...DEFAULT_FOOTPRINT,
    id: 'banana',
    spriteArtW: 30,
    spriteArtH: 40,
    canopyHalfWidthPx: 24,
    canopyMinHeightPx: 18,
    canopyMaxHeightPx: 72,
    trunkRadiusTiles: 0.12,
    collisionRadiusTiles: 0.15,
    interactionRadiusTiles: 1.6,
    placementRadiusTiles: 1.25,
    shadowScale: 0.76,
  },
  coconut: {
    ...DEFAULT_FOOTPRINT,
    id: 'coconut',
    spriteArtW: 34,
    spriteArtH: 46,
    canopyHalfWidthPx: 26,
    canopyMinHeightPx: 26,
    canopyMaxHeightPx: 86,
    trunkRadiusTiles: 0.12,
    collisionRadiusTiles: 0.14,
    interactionRadiusTiles: 1.6,
    placementRadiusTiles: 1.35,
    shadowScale: 0.76,
  },
};

/**
 * Resolve the V8 footprint specification for any VegetationInstance tree.
 */
export function getTreeFootprintForProp(prop: VegetationInstance): TreeFootprintSpec {
  if (prop.resourceKind === 'banana_tree') return TREE_FOOTPRINTS.banana;
  if (prop.resourceKind === 'coconut_palm') return TREE_FOOTPRINTS.coconut;
  if (prop.resourceKind === 'fruit_tree') return TREE_FOOTPRINTS.apple;
  if (prop.treeVariant && TREE_FOOTPRINTS[prop.treeVariant]) {
    return TREE_FOOTPRINTS[prop.treeVariant];
  }
  const key = prop.textureKey;
  if (key.includes('banana')) return TREE_FOOTPRINTS.banana;
  if (key.includes('coconut')) return TREE_FOOTPRINTS.coconut;
  if (key.includes('apple')) return TREE_FOOTPRINTS.apple;
  if (key.includes('birch')) return TREE_FOOTPRINTS.birch;
  if (key.includes('pine_snow')) return TREE_FOOTPRINTS.pine_snow;
  if (key.includes('pine')) return TREE_FOOTPRINTS.pine;
  if (key.includes('oak')) return TREE_FOOTPRINTS.oak;
  if (key.includes('jungle')) return TREE_FOOTPRINTS.jungle_canopy;
  if (key.includes('willow')) return TREE_FOOTPRINTS.swamp_willow;
  if (key.includes('desert_sparse')) return TREE_FOOTPRINTS.desert_sparse;
  if (key.includes('desert')) return TREE_FOOTPRINTS.desert_dry;
  if (key.includes('volcanic')) return TREE_FOOTPRINTS.volcanic_scorched;
  if (key.includes('snow_frosted')) return TREE_FOOTPRINTS.snow_frosted;
  if (key.includes('winter_bare')) return TREE_FOOTPRINTS.winter_bare;
  return DEFAULT_FOOTPRINT;
}

/**
 * Safely clamp any legacy oversized tree collision radius to its compact V8 trunk radius
 * so existing V3-V6 saves immediately gain walk-under-canopy freedom without losing trees.
 */
export function resolveCompactTreeCollisionRadius(
  prop: VegetationInstance,
  stageScale = 1
): number {
  if (prop.kind !== 'tree') return prop.collisionRadius;
  const fp = getTreeFootprintForProp(prop);
  const clampedBase = Math.min(prop.collisionRadius || fp.collisionRadiusTiles, fp.collisionRadiusTiles);
  return Math.max(0.11, clampedBase * Math.min(1.15, Math.max(0.65, stageScale)));
}
