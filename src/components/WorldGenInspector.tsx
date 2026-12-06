import React, { useEffect, useMemo, useState } from 'react';
import { WORLD_CONFIG } from '../game/config/worldConfig';
import {
  BIOME_LABELS,
  BIOME_MAP_COLORS,
  BiomeId,
  DebugSnapshot,
  TileFlag,
  V6DebugLayerId,
  WaterDepth,
  WaterType,
  WorldData,
} from '../game/world/types';

type InspectorTab = 'layers' | 'ecosystem' | 'audit' | 'stats' | 'perf';

interface LayerMeta {
  readonly id: V6DebugLayerId;
  readonly label: string;
  readonly group: 'Terrain' | 'Water' | 'Climate' | 'Ecology';
  readonly legend: readonly { readonly color: string; readonly text: string }[];
}

export const V6_DEBUG_LAYERS: readonly LayerMeta[] = [
  {
    id: 'final_elevation',
    label: 'Final Elev',
    group: 'Terrain',
    legend: [
      { color: '#1b3554', text: 'Basin' },
      { color: '#4d7c49', text: 'Low' },
      { color: '#c4b072', text: 'High' },
      { color: '#f2f5f7', text: 'Peak' },
    ],
  },
  {
    id: 'landmass',
    label: 'Landmass',
    group: 'Terrain',
    legend: [
      { color: '#111b2e', text: 'Oceanic' },
      { color: '#426b8c', text: 'Coast' },
      { color: '#84dc62', text: 'Core' },
    ],
  },
  {
    id: 'continental',
    label: 'Continental',
    group: 'Terrain',
    legend: [
      { color: '#182436', text: 'Deep' },
      { color: '#6b9463', text: 'Shelf' },
      { color: '#e6d8ad', text: 'Upland' },
    ],
  },
  {
    id: 'regional',
    label: 'Regional',
    group: 'Terrain',
    legend: [
      { color: '#2b446e', text: 'Trough' },
      { color: '#5c6b57', text: 'Neutral' },
      { color: '#d98a4a', text: 'Uplift' },
    ],
  },
  {
    id: 'slope',
    label: 'Slope',
    group: 'Terrain',
    legend: [
      { color: '#1d2b1f', text: 'Flat' },
      { color: '#e6be53', text: 'Hill' },
      { color: '#e04850', text: 'Steep' },
    ],
  },
  {
    id: 'flatland',
    label: 'Flatland',
    group: 'Terrain',
    legend: [
      { color: '#181818', text: 'Sloped' },
      { color: '#59a869', text: 'Plains' },
      { color: '#b8f078', text: 'Shelf' },
    ],
  },
  {
    id: 'mountain',
    label: 'Mountain',
    group: 'Terrain',
    legend: [
      { color: '#17171a', text: 'None' },
      { color: '#7a7d8a', text: 'Foothill' },
      { color: '#f3f7fa', text: 'Ridge' },
    ],
  },
  {
    id: 'valley',
    label: 'Valley',
    group: 'Terrain',
    legend: [
      { color: '#18191c', text: 'Outside' },
      { color: '#40786c', text: 'Basin' },
      { color: '#7ee6b8', text: 'Channel' },
    ],
  },
  {
    id: 'plateau',
    label: 'Plateau',
    group: 'Terrain',
    legend: [
      { color: '#1a1816', text: 'Outside' },
      { color: '#9c7853', text: 'Rim' },
      { color: '#f0cb89', text: 'Mesa' },
    ],
  },
  {
    id: 'volcanic',
    label: 'Volcanic',
    group: 'Terrain',
    legend: [
      { color: '#1a1515', text: 'Cool' },
      { color: '#b53f24', text: 'Heat' },
      { color: '#ffd04d', text: 'Caldera' },
    ],
  },
  {
    id: 'main_water',
    label: 'Main Water',
    group: 'Water',
    legend: [
      { color: '#181818', text: 'Land' },
      { color: '#2b7cc2', text: 'Lake' },
      { color: '#64d2ff', text: 'River' },
    ],
  },
  {
    id: 'isolated_pond',
    label: 'Iso Ponds',
    group: 'Water',
    legend: [
      { color: '#181818', text: 'Land' },
      { color: '#3bf0c5', text: 'Pond' },
    ],
  },
  {
    id: 'water_connectivity',
    label: 'Water CC',
    group: 'Water',
    legend: [
      { color: '#181818', text: 'Dry' },
      { color: '#46a8ff', text: 'Global Net' },
      { color: '#f2b84b', text: 'Iso Basin' },
    ],
  },
  {
    id: 'temperature',
    label: 'Temp',
    group: 'Climate',
    legend: [
      { color: '#4d9de0', text: 'Frigid' },
      { color: '#84dc62', text: 'Mild' },
      { color: '#e85d3f', text: 'Hot' },
    ],
  },
  {
    id: 'moisture',
    label: 'Moisture',
    group: 'Climate',
    legend: [
      { color: '#c79c52', text: 'Arid' },
      { color: '#5fa875', text: 'Humid' },
      { color: '#3399ff', text: 'Wet' },
    ],
  },
  {
    id: 'biome',
    label: 'Biome',
    group: 'Climate',
    legend: [
      { color: BIOME_MAP_COLORS[BiomeId.Forest], text: 'For' },
      { color: BIOME_MAP_COLORS[BiomeId.Desert], text: 'Dst' },
      { color: BIOME_MAP_COLORS[BiomeId.SnowyMountains], text: 'Snw' },
      { color: BIOME_MAP_COLORS[BiomeId.Jungle], text: 'Jng' },
    ],
  },
  {
    id: 'tree_density',
    label: 'Trees (7)',
    group: 'Ecology',
    legend: [
      { color: '#1c1f1a', text: 'T0' },
      { color: '#45753b', text: 'T3' },
      { color: '#9df065', text: 'T6' },
    ],
  },
  {
    id: 'vegetation_density',
    label: 'Veg Dense',
    group: 'Ecology',
    legend: [
      { color: '#211c17', text: 'Bare' },
      { color: '#588c46', text: 'Mid' },
      { color: '#b7f272', text: 'Lush' },
    ],
  },
  {
    id: 'geological_region',
    label: 'Geo Strata',
    group: 'Ecology',
    legend: [
      { color: '#8a857e', text: 'Granite' },
      { color: '#d4a656', text: 'Sand' },
      { color: '#78d2f5', text: 'Quartz' },
      { color: '#c45276', text: 'Precious' },
    ],
  },
  {
    id: 'resource_deposit',
    label: 'Deposits',
    group: 'Ecology',
    legend: [
      { color: '#1a1816', text: 'Low' },
      { color: '#b87635', text: 'Vein' },
      { color: '#ffe36e', text: 'Rich' },
    ],
  },
  {
    id: 'object_placement',
    label: 'Objects',
    group: 'Ecology',
    legend: [
      { color: '#161618', text: 'Water/Empty' },
      { color: '#548c60', text: 'Mid' },
      { color: '#f5be62', text: 'Dense' },
    ],
  },
];

