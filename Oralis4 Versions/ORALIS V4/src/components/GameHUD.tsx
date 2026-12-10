import React from 'react';
import { BookOpen, Pause, Volume2, VolumeX } from 'lucide-react';
import { HUDState, MATERIAL_TRAITS, MaterialCategory } from '../game/types';

interface GameHUDProps {
  hud: HUDState;
  onOpenJournal: () => void;
  onPause: () => void;
  onToggleMute: () => void;
}

const TRAIT_ORDER: MaterialCategory[] = [
  'organic',
  'mineral',
  'water',
  'bioluminescent',
  'flexible',
];

export const GameHUD: React.FC<GameHUDProps> = ({
  hud,
  onOpenJournal,
  onPause,
  onToggleMute,
}) => {
  const {
    evolution,
    nearestTarget,
    absorbing,
    recentDiscovery,
    currentZone,
    objectiveHint,
    currentAnimation,
    inWater,
  } = hud;

  return (
    <div className="absolute inset-0 z-10 pointer-events-none flex flex-col justify-between p-4 sm:p-6">
      {/* Top Perimeter Clusters */}
      <div className="flex items-start justify-between gap-2">
        {/* Top-Left: Compact Biological Status, Gait State & Trait Swatches */}
        <div className="bg-[#0d151b]/86 border border-[#ffffff1c] rounded-xl px-2.5 sm:px-3.5 py-2 sm:py-2.5 max-w-[200px] sm:max-w-xs">
          <div className="flex items-center justify-between gap-2 mb-1.5">
            <span className="text-[10px] sm:text-[11px] uppercase tracking-[0.12em] text-[#9cb5ae] truncate">
              {currentZone}
            </span>
            <span className="text-[11px] sm:text-xs font-medium text-[#e9b6b2] tabular-nums whitespace-nowrap">
              {evolution.discoveredCategories.length}/5 Traits
            </span>
          </div>

          {/* Cellular Hydration / Vitality Bar */}
          <div className="w-full h-1.5 rounded-full bg-[#ffffff14] overflow-hidden mb-2">
            <div
              className="h-full rounded-full bg-[#7bc6db] transition-all duration-300"
              style={{ width: `${Math.round(evolution.hydrationEnergy)}%` }}
            />
          </div>

          {/* Static Biological Trait Swatches + Gait State */}
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1">
              {TRAIT_ORDER.map((cat) => {
                const active = evolution.discoveredCategories.includes(cat);
                const spec = MATERIAL_TRAITS[cat];
                return (
                  <div
                    key={cat}
                    title={active ? `${spec.abilityName} (Active)` : 'Undiscovered trait'}
                    className="w-5 h-5 rounded-md border flex items-center justify-center text-[10px] font-semibold"
                    style={{
                      borderColor: active ? spec.accentColor : 'rgba(255,255,255,0.14)',
                      backgroundColor: active ? `${spec.accentColor}28` : 'rgba(255,255,255,0.04)',
                      color: active ? spec.accentColor : 'rgba(255,255,255,0.28)',
                    }}
                  >
                    {cat[0].toUpperCase()}
                  </div>
                );
              })}
            </div>

            <span className="text-[9px] sm:text-[10px] uppercase tracking-wider text-[#9db6b0] whitespace-nowrap">
              {inWater ? `${currentAnimation} · Pool` : currentAnimation}
            </span>
          </div>
        </div>

        {/* Top-Right: Audio, Journal, Pause */}
        <div className="pointer-events-auto flex items-center gap-1.5 sm:gap-2 shrink-0">
          <button
            type="button"
            onClick={onToggleMute}
            className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-[#0d151b]/86 border border-[#ffffff1c] text-[#dbe8e3] flex items-center justify-center hover:bg-[#15212a] active:scale-95 transition-transform"
            aria-label={hud.isMuted ? 'Unmute' : 'Mute'}
          >
            {hud.isMuted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
          </button>

          <button
            type="button"
            onClick={onOpenJournal}
            className="h-9 w-9 sm:w-auto sm:h-10 sm:px-3 rounded-xl bg-[#0d151b]/86 border border-[#ffffff1c] text-[#dbe8e3] flex items-center justify-center gap-2 hover:bg-[#15212a] active:scale-95 transition-transform"
            aria-label="Open exploration journal"
          >
            <BookOpen className="w-4 h-4 text-[#e9b6b2]" />
            <span className="text-xs font-medium tabular-nums hidden sm:inline">
              Journal ({evolution.totalAbsorbed})
            </span>
          </button>

          <button
            type="button"
            onClick={onPause}
            className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-[#0d151b]/86 border border-[#ffffff1c] text-[#dbe8e3] flex items-center justify-center hover:bg-[#15212a] active:scale-95 transition-transform"
            aria-label="Pause"
          >
            <Pause className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Bottom-Center Context Prompt / Discovery Banner (clear of center playfield) */}
      <div className="flex flex-col items-center gap-2 mb-28 sm:mb-6">
        {recentDiscovery && (
          <div
            className="bg-[#0c141a]/92 border rounded-xl px-4 py-2.5 max-w-sm text-center shadow-xl"
            style={{ borderColor: recentDiscovery.accentColor }}
          >
            <div
              className="text-[11px] uppercase tracking-[0.16em] font-semibold"
              style={{ color: recentDiscovery.accentColor }}
            >
              Assimilated · {recentDiscovery.name}
            </div>
            <div className="text-sm font-medium text-[#f2f6f4] mt-0.5">
              {recentDiscovery.abilityName}
            </div>
            <div className="text-xs text-[#b8cbc5] mt-0.5 leading-snug">
              {recentDiscovery.gameplayEffect}
            </div>
          </div>
        )}

        {absorbing.active ? (
          <div className="bg-[#0d151b]/88 border border-[#e9b6b2]/50 rounded-xl px-4 py-2 text-center">
            <div className="text-xs font-medium text-[#f3e6e5]">
              Absorbing {absorbing.targetName}…
            </div>
            <div className="w-40 h-1 rounded-full bg-[#ffffff18] mt-1.5 overflow-hidden">
              <div
                className="h-full bg-[#e9b6b2] transition-all duration-100"
                style={{ width: `${Math.round(absorbing.progress * 100)}%` }}
              />
            </div>
          </div>
        ) : nearestTarget ? (
          <div
            className="bg-[#0d151b]/86 border rounded-xl px-4 py-2 text-center max-w-xs"
            style={{ borderColor: `${MATERIAL_TRAITS[nearestTarget.category].accentColor}88` }}
          >
            <div className="text-xs font-semibold text-[#f1f6f4]">{nearestTarget.name}</div>
            <div className="text-[11px] text-[#b4c8c2] mt-0.5">{nearestTarget.hintText}</div>
          </div>
        ) : (
          <div className="bg-[#0d151b]/72 border border-[#ffffff14] rounded-lg px-3.5 py-1.5 text-[11px] text-[#aec2bc] text-center max-w-xs">
            {objectiveHint}
          </div>
        )}
      </div>
    </div>
  );
};
