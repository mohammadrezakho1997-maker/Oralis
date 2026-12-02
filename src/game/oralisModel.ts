import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MaterialLibrary } from './materials';
import { OralisEvolutionState, OralisExpression } from './types';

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
  updateAnimation: (params: {
    dt: number;
    elapsed: number;
    speed: number;
    isGrounded: boolean;
    verticalVelocity: number;
    turnRate: number;
    isCrawling: boolean;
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

/**
 * Stage 0 — "The Little Cup" (Micro-Universe Form)
 * Built directly from the authoritative Oralis Character Sheet:
 * - Proportions: Head ~55% height, Body ~45% height, Overall Length ~2.2x Head Width
 * - 4-limbed quadruped (2 slender forelimbs + 2 muscular Z-stance hind limbs) with adhesive fingertip pads
 * - Flexible arched segmented spine + slender balancing tail
 * - Oversized rounded cranium with photoreceptive crimson-iris eyes & expressive eyelids
 * - Broad multi-layered circular dorsal mouth sealed on top of head + emerging sensory tongue
 */
export function createOralisRig(materials: MaterialLibrary): OralisRig {
  const root = new THREE.Group();
  root.name = 'OralisRoot';

  const geometriesToDispose: THREE.BufferGeometry[] = [];
  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geometriesToDispose.push(g);
    return g;
  };

  // Soft ground contact shadow
  const shadowGeo = trackGeo(new THREE.PlaneGeometry(1.5, 1.85));
  shadowGeo.rotateX(-Math.PI / 2);
  const contactShadow = new THREE.Mesh(shadowGeo, materials.contactShadow);
  contactShadow.position.y = 0.025;
  contactShadow.renderOrder = 2;
  root.add(contactShadow);

  const bodyPivot = new THREE.Group();
  bodyPivot.position.y = 0.44;
  root.add(bodyPivot);

  const proceduralPartsRoot = new THREE.Group();
  bodyPivot.add(proceduralPartsRoot);

  const customMeshRoot = new THREE.Group();
  customMeshRoot.visible = false;
  bodyPivot.add(customMeshRoot);

  // 1. Arched Muscular Torso & Flexible Segmented Spine (45% body silhouette)
  const chestGeo = trackGeo(new THREE.SphereGeometry(0.24, 28, 22));
  chestGeo.scale(0.92, 0.88, 1.18);
  const chestMesh = new THREE.Mesh(chestGeo, materials.oralisSkin);
  chestMesh.position.set(0, 0.04, 0.1);
  chestMesh.castShadow = true;
  chestMesh.receiveShadow = true;
  proceduralPartsRoot.add(chestMesh);

  const pelvisGeo = trackGeo(new THREE.SphereGeometry(0.22, 26, 20));
  pelvisGeo.scale(0.95, 0.86, 1.25);
  const pelvisMesh = new THREE.Mesh(pelvisGeo, materials.oralisSkin);
  pelvisMesh.position.set(0, -0.02, -0.18);
  pelvisMesh.castShadow = true;
  pelvisMesh.receiveShadow = true;
  proceduralPartsRoot.add(pelvisMesh);

  // Subtle ventral muscle folds (Bottom Ventral view)
  const bellyGeo = trackGeo(new THREE.CapsuleGeometry(0.14, 0.28, 8, 16));
  bellyGeo.rotateX(Math.PI / 2 - 0.18);
  const bellyMesh = new THREE.Mesh(bellyGeo, materials.oralisSkin);
  bellyMesh.position.set(0, -0.08, -0.03);
  proceduralPartsRoot.add(bellyMesh);

  // Flexible segmented spine ridges running down the back
  const spineGeo = trackGeo(new THREE.SphereGeometry(0.085, 14, 12));
  spineGeo.scale(0.85, 0.72, 1.2);
  const spineSegments: THREE.Mesh[] = [];
  for (let i = 0; i < 6; i++) {
    const t = i / 5;
    const seg = new THREE.Mesh(spineGeo, i % 2 === 0 ? materials.oralisMuscle : materials.oralisSkin);
    seg.position.set(0, 0.16 - t * 0.09, 0.16 - t * 0.44);
    seg.scale.setScalar(1.0 - t * 0.22);
    seg.castShadow = true;
    proceduralPartsRoot.add(seg);
    spineSegments.push(seg);
  }

  // Slender flexible neck connecting torso to oversized cranium
  const neckGeo = trackGeo(new THREE.CapsuleGeometry(0.125, 0.18, 10, 18));
  const neckMesh = new THREE.Mesh(neckGeo, materials.oralisMuscle);
  neckMesh.position.set(0, 0.2, 0.24);
  neckMesh.rotation.x = 0.42;
  neckMesh.castShadow = true;
  proceduralPartsRoot.add(neckMesh);

  // 2. Oversized Rounded Cranium (~55% of total height)
  const headGroup = new THREE.Group();
  headGroup.position.set(0, 0.42, 0.34);
  proceduralPartsRoot.add(headGroup);

  const craniumGeo = trackGeo(new THREE.SphereGeometry(0.36, 40, 32));
  craniumGeo.scale(1.08, 0.88, 1.02);
  const craniumMesh = new THREE.Mesh(craniumGeo, materials.oralisSkin);
  craniumMesh.castShadow = true;
  craniumMesh.receiveShadow = true;
  headGroup.add(craniumMesh);

  // Tapered soft chin / cheeks (faithful to Front & Side views — NO front mouth)
  const cheekGeo = trackGeo(new THREE.SphereGeometry(0.16, 20, 16));
  cheekGeo.scale(1.05, 0.78, 0.95);
  const leftCheek = new THREE.Mesh(cheekGeo, materials.oralisSkin);
  leftCheek.position.set(-0.17, -0.14, 0.16);
  headGroup.add(leftCheek);

  const rightCheek = new THREE.Mesh(cheekGeo, materials.oralisSkin);
  rightCheek.position.set(0.17, -0.14, 0.16);
  headGroup.add(rightCheek);

  const chinGeo = trackGeo(new THREE.SphereGeometry(0.14, 20, 16));
  chinGeo.scale(1.12, 0.74, 0.88);
  const chin = new THREE.Mesh(chinGeo, materials.oralisSkin);
  chin.position.set(0, -0.2, 0.21);
  headGroup.add(chin);

  // 3. Main Eyes (Photoreceptive Crimson Iris + Dark Pupil + Moist Flexible Eyelids)
  const upperLids: THREE.Mesh[] = [];
  const lowerLids: THREE.Mesh[] = [];
  const eyeOrbs: THREE.Mesh[] = [];

  const createEye = (side: -1 | 1): THREE.Group => {
    const eyePivot = new THREE.Group();
    eyePivot.position.set(side * 0.21, -0.05, 0.27);
    eyePivot.rotation.y = side * 0.34;
    eyePivot.rotation.x = 0.06;

    // Fleshy brow fold
    const browGeo = trackGeo(new THREE.TorusGeometry(0.118, 0.024, 12, 24, Math.PI * 1.25));
    const brow = new THREE.Mesh(browGeo, materials.oralisSkin);
    brow.rotation.z = -0.2;
    brow.position.z = -0.01;
    eyePivot.add(brow);

    // Glossy eyeball with photoreceptive crimson iris oriented forward
    const orbGeo = trackGeo(new THREE.SphereGeometry(0.106, 28, 22));
    orbGeo.rotateY(-Math.PI / 2); // Align canvas iris center to +Z
    orbGeo.scale(1.02, 1.0, 0.86);
    const orb = new THREE.Mesh(orbGeo, materials.oralisEye);
    orb.position.z = 0.012;
    eyePivot.add(orb);
    eyeOrbs.push(orb);

    // Flexible moist upper & lower eyelids for Curious / Happy / Surprised / Focused expressions
    const lidGeo = trackGeo(
      new THREE.SphereGeometry(0.112, 20, 14, 0, Math.PI * 2, 0, Math.PI * 0.5)
    );
    const upperLid = new THREE.Mesh(lidGeo, materials.oralisSkin);
    upperLid.rotation.x = -Math.PI * 0.48; // Open by default
    upperLid.position.z = 0.012;
    eyePivot.add(upperLid);
    upperLids.push(upperLid);

    const lowerLid = new THREE.Mesh(lidGeo, materials.oralisSkin);
    lowerLid.rotation.x = Math.PI * 0.72;
    lowerLid.position.z = 0.012;
    eyePivot.add(lowerLid);
    lowerLids.push(lowerLid);

    headGroup.add(eyePivot);
    return eyePivot;
  };
  const leftEyePivot = createEye(-1);
  const rightEyePivot = createEye(1);

  // 4. Broad Multi-Layered Sealed Circular Dorsal Mouth on Crown of Head
  const mouthRingGroup = new THREE.Group();
  mouthRingGroup.position.set(0, 0.24, -0.01);
  mouthRingGroup.rotation.x = -0.1;
  headGroup.add(mouthRingGroup);

  const outerCollarGeo = trackGeo(new THREE.TorusGeometry(0.285, 0.056, 16, 40));
  outerCollarGeo.rotateX(Math.PI / 2);
  const outerCollar = new THREE.Mesh(outerCollarGeo, materials.oralisSkin);
  outerCollar.castShadow = true;
  mouthRingGroup.add(outerCollar);

  // Inner mucosal ring & deep cavity
  const cavityGeo = trackGeo(new THREE.CylinderGeometry(0.22, 0.08, 0.2, 24));
  const cavityMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#3b0e15'),
    roughness: 0.32,
  });
  const cavity = new THREE.Mesh(cavityGeo, cavityMat);
  cavity.position.y = -0.06;
  mouthRingGroup.add(cavity);

  // 28 tightly packed radial folds (sealed inward at rest like "Top (Sealed Mouth)")
  const mouthFolds: THREE.Mesh[] = [];
  const foldGeo = trackGeo(new THREE.CapsuleGeometry(0.022, 0.145, 6, 10));
  for (let i = 0; i < 28; i++) {
    const angle = (i / 28) * Math.PI * 2;
    const fold = new THREE.Mesh(foldGeo, materials.oralisMouthMucosa);
    fold.position.set(Math.cos(angle) * 0.175, 0.018, Math.sin(angle) * 0.175);
    fold.rotation.order = 'YXZ';
    fold.rotation.y = -angle + Math.PI / 2;
    fold.rotation.x = Math.PI / 2 - 0.14; // Nearly flat & sealed inward when closed
    fold.userData.angle = angle;
    mouthRingGroup.add(fold);
    mouthFolds.push(fold);
  }

  // 5. Sensory Tongue-Eye Organ (tucked inside sealed mouth until absorption opens it)
  const tonguePivot = new THREE.Group();
  tonguePivot.position.set(0, -0.06, 0);
  mouthRingGroup.add(tonguePivot);

  const tongueBaseGeo = trackGeo(new THREE.ConeGeometry(0.075, 0.25, 18));
  tongueBaseGeo.translate(0, 0.125, 0);
  const tongueBase = new THREE.Mesh(tongueBaseGeo, materials.oralisTongue);
  tonguePivot.add(tongueBase);

  const tongueTipGeo = trackGeo(new THREE.SphereGeometry(0.048, 18, 14));
  tongueTipGeo.scale(1.0, 1.35, 0.85);
  const tongueTip = new THREE.Mesh(tongueTipGeo, materials.oralisTongue);
  tongueTip.position.y = 0.22;
  tonguePivot.add(tongueTip);

  const tongueIrisGeo = trackGeo(new THREE.SphereGeometry(0.024, 14, 12));
  const tongueIris = new THREE.Mesh(tongueIrisGeo, materials.oralisEye);
  tongueIris.position.set(0, 0.23, 0.03);
  tonguePivot.add(tongueIris);

  // 6. Four Articulated Quadruped Limbs (2 Slender Forelimbs + 2 Muscular Hind Limbs)
  const foreLimbs: QuadLimbRig[] = [];
  const hindLimbs: QuadLimbRig[] = [];

  const upperArmGeo = trackGeo(new THREE.CapsuleGeometry(0.056, 0.18, 8, 14));
  const forearmGeo = trackGeo(new THREE.CapsuleGeometry(0.044, 0.2, 8, 14));
  const thighGeo = trackGeo(new THREE.CapsuleGeometry(0.078, 0.19, 8, 14));
  const shinGeo = trackGeo(new THREE.CapsuleGeometry(0.048, 0.19, 8, 14));
  const digitGeo = trackGeo(new THREE.CapsuleGeometry(0.019, 0.065, 6, 10));
  const padGeo = trackGeo(new THREE.SphereGeometry(0.025, 10, 8));

  const buildHandFoot = (wristPivot: THREE.Group, isFront: boolean) => {
    const palmGeo = trackGeo(new THREE.SphereGeometry(isFront ? 0.045 : 0.05, 12, 10));
    palmGeo.scale(1.1, 0.55, 1.1);
    const palm = new THREE.Mesh(palmGeo, materials.oralisSkin);
    wristPivot.add(palm);

    // 3 radiating digits + rounded adhesive Fingertip Pads
    const count = isFront ? 3 : 3;
    for (let d = 0; d < count; d++) {
      const spread = (d - 1) * 0.42;
      const digit = new THREE.Mesh(digitGeo, materials.oralisSkin);
      digit.rotation.x = Math.PI / 2;
      digit.rotation.z = -spread;
      digit.position.set(Math.sin(spread) * 0.055, -0.008, Math.cos(spread) * 0.055);
      wristPivot.add(digit);

      const pad = new THREE.Mesh(padGeo, materials.oralisFingertipPad);
      pad.scale.set(1.1, 0.72, 1.15);
      pad.position.set(Math.sin(spread) * 0.092, -0.012, Math.cos(spread) * 0.092);
      wristPivot.add(pad);
    }
  };

  // Forelimbs (long slender supporting arms)
  for (const side of [-1, 1] as const) {
    const shoulderPivot = new THREE.Group();
    shoulderPivot.position.set(side * 0.2, 0.03, 0.2);
    proceduralPartsRoot.add(shoulderPivot);

    const upperArm = new THREE.Mesh(upperArmGeo, materials.oralisMuscle);
    upperArm.position.set(side * 0.03, -0.1, -0.02);
    upperArm.rotation.x = -0.25;
    upperArm.rotation.z = side * 0.18;
    upperArm.castShadow = true;
    shoulderPivot.add(upperArm);

    const elbowPivot = new THREE.Group();
    elbowPivot.position.set(side * 0.05, -0.2, -0.04);
    shoulderPivot.add(elbowPivot);

    const forearm = new THREE.Mesh(forearmGeo, materials.oralisSkin);
    forearm.position.set(-side * 0.02, -0.11, 0.05);
    forearm.rotation.x = 0.28;
    forearm.rotation.z = -side * 0.1;
    forearm.castShadow = true;
    elbowPivot.add(forearm);

    const wristPivot = new THREE.Group();
    wristPivot.position.set(-side * 0.03, -0.23, 0.09);
    elbowPivot.add(wristPivot);
    buildHandFoot(wristPivot, true);

    foreLimbs.push({ shoulderPivot, elbowPivot, wristPivot, side, isFront: true });
  }

  // Hind limbs (muscular Z-stance thighs & shins)
  for (const side of [-1, 1] as const) {
    const shoulderPivot = new THREE.Group();
    shoulderPivot.position.set(side * 0.21, -0.03, -0.22);
    proceduralPartsRoot.add(shoulderPivot);

    const thigh = new THREE.Mesh(thighGeo, materials.oralisMuscle);
    thigh.position.set(side * 0.04, -0.08, 0.05);
    thigh.rotation.x = 0.65;
    thigh.rotation.z = side * 0.22;
    thigh.castShadow = true;
    shoulderPivot.add(thigh);

    const elbowPivot = new THREE.Group(); // Knee
    elbowPivot.position.set(side * 0.06, -0.16, 0.12);
    shoulderPivot.add(elbowPivot);

    const shin = new THREE.Mesh(shinGeo, materials.oralisSkin);
    shin.position.set(-side * 0.02, -0.11, -0.06);
    shin.rotation.x = -0.52;
    shin.castShadow = true;
    elbowPivot.add(shin);

    const wristPivot = new THREE.Group(); // Ankle
    wristPivot.position.set(-side * 0.03, -0.22, -0.11);
    elbowPivot.add(wristPivot);
    buildHandFoot(wristPivot, false);

    hindLimbs.push({ shoulderPivot, elbowPivot, wristPivot, side, isFront: false });
  }

  // 7. Slender Muscular Balancing Tail (4 segments curving gently upward)
  const tailSegments: THREE.Group[] = [];
  let parentTail: THREE.Group = proceduralPartsRoot;
  const tailRadii = [0.095, 0.068, 0.044, 0.024];
  tailRadii.forEach((rad, i) => {
    const segGroup = new THREE.Group();
    if (i === 0) {
      segGroup.position.set(0, -0.06, -0.34);
    } else {
      segGroup.position.set(0, 0.015, -0.13);
    }
    const segGeo = trackGeo(new THREE.ConeGeometry(rad, 0.17, 14));
    segGeo.rotateX(-Math.PI / 2 - 0.15);
    segGeo.translate(0, 0.015, -0.07);
    const segMesh = new THREE.Mesh(segGeo, i < 2 ? materials.oralisMuscle : materials.oralisSkin);
    segMesh.castShadow = true;
    segGroup.add(segMesh);
    parentTail.add(segGroup);
    tailSegments.push(segGroup);
    parentTail = segGroup;
  });

  // 8. Evolutionary Adaptation Structures (attached to bodyPivot so they work with GLB too!)
  const mineralPlatesGroup = new THREE.Group();
  mineralPlatesGroup.visible = false;
  bodyPivot.add(mineralPlatesGroup);
  const plateGeo = trackGeo(new THREE.CylinderGeometry(0.085, 0.11, 0.032, 6));
  const platePositions: Array<[number, number, number, number, number]> = [
    [-0.22, 0.12, 0.04, 0.3, -0.68],
    [0.22, 0.12, 0.04, 0.3, 0.68],
    [-0.2, 0.06, -0.18, 0.45, -0.55],
    [0.2, 0.06, -0.18, 0.45, 0.55],
    [0, 0.15, -0.12, 0.5, 0],
  ];
  for (const [px, py, pz, rx, rz] of platePositions) {
    const plate = new THREE.Mesh(plateGeo, materials.oralisMineralPlate);
    plate.position.set(px, py, pz);
    plate.rotation.set(rx, 0, rz);
    mineralPlatesGroup.add(plate);
  }

  const organicVilliGroup = new THREE.Group();
  organicVilliGroup.visible = false;
  bodyPivot.add(organicVilliGroup);
  const villiGeo = trackGeo(new THREE.ConeGeometry(0.018, 0.075, 8));
  const villiMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color('#9ec989'),
    roughness: 0.48,
    sheen: 0.8,
  });
  for (let i = 0; i < 8; i++) {
    const side = i % 2 === 0 ? -1 : 1;
    const row = Math.floor(i / 2);
    const v = new THREE.Mesh(villiGeo, villiMat);
    v.position.set(side * (0.11 + row * 0.015), 0.18 - row * 0.04, 0.04 - row * 0.1);
    v.rotation.set(-0.35, 0, side * -0.45);
    organicVilliGroup.add(v);
  }

  const biolumLight = new THREE.PointLight(0x52ebd6, 0, 12, 1.8);
  biolumLight.position.set(0, 0.68, 0.12);
  bodyPivot.add(biolumLight);

  let blinkTimer = 3.4;
  let blinkAmount = 0;
  let customMouthNode: THREE.Object3D | null = null;
  let customTongueNode: THREE.Object3D | null = null;

  const localLookVec = new THREE.Vector3();

  const applyEvolutionVisuals = (evolution: OralisEvolutionState) => {
    const hasBio = evolution.organicLevel > 0;
    const hasMineral = evolution.mineralLevel > 0;
    const hasWater = evolution.hydrationLevel > 0;
    const hasBiolum = evolution.biolumLevel > 0;
    const hasFlex = evolution.flexibilityLevel > 0;

    organicVilliGroup.visible = hasBio;
    mineralPlatesGroup.visible = hasMineral;

    materials.oralisSkin.clearcoat = 0.46 + (hasWater ? 0.34 : 0) + (hasMineral ? 0.14 : 0);
    materials.oralisSkin.clearcoatRoughness = hasWater ? 0.1 : 0.28;
    materials.oralisSkin.roughness = hasMineral ? 0.28 : hasWater ? 0.24 : 0.42;
    materials.oralisSkin.iridescence = 0.12 + (hasFlex ? 0.32 : 0) + (hasWater ? 0.14 : 0);
    materials.oralisSkin.emissiveIntensity = hasBiolum
      ? Math.min(1.35, 0.72 + evolution.biolumLevel * 0.2)
      : 0;
    materials.oralisMuscle.emissiveIntensity = hasBiolum ? 0.65 : 0;
    materials.oralisMouthMucosa.emissiveIntensity = hasBiolum ? 0.28 : 0;

    const tint = new THREE.Color('#f2c2be');
    if (hasBio) tint.lerp(new THREE.Color('#e6c9bd'), 0.2);
    if (hasFlex) tint.lerp(new THREE.Color('#f4bed1'), 0.2);
    materials.oralisSkin.color.copy(tint);

    biolumLight.intensity = hasBiolum ? 2.4 + Math.min(1.4, evolution.biolumLevel * 0.45) : 0;
  };

  const updateAnimation: OralisRig['updateAnimation'] = ({
    dt,
    elapsed,
    speed,
    isGrounded,
    verticalVelocity,
    turnRate,
    isCrawling,
    expression,
    mouthOpenAmount,
    tongueExtendAmount,
    tongueLookWorld,
    evolution,
  }) => {
    const breath = Math.sin(elapsed * 2.15) * 0.022;
    const moveFactor = Math.min(1, speed / 5.2);
    const runFactor = THREE.MathUtils.clamp((speed - 4.3) / 2.2, 0, 1);
    const crawlBlend = isCrawling && isGrounded ? 1 : 0;

    // Locomotion Pose & Proportions (Idle, Crawl, Walk, Run, Jump)
    const jumpStretch = isGrounded ? 0 : THREE.MathUtils.clamp(verticalVelocity * 0.028, -0.15, 0.2);
    bodyPivot.scale.set(
      1 - jumpStretch * 0.4 + breath * 0.6,
      1 + jumpStretch + breath * 0.8,
      1 - jumpStretch * 0.3 - breath * 0.3
    );

    const gaitFreq = isCrawling ? 5.2 + speed * 1.1 : 6.2 + speed * 1.45;
    const runGallop = isGrounded ? Math.sin(elapsed * gaitFreq) * 0.065 * runFactor : 0;
    const baseHeight = isCrawling ? 0.31 : 0.44 - moveFactor * 0.03;
    bodyPivot.position.y = THREE.MathUtils.damp(
      bodyPivot.position.y,
      baseHeight + Math.abs(runGallop) + breath * 0.2,
      14,
      dt
    );

    // Spine pitch: Upright curious posture in Idle, lowered flat in Crawl, pitched forward in Run, arched in Jump
    const targetBodyPitch = !isGrounded
      ? THREE.MathUtils.clamp(-verticalVelocity * 0.045, -0.35, 0.35)
      : crawlBlend * 0.24 + moveFactor * 0.14 + runGallop * 1.1;

    bodyPivot.rotation.x = THREE.MathUtils.damp(bodyPivot.rotation.x, targetBodyPitch, 10, dt);
    bodyPivot.rotation.z = THREE.MathUtils.damp(bodyPivot.rotation.z, -turnRate * 0.16, 10, dt);

    // Head curiosity tilt & counter-balance during Run/Crawl
    headGroup.rotation.y =
      Math.sin(elapsed * 0.85) * 0.07 * (1 - moveFactor * 0.6) + turnRate * 0.16;
    headGroup.rotation.x = THREE.MathUtils.damp(
      headGroup.rotation.x,
      -targetBodyPitch * 0.65 + Math.sin(elapsed * 1.3) * 0.035 - mouthOpenAmount * 0.18,
      10,
      dt
    );

    // Subtle flexible spine undulation
    spineSegments.forEach((seg, idx) => {
      seg.position.x = Math.sin(elapsed * gaitFreq - idx * 0.55) * 0.015 * moveFactor;
    });

    // Eyelid & Iris Expressions (Curious, Happy, Surprised, Focused + Natural Blink)
    blinkTimer -= dt;
    if (blinkTimer <= 0) {
      blinkAmount = 1;
      blinkTimer = 2.8 + Math.random() * 3.8;
    }
    blinkAmount = Math.max(0, blinkAmount - dt * 6.5);
    const blinkClose = Math.sin(blinkAmount * Math.PI);

    let targetUpperX = -Math.PI * 0.48; // Curious (Neutral)
    let targetLowerX = Math.PI * 0.72;
    let targetOrbScale = 1.0;

    if (expression === 'happy') {
      targetUpperX = -0.05; // Eyes gently closed in happy curve
      targetLowerX = 0.08;
    } else if (expression === 'surprised') {
      targetUpperX = -Math.PI * 0.62;
      targetLowerX = Math.PI * 0.82;
      targetOrbScale = 1.08;
    } else if (expression === 'focused') {
      targetUpperX = -Math.PI * 0.34;
      targetLowerX = Math.PI * 0.62;
    }

    const finalUpperX = THREE.MathUtils.lerp(targetUpperX, -0.02, blinkClose);
    const finalLowerX = THREE.MathUtils.lerp(targetLowerX, 0.04, blinkClose);
    for (let i = 0; i < 2; i++) {
      upperLids[i].rotation.x = THREE.MathUtils.damp(upperLids[i].rotation.x, finalUpperX, 16, dt);
      lowerLids[i].rotation.x = THREE.MathUtils.damp(lowerLids[i].rotation.x, finalLowerX, 16, dt);
      eyeOrbs[i].scale.setScalar(THREE.MathUtils.damp(eyeOrbs[i].scale.x, targetOrbScale, 12, dt));
    }

    // Sealed Circular Multi-Layered Dorsal Mouth -> Dilates Open during Absorption
    const dilation = THREE.MathUtils.clamp(mouthOpenAmount, 0, 1);
    mouthRingGroup.scale.setScalar(1 + dilation * 0.32);
    mouthFolds.forEach((fold, idx) => {
      const a = fold.userData.angle as number;
      const radial = 0.168 + dilation * 0.115;
      fold.position.set(
        Math.cos(a) * radial,
        0.018 + dilation * 0.025 + Math.sin(elapsed * 3.8 + idx * 0.5) * 0.003,
        Math.sin(a) * radial
      );
      fold.rotation.x = Math.PI / 2 - 0.14 - dilation * 0.78;
    });

    // Tongue-Eye remains hidden inside sealed mouth unless mouth dilates
    const ext = THREE.MathUtils.clamp(tongueExtendAmount, 0, 1);
    tonguePivot.visible = dilation > 0.08 || ext > 0.02;
    tonguePivot.position.y = -0.06 + dilation * 0.08 + ext * 0.26;
    tonguePivot.scale.set(1 + ext * 0.25, 0.65 + ext * 2.4, 1 + ext * 0.25);

    if (tongueLookWorld && ext > 0.05) {
      localLookVec.copy(tongueLookWorld);
      mouthRingGroup.worldToLocal(localLookVec);
      tonguePivot.rotation.z = THREE.MathUtils.damp(
        tonguePivot.rotation.z,
        THREE.MathUtils.clamp(-localLookVec.x * 0.6, -0.75, 0.75),
        12,
        dt
      );
      tonguePivot.rotation.x = THREE.MathUtils.damp(
        tonguePivot.rotation.x,
        THREE.MathUtils.clamp(localLookVec.z * 0.6, -0.75, 0.75),
        12,
        dt
      );
    }

    // Quadruped 4-Limb Kinematics (Walk diagonal gait, Run bounding lope, Crawl splayed, Jump burst)
    for (const limb of foreLimbs) {
      const phaseOffset = runFactor > 0.45
        ? (limb.side === 1 ? 0.18 : 0) // Bounding lope together
        : (limb.side === 1 ? Math.PI : 0); // Diagonal walk
      const phase = elapsed * gaitFreq + phaseOffset;
      const swing = Math.sin(phase) * moveFactor;
      const lift = Math.max(0, Math.cos(phase)) * moveFactor;

      if (!isGrounded) {
        // Jump (Small Burst): Forelimbs reach/tuck forward
        limb.shoulderPivot.rotation.x = THREE.MathUtils.damp(limb.shoulderPivot.rotation.x, -0.65, 12, dt);
        limb.elbowPivot.rotation.x = THREE.MathUtils.damp(limb.elbowPivot.rotation.x, 0.45, 12, dt);
      } else {
        const crawlSplay = crawlBlend * 0.42;
        limb.shoulderPivot.rotation.x = swing * (0.52 + runFactor * 0.28) - crawlBlend * 0.22;
        limb.shoulderPivot.rotation.z = limb.side * (crawlSplay + lift * 0.14);
        limb.elbowPivot.rotation.x = -lift * 0.45 - crawlBlend * 0.35;
      }
    }

    for (const limb of hindLimbs) {
      const phaseOffset = runFactor > 0.45
        ? Math.PI + (limb.side === 1 ? 0.18 : 0)
        : (limb.side === 1 ? 0 : Math.PI); // Opposite to forelimb on same side
      const phase = elapsed * gaitFreq + phaseOffset;
      const swing = Math.sin(phase) * moveFactor;
      const lift = Math.max(0, Math.cos(phase)) * moveFactor;

      if (!isGrounded) {
        // Jump (Small Burst): Hind legs push & trail back
        limb.shoulderPivot.rotation.x = THREE.MathUtils.damp(limb.shoulderPivot.rotation.x, 0.68, 12, dt);
        limb.elbowPivot.rotation.x = THREE.MathUtils.damp(limb.elbowPivot.rotation.x, -0.35, 12, dt);
      } else {
        const crawlSplay = crawlBlend * 0.36;
        limb.shoulderPivot.rotation.x = swing * (0.55 + runFactor * 0.3) + crawlBlend * 0.18;
        limb.shoulderPivot.rotation.z = limb.side * (crawlSplay + lift * 0.12);
        limb.elbowPivot.rotation.x = lift * 0.42;
      }
    }

    // Slender tail balance sway
    tailSegments.forEach((seg, idx) => {
      const lag = idx * 0.55;
      seg.rotation.y =
        Math.sin(elapsed * (2.3 + moveFactor * 4.2) - lag) * (0.09 + moveFactor * 0.18) -
        turnRate * 0.2;
      seg.rotation.x = 0.08 + Math.cos(elapsed * 1.9 - lag) * 0.05 + (!isGrounded ? -0.15 : 0);
    });

    if (evolution.biolumLevel > 0) {
      const pulse = 0.85 + Math.sin(elapsed * 2.5) * 0.18;
      biolumLight.intensity = (2.4 + Math.min(1.4, evolution.biolumLevel * 0.45)) * pulse;
    }

    if (customMouthNode) {
      customMouthNode.scale.setScalar(1 + dilation * 0.32);
    }
    if (customTongueNode) {
      customTongueNode.position.y = ext * 0.22;
      customTongueNode.scale.set(1 + ext * 0.2, 1 + ext * 1.6, 1 + ext * 0.2);
    }

    contactShadow.scale.setScalar(Math.max(0.5, 1 - Math.max(0, bodyPivot.position.y - 0.44) * 0.3));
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
      customMouthNode = null;
      customTongueNode = null;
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
        const lowerName = child.name.toLowerCase();
        if (!customMouthNode && lowerName.includes('mouth')) customMouthNode = child;
        if (!customTongueNode && lowerName.includes('tongue')) customTongueNode = child;
        if ((child as THREE.Mesh).isMesh) {
          const mesh = child as THREE.Mesh;
          mesh.castShadow = true;
          mesh.receiveShadow = true;
          const matName = (mesh.material as THREE.Material | undefined)?.name?.toLowerCase() ?? '';
          if (matName.includes('eye') || lowerName.includes('eye')) {
            mesh.material = materials.oralisEye;
          } else if (matName.includes('mouth') || lowerName.includes('mouth')) {
            mesh.material = materials.oralisMouthMucosa;
          } else if (matName.includes('tongue') || lowerName.includes('tongue')) {
            mesh.material = materials.oralisTongue;
          } else {
            mesh.material = materials.oralisSkin;
          }
        }
      });

      customMeshRoot.add(model);
      customMeshRoot.visible = true;
      proceduralPartsRoot.visible = false;
    } finally {
      URL.revokeObjectURL(url);
    }
  };

  const restoreProceduralMesh = () => {
    customMeshRoot.visible = false;
    proceduralPartsRoot.visible = true;
    customMouthNode = null;
    customTongueNode = null;
  };

  const dispose = () => {
    geometriesToDispose.forEach((g) => g.dispose());
    cavityMat.dispose();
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
    updateAnimation,
    applyEvolutionVisuals,
    loadCustomGLB,
    restoreProceduralMesh,
    dispose,
  };
}
