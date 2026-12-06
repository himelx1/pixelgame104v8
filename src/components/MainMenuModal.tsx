import React, { useRef, useState } from 'react';
import { generateRandomSeedString, validateCustomSeed } from '../game/math/SeedManager';
import {
  LegacyIncompatibleSaveInfo,
  WorldSaveDataV8,
} from '../game/storage/WorldPersistence';
import {
  formatByteSize,
  parseAndValidateWorldFile,
  WorldImportPreview,
} from '../game/storage/WorldTransfer';
import { AudioSettings } from '../game/systems/AudioManager';
import { formatGameTime12h } from '../game/systems/GameClock';
import {
  PixelCheckIcon,
  PixelCloseIcon,
  PixelMuteIcon,
  PixelRefreshIcon,
  PixelSeedIcon,
  PixelSoundIcon,
  PixelSunIcon,
} from './PixelIcons';

interface MainMenuModalProps {
  hasActiveSession: boolean;
  activeDay?: number;
  activeFormattedTime?: string;
  activeWorldName?: string;
  savedWorld: WorldSaveDataV8 | null;
  legacyIncompatibleSave?: LegacyIncompatibleSaveInfo | null;
  audio: AudioSettings;
  isGenerating: boolean;
  onResumeSession: () => void;
  onContinueSaved: () => void;
  onCreateNewWorld: (seed: string, worldName?: string) => void;
  onRenameWorld?: (worldName: string) => void;
  onExportWorld?: (
    onProgress?: (pct: number, label: string) => void
  ) => Promise<{ ok: boolean; message: string }>;
  onImportWorld?: (
    save: WorldSaveDataV8,
    loadImmediately: boolean
  ) => Promise<{ ok: boolean; message: string }>;
  onUpdateAudio: (next: Partial<AudioSettings>) => void;
}

type MenuView = 'home' | 'new_world' | 'import_preview';

interface PendingConfirm {
  mode: 'random' | 'custom';
  seed: string;
  worldName?: string;
}

interface PendingImport {
  preview: WorldImportPreview;
  save: WorldSaveDataV8;
}

