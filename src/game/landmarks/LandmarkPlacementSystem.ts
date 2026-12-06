import { getBuildingDef, getRotatedBuildingMetrics } from '../buildings/BuildingCatalog';
import { createMulberry32, hashCoords32 } from '../math/SeedManager';
import { TreasureRarity } from '../loot/TreasureLootSystem';
import { V72LandmarkInstance, WorldStateManager } from '../systems/WorldStateManager';
import { BiomeId, TileFlag, WaterType, WorldData } from '../world/types';
import { V72_LANDMARK_CATALOG } from './LandmarkCatalog';

function seedToUint32(seed: string, salt: number): number {
  let h = 2166136261 ^ salt;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function isFlatDrySite(
  world: WorldData,
  gx0: number,
  gy0: number,
  w: number,
  h: number,
  maxSlopeDelta = 0
): boolean {
  const s = world.size;
  if (gx0 < 20 || gy0 < 20 || gx0 + w >= s - 20 || gy0 + h >= s - 20) return false;
  let minT = 999;
  let maxT = -999;
  for (let dy = 0; dy < h; dy++) {
    for (let dx = 0; dx < w; dx++) {
      const idx = (gy0 + dy) * s + (gx0 + dx);
      if (world.waterType[idx] !== WaterType.None) return false;
      if ((world.tileFlags[idx] & TileFlag.Lava) !== 0) return false;
      const t = world.elevTier[idx];
      if (t < minT) minT = t;
      if (t > maxT) maxT = t;
    }
  }
  return maxT - minT <= maxSlopeDelta;
}

/**
 * Find a safe, dry, non-lava, flat 2x2 site near spawn for the player's Starter House
 * without altering any V6 terrain or global water elevation.
 */
export function findStarterHouseSite(
  world: WorldData,
  worldState: WorldStateManager
): { tileX: number; tileY: number; elevTier: number } | null {
  const def = getBuildingDef('starter_house');
  if (!def) return null;
  const metrics = getRotatedBuildingMetrics(def, 0);
  const sx = Math.floor(world.spawn.tileX);
  const sy = Math.floor(world.spawn.tileY);

  // Spiral outward cleanly around spawn
  for (let r = 2; r <= 24; r++) {
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
        const gx = sx + dx;
        const gy = sy + dy;
        if (!isFlatDrySite(world, gx, gy, metrics.footprintW, metrics.footprintH, 0)) continue;

        // Verify exterior entrance tile is also dry & walkable
        const ex = gx + metrics.entranceDX;
        const ey = gy + metrics.entranceDY;
        if (!isFlatDrySite(world, ex, ey, 1, 1, 0)) continue;

        const bIdx = gy * world.size + gx;
        const eIdx = ey * world.size + ex;
        if (Math.abs(world.elevTier[bIdx] - world.elevTier[eIdx]) > 1) continue;

        // Avoid overlapping pre-existing placed objects
        let clear = true;
        for (const obj of worldState.placedObjects.values()) {
          if (
            obj.tileX >= gx - 0.5 &&
            obj.tileX <= gx + metrics.footprintW + 0.5 &&
            obj.tileY >= gy - 0.5 &&
            obj.tileY <= gy + metrics.footprintH + 0.5
          ) {
            clear = false;
            break;
          }
        }
        if (!clear) continue;

        return { tileX: gx, tileY: gy, elevTier: world.elevTier[bIdx] };
      }
    }
  }
  return null;
}

/**
 * Deterministic generator adapting all 18 V7.2 Landmark types + 6 rarity Treasure Chests
 * onto the preserved V6 terrain grid. Safe for both brand-new worlds and migrated V3-V5 saves!
 */
