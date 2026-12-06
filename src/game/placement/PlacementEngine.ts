import { BALANCE_CONFIG } from '../config/balanceConfig';
import { getItemDef, ItemDefinition } from '../data/ItemRegistry';
import {
  BuildingDefinition,
  getBuildingDef,
  getRotatedBuildingMetrics,
  type PlacedBuildingState,
} from '../buildings/BuildingCatalog';
import {
  FurnitureDefinition,
  getFurnitureDef,
} from '../buildings/FurnitureCatalog';
import { FarmingManager } from '../farming/FarmingManager';
import { isoToTile, tileToIso } from '../math/Isometric';
import { WorldStateManager } from '../systems/WorldStateManager';
import { EcosystemManager } from '../ecosystem/EcosystemManager';
import { TileFlag, VegetationInstance, WaterType, WorldData } from '../world/types';

export type PlacementCategory =
  | 'building'
  | 'furniture'
  | 'workstation'
  | 'fence'
  | 'gate'
  | 'tile'
  | 'light'
  | 'decor';

export interface ActivePlacementState {
  active: boolean;
  category: PlacementCategory;
  targetId: string;
  label: string;
  /** 'catalog' deducts resources on confirm; 'inventory' deducts 1 item from bag on confirm */
  sourceMode: 'catalog' | 'inventory';
  tileX: number;
  tileY: number;
  rotation: 0 | 1 | 2 | 3;
  footprintW: number;
  footprintH: number;
  entranceDX?: number;
  entranceDY?: number;
  valid: boolean;
  reason: string;
  elevTier: number;
  inInterior: boolean;
}

export interface ExteriorValidationContext {
  world: WorldData;
  worldState: WorldStateManager;
  farming: FarmingManager;
  ecosystem?: EcosystemManager;
  getChunkPropsAt: (gx: number, gy: number) => VegetationInstance[];
}

export interface InteriorValidationContext {
  building: PlacedBuildingState;
  exitPadTileX: number;
  exitPadTileY: number;
}

/**
 * Unified reusable V7.2 placement state & validator covering buildings, furniture,
 * workstations, fences, gates, floor tiles, magical lights, and decorative props
 * across both the outdoor world and separate building interiors.
 */
export class PlacementEngine {
  public state: ActivePlacementState | null = null;

  public startItemPlacement(itemId: string, inInterior: boolean): boolean {
    const def: ItemDefinition | undefined = getItemDef(itemId);
    if (!def) return false;

    const furnDef = getFurnitureDef(itemId);
    if (furnDef) {
      return this.startFurniturePlacement(furnDef, 'inventory', inInterior);
    }

    if (def.tileSpec) {
      this.state = {
        active: true,
        category: 'tile',
        targetId: itemId,
        label: def.name,
        sourceMode: 'inventory',
        tileX: 0,
        tileY: 0,
        rotation: 0,
        footprintW: 1,
        footprintH: 1,
        valid: false,
        reason: 'Choose tile',
        elevTier: 0,
        inInterior,
      };
      return true;
    }

    if (!def.workstationKind) return false;
    const cat: PlacementCategory =
      def.workstationKind === 'fence'
        ? 'fence'
        : def.workstationKind === 'gate'
          ? 'gate'
          : def.workstationKind === 'lantern'
            ? 'light'
            : def.workstationKind === 'decor'
              ? 'decor'
              : 'workstation';

    this.state = {
      active: true,
      category: cat,
      targetId: itemId,
      label: def.name,
      sourceMode: 'inventory',
      tileX: 0,
      tileY: 0,
      rotation: 0,
      footprintW: 1,
      footprintH: 1,
      valid: false,
      reason: 'Choose tile',
      elevTier: 0,
      inInterior,
    };
    return true;
  }

  public startBuildingPlacement(buildingId: string): boolean {
    const def: BuildingDefinition | undefined = getBuildingDef(buildingId);
    if (!def) return false;
    const metrics = getRotatedBuildingMetrics(def, 0);
    this.state = {
      active: true,
      category: 'building',
      targetId: buildingId,
      label: def.name,
      sourceMode: 'catalog',
      tileX: 0,
      tileY: 0,
      rotation: 0,
      footprintW: metrics.footprintW,
      footprintH: metrics.footprintH,
      entranceDX: metrics.entranceDX,
      entranceDY: metrics.entranceDY,
      valid: false,
      reason: 'Choose flat ground',
      elevTier: 0,
      inInterior: false,
    };
    return true;
  }

