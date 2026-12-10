import React from 'react';
import { BookOpen, Eye, Pause, Sparkles, Volume2, VolumeX } from 'lucide-react';
import {
  LIVING_CELL_ABILITY_INFO,
  LivingCellAbilityId,
  LivingCellHUDState,
  MorphFormId,
} from '../game/livingCell/types';

interface LivingCellHUDProps {
  hud: LivingCellHUDState;
  onSelectForm: (form: MorphFormId) => void;
  onToggleOverview: () => void;
  onOpenJournal: () => void;
  onPause: () => void;
  onToggleMute: () => void;
  onContinueFinale: () => void;
  onReturnTitle: () => void;
}

const ABILITY_ORDER: Array<{ id: LivingCellAbilityId; code: string }> = [
  { id: 'replication', code: 'R1' },
  { id: 'viral_rewrite', code: 'V2' },
  { id: 'morphogenesis', code: 'M3' },
  { id: 'wallbreak', code: 'W4' },
];

const FORM_OPTIONS: Array<{ id: MorphFormId; label: string; keyHint: string; color: string }> = [
  { id: 'normal', label: 'Base', keyHint: '1', color: '#e8a7a3' },
  { id: 'compact', label: 'Compact', keyHint: '2', color: '#6ce3ef' },
  { id: 'adhesive', label: 'Adhesive', keyHint: '3', color: '#e67ad4' },
  { id: 'strong', label: 'Strong', keyHint: '4', color: '#f2b166' },
];