export function ensureV72LandmarksAndChestsGenerated(
  world: WorldData,
  worldState: WorldStateManager
): void {
  if (worldState.landmarksGeneratedForSeed === world.seed && worldState.v72Landmarks.size > 0) {
    return;
  }

  const rng = createMulberry32(seedToUint32(world.seed, 7201));
  const size = world.size;
  const spawnX = world.spawn.tileX;
  const spawnY = world.spawn.tileY;
  const placedPositions: Array<{ x: number; y: number }> = [];

  // Keep Starter House / existing player buildings safe from landmark overlap
  for (const b of worldState.placedBuildings.values()) {
    placedPositions.push({ x: b.tileX + 1, y: b.tileY + 1 });
  }

  const pickSiteForBiomes = (
    preferred: readonly BiomeId[],
    radius: number,
    minDistFromSpawn: number,
    minDistBetween: number
  ): { gx: number; gy: number; elevTier: number } | null => {
    const minDistSq = minDistBetween * minDistBetween;
    const prefSet = new Set<BiomeId>(preferred);

    for (let attempt = 0; attempt < 240; attempt++) {
      const gx = 48 + Math.floor(rng() * (size - 96));
      const gy = 48 + Math.floor(rng() * (size - 96));
      if (Math.hypot(gx - spawnX, gy - spawnY) < minDistFromSpawn) continue;

      const idx = gy * size + gx;
      const biome = world.biome[idx] as BiomeId;
      // First 160 attempts strictly match preferred biomes; fallback allows any dry land
      if (attempt < 160 && !prefSet.has(biome)) continue;

      if (!isFlatDrySite(world, gx - 1, gy - 1, 3, 3, 1)) continue;
      if ((world.v6Data?.slopeMap[idx] ?? 0) > 0.34) continue;

      let tooClose = false;
      for (let i = 0; i < placedPositions.length; i++) {
        const dx = placedPositions[i].x - gx;
        const dy = placedPositions[i].y - gy;
        if (dx * dx + dy * dy < minDistSq) {
          tooClose = true;
          break;
        }
      }
      if (tooClose) continue;

      return { gx, gy, elevTier: world.elevTier[idx] };
    }
    return null;
  };

  const findNearbyChestSpot = (cx: number, cy: number, ox: number, oy: number) => {
    const candidates: Array<[number, number]> = [
      [cx + ox, cy + oy],
      [cx + 2, cy + 1],
      [cx - 2, cy + 1],
      [cx + 1, cy + 2],
      [cx, cy + 2],
    ];
    for (const [tx, ty] of candidates) {
      if (isFlatDrySite(world, tx, ty, 1, 1, 0)) {
        return {
          tileX: tx + 0.5,
          tileY: ty + 0.5,
          elevTier: world.elevTier[ty * size + tx],
        };
      }
    }
    return {
      tileX: cx + 0.5,
      tileY: cy + 1.5,
      elevTier: world.elevTier[cy * size + cx],
    };
  };

  let lmCounter = 1;
  let chestCounter = 1;

  for (const def of V72_LANDMARK_CATALOG) {
    const count =
      def.uniqueness === 'unique'
        ? 1
        : def.targetCountMin +
          Math.floor(rng() * (def.targetCountMax - def.targetCountMin + 1));

    for (let i = 0; i < count; i++) {
      const site = pickSiteForBiomes(
        def.preferredBiomes,
        def.footprintRadius,
        def.uniqueness === 'unique' ? 68 : 26,
        32
      );
      if (!site) continue;

      placedPositions.push({ x: site.gx, y: site.gy });
      const lmId = `v72lm_${def.kind}_${lmCounter++}`;
      const chestIds: string[] = [];

      // Primary landmark treasure chest
      const cSpot = findNearbyChestSpot(site.gx, site.gy, 2, 1);
      const chId = `v72ch_${chestCounter++}`;
      worldState.treasureChests.set(chId, {
        id: chId,
        rarity: def.chestTier,
        tileX: cSpot.tileX,
        tileY: cSpot.tileY,
        elevTier: cSpot.elevTier,
        landmarkId: lmId,
        landmarkKind: def.kind,
        opened: false,
        lootInitialized: false,
        slots: [],
      });
      chestIds.push(chId);

      // Optional secondary bonus chest at grand landmarks
      if (def.hasExtraChest) {
        const cSpot2 = findNearbyChestSpot(site.gx, site.gy, -2, 1);
        const chId2 = `v72ch_${chestCounter++}`;
        worldState.treasureChests.set(chId2, {
          id: chId2,
          rarity: def.hasExtraChest,
          tileX: cSpot2.tileX,
          tileY: cSpot2.tileY,
          elevTier: cSpot2.elevTier,
          landmarkId: lmId,
          opened: false,
          lootInitialized: false,
          slots: [],
        });
        chestIds.push(chId2);
      }

      const inst: V72LandmarkInstance = {
        id: lmId,
        kind: def.kind,
        name: def.name,
        tileX: site.gx + 0.5,
        tileY: site.gy + 0.5,
        elevTier: site.elevTier,
        radius: def.footprintRadius,
        discovered: false,
        interacted: false,
        chestIds,
      };
      worldState.v72Landmarks.set(lmId, inst);
    }
  }

  // Wild exploration chests scattered cleanly across biomes (all 6 tiers represented!)
  const wildRarities: readonly TreasureRarity[] = [
    'normal',
    'normal',
    'normal',
    'uncommon',
    'uncommon',
    'uncommon',
    'rare',
    'rare',
    'epic',
    'legendary',
    'treasure',
  ];
  for (let i = 0; i < 20; i++) {
    const rarity = wildRarities[i % wildRarities.length];
    const distMin = rarity === 'legendary' || rarity === 'treasure' ? 110 : 18;
    const site = pickSiteForBiomes(
      [
        BiomeId.Forest,
        BiomeId.Meadow,
        BiomeId.Desert,
        BiomeId.RockyHighlands,
        BiomeId.SnowyMountains,
        BiomeId.Swamp,
        BiomeId.Jungle,
        BiomeId.Volcanic,
      ],
      1,
      distMin,
      20
    );
    if (!site) continue;
    placedPositions.push({ x: site.gx, y: site.gy });
    const h = hashCoords32(site.gx, site.gy, 912);
    const chId = `v72wildch_${chestCounter++}_${(h & 0xffff).toString(16)}`;
    worldState.treasureChests.set(chId, {
      id: chId,
      rarity,
      tileX: site.gx + 0.5,
      tileY: site.gy + 0.5,
      elevTier: site.elevTier,
      opened: false,
      lootInitialized: false,
      slots: [],
    });
  }

  worldState.landmarksGeneratedForSeed = world.seed;
}

export function discoverV72LandmarksAround(
  worldState: WorldStateManager,
  tileX: number,
  tileY: number,
  currentDay: number,
  discoverRange = 12
): V72LandmarkInstance[] {
  const newly: V72LandmarkInstance[] = [];
  for (const lm of worldState.v72Landmarks.values()) {
    if (lm.discovered) continue;
    const dist = Math.hypot(lm.tileX - tileX, lm.tileY - tileY);
    if (dist <= Math.max(discoverRange, lm.radius + 7)) {
      lm.discovered = true;
      lm.discoveredAtDay = currentDay;
      newly.push(lm);
    }
  }
  return newly;
}
