import React, { useRef, useState } from 'react';
import { Layers, RotateCcw, Upload, Volume2, VolumeX, X } from 'lucide-react';
import { OralisAnimName } from '../game/littleCupAnimations';
import { GraphicsQuality, HUDState } from '../game/types';
import { OralisVersionMode } from './TitleScreen';

interface PauseModalProps {
  versionMode: OralisVersionMode;
  quality: GraphicsQuality;
  isMuted: boolean;
  customModelLoaded?: boolean;
  rigInfo: HUDState['rigInfo'];
  onResume: () => void;
  onSetQuality: (q: GraphicsQuality) => void;
  onToggleMute: () => void;
  onResetProgress: () => void;
  onSwitchVersion?: (mode: OralisVersionMode) => void;
  onReturnToTitle?: () => void;
  onImportGLB?: (file: File) => Promise<void>;
  onRestoreProcedural?: () => void;
  onTriggerEmote: (emote: OralisAnimName) => void;
}

const REACTION_CHOICES: Array<{ label: string; clip: OralisAnimName }> = [
  { label: 'Curious', clip: 'Curious reaction' },
  { label: 'Happy', clip: 'Happy reaction' },
  { label: 'Surprised', clip: 'Surprised reaction' },
  { label: 'Roar', clip: 'Roar' },
  { label: 'Look', clip: 'Look around' },
];

