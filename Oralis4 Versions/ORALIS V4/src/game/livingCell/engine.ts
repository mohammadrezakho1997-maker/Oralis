import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { BiologicalAudioSystem } from '../audio';
import { MovementInput } from '../characterController';
import { OralisAnimName } from '../littleCupAnimations';
import { createMaterialLibrary } from '../materials';
import { createOralisRig } from '../oralisModel';
import { createProceduralTextures } from '../textures';
import { GraphicsQuality, OralisEvolutionState, OralisExpression } from '../types';
import { buildLivingCellBiology, LivingCellBiologyBundle } from './biologyProps';
import { LivingCellPhysicsController } from './physics';
import {
  buildLivingCellTerrain,
  getLivingCellZoneAt,
  LIVING_CELL_WATER_LEVEL,
  livingCellHeightAt,
  LivingCellTerrainBundle,
} from './terrain';
import {
  LIVING_CELL_ABILITY_INFO,
  LivingCellAbilityId,
  LivingCellHUDState,
  LivingCellPromptInfo,
  LivingCellSaveData,
  LivingCellSpecimen,
  MorphFormId,
  ReplicationClone,
  RewriteableObject,
  WallbreakTarget,
} from './types';

const STORAGE_KEY = 'oralis_living_cell_save_v1';

function detectSoftwareWebGL(): boolean {
  const gl = document.createElement('canvas').getContext('webgl2');
  if (!gl) return true;
  const ext = gl.getExtension('WEBGL_debug_renderer_info');
  const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
  const gpu = String(gl.getParameter(param));
  gl.getExtension('WEBGL_lose_context')?.loseContext();
  return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
}

export function createDefaultLivingCellSave(): LivingCellSaveData {
  return {
    version: 1,
    unlockedAbilities: [],
    collectedIds: [],
    rewrittenStates: {},
    brokenWalls: [],
    activeForm: 'normal',
    bioEnergy: 100,
    playerPosition: [-22, livingCellHeightAt(-22, 34), 34],
    playerYaw: Math.PI * 0.75,
    dnaInspected: false,
    ribosomeInspected: false,
    finaleCompleted: false,
  };
}

function loadLivingCellSave(): LivingCellSaveData {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return createDefaultLivingCellSave();
    const parsed = JSON.parse(raw) as Partial<LivingCellSaveData>;
    if (!parsed || parsed.version !== 1) return createDefaultLivingCellSave();
    return {
      ...createDefaultLivingCellSave(),
      ...parsed,
      unlockedAbilities: Array.isArray(parsed.unlockedAbilities) ? parsed.unlockedAbilities : [],
      collectedIds: Array.isArray(parsed.collectedIds) ? parsed.collectedIds : [],
      rewrittenStates: parsed.rewrittenStates ?? {},
      brokenWalls: Array.isArray(parsed.brokenWalls) ? parsed.brokenWalls : [],
    };
  } catch {
    return createDefaultLivingCellSave();
  }
}

export class LivingCellEngine {
  private container: HTMLElement;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private isSoftwareGl: boolean;
  private envRT: THREE.WebGLRenderTarget;

  private textures: ReturnType<typeof createProceduralTextures>;
  private materials: ReturnType<typeof createMaterialLibrary>;
  private oralis: ReturnType<typeof createOralisRig>;
  private terrain: LivingCellTerrainBundle;
  private biology: LivingCellBiologyBundle;
  private physics = new LivingCellPhysicsController();
  public audio = new BiologicalAudioSystem();

  private keyLight: THREE.DirectionalLight;
  private hemiLight: THREE.HemisphereLight;
  private rimLight: THREE.DirectionalLight;
  private sporeInst: THREE.InstancedMesh;
  private sporeStates: Array<{ x: number; y: number; z: number; speed: number; phase: number; scale: number }> = [];
  private sporeDummy = new THREE.Object3D();

  // Replication Clones & Pulse VFX
  private clones: ReplicationClone[] = [];
  private readonly maxClones = 3;
  private cloneCounter = 0;
  private pulseRingMesh: THREE.Mesh;
  private pulseTimer = 0;
  private mitosisHaloMesh: THREE.Mesh;

  // Absorption Sequence State (inline clean state machine using dorsal mouth + tongue-eye)
  private absorbingState: {
    active: boolean;
    phase: 'idle' | 'opening' | 'dissolving' | 'closing';
    specimen: LivingCellSpecimen | null;
    timer: number;
    progress: number;
    mouthOpen: number;
    tongueExt: number;
  } = {
    active: false,
    phase: 'idle',
    specimen: null,
    timer: 0,
    progress: 0,
    mouthOpen: 0,
    tongueExt: 0,
  };
  private absorbParticles: THREE.InstancedMesh;
  private absorbParticleData: Array<{
    active: boolean;
    progress: number;
    speed: number;
    startPos: THREE.Vector3;
    arc: THREE.Vector3;
  }> = [];

  private saveData: LivingCellSaveData;
  private phase: LivingCellHUDState['phase'] = 'title';
  private quality: GraphicsQuality = 'auto';
  private overviewCamera = false;
  private camYaw = Math.PI * 0.75;
  private camPitch = 0.42;
  private camCurrentPos = new THREE.Vector3(-25, 6, 38);
  private camLookAt = new THREE.Vector3(-22, 1.5, 34);
  private shakeIntensity = 0;

  private glbAssetsReady = false;
  private modelReady = false;
  private loadingProgress = 0;
  private modelLoadError: string | null = null;
  private recentDiscovery: LivingCellHUDState['recentDiscovery'] = null;
  private recentDiscoveryTimer = 0;
  private happyExprTimer = 0;
  private toastMessage: string | null = null;
  private toastTimer = 0;

  private heldKeys = new Set<string>();
  private touchMoveX = 0;
  private touchMoveY = 0;
  private touchSprint = false;
  private touchCrawl = false;
  private jumpQueued = false;
  private absorbQueued = false;
  private rewriteQueued = false;
  private wallbreakQueued = false;

  private frameId = 0;
  private clock = new THREE.Clock();
  private hudThrottle = 0;
  private saveThrottle = 0;
  private onHudUpdate: (hud: LivingCellHUDState) => void;
  private disposed = false;

  // Scratch vectors to prevent per-frame GC allocations
  private readonly _mouthWorld = new THREE.Vector3();
  private readonly _pVec = new THREE.Vector3();
  private readonly _camDesired = new THREE.Vector3();
  private readonly _camTarget = new THREE.Vector3();
  private readonly _evolutionProxy: OralisEvolutionState = {
    organicLevel: 0,
    mineralLevel: 0,
    hydrationLevel: 0,
    biolumLevel: 0,
    flexibilityLevel: 0,
    totalAbsorbed: 0,
    unlockedAbilities: [],
    discoveredCategories: [],
    history: [],
    hydrationEnergy: 80,
  };

  constructor(container: HTMLElement, onHudUpdate: (hud: LivingCellHUDState) => void) {
    this.container = container;
    this.onHudUpdate = onHudUpdate;
    this.isSoftwareGl = detectSoftwareWebGL();
    this.saveData = loadLivingCellSave();

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.1;
    this.renderer.setPixelRatio(
      this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2)
    );
    this.renderer.setSize(
      container.clientWidth || window.innerWidth,
      container.clientHeight || window.innerHeight
    );
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    const skyColor = new THREE.Color('#0c1724');
    this.scene.background = skyColor;
    this.scene.fog = new THREE.FogExp2(skyColor.getHex(), 0.0085);

