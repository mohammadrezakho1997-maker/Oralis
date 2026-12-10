import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { applySpecimenAbsorption, getProgressionHint, syncOralisStatusEffects } from './abilitySystem';
import { BiologicalAudioSystem } from './audio';
import { createAbsorptionSystem } from './absorptionSystem';
import { ThirdPersonCameraController } from './cameraController';
import { OralisCharacterController } from './characterController';
import {
  createMicroscopicEnvironment,
  groundHeightAt,
  MicroscopicEnvironment,
} from './environment';
import { OralisAnimName } from './littleCupAnimations';
import { createMaterialLibrary } from './materials';
import { createOralisRig } from './oralisModel';
import { clearSaveData, loadSaveData, writeSaveData } from './saveSystem';
import { createProceduralTextures } from './textures';
import { GamePhase, GraphicsQuality, HUDState, OralisExpression, SaveData } from './types';
import { createSparkSplatWorld, SparkSplatWorldHandle } from './world/sparkSplatWorld';
import {
  ChamberPrototypeEnvironment,
  ChamberPrototypeStats,
  createChamberPrototypeEnvironment,
} from './world/chamberPrototype';

export type OralisEngineWorldMode = 'classic' | 'spz-world' | 'oralis-v2';

export interface OralisGameEngineOptions {
  worldMode?: OralisEngineWorldMode;
}

function createSpzStage1EnvStub(): MicroscopicEnvironment {
  const group = new THREE.Group();
  return {
    group,
    specimens: [],
    colliders: [],
    waterLevel: -99,
    worldRadius: 15.5,
    isWaterAt: () => false,
    isBioMatAt: () => false,
    getZoneAt: () => ({ name: 'Oralis World · 3D Splat', inDarkZone: false }),
    update: () => {},
    dispose: () => {},
  };
}

function detectSoftwareWebGL(): boolean {
  const gl = document.createElement('canvas').getContext('webgl2');
  if (!gl) return true;
  const ext = gl.getExtension('WEBGL_debug_renderer_info');
  const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
  const gpu = String(gl.getParameter(param));
  gl.getExtension('WEBGL_lose_context')?.loseContext();
  return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
}

export class OralisGameEngine {
  private container: HTMLElement;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private isSoftwareGl: boolean;
  private envRT: THREE.WebGLRenderTarget;
  private worldMode: OralisEngineWorldMode;

  private textures: ReturnType<typeof createProceduralTextures>;
  private materials: ReturnType<typeof createMaterialLibrary>;
  private oralis: ReturnType<typeof createOralisRig>;
  private env: MicroscopicEnvironment;
  private prototypeEnv: ChamberPrototypeEnvironment | null = null;
  private sparkWorld: SparkSplatWorldHandle | null = null;
  private spzShadowCatcher: THREE.Mesh | null = null;

  private absorption: ReturnType<typeof createAbsorptionSystem>;
  private cameraCtrl = new ThirdPersonCameraController();
  private charCtrl = new OralisCharacterController();
  public audio = new BiologicalAudioSystem();

  private keyLight: THREE.DirectionalLight;
  private hemiLight: THREE.HemisphereLight;
  private rimLight: THREE.DirectionalLight;

  private saveData: SaveData;
  private phase: GamePhase = 'title';
  private quality: GraphicsQuality = 'auto';
  private customModelLoaded = false;
  private glbReady = false;
  private worldEnvReady = true;
  private glbFrac = 0;
  private worldEnvFrac = 1;
  private glbAssetsReady = false;
  private postReadyFrames = 0;
  private modelReady = false;
  private loadingProgress = 0;
  private modelLoadError: string | null = null;
  private recentDiscovery: HUDState['recentDiscovery'] = null;
  private recentDiscoveryTimer = 0;
  private happyExprTimer = 0;

  // Input state (held vs edge-triggered)
  private heldKeys = new Set<string>();
  private touchMoveX = 0;
  private touchMoveY = 0;
  private touchSprint = false;
  private touchCrawl = false;
  private jumpQueued = false;
  private absorbQueued = false;

