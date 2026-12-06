import { DEFAULT_V6_CONFIG } from '../config/worldGenV6Config';
import { generateLegacyChunkVegetation } from './legacy/LegacyVegetationGeneratorV5';
import { VegetationInstance, WorldData } from './types';
import { generateV6ChunkVegetation } from './v6/ForestAndPlantEngine';

import { resolveCooldownFromNodeId } from '../systems/PlantLifecycleSystem';

export const TREE_SILHOUETTE_COUNT = 4;

/**
 * Resolve natural regeneration duration (in game minutes) directly from a stable nodeId prefix.
 */
export function getRegenMinutesForNodeId(nodeId: string, storedCooldown?: number): number {
  return resolveCooldownFromNodeId(nodeId, storedCooldown);
}

/**
 * Deterministically generate all trees, geological boulders/ores, bushes, wild flora & pickups
 * for a 32x32 chunk, seamlessly dispatching V6 worlds vs legacy V3-V5 saves.
 */
export function generateChunkVegetation(
  world: WorldData,
  chunkX: number,
  chunkY: number
): VegetationInstance[] {
  if ((world.worldGenVersion ?? 3) >= 6) {
    return generateV6ChunkVegetation(
      world,
      chunkX,
      chunkY,
      world.v6Data?.config ?? DEFAULT_V6_CONFIG
    );
  }
  return generateLegacyChunkVegetation(world, chunkX, chunkY);
}
