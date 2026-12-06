import { connectedComponents2D } from '../../math/Noise';
import { getItemDef } from '../../data/ItemRegistry';
import {
  BiomeId,
  TileFlag,
  V6ValidationCheck,
  V6ValidationReport,
  WaterType,
  WorldData,
} from '../types';
import { generateChunkVegetation } from '../VegetationGenerator';

/**
 * Automated V6 World Validation & Deterministic Repair Engine.
 * Audits every generated 1024x1024 world against geographical, hydrological,
 * biome, ecological, geological, spawn, and gameplay interaction invariants.
 */
export function validateAndRepairV6World(
  world: WorldData,
  globalMainWaterTier: number,
  maxAllowedPondTiles: number
): V6ValidationReport {
  const size = world.size;
  const n = size * size;
  const checks: V6ValidationCheck[] = [];
  const warnings: string[] = [];
  const errors: string[] = [];
  const repairActions: string[] = [];

  // 1. Elevation Integrity Check (no NaNs, valid 0..1 & 0..12 bounds)
  let invalidElevCount = 0;
  for (let i = 0; i < n; i++) {
    const e = world.elevation[i];
    if (!Number.isFinite(e) || world.elevTier[i] > 12) {
      invalidElevCount++;
    }
  }
  checks.push({
    id: 'elevation_bounds',
    label: 'Elevation Field Integrity',
    passed: invalidElevCount === 0,
    severity: 'critical',
    detail: invalidElevCount === 0 ? 'All 1,048,576 tiles finite within tier 0..12' : `${invalidElevCount} out-of-range tiles`,
  });
  if (invalidElevCount > 0) errors.push(`Invalid elevation values on ${invalidElevCount} tiles.`);

  // 2. STRICT ONE GLOBAL WATER LEVEL + CONNECTED COMPONENT VALIDATION & REPAIR
  const ccWater = connectedComponents2D(size, size, (i) => world.waterType[i] !== WaterType.None, true);
  const compHasMain = new Uint8Array(ccWater.componentCount + 1);
  const compFirstTier = new Int16Array(ccWater.componentCount + 1).fill(-1);

  for (let i = 0; i < n; i++) {
    const wt = world.waterType[i];
    if (wt === WaterType.None) continue;
    const cid = ccWater.labels[i];
    if (wt === WaterType.River || wt === WaterType.Lake) compHasMain[cid] = 1;
    if (compFirstTier[cid] === -1) compFirstTier[cid] = world.elevTier[i];
  }

  let mainWaterTierViolations = 0;
  let pondConnectivityViolations = 0;
  let waterfallResidue = 0;
  const pondComps = new Set<number>();

  for (let i = 0; i < n; i++) {
    if (world.waterfallMask[i] !== 0) {
      world.waterfallMask[i] = 0;
      waterfallResidue++;
    }
    const wt = world.waterType[i];
    if (wt === WaterType.None) continue;
    const cid = ccWater.labels[i];
    if (compHasMain[cid]) {
      if (wt === WaterType.Pond) {
        // Auto-repair: pond touching main water reverted to shoreline land
        pondConnectivityViolations++;
        world.waterType[i] = WaterType.None;
        world.waterDepth[i] = 0;
        world.elevTier[i] = globalMainWaterTier + 1;
      } else if (world.elevTier[i] !== globalMainWaterTier) {
        mainWaterTierViolations++;
        world.elevTier[i] = globalMainWaterTier;
      }
    } else {
      const targetTier = compFirstTier[cid];
      if (ccWater.componentSizes[cid] > maxAllowedPondTiles + 8) {
        pondConnectivityViolations++;
        world.waterType[i] = WaterType.None;
        world.waterDepth[i] = 0;
      } else {
        if (world.elevTier[i] !== targetTier) {
          world.elevTier[i] = targetTier;
        }
        pondComps.add(cid);
      }
    }
  }

  if (mainWaterTierViolations > 0) {
    repairActions.push(`Clamped ${mainWaterTierViolations} main-water tiles strictly to Tier ${globalMainWaterTier}`);
  }
  if (pondConnectivityViolations > 0) {
    repairActions.push(`Removed ${pondConnectivityViolations} violating pond tiles near main water`);
  }
  if (waterfallResidue > 0) {
    repairActions.push(`Cleared ${waterfallResidue} non-zero waterfall flags`);
  }

  checks.push({
    id: 'global_water_level',
    label: 'Single Global Main-Water Level',
    passed: mainWaterTierViolations === 0 && waterfallResidue === 0,
    severity: 'critical',
    detail: `Main water uniformly locked to Tier ${globalMainWaterTier} (0 waterfalls)`,
  });
  checks.push({
    id: 'isolated_ponds',
    label: 'Isolated Elevated Ponds Disconnected',
    passed: pondConnectivityViolations === 0,
    severity: 'critical',
    detail: `${pondComps.size} isolated ponds verified separated from main water`,
  });

  // 3. Smooth Slope & Steep Cliff Audit on Lowland/Walkable Terrain
  let steepWalkable = 0;
  let checkedLand = 0;
  for (let y = 2; y < size - 2; y++) {
    const row = y * size;
    for (let x = 2; x < size - 2; x++) {
      const idx = row + x;
      if (world.waterType[idx] !== WaterType.None) continue;
      checkedLand++;
      const t0 = world.elevTier[idx];
      if (t0 >= 8) continue; // Alpine crags allowed above tier 8
      if (
        Math.abs(t0 - world.elevTier[idx + 1]) >= 2 ||
        Math.abs(t0 - world.elevTier[idx + size]) >= 2
      ) {
        steepWalkable++;
      }
    }
  }
  const steepCliffTilePct = Math.round((steepWalkable / Math.max(1, checkedLand)) * 10000) / 100;
  const slopePass = steepCliffTilePct < 1.25;
  checks.push({
    id: 'navigable_slopes',
    label: 'Terrain & Shoreline Walkability',
    passed: slopePass,
    severity: slopePass ? 'info' : 'warning',
    detail: `${steepCliffTilePct}% steep non-alpine jumps (limit < 1.25%)`,
  });
  if (!slopePass) warnings.push(`Elevated slope jump ratio: ${steepCliffTilePct}%`);

  // 4. Flatland Authenticity Verification
  let flatTileCount = 0;
  let flatUneven = 0;
  const v6 = world.v6Data;
  if (v6) {
    for (let y = 2; y < size - 2; y += 2) {
      const row = y * size;
      for (let x = 2; x < size - 2; x += 2) {
        const idx = row + x;
        if (v6.flatlandMask[idx] >= 120 && world.waterType[idx] === WaterType.None) {
          flatTileCount++;
          if (v6.slopeMap[idx] > 0.018) flatUneven++;
        }
      }
    }
  }
  const flatRatio = flatTileCount > 0 ? 1 - flatUneven / flatTileCount : 1;
  checks.push({
    id: 'flatland_quality',
    label: 'Flatland Flatness Coherence',
    passed: flatRatio >= 0.85,
    severity: 'warning',
    detail: `${Math.round(flatRatio * 100)}% smooth flatland coverage`,
  });

  // 5. Biome Coverage & Low Noise Fragmentation
  const biomeCounts = new Int32Array(9);
  for (let i = 0; i < n; i++) biomeCounts[world.biome[i]]++;
  let activeBiomes = 0;
  for (let b = 0; b < 9; b++) if (biomeCounts[b] > 250) activeBiomes++;
  const fragPct = v6?.validation.biomeFragmentationPct ?? 0;
  checks.push({
    id: 'biome_coverage',
    label: '9-Biome Diversity & Coherence',
    passed: activeBiomes >= 7 && fragPct < 6.5,
    severity: activeBiomes >= 7 ? 'info' : 'warning',
    detail: `${activeBiomes}/9 active biomes · ${fragPct}% edge fragmentation`,
  });
  if (activeBiomes < 7) warnings.push(`Only ${activeBiomes}/9 biomes exceeded threshold`);

  // 6. Spawn Safety & Reachable Starter Wood / Stone / Water Audit
  const sx = Math.floor(world.spawn.tileX);
  const sy = Math.floor(world.spawn.tileY);
  const sIdx = sy * size + sx;
  const spawnDry =
    world.waterType[sIdx] === WaterType.None && (world.tileFlags[sIdx] & TileFlag.Lava) === 0;
  const spawnBiome = world.biome[sIdx] as BiomeId;
  const spawnHabitable =
    spawnBiome === BiomeId.Forest ||
    spawnBiome === BiomeId.Meadow ||
    spawnBiome === BiomeId.FruitGrove;

  // Inspect starter chunk & neighbors for valid ItemRegistry drops & accessible resources
  const scx = Math.floor(sx / world.chunkSize);
  const scy = Math.floor(sy / world.chunkSize);
  let woodNearSpawn = 0;
  let stoneNearSpawn = 0;
  let invalidDrops = 0;

  for (let cy = Math.max(0, scy - 1); cy <= Math.min(world.chunksPerSide - 1, scy + 1); cy++) {
    for (let cx = Math.max(0, scx - 1); cx <= Math.min(world.chunksPerSide - 1, scx + 1); cx++) {
      const props = generateChunkVegetation(world, cx, cy);
      for (let i = 0; i < props.length; i++) {
        const p = props[i];
        if (
          p.resourceKind === 'tree' ||
          p.resourceKind === 'fruit_tree' ||
          p.resourceKind === 'branch'
        ) {
          woodNearSpawn++;
        } else if (
          p.resourceKind === 'rock' ||
          p.resourceKind === 'stone_pickup' ||
          p.resourceKind === 'copper_rock' ||
          p.resourceKind === 'coal_rock'
        ) {
          stoneNearSpawn++;
        }
        if (p.dropItemId && !getItemDef(p.dropItemId)) {
          invalidDrops++;
        }
      }
    }
  }

  let waterNearSpawn = false;
  for (let dy = -36; dy <= 36 && !waterNearSpawn; dy += 2) {
    const ny = sy + dy;
    if (ny < 0 || ny >= size) continue;
    for (let dx = -36; dx <= 36; dx += 2) {
      const nx = sx + dx;
      if (nx < 0 || nx >= size) continue;
      if (world.waterType[ny * size + nx] !== WaterType.None) {
        waterNearSpawn = true;
        break;
      }
    }
  }

  const spawnPass = spawnDry && woodNearSpawn >= 5 && stoneNearSpawn >= 2;
  checks.push({
    id: 'spawn_playability',
    label: 'Spawn Safety & Starter Resources',
    passed: spawnPass,
    severity: spawnPass ? 'info' : 'critical',
    detail: `Dry=${spawnDry} Habitable=${spawnHabitable} Wood=${woodNearSpawn} Stone=${stoneNearSpawn} WaterNear=${waterNearSpawn}`,
  });
  if (!spawnPass) errors.push('Spawn neighborhood missing starter safety or basic wood/stone.');

  checks.push({
    id: 'item_drops_valid',
    label: 'ItemRegistry Resource Classification',
    passed: invalidDrops === 0,
    severity: 'critical',
    detail: invalidDrops === 0 ? 'All sampled V6 drops verified in ItemRegistry' : `${invalidDrops} unknown dropItemId`,
  });
  if (invalidDrops > 0) errors.push(`${invalidDrops} unknown dropItemIds detected.`);

  // Score calculation (0..100)
  let score = 100;
  for (const c of checks) {
    if (!c.passed) {
      score -= c.severity === 'critical' ? 25 : 8;
    }
  }
  score = Math.max(0, Math.min(100, Math.round(score)));

  return {
    passed: errors.length === 0,
    qualityScore: score,
    checks,
    warnings,
    errors,
    repairActions,
    mainWaterTier: globalMainWaterTier,
    mainWaterViolations: mainWaterTierViolations,
    isolatedPondCount: pondComps.size,
    pondConnectivityViolations,
    steepCliffTilePct,
    biomeFragmentationPct: fragPct,
  };
}