  private frameId = 0;
  private clock = new THREE.Clock();
  private hudThrottle = 0;
  private saveThrottle = 0;
  private onHudUpdate: (hud: HUDState) => void;
  private disposed = false;

  private readonly getGroundHeight = (x: number, z: number): number =>
    this.worldMode === 'spz-world'
      ? 0
      : this.worldMode === 'oralis-v2' && this.prototypeEnv
      ? this.prototypeEnv.getGroundHeight(x, z)
      : groundHeightAt(x, z);

  constructor(
    container: HTMLElement,
    onHudUpdate: (hud: HUDState) => void,
    options?: OralisGameEngineOptions
  ) {
    this.container = container;
    this.onHudUpdate = onHudUpdate;
    this.worldMode = options?.worldMode ?? 'classic';
    const isSpzWorld = this.worldMode === 'spz-world';
    const isOralisV2 = this.worldMode === 'oralis-v2';

    this.isSoftwareGl = detectSoftwareWebGL();
    this.saveData = loadSaveData();

    // 1. Renderer setup: Spark recommends antialias:false for Gaussian Splat rendering
    this.renderer = new THREE.WebGLRenderer({
      antialias: !isSpzWorld && !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.setPixelRatio(
      this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2)
    );
    this.renderer.setSize(container.clientWidth || window.innerWidth, container.clientHeight || window.innerHeight);
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(this.renderer.domElement);

    // 2. Scene, Horizon-Matched Fog & Camera
    this.scene = new THREE.Scene();
    const skyColor = new THREE.Color(isOralisV2 ? '#1a1117' : '#13222b');
    this.scene.background = skyColor;
    if (!isSpzWorld) {
      this.scene.fog = new THREE.FogExp2(skyColor.getHex(), isOralisV2 ? 0.024 : 0.022);
    }

    const aspect = (container.clientWidth || window.innerWidth) / Math.max(1, container.clientHeight || window.innerHeight);
    this.camera = new THREE.PerspectiveCamera(56, aspect, 0.1, isSpzWorld ? 220 : 140);

    // 3. Mandatory Studio Environment Reflection (RoomEnvironment)
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.envRT = pmrem.fromScene(new RoomEnvironment(), 0.04);
    this.scene.environment = this.envRT.texture;
    pmrem.dispose();

    // 4. 3-Point Warm/Cool Biological Lighting Rig
    this.hemiLight = new THREE.HemisphereLight(
      isOralisV2 ? 0xd9a8bc : 0x88bfd6,
      isOralisV2 ? 0x45242d : 0x3b2c22,
      isOralisV2 ? 0.85 : 0.72
    );
    this.scene.add(this.hemiLight);

    this.keyLight = new THREE.DirectionalLight(0xffe7c2, 1.85);
    this.keyLight.position.set(16, 26, 14);
    this.keyLight.castShadow = !this.isSoftwareGl;
    this.keyLight.shadow.mapSize.set(1024, 1024);
    const d = 22;
    this.keyLight.shadow.camera.left = -d;
    this.keyLight.shadow.camera.right = d;
    this.keyLight.shadow.camera.top = d;
    this.keyLight.shadow.camera.bottom = -d;
    this.keyLight.shadow.camera.near = 1;
    this.keyLight.shadow.camera.far = 70;
    this.keyLight.shadow.bias = -0.0005;
    this.keyLight.shadow.normalBias = 0.02;
    this.scene.add(this.keyLight);
    this.scene.add(this.keyLight.target);

    this.rimLight = new THREE.DirectionalLight(0x6eb8d4, isOralisV2 ? 0.92 : 0.75);
    this.rimLight.position.set(-18, 12, -20);
    this.scene.add(this.rimLight);

    // 5. Procedural Textures, PBR Materials, Oralis Rig, World & Absorption System
    this.textures = createProceduralTextures(this.renderer.capabilities.getMaxAnisotropy());
    this.materials = createMaterialLibrary(this.textures, this.isSoftwareGl);
    this.oralis = createOralisRig(this.materials, this.textures);
    this.scene.add(this.oralis.root);
    this.absorption = createAbsorptionSystem(this.scene, this.textures.sporeSpriteMap);

    if (isSpzWorld) {
      this.env = createSpzStage1EnvStub();
      this.worldEnvReady = false;
      this.worldEnvFrac = 0;
      this.sparkWorld = createSparkSplatWorld({
        renderer: this.renderer,
        isSoftwareGl: this.isSoftwareGl,
        onProgress: (fraction) => {
          if (this.disposed) return;
          this.worldEnvFrac = fraction;
          this.syncCombinedLoadingProgress();
        },
      });
      this.scene.add(this.sparkWorld.sparkRenderer);
      this.scene.add(this.sparkWorld.root);

      const catcherGeo = new THREE.PlaneGeometry(42, 42);
      catcherGeo.rotateX(-Math.PI / 2);
      const catcherMat = new THREE.ShadowMaterial({ opacity: 0.34 });
      this.spzShadowCatcher = new THREE.Mesh(catcherGeo, catcherMat);
      this.spzShadowCatcher.position.y = 0.004;
      this.spzShadowCatcher.receiveShadow = true;
      this.scene.add(this.spzShadowCatcher);

      this.sparkWorld.ready
        .then(() => {
          if (this.disposed) return;
          this.worldEnvReady = true;
          this.worldEnvFrac = 1;
          this.syncCombinedLoadingProgress();
          this.checkAssetsReady();
        })
        .catch((err) => {
          if (this.disposed) return;
          console.error('[Oralis] SPZ world load error:', err);
          this.modelLoadError =
            err instanceof Error ? err.message : 'Failed to load Gaussian Splat (.spz) world';
          this.worldEnvReady = true;
          this.worldEnvFrac = 1;
          this.syncCombinedLoadingProgress();
          this.checkAssetsReady();
        });
    } else if (isOralisV2) {
      this.worldEnvReady = false;
      this.worldEnvFrac = 0;
      this.prototypeEnv = createChamberPrototypeEnvironment(
        this.renderer.capabilities.getMaxAnisotropy(),
        this.isSoftwareGl,
        this.saveData.absorbedIds,
        (fraction) => {
          if (this.disposed) return;
          this.worldEnvFrac = fraction;
          this.syncCombinedLoadingProgress();
        }
      );
      this.env = this.prototypeEnv;
      this.scene.add(this.prototypeEnv.group);

      this.prototypeEnv.ready
        .then(() => {
          if (this.disposed) return;
          this.charCtrl.setInitialPosition([-2.05, 0, -3.25], 1.52, this.getGroundHeight);
          this.cameraCtrl.yaw = 1.52;
          this.oralis.root.position.copy(this.charCtrl.position);
          this.oralis.root.rotation.y = this.charCtrl.yaw.value;
          this.worldEnvReady = true;
          this.worldEnvFrac = 1;
          this.syncCombinedLoadingProgress();
          this.checkAssetsReady();
        })
        .catch((err) => {
          if (this.disposed) return;
          console.error('[Oralis] Oralis World V2 prototype load error:', err);
          this.modelLoadError =
            err instanceof Error ? err.message : 'Failed to load Oralis World V2 prototype';
          this.worldEnvReady = true;
          this.worldEnvFrac = 1;
          this.syncCombinedLoadingProgress();
          this.checkAssetsReady();
        });
    } else {
      this.env = createMicroscopicEnvironment(
        this.materials,
        this.textures,
        this.saveData.absorbedIds
      );
      this.scene.add(this.env.group);
    }

    // Restore saved player state & visual evolution
    if (isSpzWorld) {
      this.charCtrl.setInitialPosition([0, 0, 8], Math.PI, this.getGroundHeight);
    } else if (isOralisV2) {
      this.charCtrl.setInitialPosition([-2.05, 0, -3.25], 1.52, this.getGroundHeight);
      this.cameraCtrl.yaw = 1.52;
    } else {
      this.charCtrl.setInitialPosition(
        this.saveData.playerPosition,
        this.saveData.playerYaw,
        this.getGroundHeight
      );
    }
    this.oralis.root.position.copy(this.charCtrl.position);
    this.oralis.root.rotation.y = this.charCtrl.yaw.value;
    syncOralisStatusEffects(this.oralis, this.saveData.evolution);

    this.applyQualitySettings();
    this.bindEvents();
    this.emitHud();
    this.startPrimaryGLBLoad();
    this.tick();
  }

  private lastProgressEmit = 0;

  private syncCombinedLoadingProgress(): void {
    const combined =
      this.worldMode === 'classic'
        ? this.glbFrac
        : this.glbFrac * 0.4 + this.worldEnvFrac * 0.6;
    this.loadingProgress = Math.min(0.99, combined);
    const now = performance.now();
    if (now - this.lastProgressEmit > 80 || combined >= 0.96) {
      this.lastProgressEmit = now;
      this.emitHud();
    }
  }

  private checkAssetsReady(): void {
    if (!this.glbReady || !this.worldEnvReady || this.glbAssetsReady || this.disposed) return;
    this.glbAssetsReady = true;
    this.loadingProgress = 0.99;
    this.oralis.setQualityTier(this.quality, this.isSoftwareGl);
    syncOralisStatusEffects(this.oralis, this.saveData.evolution);
    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }
    this.emitHud();
  }

