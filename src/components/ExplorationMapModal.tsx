import React, { useEffect, useRef, useState } from 'react';
import { getBuildingDef, type PlacedBuildingState } from '../game/buildings/BuildingCatalog';
import { getV72LandmarkDef } from '../game/landmarks/LandmarkCatalog';
import { clamp } from '../game/math/Noise';
import { ExplorationMapSystem } from '../game/systems/ExplorationMapSystem';
import { FacingDirection } from '../game/engine/PlayerController';
import type { CustomMapMarker, V72LandmarkInstance } from '../game/systems/WorldStateManager';
import { BIOME_LABELS, BIOME_MAP_COLORS, BiomeId } from '../game/world/types';
import {
  PixelCloseIcon,
  PixelMapIcon,
  PixelMinusIcon,
  PixelPlusIcon,
} from './PixelIcons';

interface ExplorationMapModalProps {
  exploration: ExplorationMapSystem;
  playerTileX: number;
  playerTileY: number;
  playerFacing: FacingDirection;
  currentBiome: string;
  spawnTile: { x: number; y: number };
  buildings: PlacedBuildingState[];
  v72Landmarks: V72LandmarkInstance[];
  customMarkers: CustomMapMarker[];
  activeWaypointMarkerId: string | null;
  onCreateMarker: (input: Omit<CustomMapMarker, 'id' | 'createdAt'>) => CustomMapMarker | void;
  onUpdateMarker: (
    markerId: string,
    patch: Partial<Pick<CustomMapMarker, 'name' | 'description' | 'icon' | 'color'>>
  ) => void;
  onDeleteMarker: (markerId: string) => void;
  onSetWaypoint: (markerId: string | null) => void;
  onClose: () => void;
}

const LEGEND_BIOMES: Array<{ label: string; color: string }> = [
  { label: BIOME_LABELS[BiomeId.Forest], color: BIOME_MAP_COLORS[BiomeId.Forest] },
  { label: BIOME_LABELS[BiomeId.Meadow], color: BIOME_MAP_COLORS[BiomeId.Meadow] },
  { label: BIOME_LABELS[BiomeId.FruitGrove], color: BIOME_MAP_COLORS[BiomeId.FruitGrove] },
  { label: BIOME_LABELS[BiomeId.Jungle], color: BIOME_MAP_COLORS[BiomeId.Jungle] },
  { label: BIOME_LABELS[BiomeId.Swamp], color: BIOME_MAP_COLORS[BiomeId.Swamp] },
  { label: BIOME_LABELS[BiomeId.Desert], color: BIOME_MAP_COLORS[BiomeId.Desert] },
  { label: BIOME_LABELS[BiomeId.RockyHighlands], color: BIOME_MAP_COLORS[BiomeId.RockyHighlands] },
  { label: BIOME_LABELS[BiomeId.SnowyMountains], color: BIOME_MAP_COLORS[BiomeId.SnowyMountains] },
  { label: BIOME_LABELS[BiomeId.Volcanic], color: BIOME_MAP_COLORS[BiomeId.Volcanic] },
  { label: 'Water', color: '#3b8ac9' },
  { label: 'Ice', color: '#bae4f7' },
  { label: 'Lava', color: '#f46824' },
];

const FACING_ARROWS: Record<FacingDirection, string> = {
  up: '▲',
  right: '▶',
  down: '▼',
  left: '◀',
};

const MARKER_COLORS = ['#ffd447', '#63f08d', '#54d4ff', '#ff7b7b', '#c685ff', '#ffad42'];
const MARKER_ICONS = [
  { id: 'pin', label: '★' },
  { id: 'home', label: '⌂' },
  { id: 'chest', label: '◆' },
  { id: 'warn', label: '!' },
  { id: 'mine', label: '▲' },
];