    const aspect =
      (container.clientWidth || window.innerWidth) /
      Math.max(1, container.clientHeight || window.innerHeight);
    this.camera = new THREE.PerspectiveCamera(56, aspect, 0.1, 240);

    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.envRT = pmrem.fromScene(new RoomEnvironment(), 0.04);
    this.scene.environment = this.envRT.texture;
    pmrem.dispose();

    // 3-Point Warm/Cool Microscopic Cellular Lighting
    this.hemiLight = new THREE.HemisphereLight(0x88dce6, 0x3b2a3c, 0.85);
    this.scene.add(this.hemiLight);

    this.keyLight = new THREE.DirectionalLight(0xffe6cf, 1.85);
    this.keyLight.position.set(22, 36, 18);
    this.keyLight.castShadow = !this.isSoftwareGl;
    this.keyLight.shadow.mapSize.set(1024, 1024);
    const d = 28;
    this.keyLight.shadow.camera.left = -d;
    this.keyLight.shadow.camera.right = d;
    this.keyLight.shadow.camera.top = d;
    this.keyLight.shadow.camera.bottom = -d;
    this.keyLight.shadow.camera.near = 1;
    this.keyLight.shadow.camera.far = 90;
    this.keyLight.shadow.bias = -0.0005;
    this.keyLight.shadow.normalBias = 0.02;
    this.scene.add(this.keyLight);
    this.scene.add(this.keyLight.target);

    this.rimLight = new THREE.DirectionalLight(0xc27cf0, 0.72);
    this.rimLight.position.set(-24, 18, -26);
    this.scene.add(this.rimLight);

    // Shared textures & materials + Little Cup 58-joint rigged character
    this.textures = createProceduralTextures(this.renderer.capabilities.getMaxAnisotropy());
    this.materials = createMaterialLibrary(this.textures, this.isSoftwareGl);
    this.oralis = createOralisRig(this.materials, this.textures);
    this.scene.add(this.oralis.root);

    // Living Cell 3D Terrain & Biology Landmarks
    this.terrain = buildLivingCellTerrain(
      this.isSoftwareGl,
      this.textures.biofilmMap,
      this.textures.biofilmBumpMap,
      this.textures.membraneMap
    );
    this.scene.add(this.terrain.group);

    this.biology = buildLivingCellBiology(
      this.terrain,
      this.materials,
      this.isSoftwareGl,
      this.saveData.collectedIds,
      this.saveData.rewrittenStates,
      this.saveData.brokenWalls
    );
    this.scene.add(this.biology.group);

    // Ambient suspended intracellular spores across the cell
    const sporeCount = 130;
    const sporeGeo = new THREE.SphereGeometry(0.11, 7, 7);
    const sporeMat = new THREE.MeshBasicMaterial({
      color: '#d9f7ea',
      transparent: true,
      opacity: 0.72,
    });
    this.sporeInst = new THREE.InstancedMesh(sporeGeo, sporeMat, sporeCount);
    this.sporeInst.frustumCulled = false;
    const spCol = new THREE.Color();
    for (let i = 0; i < sporeCount; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = Math.sqrt(Math.random()) * 50;
      const sx = Math.cos(a) * r;
      const sz = Math.sin(a) * r;
      const sy = Math.max(livingCellHeightAt(sx, sz), 0.2) + 0.8 + Math.random() * 9.0;
      this.sporeStates.push({
        x: sx,
        y: sy,
        z: sz,
        speed: 0.35 + Math.random() * 0.65,
        phase: Math.random() * Math.PI * 2,
        scale: 0.5 + Math.random() * 1.1,
      });
      spCol.set(i % 4 === 0 ? '#e67ad4' : i % 3 === 0 ? '#5ceef5' : '#b7f0be');
      this.sporeInst.setColorAt(i, spCol);
    }
    if (this.sporeInst.instanceColor) this.sporeInst.instanceColor.needsUpdate = true;
    this.scene.add(this.sporeInst);