  private startPrimaryGLBLoad(): void {
    this.oralis
      .loadPrimaryLittleCupGLB((fraction) => {
        if (this.disposed) return;
        this.glbFrac = fraction;
        this.syncCombinedLoadingProgress();
      })
      .then(() => {
        if (this.disposed) return;
        this.glbReady = true;
        this.glbFrac = 1;
        this.syncCombinedLoadingProgress();
        this.checkAssetsReady();
      })
      .catch((err) => {
        if (this.disposed) return;
        this.modelLoadError = err instanceof Error ? err.message : 'Failed to load /models/little-cup-rigged.glb';
        this.glbReady = true;
        this.glbFrac = 1;
        this.syncCombinedLoadingProgress();
        this.checkAssetsReady();
      });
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
    if (e.code === 'Space') this.jumpQueued = true;
    if (e.code === 'KeyE' || e.code === 'KeyF') this.absorbQueued = true;
    if (this.phase === 'playing') {
      if (e.code === 'KeyR') this.triggerEmote('Roar');
      if (e.code === 'KeyH') this.triggerEmote('Happy reaction');
      if (e.code === 'KeyL') this.triggerEmote('Look around');
    }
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

  public rotateCamera(deltaX: number, deltaY: number): void {
    this.audio.unlock();
    this.cameraCtrl.rotateBy(deltaX * 0.0055, deltaY * 0.0045);
  }

  public triggerJump(): void {
    this.audio.unlock();
    this.jumpQueued = true;
  }

  public triggerAbsorb(): void {
    this.audio.unlock();
    this.absorbQueued = true;
  }

  public setPhase(phase: GamePhase): void {
    this.audio.unlock();
    const prev = this.phase;
    this.phase = phase;
    if (prev === 'title' && phase === 'playing') {
      this.cameraCtrl.snapToGameplay(
        this.camera,
        this.charCtrl.position,
        this.getGroundHeight,
        this.prototypeEnv?.getBounds()
      );
      this.renderer.render(this.scene, this.camera);
    }
    this.emitHud();
  }

  public toggleMute(): void {
    this.audio.unlock();
    this.audio.toggleMute();
    this.emitHud();
  }

  public triggerEmote(name: OralisAnimName): void {
    this.audio.unlock();
    this.oralis.triggerReaction(name, true);
    this.emitHud();
  }

  public setQuality(quality: GraphicsQuality): void {
    this.quality = quality;
    this.applyQualitySettings();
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
      // Balanced mobile auto cap for smooth 60fps Android performance
      this.renderer.setPixelRatio(Math.min(maxDpr, isMobile ? 1.35 : 1.65));
      this.renderer.shadowMap.enabled = true;
    }
  }