export const PauseModal: React.FC<PauseModalProps> = ({
  versionMode,
  quality,
  isMuted,
  customModelLoaded = false,
  rigInfo,
  onResume,
  onSetQuality,
  onToggleMute,
  onResetProgress,
  onSwitchVersion,
  onReturnToTitle,
  onImportGLB,
  onRestoreProcedural,
  onTriggerEmote,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [glbError, setGlbError] = useState<string | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !onImportGLB) return;
    setGlbError(null);
    try {
      await onImportGLB(file);
    } catch {
      setGlbError('Could not load GLB file. Ensure it is a valid binary .glb model.');
    }
    e.target.value = '';
  };

  return (
    <div className="absolute inset-0 z-30 bg-[#070b0f]/86 flex items-center justify-center p-4 overflow-y-auto">
      <div className="w-full max-w-md bg-[#101820] border border-[#ffffff20] rounded-2xl p-5 shadow-2xl space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-semibold text-[#f1f5f3] tracking-wide">
            {versionMode === 'oralis-v2'
              ? 'Oralis World V2 · Physical 3D (Paused)'
              : versionMode === 'spz-world'
              ? 'SPZ Reference · 3D Splat (Paused)'
              : versionMode === 'living-cell'
              ? 'Level 01 · The Living Cell (Paused)'
              : 'ORALIS V2 · Simulation Paused'}
          </h2>
          <button
            type="button"
            onClick={onResume}
            className="w-9 h-9 rounded-lg bg-[#ffffff10] text-[#dce7e3] flex items-center justify-center hover:bg-[#ffffff1c]"
            aria-label="Resume"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Graphics Quality */}
        <div>
          <div className="text-xs uppercase tracking-wider text-[#90a7a0] mb-2">
            Mobile Graphics &amp; Texture Tier
          </div>
          <div className="grid grid-cols-3 gap-2">
            {(['auto', 'high', 'performance'] as GraphicsQuality[]).map((q) => (
              <button
                key={q}
                type="button"
                onClick={() => onSetQuality(q)}
                className={`py-2 px-2 rounded-lg text-xs font-medium capitalize border whitespace-nowrap ${
                  quality === q
                    ? 'bg-[#e8a7a3] text-[#180f10] border-[#e8a7a3]'
                    : 'bg-[#16212b] text-[#c7d6d1] border-[#ffffff18]'
                }`}
              >
                {q}
              </button>
            ))}
          </div>
          <div className="text-[11px] text-[#7f9790] mt-1.5">
            {quality === 'high'
              ? 'Full 2048px skin textures, soft shadows & high DPR.'
              : quality === 'performance'
              ? 'Optimized 512px mobile textures, shadow proxy disabled & 60fps lock.'
              : 'Adaptive Android/iOS balance (1024px mobile textures & balanced DPR).'}
          </div>
        </div>

        {/* Character Expression / Animation Trigger */}
        <div>
          <div className="text-xs uppercase tracking-wider text-[#90a7a0] mb-2">
            Creature Expressions
          </div>
          <div className="grid grid-cols-5 gap-1.5">
            {REACTION_CHOICES.map((r) => (
              <button
                key={r.clip}
                type="button"
                onClick={() => {
                  onTriggerEmote(r.clip);
                  onResume();
                }}
                className="py-1.5 px-1 rounded-lg bg-[#16212b] border border-[#ffffff18] text-[11px] text-[#dce8e3] hover:bg-[#1f2e3c] whitespace-nowrap"
              >
                {r.label}
              </button>
            ))}
          </div>
        </div>

        {/* Sound */}
        <button
          type="button"
          onClick={onToggleMute}
          className="w-full py-2.5 px-3.5 rounded-xl bg-[#16212b] border border-[#ffffff18] flex items-center justify-between text-sm text-[#dce8e3]"
        >
          <span>Biological Soundscape</span>
          {isMuted ? (
            <span className="flex items-center gap-1.5 text-xs text-[#9cb0aa]">
              <VolumeX className="w-4 h-4" /> Muted
            </span>
          ) : (
            <span className="flex items-center gap-1.5 text-xs text-[#98c97b]">
              <Volume2 className="w-4 h-4" /> Active
            </span>
          )}
        </button>

        {/* Version Switcher & Title Navigation */}
        {(onSwitchVersion || onReturnToTitle) && (
          <div className="space-y-2">
            {onSwitchVersion && (
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                {(
                  [
                    { id: 'oralis-v2', label: 'Oralis V2' },
                    { id: 'spz-world', label: 'SPZ Ref' },
                    { id: 'living-cell', label: 'Living Cell' },
                    { id: 'classic', label: 'Classic V2' },
                  ] as Array<{ id: OralisVersionMode; label: string }>
                ).map((mode) => (
                  <button
                    key={mode.id}
                    type="button"
                    disabled={versionMode === mode.id}
                    onClick={() => onSwitchVersion(mode.id)}
                    className={`py-2 px-2 rounded-xl text-[11px] font-medium flex items-center justify-center gap-1 whitespace-nowrap border ${
                      versionMode === mode.id
                        ? 'bg-[#2c1926] border-[#f29ac2]/60 text-[#fbd3e6]'
                        : 'bg-[#16232d] border-[#ffffff1a] text-[#d4f0f4] hover:bg-[#1b2c38]'
                    }`}
                  >
                    <Layers className="w-3 h-3 shrink-0" />
                    <span>{mode.label}</span>
                  </button>
                ))}
              </div>
            )}
            {onReturnToTitle && (
              <button
                type="button"
                onClick={onReturnToTitle}
                className="w-full py-2.5 px-3.5 rounded-xl bg-[#16212b] border border-[#ffffff1c] text-xs font-medium text-[#cbd8d4] hover:bg-[#1f2d3a] whitespace-nowrap"
              >
                Return to Title Screen
              </button>
            )}
          </div>
        )}

        {/* Active Primary GLB Status & Optional Custom Override */}
        <div className="rounded-xl bg-[#141f28] border border-[#ffffff16] p-3 space-y-2">
          <div className="text-xs font-medium text-[#dce8e3]">
            Character Rig: little-cup-rigged.glb
          </div>
          <p className="text-[11px] text-[#90a7a0] leading-snug">
            {rigInfo
              ? `Repaired skeleton active: ${rigInfo.boneCount} joints (${rigInfo.fixedBonesCount} repaired), ${rigInfo.vertexCount.toLocaleString()} vertices, ${rigInfo.animationCount} animations.`
              : 'Loading primary Little Cup GLB rig…'}
          </p>
          {onImportGLB && (
            <>
              <input
                ref={fileInputRef}
                type="file"
                accept=".glb,.gltf"
                onChange={handleFileChange}
                className="hidden"
              />
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="flex-1 py-2 px-3 rounded-lg bg-[#1d2d39] border border-[#ffffff20] text-xs font-medium text-[#e4efec] flex items-center justify-center gap-1.5 hover:bg-[#243746]"
                >
                  <Upload className="w-3.5 h-3.5" />
                  Test Custom GLB
                </button>
                {customModelLoaded && onRestoreProcedural && (
                  <button
                    type="button"
                    onClick={onRestoreProcedural}
                    className="py-2 px-3 rounded-lg bg-[#ffffff10] text-xs text-[#cbd8d4]"
                  >
                    Restore V2 Rig
                  </button>
                )}
              </div>
              {glbError && <div className="text-[11px] text-[#f08c8c]">{glbError}</div>}
            </>
          )}
        </div>

        {/* Reset & Resume Actions */}
        <div className="flex items-center gap-2 pt-1">
          {!confirmReset ? (
            <button
              type="button"
              onClick={() => setConfirmReset(true)}
              className="py-2.5 px-3.5 rounded-xl bg-[#1c2329] border border-[#ffffff18] text-xs text-[#c7b3b3] flex items-center gap-1.5 whitespace-nowrap"
            >
              <RotateCcw className="w-3.5 h-3.5" /> Reset Save
            </button>
          ) : (
            <button
              type="button"
              onClick={() => {
                onResetProgress();
                setConfirmReset(false);
                onResume();
              }}
              className="py-2.5 px-3.5 rounded-xl bg-[#7d2e35] text-xs font-semibold text-[#ffecec] whitespace-nowrap"
            >
              Confirm Reset
            </button>
          )}

          <button
            type="button"
            onClick={onResume}
            className="flex-1 py-2.5 px-4 rounded-xl bg-[#e8a7a3] text-[#170f10] text-sm font-semibold whitespace-nowrap"
          >
            Resume Exploration
          </button>
        </div>
      </div>
    </div>
  );
};