    // Ability Pulse VFX Ring & Finale Mitosis Aura
    this.pulseRingMesh = new THREE.Mesh(
      new THREE.RingGeometry(0.5, 0.82, 32),
      new THREE.MeshBasicMaterial({
        color: '#e67ad4',
        transparent: true,
        opacity: 0,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    this.pulseRingMesh.rotation.x = -Math.PI / 2;
    this.pulseRingMesh.visible = false;
    this.scene.add(this.pulseRingMesh);

    this.mitosisHaloMesh = new THREE.Mesh(
      new THREE.SphereGeometry(1.1, 24, 18),
      new THREE.MeshBasicMaterial({
        color: '#fface8',
        transparent: true,
        opacity: 0.28,
        wireframe: true,
      })
    );
    this.mitosisHaloMesh.visible = false;
    this.oralis.root.add(this.mitosisHaloMesh);

    // Absorption particle pool
    const pGeo = new THREE.SphereGeometry(0.08, 8, 8);
    const pMat = new THREE.MeshBasicMaterial({
      color: '#9ee897',
      map: this.textures.sporeSpriteMap,
      transparent: true,
      opacity: 0.92,
    });
    this.absorbParticles = new THREE.InstancedMesh(pGeo, pMat, 42);
    this.absorbParticles.frustumCulled = false;
    this.absorbParticles.visible = false;
    this.scene.add(this.absorbParticles);
    for (let i = 0; i < 42; i++) {
      this.absorbParticleData.push({
        active: false,
        progress: 0,
        speed: 1,
        startPos: new THREE.Vector3(),
        arc: new THREE.Vector3(),
      });
    }

    // Restore player transform
    this.physics.setInitialPosition(this.saveData.playerPosition, this.saveData.playerYaw);
    this.oralis.root.position.copy(this.physics.position);
    this.oralis.root.rotation.y = this.physics.yaw.value;
    this.syncEvolutionProxy();

    this.applyQualitySettings();
    this.bindEvents();
    this.emitHud();
    this.startPrimaryGLBLoad();
    this.tick();
  }

  private startPrimaryGLBLoad(): void {
    let lastEmit = 0;
    this.oralis
      .loadPrimaryLittleCupGLB((fraction) => {
        this.loadingProgress = fraction;
        const now = performance.now();
        if (now - lastEmit > 80 || fraction >= 0.96) {
          lastEmit = now;
          this.emitHud();
        }
      })
      .then(() => {
        if (this.disposed) return;
        this.glbAssetsReady = true;
        this.loadingProgress = 0.99;
        this.modelLoadError = null;
        this.oralis.setQualityTier(this.quality, this.isSoftwareGl);
        if (!this.isSoftwareGl) {
          this.renderer.compile(this.scene, this.camera);
        }
        this.emitHud();
      })
      .catch((err) => {
        if (this.disposed) return;
        this.modelLoadError =
          err instanceof Error ? err.message : 'Failed to load /models/little-cup-rigged.glb';
        this.glbAssetsReady = true;
        this.loadingProgress = 0.99;
        this.emitHud();
      });
  }

  private syncEvolutionProxy(): void {
    this._evolutionProxy.biolumLevel = this.saveData.unlockedAbilities.length > 0 ? 1 : 0;
    this._evolutionProxy.totalAbsorbed = this.saveData.collectedIds.length;
    this.oralis.applyEvolutionVisuals(this._evolutionProxy);
  }

  private bindEvents(): void {
    window.addEventListener('resize', this.handleResize);
    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);
    window.addEventListener('blur', this.handleBlur);
  }

  private handleResize = (): void => {
    if (this.disposed) return;
    const w = this.container.clientWidth || window.innerWidth;
    const h = Math.max(1, this.container.clientHeight || window.innerHeight);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
    this.applyQualitySettings();
    this.renderer.render(this.scene, this.camera);
  };

  private handleKeyDown = (e: KeyboardEvent): void => {
    this.audio.unlock();
    if (e.code === 'Escape') {
      if (this.phase === 'playing') this.setPhase('paused');
      else if (this.phase === 'paused') this.setPhase('playing');
      return;
    }
    if (this.phase === 'title' && (e.code === 'Enter' || e.code === 'Space')) {
      if (this.modelReady) this.setPhase('playing');
      return;
    }
    this.heldKeys.add(e.code);
    if (this.phase !== 'playing') return;

    if (e.code === 'Space') this.jumpQueued = true;
    if (e.code === 'KeyE') this.absorbQueued = true;
    if (e.code === 'KeyF') this.rewriteQueued = true;
    if (e.code === 'KeyG') this.wallbreakQueued = true;
    if (e.code === 'KeyT') this.triggerReplication();
    if (e.code === 'KeyX') this.recallClones();
    if (e.code === 'KeyO') this.toggleOverviewCamera();
    if (e.code === 'Digit1') this.setMorphForm('normal');
    if (e.code === 'Digit2') this.setMorphForm('compact');
    if (e.code === 'Digit3') this.setMorphForm('adhesive');
    if (e.code === 'Digit4') this.setMorphForm('strong');
    if (e.code === 'KeyR') this.triggerEmote('Roar');
  };

  private handleKeyUp = (e: KeyboardEvent): void => {
    this.heldKeys.delete(e.code);
  };

  private handleBlur = (): void => {
    this.heldKeys.clear();
    this.touchMoveX = 0;
    this.touchMoveY = 0;
    this.touchSprint = false;
  };

  // --- Public Controls API (Touch HUD & Keyboard) ---
  public setTouchJoystick(x: number, y: number): void {
    this.audio.unlock();
    this.touchMoveX = x;
    this.touchMoveY = y;
  }

  public setTouchSprint(sprint: boolean): void {
    this.audio.unlock();
    this.touchSprint = sprint;
  }

  public setTouchCrawl(crawl: boolean): void {
    this.audio.unlock();
    this.touchCrawl = crawl;
  }

  public rotateCamera(dx: number, dy: number): void {
    this.audio.unlock();
    this.camYaw -= dx * 0.0055;
    this.camPitch = THREE.MathUtils.clamp(this.camPitch + dy * 0.0045, -0.15, 1.12);
  }

  public triggerJump(): void {
    this.audio.unlock();
    this.jumpQueued = true;
  }

  public triggerAbsorb(): void {
    this.audio.unlock();
    this.absorbQueued = true;
  }

  public triggerViralRewrite(): void {
    this.audio.unlock();
    this.rewriteQueued = true;
  }

  public triggerWallbreak(): void {
    this.audio.unlock();
    this.wallbreakQueued = true;
  }

  public toggleOverviewCamera(): void {
    this.overviewCamera = !this.overviewCamera;
    this.emitHud();
  }

  public triggerEmote(name: OralisAnimName): void {
    this.audio.unlock();
    this.oralis.triggerReaction(name, true);
    this.emitHud();
  }

  public setPhase(phase: LivingCellHUDState['phase']): void {
    this.audio.unlock();
    const prev = this.phase;
    this.phase = phase;
    if (prev === 'title' && phase === 'playing') {
      const dist = 5.3;
      const horiz = Math.cos(this.camPitch) * dist;
      const vert = Math.sin(this.camPitch) * dist;
      const rawX = this.physics.position.x - Math.sin(this.camYaw) * horiz;
      const rawZ = this.physics.position.z - Math.cos(this.camYaw) * horiz;
      const minY = Math.max(livingCellHeightAt(rawX, rawZ), LIVING_CELL_WATER_LEVEL - 2.6) + 0.45;
      this.camCurrentPos.set(rawX, Math.max(this.physics.position.y + 0.72 + vert, minY), rawZ);
      this.camLookAt.set(this.physics.position.x, this.physics.position.y + 0.72, this.physics.position.z);
      this.camera.position.copy(this.camCurrentPos);
      this.camera.lookAt(this.camLookAt);
    }
    this.emitHud();
  }

  public toggleMute(): void {
    this.audio.unlock();
    this.audio.toggleMute();
    this.emitHud();
  }

  public setQuality(quality: GraphicsQuality): void {
    this.quality = quality;
    this.applyQualitySettings();
    this.emitHud();
  }

  public setMorphForm(form: MorphFormId): void {
    if (form !== 'normal' && !this.saveData.unlockedAbilities.includes('morphogenesis')) {
      this.showToast('Discover DNA Helix & Ribosomes in Area D to unlock Morphogenesis.');
      return;
    }
    this.saveData.activeForm = form;
    this.physics.isClimbing = false;
    this.physics.activeClimbWall = null;
    this.oralis.triggerReaction('Curious reaction', true);
    this.emitHud();
  }

  public triggerReplication(): void {
    if (!this.saveData.unlockedAbilities.includes('replication')) {
      this.showToast('Absorb the Dividing Symbiont in Area B to unlock Replication.');
      return;
    }
    if (this.saveData.bioEnergy < 22) {
      this.showToast('Low cellular energy — recharging…');
      return;
    }
    this.saveData.bioEnergy = Math.max(0, this.saveData.bioEnergy - 22);

    // Replace oldest clone if at cap
    if (this.clones.length >= this.maxClones) {
      const oldest = this.clones.shift();
      if (oldest) this.removeCloneMesh(oldest);
    }

    const fwdX = Math.sin(this.physics.yaw.value);
    const fwdZ = Math.cos(this.physics.yaw.value);
    const sx = this.physics.position.x + fwdX * 1.45;
    const sz = this.physics.position.z + fwdZ * 1.45;
    const { supportY } = this.physics.evaluateSupportSurface(
      sx,
      sz,
      this.physics.position.y + 0.6,
      this.buildPhysicsContext()
    );

    const cloneMesh = this.buildCloneVisual();
    cloneMesh.position.set(sx, supportY, sz);
    cloneMesh.rotation.y = this.physics.yaw.value;
    this.scene.add(cloneMesh);

    const ringMat = (cloneMesh.getObjectByName('CloneRing') as THREE.Mesh)
      .material as THREE.MeshBasicMaterial;

    this.clones.push({
      id: `clone_${++this.cloneCounter}`,
      position: new THREE.Vector3(sx, supportY, sz),
      yaw: this.physics.yaw.value,
      ttl: 24,
      maxTtl: 24,
      radius: 0.64,
      topY: supportY + 1.02,
      mesh: cloneMesh,
      ringMat,
    });

    this.spawnPulse(new THREE.Vector3(sx, supportY + 0.25, sz), '#86e39b');
    this.audio.playAbsorptionComplete('organic');
    this.emitHud();
  }

  public recallClones(): void {
    while (this.clones.length > 0) {
      const c = this.clones.pop();
      if (c) this.removeCloneMesh(c);
    }
    this.emitHud();
  }

  private removeCloneMesh(clone: ReplicationClone): void {
    this.scene.remove(clone.mesh);
    clone.mesh.traverse((obj) => {
      const m = obj as THREE.Mesh;
      if (m.geometry) m.geometry.dispose();
      if (m.material) {
        if (Array.isArray(m.material)) m.material.forEach((x) => x.dispose());
        else m.material.dispose();
      }
    });
  }

  private buildCloneVisual(): THREE.Group {
    const g = new THREE.Group();
    const bodyMat = new THREE.MeshPhysicalMaterial({
      color: '#c9f5cf',
      emissive: '#3ea868',
      emissiveIntensity: 0.48,
      roughness: 0.25,
      clearcoat: 0.85,
      transparent: true,
      opacity: 0.84,
    });
    // Flat-topped bio-shell dome matching Little Cup's silhouette so player can stand & jump on it cleanly!
    const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.56, 0.64, 0.72, 16), bodyMat);
    torso.position.y = 0.36;
    g.add(torso);