  public async importCustomGLB(file: File): Promise<void> {
    await this.oralis.loadCustomGLB(file);
    this.customModelLoaded = true;
    syncOralisStatusEffects(this.oralis, this.saveData.evolution);
    this.emitHud();
  }

  public restoreProceduralOralis(): void {
    this.oralis.restoreProceduralMesh();
    this.customModelLoaded = false;
    syncOralisStatusEffects(this.oralis, this.saveData.evolution);
    this.emitHud();
  }

  public getPrototypeStats(): ChamberPrototypeStats | null {
    return this.prototypeEnv ? this.prototypeEnv.getStats() : null;
  }

  public resetProgress(): void {
    if (this.worldMode === 'spz-world') {
      this.charCtrl.setInitialPosition([0, 0, 8], Math.PI, this.getGroundHeight);
      this.oralis.root.position.copy(this.charCtrl.position);
      this.oralis.root.rotation.y = this.charCtrl.yaw.value;
      this.recentDiscovery = null;
      this.emitHud();
      return;
    }
    if (this.worldMode === 'oralis-v2') {
      this.charCtrl.setInitialPosition([-2.05, 0, -3.25], 1.52, this.getGroundHeight);
      this.cameraCtrl.yaw = 1.52;
      this.oralis.root.position.copy(this.charCtrl.position);
      this.oralis.root.rotation.y = this.charCtrl.yaw.value;
      for (const s of this.env.specimens) {
        s.absorbed = false;
        s.dissolveProgress = 0;
        s.meshGroup.visible = true;
        s.meshGroup.scale.setScalar(1);
      }
      this.recentDiscovery = null;
      this.emitHud();
      return;
    }
    this.saveData = clearSaveData();
    this.charCtrl.setInitialPosition(
      this.saveData.playerPosition,
      this.saveData.playerYaw,
      this.getGroundHeight
    );
    this.oralis.root.position.copy(this.charCtrl.position);
    this.oralis.root.rotation.y = this.charCtrl.yaw.value;
    for (const s of this.env.specimens) {
      s.absorbed = false;
      s.dissolveProgress = 0;
      s.meshGroup.visible = true;
      s.meshGroup.scale.setScalar(1);
    }
    this.recentDiscovery = null;
    syncOralisStatusEffects(this.oralis, this.saveData.evolution);
    this.emitHud();
  }