  public startFurniturePlacement(
    def: FurnitureDefinition,
    sourceMode: 'catalog' | 'inventory',
    inInterior: boolean
  ): boolean {
    const cat: PlacementCategory = def.category === 'lighting' ? 'light' : 'furniture';
    this.state = {
      active: true,
      category: cat,
      targetId: def.id,
      label: def.name,
      sourceMode,
      tileX: 0,
      tileY: 0,
      rotation: 0,
      footprintW: def.sizeW,
      footprintH: def.sizeH,
      valid: false,
      reason: 'Choose spot',
      elevTier: 0,
      inInterior,
    };
    return true;
  }

  public startFloorTileCatalogPlacement(tileItemId: string, inInterior: boolean): boolean {
    const def = getItemDef(tileItemId);
    if (!def?.tileSpec) return false;
    this.state = {
      active: true,
      category: 'tile',
      targetId: tileItemId,
      label: def.name,
      sourceMode: 'catalog',
      tileX: 0,
      tileY: 0,
      rotation: 0,
      footprintW: 1,
      footprintH: 1,
      valid: false,
      reason: 'Choose floor tile',
      elevTier: 0,
      inInterior,
    };
    return true;
  }

  public cancel(): void {
    this.state = null;
  }

  public rotateCW(): boolean {
    if (!this.state) return false;
    const nextRot = (((this.state.rotation + 1) % 4) as 0 | 1 | 2 | 3);
    this.state.rotation = nextRot;
    if (this.state.category === 'building') {
      const def = getBuildingDef(this.state.targetId);
      if (def) {
        const metrics = getRotatedBuildingMetrics(def, nextRot);
        this.state.footprintW = metrics.footprintW;
        this.state.footprintH = metrics.footprintH;
        this.state.entranceDX = metrics.entranceDX;
        this.state.entranceDY = metrics.entranceDY;
      }
    } else if (this.state.category === 'furniture') {
      const fdef = getFurnitureDef(this.state.targetId);
      if (fdef) {
        const odd = nextRot === 1 || nextRot === 3;
        this.state.footprintW = odd ? fdef.sizeH : fdef.sizeW;
        this.state.footprintH = odd ? fdef.sizeW : fdef.sizeH;
      }
    }
    return true;
  }

  public setCursorFromScreen(
    worldMouseX: number,
    worldMouseY: number,
    playerElevTier: number
  ): void {
    if (!this.state) return;
    const elevOffset = this.state.inInterior
      ? 0
      : playerElevTier * WORLD_CONFIG_HELPER.ELEV_STEP_PX;
    const { tileX, tileY } = isoToTile(worldMouseX, worldMouseY + elevOffset);
    this.state.tileX = Math.floor(tileX);
    this.state.tileY = Math.floor(tileY);
  }