    const headCrown = new THREE.Mesh(new THREE.CylinderGeometry(0.54, 0.58, 0.34, 18), bodyMat);
    headCrown.position.y = 0.85;
    g.add(headCrown);

    const crownRim = new THREE.Mesh(
      new THREE.TorusGeometry(0.36, 0.08, 8, 20),
      new THREE.MeshBasicMaterial({ color: '#9ef5ae' })
    );
    crownRim.rotation.x = Math.PI / 2;
    crownRim.position.y = 1.02;
    g.add(crownRim);

    const ring = new THREE.Mesh(
      new THREE.RingGeometry(0.7, 0.86, 24),
      new THREE.MeshBasicMaterial({
        color: '#86e39b',
        transparent: true,
        opacity: 0.7,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    ring.name = 'CloneRing';
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.06;
    g.add(ring);

    return g;
  }

  private spawnPulse(origin: THREE.Vector3, colorHex: string): void {
    this.pulseRingMesh.position.set(origin.x, origin.y + 0.15, origin.z);
    (this.pulseRingMesh.material as THREE.MeshBasicMaterial).color.set(colorHex);
    (this.pulseRingMesh.material as THREE.MeshBasicMaterial).opacity = 0.95;
    this.pulseRingMesh.scale.setScalar(0.6);
    this.pulseRingMesh.visible = true;
    this.pulseTimer = 0.55;
  }

  private showToast(msg: string): void {
    this.toastMessage = msg;
    this.toastTimer = 3.2;
    this.emitHud();
  }

  public resetProgress(): void {
    this.recallClones();
    window.localStorage.removeItem(STORAGE_KEY);
    this.saveData = createDefaultLivingCellSave();
    this.physics.setInitialPosition(this.saveData.playerPosition, this.saveData.playerYaw);
    this.oralis.root.position.copy(this.physics.position);
    this.oralis.root.rotation.y = this.physics.yaw.value;
    this.overviewCamera = false;
    this.recentDiscovery = null;
    this.mitosisHaloMesh.visible = false;

    for (const s of this.biology.specimens) {
      s.collected = false;
      s.dissolveProgress = 0;
      s.mesh.visible = true;
      s.mesh.scale.setScalar(1);
    }
    for (const rw of this.biology.rewriteables) {
      rw.state = rw.allowedStates[0];
      rw.onStateChanged(rw.state);
    }
    for (const wb of this.biology.wallbreakTargets) {
      wb.broken = false;
      wb.integrity = 1;
      wb.mesh.visible = true;
      const w = this.terrain.walls.find((x) => x.id === wb.wallColliderId);
      if (w) w.active = true;
    }
    for (const blk of this.biology.pushBlocks) {
      blk.position.copy(blk.homePosition);
      blk.velocity.set(0, 0, 0);
      blk.mesh.position.copy(blk.homePosition);
    }
    this.syncEvolutionProxy();
    this.phase = 'playing';
    this.emitHud();
  }

  private applyQualitySettings(): void {
    this.oralis.setQualityTier(this.quality, this.isSoftwareGl);
    if (this.isSoftwareGl) {
      this.renderer.setPixelRatio(1);
      return;
    }
    const maxDpr = window.devicePixelRatio || 1;
    const isMobile = window.innerWidth <= 1024 || (navigator.maxTouchPoints ?? 0) > 0;
    if (this.quality === 'performance') {
      this.renderer.setPixelRatio(Math.min(maxDpr, 1.0));
      this.renderer.shadowMap.enabled = false;
    } else if (this.quality === 'high') {
      this.renderer.setPixelRatio(Math.min(maxDpr, 2.0));
      this.renderer.shadowMap.enabled = true;
    } else {
      this.renderer.setPixelRatio(Math.min(maxDpr, isMobile ? 1.35 : 1.65));
      this.renderer.shadowMap.enabled = true;
    }
  }

  private buildPhysicsContext() {
    return {
      platforms: this.terrain.platforms,
      tunnels: this.terrain.tunnels,
      walls: this.terrain.walls,
      circleObstacles: this.terrain.circleObstacles,
      climbWalls: this.terrain.climbWalls,
      pushBlocks: this.biology.pushBlocks,
      clones: this.clones,
    };
  }

  private findNearestSpecimen(): { spec: LivingCellSpecimen; dist: number } | null {
    let best: LivingCellSpecimen | null = null;
    let bestDist = 3.6;
    for (const s of this.biology.specimens) {
      if (s.collected) continue;
      const d = this.physics.position.distanceTo(s.position);
      if (d < bestDist) {
        bestDist = d;
        best = s;
      }
    }
    return best ? { spec: best, dist: bestDist } : null;
  }

  private findNearestRewriteable(): { obj: RewriteableObject; dist: number } | null {
    let best: RewriteableObject | null = null;
    let bestDist = 4.6;
    for (const r of this.biology.rewriteables) {
      const d = this.physics.position.distanceTo(r.position);
      if (d < bestDist) {
        bestDist = d;
        best = r;
      }
    }
    return best ? { obj: best, dist: bestDist } : null;
  }

  private findNearestWallbreak(): { wb: WallbreakTarget; dist: number } | null {
    let best: WallbreakTarget | null = null;
    let bestDist = 5.0;
    for (const wb of this.biology.wallbreakTargets) {
      if (wb.broken) continue;
      const d = this.physics.position.distanceTo(wb.position);
      if (d < bestDist) {
        bestDist = d;
        best = wb;
      }
    }
    return best ? { wb: best, dist: bestDist } : null;
  }

  private buildMovementInput(): MovementInput {
    let kx = 0;
    let ky = 0;
    if (this.heldKeys.has('KeyW') || this.heldKeys.has('ArrowUp')) ky += 1;
    if (this.heldKeys.has('KeyS') || this.heldKeys.has('ArrowDown')) ky -= 1;
    if (this.heldKeys.has('KeyD') || this.heldKeys.has('ArrowRight')) kx += 1;
    if (this.heldKeys.has('KeyA') || this.heldKeys.has('ArrowLeft')) kx -= 1;

    if (this.heldKeys.has('KeyQ')) this.camYaw += 0.032;
    if (this.heldKeys.has('KeyC')) this.camYaw -= 0.032;

    const kLen = Math.hypot(kx, ky);
    if (kLen > 1) {
      kx /= kLen;
      ky /= kLen;
    }

    const moveX = Math.abs(this.touchMoveX) > 0.05 ? this.touchMoveX : kx;
    const moveY = Math.abs(this.touchMoveY) > 0.05 ? this.touchMoveY : ky;
    const crawl =
      this.touchCrawl ||
      this.heldKeys.has('ControlLeft') ||
      this.heldKeys.has('KeyV');
    const sprint =
      !crawl &&
      (this.touchSprint ||
        this.heldKeys.has('ShiftLeft') ||
        this.heldKeys.has('ShiftRight'));

    const jumpPressed = this.jumpQueued;
    this.jumpQueued = false;
    return { moveX, moveY, sprint, crawl, jumpPressed };
  }

  private afterDraw(cb: () => void): void {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.disposed) return;
      const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private tick = (): void => {
    if (this.disposed) return;
    const rawDt = this.clock.getDelta();
    const dt = Math.min(rawDt, 0.05);
    const elapsed = this.clock.elapsedTime;

    this.terrain.update(elapsed);
    this.biology.update(dt, elapsed, this.physics.position);
    this.updateSpores(elapsed);

    if (this.phase === 'title') {
      this.oralis.updateAnimation({
        dt,
        elapsed,
        speed: 0,
        isGrounded: true,
        verticalVelocity: 0,
        turnRate: 0,
        isCrawling: false,
        morphForm: 'normal',
        expression: 'curious',
        mouthOpenAmount: 0,
        tongueExtendAmount: 0,
        tongueLookWorld: null,
        evolution: this._evolutionProxy,
      });
      const ang = this.physics.yaw.value + 0.42 + Math.sin(elapsed * 0.22) * 0.28;
      const cx = this.physics.position.x + Math.sin(ang) * 3.1;
      const cz = this.physics.position.z + Math.cos(ang) * 3.1;
      const cy = Math.max(livingCellHeightAt(cx, cz) + 0.85, this.physics.position.y + 1.18);
      this.camera.position.set(cx, cy, cz);
      this.camera.lookAt(this.physics.position.x + 0.35, this.physics.position.y + 0.62, this.physics.position.z);
    } else if (this.phase === 'playing' || this.phase === 'finale') {
      // Regenerate cellular energy smoothly
      this.saveData.bioEnergy = Math.min(100, this.saveData.bioEnergy + dt * 5.0);

      // Update Replication clone lifetimes & surface sync
      for (let i = this.clones.length - 1; i >= 0; i--) {
        const c = this.clones[i];
        c.ttl -= dt;
        c.mesh.position.y = c.position.y + Math.sin(elapsed * 2.5 + i) * 0.025;
        c.ringMat.opacity = Math.min(0.75, (c.ttl / c.maxTtl) * 0.85);
        if (c.ttl <= 0) {
          this.removeCloneMesh(c);
          this.clones.splice(i, 1);
        }
      }

      // Evaluate Pressure Plates (player, clones, or push blocks)
      for (const plate of this.biology.pressurePlates) {
        let down =
          Math.hypot(this.physics.position.x - plate.position.x, this.physics.position.z - plate.position.z) <
            plate.radius + 0.25 && Math.abs(this.physics.position.y - plate.position.y) < 0.75;
        if (!down) {
          for (const c of this.clones) {
            if (Math.hypot(c.position.x - plate.position.x, c.position.z - plate.position.z) < plate.radius + 0.35) {
              down = true;
              break;
            }
          }
        }
        if (!down) {
          for (const b of this.biology.pushBlocks) {
            if (Math.hypot(b.position.x - plate.position.x, b.position.z - plate.position.z) < plate.radius + 0.4) {
              down = true;
              break;
            }
          }
        }
        plate.pressed = down;
        plate.pressAmount = THREE.MathUtils.damp(plate.pressAmount, down ? 1 : 0, 12, dt);
        plate.mesh.position.y = plate.position.y + 0.04 - plate.pressAmount * 0.08;
        plate.ringMat.color.set(down ? '#86ffad' : '#4ea37d');
        plate.ringMat.emissiveIntensity = down ? 1.2 : 0.4;
      }

      const input = this.buildMovementInput();

      // Handle queued Absorption
      if (this.absorbQueued) {
        this.absorbQueued = false;
        const nearest = this.findNearestSpecimen();
        if (nearest && !this.absorbingState.active) {
          this.startAbsorption(nearest.spec);
        }
      }

      // Handle queued Viral Rewrite
      if (this.rewriteQueued) {
        this.rewriteQueued = false;
        this.executeViralRewrite();
      }

      // Handle queued Wallbreak
      if (this.wallbreakQueued) {
        this.wallbreakQueued = false;
        this.executeWallbreak();
      }

      // Physics update
      if (this.phase === 'playing') {
        this.physics.update(
          dt,
          input,
          this.camYaw,
          this.saveData.activeForm,
          this.absorbingState.active,
          this.buildPhysicsContext(),
          this.audio
        );
        if (this.physics.blockedFeedback) {
          this.showToast(this.physics.blockedFeedback);
        }
      }

      // Update absorption state machine
      this.updateAbsorption(dt);

      // Update VFX Pulse Ring
      if (this.pulseTimer > 0) {
        this.pulseTimer = Math.max(0, this.pulseTimer - dt);
        const t = 1 - this.pulseTimer / 0.55;
        this.pulseRingMesh.scale.setScalar(0.6 + t * 5.2);
        (this.pulseRingMesh.material as THREE.MeshBasicMaterial).opacity = (1 - t) * 0.9;
        if (this.pulseTimer <= 0) this.pulseRingMesh.visible = false;
      }

      // Sync Little Cup rigged character & Morphogenesis form
      if (this.happyExprTimer > 0) this.happyExprTimer = Math.max(0, this.happyExprTimer - dt);
      if (this.toastTimer > 0) {
        this.toastTimer = Math.max(0, this.toastTimer - dt);
        if (this.toastTimer <= 0) this.toastMessage = null;
      }
      if (this.recentDiscoveryTimer > 0) {
        this.recentDiscoveryTimer = Math.max(0, this.recentDiscoveryTimer - dt);
        if (this.recentDiscoveryTimer <= 0) this.recentDiscovery = null;
      }

      const expr: OralisExpression =
        this.happyExprTimer > 0
          ? 'happy'
          : this.absorbingState.active
            ? 'focused'
            : !this.physics.isGrounded && this.physics.verticalVelocity > 2
              ? 'surprised'
              : 'curious';

      const lookTarget = this.absorbingState.specimen?.position ?? this.findNearestSpecimen()?.spec.position ?? null;

      this.oralis.root.position.copy(this.physics.position);
      this.oralis.root.rotation.y = this.physics.yaw.value;
      this.oralis.updateAnimation({
        dt,
        elapsed,
        speed: this.physics.currentSpeed,
        isGrounded: this.physics.isGrounded,
        verticalVelocity: this.physics.verticalVelocity,
        turnRate: this.physics.turnRate,
        isCrawling: input.crawl,
        inWater: this.physics.inWater,
        isAbsorbing: this.absorbingState.active,
        isClimbing: this.physics.isClimbing,
        morphForm: this.saveData.activeForm,
        expression: expr,
        mouthOpenAmount: this.absorbingState.mouthOpen,
        tongueExtendAmount: this.absorbingState.tongueExt,
        tongueLookWorld: lookTarget,
        evolution: this._evolutionProxy,
      });

      if (this.mitosisHaloMesh.visible) {
        this.mitosisHaloMesh.rotation.y = elapsed * 1.4;
        this.mitosisHaloMesh.scale.setScalar(1.0 + Math.sin(elapsed * 3.5) * 0.14);
      }

      // Keep shadow rig centered near Little Cup
      this.keyLight.position.set(
        this.physics.position.x + 22,
        this.physics.position.y + 34,
        this.physics.position.z + 18
      );
      this.keyLight.target.position.copy(this.physics.position);

      // Update 3D Third-Person Orbit OR Elevated Overview Camera
      this.updateCamera(dt, elapsed);

      this.saveThrottle += dt;
      if (this.saveThrottle > 3.0) {
        this.saveThrottle = 0;
        this.persistSave();
      }
      this.hudThrottle += dt;
      if (this.hudThrottle > 0.1) {
        this.hudThrottle = 0;
        this.emitHud();
      }
    }

    this.renderer.render(this.scene, this.camera);
    if (this.glbAssetsReady && !this.modelReady) {
      this.modelReady = true;
      this.loadingProgress = 1;
      this.emitHud();
    }
    if (this.isSoftwareGl) {
      this.afterDraw(this.tick);
    } else {
      this.frameId = requestAnimationFrame(this.tick);
    }
  };

  private startAbsorption(spec: LivingCellSpecimen): void {
    this.absorbingState = {
      active: true,
      phase: 'opening',
      specimen: spec,
      timer: 0,
      progress: 0,
      mouthOpen: 0,
      tongueExt: 0,
    };
    this.audio.playAbsorptionStart('bioluminescent');
    this.emitHud();
  }

  private updateAbsorption(dt: number): void {
    const st = this.absorbingState;
    if (!st.active || !st.specimen) {
      st.mouthOpen = THREE.MathUtils.damp(st.mouthOpen, 0, 8, dt);
      st.tongueExt = THREE.MathUtils.damp(st.tongueExt, 0, 10, dt);
      this.absorbParticles.visible = false;
      return;
    }

    st.timer += dt;
    const target = st.specimen.position;
    const desiredYaw = Math.atan2(target.x - this.physics.position.x, target.z - this.physics.position.z);
    let diff = desiredYaw - this.physics.yaw.value;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    this.physics.yaw.value += diff * Math.min(1, dt * 8);

    this.oralis.mouthRingGroup.getWorldPosition(this._mouthWorld);

    if (st.phase === 'opening') {
      st.mouthOpen = THREE.MathUtils.damp(st.mouthOpen, 1, 9, dt);
      st.tongueExt = THREE.MathUtils.damp(st.tongueExt, 1, 9, dt);
      st.progress = Math.min(0.3, (st.timer / 0.45) * 0.3);
      if (st.timer >= 0.45) {
        st.phase = 'dissolving';
        st.timer = 0;
        (this.absorbParticles.material as THREE.MeshBasicMaterial).color.set(st.specimen.accentColor);
        this.absorbParticles.visible = true;
        for (let i = 0; i < this.absorbParticleData.length; i++) {
          const p = this.absorbParticleData[i];
          p.active = true;
          p.progress = -(i / this.absorbParticleData.length) * 0.85;
          p.speed = 1.15 + Math.random() * 0.45;
          p.startPos.set(
            target.x + (Math.random() - 0.5) * 0.7,
            target.y + 0.35 + Math.random() * 0.5,
            target.z + (Math.random() - 0.5) * 0.7
          );
          p.arc.set((Math.random() - 0.5) * 0.9, 1.0 + Math.random() * 0.8, (Math.random() - 0.5) * 0.9);
        }
      }
    } else if (st.phase === 'dissolving') {
      st.mouthOpen = 1;
      st.tongueExt = 0.88 + Math.sin(st.timer * 18) * 0.1;
      const t = Math.min(1, st.timer / 0.95);
      st.progress = 0.3 + t * 0.55;
      if (st.specimen.kind !== 'dna_helix' && st.specimen.kind !== 'ribosome') {
        st.specimen.mesh.scale.setScalar(Math.max(0.05, 1 - t));
      }
      if (t >= 1) {
        st.phase = 'closing';
        st.timer = 0;
        this.audio.playAbsorptionComplete('bioluminescent');
      }
    } else if (st.phase === 'closing') {
      st.mouthOpen = THREE.MathUtils.damp(st.mouthOpen, 0, 8, dt);
      st.tongueExt = THREE.MathUtils.damp(st.tongueExt, 0, 11, dt);
      st.progress = 0.85 + Math.min(0.15, (st.timer / 0.35) * 0.15);
      if (st.timer >= 0.35) {
        const finished = st.specimen;
        st.active = false;
        st.phase = 'idle';
        st.specimen = null;
        st.progress = 0;
        this.absorbParticles.visible = false;
        this.handleSpecimenCollected(finished);
      }
    }

    if (this.absorbParticles.visible) {
      for (let i = 0; i < this.absorbParticleData.length; i++) {
        const p = this.absorbParticleData[i];
        if (!p.active) {
          this.sporeDummy.scale.setScalar(0.0001);
          this.sporeDummy.updateMatrix();
          this.absorbParticles.setMatrixAt(i, this.sporeDummy.matrix);
          continue;
        }
        p.progress += dt * p.speed;
        if (p.progress < 0 || p.progress >= 1) {
          if (p.progress >= 1) p.active = false;
          this.sporeDummy.scale.setScalar(0.0001);
          this.sporeDummy.updateMatrix();
          this.absorbParticles.setMatrixAt(i, this.sporeDummy.matrix);
          continue;
        }
        const u = p.progress;
        const inv = 1 - u;
        const arch = Math.sin(u * Math.PI);
        this._pVec.set(
          p.startPos.x * inv + this._mouthWorld.x * u + p.arc.x * arch,
          p.startPos.y * inv + this._mouthWorld.y * u + p.arc.y * arch,
          p.startPos.z * inv + this._mouthWorld.z * u + p.arc.z * arch
        );
        this.sporeDummy.position.copy(this._pVec);
        this.sporeDummy.scale.setScalar(1 - u * 0.45);
        this.sporeDummy.updateMatrix();
        this.absorbParticles.setMatrixAt(i, this.sporeDummy.matrix);
      }
      this.absorbParticles.instanceMatrix.needsUpdate = true;
    }
  }

  private handleSpecimenCollected(spec: LivingCellSpecimen): void {
    spec.collected = true;
    if (spec.kind !== 'dna_helix' && spec.kind !== 'ribosome') {
      spec.mesh.visible = false;
    }
    if (!this.saveData.collectedIds.includes(spec.id)) {
      this.saveData.collectedIds.push(spec.id);
    }
    this.saveData.bioEnergy = 100;
    this.happyExprTimer = 2.6;
    this.oralis.triggerReaction('Happy reaction', true);
    this.shakeIntensity = 0.08;

    if (spec.kind === 'dna_helix') this.saveData.dnaInspected = true;
    if (spec.kind === 'ribosome') this.saveData.ribosomeInspected = true;

    // Ability unlocks!
    if (spec.grantsAbility === 'replication' || spec.grantsAbility === 'viral_rewrite' || spec.grantsAbility === 'wallbreak') {
      this.unlockAbility(spec.grantsAbility, spec.name);
    } else if (spec.grantsAbility === 'morphogenesis') {
      if (this.saveData.dnaInspected && this.saveData.ribosomeInspected) {
        this.unlockAbility('morphogenesis', 'DNA Double Helix + Ribosome');
      } else {
        const missing = this.saveData.dnaInspected
          ? 'Ribosome Translation Unit'
          : 'Nucleus 3D DNA Double Helix';
        this.recentDiscovery = {
          title: spec.name,
          subtitle: 'Genetic Sequence Encoded (1/2)',
          detail: `Locate and inspect the ${missing} inside Area D to unlock Morphogenesis.`,
          accentColor: spec.accentColor,
        };
        this.recentDiscoveryTimer = 5.5;
      }
    } else if (spec.kind === 'mitosis_core') {
      // Stage 0 Growth Chamber Evolution Finale!
      this.saveData.finaleCompleted = true;
      this.mitosisHaloMesh.visible = true;
      this.phase = 'finale';
      this.recentDiscovery = {
        title: 'Stage 0 Complete · Cellular Mitosis',
        subtitle: 'Growth Chamber Mastery',
        detail:
          'Little Cup has mastered Replication, Viral Rewrite, Morphogenesis, and Wallbreak to begin his next evolutionary stage.',
        accentColor: '#ffb8ec',
      };
      this.recentDiscoveryTimer = 10;
    } else {
      this.recentDiscovery = {
        title: spec.name,
        subtitle: 'Cellular Specimen Assimilated',
        detail: 'Biological energy replenished and microscopic record logged.',
        accentColor: spec.accentColor,
      };
      this.recentDiscoveryTimer = 4.2;
    }

    this.syncEvolutionProxy();
    this.persistSave();
    this.emitHud();
  }

  private unlockAbility(id: LivingCellAbilityId, sourceName: string): void {
    const info = LIVING_CELL_ABILITY_INFO[id];
    if (!this.saveData.unlockedAbilities.includes(id)) {
      this.saveData.unlockedAbilities.push(id);
    }
    this.recentDiscovery = {
      title: info.name,
      subtitle: `Unlocked from ${sourceName}`,
      detail: info.usage,
      accentColor: info.color,
    };
    this.recentDiscoveryTimer = 6.5;
  }

  private executeViralRewrite(): void {
    if (!this.saveData.unlockedAbilities.includes('viral_rewrite')) {
      this.showToast('Absorb a Spiked Viral Vector in Area C to unlock Viral Rewrite.');
      return;
    }
    const found = this.findNearestRewriteable();
    if (!found) {
      this.showToast('Move close to a glowing magenta membrane, bridge, cushion, or pump to rewrite it.');
      return;
    }
    const obj = found.obj;
    const nextState = obj.state === obj.allowedStates[0] ? obj.allowedStates[1] : obj.allowedStates[0];
    obj.state = nextState;
    obj.onStateChanged(nextState);
    this.saveData.rewrittenStates[obj.id] = nextState;

    this.spawnPulse(obj.position, '#e67ad4');
    this.oralis.triggerReaction('Roar', true);
    this.audio.playAbsorptionComplete('flexible');
    this.showToast(`${obj.name} rewritten -> ${nextState.toUpperCase()}`);
    this.persistSave();
    this.emitHud();
  }

  private executeWallbreak(): void {
    if (!this.saveData.unlockedAbilities.includes('wallbreak')) {
      this.showToast('Absorb the Lytic Enzyme Microbe in Area E/F to unlock Wallbreak.');
      return;
    }
    const found = this.findNearestWallbreak();
    if (!found) {
      this.showToast('Approach the scarred amber Cell Wall matrix in Area F to trigger Wallbreak.');
      return;
    }
    const wb = found.wb;
    wb.broken = true;
    wb.integrity = 0;
    wb.mesh.visible = false;
    const wallCol = this.terrain.walls.find((w) => w.id === wb.wallColliderId);
    if (wallCol) wallCol.active = false;

    if (!this.saveData.brokenWalls.includes(wb.id)) {
      this.saveData.brokenWalls.push(wb.id);
    }
    this.spawnPulse(wb.position, '#f2b166');
    this.shakeIntensity = 0.22;
    this.oralis.triggerReaction('Roar', true);
    this.audio.playAbsorptionComplete('mineral');
    this.showToast('Cell Wall breached! Energize the inner Membrane Transport Channel.');
    this.persistSave();
    this.emitHud();
  }

  private updateSpores(elapsed: number): void {
    for (let i = 0; i < this.sporeStates.length; i++) {
      const s = this.sporeStates[i];
      this.sporeDummy.position.set(
        s.x + Math.cos(elapsed * 0.35 * s.speed + s.phase) * 0.65,
        s.y + Math.sin(elapsed * s.speed + s.phase) * 0.45,
        s.z + Math.sin(elapsed * 0.28 * s.speed + s.phase) * 0.65
      );
      this.sporeDummy.scale.setScalar(s.scale * (0.85 + Math.sin(elapsed * 2 + s.phase) * 0.15));
      this.sporeDummy.updateMatrix();
      this.sporeInst.setMatrixAt(i, this.sporeDummy.matrix);
    }
    this.sporeInst.instanceMatrix.needsUpdate = true;
  }

  private updateCamera(dt: number, elapsed: number): void {
    if (this.phase === 'finale') {
      const a = elapsed * 0.55;
      this._camDesired.set(
        this.physics.position.x + Math.cos(a) * 5.2,
        this.physics.position.y + 3.2,
        this.physics.position.z + Math.sin(a) * 5.2
      );
      this._camTarget.set(this.physics.position.x, this.physics.position.y + 0.7, this.physics.position.z);
    } else if (this.overviewCamera) {
      // True 3D elevated overview across the full Living Cell layout
      this._camDesired.set(
        this.physics.position.x * 0.35,
        54,
        this.physics.position.z * 0.35 + 34
      );
      this._camTarget.set(this.physics.position.x * 0.65, 1.5, this.physics.position.z * 0.65);
    } else {
      const dist = this.absorbingState.active ? 3.5 : 5.3;
      this._camTarget.set(
        this.physics.position.x,
        this.physics.position.y + (this.saveData.activeForm === 'compact' ? 0.42 : 0.72),
        this.physics.position.z
      );
      const horiz = Math.cos(this.camPitch) * dist;
      const vert = Math.sin(this.camPitch) * dist;
      const rawX = this._camTarget.x - Math.sin(this.camYaw) * horiz;
      const rawZ = this._camTarget.z - Math.cos(this.camYaw) * horiz;
      const rawY = this._camTarget.y + vert;
      const minY = Math.max(livingCellHeightAt(rawX, rawZ), LIVING_CELL_WATER_LEVEL - 2.6) + 0.45;
      this._camDesired.set(rawX, Math.max(rawY, minY), rawZ);
    }

    const lambda = this.overviewCamera ? 5.5 : 11;
    this.camCurrentPos.x = THREE.MathUtils.damp(this.camCurrentPos.x, this._camDesired.x, lambda, dt);
    this.camCurrentPos.y = THREE.MathUtils.damp(this.camCurrentPos.y, this._camDesired.y, lambda, dt);
    this.camCurrentPos.z = THREE.MathUtils.damp(this.camCurrentPos.z, this._camDesired.z, lambda, dt);

    this.camLookAt.x = THREE.MathUtils.damp(this.camLookAt.x, this._camTarget.x, lambda, dt);
    this.camLookAt.y = THREE.MathUtils.damp(this.camLookAt.y, this._camTarget.y, lambda, dt);
    this.camLookAt.z = THREE.MathUtils.damp(this.camLookAt.z, this._camTarget.z, lambda, dt);

    this.camera.position.copy(this.camCurrentPos);
    if (this.shakeIntensity > 0.001) {
      this.camera.position.x += (Math.random() - 0.5) * this.shakeIntensity;
      this.camera.position.y += (Math.random() - 0.5) * this.shakeIntensity * 0.7;
      this.shakeIntensity = THREE.MathUtils.damp(this.shakeIntensity, 0, 12, dt);
    }
    this.camera.lookAt(this.camLookAt);
  }

  private computeContextPrompt(): LivingCellPromptInfo | null {
    const spec = this.findNearestSpecimen();
    if (spec) {
      return {
        kind: spec.spec.kind === 'mitosis_core' ? 'finale' : 'absorb',
        title: spec.spec.name,
        subtitle: spec.spec.hintText,
        accentColor: spec.spec.accentColor,
      };
    }
    const wb = this.findNearestWallbreak();
    if (wb) {
      return {
        kind: 'wallbreak',
        title: wb.wb.name,
        subtitle: this.saveData.unlockedAbilities.includes('wallbreak')
          ? 'Tap Wallbreak (G) to digest the degraded Cell Wall.'
          : 'Requires Ability 04: Wallbreak (find Enzyme Microbe in Area E/F).',
        accentColor: '#f2b166',
      };
    }
    const rw = this.findNearestRewriteable();
    if (rw) {
      return {
        kind: 'rewrite',
        title: `${rw.obj.name} (${rw.obj.state})`,
        subtitle: this.saveData.unlockedAbilities.includes('viral_rewrite')
          ? `${rw.obj.description} Tap Rewrite (F).`
          : 'Requires Ability 02: Viral Rewrite (Area C).',
        accentColor: '#e67ad4',
      };
    }
    // Check nearby membrane channel pore
    if (
      Math.hypot(this.physics.position.x - 43.65, this.physics.position.z + 35) < 4.5
    ) {
      const open = this.biology.channelDoorOpen();
      return {
        kind: 'channel',
        title: 'Cell Membrane Transport Protein Channel',
        subtitle: open
          ? 'Channel Energized! Shift to Compact Form (2) to glide through.'
          : 'Activate the Channel Pump (Rewrite) + hold BOTH Area F plates (Replication).',
        accentColor: '#6ce3ef',
      };
    }
    return null;
  }

  private computeObjectiveHint(): string {
    if (this.toastMessage) return this.toastMessage;
    const ab = this.saveData.unlockedAbilities;
    if (!ab.includes('replication')) {
      return 'Explore Area A & B to discover the Dividing Organism and unlock Replication.';
    }
    if (!ab.includes('viral_rewrite')) {
      return 'Cross the central ridge into Area C (Viral Garden) to absorb a Viral Vector.';
    }
    if (!ab.includes('morphogenesis')) {
      const count = (this.saveData.dnaInspected ? 1 : 0) + (this.saveData.ribosomeInspected ? 1 : 0);
      return `Explore Area D (Cell Interior) to inspect the DNA Helix & Ribosomes (${count}/2).`;
    }
    if (!ab.includes('wallbreak')) {
      return 'Visit the Eastern Cyan Pool & Enzyme Grotto (Area E/F) for Wallbreak.';
    }
    if (!this.saveData.brokenWalls.includes('wb_outer_wall')) {
      return 'Use Wallbreak on the degraded amber Cell Wall barrier in Area F.';
    }
    if (!this.biology.channelDoorOpen()) {
      return 'Use Viral Rewrite on the Channel Pump and Replication on both Area F plates.';
    }
    if (!this.saveData.finaleCompleted) {
      return 'Shift to Compact Form, enter the Transport Protein Channel, and absorb the Growth Core!';
    }
    return 'Stage 0 Complete — Explore freely across all 6 chambers & pools of The Living Cell.';
  }

  private persistSave(): void {
    this.saveData.playerPosition = [
      Number(this.physics.position.x.toFixed(2)),
      Number(this.physics.position.y.toFixed(2)),
      Number(this.physics.position.z.toFixed(2)),
    ];
    this.saveData.playerYaw = Number(this.physics.yaw.value.toFixed(3));
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(this.saveData));
    } catch {
      // Ignore quota
    }
  }