export const MainMenuModal: React.FC<MainMenuModalProps> = ({
  hasActiveSession,
  activeDay,
  activeFormattedTime,
  activeWorldName,
  savedWorld,
  legacyIncompatibleSave,
  audio,
  isGenerating,
  onResumeSession,
  onContinueSaved,
  onCreateNewWorld,
  onRenameWorld,
  onExportWorld,
  onImportWorld,
  onUpdateAudio,
}) => {
  const [view, setView] = useState<MenuView>('home');
  const [customSeedInput, setCustomSeedInput] = useState('');
  const [newWorldNameInput, setNewWorldNameInput] = useState('');
  const [seedError, setSeedError] = useState<string | null>(null);
  const [pendingConfirm, setPendingConfirm] = useState<PendingConfirm | null>(null);
  const [editingName, setEditingName] = useState(false);
  const [renameInput, setRenameInput] = useState('');

  const [transferBusy, setTransferBusy] = useState(false);
  const [transferPct, setTransferPct] = useState(0);
  const [transferLabel, setTransferLabel] = useState('');
  const [transferStatus, setTransferStatus] = useState<{
    ok: boolean;
    message: string;
  } | null>(null);
  const [pendingImport, setPendingImport] = useState<PendingImport | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const hasExistingWorld = hasActiveSession || savedWorld !== null;
  const resolvedCurrentName =
    (hasActiveSession ? activeWorldName : undefined) ??
    savedWorld?.worldName ??
    (savedWorld ? `World ${savedWorld.seed}` : undefined);

  const savedSummary = hasActiveSession
    ? `${resolvedCurrentName ?? 'Current Session'} · Day ${activeDay ?? 1}${activeFormattedTime ? ` · ${activeFormattedTime}` : ''}`
    : savedWorld
      ? `${resolvedCurrentName ?? 'Saved World'} · Day ${savedWorld.clock.day} · ${formatGameTime12h(savedWorld.clock.minuteOfDay).formatted}`
      : null;

  const trimmedNewName = newWorldNameInput.trim().slice(0, 48) || undefined;

  const requestRandomWorld = () => {
    const newSeed = generateRandomSeedString();
    if (hasExistingWorld) {
      setPendingConfirm({ mode: 'random', seed: newSeed, worldName: trimmedNewName });
    } else {
      onCreateNewWorld(newSeed, trimmedNewName);
    }
  };

  const requestCustomWorld = (e: React.FormEvent) => {
    e.preventDefault();
    const res = validateCustomSeed(customSeedInput);
    if (!res.valid) {
      setSeedError(res.error ?? 'Invalid seed.');
      return;
    }
    setSeedError(null);
    if (hasExistingWorld) {
      setPendingConfirm({ mode: 'custom', seed: res.normalized, worldName: trimmedNewName });
    } else {
      onCreateNewWorld(res.normalized, trimmedNewName);
    }
  };

  const confirmAndCreate = () => {
    if (!pendingConfirm) return;
    const { seed, worldName } = pendingConfirm;
    setPendingConfirm(null);
    onCreateNewWorld(seed, worldName);
  };

  const handleExportClick = async () => {
    if (!onExportWorld || transferBusy || !hasExistingWorld) return;
    setTransferBusy(true);
    setTransferPct(5);
    setTransferLabel('Preparing export...');
    setTransferStatus(null);
    try {
      const res = await onExportWorld((pct, label) => {
        setTransferPct(pct);
        setTransferLabel(label);
      });
      setTransferStatus(res);
    } catch {
      setTransferStatus({ ok: false, message: 'World export failed unexpectedly.' });
    } finally {
      setTransferBusy(false);
    }
  };

  const handleFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    // Reset input so selecting the same file again still triggers onChange
    e.target.value = '';
    if (!file) return;

    setTransferBusy(true);
    setTransferPct(5);
    setTransferLabel('Inspecting .eightworld file...');
    setTransferStatus(null);
    try {
      const result = await parseAndValidateWorldFile(file, (pct, label) => {
        setTransferPct(pct);
        setTransferLabel(label);
      });
      if (!result.ok) {
        setTransferStatus({ ok: false, message: result.error });
        setPendingImport(null);
      } else {
        setPendingImport({ preview: result.preview, save: result.save });
        setView('import_preview');
      }
    } catch {
      setTransferStatus({ ok: false, message: 'Could not read the selected world file.' });
    } finally {
      setTransferBusy(false);
    }
  };

  const handleConfirmImport = async (loadImmediately: boolean) => {
    if (!pendingImport || !onImportWorld || transferBusy) return;
    setTransferBusy(true);
    setTransferPct(60);
    setTransferLabel(loadImmediately ? 'Saving & loading world...' : 'Saving imported world...');
    setTransferStatus(null);
    try {
      const res = await onImportWorld(pendingImport.save, loadImmediately);
      if (res.ok) {
        setPendingImport(null);
        setView('home');
        setTransferStatus(res);
      } else {
        setTransferStatus(res);
      }
    } catch {
      setTransferStatus({ ok: false, message: 'Failed to save imported world.' });
    } finally {
      setTransferBusy(false);
    }
  };

  const commitRename = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = renameInput.trim().slice(0, 48);
    if (cleaned && onRenameWorld) {
      onRenameWorld(cleaned);
    }
    setEditingName(false);
  };

  return (
    <div
      className="pointer-events-auto fixed inset-0 z-40 flex items-center justify-center bg-[#0d1512]/90 p-3 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-label="EIGHT Main Menu"
    >
      <input
        ref={fileInputRef}
        type="file"
        accept=".eightworld,.json"
        onChange={handleFileSelected}
        className="hidden"
        aria-hidden="true"
      />

      <div className="pixel-panel w-full max-w-[460px] max-h-[92dvh] flex flex-col overflow-hidden">
        {/* Menu Header */}
        <div className="px-4 py-3 border-b-2 border-[#120f0d] bg-[#2a221c] flex items-center justify-between gap-3">
          <div>
            <div className="flex items-baseline gap-2">
              <h1 className="text-[20px] sm:text-[22px] font-bold tracking-[0.18em] text-[#84dc62] leading-none">
                EIGHT
              </h1>
              <span className="font-data text-[9px] px-1 py-0.5 bg-[#1b271c] border border-[#4d8542] text-[#a7f08e]">
                V8
              </span>
            </div>
            <p className="font-data text-[10px] text-[#b8aa95] mt-1">
              Isometric Pixel-Art Survival
            </p>
          </div>
          <button
            type="button"
            onClick={() => onUpdateAudio({ muted: !audio.muted })}
            aria-label={audio.muted ? 'Unmute audio' : 'Mute audio'}
            className={`pixel-btn min-h-[36px] px-2.5 flex items-center gap-1.5 text-[10px] ${
              audio.muted ? 'text-[#e87a7a]' : 'text-[#84dc62]'
            }`}
          >
            {audio.muted ? (
              <PixelMuteIcon className="w-3.5 h-3.5" />
            ) : (
              <PixelSoundIcon className="w-3.5 h-3.5" />
            )}
            <span>{audio.muted ? 'Muted' : 'Sound'}</span>
          </button>
        </div>

        <div className="pixel-scroll p-4 space-y-3 overflow-y-auto">
          {view === 'home' && (
            <>
              {hasActiveSession ? (
                <button
                  type="button"
                  disabled={isGenerating || transferBusy}
                  onClick={onResumeSession}
                  className="pixel-btn pixel-btn-accent w-full min-h-[48px] px-4 py-2.5 flex items-center justify-between gap-2 text-left"
                >
                  <div className="min-w-0">
                    <div className="text-[12px] tracking-wide">Resume World</div>
                    <div className="font-data text-[10px] opacity-90 truncate">{savedSummary}</div>
                  </div>
                  <PixelSunIcon className="w-4 h-4 shrink-0" />
                </button>
              ) : savedWorld ? (
                <button
                  type="button"
                  disabled={isGenerating || transferBusy}
                  onClick={onContinueSaved}
                  className="pixel-btn pixel-btn-accent w-full min-h-[48px] px-4 py-2.5 flex items-center justify-between gap-2 text-left"
                >
                  <div className="min-w-0">
                    <div className="text-[12px] tracking-wide">Continue Saved World</div>
                    <div className="font-data text-[10px] opacity-90 truncate">{savedSummary}</div>
                  </div>
                  <PixelSunIcon className="w-4 h-4 shrink-0" />
                </button>
              ) : null}

              {hasExistingWorld && onRenameWorld && (
                <div className="bg-[#1b1612] border border-[#3a3028] px-3 py-1.5 flex items-center justify-between gap-2 font-data text-[10px]">
                  {editingName ? (
                    <form onSubmit={commitRename} className="flex items-center gap-1.5 w-full">
                      <input
                        type="text"
                        value={renameInput}
                        onChange={(e) => setRenameInput(e.target.value)}
                        maxLength={48}
                        placeholder="World name"
                        aria-label="World name"
                        autoFocus
                        className="pixel-input flex-1 px-2 py-1 text-[11px]"
                      />
                      <button type="submit" className="pixel-btn pixel-btn-accent px-2 py-1 text-[9px]">
                        Save
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingName(false)}
                        className="pixel-btn px-2 py-1 text-[9px]"
                      >
                        Cancel
                      </button>
                    </form>
                  ) : (
                    <>
                      <div className="min-w-0 text-[#c7baa5] truncate">
                        <span className="text-[#8e806e]">Seed:</span>{' '}
                        <span className="text-[#f4efe1]">{savedWorld?.seed ?? 'Active'}</span>
                        {savedWorld?.worldGenVersion ? (
                          <span className="text-[#8e806e]"> · Gen v{savedWorld.worldGenVersion}</span>
                        ) : null}
                        {savedWorld?.migratedFromVersion ? (
                          <span className="text-[#84dc62]">
                            {' '}· Migrated v{savedWorld.migratedFromVersion}→v8
                          </span>
                        ) : null}
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setRenameInput(resolvedCurrentName ?? '');
                          setEditingName(true);
                        }}
                        className="text-[#e6be53] hover:underline shrink-0 text-[9px]"
                      >
                        Rename
                      </button>
                    </>
                  )}
                </div>
              )}

              {!hasActiveSession && !savedWorld && legacyIncompatibleSave && (
                <div
                  role="status"
                  className="bg-[#231915] border-2 border-[#8f4c24] p-3 font-data text-[10px] text-[#f2dec2] space-y-1"
                >
                  <div className="font-pixel text-[10px] text-[#ffbe78]">
                    Legacy V{legacyIncompatibleSave.schemaVersion} Save Preserved
                  </div>
                  <p className="leading-snug text-[#ded3be]">
                    Found an older {legacyIncompatibleSave.worldSize}×{legacyIncompatibleSave.worldSize} world
                    (Seed {legacyIncompatibleSave.seed} · Day {legacyIncompatibleSave.day}). EIGHT V8 uses the
                    1024×1024 living world engine, so your legacy data has been kept untouched. Start a new
                    world below or import a .eightworld file.
                  </p>
                </div>
              )}

              <button
                type="button"
                disabled={isGenerating || transferBusy}
                onClick={() => {
                  setPendingConfirm(null);
                  setSeedError(null);
                  setTransferStatus(null);
                  setView('new_world');
                }}
                className={`w-full min-h-[46px] px-4 py-2.5 flex items-center justify-between gap-2 text-left ${
                  hasExistingWorld ? 'pixel-btn' : 'pixel-btn pixel-btn-accent'
                }`}
              >
                <div>
                  <div className="text-[12px] tracking-wide">New World</div>
                  <div className="font-data text-[10px] text-[#b8aa95]">
                    Random world or enter a custom seed
                  </div>
                </div>
                <PixelSeedIcon className="w-4 h-4 text-[#d7b261] shrink-0" />
              </button>

              {/* World Backup / Portable Transfer (.eightworld) */}
              {(onExportWorld || onImportWorld) && (
                <div className="bg-[#1b1612] border-2 border-[#120f0d] p-3 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-pixel text-[#e6be53]">
                      World Transfer (.eightworld)
                    </span>
                    <span className="font-data text-[9px] text-[#8e806e]">SHA-256 verified</span>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    {onExportWorld && (
                      <button
                        type="button"
                        disabled={!hasExistingWorld || transferBusy || isGenerating}
                        onClick={handleExportClick}
                        className={`pixel-btn min-h-[38px] px-2 text-[10px] ${
                          hasExistingWorld ? 'text-[#f4efe1]' : 'opacity-45 cursor-not-allowed'
                        }`}
                      >
                        Export World
                      </button>
                    )}
                    {onImportWorld && (
                      <button
                        type="button"
                        disabled={transferBusy || isGenerating}
                        onClick={() => {
                          setTransferStatus(null);
                          fileInputRef.current?.click();
                        }}
                        className="pixel-btn min-h-[38px] px-2 text-[10px] text-[#84dc62]"
                      >
                        Import World
                      </button>
                    )}
                  </div>

                  {transferBusy && (
                    <div className="space-y-1">
                      <div className="font-data text-[9px] text-[#c7baa5] flex justify-between">
                        <span>{transferLabel}</span>
                        <span>{transferPct}%</span>
                      </div>
                      <div className="w-full h-1.5 bg-[#120f0d] border border-[#3a3028] overflow-hidden">
                        <div
                          className="h-full bg-[#84dc62] transition-all duration-150"
                          style={{ width: `${Math.max(6, transferPct)}%` }}
                        />
                      </div>
                    </div>
                  )}

                  {transferStatus && (
                    <div
                      role="status"
                      className={`font-data text-[10px] px-2 py-1.5 border leading-snug ${
                        transferStatus.ok
                          ? 'bg-[#19261a] border-[#4d8542] text-[#b8f0a4]'
                          : 'bg-[#2a1717] border-[#8c3636] text-[#ffb0b0]'
                      }`}
                    >
                      {transferStatus.message}
                    </div>
                  )}
                </div>
              )}

              <div className="bg-[#1b1612] border-2 border-[#120f0d] p-3 font-data text-[10px] text-[#c7baa5] space-y-1">
                <div className="text-[10px] font-pixel text-[#e6be53] mb-1">Living World Guide</div>
                <div>4 dynamic seasons, 10 weather states, wildlife &amp; a loyal cat near spawn</div>
                <div>Craft a Wooden Hoe, Watering Can &amp; hold Seeds in Bag to farm crops</div>
                <div>Tap Minimap or press M for Map · Bed sleeps 8PM–6AM</div>
              </div>
            </>
          )}

          {view === 'new_world' && !pendingConfirm && (
            <>
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-[12px] tracking-wider text-[#f4efe1]">New World</h2>
                <button
                  type="button"
                  onClick={() => {
                    setSeedError(null);
                    setView('home');
                  }}
                  className="pixel-btn min-h-[34px] px-2.5 text-[10px] flex items-center gap-1"
                >
                  <PixelCloseIcon className="w-3 h-3" />
                  <span>Back</span>
                </button>
              </div>

              {/* Optional World Name */}
              <label className="block bg-[#1b1612] border-2 border-[#120f0d] p-3 space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] text-[#f4efe1]">World Name</span>
                  <span className="font-data text-[9px] text-[#8e806e]">Optional</span>
                </div>
                <input
                  type="text"
                  value={newWorldNameInput}
                  onChange={(e) => setNewWorldNameInput(e.target.value)}
                  maxLength={48}
                  placeholder="e.g. Emerald Homestead"
                  aria-label="New world name"
                  className="pixel-input w-full font-data text-[12px] px-2.5 py-1.5"
                />
              </label>

              {/* Option A: Random World */}
              <div className="bg-[#1b1612] border-2 border-[#120f0d] p-3 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] text-[#84dc62]">Option A — Random World</span>
                  <PixelRefreshIcon className="w-3.5 h-3.5 text-[#84dc62] shrink-0" />
                </div>
                <p className="font-data text-[10px] text-[#b8aa95] leading-snug">
                  Automatically generate a deterministic V8 world from a fresh random seed.
                </p>
                <button
                  type="button"
                  disabled={isGenerating}
                  onClick={requestRandomWorld}
                  className="pixel-btn pixel-btn-accent w-full min-h-[42px] text-[11px]"
                >
                  Generate Random World
                </button>
              </div>

              {/* Option B: Custom Seed */}
              <form
                onSubmit={requestCustomWorld}
                className="bg-[#1b1612] border-2 border-[#120f0d] p-3 space-y-2"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] text-[#d7b261]">Option B — Custom Seed</span>
                  <PixelSeedIcon className="w-3.5 h-3.5 text-[#d7b261] shrink-0" />
                </div>
                <p className="font-data text-[10px] text-[#b8aa95] leading-snug">
                  Enter your own seed so the same base terrain can be recreated anytime.
                </p>
                <input
                  type="text"
                  value={customSeedInput}
                  onChange={(e) => {
                    setCustomSeedInput(e.target.value.toUpperCase());
                    if (seedError) setSeedError(null);
                  }}
                  maxLength={24}
                  placeholder="E.G. PINE-VALLEY-8"
                  aria-label="Custom seed"
                  className="pixel-input w-full font-data text-[12px] font-semibold tracking-wider px-2.5 py-2 uppercase"
                />
                {seedError && (
                  <div className="font-data text-[10px] text-[#ff8585]" role="alert">
                    {seedError}
                  </div>
                )}
                <button
                  type="submit"
                  disabled={isGenerating}
                  className="pixel-btn w-full min-h-[42px] text-[11px] flex items-center justify-center gap-1.5 text-[#f4efe1]"
                >
                  <PixelCheckIcon className="w-3.5 h-3.5 text-[#84dc62]" />
                  <span>Create With Custom Seed</span>
                </button>
              </form>
            </>
          )}

          {view === 'new_world' && pendingConfirm && (
            <div className="bg-[#231915] border-2 border-[#8f4c24] p-3.5 space-y-3">
              <div className="text-[12px] text-[#ffbe78] tracking-wide">
                Replace Existing World?
              </div>
              <p className="font-data text-[11px] text-[#e6dcc8] leading-snug">
                Creating a new world (
                {pendingConfirm.worldName ? `${pendingConfirm.worldName} · ` : ''}
                {pendingConfirm.mode === 'custom'
                  ? `Seed: ${pendingConfirm.seed}`
                  : 'Random Seed'}
                ) will replace your current saved progress
                {savedSummary ? ` (${savedSummary})` : ''}.
              </p>
              <div className="grid grid-cols-2 gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setPendingConfirm(null)}
                  className="pixel-btn min-h-[42px] text-[11px]"
                >
                  Keep Existing
                </button>
                <button
                  type="button"
                  onClick={confirmAndCreate}
                  className="pixel-btn pixel-btn-danger min-h-[42px] text-[11px]"
                >
                  Confirm New
                </button>
              </div>
            </div>
          )}

          {view === 'import_preview' && pendingImport && (
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-[12px] tracking-wider text-[#84dc62]">Import Preview</h2>
                <button
                  type="button"
                  disabled={transferBusy}
                  onClick={() => {
                    setPendingImport(null);
                    setTransferStatus(null);
                    setView('home');
                  }}
                  className="pixel-btn min-h-[34px] px-2.5 text-[10px] flex items-center gap-1"
                >
                  <PixelCloseIcon className="w-3 h-3" />
                  <span>Cancel</span>
                </button>
              </div>

              <div className="bg-[#1b1612] border-2 border-[#4d8542] p-3 space-y-2 font-data text-[10px]">
                <div className="flex items-start justify-between gap-2 border-b border-[#2e261f] pb-1.5">
                  <div className="min-w-0">
                    <div className="font-pixel text-[11px] text-[#f4efe1] truncate">
                      {pendingImport.preview.worldName}
                    </div>
                    <div className="text-[#b8aa95]">
                      Seed: <span className="text-[#f5cf6b]">{pendingImport.preview.seed}</span>
                    </div>
                  </div>
                  <span className="shrink-0 px-1.5 py-0.5 bg-[#19261a] border border-[#4d8542] text-[#84dc62] text-[9px]">
                    SHA-256 OK
                  </span>
                </div>

                <dl className="grid grid-cols-2 gap-x-2 gap-y-1">
                  <dt className="text-[#b8aa95]">Progress</dt>
                  <dd className="text-right text-[#f4efe1]">
                    Day {pendingImport.preview.day} · {pendingImport.preview.seasonLabel}
                  </dd>
                  <dt className="text-[#b8aa95]">Time</dt>
                  <dd className="text-right text-[#f4efe1]">{pendingImport.preview.formattedTime}</dd>
                  <dt className="text-[#b8aa95]">Version</dt>
                  <dd className="text-right text-[#ded3be]">
                    Game {pendingImport.preview.gameVersion} · Gen v{pendingImport.preview.worldGenVersion}
                  </dd>
                  <dt className="text-[#b8aa95]">Schema / File</dt>
                  <dd className="text-right text-[#ded3be]">
                    v{pendingImport.preview.sourceSchemaVersion} · {formatByteSize(pendingImport.preview.byteSize)}
                  </dd>
                  <dt className="text-[#b8aa95]">Buildings / Stations</dt>
                  <dd className="text-right text-[#ded3be]">
                    {pendingImport.preview.counts.buildings} / {pendingImport.preview.counts.workstations}
                  </dd>
                  <dt className="text-[#b8aa95]">Farm Plots / Nodes</dt>
                  <dd className="text-right text-[#ded3be]">
                    {pendingImport.preview.counts.farmPlots} / {pendingImport.preview.counts.modifiedNodes}
                  </dd>
                  <dt className="text-[#b8aa95]">Bag Items / Landmarks</dt>
                  <dd className="text-right text-[#ded3be]">
                    {pendingImport.preview.counts.inventoryItems} / {pendingImport.preview.counts.discoveredLandmarks}
                  </dd>
                  <dt className="text-[#b8aa95]">Checksum</dt>
                  <dd className="text-right text-[#84dc62] font-mono">
                    {pendingImport.preview.checksumShort}…
                  </dd>
                </dl>

                {pendingImport.preview.warnings.length > 0 && (
                  <div className="bg-[#231d12] border border-[#6e5a2b] p-2 text-[9px] text-[#f5cf6b] space-y-0.5">
                    {pendingImport.preview.warnings.map((w) => (
                      <div key={w}>• {w}</div>
                    ))}
                  </div>
                )}
              </div>

              {hasExistingWorld && (
                <div className="bg-[#231915] border-2 border-[#8f4c24] p-2.5 font-data text-[10px] text-[#f2dec2] leading-snug">
                  <span className="font-pixel text-[9px] text-[#ffbe78] block mb-0.5">
                    Overwrite Confirmation Required
                  </span>
                  Importing will replace your current saved world ({savedSummary}). A safety backup
                  of your current save will be rotated to local backup storage first.
                </div>
              )}

              {transferStatus && !transferStatus.ok && (
                <div
                  role="alert"
                  className="font-data text-[10px] px-2 py-1.5 border bg-[#2a1717] border-[#8c3636] text-[#ffb0b0]"
                >
                  {transferStatus.message}
                </div>
              )}

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={transferBusy}
                  onClick={() => {
                    setPendingImport(null);
                    setTransferStatus(null);
                    setView('home');
                  }}
                  className="pixel-btn min-h-[42px] text-[10px]"
                >
                  Keep Existing
                </button>
                <button
                  type="button"
                  disabled={transferBusy}
                  onClick={() => handleConfirmImport(true)}
                  className={`pixel-btn min-h-[42px] text-[10px] ${
                    hasExistingWorld ? 'pixel-btn-danger' : 'pixel-btn-accent'
                  }`}
                >
                  {transferBusy
                    ? 'Importing...'
                    : hasExistingWorld
                      ? 'Confirm & Replace'
                      : 'Import & Play'}
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
