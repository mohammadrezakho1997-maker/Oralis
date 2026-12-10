import React, { useRef, useState } from 'react';
import { ArrowDown, ArrowUp, Volume2, Zap } from 'lucide-react';
import { MATERIAL_TRAITS, MaterialCategory } from '../game/types';

interface TouchControlsProps {
  onJoystick: (x: number, y: number) => void;
  onCameraRotate: (dx: number, dy: number) => void;
  onJump: () => void;
  onAbsorb: () => void;
  onSprintChange: (sprinting: boolean) => void;
  onCrawlChange: (crawling: boolean) => void;
  onRoar: () => void;
  canAbsorb: boolean;
  absorbCategory: MaterialCategory | null;
  absorbName: string | null;
  isAbsorbing: boolean;
}

export const TouchControls: React.FC<TouchControlsProps> = ({
  onJoystick,
  onCameraRotate,
  onJump,
  onAbsorb,
  onSprintChange,
  onCrawlChange,
  onRoar,
  canAbsorb,
  absorbCategory,
  absorbName,
  isAbsorbing,
}) => {
  const joyBaseRef = useRef<HTMLDivElement | null>(null);
  const joyPointerId = useRef<number | null>(null);
  const [knobOffset, setKnobOffset] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [sprintLocked, setSprintLocked] = useState(false);
  const [crawlLocked, setCrawlLocked] = useState(false);

  const camPointerId = useRef<number | null>(null);
  const lastCamPos = useRef<{ x: number; y: number }>({ x: 0, y: 0 });

  const MAX_RADIUS = 46;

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
    // Screen Y down is negative forward; invert for game moveY (+1 forward)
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

  const absorbAccent = absorbCategory ? MATERIAL_TRAITS[absorbCategory].accentColor : '#e8a7a3';

  return (
    <div className="absolute inset-0 z-10 pointer-events-none">
      {/* Right-side invisible camera look surface (leaves center/left clear) */}
      <div
        onPointerDown={handleCamPointerDown}
        onPointerMove={handleCamPointerMove}
        onPointerUp={handleCamPointerEnd}
        onPointerCancel={handleCamPointerEnd}
        className="absolute top-16 bottom-0 left-[38%] right-0 pointer-events-auto touch-none"
        aria-label="Camera look area"
      />

      {/* Left-side Virtual Movement Joystick */}
      <div
        ref={joyBaseRef}
        onPointerDown={handleJoyPointerDown}
        onPointerMove={handleJoyPointerMove}
        onPointerUp={handleJoyPointerEnd}
        onPointerCancel={handleJoyPointerEnd}
        className="pointer-events-auto touch-none absolute left-5 bottom-6 sm:left-8 sm:bottom-8 w-32 h-32 rounded-full bg-[#0e161d]/48 border border-[#ffffff24] flex items-center justify-center"
        style={{ marginBottom: 'env(safe-area-inset-bottom)' }}
        aria-label="Movement joystick"
      >
        <div className="w-16 h-16 rounded-full border border-[#ffffff14] pointer-events-none" />
        <div
          className="w-12 h-12 rounded-full bg-[#e8b3af]/88 border-2 border-[#fff3f2]/75 shadow-md pointer-events-none"
          style={{
            transform: `translate(${knobOffset.x}px, ${knobOffset.y}px)`,
          }}
        />
      </div>

      {/* Right-side Action Cluster: Roar, Crawl, Sprint, Jump, Absorb */}
      <div
        className="pointer-events-none absolute right-4 bottom-6 sm:right-8 sm:bottom-8 flex items-end gap-2 sm:gap-2.5"
        style={{ marginBottom: 'env(safe-area-inset-bottom)' }}
      >
        {/* Vocalize / Roar Action */}
        <button
          type="button"
          onPointerDown={(e) => {
            e.stopPropagation();
            onRoar();
          }}
          className="pointer-events-auto w-11 h-11 rounded-full bg-[#0e161d]/75 border border-[#ffffff24] text-[#e8b3af] flex items-center justify-center active:scale-95 transition-transform"
          aria-label="Oralis vocalize roar"
          title="Roar (R)"
        >
          <Volume2 className="w-4 h-4" />
        </button>

        {/* Low-Profile Crawl Toggle */}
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
              ? 'bg-[#e8a7a3]/88 border-[#ffe3e1] text-[#180d0e]'
              : 'bg-[#0e161d]/75 border-[#ffffff24] text-[#cbd9d5]'
          }`}
          aria-label="Toggle crawl pose"
          title="Crawl (V / Ctrl)"
        >
          <ArrowDown className="w-4 h-4" />
        </button>

        {/* Sprint Toggle */}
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
          className={`pointer-events-auto w-11 h-11 rounded-full border flex items-center justify-center transition-colors active:scale-95 ${
            sprintLocked
              ? 'bg-[#7bc6db]/88 border-[#c8f1fc] text-[#09151a]'
              : 'bg-[#0e161d]/75 border-[#ffffff24] text-[#cbd9d5]'
          }`}
          aria-label="Toggle sprint"
          title="Sprint (Shift)"
        >
          <Zap className="w-4 h-4" />
        </button>

        {/* Jump Button */}
        <button
          type="button"
          onPointerDown={(e) => {
            e.stopPropagation();
            onJump();
          }}
          className="pointer-events-auto w-14 h-14 rounded-full bg-[#0e161d]/78 border border-[#ffffff28] text-[#eef4f2] flex items-center justify-center active:scale-95 transition-transform"
          aria-label="Jump"
          title="Jump (Space)"
        >
          <ArrowUp className="w-6 h-6" />
        </button>

        {/* Biological Absorption Button */}
        <button
          type="button"
          disabled={!canAbsorb || isAbsorbing}
          onPointerDown={(e) => {
            e.stopPropagation();
            if (canAbsorb && !isAbsorbing) onAbsorb();
          }}
          style={{
            borderColor: canAbsorb ? absorbAccent : 'rgba(255,255,255,0.18)',
            backgroundColor: canAbsorb ? 'rgba(22, 34, 42, 0.92)' : 'rgba(14, 22, 29, 0.55)',
          }}
          className={`pointer-events-auto w-20 h-20 rounded-full border-2 flex flex-col items-center justify-center gap-0.5 shadow-lg transition-transform ${
            canAbsorb && !isAbsorbing
              ? 'opacity-100 scale-105 active:scale-95'
              : 'opacity-45 scale-100'
          }`}
          aria-label={absorbName ? `Absorb ${absorbName}` : 'Absorb'}
          title="Absorb (E)"
        >
          <svg viewBox="0 0 32 32" className="w-7 h-7" aria-hidden="true">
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
            {isAbsorbing ? 'Ingesting' : 'Absorb'}
          </span>
        </button>
      </div>
    </div>
  );
};
