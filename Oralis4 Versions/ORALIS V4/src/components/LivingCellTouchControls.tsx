import React, { useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Copy,
  Flame,
  RefreshCw,
  Volume2,
  X,
  Zap,
} from 'lucide-react';
import { LivingCellHUDState } from '../game/livingCell/types';

interface LivingCellTouchControlsProps {
  hud: LivingCellHUDState;
  onJoystick: (x: number, y: number) => void;
  onCameraRotate: (dx: number, dy: number) => void;
  onJump: () => void;
  onAbsorb: () => void;
  onSprintChange: (sprinting: boolean) => void;
  onCrawlChange: (crawling: boolean) => void;
  onRoar: () => void;
  onReplicate: () => void;
  onRecallClones: () => void;
  onViralRewrite: () => void;
  onWallbreak: () => void;
}

export const LivingCellTouchControls: React.FC<LivingCellTouchControlsProps> = ({
  hud,
  onJoystick,
  onCameraRotate,
  onJump,
  onAbsorb,
  onSprintChange,
  onCrawlChange,
  onRoar,
  onReplicate,
  onRecallClones,
  onViralRewrite,
  onWallbreak,
}) => {
  const joyBaseRef = useRef<HTMLDivElement | null>(null);
  const joyPointerId = useRef<number | null>(null);
  const [knobOffset, setKnobOffset] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [sprintLocked, setSprintLocked] = useState(false);
  const [crawlLocked, setCrawlLocked] = useState(false);

  const camPointerId = useRef<number | null>(null);
  const lastCamPos = useRef<{ x: number; y: number }>({ x: 0, y: 0 });

  const MAX_RADIUS = 42;

  const updateJoystickFromEvent = (clientX: number, clientY: number) => {
    const el = joyBaseRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    let dx = clientX - cx;
    let dy = clientY - cy;
    const dist = Math.hypot(dx, dy);
    if (dist > MAX_RADIUS) {
      dx = (dx / dist) * MAX_RADIUS;
      dy = (dy / dist) * MAX_RADIUS;
    }
    setKnobOffset({ x: dx, y: dy });
    onJoystick(dx / MAX_RADIUS, -dy / MAX_RADIUS);
  };

  const handleJoyPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (joyPointerId.current !== null) return;
    joyPointerId.current = e.pointerId;
    e.currentTarget.setPointerCapture(e.pointerId);
    updateJoystickFromEvent(e.clientX, e.clientY);
  };

  const handleJoyPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (joyPointerId.current !== e.pointerId) return;
    updateJoystickFromEvent(e.clientX, e.clientY);
  };

  const handleJoyPointerEnd = (e: React.PointerEvent<HTMLDivElement>) => {
    if (joyPointerId.current !== e.pointerId) return;
    joyPointerId.current = null;
    setKnobOffset({ x: 0, y: 0 });
    onJoystick(0, 0);
  };

  const handleCamPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (camPointerId.current !== null) return;
    camPointerId.current = e.pointerId;
    lastCamPos.current = { x: e.clientX, y: e.clientY };
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handleCamPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (camPointerId.current !== e.pointerId) return;
    const dx = e.clientX - lastCamPos.current.x;
    const dy = e.clientY - lastCamPos.current.y;
    lastCamPos.current = { x: e.clientX, y: e.clientY };
    onCameraRotate(dx, dy);
  };

  const handleCamPointerEnd = (e: React.PointerEvent<HTMLDivElement>) => {
    if (camPointerId.current !== e.pointerId) return;
    camPointerId.current = null;
  };

  const canAbsorb =
    hud.contextPrompt?.kind === 'absorb' || hud.contextPrompt?.kind === 'finale';
  const absorbAccent = canAbsorb
    ? hud.contextPrompt!.accentColor
    : '#e8a7a3';

  const hasRep = hud.unlockedAbilities.includes('replication');
  const hasRewrite = hud.unlockedAbilities.includes('viral_rewrite');
  const hasWallbreak = hud.unlockedAbilities.includes('wallbreak');

  const nearRewrite = hud.contextPrompt?.kind === 'rewrite';
  const nearWallbreak = hud.contextPrompt?.kind === 'wallbreak';

  return (
    <div className="absolute inset-0 z-10 pointer-events-none">
      {/* Right-side Camera Drag Look Area */}
      <div
        onPointerDown={handleCamPointerDown}
        onPointerMove={handleCamPointerMove}
        onPointerUp={handleCamPointerEnd}
        onPointerCancel={handleCamPointerEnd}
        className="absolute top-16 bottom-0 left-[38%] right-0 pointer-events-auto touch-none"
        aria-label="Camera look area"
      />

      {/* Left-side Virtual Joystick */}
      <div
        ref={joyBaseRef}
        onPointerDown={handleJoyPointerDown}
        onPointerMove={handleJoyPointerMove}
        onPointerUp={handleJoyPointerEnd}
        onPointerCancel={handleJoyPointerEnd}
        className="pointer-events-auto touch-none absolute left-4 bottom-5 sm:left-8 sm:bottom-8 w-28 h-28 sm:w-32 sm:h-32 rounded-full bg-[#0e161d]/52 border border-[#ffffff24] flex items-center justify-center"
        style={{ marginBottom: 'env(safe-area-inset-bottom)' }}
        aria-label="Movement joystick"
      >
        <div className="w-14 h-14 sm:w-16 sm:h-16 rounded-full border border-[#ffffff14] pointer-events-none" />
        <div
          className="w-11 h-11 sm:w-12 sm:h-12 rounded-full bg-[#e8b3af]/90 border-2 border-[#fff3f2]/75 shadow-md pointer-events-none"
          style={{
            transform: `translate(${knobOffset.x}px, ${knobOffset.y}px)`,
          }}
        />
      </div>

      {/* Right-side Action Stack: Unlocked Abilities Row + Movement/Absorb Row */}
      <div
        className="pointer-events-none absolute right-4 bottom-5 sm:right-8 sm:bottom-8 flex flex-col items-end gap-2"
        style={{ marginBottom: 'env(safe-area-inset-bottom)' }}
      >
        {/* Row 1: Unlocked Cellular Abilities + Roar & Sprint */}
        <div className="flex flex-wrap items-center justify-end gap-1.5 max-w-[230px] sm:max-w-xs">
          {hasRep && (
            <div className="flex items-center gap-1">
              <button
                type="button"
                onPointerDown={(e) => {
                  e.stopPropagation();
                  onReplicate();
                }}
                className="pointer-events-auto h-10 px-2.5 rounded-xl bg-[#0e1915]/88 border border-[#86e39b]/60 text-[#baf5c6] text-xs font-semibold flex items-center gap-1 active:scale-95 transition-transform whitespace-nowrap"
                title="Spawn Replication Clone (T)"
              >
                <Copy className="w-3.5 h-3.5" />
                <span>Copy {hud.activeClones}/{hud.maxClones}</span>
              </button>
              {hud.activeClones > 0 && (
                <button
                  type="button"
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    onRecallClones();
                  }}
                  aria-label="Recall clones"
                  title="Recall Clones (X)"
                  className="pointer-events-auto w-9 h-10 rounded-xl bg-[#191416]/88 border border-[#ffffff22] text-[#e6c3c3] flex items-center justify-center active:scale-95"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          )}

          {hasRewrite && (
            <button
              type="button"
              onPointerDown={(e) => {
                e.stopPropagation();
                onViralRewrite();
              }}
              className={`pointer-events-auto h-10 px-2.5 rounded-xl border text-xs font-semibold flex items-center gap-1 active:scale-95 transition-all whitespace-nowrap ${
                nearRewrite
                  ? 'bg-[#e67ad4] border-[#ffd8f9] text-[#1f091c] scale-105'
                  : 'bg-[#1a101b]/86 border-[#e67ad4]/55 text-[#f4b6ea]'
              }`}
              title="Viral Rewrite Pulse (F)"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Rewrite</span>
            </button>
          )}

          {hasWallbreak && (
            <button
              type="button"
              onPointerDown={(e) => {
                e.stopPropagation();
                onWallbreak();
              }}
              className={`pointer-events-auto h-10 px-2.5 rounded-xl border text-xs font-semibold flex items-center gap-1 active:scale-95 transition-all whitespace-nowrap ${
                nearWallbreak
                  ? 'bg-[#f2b166] border-[#ffe3bd] text-[#211304] scale-105'
                  : 'bg-[#1b150e]/86 border-[#f2b166]/55 text-[#f7cfa0]'
              }`}
              title="Wallbreak Enzyme Pulse (G)"
            >
              <Flame className="w-3.5 h-3.5" />
              <span>Break</span>
            </button>
          )}

          <button
            type="button"
            onPointerDown={(e) => {
              e.stopPropagation();
              onRoar();
            }}
            className="pointer-events-auto w-10 h-10 rounded-full bg-[#0e161d]/78 border border-[#ffffff24] text-[#e8b3af] flex items-center justify-center active:scale-95 transition-transform"
            aria-label="Vocalize Roar"
            title="Roar (R)"
          >
            <Volume2 className="w-4 h-4" />
          </button>

          <button
            type="button"
            onPointerDown={(e) => {
              e.stopPropagation();
              const next = !sprintLocked;
              setSprintLocked(next);
              if (next && crawlLocked) {
                setCrawlLocked(false);
                onCrawlChange(false);
              }
              onSprintChange(next);
            }}
            className={`pointer-events-auto w-10 h-10 rounded-full border flex items-center justify-center transition-colors active:scale-95 ${
              sprintLocked
                ? 'bg-[#7bc6db]/88 border-[#c8f1fc] text-[#09151a]'
                : 'bg-[#0e161d]/78 border-[#ffffff24] text-[#cbd9d5]'
            }`}
            aria-label="Toggle sprint"
            title="Sprint (Shift)"
          >
            <Zap className="w-4 h-4" />
          </button>
        </div>

        {/* Row 2: Dive/Crawl, Jump/SwimUp, Primary Absorb Ring */}
        <div className="flex items-end gap-2">
          <button
            type="button"
            onPointerDown={(e) => {
              e.stopPropagation();
              const next = !crawlLocked;
              setCrawlLocked(next);
              if (next && sprintLocked) {
                setSprintLocked(false);
                onSprintChange(false);
              }
              onCrawlChange(next);
            }}
            className={`pointer-events-auto w-11 h-11 rounded-full border flex items-center justify-center transition-colors active:scale-95 ${
              crawlLocked
                ? hud.inWater
                  ? 'bg-[#6ce3ef]/90 border-[#d6fbff] text-[#071519]'
                  : 'bg-[#e8a7a3]/90 border-[#ffe3e1] text-[#180d0e]'
                : 'bg-[#0e161d]/78 border-[#ffffff24] text-[#cbd9d5]'
            }`}
            aria-label={hud.inWater ? 'Toggle swim dive' : 'Toggle crawl'}
            title={hud.inWater ? 'Dive (V / Ctrl)' : 'Crawl (V / Ctrl)'}
          >
            <ArrowDown className="w-4 h-4" />
          </button>

          <button
            type="button"
            onPointerDown={(e) => {
              e.stopPropagation();
              onJump();
            }}
            className="pointer-events-auto w-13 h-13 sm:w-14 sm:h-14 rounded-full bg-[#0e161d]/82 border border-[#ffffff28] text-[#eef4f2] flex items-center justify-center active:scale-95 transition-transform"
            aria-label={hud.inWater ? 'Swim up' : 'Jump'}
            title="Jump / Swim Up (Space)"
          >
            <ArrowUp className="w-6 h-6" />
          </button>

          <button
            type="button"
            disabled={!canAbsorb || hud.absorbing.active}
            onPointerDown={(e) => {
              e.stopPropagation();
              if (canAbsorb && !hud.absorbing.active) onAbsorb();
            }}
            style={{
              borderColor: canAbsorb ? absorbAccent : 'rgba(255,255,255,0.18)',
              backgroundColor: canAbsorb ? 'rgba(22, 34, 42, 0.94)' : 'rgba(14, 22, 29, 0.56)',
            }}
            className={`pointer-events-auto w-[72px] h-[72px] sm:w-20 sm:h-20 rounded-full border-2 flex flex-col items-center justify-center gap-0.5 shadow-lg transition-transform ${
              canAbsorb && !hud.absorbing.active
                ? 'opacity-100 scale-105 active:scale-95'
                : 'opacity-45 scale-100'
            }`}
            aria-label={canAbsorb ? `Absorb ${hud.contextPrompt?.title}` : 'Absorb'}
            title="Absorb (E)"
          >
            <svg viewBox="0 0 32 32" className="w-6 h-6 sm:w-7 sm:h-7" aria-hidden="true">
              <circle
                cx="16"
                cy="16"
                r="11"
                fill="none"
                stroke={absorbAccent}
                strokeWidth="2.2"
              />
              <circle
                cx="16"
                cy="16"
                r="6"
                fill="none"
                stroke={absorbAccent}
                strokeWidth="1.5"
                strokeDasharray="2.5 2.5"
              />
              <path d="M13.5,18 Q16,9 18.5,18 Q16,21 13.5,18 Z" fill={absorbAccent} />
            </svg>
            <span className="text-[10px] font-semibold tracking-wider uppercase text-[#eef4f2]">
              {hud.absorbing.active ? 'Ingest' : 'Absorb'}
            </span>
          </button>
        </div>
      </div>
    </div>
  );
};
