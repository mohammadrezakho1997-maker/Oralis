import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { LittleCupAnimationController } from './animationStateMachine';
import { OralisAnimName } from './littleCupAnimations';
import { inspectAndRepairLittleCupRig, RepairedLittleCupRig, RigRepairReport } from './littleCupRigRepair';
import { MaterialLibrary } from './materials';
import { ProceduralTextureSet } from './textures';
import { GraphicsQuality, OralisEvolutionState, OralisExpression } from './types';

export interface QuadLimbRig {
  shoulderPivot: THREE.Group;
  elbowPivot: THREE.Group;
  wristPivot: THREE.Group;
  side: -1 | 1;
  isFront: boolean;
}

export interface OralisRig {
  root: THREE.Group;
  bodyPivot: THREE.Group;
  headGroup: THREE.Group;
  mouthRingGroup: THREE.Group;
  mouthFolds: THREE.Mesh[];
  tonguePivot: THREE.Group;
  tongueTip: THREE.Mesh;
  leftEyePivot: THREE.Group;
  rightEyePivot: THREE.Group;
  tailSegments: THREE.Group[];
  foreLimbs: QuadLimbRig[];
  hindLimbs: QuadLimbRig[];
  mineralPlatesGroup: THREE.Group;
  organicVilliGroup: THREE.Group;
  biolumLight: THREE.PointLight;
  contactShadow: THREE.Mesh;
  customMeshRoot: THREE.Group;
  proceduralPartsRoot: THREE.Group;
  isPrimaryGLBLoaded: () => boolean;
  getCurrentAnimation: () => string;
  getRigReport: () => RigRepairReport | null;
  triggerReaction: (name: OralisAnimName, force?: boolean) => void;
  setQualityTier: (quality: GraphicsQuality, isSoftwareGl: boolean) => void;
  loadPrimaryLittleCupGLB: (onProgress?: (fraction: number) => void) => Promise<RigRepairReport>;
  updateAnimation: (params: {
    dt: number;
    elapsed: number;
    speed: number;
    isGrounded: boolean;
    verticalVelocity: number;
    turnRate: number;
    isCrawling: boolean;
    inWater?: boolean;
    isAbsorbing?: boolean;
    isClimbing?: boolean;
    morphForm?: 'normal' | 'compact' | 'adhesive' | 'strong';
    expression: OralisExpression;
    mouthOpenAmount: number;
    tongueExtendAmount: number;
    tongueLookWorld: THREE.Vector3 | null;
    evolution: OralisEvolutionState;
  }) => void;
  applyEvolutionVisuals: (evolution: OralisEvolutionState) => void;
  loadCustomGLB: (file: File) => Promise<void>;
  restoreProceduralMesh: () => void;
  dispose: () => void;
}

const EXPECTED_GLB_BYTES = 18_609_260;
const PRIMARY_GLB_URL = '/models/little-cup-rigged.glb';

/**
 * Downsamples a loaded GLB texture non-destructively onto an offscreen canvas
 * for Android/mobile GPU memory and fill-rate efficiency.
 */
function buildScaledCanvasTexture(
  sourceTex: THREE.Texture,
  targetSize: number,
  isColor: boolean,
  anisotropy: number
): THREE.Texture | null {
  const img = sourceTex.image as CanvasImageSource | { width?: number; height?: number } | undefined;
  if (!img) return null;
  const w = (img as { width?: number }).width ?? 0;
  const h = (img as { height?: number }).height ?? 0;
  if (!w || !h || (w <= targetSize && h <= targetSize)) {
    sourceTex.anisotropy = anisotropy;
    return null;
  }

  const canvas = document.createElement('canvas');
  canvas.width = targetSize;
  canvas.height = targetSize;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img as CanvasImageSource, 0, 0, targetSize, targetSize);

  const scaled = new THREE.CanvasTexture(canvas);
  scaled.flipY = sourceTex.flipY;
  scaled.wrapS = sourceTex.wrapS;
  scaled.wrapT = sourceTex.wrapT;
  scaled.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  scaled.generateMipmaps = true;
  scaled.minFilter = THREE.LinearMipmapLinearFilter;
  scaled.magFilter = THREE.LinearFilter;
  scaled.anisotropy = anisotropy;
  scaled.needsUpdate = true;
  return scaled;
}