  private buildMovementInput(): {
    moveX: number;
    moveY: number;
    sprint: boolean;
    crawl: boolean;
    jumpPressed: boolean;
  } {
    let kx = 0;
    let ky = 0;
    if (this.heldKeys.has('KeyW') || this.heldKeys.has('ArrowUp')) ky += 1;
    if (this.heldKeys.has('KeyS') || this.heldKeys.has('ArrowDown')) ky -= 1;
    if (this.heldKeys.has('KeyD') || this.heldKeys.has('ArrowRight')) kx += 1;
    if (this.heldKeys.has('KeyA') || this.heldKeys.has('ArrowLeft')) kx -= 1;

    if (this.heldKeys.has('KeyQ')) this.cameraCtrl.rotateBy(-0.032, 0);
    if (this.heldKeys.has('KeyC')) this.cameraCtrl.rotateBy(0.032, 0);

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

    if (this.phase === 'title') {
      this.env.update(dt, elapsed, this.charCtrl.position);
      this.oralis.updateAnimation({
        dt,
        elapsed,
        speed: 0,
        isGrounded: true,
        verticalVelocity: 0,
        turnRate: 0,
        isCrawling: false,
        expression: 'curious',
        mouthOpenAmount: 0.0,
        tongueExtendAmount: 0.0,
        tongueLookWorld: null,
        evolution: this.saveData.evolution,
      });
      this.cameraCtrl.updateTitlePan(
        this.camera,
        elapsed,
        this.charCtrl.position,
        this.getGroundHeight,
        this.prototypeEnv?.getBounds()
      );
    } else if (this.phase === 'playing') {
      const input = this.buildMovementInput();

      // Check absorption trigger
      if (this.absorbQueued) {
        this.absorbQueued = false;
        const nearest = this.absorption.findNearestSpecimen(
          this.charCtrl.position,
          this.env.specimens
        );
        if (nearest) {
          this.absorption.startAbsorption(nearest.specimen, this.charCtrl.position, this.audio);
        }
      }

      // Update character physics & movement
      this.charCtrl.update(
        dt,
        input,
        this.cameraCtrl.yaw,
        this.absorption.state.active,
        this.env,
        this.saveData.evolution,
        this.audio,
        () => {
          this.cameraCtrl.addShake(0.11);
          this.oralis.triggerReaction('Hit', true);
        },
        this.getGroundHeight,
        this.worldMode === 'spz-world' ? this.env.worldRadius : undefined,
        this.prototypeEnv?.getBounds()
      );

      // Update absorption state machine
      this.absorption.update(
        dt,
        this.charCtrl.position,
        this.charCtrl.yaw,
        this.oralis,
        this.audio,
        (completedSpecimen) => {
          const { updated, traitSpec } = applySpecimenAbsorption(
            this.saveData.evolution,
            completedSpecimen
          );
          this.saveData.evolution = updated;
          if (!this.saveData.absorbedIds.includes(completedSpecimen.id)) {
            this.saveData.absorbedIds.push(completedSpecimen.id);
          }
          syncOralisStatusEffects(this.oralis, this.saveData.evolution);
          this.cameraCtrl.addShake(0.08);
          this.recentDiscovery = {
            name: completedSpecimen.name,
            category: completedSpecimen.category,
            abilityName: traitSpec.abilityName,
            gameplayEffect: traitSpec.gameplayEffect,
            accentColor: traitSpec.accentColor,
          };
          this.recentDiscoveryTimer = 5.5;
          this.happyExprTimer = 2.6;
          this.oralis.triggerReaction('Happy reaction', true);
          this.persistSave();
          this.emitHud();
        }
      );

      if (this.happyExprTimer > 0) this.happyExprTimer = Math.max(0, this.happyExprTimer - dt);

      const currentExpr = this.computeCurrentExpression();
      const nearestForLook = this.absorption.findNearestSpecimen(
        this.charCtrl.position,
        this.env.specimens
      );

      // Sync Oralis transform & 18-clip animation state machine
      this.oralis.root.position.copy(this.charCtrl.position);
      this.oralis.root.rotation.y = this.charCtrl.yaw.value;
      this.oralis.updateAnimation({
        dt,
        elapsed,
        speed: this.charCtrl.currentSpeed,
        isGrounded: this.charCtrl.isGrounded,
        verticalVelocity: this.charCtrl.verticalVelocity,
        turnRate: this.charCtrl.turnRate,
        isCrawling: input.crawl,
        inWater: this.charCtrl.inWater,
        isAbsorbing: this.absorption.state.active,
        expression: currentExpr,
        mouthOpenAmount: this.absorption.mouthOpenAmount,
        tongueExtendAmount: this.absorption.tongueExtendAmount,
        tongueLookWorld:
          this.absorption.tongueLookTarget ??
          (nearestForLook ? nearestForLook.specimen.position : null),
        evolution: this.saveData.evolution,
      });

      // Keep shadow frustum centered around Oralis for crisp mobile shadows
      this.keyLight.position.set(
        this.charCtrl.position.x + 16,
        this.charCtrl.position.y + 26,
        this.charCtrl.position.z + 14
      );
      this.keyLight.target.position.copy(this.charCtrl.position);

      // Dynamic lighting atmosphere when entering the Shadowed Membrane Cavern
      const zone = this.env.getZoneAt(this.charCtrl.position.x, this.charCtrl.position.z);
      const baseKey = this.worldMode === 'oralis-v2' ? 1.24 : 1.85;
      const baseHemi = this.worldMode === 'oralis-v2' ? 0.62 : 0.72;
      const targetKeyInt = zone.inDarkZone ? 0.35 : baseKey;
      const targetHemiInt = zone.inDarkZone ? 0.25 : baseHemi;
      this.keyLight.intensity = THREE.MathUtils.damp(this.keyLight.intensity, targetKeyInt, 3.5, dt);
      this.hemiLight.intensity = THREE.MathUtils.damp(this.hemiLight.intensity, targetHemiInt, 3.5, dt);

      this.env.update(dt, elapsed, this.charCtrl.position);
      this.cameraCtrl.update(
        dt,
        this.camera,
        this.charCtrl.position,
        this.absorption.state.active,
        this.env.colliders,
        this.getGroundHeight,
        this.prototypeEnv?.getBounds()
      );

      if (this.recentDiscoveryTimer > 0) {
        this.recentDiscoveryTimer -= dt;
        if (this.recentDiscoveryTimer <= 0) {
          this.recentDiscovery = null;
          this.emitHud();
        }
      }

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
      this.postReadyFrames += 1;
      const neededFrames = this.worldMode === 'spz-world' ? 2 : 1;
      if (this.postReadyFrames >= neededFrames) {
        this.modelReady = true;
        this.loadingProgress = 1;
        this.emitHud();
      }
    }

    if (this.isSoftwareGl) {
      this.afterDraw(this.tick);
    } else {
      this.frameId = requestAnimationFrame(this.tick);
    }
  };

