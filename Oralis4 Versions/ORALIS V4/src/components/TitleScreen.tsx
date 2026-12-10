import React from 'react';
import { Globe, Layers, Sparkles, Volume2, VolumeX } from 'lucide-react';

export type OralisVersionMode = 'oralis-v2' | 'spz-world' | 'living-cell' | 'classic';

interface TitleScreenProps {
  versionMode: OralisVersionMode;
  onSelectVersion: (mode: OralisVersionMode) => void;
  onStart: () => void;
  onOpenSheet: () => void;
  hasSavedProgress: boolean;
  isMuted: boolean;
  onToggleMute: () => void;
  modelReady: boolean;
  loadingProgress: number;
  modelLoadError: string | null;
}

export const TitleScreen: React.FC<TitleScreenProps> = ({
  versionMode,
  onSelectVersion,
  onStart,
  onOpenSheet,
  hasSavedProgress,
  isMuted,
  onToggleMute,
  modelReady,
  loadingProgress,
  modelLoadError,
}) => {
  const pct = Math.min(100, Math.max(0, Math.round(loadingProgress * 100)));
  const isOralisV2 = versionMode === 'oralis-v2';
  const isSpzWorld = versionMode === 'spz-world';
  const isLivingCell = versionMode === 'living-cell';

  return (
    <div
      className="absolute inset-0 z-20 flex flex-col justify-between p-4 sm:p-8 pointer-events-none"
      style={{ paddingBottom: 'max(1.25rem, env(safe-area-inset-bottom))' }}
    >
      {/* Top Bar */}
      <div className="flex items-center justify-between gap-2">
        <div className="px-3 py-1.5 rounded-lg bg-[#0d1419]/88 border border-[#ffffff1c] text-[10px] sm:text-[11px] tracking-[0.16em] uppercase text-[#a9c2ba] whitespace-nowrap">
          ORALIS · Stage 0 · iOS / Android
        </div>
        <button
          type="button"
          onClick={onToggleMute}
          aria-label={isMuted ? 'Unmute audio' : 'Mute audio'}
          className="pointer-events-auto w-11 h-11 rounded-lg bg-[#0d1419]/88 border border-[#ffffff20] flex items-center justify-center text-[#d7e5e0] hover:bg-[#16222a] active:scale-95 transition-transform"
        >
          {isMuted ? <VolumeX className="w-5 h-5" /> : <Volume2 className="w-5 h-5" />}
        </button>
      </div>

      {/* Bottom-Left Title Lockup + Version Selector */}
      <div className="max-w-2xl mb-1 sm:mb-4">
        <svg
          viewBox="0 0 380 86"
          className="w-52 sm:w-80 h-auto mb-2.5 drop-shadow-[0_4px_20px_rgba(0,0,0,0.65)]"
          aria-label="ORALIS"
        >
          <g transform="translate(38,43)">
            <circle cx="0" cy="0" r="28" fill="none" stroke="#eab7b3" strokeWidth="2.4" opacity="0.88" />
            <circle cx="0" cy="0" r="18" fill="none" stroke="#d4898d" strokeWidth="1.8" strokeDasharray="4 4" />
            <path d="M-4,6 Q0,-14 4,6 Q0,11 -4,6 Z" fill="#f0b6b4" />
            <circle cx="0" cy="-2" r="2.2" fill="#2f070a" />
          </g>
          <text
            x="84"
            y="57"
            fill="#f5ece9"
            fontSize="44"
            fontWeight="600"
            letterSpacing="10"
            fontFamily="Georgia, 'Times New Roman', serif"
          >
            ORALIS
          </text>
        </svg>

        <p className="text-xs sm:text-sm text-[#e1ece8] leading-relaxed mb-3.5 max-w-lg rounded-xl bg-[#091015]/74 border border-[#ffffff16] px-3.5 py-2.5 shadow-lg">
          {isOralisV2
            ? 'Oralis World V2 (Physical 3D Prototype) — 12×12m raised membrane chamber & cyan pool built from our 2048px SPZ texture, PLY terrain, 3.2m biological walls, and 3D cellular organisms.'
            : isSpzWorld
            ? 'Oralis World (3D Splat Reference) — Explore the volumetric Gaussian Splat world alongside Little Cup with full camera & touch controls.'
            : isLivingCell
            ? 'Level 01: The Living Cell — Guide Little Cup across 6 microscopic chambers, cyan swimming pools, DNA helices, and cellular evolution.'
            : 'Classic V2: Biofilm Basin — Explore an unfamiliar microscopic basin, absorb organic and mineral matter, and adapt Oralis.'}
        </p>

        {/* Version Switcher (Preserves Oralis V2 Prototype, SPZ Reference, Living Cell & Classic V2) */}
        <div className="pointer-events-auto grid grid-cols-2 sm:grid-cols-4 gap-1.5 p-1 rounded-xl bg-[#0b1318]/92 border border-[#ffffff1c] mb-4 max-w-2xl w-full">
          <button
            type="button"
            onClick={() => onSelectVersion('oralis-v2')}
            className={`px-2 sm:px-3 py-2 rounded-lg text-left transition-colors min-w-0 ${
              isOralisV2
                ? 'bg-[#2c1926] border border-[#f29ac2]/65 text-[#fdf0f6]'
                : 'border border-transparent text-[#98b0aa] hover:text-[#dbe8e3]'
            }`}
          >
            <div className="flex items-center gap-1 text-[11px] sm:text-xs font-semibold whitespace-nowrap truncate">
              <Sparkles className="w-3.5 h-3.5 text-[#f29ac2] shrink-0" />
              <span className="truncate">Oralis World V2</span>
            </div>
            <div className="text-[9px] sm:text-[10px] text-[#cfa8bc] truncate mt-0.5">
              12×12m Physical 3D
            </div>
          </button>

          <button
            type="button"
            onClick={() => onSelectVersion('spz-world')}
            className={`px-2 sm:px-3 py-2 rounded-lg text-left transition-colors min-w-0 ${
              isSpzWorld
                ? 'bg-[#173028] border border-[#72e0b4]/60 text-[#eefaf4]'
                : 'border border-transparent text-[#98b0aa] hover:text-[#dbe8e3]'
            }`}
          >
            <div className="flex items-center gap-1 text-[11px] sm:text-xs font-semibold whitespace-nowrap truncate">
              <Globe className="w-3.5 h-3.5 text-[#72e0b4] shrink-0" />
              <span className="truncate">SPZ Reference</span>
            </div>
            <div className="text-[9px] sm:text-[10px] text-[#9ec4b7] truncate mt-0.5">
              Gaussian Splat
            </div>
          </button>

          <button
            type="button"
            onClick={() => onSelectVersion('living-cell')}
            className={`px-2 sm:px-3 py-2 rounded-lg text-left transition-colors min-w-0 ${
              isLivingCell
                ? 'bg-[#1a2f3a] border border-[#6ce3ef]/60 text-[#eef8fa]'
                : 'border border-transparent text-[#98b0aa] hover:text-[#dbe8e3]'
            }`}
          >
            <div className="flex items-center gap-1 text-[11px] sm:text-xs font-semibold whitespace-nowrap truncate">
              <Sparkles className="w-3.5 h-3.5 text-[#6ce3ef] shrink-0" />
              <span className="truncate">Living Cell</span>
            </div>
            <div className="text-[9px] sm:text-[10px] text-[#98b9c0] truncate mt-0.5">
              6-Area 3D Cell
            </div>
          </button>

          <button
            type="button"
            onClick={() => onSelectVersion('classic')}
            className={`px-2 sm:px-3 py-2 rounded-lg text-left transition-colors min-w-0 ${
              versionMode === 'classic'
                ? 'bg-[#2a1d20] border border-[#e8a7a3]/60 text-[#faeceb]'
                : 'border border-transparent text-[#98b0aa] hover:text-[#dbe8e3]'
            }`}
          >
            <div className="flex items-center gap-1 text-[11px] sm:text-xs font-semibold whitespace-nowrap truncate">
              <Layers className="w-3.5 h-3.5 text-[#e8a7a3] shrink-0" />
              <span className="truncate">Classic V2</span>
            </div>
            <div className="text-[9px] sm:text-[10px] text-[#b8a5a4] truncate mt-0.5">
              Biofilm Basin
            </div>
          </button>
        </div>

        {!modelReady && (
          <div className="mb-3.5 max-w-xs bg-[#0d1419]/90 border border-[#ffffff1a] rounded-xl p-3">
            <div className="flex items-center justify-between text-xs text-[#cfe0db] mb-1.5">
              <span>
                {isOralisV2
                  ? 'Loading 2048px Chamber & Rig…'
                  : isSpzWorld
                  ? 'Loading Splat World & Creature…'
                  : 'Preparing Little Cup Rig & Textures…'}
              </span>
              <span className="tabular-nums text-[#e8a7a3] font-medium">{pct}%</span>
            </div>
            <div className="w-full h-1.5 rounded-full bg-[#ffffff16] overflow-hidden">
              <div
                className={`h-full rounded-full transition-all duration-150 ${
                  isOralisV2
                    ? 'bg-[#f29ac2]'
                    : isSpzWorld
                    ? 'bg-[#72e0b4]'
                    : 'bg-[#e8a7a3]'
                }`}
                style={{ width: `${pct}%` }}
              />
            </div>
          </div>
        )}

        {modelLoadError && (
          <div className="mb-3 max-w-sm rounded-lg bg-[#3c191d]/90 border border-[#f08c8c]/40 px-3 py-2 text-xs text-[#ffd5d5]">
            Note: Using fallback rig ({modelLoadError})
          </div>
        )}

        <div className="flex flex-wrap items-center gap-2.5 sm:gap-3">
          <button
            type="button"
            disabled={!modelReady}
            onClick={onStart}
            className={`pointer-events-auto px-6 sm:px-7 py-3.5 rounded-xl font-semibold tracking-wide text-sm sm:text-base shadow-lg transition-transform whitespace-nowrap ${
              modelReady
                ? isOralisV2
                  ? 'bg-[#f29ac2] text-[#1c0913] hover:bg-[#f7b3d2] active:scale-[0.98]'
                  : isSpzWorld
                  ? 'bg-[#72e0b4] text-[#071913] hover:bg-[#8ee9c5] active:scale-[0.98]'
                  : isLivingCell
                  ? 'bg-[#6ce3ef] text-[#081519] hover:bg-[#8beaf3] active:scale-[0.98]'
                  : 'bg-[#e8a7a3] text-[#170f10] hover:bg-[#f2b8b4] active:scale-[0.98]'
                : 'bg-[#e8a7a3]/45 text-[#170f10]/70 cursor-wait'
            }`}
          >
            {!modelReady
              ? `Loading World (${pct}%)`
              : isOralisV2
              ? 'Enter Chamber'
              : isSpzWorld
              ? 'Enter SPZ World'
              : hasSavedProgress
              ? isLivingCell
                ? 'Continue Living Cell'
                : 'Continue Exploration'
              : isLivingCell
              ? 'Enter Living Cell'
              : 'Enter Ecosystem'}
          </button>

          <button
            type="button"
            onClick={onOpenSheet}
            className="pointer-events-auto px-4 py-3.5 rounded-xl bg-[#0e161d]/88 border border-[#ffffff24] text-[#dce8e3] font-medium text-sm hover:bg-[#16222c] active:scale-[0.98] transition-transform whitespace-nowrap"
          >
            Character Sheet
          </button>
        </div>

        <div className="mt-3 inline-block rounded-lg bg-[#091116]/76 border border-[#ffffff14] px-2.5 py-1 text-[11px] sm:text-xs text-[#bdd0ca] tracking-wide">
          {isLivingCell
            ? 'Touch: Stick · Drag Look · Absorb / Abilities | Keys: WASD · Space · E Absorb · T Replicate · F Rewrite · 1-4 Morph · G Wallbreak · O Overview'
            : 'Touch: Left Stick · Right Drag Look · Crawl / Jump / Roar / Absorb | Keys: WASD · V Crawl · Space · E Absorb · R Roar'}
        </div>
      </div>
    </div>
  );
};