  public evaluateExterior(
    ctx: ExteriorValidationContext,
    playerX: number,
    playerY: number
  ): ActivePlacementState | null {
    const st = this.state;
    if (!st) return null;
    st.inInterior = false;

    const { world, worldState, farming, ecosystem, getChunkPropsAt } = ctx;
    const gx0 = st.tileX;
    const gy0 = st.tileY;
    const maxDist = st.category === 'building'
      ? 10.5
      : BALANCE_CONFIG.INTERACTION.WORKSTATION_RANGE_TILES + 2.8;

    const centerX = gx0 + st.footprintW * 0.5;
    const centerY = gy0 + st.footprintH * 0.5;
    if (Math.hypot(centerX - playerX, centerY - playerY) > maxDist) {
      st.valid = false;
      st.reason = 'Too far away';
      return st;
    }

    let minTier = 999;
    let maxTier = -999;

    for (let dy = 0; dy < st.footprintH; dy++) {
      for (let dx = 0; dx < st.footprintW; dx++) {
        const gx = gx0 + dx;
        const gy = gy0 + dy;
        if (gx < 2 || gy < 2 || gx >= world.size - 2 || gy >= world.size - 2) {
          st.valid = false;
          st.reason = 'Out of world bounds';
          return st;
        }
        const idx = gy * world.size + gx;
        const flags = world.tileFlags[idx];
        const wt = world.waterType[idx];
        const tier = world.elevTier[idx];
        if (tier < minTier) minTier = tier;
        if (tier > maxTier) maxTier = tier;

        if ((flags & TileFlag.Lava) !== 0) {
          st.valid = false;
          st.reason = 'Cannot build on lava';
          return st;
        }
        if (wt !== WaterType.None) {
          st.valid = false;
          st.reason = 'Requires dry land';
          return st;
        }

        // Reject buildings/structures on tilted cliffs or steep slopes
        const slope = world.v6Data?.slopeMap[idx] ?? 0;
        if (st.category === 'building' && slope > 0.36) {
          st.valid = false;
          st.reason = 'Slope too steep';
          return st;
        }

        if (farming.getPlotAt(gx, gy)) {
          st.valid = false;
          st.reason = 'Farm plot in the way';
          return st;
        }

        // Check existing buildings
        for (const bld of worldState.placedBuildings.values()) {
          const bd = getBuildingDef(bld.buildingId);
          const m = bd ? getRotatedBuildingMetrics(bd, bld.rotation) : { footprintW: 2, footprintH: 2 };
          if (
            gx >= bld.tileX &&
            gx < bld.tileX + m.footprintW &&
            gy >= bld.tileY &&
            gy < bld.tileY + m.footprintH
          ) {
            st.valid = false;
            st.reason = 'Occupied by building';
            return st;
          }
        }

        // Check landmarks
        for (const lm of worldState.v72Landmarks.values()) {
          if (Math.hypot(gx + 0.5 - lm.tileX, gy + 0.5 - lm.tileY) <= lm.radius) {
            st.valid = false;
            st.reason = 'Protected landmark area';
            return st;
          }
        }

        if (st.category !== 'tile') {
          for (const obj of worldState.placedObjects.values()) {
            if (Math.floor(obj.tileX) === gx && Math.floor(obj.tileY) === gy) {
              st.valid = false;
              st.reason = 'Tile occupied';
              return st;
            }
          }
          for (const ch of worldState.treasureChests.values()) {
            if (Math.floor(ch.tileX) === gx && Math.floor(ch.tileY) === gy) {
              st.valid = false;
              st.reason = 'Chest on tile';
              return st;
            }
          }
          // Check solid vegetation/boulders (allow depleted/stumps? Reject intact trees/boulders!)
          const props = getChunkPropsAt(gx, gy);
          for (let i = 0; i < props.length; i++) {
            const p = props[i];
            if (ecosystem?.getEntity(p.nodeId)?.removed) continue;
            const ns = worldState.getNodeState(p.nodeId);
            if (ns?.depleted) continue;
            if (p.collisionRadius > 0.16 && Math.hypot(p.tileX - (gx + 0.5), p.tileY - (gy + 0.5)) < 0.78) {
              st.valid = false;
              st.reason = 'Blocked by tree or rock';
              return st;
            }
          }
        }
      }
    }

    if (maxTier - minTier > 1) {
      st.valid = false;
      st.reason = 'Ground uneven (cliff)';
      return st;
    }

    if (st.category === 'building' && maxTier - minTier > 0) {
      st.valid = false;
      st.reason = 'Building needs flat terrain';
      return st;
    }

    // Also make sure player isn't standing inside heavy building footprint
    if (st.category === 'building') {
      const px = Math.floor(playerX);
      const py = Math.floor(playerY);
      if (px >= gx0 && px < gx0 + st.footprintW && py >= gy0 && py < gy0 + st.footprintH) {
        st.valid = false;
        st.reason = 'Step clear of footprint';
        return st;
      }
      // Ensure exterior doorway tile is dry land too
      const ex = gx0 + (st.entranceDX ?? 0);
      const ey = gy0 + (st.entranceDY ?? st.footprintH);
      if (ex >= 1 && ey >= 1 && ex < world.size - 1 && ey < world.size - 1) {
        const eIdx = ey * world.size + ex;
        if (world.waterType[eIdx] !== WaterType.None || (world.tileFlags[eIdx] & TileFlag.Lava) !== 0) {
          st.valid = false;
          st.reason = 'Doorway faces water or lava';
          return st;
        }
      }
    }

    if (st.category === 'tile') {
      const existing = worldState.getPlacedTile(gx0, gy0);
      if (existing?.tileItemId === st.targetId) {
        st.valid = false;
        st.reason = 'Already that tile';
        return st;
      }
    }

    const baseIdx = clampTile(gy0, world.size) * world.size + clampTile(gx0, world.size);
    st.elevTier = world.elevTier[baseIdx];
    st.valid = true;
    st.reason = 'Ready to place';
    return st;
  }