/**
 * ORALIS MOBILE V2 Character Controller & Rig Adapter
 * - Primary character: `/models/little-cup-rigged.glb` (120,309 verts, 58 repaired joints, 18 clips)
 * - Automatic skeleton + skin-weight repair via `inspectAndRepairLittleCupRig`
 * - 18-clip animation state machine + procedural secondary motion (breathing, head tracking, tail inertia)
 * - Preserves authentic Little Cup geometry, surface textures, absorption tongue-eye, and evolution status effects
 */
export function createOralisRig(
  materials: MaterialLibrary,
  textures?: ProceduralTextureSet
): OralisRig {
  const root = new THREE.Group();
  root.name = 'OralisRoot';

  const geometriesToDispose: THREE.BufferGeometry[] = [];
  const glbMaterialsToDispose: THREE.Material[] = [];
  const glbTexturesToDispose: THREE.Texture[] = [];

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geometriesToDispose.push(g);
    return g;
  };

  // Soft ground contact shadow (always anchored cleanly to terrain contact Y=0)
  const shadowGeo = trackGeo(new THREE.PlaneGeometry(1.45, 1.75));
  shadowGeo.rotateX(-Math.PI / 2);
  const contactShadow = new THREE.Mesh(shadowGeo, materials.contactShadow);
  contactShadow.position.y = 0.025;
  contactShadow.renderOrder = 2;
  root.add(contactShadow);

  const bodyPivot = new THREE.Group();
  bodyPivot.position.y = 0.44;
  root.add(bodyPivot);

  // Fallback procedural container (strictly hidden once little-cup-rigged.glb mounts)
  const proceduralPartsRoot = new THREE.Group();
  proceduralPartsRoot.visible = false;
  bodyPivot.add(proceduralPartsRoot);

  // Primary Rigged Little Cup GLB Container (anchored at ground Y=0 on root)
  const primaryGLBRoot = new THREE.Group();
  primaryGLBRoot.name = 'LittleCupPrimaryRoot';
  root.add(primaryGLBRoot);

  const customMeshRoot = new THREE.Group();
  customMeshRoot.visible = false;
  bodyPivot.add(customMeshRoot);

  // --- Lightweight Fallback Parts (also provides anchor geometries for evolution plates & dorsal absorption tongue) ---
  const chestGeo = trackGeo(new THREE.SphereGeometry(0.24, 24, 18));
  chestGeo.scale(0.92, 0.88, 1.18);
  const chestMesh = new THREE.Mesh(chestGeo, materials.oralisSkin);
  chestMesh.position.set(0, 0.04, 0.1);
  proceduralPartsRoot.add(chestMesh);

  const headGroup = new THREE.Group();
  headGroup.position.set(0, 0.42, 0.34);
  proceduralPartsRoot.add(headGroup);

  const leftEyePivot = new THREE.Group();
  const rightEyePivot = new THREE.Group();
  headGroup.add(leftEyePivot, rightEyePivot);

  // Dorsal mouth & sensory tongue-eye (moves cleanly onto Little Cup's repaired Head bone once GLB loads!)
  const mouthRingGroup = new THREE.Group();
  mouthRingGroup.position.set(0, 0.88, 0.06);
  root.add(mouthRingGroup);

  const dorsalGlowGeo = trackGeo(new THREE.TorusGeometry(0.18, 0.022, 10, 28));
  dorsalGlowGeo.rotateX(Math.PI / 2);
  const dorsalGlowRing = new THREE.Mesh(dorsalGlowGeo, materials.oralisMouthMucosa);
  dorsalGlowRing.visible = false;
  mouthRingGroup.add(dorsalGlowRing);

  const mouthFolds: THREE.Mesh[] = [];
  const tonguePivot = new THREE.Group();
  tonguePivot.position.set(0, -0.05, 0);
  tonguePivot.visible = false;
  mouthRingGroup.add(tonguePivot);

  const tongueBaseGeo = trackGeo(new THREE.ConeGeometry(0.068, 0.24, 16));
  tongueBaseGeo.translate(0, 0.12, 0);
  const tongueBase = new THREE.Mesh(tongueBaseGeo, materials.oralisTongue);
  tonguePivot.add(tongueBase);

  const tongueTipGeo = trackGeo(new THREE.SphereGeometry(0.044, 16, 12));
  tongueTipGeo.scale(1.0, 1.35, 0.85);
  const tongueTip = new THREE.Mesh(tongueTipGeo, materials.oralisTongue);
  tongueTip.position.y = 0.21;
  tonguePivot.add(tongueTip);

  const tongueIrisGeo = trackGeo(new THREE.SphereGeometry(0.022, 12, 10));
  const tongueIris = new THREE.Mesh(tongueIrisGeo, materials.oralisEye);
  tongueIris.position.set(0, 0.22, 0.028);
  tonguePivot.add(tongueIris);

  const foreLimbs: QuadLimbRig[] = [];
  const hindLimbs: QuadLimbRig[] = [];
  const tailSegments: THREE.Group[] = [];

  // Evolutionary Adaptation Structures (follow repaired Spine_2 bone dynamically)
  const mineralPlatesGroup = new THREE.Group();
  mineralPlatesGroup.visible = false;
  root.add(mineralPlatesGroup);
  const plateGeo = trackGeo(new THREE.CylinderGeometry(0.075, 0.098, 0.028, 6));
  const platePositions: Array<[number, number, number, number, number]> = [
    [-0.17, 0.06, 0.04, 0.3, -0.68],
    [0.17, 0.06, 0.04, 0.3, 0.68],
    [-0.15, -0.02, -0.1, 0.45, -0.55],
    [0.15, -0.02, -0.1, 0.45, 0.55],
    [0, 0.09, -0.08, 0.5, 0],
  ];
  for (const [px, py, pz, rx, rz] of platePositions) {
    const plate = new THREE.Mesh(plateGeo, materials.oralisMineralPlate);
    plate.position.set(px, py, pz);
    plate.rotation.set(rx, 0, rz);
    mineralPlatesGroup.add(plate);
  }

  const organicVilliGroup = new THREE.Group();
  organicVilliGroup.visible = false;
  root.add(organicVilliGroup);
  const villiGeo = trackGeo(new THREE.ConeGeometry(0.015, 0.065, 8));
  const villiMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color('#9ec989'),
    roughness: 0.48,
    sheen: 0.8,
  });
  for (let i = 0; i < 8; i++) {
    const side = i % 2 === 0 ? -1 : 1;
    const row = Math.floor(i / 2);
    const v = new THREE.Mesh(villiGeo, villiMat);
    v.position.set(side * (0.09 + row * 0.012), 0.08 - row * 0.035, 0.04 - row * 0.07);
    v.rotation.set(-0.35, 0, side * -0.45);
    organicVilliGroup.add(v);
  }

  const biolumLight = new THREE.PointLight(0x52ebd6, 0, 12, 1.8);
  biolumLight.position.set(0, 0.72, 0.14);
  root.add(biolumLight);

  // Active Primary Little Cup GLB State
  let repairedRig: RepairedLittleCupRig | null = null;
  let animController: LittleCupAnimationController | null = null;
  let glbSkinMaterial: THREE.MeshPhysicalMaterial | null = null;
  let origDiffuseTex: THREE.Texture | null = null;
  let origRoughnessTex: THREE.Texture | null = null;
  let scaledDiffuse512: THREE.Texture | null = null;
  let scaledDiffuse1024: THREE.Texture | null = null;
  let scaledRough512: THREE.Texture | null = null;
  let scaledRough1024: THREE.Texture | null = null;

  let currentQuality: GraphicsQuality = 'auto';
  let currentSoftGl = false;
  let customOverrideActive = false;

  const GLB_SCALE = 1.08;
  const _localLookVec = new THREE.Vector3();
  const _boneWorldPos = new THREE.Vector3();
  const _boneWorldQuat = new THREE.Quaternion();
  const _rootInvQuat = new THREE.Quaternion();
  const _offsetVec = new THREE.Vector3();

  const applyTextureTier = () => {
    if (!repairedRig || !glbSkinMaterial || !origDiffuseTex) return;
    const isMobileViewport =
      typeof window !== 'undefined' &&
      (window.innerWidth <= 1024 || (navigator.maxTouchPoints ?? 0) > 0);

    const mesh = repairedRig.skinnedMesh;
    mesh.castShadow = currentQuality === 'high' && !currentSoftGl;
    mesh.receiveShadow = true;

    let targetRes: 2048 | 1024 | 512 = 2048;
    if (currentSoftGl || currentQuality === 'performance') {
      targetRes = 512;
    } else if (currentQuality === 'auto' && isMobileViewport) {
      targetRes = 1024;
    }

    const aniso = targetRes === 2048 ? 4 : targetRes === 1024 ? 2 : 1;

    if (targetRes === 512) {
      if (!scaledDiffuse512) {
        scaledDiffuse512 = buildScaledCanvasTexture(origDiffuseTex, 512, true, aniso);
        if (scaledDiffuse512) glbTexturesToDispose.push(scaledDiffuse512);
      }
      if (origRoughnessTex && !scaledRough512) {
        scaledRough512 = buildScaledCanvasTexture(origRoughnessTex, 512, false, aniso);
        if (scaledRough512) glbTexturesToDispose.push(scaledRough512);
      }
      glbSkinMaterial.map = scaledDiffuse512 ?? origDiffuseTex;
      if (origRoughnessTex) {
        glbSkinMaterial.roughnessMap = scaledRough512 ?? origRoughnessTex;
        glbSkinMaterial.metalnessMap = scaledRough512 ?? origRoughnessTex;
      }
    } else if (targetRes === 1024) {
      if (!scaledDiffuse1024) {
        scaledDiffuse1024 = buildScaledCanvasTexture(origDiffuseTex, 1024, true, aniso);
        if (scaledDiffuse1024) glbTexturesToDispose.push(scaledDiffuse1024);
      }
      if (origRoughnessTex && !scaledRough1024) {
        scaledRough1024 = buildScaledCanvasTexture(origRoughnessTex, 1024, false, aniso);
        if (scaledRough1024) glbTexturesToDispose.push(scaledRough1024);
      }
      glbSkinMaterial.map = scaledDiffuse1024 ?? origDiffuseTex;
      if (origRoughnessTex) {
        glbSkinMaterial.roughnessMap = scaledRough1024 ?? origRoughnessTex;
        glbSkinMaterial.metalnessMap = scaledRough1024 ?? origRoughnessTex;
      }
    } else {
      origDiffuseTex.anisotropy = aniso;
      glbSkinMaterial.map = origDiffuseTex;
      if (origRoughnessTex) {
        origRoughnessTex.anisotropy = aniso;
        glbSkinMaterial.roughnessMap = origRoughnessTex;
        glbSkinMaterial.metalnessMap = origRoughnessTex;
      }
    }
    glbSkinMaterial.needsUpdate = true;
  };

  const loadPrimaryLittleCupGLB = async (
    onProgress?: (fraction: number) => void
  ): Promise<RigRepairReport> => {
    const loader = new GLTFLoader();
    const gltf = await new Promise<{ scene: THREE.Group }>((resolve, reject) => {
      loader.load(
        PRIMARY_GLB_URL,
        (g) => resolve(g),
        (evt) => {
          if (!onProgress) return;
          const total = evt.lengthComputable && evt.total > 0 ? evt.total : EXPECTED_GLB_BYTES;
          onProgress(Math.min(0.96, evt.loaded / total));
        },
        (err) => reject(err)
      );
    });

    const repaired = inspectAndRepairLittleCupRig(gltf.scene);
    repairedRig = repaired;

    // Ground the character strictly at root Y = 0
    const box = new THREE.Box3().setFromObject(repaired.sceneRoot);
    const minY = Number.isFinite(box.min.y) ? box.min.y : -0.5004;
    primaryGLBRoot.scale.setScalar(GLB_SCALE);
    primaryGLBRoot.position.set(0, -minY * GLB_SCALE, 0);

    // Preserve original character textures & surface appearance while upgrading shader realism + evolution hooks
    const origMat = repaired.skinnedMesh.material as THREE.MeshStandardMaterial;
    origDiffuseTex = origMat.map ?? null;
    origRoughnessTex = origMat.roughnessMap ?? origMat.metalnessMap ?? null;

    if (origDiffuseTex) {
      origDiffuseTex.colorSpace = THREE.SRGBColorSpace;
      origDiffuseTex.needsUpdate = true;
    }

    glbSkinMaterial = new THREE.MeshPhysicalMaterial({
      color: new THREE.Color('#ffffff'),
      map: origDiffuseTex,
      roughnessMap: origRoughnessTex,
      metalnessMap: origRoughnessTex,
      roughness: 0.72,
      metalness: 0.04,
      sheen: 0.42,
      sheenRoughness: 0.48,
      sheenColor: new THREE.Color('#ffd8d4'),
      clearcoat: 0.34,
      clearcoatRoughness: 0.28,
      iridescence: 0.08,
      iridescenceIOR: 1.33,
      emissive: new THREE.Color('#3af0da'),
      emissiveMap: textures?.oralisBiolumMap ?? null,
      emissiveIntensity: 0.0,
      envMapIntensity: 0.92,
    });
    glbMaterialsToDispose.push(glbSkinMaterial);
    repaired.skinnedMesh.material = glbSkinMaterial;
    repaired.skinnedMesh.frustumCulled = false;

    while (primaryGLBRoot.children.length > 0) {
      primaryGLBRoot.remove(primaryGLBRoot.children[0]);
    }
    primaryGLBRoot.add(repaired.sceneRoot);

    animController?.dispose();
    animController = new LittleCupAnimationController(repaired);

    applyTextureTier();
    proceduralPartsRoot.visible = false;
    primaryGLBRoot.visible = !customOverrideActive;

    onProgress?.(1.0);
    return repaired.report;
  };

  const applyEvolutionVisuals = (evolution: OralisEvolutionState) => {
    const hasBio = evolution.organicLevel > 0;
    const hasMineral = evolution.mineralLevel > 0;
    const hasWater = evolution.hydrationLevel > 0;
    const hasBiolum = evolution.biolumLevel > 0;
    const hasFlex = evolution.flexibilityLevel > 0;

    organicVilliGroup.visible = hasBio;
    mineralPlatesGroup.visible = hasMineral;

    // Apply status effects to active GLB skin material
    if (glbSkinMaterial) {
      glbSkinMaterial.clearcoat = 0.34 + (hasWater ? 0.48 : 0) + (hasMineral ? 0.14 : 0);
      glbSkinMaterial.clearcoatRoughness = hasWater ? 0.1 : 0.28;
      glbSkinMaterial.roughness = hasMineral ? 0.52 : hasWater ? 0.46 : 0.72;
      glbSkinMaterial.iridescence = 0.08 + (hasFlex ? 0.34 : 0) + (hasWater ? 0.14 : 0);
      glbSkinMaterial.emissiveIntensity = hasBiolum
        ? Math.min(1.15, 0.42 + evolution.biolumLevel * 0.16)
        : 0;
      const tint = new THREE.Color('#ffffff');
      if (hasBio) tint.lerp(new THREE.Color('#eef7e9'), 0.16);
      if (hasFlex) tint.lerp(new THREE.Color('#ffeef6'), 0.16);
      glbSkinMaterial.color.copy(tint);
    }

    // Keep V1 materials synced too (used by custom white_mesh.glb override or fallback)
    materials.oralisSkin.clearcoat = 0.46 + (hasWater ? 0.34 : 0) + (hasMineral ? 0.14 : 0);
    materials.oralisSkin.clearcoatRoughness = hasWater ? 0.1 : 0.28;
    materials.oralisSkin.roughness = hasMineral ? 0.28 : hasWater ? 0.24 : 0.42;
    materials.oralisSkin.iridescence = 0.12 + (hasFlex ? 0.32 : 0) + (hasWater ? 0.14 : 0);
    materials.oralisSkin.emissiveIntensity = hasBiolum
      ? Math.min(1.35, 0.72 + evolution.biolumLevel * 0.2)
      : 0;

    biolumLight.intensity = hasBiolum ? 2.6 + Math.min(1.5, evolution.biolumLevel * 0.45) : 0;
  };

  const updateAnimation: OralisRig['updateAnimation'] = ({
    dt,
    elapsed,
    speed,
    isGrounded,
    verticalVelocity,
    turnRate,
    isCrawling,
    inWater = false,
    isAbsorbing = false,
    isClimbing = false,
    morphForm = 'normal',
    expression,
    mouthOpenAmount,
    tongueExtendAmount,
    tongueLookWorld,
    evolution,
  }) => {
    const dilation = THREE.MathUtils.clamp(mouthOpenAmount, 0, 1);
    const ext = THREE.MathUtils.clamp(tongueExtendAmount, 0, 1);

    // Smoothly adapt rigged GLB proportions + material response for Morphogenesis forms
    const targetScaleX = morphForm === 'compact' ? 0.62 : morphForm === 'strong' ? 1.18 : 1.0;
    const targetScaleY = morphForm === 'compact' ? 0.56 : morphForm === 'strong' ? 1.14 : 1.0;
    const targetScaleZ = morphForm === 'compact' ? 0.66 : morphForm === 'strong' ? 1.18 : 1.0;
    const curSx = primaryGLBRoot.scale.x / GLB_SCALE;
    const curSy = primaryGLBRoot.scale.y / GLB_SCALE;
    const curSz = primaryGLBRoot.scale.z / GLB_SCALE;
    const nextSx = THREE.MathUtils.damp(curSx, targetScaleX, 9, dt);
    const nextSy = THREE.MathUtils.damp(curSy, targetScaleY, 9, dt);
    const nextSz = THREE.MathUtils.damp(curSz, targetScaleZ, 9, dt);
    primaryGLBRoot.scale.set(nextSx * GLB_SCALE, nextSy * GLB_SCALE, nextSz * GLB_SCALE);
    if (repairedRig) {
      const baseMinY = -0.5004;
      primaryGLBRoot.position.y = -baseMinY * nextSy * GLB_SCALE;
    }

    if (glbSkinMaterial && morphForm !== 'normal') {
      if (morphForm === 'compact') {
        glbSkinMaterial.color.set('#d9f5ff');
        glbSkinMaterial.emissive.set('#2894a8');
        glbSkinMaterial.emissiveIntensity = 0.28;
      } else if (morphForm === 'adhesive') {
        glbSkinMaterial.color.set('#d0f7e9');
        glbSkinMaterial.emissive.set('#1f9c88');
        glbSkinMaterial.emissiveIntensity = 0.36;
      } else if (morphForm === 'strong') {
        glbSkinMaterial.color.set('#ffd4c2');
        glbSkinMaterial.emissive.set('#a8461c');
        glbSkinMaterial.emissiveIntensity = 0.34;
      }
    } else if (glbSkinMaterial && morphForm === 'normal' && evolution.biolumLevel === 0) {
      glbSkinMaterial.color.set('#ffffff');
      glbSkinMaterial.emissive.set('#3af0da');
      glbSkinMaterial.emissiveIntensity = 0;
    }

    if (animController && repairedRig && !customOverrideActive) {
      // Transform world look target cleanly into Oralis local root space for head-tracking
      let localLook: THREE.Vector3 | null = null;
      if (tongueLookWorld) {
        _localLookVec.copy(tongueLookWorld);
        root.worldToLocal(_localLookVec);
        localLook = _localLookVec;
      }

      animController.update({
        dt,
        elapsed,
        speed,
        isGrounded,
        verticalVelocity,
        turnRate,
        isCrawling,
        inWater,
        isAbsorbing,
        isClimbing,
        morphForm,
        mouthOpenAmount: dilation,
        tongueExtendAmount: ext,
        expression,
        lookTargetLocal: localLook,
      });

      // Sync dorsal mouth anchor, tongue-eye, and evolutionary plates onto live GLB bones!
      repairedRig.sceneRoot.updateMatrixWorld(true);
      _rootInvQuat.copy(root.quaternion).invert();

      const headInfo = repairedRig.boneMap.get('Head');
      if (headInfo) {
        headInfo.bone.getWorldPosition(_boneWorldPos);
        headInfo.bone.getWorldQuaternion(_boneWorldQuat);
        root.worldToLocal(_boneWorldPos);
        // Align crown offset relative to Little Cup's live head rotation (compensating bindWorldQuat)
        const headDeltaQ = _rootInvQuat
          .clone()
          .multiply(_boneWorldQuat)
          .multiply(headInfo.invBindWorldQuat);
        _offsetVec.set(0, 0.36 * GLB_SCALE, 0.02 * GLB_SCALE).applyQuaternion(headDeltaQ);
        mouthRingGroup.position.copy(_boneWorldPos).add(_offsetVec);
        mouthRingGroup.quaternion.copy(headDeltaQ);
      }

      const spineInfo = repairedRig.boneMap.get('Spine_2');
      if (spineInfo) {
        spineInfo.bone.getWorldPosition(_boneWorldPos);
        root.worldToLocal(_boneWorldPos);
        mineralPlatesGroup.position.copy(_boneWorldPos);
        organicVilliGroup.position.copy(_boneWorldPos);
      }

      // Ground contact shadow stays anchored under Hips XZ
      const hipsInfo = repairedRig.boneMap.get('Hips');
      if (hipsInfo) {
        hipsInfo.bone.getWorldPosition(_boneWorldPos);
        root.worldToLocal(_boneWorldPos);
        contactShadow.position.x = _boneWorldPos.x;
        contactShadow.position.z = _boneWorldPos.z;
        const heightClearance = Math.max(0, _boneWorldPos.y - 0.38);
        contactShadow.scale.setScalar(Math.max(0.5, 1 - heightClearance * 0.35));
      }
    } else {
      // Fallback lightweight idle sway if GLB is still streaming or custom mesh loaded
      bodyPivot.position.y = 0.44 + Math.sin(elapsed * 2.1) * 0.015;
    }

    // Sensory tongue-eye emerges ONLY when dorsal absorption activates
    const showTongue = dilation > 0.08 || ext > 0.02;
    tonguePivot.visible = showTongue;
    dorsalGlowRing.visible = dilation > 0.12;
    dorsalGlowRing.scale.setScalar(0.85 + dilation * 0.35);
    tonguePivot.position.y = -0.05 + dilation * 0.07 + ext * 0.25;
    tonguePivot.scale.set(1 + ext * 0.22, 0.65 + ext * 2.2, 1 + ext * 0.22);

    if (tongueLookWorld && ext > 0.05) {
      _localLookVec.copy(tongueLookWorld);
      mouthRingGroup.worldToLocal(_localLookVec);
      tonguePivot.rotation.z = THREE.MathUtils.damp(
        tonguePivot.rotation.z,
        THREE.MathUtils.clamp(-_localLookVec.x * 0.6, -0.75, 0.75),
        12,
        dt
      );
      tonguePivot.rotation.x = THREE.MathUtils.damp(
        tonguePivot.rotation.x,
        THREE.MathUtils.clamp(_localLookVec.z * 0.6, -0.75, 0.75),
        12,
        dt
      );
    }

    if (evolution.biolumLevel > 0) {
      const pulse = 0.85 + Math.sin(elapsed * 2.5) * 0.18;
      biolumLight.intensity = (2.6 + Math.min(1.5, evolution.biolumLevel * 0.45)) * pulse;
    }
  };

  const loadCustomGLB = async (file: File): Promise<void> => {
    const loader = new GLTFLoader();
    const url = URL.createObjectURL(file);
    try {
      const gltf = await new Promise<{ scene: THREE.Group }>((resolve, reject) => {
        loader.load(url, resolve, undefined, reject);
      });
      while (customMeshRoot.children.length > 0) {
        customMeshRoot.remove(customMeshRoot.children[0]);
      }
      const model = gltf.scene;
      const box = new THREE.Box3().setFromObject(model);
      const size = new THREE.Vector3();
      const center = new THREE.Vector3();
      box.getSize(size);
      box.getCenter(center);
      const maxDim = Math.max(size.x, size.y, size.z, 0.001);
      const normScale = 1.15 / maxDim;
      model.scale.setScalar(normScale);
      model.position.set(-center.x * normScale, -box.min.y * normScale - 0.44, -center.z * normScale);

      model.traverse((child) => {
        if ((child as THREE.Mesh).isMesh) {
          const mesh = child as THREE.Mesh;
          mesh.castShadow = true;
          mesh.receiveShadow = true;
          mesh.material = materials.oralisSkin;
        }
      });

      customMeshRoot.add(model);
      customOverrideActive = true;
      customMeshRoot.visible = true;
      primaryGLBRoot.visible = false;
      proceduralPartsRoot.visible = false;
    } finally {
      URL.revokeObjectURL(url);
    }
  };

  const restoreProceduralMesh = () => {
    customOverrideActive = false;
    customMeshRoot.visible = false;
    if (repairedRig) {
      primaryGLBRoot.visible = true;
      proceduralPartsRoot.visible = false;
    } else {
      proceduralPartsRoot.visible = true;
    }
  };

  const setQualityTier = (quality: GraphicsQuality, isSoftwareGl: boolean) => {
    currentQuality = quality;
    currentSoftGl = isSoftwareGl;
    applyTextureTier();
  };

  const triggerReaction = (name: OralisAnimName, force = false) => {
    animController?.triggerReaction(name, force);
  };

  const dispose = () => {
    animController?.dispose();
    geometriesToDispose.forEach((g) => g.dispose());
    glbMaterialsToDispose.forEach((m) => m.dispose());
    glbTexturesToDispose.forEach((t) => t.dispose());
    origDiffuseTex?.dispose();
    origRoughnessTex?.dispose();
    villiMat.dispose();
  };

  return {
    root,
    bodyPivot,
    headGroup,
    mouthRingGroup,
    mouthFolds,
    tonguePivot,
    tongueTip,
    leftEyePivot,
    rightEyePivot,
    tailSegments,
    foreLimbs,
    hindLimbs,
    mineralPlatesGroup,
    organicVilliGroup,
    biolumLight,
    contactShadow,
    customMeshRoot,
    proceduralPartsRoot,
    isPrimaryGLBLoaded: () => repairedRig !== null,
    getCurrentAnimation: () => animController?.currentState ?? 'Idle',
    getRigReport: () => repairedRig?.report ?? null,
    triggerReaction,
    setQualityTier,
    loadPrimaryLittleCupGLB,
    updateAnimation,
    applyEvolutionVisuals,
    loadCustomGLB,
    restoreProceduralMesh,
    dispose,
  };
}