export const LivingCellHUD: React.FC<LivingCellHUDProps> = ({
  hud,
  onSelectForm,
  onToggleOverview,
  onOpenJournal,
  onPause,
  onToggleMute,
  onContinueFinale,
  onReturnTitle,
}) => {
  const morphUnlocked = hud.unlockedAbilities.includes('morphogenesis');

  return (
    <div className="absolute inset-0 z-10 pointer-events-none flex flex-col justify-between p-3 sm:p-6">
      {/* Top Perimeter */}
      <div className="flex items-start justify-between gap-2">
        {/* Top-Left Area, Energy, Abilities & Morphogenesis Selector */}
        <div className="flex flex-col gap-1.5 max-w-[186px] sm:max-w-xs">
          <div className="bg-[#0d151b]/88 border border-[#ffffff1c] rounded-xl px-2.5 sm:px-3 py-2">
            <div className="flex items-center justify-between gap-1.5 mb-1">
              <span className="text-[10px] sm:text-[11px] uppercase tracking-[0.1em] text-[#9cb5ae] truncate">
                {hud.areaName}
              </span>
              <span className="text-[10px] sm:text-[11px] font-semibold text-[#6ce3ef] tabular-nums whitespace-nowrap">
                {hud.collectedCount}/{hud.totalCollectibles}
              </span>
            </div>

            {/* Bio-Energy Meter */}
            <div className="w-full h-1.5 rounded-full bg-[#ffffff14] overflow-hidden mb-1.5 sm:mb-2">
              <div
                className="h-full rounded-full bg-[#7ce4b2] transition-all duration-200"
                style={{ width: `${Math.max(4, hud.bioEnergy)}%` }}
              />
            </div>

            {/* 4 Evolutionary Abilities + State Tag */}
            <div className="flex items-center justify-between gap-1.5">
              <div className="flex items-center gap-1">
                {ABILITY_ORDER.map(({ id, code }) => {
                  const unlocked = hud.unlockedAbilities.includes(id);
                  const info = LIVING_CELL_ABILITY_INFO[id];
                  return (
                    <div
                      key={id}
                      title={unlocked ? info.name : `Locked: ${info.area}`}
                      className="w-5 h-5 sm:w-6 rounded-md border flex items-center justify-center text-[9px] sm:text-[10px] font-semibold tabular-nums"
                      style={{
                        borderColor: unlocked ? info.color : 'rgba(255,255,255,0.14)',
                        backgroundColor: unlocked ? `${info.color}28` : 'rgba(255,255,255,0.04)',
                        color: unlocked ? info.color : 'rgba(255,255,255,0.32)',
                      }}
                    >
                      {code}
                    </div>
                  );
                })}
              </div>

              <span className="text-[9px] sm:text-[10px] uppercase tracking-wider text-[#9db6b0] whitespace-nowrap">
                {hud.isClimbing
                  ? 'Climb'
                  : hud.inWater
                  ? hud.underwaterDepth > 0.25
                    ? `-${hud.underwaterDepth.toFixed(1)}m`
                    : 'Swim'
                  : hud.currentAnimation}
              </span>
            </div>
          </div>

          {/* Morphogenesis Form Switcher (once unlocked, compact 4-button strip) */}
          {morphUnlocked && (
            <div className="pointer-events-auto bg-[#0d151b]/88 border border-[#ffffff1c] rounded-xl p-1 grid grid-cols-4 gap-1">
              {FORM_OPTIONS.map((f) => {
                const active = hud.activeForm === f.id;
                return (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => onSelectForm(f.id)}
                    className="py-1.5 px-1 rounded-lg text-[10px] sm:text-[11px] font-semibold transition-colors whitespace-nowrap"
                    style={{
                      backgroundColor: active ? f.color : 'rgba(255,255,255,0.04)',
                      color: active ? '#0a1216' : '#c8dad4',
                    }}
                    title={`${f.label} Form (${f.keyHint})`}
                  >
                    {f.label}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Top-Right Toolbar: 3D Overview Cam, Mute, Codex, Pause */}
        <div className="pointer-events-auto flex items-center gap-1 sm:gap-2 shrink-0">
          <button
            type="button"
            onClick={onToggleOverview}
            className={`h-9 w-9 sm:w-auto sm:h-10 sm:px-3 rounded-xl border flex items-center justify-center gap-1.5 active:scale-95 transition-transform whitespace-nowrap ${
              hud.overviewCamera
                ? 'bg-[#6ce3ef] border-[#a8f3fa] text-[#081519]'
                : 'bg-[#0d151b]/88 border-[#ffffff1c] text-[#dbe8e3] hover:bg-[#15212a]'
            }`}
            aria-label="Toggle 3D overview camera"
            title="Overview Camera (O)"
          >
            <Eye className="w-4 h-4" />
            <span className="text-xs font-medium hidden sm:inline">3D View</span>
          </button>

          <button
            type="button"
            onClick={onToggleMute}
            className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-[#0d151b]/88 border border-[#ffffff1c] text-[#dbe8e3] flex items-center justify-center hover:bg-[#15212a] active:scale-95 transition-transform"
            aria-label={hud.isMuted ? 'Unmute' : 'Mute'}
          >
            {hud.isMuted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
          </button>

          <button
            type="button"
            onClick={onOpenJournal}
            className="h-9 w-9 sm:w-auto sm:h-10 sm:px-3 rounded-xl bg-[#0d151b]/88 border border-[#ffffff1c] text-[#dbe8e3] flex items-center justify-center gap-1.5 hover:bg-[#15212a] active:scale-95 transition-transform whitespace-nowrap"
            aria-label="Open Living Cell Codex"
          >
            <BookOpen className="w-4 h-4 text-[#e9b6b2]" />
            <span className="text-xs font-medium hidden sm:inline">Codex</span>
          </button>

          <button
            type="button"
            onClick={onPause}
            className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-[#0d151b]/88 border border-[#ffffff1c] text-[#dbe8e3] flex items-center justify-center hover:bg-[#15212a] active:scale-95 transition-transform"
            aria-label="Pause"
          >
            <Pause className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Bottom-Center Discovery / Context Prompt / Objective Hint (positioned clear of mobile controls) */}
      {hud.phase === 'playing' && (
        <div className="flex flex-col items-center gap-2 mb-40 sm:mb-6">
          {hud.recentDiscovery && (
            <div
              className="bg-[#0c141a]/94 border rounded-xl px-4 py-2.5 max-w-sm text-center shadow-xl"
              style={{ borderColor: hud.recentDiscovery.accentColor }}
            >
              <div
                className="text-[11px] uppercase tracking-[0.14em] font-semibold"
                style={{ color: hud.recentDiscovery.accentColor }}
              >
                {hud.recentDiscovery.subtitle}
              </div>
              <div className="text-sm font-semibold text-[#f2f6f4] mt-0.5">
                {hud.recentDiscovery.title}
              </div>
              <div className="text-xs text-[#b8cbc5] mt-0.5 leading-snug">
                {hud.recentDiscovery.detail}
              </div>
            </div>
          )}

          {hud.absorbing.active ? (
            <div className="bg-[#0d151b]/90 border border-[#e9b6b2]/50 rounded-xl px-4 py-2 text-center">
              <div className="text-xs font-medium text-[#f3e6e5]">
                Absorbing {hud.absorbing.targetName}…
              </div>
              <div className="w-40 h-1 rounded-full bg-[#ffffff18] mt-1.5 overflow-hidden">
                <div
                  className="h-full bg-[#e9b6b2] transition-all duration-100"
                  style={{ width: `${Math.round(hud.absorbing.progress * 100)}%` }}
                />
              </div>
            </div>
          ) : hud.contextPrompt ? (
            <div
              className="bg-[#0d151b]/90 border rounded-xl px-4 py-2 text-center max-w-xs sm:max-w-sm"
              style={{ borderColor: `${hud.contextPrompt.accentColor}88` }}
            >
              <div className="text-xs font-semibold text-[#f1f6f4]">
                {hud.contextPrompt.title}
              </div>
              <div className="text-[11px] text-[#b4c8c2] mt-0.5 leading-snug">
                {hud.contextPrompt.subtitle}
              </div>
            </div>
          ) : (
            <div className="bg-[#0d151b]/78 border border-[#ffffff14] rounded-lg px-3.5 py-1.5 text-[11px] text-[#aec2bc] text-center max-w-xs sm:max-w-md">
              {hud.objectiveHint}
            </div>
          )}
        </div>
      )}

      {/* Stage 0 Growth Chamber Mitosis Finale Overlay */}
      {hud.phase === 'finale' && (
        <div className="pointer-events-auto absolute inset-0 z-30 flex items-center justify-center p-4 bg-[#070b10]/55">
          <div className="w-full max-w-md bg-[#0f1820]/96 border border-[#ffb8ec]/55 rounded-2xl p-6 text-center shadow-2xl space-y-4">
            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#ffb8ec]/18 border border-[#ffb8ec]/45 text-[11px] uppercase tracking-[0.14em] text-[#ffb8ec]">
              <Sparkles className="w-3.5 h-3.5" />
              Stage 0 · Growth Chamber Mastery
            </div>

            <h2 className="text-xl sm:text-2xl font-semibold text-[#f8eef5] tracking-wide">
              Cellular Mitosis Awakened
            </h2>

            <p className="text-xs sm:text-sm text-[#c7d6d2] leading-relaxed">
              Little Cup has navigated every chamber of The Living Cell — mastering Replication, Viral Rewrite, Morphogenesis, and Wallbreak — and absorbed the Growth Core to begin his next evolutionary stage.
            </p>

            <div className="grid grid-cols-2 gap-2 text-left bg-[#14212b] border border-[#ffffff14] rounded-xl p-3 text-xs">
              <div>
                <div className="text-[#8ba6a0] text-[10px] uppercase">Abilities Mastered</div>
                <div className="text-[#eef6f4] font-semibold tabular-nums mt-0.5">
                  {hud.unlockedAbilities.length} / 4 Core Traits
                </div>
              </div>
              <div>
                <div className="text-[#8ba6a0] text-[10px] uppercase">Cell Specimens</div>
                <div className="text-[#6ce3ef] font-semibold tabular-nums mt-0.5">
                  {hud.collectedCount} / {hud.totalCollectibles} Logged
                </div>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row gap-2.5 pt-1">
              <button
                type="button"
                onClick={onContinueFinale}
                className="flex-1 py-3 px-4 rounded-xl bg-[#6ce3ef] text-[#081519] text-sm font-semibold hover:bg-[#8beaf3] whitespace-nowrap"
              >
                Continue Free Exploration
              </button>
              <button
                type="button"
                onClick={onReturnTitle}
                className="py-3 px-4 rounded-xl bg-[#182530] border border-[#ffffff20] text-[#dce8e3] text-sm font-medium hover:bg-[#20303e] whitespace-nowrap"
              >
                Return to Title
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