  public evaluateInterior(ctx: InteriorValidationContext): ActivePlacementState | null {
    const st = this.state;
    if (!st) return null;
    st.inInterior = true;
    st.elevTier = 0;

    if (st.category === 'building' || st.category === 'fence' || st.category === 'gate') {
      st.valid = false;
      st.reason = 'Exterior placement only';
      return st;
    }

    const { building, exitPadTileX, exitPadTileY } = ctx;
    const iw = building.interior.width;
    const ih = building.interior.height;

    for (let dy = 0; dy < st.footprintH; dy++) {
      for (let dx = 0; dx < st.footprintW; dx++) {
        const gx = st.tileX + dx;
        const gy = st.tileY + dy;
        if (gx < 0 || gy < 0 || gx >= iw || gy >= ih) {
          st.valid = false;
          st.reason = 'Outside room floor';
          return st;
        }
        if (st.category !== 'tile' && gx === Math.floor(exitPadTileX) && gy === Math.floor(exitPadTileY)) {
          st.valid = false;
          st.reason = 'Keep doorway clear';
          return st;
        }
        if (st.category !== 'tile') {
          const furnDef = getFurnitureDef(st.targetId);
          const isRug = furnDef ? !furnDef.blocksMovement : false;
          for (const existing of building.interior.furniture) {
            const ed = getFurnitureDef(existing.furnitureId);
            const eRug = ed ? !ed.blocksMovement : false;
            if (isRug && !eRug) continue;
            if (!isRug && eRug) continue; // Rugs stack gracefully under tables/chairs!
            const ex0 = Math.floor(existing.tileX);
            const ey0 = Math.floor(existing.tileY);
            const odd = existing.rotation === 1 || existing.rotation === 3;
            const ew = ed ? (odd ? ed.sizeH : ed.sizeW) : 1;
            const eh = ed ? (odd ? ed.sizeW : ed.sizeH) : 1;
            if (gx >= ex0 && gx < ex0 + ew && gy >= ey0 && gy < ey0 + eh) {
              st.valid = false;
              st.reason = 'Spot occupied';
              return st;
            }
          }
        }
      }
    }

    st.valid = true;
    st.reason = 'Ready to place';
    return st;
  }

  /**
   * Draw clean isometric footprint diamond highlights & doorway indicator arrow
   * using an arbitrary Phaser.GameObjects.Graphics overlay.
   */
  public drawFootprintOverlay(
    g: { clear: () => void; fillStyle: (c: number, a: number) => void; lineStyle: (w: number, c: number, a: number) => void; beginPath: () => void; moveTo: (x: number, y: number) => void; lineTo: (x: number, y: number) => void; closePath: () => void; fillPath: () => void; strokePath: () => void },
    liftPx: number
  ): void {
    g.clear();
    const st = this.state;
    if (!st) return;

    const fillCol = st.valid ? 0x45e87a : 0xff5252;
    const strokeCol = st.valid ? 0xb5ffd0 : 0xffadad;

    for (let dy = 0; dy < st.footprintH; dy++) {
      for (let dx = 0; dx < st.footprintW; dx++) {
        const gx = st.tileX + dx;
        const gy = st.tileY + dy;
        const top = tileToIso(gx, gy);
        const right = tileToIso(gx + 1, gy);
        const bot = tileToIso(gx + 1, gy + 1);
        const left = tileToIso(gx, gy + 1);
        g.fillStyle(fillCol, 0.28);
        g.beginPath();
        g.moveTo(top.x, top.y - liftPx);
        g.lineTo(right.x, right.y - liftPx);
        g.lineTo(bot.x, bot.y - liftPx);
        g.lineTo(left.x, left.y - liftPx);
        g.closePath();
        g.fillPath();

        g.lineStyle(2, strokeCol, 0.9);
        g.strokePath();
      }
    }

    // Doorway tile highlight for buildings
    if (st.category === 'building' && st.entranceDX !== undefined && st.entranceDY !== undefined) {
      const ex = st.tileX + st.entranceDX;
      const ey = st.tileY + st.entranceDY;
      const top = tileToIso(ex, ey);
      const right = tileToIso(ex + 1, ey);
      const bot = tileToIso(ex + 1, ey + 1);
      const left = tileToIso(ex, ey + 1);
      g.fillStyle(0xffd447, 0.32);
      g.beginPath();
      g.moveTo(top.x, top.y - liftPx);
      g.lineTo(right.x, right.y - liftPx);
      g.lineTo(bot.x, bot.y - liftPx);
      g.lineTo(left.x, left.y - liftPx);
      g.closePath();
      g.fillPath();
      g.lineStyle(2, 0xfff0a1, 0.95);
      g.strokePath();
    }
  }
}

const WORLD_CONFIG_HELPER = {
  ELEV_STEP_PX: 8,
};

function clampTile(v: number, size: number): number {
  return Math.max(0, Math.min(size - 1, Math.floor(v)));
}
