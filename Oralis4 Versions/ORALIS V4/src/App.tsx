import { useEffect, useRef, useState } from 'react';
import { GameHUD } from './components/GameHUD';
import { JournalModal } from './components/JournalModal';
import { LivingCellHUD } from './components/LivingCellHUD';
import { LivingCellTouchControls } from './components/LivingCellTouchControls';
import { PauseModal } from './components/PauseModal';
import { OralisVersionMode, TitleScreen } from './components/TitleScreen';
import { TouchControls } from './components/TouchControls';
import { OralisGameEngine } from './game/engine';
import { LivingCellEngine } from './game/livingCell/engine';
import { LivingCellHUDState } from './game/livingCell/types';
import { createInitialEvolution } from './game/saveSystem';
import { HUDState } from './game/types';

const INITIAL_CLASSIC_HUD: HUDState = {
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
  inWater: false,
  expression: 'curious',
  modelReady: false,
  loadingProgress: 0,
  modelLoadError: null,
  currentAnimation: 'Idle',
  rigInfo: null,
};

const INITIAL_LIVING_CELL_HUD: LivingCellHUDState = {
  phase: 'title',
  areaId: 'area_a',
  areaName: 'Area A — The Awakening Hollow',
  unlockedAbilities: [],
  activeForm: 'normal',
  bioEnergy: 100,
  activeClones: 0,
  maxClones: 3,
  collectedCount: 0,
  totalCollectibles: 14,
  dnaDiscovered: false,
  ribosomeDiscovered: false,
  overviewCamera: false,
  inWater: false,
  underwaterDepth: 0,
  isClimbing: false,
  isCrawling: false,
  currentAnimation: 'Idle',
  expression: 'curious',
  quality: 'auto',
  isMuted: false,
  modelReady: false,
  loadingProgress: 0,
  modelLoadError: null,
  rigInfo: null,
  contextPrompt: null,
  recentDiscovery: null,
  absorbing: {
    active: false,
    targetName: null,
    progress: 0,
  },
  objectiveHint: 'Explore Area A & B to discover the Dividing Organism and unlock Replication.',
  cellWallBreached: false,
  channelEnergized: false,
  finaleCompleted: false,
};