  private persistSave(): void {
    if (this.worldMode !== 'classic') return;
    this.saveData.playerPosition = [
      Number(this.charCtrl.position.x.toFixed(2)),
      Number(this.charCtrl.position.y.toFixed(2)),
      Number(this.charCtrl.position.z.toFixed(2)),
    ];
    this.saveData.playerYaw = Number(this.charCtrl.yaw.value.toFixed(3));
    writeSaveData(this.saveData);
  }

  private computeCurrentExpression(): OralisExpression {
    if (this.happyExprTimer > 0) return 'happy';
    if (this.absorption.state.active) return 'focused';
    if (!this.charCtrl.isGrounded && this.charCtrl.verticalVelocity > 2.2) return 'surprised';
    const nearest = this.absorption.findNearestSpecimen(
      this.charCtrl.position,
      this.env.specimens
    );
    if (nearest) return 'focused';
    return 'curious';
  }

  private emitHud(): void {
    const nearest =
      this.absorption && this.env
        ? this.absorption.findNearestSpecimen(this.charCtrl.position, this.env.specimens)
        : null;
    const zone = this.env
      ? this.env.getZoneAt(this.charCtrl.position.x, this.charCtrl.position.z)
      : { name: 'Initializing…', inDarkZone: false };
    const crawling =
      this.touchCrawl ||
      this.heldKeys.has('ControlLeft') ||
      this.heldKeys.has('KeyV');
    const report = this.oralis.getRigReport();
    this.onHudUpdate({
      phase: this.phase,
      evolution: this.saveData.evolution,
      nearestTarget: nearest
        ? {
            id: nearest.specimen.id,
            name: nearest.specimen.name,
            category: nearest.specimen.category,
            distance: nearest.distance,
            hintText: nearest.specimen.hintText,
          }
        : null,
      absorbing: { ...this.absorption.state },
      recentDiscovery: this.recentDiscovery,
      objectiveHint:
        this.worldMode === 'spz-world'
          ? 'Explore the 3D Gaussian Splat world alongside Little Cup.'
          : this.worldMode === 'oralis-v2'
          ? 'Explore the 12×12m physical chamber, pass through the 3.2m biological arch to the cyan pool, and absorb nearby organisms.'
          : getProgressionHint(this.saveData.evolution),
      currentZone: zone.name,
      isMuted: this.audio.isMuted(),
      quality: this.quality,
      inDarkZone: zone.inDarkZone,
      customModelLoaded: this.customModelLoaded,
      isCrawling: crawling,
      inWater: this.charCtrl.inWater,
      expression: this.computeCurrentExpression(),
      modelReady: this.modelReady,
      loadingProgress: this.loadingProgress,
      modelLoadError: this.modelLoadError,
      currentAnimation: this.oralis.getCurrentAnimation(),
      rigInfo: report
        ? {
            boneCount: report.boneCount,
            vertexCount: report.vertexCount,
            triangleCount: report.triangleCount,
            fixedBonesCount: report.fixedBones.length,
            animationCount: 18,
          }
        : null,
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
    this.audio.dispose();
    this.absorption.dispose();
    this.oralis.dispose();
    this.sparkWorld?.dispose();
    if (this.spzShadowCatcher) {
      this.spzShadowCatcher.geometry.dispose();
      (this.spzShadowCatcher.material as THREE.Material).dispose();
    }
    this.env.dispose();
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
