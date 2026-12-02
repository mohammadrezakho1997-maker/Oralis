import React, { useRef, useState } from 'react';
import { RotateCcw, Upload, Volume2, VolumeX, X } from 'lucide-react';
import { GraphicsQuality } from '../game/types';

interface PauseModalProps {
  quality: GraphicsQuality;
  isMuted: boolean;
  customModelLoaded: boolean;
  onResume: () => void;
  onSetQuality: (q: GraphicsQuality) => void;
  onToggleMute: () => void;
  onResetProgress: () => void;
  onImportGLB: (file: File) => Promise<void>;
  onRestoreProcedural: () => void;
}

export const PauseModal: React.FC<PauseModalProps> = ({
  quality,
  isMuted,
  customModelLoaded,
  onResume,
  onSetQuality,
  onToggleMute,
  onResetProgress,
  onImportGLB,
  onRestoreProcedural,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [glbError, setGlbError] = useState<string | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setGlbError(null);
    try {
      await onImportGLB(file);
    } catch {
      setGlbError('Could not load GLB file. Ensure it is a valid binary .glb model.');
    }
    e.target.value = '';
  };

  return (
    <div className="absolute inset-0 z-30 bg-[#070b0f]/82 flex items-center justify-center p-4">
      <div className="w-full max-w-md bg-[#101820] border border-[#ffffff20] rounded-2xl p-5 shadow-2xl space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-semibold text-[#f1f5f3] tracking-wide">
            Simulation Paused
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
            Mobile Graphics Quality
          </div>
          <div className="grid grid-cols-3 gap-2">
            {(['auto', 'high', 'performance'] as GraphicsQuality[]).map((q) => (
              <button
                key={q}
                type="button"
                onClick={() => onSetQuality(q)}
                className={`py-2 px-2 rounded-lg text-xs font-medium capitalize border ${
                  quality === q
                    ? 'bg-[#e8a7a3] text-[#180f10] border-[#e8a7a3]'
                    : 'bg-[#16212b] text-[#c7d6d1] border-[#ffffff18]'
                }`}
              >
                {q}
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

        {/* Optional white_mesh.glb Drop-in Slot */}
        <div className="rounded-xl bg-[#141f28] border border-[#ffffff16] p-3 space-y-2">
          <div className="text-xs font-medium text-[#dce8e3]">
            Character Mesh (white_mesh.glb)
          </div>
          <p className="text-[11px] text-[#90a7a0] leading-snug">
            Currently using the reference-sculpted Oralis rig. You can import your local <code className="text-[#e8a7a3]">white_mesh.glb</code> directly to apply living skin shaders &amp; absorption traits to it.
          </p>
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
              Import white_mesh.glb
            </button>
            {customModelLoaded && (
              <button
                type="button"
                onClick={onRestoreProcedural}
                className="py-2 px-3 rounded-lg bg-[#ffffff10] text-xs text-[#cbd8d4]"
              >
                Reset Mesh
              </button>
            )}
          </div>
          {glbError && <div className="text-[11px] text-[#f08c8c]">{glbError}</div>}
        </div>

        {/* Reset & Resume Actions */}
        <div className="flex items-center gap-2 pt-1">
          {!confirmReset ? (
            <button
              type="button"
              onClick={() => setConfirmReset(true)}
              className="py-2.5 px-3.5 rounded-xl bg-[#1c2329] border border-[#ffffff18] text-xs text-[#c7b3b3] flex items-center gap-1.5"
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
              className="py-2.5 px-3.5 rounded-xl bg-[#7d2e35] text-xs font-semibold text-[#ffecec]"
            >
              Confirm Reset
            </button>
          )}

          <button
            type="button"
            onClick={onResume}
            className="flex-1 py-2.5 px-4 rounded-xl bg-[#e8a7a3] text-[#170f10] text-sm font-semibold"
          >
            Resume Exploration
          </button>
        </div>
      </div>
    </div>
  );
};