export const ExplorationMapModal: React.FC<ExplorationMapModalProps> = ({
  exploration,
  playerTileX,
  playerTileY,
  playerFacing,
  currentBiome,
  spawnTile,
  buildings,
  v72Landmarks,
  customMarkers,
  activeWaypointMarkerId,
  onCreateMarker,
  onUpdateMarker,
  onDeleteMarker,
  onSetWaypoint,
  onClose,
}) => {
  const gs = exploration.gridSize; // 512
  const worldSize = exploration.world.size; // 1024
  const ratio = exploration.ratio; // 2

  const playerCellX = clamp(playerTileX / ratio, 0, gs);
  const playerCellY = clamp(playerTileY / ratio, 0, gs);

  const [zoom, setZoom] = useState<number>(1.5);
  const [center, setCenter] = useState<{ x: number; y: number }>({
    x: playerCellX,
    y: playerCellY,
  });

  // Marker editor state (creating new pin or editing selected custom marker)
  const [selectedMarkerId, setSelectedMarkerId] = useState<string | null>(null);
  const [draftCoords, setDraftCoords] = useState<{ x: number; y: number }>({
    x: Math.round(playerTileX),
    y: Math.round(playerTileY),
  });
  const [draftName, setDraftName] = useState('Waypoint');
  const [draftDesc, setDraftDesc] = useState('');
  const [draftColor, setDraftColor] = useState('#ffd447');
  const [draftIcon, setDraftIcon] = useState('pin');

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const dragRef = useRef<{
    active: boolean;
    pointerId: number | null;
    startX: number;
    startY: number;
    startCenterX: number;
    startCenterY: number;
    movedPx: number;
  }>({
    active: false,
    pointerId: null,
    startX: 0,
    startY: 0,
    startCenterX: playerCellX,
    startCenterY: playerCellY,
    movedPx: 0,
  });

  const viewSpan = gs / zoom;
  const clampedCenterX =
    zoom <= 1 ? gs * 0.5 : clamp(center.x, viewSpan * 0.5, gs - viewSpan * 0.5);
  const clampedCenterY =
    zoom <= 1 ? gs * 0.5 : clamp(center.y, viewSpan * 0.5, gs - viewSpan * 0.5);
  const cellX0 = clampedCenterX - viewSpan * 0.5;
  const cellY0 = clampedCenterY - viewSpan * 0.5;

  const revision = exploration.getRevision();

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const w = canvas.width;
    const h = canvas.height;
    const img = ctx.createImageData(w, h);
    exploration.writeRegionImageData(img.data, w, h, cellX0, cellY0, viewSpan, viewSpan);
    ctx.putImageData(img, 0, 0);
  }, [exploration, revision, cellX0, cellY0, viewSpan]);

  const adjustZoom = (delta: number) => {
    setZoom((z) => clamp(Math.round((z + delta) * 2) / 2, 1, 4));
  };

  const handleRecenter = () => {
    setCenter({ x: playerCellX, y: playerCellY });
  };

  const selectCustomMarker = (m: CustomMapMarker) => {
    setSelectedMarkerId(m.id);
    setDraftCoords({ x: m.tileX, y: m.tileY });
    setDraftName(m.name);
    setDraftDesc(m.description);
    setDraftColor(m.color);
    setDraftIcon(m.icon);
  };

  const startNewPinAt = (tx: number, ty: number, label = 'Custom Pin') => {
    setSelectedMarkerId(null);
    setDraftCoords({
      x: clamp(Math.round(tx), 0, worldSize - 1),
      y: clamp(Math.round(ty), 0, worldSize - 1),
    });
    setDraftName(label);
    setDraftDesc('');
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    const el = viewportRef.current;
    if (!el) return;
    dragRef.current = {
      active: true,
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      startCenterX: clampedCenterX,
      startCenterY: clampedCenterY,
      movedPx: 0,
    };
    try {
      el.setPointerCapture(e.pointerId);
    } catch {
      // Ignore synthetic event limitations
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const d = dragRef.current;
    if (!d.active || d.pointerId !== e.pointerId) return;
    const el = viewportRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;

    d.movedPx = Math.max(d.movedPx, Math.hypot(e.clientX - d.startX, e.clientY - d.startY));
    const dxCells = ((e.clientX - d.startX) / rect.width) * viewSpan;
    const dyCells = ((e.clientY - d.startY) / rect.height) * viewSpan;

    setCenter({
      x: clamp(d.startCenterX - dxCells, viewSpan * 0.5, gs - viewSpan * 0.5),
      y: clamp(d.startCenterY - dyCells, viewSpan * 0.5, gs - viewSpan * 0.5),
    });
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    const d = dragRef.current;
    if (d.pointerId !== e.pointerId) return;
    const wasTap = d.movedPx < 6;
    d.active = false;
    d.pointerId = null;
    try {
      viewportRef.current?.releasePointerCapture(e.pointerId);
    } catch {
      // Ignore
    }

    if (wasTap && viewportRef.current) {
      const rect = viewportRef.current.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        const fx = (e.clientX - rect.left) / rect.width;
        const fy = (e.clientY - rect.top) / rect.height;
        const tileX = Math.round((cellX0 + fx * viewSpan) * ratio);
        const tileY = Math.round((cellY0 + fy * viewSpan) * ratio);
        startNewPinAt(tileX, tileY);
      }
    }
  };

  const handleWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    if (Math.abs(e.deltaY) < 1) return;
    adjustZoom(e.deltaY < 0 ? 0.5 : -0.5);
  };

  const exploredPct = exploration.getExploredPercentage();
  // Strictly show ONLY discovered V7.2 landmarks (never spoil undiscovered ones!)
  const discoveredV72 = v72Landmarks.filter((lm) => lm.discovered);
  const discoveredWorldV6 = exploration.world.landmarks.filter((lm) =>
    exploration.discoveredLandmarkIds.has(lm.id)
  );

  const playerPctX = ((playerCellX - cellX0) / viewSpan) * 100;
  const playerPctY = ((playerCellY - cellY0) / viewSpan) * 100;
  const spawnPctX = ((spawnTile.x / ratio - cellX0) / viewSpan) * 100;
  const spawnPctY = ((spawnTile.y / ratio - cellY0) / viewSpan) * 100;
  const draftPctX = ((draftCoords.x / ratio - cellX0) / viewSpan) * 100;
  const draftPctY = ((draftCoords.y / ratio - cellY0) / viewSpan) * 100;

  const toPct = (tx: number, ty: number) => ({
    x: ((tx / ratio - cellX0) / viewSpan) * 100,
    y: ((ty / ratio - cellY0) / viewSpan) * 100,
  });

  const handleSaveMarker = () => {
    if (selectedMarkerId) {
      onUpdateMarker(selectedMarkerId, {
        name: draftName.trim() || 'Marker',
        description: draftDesc.trim(),
        color: draftColor,
        icon: draftIcon,
      });
    } else {
      const created = onCreateMarker({
        name: draftName.trim() || 'Custom Pin',
        description: draftDesc.trim(),
        icon: draftIcon,
        color: draftColor,
        tileX: draftCoords.x,
        tileY: draftCoords.y,
      });
      if (created) {
        setSelectedMarkerId(created.id);
      }
    }
  };

  return (
    <div
      className="pointer-events-auto fixed inset-0 z-40 flex items-center justify-center bg-[#0b110f]/82 p-2 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="World Exploration Map"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="pixel-panel w-full max-w-[680px] max-h-[94dvh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-3.5 py-2.5 border-b-2 border-[#120f0d] bg-[#2a221c] flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <PixelMapIcon className="w-4 h-4 text-[#84dc62] shrink-0" />
            <div className="min-w-0">
              <h2 className="text-[12px] sm:text-[13px] tracking-wider text-[#f4efe1] truncate">
                Exploration Map & Waypoints
              </h2>
              <p className="font-data text-[10px] text-[#b8aa95] truncate">
                {worldSize}×{worldSize} · Seed {exploration.world.seed} · {exploredPct.toFixed(1)}% Explored ·{' '}
                {discoveredV72.length}/{v72Landmarks.length} V7.2 Landmarks
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close map"
            className="pixel-btn min-w-[44px] min-h-[40px] px-2.5 flex items-center justify-center gap-1 text-[10px]"
          >
            <PixelCloseIcon className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Close</span>
          </button>
        </div>

        {/* Map Canvas + Marker Studio */}
        <div className="p-3 flex flex-col gap-2.5 overflow-y-auto pixel-scroll">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div className="font-data text-[10px] text-[#dfd5c1]">
              Pos ({Math.round(playerTileX)}, {Math.round(playerTileY)}) ·{' '}
              <span className="text-[#84dc62]">{currentBiome}</span>
            </div>
            <div className="flex items-center gap-1.5 flex-wrap">
              <button
                type="button"
                onClick={() => startNewPinAt(playerTileX, playerTileY, 'Base Pin')}
                className="pixel-btn min-h-[34px] px-2 text-[9px] text-[#84dc62]"
              >
                Pin Here
              </button>
              <button
                type="button"
                onClick={() =>
                  onSetWaypoint(activeWaypointMarkerId === 'spawn' ? null : 'spawn')
                }
                className={`pixel-btn min-h-[34px] px-2 text-[9px] ${
                  activeWaypointMarkerId === 'spawn' ? 'pixel-btn-warm' : ''
                }`}
              >
                {activeWaypointMarkerId === 'spawn' ? 'Spawn Pinned' : 'Pin Spawn'}
              </button>
              <button
                type="button"
                onClick={handleRecenter}
                className="pixel-btn min-h-[34px] px-2 text-[9px] text-[#e6be53]"
              >
                Center
              </button>
              <button
                type="button"
                onClick={() => adjustZoom(-0.5)}
                disabled={zoom <= 1}
                aria-label="Map zoom out"
                className="pixel-btn min-w-[34px] min-h-[34px] flex items-center justify-center disabled:opacity-45"
              >
                <PixelMinusIcon className="w-4 h-4" />
              </button>
              <span className="font-data text-[10px] font-semibold text-[#e6dcc8] min-w-[28px] text-center">
                {zoom.toFixed(1)}x
              </span>
              <button
                type="button"
                onClick={() => adjustZoom(0.5)}
                disabled={zoom >= 4}
                aria-label="Map zoom in"
                className="pixel-btn min-w-[34px] min-h-[34px] flex items-center justify-center disabled:opacity-45"
              >
                <PixelPlusIcon className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div
            ref={viewportRef}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
            onWheel={handleWheel}
            className="relative w-full aspect-square max-h-[48dvh] mx-auto border-2 border-[#0d0a08] bg-[#121614] overflow-hidden touch-none cursor-crosshair select-none"
          >
            <canvas
              ref={canvasRef}
              width={256}
              height={256}
              className="w-full h-full pixelated block pointer-events-none"
            />

            {/* Spawn Beacon */}
            {spawnPctX >= -4 && spawnPctX <= 104 && spawnPctY >= -4 && spawnPctY <= 104 && (
              <button
                type="button"
                onPointerUp={(e) => {
                  e.stopPropagation();
                  onSetWaypoint(activeWaypointMarkerId === 'spawn' ? null : 'spawn');
                }}
                style={{ left: `${spawnPctX}%`, top: `${spawnPctY}%` }}
                title="World Spawn — Tap to track waypoint"
                className="absolute -translate-x-1/2 -translate-y-1/2 px-1 py-0.5 bg-[#1a292b]/90 border border-[#72e6f5] font-data text-[8px] text-[#72e6f5] cursor-pointer"
              >
                Spawn
              </button>
            )}

            {/* Legacy V6 Discovered Landmarks */}
            {discoveredWorldV6.map((lm) => {
              const p = toPct(lm.tileX, lm.tileY);
              if (p.x < -4 || p.x > 104 || p.y < -4 || p.y > 104) return null;
              return (
                <div
                  key={`wlm-${lm.id}`}
                  style={{ left: `${p.x}%`, top: `${p.y}%` }}
                  className="pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 flex flex-col items-center"
                >
                  <span className="w-2 h-2 bg-[#b59c6b] border border-[#120e0b]" />
                </div>
              );
            })}

            {/* Player Placed Buildings */}
            {buildings.map((bld) => {
              const def = getBuildingDef(bld.buildingId);
              const p = toPct(bld.tileX + 1, bld.tileY + 1);
              if (p.x < -4 || p.x > 104 || p.y < -4 || p.y > 104) return null;
              const wpId = `bld:${bld.id}`;
              const isWp = activeWaypointMarkerId === wpId;
              return (
                <button
                  key={bld.id}
                  type="button"
                  onPointerUp={(e) => {
                    e.stopPropagation();
                    onSetWaypoint(isWp ? null : wpId);
                  }}
                  style={{ left: `${p.x}%`, top: `${p.y}%` }}
                  title={`${bld.customName || def?.name || 'Building'} — Tap to toggle compass waypoint`}
                  className="absolute -translate-x-1/2 -translate-y-1/2 flex flex-col items-center cursor-pointer"
                >
                  <span
                    className={`w-3 h-3 border ${
                      isWp
                        ? 'bg-[#84dc62] border-[#fff8ee] ring-2 ring-[#84dc62]/60'
                        : 'bg-[#e8b878] border-[#120e0b]'
                    }`}
                  />
                  <span className="mt-0.5 px-1 bg-[#14100d]/90 border border-[#544434] font-data text-[8px] leading-tight text-[#f5dfb2] whitespace-nowrap">
                    {bld.customName || def?.name || 'House'}
                  </span>
                </button>
              );
            })}

            {/* Discovered V7.2 Landmarks ONLY */}
            {discoveredV72.map((lm) => {
              const def = getV72LandmarkDef(lm.kind);
              const p = toPct(lm.tileX, lm.tileY);
              if (p.x < -4 || p.x > 104 || p.y < -4 || p.y > 104) return null;
              const wpId = `lm:${lm.id}`;
              const isWp = activeWaypointMarkerId === wpId;
              return (
                <button
                  key={lm.id}
                  type="button"
                  onPointerUp={(e) => {
                    e.stopPropagation();
                    onSetWaypoint(isWp ? null : wpId);
                  }}
                  style={{ left: `${p.x}%`, top: `${p.y}%` }}
                  title={`${lm.name} — Tap to toggle compass waypoint`}
                  className="absolute -translate-x-1/2 -translate-y-1/2 flex flex-col items-center cursor-pointer"
                >
                  <span
                    className={`w-3.5 h-3.5 border flex items-center justify-center font-data text-[8px] font-bold text-[#120e0b] ${
                      isWp ? 'border-[#fff8ee] ring-2 ring-[#ffd447]/70' : 'border-[#120e0b]'
                    }`}
                    style={{ backgroundColor: def?.mapColor ?? '#ffd447' }}
                  >
                    {def?.iconSymbol ?? '★'}
                  </span>
                  <span className="mt-0.5 px-1 bg-[#120e0b]/90 border border-[#4b3f35] font-data text-[8px] leading-tight text-[#f5dfb2] whitespace-nowrap">
                    {lm.name}
                  </span>
                </button>
              );
            })}

            {/* Custom Player Map Markers */}
            {customMarkers.map((m) => {
              const p = toPct(m.tileX, m.tileY);
              if (p.x < -4 || p.x > 104 || p.y < -4 || p.y > 104) return null;
              const iconGlyph = MARKER_ICONS.find((i) => i.id === m.icon)?.label ?? '★';
              const isSel = selectedMarkerId === m.id;
              const isWp = activeWaypointMarkerId === m.id;
              return (
                <button
                  key={m.id}
                  type="button"
                  onPointerUp={(e) => {
                    e.stopPropagation();
                    selectCustomMarker(m);
                  }}
                  style={{ left: `${p.x}%`, top: `${p.y}%` }}
                  title={`${m.name}${m.description ? `: ${m.description}` : ''}`}
                  className="absolute -translate-x-1/2 -translate-y-1/2 flex flex-col items-center cursor-pointer"
                >
                  <span
                    className={`w-4 h-4 rounded-full border-2 flex items-center justify-center text-[9px] font-bold text-[#120e0b] ${
                      isSel || isWp ? 'border-[#fff8ee] scale-110' : 'border-[#120e0b]'
                    }`}
                    style={{ backgroundColor: m.color }}
                  >
                    {iconGlyph}
                  </span>
                  <span className="mt-0.5 px-1 bg-[#120e0b]/95 border border-[#4b3f35] font-data text-[8px] leading-tight text-[#fff8ee] whitespace-nowrap">
                    {m.name}
                  </span>
                </button>
              );
            })}

            {/* Draft Pin Reticle when creating a new marker */}
            {!selectedMarkerId &&
              draftPctX >= -4 &&
              draftPctX <= 104 &&
              draftPctY >= -4 &&
              draftPctY <= 104 && (
                <div
                  style={{ left: `${draftPctX}%`, top: `${draftPctY}%` }}
                  className="pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 w-4 h-4 border-2 border-dashed border-[#84dc62]"
                />
              )}

            {/* Player Indicator */}
            {playerPctX >= -3 &&
              playerPctX <= 103 &&
              playerPctY >= -3 &&
              playerPctY <= 103 && (
                <div
                  style={{ left: `${playerPctX}%`, top: `${playerPctY}%` }}
                  className="pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 flex items-center justify-center"
                  aria-label="Player position"
                >
                  <span className="w-3.5 h-3.5 bg-[#e04850] border-2 border-[#fff8ee] flex items-center justify-center text-[7px] leading-none text-[#fff8ee]">
                    {FACING_ARROWS[playerFacing]}
                  </span>
                </div>
              )}
          </div>

          {/* Custom Marker CRUD Panel */}
          <div className="bg-[#1b1612] border-2 border-[#120f0d] p-2.5 space-y-2">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <span className="text-[10px] text-[#e6be53]">
                {selectedMarkerId
                  ? `Edit Marker (${draftCoords.x}, ${draftCoords.y})`
                  : `New Pin at (${draftCoords.x}, ${draftCoords.y}) · Tap anywhere on map to aim`}
              </span>
              {selectedMarkerId && (
                <button
                  type="button"
                  onClick={() => startNewPinAt(playerTileX, playerTileY)}
                  className="font-data text-[10px] text-[#84dc62] underline"
                >
                  + New Pin
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
              <input
                type="text"
                maxLength={32}
                value={draftName}
                onChange={(e) => setDraftName(e.target.value)}
                placeholder="Marker Name"
                className="px-2 py-1.5 bg-[#120f0d] border border-[#3d332a] font-data text-[11px] text-[#f4efe1] focus:outline-none focus:border-[#84dc62]"
              />
              <input
                type="text"
                maxLength={80}
                value={draftDesc}
                onChange={(e) => setDraftDesc(e.target.value)}
                placeholder="Short note (optional)"
                className="px-2 py-1.5 bg-[#120f0d] border border-[#3d332a] font-data text-[11px] text-[#f4efe1] focus:outline-none focus:border-[#84dc62]"
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1">
                {MARKER_COLORS.map((hex) => (
                  <button
                    key={hex}
                    type="button"
                    aria-label={`Marker color ${hex}`}
                    onClick={() => setDraftColor(hex)}
                    className={`w-6 h-6 border-2 ${
                      draftColor === hex ? 'border-[#fff8ee] scale-110' : 'border-[#0b0907]'
                    }`}
                    style={{ backgroundColor: hex }}
                  />
                ))}
                <span className="w-px h-5 bg-[#382f26] mx-1" />
                {MARKER_ICONS.map((ic) => (
                  <button
                    key={ic.id}
                    type="button"
                    onClick={() => setDraftIcon(ic.id)}
                    className={`pixel-btn w-7 h-7 text-[11px] ${
                      draftIcon === ic.id ? 'pixel-btn-accent' : ''
                    }`}
                  >
                    {ic.label}
                  </button>
                ))}
              </div>

              <div className="flex flex-wrap gap-1.5">
                <button
                  type="button"
                  onClick={handleSaveMarker}
                  className="pixel-btn pixel-btn-accent min-h-[34px] px-3 text-[10px]"
                >
                  {selectedMarkerId ? 'Update Pin' : 'Place Pin'}
                </button>
                {selectedMarkerId && (
                  <>
                    <button
                      type="button"
                      onClick={() =>
                        onSetWaypoint(
                          activeWaypointMarkerId === selectedMarkerId ? null : selectedMarkerId
                        )
                      }
                      className={`pixel-btn min-h-[34px] px-2.5 text-[10px] ${
                        activeWaypointMarkerId === selectedMarkerId ? 'pixel-btn-warm' : ''
                      }`}
                    >
                      {activeWaypointMarkerId === selectedMarkerId ? 'Untrack' : 'Track Compass'}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const delId = selectedMarkerId;
                        onDeleteMarker(delId);
                        startNewPinAt(playerTileX, playerTileY);
                      }}
                      className="pixel-btn min-h-[34px] px-2.5 text-[10px] text-[#ff9385]"
                    >
                      Delete
                    </button>
                  </>
                )}
              </div>
            </div>

            {customMarkers.length > 0 && (
              <div className="flex flex-wrap gap-1 pt-1 border-t border-[#2b231b]">
                {customMarkers.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => {
                      selectCustomMarker(m);
                      setCenter({
                        x: clamp(m.tileX / ratio, 0, gs),
                        y: clamp(m.tileY / ratio, 0, gs),
                      });
                    }}
                    className={`pixel-btn px-2 py-1 flex items-center gap-1 font-data text-[9px] ${
                      selectedMarkerId === m.id ? 'pixel-slot-selected' : ''
                    }`}
                  >
                    <span
                      className="w-2 h-2 rounded-full"
                      style={{ backgroundColor: m.color }}
                    />
                    <span>{m.name}</span>
                    {activeWaypointMarkerId === m.id && (
                      <span className="text-[#84dc62]">★</span>
                    )}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Compact 9-Biome Legend */}
          <div className="bg-[#1b1612] border-2 border-[#120f0d] p-2">
            <div className="grid grid-cols-3 sm:grid-cols-4 gap-x-2.5 gap-y-1 font-data text-[10px] text-[#ded3be]">
              {LEGEND_BIOMES.map((item) => (
                <div key={item.label} className="flex items-center gap-1.5 min-w-0">
                  <span
                    className="w-2.5 h-2.5 border border-[#0b0907] shrink-0"
                    style={{ backgroundColor: item.color }}
                    aria-hidden="true"
                  />
                  <span className="truncate">{item.label}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