const GEO_REGION_NAMES = [
  'Granite Shield',
  'Limestone Karst',
  'Slate Highlands',
  'Iron/Copper Lode',
  'Sandstone Mesa',
  'Basalt Trap',
  'Quartz Crystal Vein',
  'Precious Intrusion',
] as const;

const GEO_REGION_RGB: readonly [number, number, number][] = [
  [138, 133, 126],
  [208, 200, 168],
  [96, 114, 134],
  [184, 108, 66],
  [212, 166, 86],
  [78, 68, 72],
  [120, 210, 245],
  [196, 82, 118],
];

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  const n = parseInt(clean, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

const BIOME_RGB_LIST: readonly [number, number, number][] = [
  hexToRgb(BIOME_MAP_COLORS[BiomeId.Forest]),
  hexToRgb(BIOME_MAP_COLORS[BiomeId.Desert]),
  hexToRgb(BIOME_MAP_COLORS[BiomeId.SnowyMountains]),
  hexToRgb(BIOME_MAP_COLORS[BiomeId.Meadow]),
  hexToRgb(BIOME_MAP_COLORS[BiomeId.FruitGrove]),
  hexToRgb(BIOME_MAP_COLORS[BiomeId.Jungle]),
  hexToRgb(BIOME_MAP_COLORS[BiomeId.Swamp]),
  hexToRgb(BIOME_MAP_COLORS[BiomeId.RockyHighlands]),
  hexToRgb(BIOME_MAP_COLORS[BiomeId.Volcanic]),
];

function lerpColor(
  a: readonly [number, number, number],
  b: readonly [number, number, number],
  t: number
): [number, number, number] {
  const u = t < 0 ? 0 : t > 1 ? 1 : t;
  return [
    Math.round(a[0] + (b[0] - a[0]) * u),
    Math.round(a[1] + (b[1] - a[1]) * u),
    Math.round(a[2] + (b[2] - a[2]) * u),
  ];
}

function colorForLayerValue(layer: V6DebugLayerId, val: number): [number, number, number] {
  const t = val / 255;
  switch (layer) {
    case 'biome':
      return BIOME_RGB_LIST[val] ?? BIOME_RGB_LIST[0];
    case 'geological_region': {
      const idx = Math.min(7, Math.round((val / 255) * 7));
      return GEO_REGION_RGB[idx];
    }
    case 'final_elevation':
      if (t < 0.24) return lerpColor([22, 48, 84], [62, 112, 130], t / 0.24);
      if (t < 0.56) return lerpColor([72, 130, 74], [192, 174, 108], (t - 0.24) / 0.32);
      return lerpColor([142, 122, 102], [244, 247, 250], (t - 0.56) / 0.44);
    case 'landmass':
    case 'continental':
      return t < 0.45
        ? lerpColor([16, 26, 44], [64, 118, 152], t / 0.45)
        : lerpColor([82, 168, 98], [234, 224, 172], (t - 0.45) / 0.55);
    case 'regional':
      return t < 0.5
        ? lerpColor([42, 70, 120], [92, 107, 87], t * 2)
        : lerpColor([92, 107, 87], [228, 146, 78], (t - 0.5) * 2);
    case 'slope':
      return t < 0.4
        ? lerpColor([26, 36, 28], [230, 190, 83], t / 0.4)
        : lerpColor([230, 190, 83], [228, 68, 76], (t - 0.4) / 0.6);
    case 'flatland':
      return val < 25 ? [24, 24, 26] : lerpColor([76, 152, 92], [190, 245, 126], t);
    case 'mountain':
      return val < 15 ? [22, 22, 26] : lerpColor([102, 108, 122], [244, 248, 252], t);
    case 'valley':
      return val < 20 ? [24, 25, 28] : lerpColor([50, 108, 96], [134, 236, 186], t);
    case 'plateau':
      return val < 20 ? [24, 22, 20] : lerpColor([146, 106, 68], [244, 206, 134], t);
    case 'volcanic':
      return val < 10
        ? [24, 20, 20]
        : t < 0.55
          ? lerpColor([118, 42, 30], [218, 86, 36], t / 0.55)
          : lerpColor([218, 86, 36], [255, 214, 82], (t - 0.55) / 0.45);
    case 'main_water':
      if (val === 0) return [24, 24, 26];
      if (val >= 220) return [100, 210, 255]; // River
      return [43, 124, 194]; // Lake
    case 'isolated_pond':
      return val > 0 ? [59, 240, 197] : [24, 24, 26];
    case 'water_connectivity':
      if (val === 0) return [24, 24, 26];
      if (val >= 220) return [70, 168, 255]; // Main global water network
      return [242, 184, 75]; // Disconnected elevated pond component
    case 'temperature':
      return t < 0.5
        ? lerpColor([72, 150, 224], [132, 220, 98], t * 2)
        : lerpColor([132, 220, 98], [234, 90, 62], (t - 0.5) * 2);
    case 'moisture':
      return t < 0.45
        ? lerpColor([198, 152, 78], [94, 168, 114], t / 0.45)
        : lerpColor([94, 168, 114], [52, 152, 255], (t - 0.45) / 0.55);
    case 'tree_density':
      return val < 20 ? [26, 28, 24] : lerpColor([58, 104, 52], [160, 242, 104], t);
    case 'vegetation_density':
      return lerpColor([32, 27, 22], [178, 240, 112], t);
    case 'resource_deposit':
      return val < 30 ? [26, 24, 22] : lerpColor([170, 108, 48], [255, 228, 112], t);
    case 'object_placement':
      return val === 0
        ? [20, 20, 22]
        : t < 0.55
          ? lerpColor([48, 92, 62], [116, 178, 96], t / 0.55)
          : lerpColor([116, 178, 96], [244, 190, 98], (t - 0.55) / 0.45);
  }
}

function describeLayerValue(world: WorldData, layer: V6DebugLayerId, val: number, gx: number, gy: number): string {
  const idx = gy * world.size + gx;
  const v6 = world.v6Data;
  switch (layer) {
    case 'biome':
      return BIOME_LABELS[val as BiomeId] ?? 'Unknown';
    case 'geological_region': {
      const reg = v6 ? v6.geoRegion[idx] : Math.round((val / 255) * 7);
      return GEO_REGION_NAMES[reg] ?? `Region ${reg}`;
    }
    case 'tree_density': {
      const tier = v6 ? v6.forestDensityClass[idx] : Math.round((val / 255) * 6);
      return `Forest Tier ${tier}/6`;
    }
    case 'main_water':
      return val >= 220
        ? `River (T${world.elevTier[idx]})`
        : val > 0
          ? `Lake (T${world.elevTier[idx]})`
          : 'Dry Land';
    case 'isolated_pond':
      return val > 0 ? `Isolated Pond (T${world.elevTier[idx]})` : 'No Pond';
    case 'water_connectivity':
      return val >= 220
        ? 'Main Water Net'
        : val > 0
          ? `Pond CC #${val - 110}`
          : 'Dry Land';
    case 'final_elevation':
      return `Tier ${world.elevTier[idx]} (${Math.round((val / 255) * 100)}%)`;
    case 'temperature':
      return `${Math.round((val / 255) * 100)}% Heat`;
    case 'moisture':
      return `${Math.round((val / 255) * 100)}% Humid`;
    default:
      return `${Math.round((val / 255) * 100)}%`;
  }
}

export const WorldGenInspector: React.FC<{
  world: WorldData | null;
  debug: DebugSnapshot;
}> = ({ world, debug }) => {
  const [tab, setTab] = useState<InspectorTab>('layers');
  const [activeLayer, setActiveLayer] = useState<V6DebugLayerId>('biome');
  const [groupFilter, setGroupFilter] = useState<'All' | 'Terrain' | 'Water' | 'Climate' | 'Ecology'>('All');
  const [showPlayerPin, setShowPlayerPin] = useState(true);
  const [hoverInfo, setHoverInfo] = useState<{ gx: number; gy: number; text: string } | null>(null);
  const canvasRef = React.useRef<HTMLCanvasElement | null>(null);

  const v6 = world?.v6Data;
  const visibleLayers = useMemo(
    () =>
      groupFilter === 'All'
        ? V6_DEBUG_LAYERS
        : V6_DEBUG_LAYERS.filter((l) => l.group === groupFilter),
    [groupFilter]
  );

  const activeMeta = useMemo(
    () => V6_DEBUG_LAYERS.find((l) => l.id === activeLayer) ?? V6_DEBUG_LAYERS[0],
    [activeLayer]
  );

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !world || tab !== 'layers') return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    if (v6) {
      const dim = v6.debugLayerSize; // 256
      const raster = v6.debugLayers[activeLayer];
      const img = ctx.createImageData(dim, dim);
      const out = img.data;
      for (let i = 0; i < raster.length; i++) {
        const [r, g, b] = colorForLayerValue(activeLayer, raster[i]);
        const p = i * 4;
        out[p] = r;
        out[p + 1] = g;
        out[p + 2] = b;
        out[p + 3] = 255;
      }
      ctx.putImageData(img, 0, 0);
      return;
    }

    // Legacy V3-V5 save fallback overview
    const dim = 256;
    const step = world.size / dim;
    const img = ctx.createImageData(dim, dim);
    const out = img.data;
    for (let py = 0; py < dim; py++) {
      const gy = Math.floor(py * step);
      const row = gy * world.size;
      for (let px = 0; px < dim; px++) {
        const gx = Math.floor(px * step);
        const idx = row + gx;
        const p = (py * dim + px) * 4;
        const flags = world.tileFlags[idx];
        if ((flags & TileFlag.Lava) !== 0) {
          out[p] = 244;
          out[p + 1] = 104;
          out[p + 2] = 36;
          out[p + 3] = 255;
          continue;
        }
        const wt = world.waterType[idx] as WaterType;
        if (wt !== WaterType.None) {
          const wd = world.waterDepth[idx] as WaterDepth;
          out[p] = wd === 3 ? 31 : 66;
          out[p + 1] = wd === 3 ? 111 : 176;
          out[p + 2] = wd === 3 ? 168 : 220;
          out[p + 3] = 255;
          continue;
        }
        const rgb = BIOME_RGB_LIST[world.biome[idx]] ?? BIOME_RGB_LIST[0];
        const shade = 0.8 + (world.elevTier[idx] / WORLD_CONFIG.MAX_ELEV_TIER) * 0.25;
        out[p] = Math.min(255, Math.round(rgb[0] * shade));
        out[p + 1] = Math.min(255, Math.round(rgb[1] * shade));
        out[p + 2] = Math.min(255, Math.round(rgb[2] * shade));
        out[p + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
  }, [world, v6, activeLayer, tab]);

  const handleCanvasMove = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (!world || !v6) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const rx = Math.max(0, Math.min(255, Math.floor(((e.clientX - rect.left) / rect.width) * 256)));
    const ry = Math.max(0, Math.min(255, Math.floor(((e.clientY - rect.top) / rect.height) * 256)));
    const gx = Math.min(world.size - 1, rx * 4);
    const gy = Math.min(world.size - 1, ry * 4);
    const val = v6.debugLayers[activeLayer][ry * 256 + rx];
    setHoverInfo({
      gx,
      gy,
      text: describeLayerValue(world, activeLayer, val, gx, gy),
    });
  };

  if (!world) return null;

  return (
    <aside
      aria-label="Debug panel"
      className="pixel-panel w-[290px] sm:w-[340px] max-h-[82vh] overflow-y-auto p-3 text-[11px] leading-snug"
    >
      {/* Top Status Bar */}
      <div className="flex items-center justify-between pb-1.5 mb-2 border-b border-[#4b3f35]">
        <div className="flex items-center gap-1.5 min-w-0">
          <span className="text-[11px] text-[#84dc62] tracking-wide truncate">
            {v6
              ? world.worldGenVersion >= 8
                ? 'V8 World Inspector'
                : 'V6 World Inspector'
              : 'World Debug (Legacy)'}
          </span>
          <span className="font-data text-[9px] px-1 bg-[#1e1a16] border border-[#4b3f35] text-[#f5cf6b]">
            v{world.worldGenVersion}
          </span>
        </div>
        <span className="font-data text-[11px] font-semibold text-[#f4efe1] shrink-0">
          {debug.fps} FPS
        </span>
      </div>

      {/* Live Coordinates & Chunk Telemetry */}
      <dl className="font-data grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5 text-[10px] pb-2 mb-2 border-b border-[#3a3028]">
        <dt className="text-[#b8aa95]">Pos</dt>
        <dd className="text-right">
          {debug.tileX.toFixed(1)}, {debug.tileY.toFixed(1)} · T{debug.elevTier}
        </dd>
        <dt className="text-[#b8aa95]">Biome</dt>
        <dd className="text-right truncate">
          {debug.biome} · {debug.secondaryBiome} ({debug.biomeBlendPct}%)
        </dd>
        <dt className="text-[#b8aa95]">Surface</dt>
        <dd className="text-right truncate">
          {debug.waterLabel} · {debug.tileFeature}
        </dd>
        <dt className="text-[#b8aa95]">Chunk</dt>
        <dd className="text-right">
          ({debug.chunkX}, {debug.chunkY}) · {debug.loadedChunks}/{debug.totalChunks} · {debug.zoom.toFixed(2)}x
        </dd>
      </dl>

      {/* Inspector Tabs */}
      {v6 && (
        <div className="grid grid-cols-5 gap-1 mb-2">
          {(['layers', 'ecosystem', 'audit', 'stats', 'perf'] as const).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => setTab(t)}
              className={`pixel-btn py-1 text-[9px] capitalize ${
                tab === t ? 'pixel-btn-accent text-[#fff]' : 'text-[#b8aa95]'
              }`}
            >
              {t === 'layers'
                ? 'Layers'
                : t === 'ecosystem'
                  ? 'Eco'
                  : t === 'audit'
                    ? `Aud ${v6.validation.qualityScore}`
                    : t === 'stats'
                      ? 'Stats'
                      : 'Perf'}
            </button>
          ))}
        </div>
      )}
      {!v6 && (
        <div className={`grid ${debug.ecosystem ? 'grid-cols-3' : 'grid-cols-2'} gap-1 mb-2`}>
          {(['layers', ...(debug.ecosystem ? (['ecosystem'] as const) : []), 'perf'] as const).map(
            (t) => (
              <button
                key={t}
                type="button"
                onClick={() => setTab(t)}
                className={`pixel-btn py-1 text-[9px] capitalize ${
                  tab === t ? 'pixel-btn-accent text-[#fff]' : 'text-[#b8aa95]'
                }`}
              >
                {t === 'layers' ? 'Overview' : t === 'ecosystem' ? 'Eco' : 'Perf'}
              </button>
            )
          )}
        </div>
      )}

      {/* TAB 1: 21-Layer Canvas & Legend */}
      {tab === 'layers' && (
        <div>
          {v6 && (
            <>
              <div className="flex items-center justify-between gap-1 mb-1.5">
                <div className="flex flex-wrap gap-1">
                  {(['All', 'Terrain', 'Water', 'Climate', 'Ecology'] as const).map((g) => (
                    <button
                      key={g}
                      type="button"
                      onClick={() => setGroupFilter(g)}
                      className={`px-1.5 py-0.5 text-[9px] font-data border ${
                        groupFilter === g
                          ? 'bg-[#3c5933] border-[#84dc62] text-[#f4efe1]'
                          : 'bg-[#171310] border-[#3a3028] text-[#b8aa95]'
                      }`}
                    >
                      {g}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() => setShowPlayerPin((p) => !p)}
                  className="px-1.5 py-0.5 text-[9px] font-data border border-[#3a3028] bg-[#171310] text-[#d9d0be]"
                >
                  {showPlayerPin ? 'Pin On' : 'Pin Off'}
                </button>
              </div>

              <div className="grid grid-cols-3 gap-1 max-h-[108px] overflow-y-auto pr-0.5 mb-2">
                {visibleLayers.map((layer) => (
                  <button
                    key={layer.id}
                    type="button"
                    onClick={() => setActiveLayer(layer.id)}
                    className={`px-1.5 py-1 text-[9px] font-data text-left truncate border ${
                      activeLayer === layer.id
                        ? 'bg-[#2c4727] border-[#84dc62] text-[#f4efe1]'
                        : 'bg-[#171310] border-[#2e261f] text-[#b8aa95] hover:text-[#f4efe1]'
                    }`}
                  >
                    {layer.label}
                  </button>
                ))}
              </div>
            </>
          )}

          <div className="relative w-full aspect-square max-w-[236px] mx-auto border-2 border-[#120f0d] bg-[#14110f]">
            <canvas
              ref={canvasRef}
              width={256}
              height={256}
              onMouseMove={handleCanvasMove}
              onMouseLeave={() => setHoverInfo(null)}
              className="w-full h-full pixelated block cursor-crosshair"
            />
            {showPlayerPin && (
              <span
                className="absolute w-2 h-2 -ml-1 -mt-1 bg-[#e04850] border border-[#fff8ee] pointer-events-none"
                style={{
                  left: `${(debug.tileX / world.size) * 100}%`,
                  top: `${(debug.tileY / world.size) * 100}%`,
                }}
                aria-hidden="true"
              />
            )}
          </div>

          {v6 && (
            <div className="mt-1.5 space-y-1">
              <div className="flex flex-wrap items-center justify-center gap-x-2.5 gap-y-0.5 font-data text-[9px] text-[#ded3be]">
                {activeMeta.legend.map((entry) => (
                  <span key={entry.text} className="inline-flex items-center gap-1">
                    <span
                      className="inline-block w-2 h-2 border border-[#0b0907]"
                      style={{ backgroundColor: entry.color }}
                    />
                    {entry.text}
                  </span>
                ))}
              </div>
              <div className="font-data text-[9px] text-center text-[#f5cf6b] min-h-[14px]">
                {hoverInfo
                  ? `(${hoverInfo.gx}, ${hoverInfo.gy}) · ${hoverInfo.text}`
                  : 'Hover map to inspect exact coordinates & layer metrics'}
              </div>
            </div>
          )}

          <div className="mt-1.5 pt-1.5 border-t border-[#3a3028] grid grid-cols-3 gap-x-1 gap-y-0.5 text-[9px] font-data text-[#b8aa95] text-center">
            <span>For {world.stats.forestPct}%</span>
            <span>Mdw {world.stats.meadowPct}%</span>
            <span>Grv {world.stats.fruitGrovePct}%</span>
            <span>Jng {world.stats.junglePct}%</span>
            <span>Swp {world.stats.swampPct}%</span>
            <span>Dst {world.stats.desertPct}%</span>
            <span>Rck {world.stats.rockyPct}%</span>
            <span>Snw {world.stats.snowPct}%</span>
            <span>Vlc {world.stats.volcanicPct}%</span>
          </div>
        </div>
      )}

      {/* TAB 1B: V7.1 Living World & Ecosystem Inspector (Dev Only) */}
      {tab === 'ecosystem' && debug.ecosystem && (
        <div className="space-y-2 font-data text-[10px]">
          <div className="bg-[#16120f] border border-[#2f261e] p-1.5 space-y-0.5 text-[9px]">
            <div className="text-[#84dc62] pb-0.5 border-b border-[#2e261f] flex justify-between">
              <span>Soil Under Player</span>
              <span className="capitalize text-[#f5cf6b]">
                {debug.ecosystem.soil.soilType.replace('_', ' ')}
              </span>
            </div>
            <div className="grid grid-cols-2 gap-x-2 gap-y-0.5">
              <span className="text-[#b8aa95]">Moisture:</span>
              <span className="text-right text-[#64d2ff]">
                {Math.round(debug.ecosystem.soil.moisture * 100)}%
              </span>
              <span className="text-[#b8aa95]">Fertility:</span>
              <span className="text-right text-[#84dc62]">
                {Math.round(debug.ecosystem.soil.fertility * 100)}%
              </span>
              <span className="text-[#b8aa95]">Nutrients / OM:</span>
              <span className="text-right text-[#ded3be]">
                {Math.round(debug.ecosystem.soil.nutrients * 100)}% / {Math.round(debug.ecosystem.soil.organicMatter * 100)}%
              </span>
              <span className="text-[#b8aa95]">Temp / Drain:</span>
              <span className="text-right text-[#ded3be]">
                {Math.round(debug.ecosystem.soil.temperatureC)}°C · {Math.round(debug.ecosystem.soil.drainage * 100)}%
              </span>
            </div>
          </div>

          <div className="bg-[#16120f] border border-[#2f261e] p-1.5 space-y-0.5 text-[9px]">
            <div className="text-[#84dc62] pb-0.5 border-b border-[#2e261f] flex justify-between">
              <span>Nearest Flora / Log</span>
              {debug.ecosystem.nearestEntity && (
                <span className="text-[#f5cf6b]">{debug.ecosystem.nearestEntity.distTiles}t</span>
              )}
            </div>
            {debug.ecosystem.nearestEntity ? (
              <div className="grid grid-cols-2 gap-x-2 gap-y-0.5">
                <span className="text-[#f4efe1] truncate">{debug.ecosystem.nearestEntity.speciesLabel}</span>
                <span className="text-right text-[#84dc62] truncate">
                  {debug.ecosystem.nearestEntity.stageLabel} ({debug.ecosystem.nearestEntity.progressPct}%)
                </span>
                <span className="text-[#b8aa95]">Suitability:</span>
                <span className="text-right text-[#ded3be]">
                  {Math.round(debug.ecosystem.nearestEntity.suitabilityScore * 100)}% · HP {Math.round(debug.ecosystem.nearestEntity.health)}
                </span>
                <span className="text-[#b8aa95]">Factor:</span>
                <span className="text-right text-[#f5cf6b] truncate">
                  {debug.ecosystem.nearestEntity.limitingFactor}
                </span>
              </div>
            ) : (
              <div className="text-[#b8aa95]">No vegetation within 7.5 tiles</div>
            )}
          </div>

          <div className="bg-[#16120f] border border-[#2f261e] p-1.5 space-y-0.5 text-[9px]">
            <div className="text-[#84dc62] pb-0.5 border-b border-[#2e261f] flex justify-between">
              <span>Nearest Wildlife AI</span>
              {debug.ecosystem.nearestAnimal && (
                <span className="text-[#f5cf6b] uppercase">
                  {debug.ecosystem.nearestAnimal.ageStage}
                </span>
              )}
            </div>
            {debug.ecosystem.nearestAnimal ? (
              <div className="space-y-0.5">
                <div className="flex justify-between">
                  <span className="text-[#f4efe1]">{debug.ecosystem.nearestAnimal.speciesLabel}</span>
                  <span className="text-[#7ee6b8]">{debug.ecosystem.nearestAnimal.aiState}</span>
                </div>
                <div className="text-[#b8aa95] truncate">
                  Goal: {debug.ecosystem.nearestAnimal.targetLabel}
                </div>
                <div className="grid grid-cols-5 gap-1 text-center pt-0.5 text-[8px]">
                  <span className="bg-[#1e1a16] px-0.5">H {debug.ecosystem.nearestAnimal.hunger}</span>
                  <span className="bg-[#1e1a16] px-0.5">T {debug.ecosystem.nearestAnimal.thirst}</span>
                  <span className="bg-[#1e1a16] px-0.5">R {debug.ecosystem.nearestAnimal.rest}</span>
                  <span className="bg-[#1e1a16] px-0.5">S {debug.ecosystem.nearestAnimal.safety}</span>
                  <span className="bg-[#1e1a16] px-0.5">G {debug.ecosystem.nearestAnimal.social}</span>
                </div>
              </div>
            ) : (
              <div className="text-[#b8aa95]">No wildlife within 14 tiles</div>
            )}
          </div>

          <div className="bg-[#16120f] border border-[#2f261e] p-1.5 space-y-0.5 text-[9px]">
            <div className="text-[#84dc62] pb-0.5 border-b border-[#2e261f] flex justify-between">
              <span>Simulation Telemetry</span>
              <span className="text-[#f5cf6b]">{debug.ecosystem.telemetry.avgTickMs} ms</span>
            </div>
            <div className="grid grid-cols-2 gap-x-2 gap-y-0.5">
              <span className="text-[#b8aa95]">Tracked / Dynamic:</span>
              <span className="text-right text-[#ded3be]">
                {debug.ecosystem.telemetry.totalTrackedNodes} / {debug.ecosystem.telemetry.dynamicEntities}
              </span>
              <span className="text-[#b8aa95]">Macro Regions / Soil:</span>
              <span className="text-right text-[#ded3be]">
                {debug.ecosystem.telemetry.macroRegionsSimulated} / {debug.ecosystem.telemetry.modifiedSoilCells} cells
              </span>
              <span className="text-[#b8aa95]">Wildlife / Cap:</span>
              <span className="text-right text-[#ded3be]">
                {debug.ecosystem.telemetry.activeWildlifeCount} / {debug.ecosystem.telemetry.worldWildlifeCarryingCapacity}
              </span>
              <span className="text-[#b8aa95]">Births / Deaths / Mig:</span>
              <span className="text-right text-[#ded3be]">
                {debug.ecosystem.telemetry.totalBirths} / {debug.ecosystem.telemetry.totalDeaths} / {debug.ecosystem.telemetry.totalMigrations}
              </span>
              <span className="text-[#b8aa95]">Region T / P / W:</span>
              <span className="text-right text-[#7ee6b8]">
                {debug.ecosystem.regionSummary
                  ? `${debug.ecosystem.regionSummary.trees} / ${debug.ecosystem.regionSummary.plants} / ${debug.ecosystem.regionSummary.wildlife}`
                  : 'N/A'}
              </span>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: Automated Validation Report & Water Invariants */}
      {tab === 'audit' && v6 && (
        <div className="space-y-2 font-data text-[10px]">
          <div className="flex items-center justify-between bg-[#16120f] border border-[#3a3028] px-2 py-1.5">
            <span className={v6.validation.passed ? 'text-[#84dc62]' : 'text-[#ff7878]'}>
              {v6.validation.passed ? 'ALL CHECKS PASSED' : 'VALIDATION WARNING'}
            </span>
            <span className="text-[#f5cf6b] font-semibold">
              Score {v6.validation.qualityScore}/100
            </span>
          </div>

          <div className="grid grid-cols-2 gap-1 text-[9px] bg-[#16120f] border border-[#2f261e] p-1.5">
            <span className="text-[#b8aa95]">Main Water Tier:</span>
            <span className="text-right text-[#7ed9f5]">
              T{v6.validation.mainWaterTier} ({v6.validation.mainWaterViolations} err)
            </span>
            <span className="text-[#b8aa95]">Isolated Ponds:</span>
            <span className="text-right text-[#3bf0c5]">
              {v6.validation.isolatedPondCount} ({v6.validation.pondConnectivityViolations} err)
            </span>
            <span className="text-[#b8aa95]">Waterfalls:</span>
            <span className="text-right text-[#ded3be]">{world.stats.waterfallTiles}</span>
            <span className="text-[#b8aa95]">Steep Cliffs / Frag:</span>
            <span className="text-right text-[#ded3be]">
              {v6.validation.steepCliffTilePct}% / {v6.validation.biomeFragmentationPct}%
            </span>
          </div>

          <div className="space-y-1">
            {v6.validation.checks.map((chk) => (
              <div
                key={chk.id}
                className="bg-[#16120f] border border-[#2e261f] px-2 py-1"
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="text-[#f4efe1] truncate">{chk.label}</span>
                  <span className={chk.passed ? 'text-[#84dc62]' : 'text-[#ff7878]'}>
                    {chk.passed ? 'PASS' : 'FAIL'}
                  </span>
                </div>
                <div className="text-[9px] text-[#b8aa95]">{chk.detail}</div>
              </div>
            ))}
          </div>

          {v6.validation.repairActions.length > 0 && (
            <div className="bg-[#1b1710] border border-[#5e4d2d] p-1.5 text-[9px] text-[#f5cf6b]">
              {v6.validation.repairActions.map((r) => (
                <div key={r}>Repaired: {r}</div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB 3: Macro Archetype, Generation Timing & Config Parameters */}
      {tab === 'stats' && v6 && (
        <div className="space-y-2 font-data text-[10px]">
          <div className="bg-[#16120f] border border-[#2f261e] p-1.5 space-y-0.5 text-[9px]">
            <div className="text-[#84dc62] pb-0.5 border-b border-[#2e261f]">
              Seed {world.seed} · {world.generationMs} ms total
            </div>
            <div className="flex justify-between">
              <span className="text-[#b8aa95]">Landmass:</span>
              <span className="text-[#f4efe1]">{v6.archetype.landmassStyle}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-[#b8aa95]">Mountains:</span>
              <span className="text-[#f4efe1]">
                {v6.archetype.mountainStyle} ({v6.archetype.mountainRanges})
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-[#b8aa95]">Hydrology:</span>
              <span className="text-[#f4efe1]">{v6.archetype.hydrologyStyle}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-[#b8aa95]">Forests:</span>
              <span className="text-[#f4efe1]">{v6.archetype.forestStyle}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-[#b8aa95]">Volcanoes:</span>
              <span className="text-[#f4efe1]">{v6.archetype.volcanoCount}</span>
            </div>
          </div>

          <div className="bg-[#16120f] border border-[#2f261e] p-1.5 space-y-1 text-[9px]">
            <div className="text-[#84dc62]">Stage Timings</div>
            {v6.stageTimings.map((st) => (
              <div key={st.stage} className="flex justify-between gap-2">
                <span className="text-[#b8aa95] truncate">{st.stage}</span>
                <span className="text-[#f5cf6b] shrink-0">{st.ms} ms</span>
              </div>
            ))}
          </div>

          <div className="bg-[#16120f] border border-[#2f261e] p-1.5 text-[9px] max-h-[110px] overflow-y-auto">
            <div className="text-[#84dc62] mb-0.5">Active V6 Parameters</div>
            <div className="grid grid-cols-2 gap-x-2 gap-y-0.5">
              {Object.entries(v6.configSummary).map(([k, v]) => (
                <div key={k} className="flex justify-between gap-1">
                  <span className="text-[#b8aa95] truncate">{k}</span>
                  <span className="text-[#ded3be]">{String(v)}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* TAB 4: V8 Live Performance Diagnostics */}
      {tab === 'perf' && (() => {
        const avgMs = debug.avgFrameMs ?? 0;
        const maxMs = debug.maxFrameMs ?? 0;
        const updMs = debug.updateMs ?? 0;
        const budgetPct = Math.min(100, Math.round((avgMs / 16.67) * 100));
        const fpsTone =
          debug.fps >= 50
            ? 'text-[#84dc62]'
            : debug.fps >= 30
              ? 'text-[#f5cf6b]'
              : 'text-[#ff7878]';
        const hasHeap =
          typeof debug.heapUsedMb === 'number' &&
          Number.isFinite(debug.heapUsedMb) &&
          typeof debug.heapLimitMb === 'number' &&
          debug.heapLimitMb > 0;
        return (
          <div className="space-y-2 font-data text-[10px]">
            <div className="bg-[#16120f] border border-[#2f261e] p-2 space-y-1.5 text-[9px]">
              <div className="flex items-center justify-between border-b border-[#2e261f] pb-1">
                <span className="text-[#84dc62]">Frame Timing (60 FPS = 16.7ms)</span>
                <span className={`font-semibold ${fpsTone}`}>{debug.fps} FPS</span>
              </div>
              <div className="w-full h-2 bg-[#0f0c0a] border border-[#2e261f] overflow-hidden">
                <div
                  className={
                    budgetPct <= 95
                      ? 'h-full bg-[#84dc62]'
                      : budgetPct <= 140
                        ? 'h-full bg-[#f5cf6b]'
                        : 'h-full bg-[#e04850]'
                  }
                  style={{ width: `${Math.max(4, budgetPct)}%` }}
                />
              </div>
              <div className="grid grid-cols-2 gap-x-2 gap-y-0.5 pt-0.5">
                <span className="text-[#b8aa95]">Avg Frame Time:</span>
                <span className="text-right text-[#f4efe1]">{avgMs.toFixed(1)} ms</span>
                <span className="text-[#b8aa95]">Peak Frame (3s):</span>
                <span
                  className={`text-right ${
                    maxMs > 33.4 ? 'text-[#ff7878]' : maxMs > 22 ? 'text-[#f5cf6b]' : 'text-[#ded3be]'
                  }`}
                >
                  {maxMs.toFixed(1)} ms
                </span>
                <span className="text-[#b8aa95]">Scene Update CPU:</span>
                <span className="text-right text-[#7ee6b8]">{updMs.toFixed(2)} ms</span>
                {debug.ecosystem && (
                  <>
                    <span className="text-[#b8aa95]">Ecosystem Tick:</span>
                    <span className="text-right text-[#f5cf6b]">
                      {debug.ecosystem.telemetry.avgTickMs} ms
                    </span>
                  </>
                )}
              </div>
            </div>

            <div className="bg-[#16120f] border border-[#2f261e] p-2 space-y-0.5 text-[9px]">
              <div className="text-[#84dc62] pb-0.5 border-b border-[#2e261f]">
                Scene &amp; Streaming Budgets
              </div>
              <div className="grid grid-cols-2 gap-x-2 gap-y-0.5 pt-0.5">
                <span className="text-[#b8aa95]">Loaded Chunks:</span>
                <span className="text-right text-[#f4efe1]">
                  {debug.loadedChunks} / {debug.totalChunks}
                </span>
                <span className="text-[#b8aa95]">Visible Sprites:</span>
                <span className="text-right text-[#f4efe1]">
                  {debug.visibleSprites ?? '—'}
                </span>
                <span className="text-[#b8aa95]">Active Particles:</span>
                <span className="text-right text-[#64d2ff]">
                  {debug.activeParticles ?? 0}
                </span>
                <span className="text-[#b8aa95]">Renderer:</span>
                <span className="text-right text-[#ded3be]">{debug.rendererType}</span>
                <span className="text-[#b8aa95]">Camera Zoom:</span>
                <span className="text-right text-[#ded3be]">{debug.zoom.toFixed(2)}x</span>
                <span className="text-[#b8aa95]">Explored Map:</span>
                <span className="text-right text-[#ded3be]">{debug.exploredPct.toFixed(1)}%</span>
              </div>
            </div>

            <div className="bg-[#16120f] border border-[#2f261e] p-2 space-y-0.5 text-[9px]">
              <div className="text-[#84dc62] pb-0.5 border-b border-[#2e261f]">
                JS Heap Memory
              </div>
              {hasHeap ? (
                <div className="space-y-1 pt-0.5">
                  <div className="flex justify-between">
                    <span className="text-[#b8aa95]">Used / Limit:</span>
                    <span className="text-[#f4efe1]">
                      {debug.heapUsedMb} MB / {debug.heapLimitMb} MB
                    </span>
                  </div>
                  <div className="w-full h-1.5 bg-[#0f0c0a] border border-[#2e261f] overflow-hidden">
                    <div
                      className="h-full bg-[#64d2ff]"
                      style={{
                        width: `${Math.min(
                          100,
                          Math.max(2, Math.round(((debug.heapUsedMb ?? 0) / (debug.heapLimitMb ?? 1)) * 100))
                        )}%`,
                      }}
                    />
                  </div>
                </div>
              ) : (
                <div className="text-[#b8aa95] pt-0.5">
                  Unavailable in this browser (non-Chromium engine)
                </div>
              )}
            </div>
          </div>
        );
      })()}
    </aside>
  );
};