export default function App() {
  const [versionMode, setVersionMode] = useState<OralisVersionMode>('oralis-v2');
  const [autoEnterOnSwitch, setAutoEnterOnSwitch] = useState(false);
  const canvasMountRef = useRef<HTMLDivElement | null>(null);
  const classicEngineRef = useRef<OralisGameEngine | null>(null);
  const livingCellEngineRef = useRef<LivingCellEngine | null>(null);

  const [classicHud, setClassicHud] = useState<HUDState>(INITIAL_CLASSIC_HUD);
  const [livingCellHud, setLivingCellHud] = useState<LivingCellHUDState>(INITIAL_LIVING_CELL_HUD);
  const [journalTab, setJournalTab] = useState<'discoveries' | 'sheet' | null>(null);
  const [returnPhase, setReturnPhase] = useState<'title' | 'playing'>('playing');

  useEffect(() => {
    const mountEl = canvasMountRef.current;
    if (!mountEl) return;

    setJournalTab(null);

    if (versionMode === 'living-cell') {
      setLivingCellHud(INITIAL_LIVING_CELL_HUD);
      const engine = new LivingCellEngine(mountEl, (nextHud) => {
        setLivingCellHud(nextHud);
      });
      livingCellEngineRef.current = engine;
      classicEngineRef.current = null;
      return () => {
        engine.dispose();
        livingCellEngineRef.current = null;
      };
    } else {
      const worldMode =
        versionMode === 'spz-world'
          ? 'spz-world'
          : versionMode === 'oralis-v2'
          ? 'oralis-v2'
          : 'classic';
      setClassicHud({
        ...INITIAL_CLASSIC_HUD,
        currentZone:
          worldMode === 'oralis-v2'
            ? 'Central-West Raised Chamber'
            : worldMode === 'spz-world'
            ? 'Oralis World · 3D Splat'
            : INITIAL_CLASSIC_HUD.currentZone,
        objectiveHint:
          worldMode === 'oralis-v2'
            ? 'Explore the 12×12m physical chamber, pass through the 3.2m biological arch to the cyan pool, and absorb nearby organisms.'
            : worldMode === 'spz-world'
            ? 'Explore the 3D Gaussian Splat world alongside Little Cup.'
            : INITIAL_CLASSIC_HUD.objectiveHint,
      });
      const engine = new OralisGameEngine(
        mountEl,
        (nextHud) => {
          setClassicHud(nextHud);
        },
        { worldMode }
      );
      classicEngineRef.current = engine;
      livingCellEngineRef.current = null;
      return () => {
        engine.dispose();
        classicEngineRef.current = null;
      };
    }
  }, [versionMode]);

  useEffect(() => {
    if (!autoEnterOnSwitch) return;
    if (versionMode === 'living-cell' && livingCellHud.modelReady) {
      livingCellEngineRef.current?.setPhase('playing');
      setAutoEnterOnSwitch(false);
    } else if (versionMode !== 'living-cell' && classicHud.modelReady) {
      classicEngineRef.current?.setPhase('playing');
      setAutoEnterOnSwitch(false);
    }
  }, [autoEnterOnSwitch, versionMode, livingCellHud.modelReady, classicHud.modelReady]);

  const isLivingCell = versionMode === 'living-cell';
  const activePhase = isLivingCell ? livingCellHud.phase : classicHud.phase;
  const activeModelReady = isLivingCell ? livingCellHud.modelReady : classicHud.modelReady;
  const activeLoadingProgress = isLivingCell
    ? livingCellHud.loadingProgress
    : classicHud.loadingProgress;
  const activeModelLoadError = isLivingCell
    ? livingCellHud.modelLoadError
    : classicHud.modelLoadError;
  const activeMuted = isLivingCell ? livingCellHud.isMuted : classicHud.isMuted;

  const setActivePhase = (phase: 'title' | 'playing' | 'paused') => {
    if (isLivingCell) {
      livingCellEngineRef.current?.setPhase(phase);
    } else {
      classicEngineRef.current?.setPhase(phase);
    }
  };

  const toggleActiveMute = () => {
    if (isLivingCell) {
      livingCellEngineRef.current?.toggleMute();
    } else {
      classicEngineRef.current?.toggleMute();
    }
  };

  const handleStart = () => {
    if (!activeModelReady) return;
    setActivePhase('playing');
  };

  const handleOpenJournal = (tab: 'discoveries' | 'sheet', from: 'title' | 'playing') => {
    setReturnPhase(from);
    setJournalTab(tab);
    setActivePhase('paused');
  };

  const handleCloseJournal = () => {
    setJournalTab(null);
    setActivePhase(returnPhase);
  };

  const handleSwitchVersionFromPause = (nextMode: OralisVersionMode) => {
    setClassicHud({ ...INITIAL_CLASSIC_HUD, modelReady: false });
    setLivingCellHud({ ...INITIAL_LIVING_CELL_HUD, modelReady: false });
    setAutoEnterOnSwitch(true);
    setVersionMode(nextMode);
  };

  return (
    <main className="relative w-full h-full overflow-hidden bg-[#090e12]">
      {/* Isolated WebGL canvas mount so React HUD updates never tear down the 3D engine */}
      <div ref={canvasMountRef} className="absolute inset-0 w-full h-full" />

      {activePhase === 'title' && (
        <TitleScreen
          versionMode={versionMode}
          onSelectVersion={(mode) => {
            setAutoEnterOnSwitch(false);
            setVersionMode(mode);
          }}
          onStart={handleStart}
          onOpenSheet={() => handleOpenJournal('sheet', 'title')}
          hasSavedProgress={
            isLivingCell
              ? livingCellHud.collectedCount > 0 || livingCellHud.unlockedAbilities.length > 0
              : versionMode === 'classic' && classicHud.evolution.totalAbsorbed > 0
          }
          isMuted={activeMuted}
          onToggleMute={toggleActiveMute}
          modelReady={activeModelReady}
          loadingProgress={activeLoadingProgress}
          modelLoadError={activeModelLoadError}
        />
      )}

      {/* Level 01: The Living Cell Gameplay HUD & Touch Controls */}
      {isLivingCell && (livingCellHud.phase === 'playing' || livingCellHud.phase === 'finale') && (
        <>
          {livingCellHud.phase === 'playing' && (
            <LivingCellTouchControls
              hud={livingCellHud}
              onJoystick={(x, y) => livingCellEngineRef.current?.setTouchJoystick(x, y)}
              onCameraRotate={(dx, dy) => livingCellEngineRef.current?.rotateCamera(dx, dy)}
              onJump={() => livingCellEngineRef.current?.triggerJump()}
              onAbsorb={() => livingCellEngineRef.current?.triggerAbsorb()}
              onSprintChange={(s) => livingCellEngineRef.current?.setTouchSprint(s)}
              onCrawlChange={(c) => livingCellEngineRef.current?.setTouchCrawl(c)}
              onRoar={() => livingCellEngineRef.current?.triggerEmote('Roar')}
              onReplicate={() => livingCellEngineRef.current?.triggerReplication()}
              onRecallClones={() => livingCellEngineRef.current?.recallClones()}
              onViralRewrite={() => livingCellEngineRef.current?.triggerViralRewrite()}
              onWallbreak={() => livingCellEngineRef.current?.triggerWallbreak()}
            />
          )}
          <LivingCellHUD
            hud={livingCellHud}
            onSelectForm={(form) => livingCellEngineRef.current?.setMorphForm(form)}
            onToggleOverview={() => livingCellEngineRef.current?.toggleOverviewCamera()}
            onOpenJournal={() => handleOpenJournal('discoveries', 'playing')}
            onPause={() => livingCellEngineRef.current?.setPhase('paused')}
            onToggleMute={() => livingCellEngineRef.current?.toggleMute()}
            onContinueFinale={() => livingCellEngineRef.current?.setPhase('playing')}
            onReturnTitle={() => livingCellEngineRef.current?.setPhase('title')}
          />
        </>
      )}

      {/* Preserved Classic V2: Biofilm Basin HUD & Touch Controls */}
      {!isLivingCell && classicHud.phase === 'playing' && (
        <>
          <TouchControls
            onJoystick={(x, y) => classicEngineRef.current?.setTouchJoystick(x, y)}
            onCameraRotate={(dx, dy) => classicEngineRef.current?.rotateCamera(dx, dy)}
            onJump={() => classicEngineRef.current?.triggerJump()}
            onAbsorb={() => classicEngineRef.current?.triggerAbsorb()}
            onSprintChange={(s) => classicEngineRef.current?.setTouchSprint(s)}
            onCrawlChange={(c) => classicEngineRef.current?.setTouchCrawl(c)}
            onRoar={() => classicEngineRef.current?.triggerEmote('Roar')}
            canAbsorb={Boolean(classicHud.nearestTarget)}
            absorbCategory={classicHud.nearestTarget?.category ?? null}
            absorbName={classicHud.nearestTarget?.name ?? null}
            isAbsorbing={classicHud.absorbing.active}
          />
          <GameHUD
            hud={classicHud}
            onOpenJournal={() => handleOpenJournal('discoveries', 'playing')}
            onPause={() => classicEngineRef.current?.setPhase('paused')}
            onToggleMute={() => classicEngineRef.current?.toggleMute()}
          />
        </>
      )}

      {activePhase === 'paused' && journalTab !== null && (
        <JournalModal
          evolution={classicHud.evolution}
          livingCellHud={isLivingCell ? livingCellHud : undefined}
          expression={isLivingCell ? livingCellHud.expression : classicHud.expression}
          initialTab={journalTab}
          onClose={handleCloseJournal}
        />
      )}

      {activePhase === 'paused' && journalTab === null && (
        <PauseModal
          versionMode={versionMode}
          quality={isLivingCell ? livingCellHud.quality : classicHud.quality}
          isMuted={activeMuted}
          customModelLoaded={isLivingCell ? false : classicHud.customModelLoaded}
          rigInfo={isLivingCell ? livingCellHud.rigInfo : classicHud.rigInfo}
          onResume={() => setActivePhase('playing')}
          onSetQuality={(q) =>
            isLivingCell
              ? livingCellEngineRef.current?.setQuality(q)
              : classicEngineRef.current?.setQuality(q)
          }
          onToggleMute={toggleActiveMute}
          onResetProgress={() =>
            isLivingCell
              ? livingCellEngineRef.current?.resetProgress()
              : classicEngineRef.current?.resetProgress()
          }
          onSwitchVersion={handleSwitchVersionFromPause}
          onReturnToTitle={() => setActivePhase('title')}
          onImportGLB={
            isLivingCell
              ? undefined
              : (file) => classicEngineRef.current!.importCustomGLB(file)
          }
          onRestoreProcedural={
            isLivingCell
              ? undefined
              : () => classicEngineRef.current?.restoreProceduralOralis()
          }
          onTriggerEmote={(emote) =>
            isLivingCell
              ? livingCellEngineRef.current?.triggerEmote(emote)
              : classicEngineRef.current?.triggerEmote(emote)
          }
        />
      )}
    </main>
  );
}
