import { useEffect, useRef, useState } from 'react';
import { GameHUD } from './components/GameHUD';
import { JournalModal } from './components/JournalModal';
import { PauseModal } from './components/PauseModal';
import { TitleScreen } from './components/TitleScreen';
import { TouchControls } from './components/TouchControls';
import { OralisGameEngine } from './game/engine';
import { createInitialEvolution } from './game/saveSystem';
import { HUDState } from './game/types';

const INITIAL_HUD: HUDState = {
  phase: 'title',
  evolution: createInitialEvolution(),
  nearestTarget: null,
  absorbing: {
    active: false,
    phase: 'idle',
    targetId: null,
    targetName: null,
    category: null,
    progress: 0,
  },
  recentDiscovery: null,
  objectiveHint: 'Approach the Extracellular Bio-Sprout ahead and tap Absorb.',
  currentZone: 'Starting Membrane Hollow',
  isMuted: false,
  quality: 'auto',
  inDarkZone: false,
  customModelLoaded: false,
  isCrawling: false,
  expression: 'curious',
};

export default function App() {
  const canvasMountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<OralisGameEngine | null>(null);
  const [hud, setHud] = useState<HUDState>(INITIAL_HUD);
  const [journalTab, setJournalTab] = useState<'discoveries' | 'sheet' | null>(null);
  const [returnPhase, setReturnPhase] = useState<'title' | 'playing'>('playing');

  useEffect(() => {
    const mountEl = canvasMountRef.current;
    if (!mountEl) return;

    const engine = new OralisGameEngine(mountEl, (nextHud) => {
      setHud(nextHud);
    });
    engineRef.current = engine;

    return () => {
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

  const handleStart = () => {
    engineRef.current?.setPhase('playing');
  };

  const handleOpenJournal = (tab: 'discoveries' | 'sheet', from: 'title' | 'playing') => {
    setReturnPhase(from);
    setJournalTab(tab);
    engineRef.current?.setPhase('paused');
  };

  const handleCloseJournal = () => {
    setJournalTab(null);
    engineRef.current?.setPhase(returnPhase);
  };

  return (
    <main className="relative w-full h-full overflow-hidden bg-[#090e12]">
      {/* Isolated WebGL canvas mount so React HUD updates never tear down the 3D engine */}
      <div ref={canvasMountRef} className="absolute inset-0 w-full h-full" />

      {hud.phase === 'title' && (
        <TitleScreen
          onStart={handleStart}
          onOpenSheet={() => handleOpenJournal('sheet', 'title')}
          hasSavedProgress={hud.evolution.totalAbsorbed > 0}
          isMuted={hud.isMuted}
          onToggleMute={() => engineRef.current?.toggleMute()}
        />
      )}

      {hud.phase === 'playing' && (
        <>
          <TouchControls
            onJoystick={(x, y) => engineRef.current?.setTouchJoystick(x, y)}
            onCameraRotate={(dx, dy) => engineRef.current?.rotateCamera(dx, dy)}
            onJump={() => engineRef.current?.triggerJump()}
            onAbsorb={() => engineRef.current?.triggerAbsorb()}
            onSprintChange={(s) => engineRef.current?.setTouchSprint(s)}
            onCrawlChange={(c) => engineRef.current?.setTouchCrawl(c)}
            canAbsorb={Boolean(hud.nearestTarget)}
            absorbCategory={hud.nearestTarget?.category ?? null}
            absorbName={hud.nearestTarget?.name ?? null}
            isAbsorbing={hud.absorbing.active}
          />
          <GameHUD
            hud={hud}
            onOpenJournal={() => handleOpenJournal('discoveries', 'playing')}
            onPause={() => engineRef.current?.setPhase('paused')}
            onToggleMute={() => engineRef.current?.toggleMute()}
          />
        </>
      )}

      {hud.phase === 'paused' && journalTab !== null && (
        <JournalModal
          evolution={hud.evolution}
          expression={hud.expression}
          initialTab={journalTab}
          onClose={handleCloseJournal}
        />
      )}

      {hud.phase === 'paused' && journalTab === null && (
        <PauseModal
          quality={hud.quality}
          isMuted={hud.isMuted}
          customModelLoaded={hud.customModelLoaded}
          onResume={() => engineRef.current?.setPhase('playing')}
          onSetQuality={(q) => engineRef.current?.setQuality(q)}
          onToggleMute={() => engineRef.current?.toggleMute()}
          onResetProgress={() => engineRef.current?.resetProgress()}
          onImportGLB={(file) => engineRef.current!.importCustomGLB(file)}
          onRestoreProcedural={() => engineRef.current?.restoreProceduralOralis()}
        />
      )}
    </main>
  );
}