  private emitHud(): void {
    const zone = getLivingCellZoneAt(this.physics.position.x, this.physics.position.z);
    const report = this.oralis.getRigReport();
    const crawling =
      this.touchCrawl ||
      this.heldKeys.has('ControlLeft') ||
      this.heldKeys.has('KeyV');

    this.onHudUpdate({
      phase: this.phase,
      areaId: zone.id,
      areaName: zone.name,
      unlockedAbilities: [...this.saveData.unlockedAbilities],
      activeForm: this.saveData.activeForm,
      bioEnergy: Math.round(this.saveData.bioEnergy),
      activeClones: this.clones.length,
      maxClones: this.maxClones,
      collectedCount: this.saveData.collectedIds.length,
      totalCollectibles: this.biology.specimens.length,
      dnaDiscovered: this.saveData.dnaInspected,
      ribosomeDiscovered: this.saveData.ribosomeInspected,
      overviewCamera: this.overviewCamera,
      inWater: this.physics.inWater,
      underwaterDepth: this.physics.underwaterDepth,
      isClimbing: this.physics.isClimbing,
      isCrawling: crawling,
      currentAnimation: this.oralis.getCurrentAnimation(),
      expression: this.happyExprTimer > 0 ? 'happy' : this.absorbingState.active ? 'focused' : 'curious',
      quality: this.quality,
      isMuted: this.audio.isMuted(),
      modelReady: this.modelReady,
      loadingProgress: this.loadingProgress,
      modelLoadError: this.modelLoadError,
      rigInfo: report
        ? {
            boneCount: report.boneCount,
            vertexCount: report.vertexCount,
            triangleCount: report.triangleCount,
            fixedBonesCount: report.fixedBones.length,
            animationCount: 18,
          }
        : null,
      contextPrompt: this.computeContextPrompt(),
      recentDiscovery: this.recentDiscovery,
      absorbing: {
        active: this.absorbingState.active,
        targetName: this.absorbingState.specimen?.name ?? null,
        progress: this.absorbingState.progress,
      },
      objectiveHint: this.computeObjectiveHint(),
      cellWallBreached: this.saveData.brokenWalls.includes('wb_outer_wall'),
      channelEnergized: this.biology.channelDoorOpen(),
      finaleCompleted: this.saveData.finaleCompleted,
    });
  }

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);
    window.removeEventListener('resize', this.handleResize);
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    window.removeEventListener('blur', this.handleBlur);

    this.persistSave();
    this.recallClones();
    this.audio.dispose();
    this.oralis.dispose();
    this.terrain.dispose();
    this.biology.dispose();
    this.sporeInst.geometry.dispose();
    (this.sporeInst.material as THREE.Material).dispose();
    this.pulseRingMesh.geometry.dispose();
    (this.pulseRingMesh.material as THREE.Material).dispose();
    this.mitosisHaloMesh.geometry.dispose();
    (this.mitosisHaloMesh.material as THREE.Material).dispose();
    this.absorbParticles.geometry.dispose();
    (this.absorbParticles.material as THREE.Material).dispose();
    this.materials.dispose();
    this.textures.dispose();
    this.envRT.dispose();
    this.renderer.forceContextLoss();
    this.renderer.dispose();

    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
