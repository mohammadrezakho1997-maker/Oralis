import React from 'react';
import { Volume2, VolumeX } from 'lucide-react';

interface TitleScreenProps {
  onStart: () => void;
  onOpenSheet: () => void;
  hasSavedProgress: boolean;
  isMuted: boolean;
  onToggleMute: () => void;
}

export const TitleScreen: React.FC<TitleScreenProps> = ({
  onStart,
  onOpenSheet,
  hasSavedProgress,
  isMuted,
  onToggleMute,
}) => {
  return (
    <div className="absolute inset-0 z-20 flex flex-col justify-between p-5 sm:p-8 pointer-events-none">
      {/* Top Bar */}
      <div className="flex items-center justify-between">
        <div className="px-3 py-1.5 rounded-lg bg-[#0d1419]/80 border border-[#ffffff18] text-[11px] tracking-[0.2em] uppercase text-[#a9c2ba]">
          Stage 0 · Extracellular Basin · iOS / Android
        </div>
        <button
          type="button"
          onClick={onToggleMute}
          aria-label={isMuted ? 'Unmute audio' : 'Mute audio'}
          className="pointer-events-auto w-11 h-11 rounded-lg bg-[#0d1419]/85 border border-[#ffffff20] flex items-center justify-center text-[#d7e5e0] hover:bg-[#16222a] active:scale-95 transition-transform"
        >
          {isMuted ? <VolumeX className="w-5 h-5" /> : <Volume2 className="w-5 h-5" />}
        </button>
      </div>

      {/* Bottom-Left Title Lockup over calm negative space */}
      <div className="max-w-lg mb-2 sm:mb-6">
        <svg
          viewBox="0 0 380 86"
          className="w-64 sm:w-80 h-auto mb-3 drop-shadow-[0_4px_20px_rgba(0,0,0,0.65)]"
          aria-label="ORALIS"
        >
          {/* Bespoke organic dorsal-sphincter emblem + wordmark */}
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

        <p className="text-sm sm:text-base text-[#cbd8d4] leading-relaxed mb-5 max-w-md drop-shadow-[0_2px_8px_rgba(0,0,0,0.85)]">
          A living microscopic organism entering an unfamiliar cellular world. Explore, absorb, and evolve through biology.
        </p>

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={onStart}
            className="pointer-events-auto px-7 py-3.5 rounded-xl bg-[#e8a7a3] text-[#170f10] font-semibold tracking-wide text-sm sm:text-base shadow-lg hover:bg-[#f2b8b4] active:scale-[0.98] transition-transform"
          >
            {hasSavedProgress ? 'Continue Exploration' : 'Enter Ecosystem'}
          </button>

          <button
            type="button"
            onClick={onOpenSheet}
            className="pointer-events-auto px-4 py-3.5 rounded-xl bg-[#0e161d]/85 border border-[#ffffff24] text-[#dce8e3] font-medium text-sm hover:bg-[#16222c] active:scale-[0.98] transition-transform"
          >
            Character Sheet
          </button>
        </div>

        <div className="mt-4 text-xs text-[#9cb2ac] tracking-wide">
          Touch: Left Stick Move · Right Drag Look · Crawl / Jump / Absorb &nbsp;|&nbsp; Keys: WASD · V Crawl · Space · E Absorb
        </div>
      </div>
    </div>
  );
};
