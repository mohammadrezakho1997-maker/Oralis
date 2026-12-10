import * as THREE from 'three';

export interface BoneRestInfo {
  name: string;
  index: number;
  bone: THREE.Bone;
  bindLocalPos: THREE.Vector3;
  bindLocalQuat: THREE.Quaternion;
  bindWorldPos: THREE.Vector3;
  bindWorldQuat: THREE.Quaternion;
  invBindWorldQuat: THREE.Quaternion;
}

export interface RigRepairReport {
  boneCount: number;
  vertexCount: number;
  triangleCount: number;
  fixedBones: string[];
  zeroWeightVertices: number;
  unnormalizedVertices: number;
  crossSideBleedVertices: number;
  deadBonesBefore: string[];
  deadBonesAfter: string[];
  tailCentroidBefore: [number, number, number];
  tailCentroidAfter: [number, number, number];
  rightArmSymmetryErrorBefore: number;
  rightArmSymmetryErrorAfter: number;
}

export interface RepairedLittleCupRig {
  sceneRoot: THREE.Group;
  skinnedMesh: THREE.SkinnedMesh;
  skeleton: THREE.Skeleton;
  boneMap: Map<string, BoneRestInfo>;
  report: RigRepairReport;
  /**
   * Converts a character-space delta quaternion (+X left, +Y up, +Z forward)
   * into the exact bone-local quaternion relative to the repaired bind pose.
   */
  charDeltaToLocalQuat: (boneName: string, charDelta: THREE.Quaternion, out?: THREE.Quaternion) => THREE.Quaternion;
}

interface BoneSegment {
  boneIdx: number;
  name: string;
  a: THREE.Vector3;
  b: THREE.Vector3;
  radius: number;
  weightBias: number;
  region: 'mid' | 'leftArm' | 'rightArm' | 'leftLeg' | 'rightLeg' | 'tail' | 'head' | 'neck' | 'chin' | 'crown' | 'nose' | 'belly';
}

// Target anatomical world positions for repaired/broken joints (in model-root space)
const TAIL_CHAIN_WORLD: Record<string, [number, number, number]> = {
  Tail_Base: [0.0, -0.175, -0.035],
  Tail_Mid: [0.0, -0.228, -0.115],
  Tail_Mid001: [0.0, -0.256, -0.169],
  Tail_Mid002: [0.0, -0.275, -0.214],
  Tail_Mid003: [0.0, -0.293, -0.262],
  Tail_Tip: [0.0, -0.308, -0.313],
};

const HEAD_SPINE_WORLD_OVERRIDE: Record<string, [number, number, number]> = {
  Spine_3: [0.0, 0.038, 0.048],
  Spine_4: [0.0, 0.072, 0.052],
  Head: [0.0, 0.105, 0.055],
  Nose: [0.0, 0.245, 0.165],
  Headtip: [0.0, 0.435, 0.065],
  Chin: [0.0, 0.115, 0.12],
  Chin_Tip: [0.0, 0.11, 0.205],
};

function distPointToSegmentSq(
  px: number,
  py: number,
  pz: number,
  ax: number,
  ay: number,
  az: number,
  bx: number,
  by: number,
  bz: number
): number {
  const abx = bx - ax;
  const aby = by - ay;
  const abz = bz - az;
  const apx = px - ax;
  const apy = py - ay;
  const apz = pz - az;
  const abLenSq = abx * abx + aby * aby + abz * abz;
  if (abLenSq < 1e-10) {
    return apx * apx + apy * apy + apz * apz;
  }
  const t = Math.max(0, Math.min(1, (apx * abx + apy * aby + apz * abz) / abLenSq));
  const cx = ax + abx * t - px;
  const cy = ay + aby * t - py;
  const cz = az + abz * t - pz;
  return cx * cx + cy * cy + cz * cz;
}

/**
 * Inspects, repairs, and verifies the Little Cup GLB skeleton and skin weights.
 * Keeps `public/models/little-cup-rigged.glb` byte-for-byte intact on disk while
 * deterministically fixing:
 * 1. Misplaced Tail_Base..Tail_Tip chain (which previously overlapped the right arm)
 * 2. Asymmetric/shifted Front_Leg_*_R forelimb chain (mirrored from L across X=0)
 * 3. Slight X symmetry offsets on midline/hindleg bones
 * 4. Spine_3, Spine_4, Head, Nose, Headtip, Chin anatomical pivots
 * 5. Smooth anatomical skin weights for all 120,309 vertices eliminating the 15,584
 *    arm-stolen vertices, 324 cross-side bleed vertices, and dead bones.
 */
export function inspectAndRepairLittleCupRig(sceneRoot: THREE.Group): RepairedLittleCupRig {
  let skinnedMesh: THREE.SkinnedMesh | null = null;
  sceneRoot.traverse((obj) => {
    if (!skinnedMesh && (obj as THREE.SkinnedMesh).isSkinnedMesh) {
      skinnedMesh = obj as THREE.SkinnedMesh;
    }
  });

  if (!skinnedMesh) {
    throw new Error('Little Cup GLB does not contain a SkinnedMesh.');
  }

  const mesh: THREE.SkinnedMesh = skinnedMesh;
  const skeleton = mesh.skeleton;
  const bones = skeleton.bones;
  const geom = mesh.geometry;
  const posAttr = geom.getAttribute('position') as THREE.BufferAttribute;
  const skinIdxAttr = geom.getAttribute('skinIndex') as THREE.BufferAttribute;
  const skinWgtAttr = geom.getAttribute('skinWeight') as THREE.BufferAttribute;

  const vertexCount = posAttr.count;
  const triangleCount = geom.index ? Math.floor(geom.index.count / 3) : Math.floor(vertexCount / 3);

  // Build quick lookup from bone name -> bone & index
  const nameToIndex = new Map<string, number>();
  bones.forEach((b, idx) => nameToIndex.set(b.name, idx));

  sceneRoot.updateMatrixWorld(true);
  mesh.updateMatrixWorld(true);

  // Measure BEFORE diagnostics
  const meshInvWorld = new THREE.Matrix4().copy(mesh.matrixWorld).invert();
  const boneWorldPos = (b: THREE.Bone): THREE.Vector3 => {
    const p = new THREE.Vector3().setFromMatrixPosition(b.matrixWorld);
    return p.applyMatrix4(meshInvWorld);
  };

  const beforeBoneCounts = new Int32Array(bones.length);
  let tailSumX = 0,
    tailSumY = 0,
    tailSumZ = 0,
    tailVerts = 0;

  for (let i = 0; i < vertexCount; i++) {
    const vx = posAttr.getX(i);
    const vy = posAttr.getY(i);
    const vz = posAttr.getZ(i);
    for (let k = 0; k < 4; k++) {
      const bi = skinIdxAttr.getComponent(i, k);
      const w = skinWgtAttr.getComponent(i, k);
      if (w > 0.01 && bi < bones.length) {
        beforeBoneCounts[bi]++;
        if (bones[bi].name.startsWith('Tail_Mid')) {
          tailSumX += vx * w;
          tailSumY += vy * w;
          tailSumZ += vz * w;
          tailVerts += w;
        }
      }
    }
  }

  const deadBonesBefore: string[] = [];
  bones.forEach((b, idx) => {
    if (beforeBoneCounts[idx] === 0) deadBonesBefore.push(b.name);
  });

  const tailCentroidBefore: [number, number, number] =
    tailVerts > 0
      ? [tailSumX / tailVerts, tailSumY / tailVerts, tailSumZ / tailVerts]
      : [0, 0, 0];

  const measureRightArmSymmetryError = (): number => {
    const pairs = [
      ['Front_Leg_Shoulder_L', 'Front_Leg_Shoulder_R'],
      ['Front_Leg_Upper_L', 'Front_Leg_Upper_R'],
      ['Front_Leg_Lower_L', 'Front_Leg_Lower_R'],
      ['Hand_L', 'Hand_R'],
    ];
    let totalErr = 0;
    for (const [lName, rName] of pairs) {
      const li = nameToIndex.get(lName);
      const ri = nameToIndex.get(rName);
      if (li === undefined || ri === undefined) continue;
      const lp = boneWorldPos(bones[li]);
      const rp = boneWorldPos(bones[ri]);
      const err = Math.hypot(rp.x + lp.x, rp.y - lp.y, rp.z - lp.z);
      totalErr += err;
    }
    return totalErr / pairs.length;
  };

  const rightArmSymmetryErrorBefore = measureRightArmSymmetryError();

  // Compute desired model-space positions for all 58 bones
  const targetModelPos = new Map<number, THREE.Vector3>();
  bones.forEach((b, idx) => {
    targetModelPos.set(idx, boneWorldPos(b));
  });

  const fixedBones: string[] = [];

  // 1. Center midline bones strictly on X = 0
  const midlineNames = [
    'root',
    'Hips',
    'Spine_1',
    'Spine_2',
    'Spine_2001',
    'Spine_3',
    'Spine_4',
    'Head',
    'Nose',
    'Headtip',
    'Chin',
    'Chin_Tip',
    'Stomach',
    'Stomach_tip',
  ];
  for (const name of midlineNames) {
    const idx = nameToIndex.get(name);
    if (idx === undefined) continue;
    const p = targetModelPos.get(idx)!;
    if (Math.abs(p.x) > 0.0001) fixedBones.push(name);
    p.x = 0;
    if (HEAD_SPINE_WORLD_OVERRIDE[name]) {
      const [ox, oy, oz] = HEAD_SPINE_WORLD_OVERRIDE[name];
      p.set(ox, oy, oz);
      if (!fixedBones.includes(name)) fixedBones.push(name);
    }
  }

  // 2. Repair Tail chain onto the true rear tail geometry (-Z)
  for (const [name, [tx, ty, tz]] of Object.entries(TAIL_CHAIN_WORLD)) {
    const idx = nameToIndex.get(name);
    if (idx === undefined) continue;
    targetModelPos.get(idx)!.set(tx, ty, tz);
    fixedBones.push(name);
  }

  // 3. Mirror Left Forelimb & Left Hindlimb onto Right side cleanly across X=0
  const mirrorPairs: Array<[string, string]> = [
    ['Front_Leg_Shoulder_L', 'Front_Leg_Shoulder_R'],
    ['Front_Leg_Upper_L', 'Front_Leg_Upper_R'],
    ['Front_Leg_Lower_L', 'Front_Leg_Lower_R'],
    ['Hand_L', 'Hand_R'],
    ['Thumb_01_L', 'Thumb_01_R'],
    ['Thumb_02_L', 'Thumb_02_R'],
    ['Thumb_Tip_L', 'Thumb_Tip_R'],
    ['Finger_Index_L', 'Finger_Index_R'],
    ['Finger_Index_Tip_L', 'Finger_Index_Tip_R'],
    ['Finger_Pinky_01_L', 'Finger_Pinky_01_R'],
    ['Finger_Pinky_Tip_L', 'Finger_Pinky_Tip_R'],
    ['Back_Leg_Pelvis_L', 'Back_Leg_Pelvis_R'],
    ['Back_Leg_Upper_L', 'Back_Leg_Upper_R'],
    ['Back_Leg_Lower_L', 'Back_Leg_Lower_R'],
    ['Back_Leg_Ankle_L', 'Back_Leg_Ankle_R'],
    ['Back_Leg_Foot_L', 'Back_Leg_Foot_R'],
    ['Back_Leg_Foot_1_L', 'Back_Leg_Foot_1_R'],
    ['Back_Leg_Foot_2_L', 'Back_Leg_Foot_2_R'],
    ['Back_Leg_Tip_L', 'Back_Leg_Tip_R'],
  ];

  for (const [lName, rName] of mirrorPairs) {
    const li = nameToIndex.get(lName);
    const ri = nameToIndex.get(rName);
    if (li === undefined || ri === undefined) continue;
    const lp = targetModelPos.get(li)!;
    const rp = targetModelPos.get(ri)!;
    if (rp.distanceTo(new THREE.Vector3(-lp.x, lp.y, lp.z)) > 0.002) {
      fixedBones.push(rName);
    }
    rp.set(-lp.x, lp.y, lp.z);
  }

  // Apply repaired local positions in topological order (parent always appears before child)
  // First normalize Tail local quaternions so parent->child rotations don't carry old right-arm twist
  for (const name of Object.keys(TAIL_CHAIN_WORLD)) {
    const idx = nameToIndex.get(name);
    if (idx === undefined) continue;
    if (name === 'Tail_Base') {
      bones[idx].quaternion.set(0, 0, 0, 1);
    } else {
      bones[idx].quaternion.set(0, 0, 0, 1);
    }
  }

  // Convert desired model-space positions back to local parent positions cleanly top-down
  const setBonePositionsTopDown = (node: THREE.Object3D) => {
    node.updateMatrixWorld(false);
    if ((node as THREE.Bone).isBone) {
      const idx = nameToIndex.get(node.name);
      if (idx !== undefined && node.parent) {
        const desiredModelPos = targetModelPos.get(idx)!.clone();
        const desiredWorldPos = desiredModelPos.applyMatrix4(mesh.matrixWorld);
        node.parent.updateMatrixWorld(false);
        const parentInv = new THREE.Matrix4().copy(node.parent.matrixWorld).invert();
        desiredWorldPos.applyMatrix4(parentInv);
        node.position.copy(desiredWorldPos);
        node.updateMatrixWorld(false);
      }
    }
    for (const child of node.children) {
      setBonePositionsTopDown(child);
    }
  };
  setBonePositionsTopDown(sceneRoot);
  sceneRoot.updateMatrixWorld(true);

  const rightArmSymmetryErrorAfter = measureRightArmSymmetryError();

  // Build anatomical bone capsules for skinning
  const getPos = (name: string): THREE.Vector3 => {
    const idx = nameToIndex.get(name);
    return idx !== undefined ? targetModelPos.get(idx)!.clone() : new THREE.Vector3();
  };

  const makeSeg = (
    name: string,
    endName: string | THREE.Vector3,
    radius: number,
    weightBias: number,
    region: BoneSegment['region']
  ): BoneSegment | null => {
    const boneIdx = nameToIndex.get(name);
    if (boneIdx === undefined) return null;
    const a = getPos(name);
    const b = typeof endName === 'string' ? getPos(endName) : endName.clone();
    return { boneIdx, name, a, b, radius, weightBias, region };
  };

  const segments: BoneSegment[] = [];
  const pushSeg = (s: BoneSegment | null) => {
    if (s) segments.push(s);
  };

  // Spine & Belly
  pushSeg(makeSeg('Hips', 'Spine_1', 0.14, 0.9, 'mid'));
  pushSeg(makeSeg('Spine_1', 'Spine_2', 0.15, 1.0, 'mid'));
  pushSeg(makeSeg('Spine_2', 'Spine_2001', 0.15, 1.05, 'mid'));
  pushSeg(makeSeg('Spine_2001', 'Spine_3', 0.14, 1.0, 'mid'));
  pushSeg(makeSeg('Spine_3', 'Spine_4', 0.125, 1.05, 'neck'));
  pushSeg(makeSeg('Spine_4', 'Head', 0.115, 1.1, 'neck'));
  pushSeg(makeSeg('Stomach', 'Stomach_tip', 0.085, 1.15, 'belly'));
  pushSeg(makeSeg('Stomach_tip', new THREE.Vector3(0, -0.18, 0.095), 0.075, 1.0, 'belly'));

  // Head / Cranium / Crown / Chin
  pushSeg(makeSeg('Head', new THREE.Vector3(0, 0.30, 0.09), 0.28, 1.65, 'head'));
  pushSeg(makeSeg('Nose', new THREE.Vector3(0, 0.255, 0.26), 0.085, 0.75, 'nose'));
  pushSeg(makeSeg('Headtip', new THREE.Vector3(0, 0.485, 0.06), 0.135, 0.88, 'crown'));
  pushSeg(makeSeg('Chin', 'Chin_Tip', 0.075, 0.95, 'chin'));
  pushSeg(makeSeg('Chin_Tip', new THREE.Vector3(0, 0.12, 0.25), 0.065, 0.9, 'chin'));

  // Tail
  pushSeg(makeSeg('Tail_Base', 'Tail_Mid', 0.062, 1.1, 'tail'));
  pushSeg(makeSeg('Tail_Mid', 'Tail_Mid001', 0.048, 1.2, 'tail'));
  pushSeg(makeSeg('Tail_Mid001', 'Tail_Mid002', 0.04, 1.25, 'tail'));
  pushSeg(makeSeg('Tail_Mid002', 'Tail_Mid003', 0.034, 1.25, 'tail'));
  pushSeg(makeSeg('Tail_Mid003', 'Tail_Tip', 0.028, 1.3, 'tail'));
  pushSeg(makeSeg('Tail_Tip', new THREE.Vector3(0, -0.312, -0.325), 0.024, 1.3, 'tail'));

  // Left & Right Forelimbs
  for (const side of ['L', 'R'] as const) {
    const reg: BoneSegment['region'] = side === 'L' ? 'leftArm' : 'rightArm';
    const sx = side === 'L' ? 1 : -1;
    pushSeg(makeSeg(`Front_Leg_Shoulder_${side}`, `Front_Leg_Upper_${side}`, 0.072, 1.05, reg));
    pushSeg(makeSeg(`Front_Leg_Upper_${side}`, `Front_Leg_Lower_${side}`, 0.064, 1.2, reg));
    pushSeg(makeSeg(`Front_Leg_Lower_${side}`, `Hand_${side}`, 0.052, 1.25, reg));
    pushSeg(makeSeg(`Hand_${side}`, `Finger_Index_${side}`, 0.042, 1.15, reg));
    pushSeg(makeSeg(`Thumb_01_${side}`, `Thumb_02_${side}`, 0.024, 1.25, reg));
    pushSeg(makeSeg(`Thumb_02_${side}`, `Thumb_Tip_${side}`, 0.022, 1.3, reg));
    pushSeg(
      makeSeg(`Thumb_Tip_${side}`, new THREE.Vector3(sx * 0.26, -0.215, 0.175), 0.02, 1.35, reg)
    );
    pushSeg(makeSeg(`Finger_Index_${side}`, `Finger_Index_Tip_${side}`, 0.022, 1.3, reg));
    pushSeg(
      makeSeg(
        `Finger_Index_Tip_${side}`,
        new THREE.Vector3(sx * 0.345, -0.28, 0.098),
        0.02,
        1.35,
        reg
      )
    );
    pushSeg(makeSeg(`Finger_Pinky_01_${side}`, `Finger_Pinky_Tip_${side}`, 0.02, 1.25, reg));
    pushSeg(
      makeSeg(
        `Finger_Pinky_Tip_${side}`,
        new THREE.Vector3(sx * 0.334, -0.24, 0.052),
        0.018,
        1.35,
        reg
      )
    );
  }

  // Left & Right Hindlimbs
  for (const side of ['L', 'R'] as const) {
    const reg: BoneSegment['region'] = side === 'L' ? 'leftLeg' : 'rightLeg';
    const sx = side === 'L' ? 1 : -1;
    pushSeg(makeSeg(`Back_Leg_Pelvis_${side}`, `Back_Leg_Upper_${side}`, 0.088, 1.0, reg));
    pushSeg(makeSeg(`Back_Leg_Upper_${side}`, `Back_Leg_Lower_${side}`, 0.086, 1.25, reg));
    pushSeg(makeSeg(`Back_Leg_Lower_${side}`, `Back_Leg_Ankle_${side}`, 0.068, 1.25, reg));
    pushSeg(makeSeg(`Back_Leg_Ankle_${side}`, `Back_Leg_Foot_${side}`, 0.056, 1.2, reg));
    pushSeg(makeSeg(`Back_Leg_Foot_${side}`, `Back_Leg_Foot_1_${side}`, 0.052, 1.15, reg));
    pushSeg(makeSeg(`Back_Leg_Foot_1_${side}`, `Back_Leg_Foot_2_${side}`, 0.044, 1.2, reg));
    pushSeg(makeSeg(`Back_Leg_Foot_2_${side}`, `Back_Leg_Tip_${side}`, 0.036, 1.25, reg));
    pushSeg(
      makeSeg(`Back_Leg_Tip_${side}`, new THREE.Vector3(sx * 0.146, -0.492, 0.195), 0.032, 1.3, reg)
    );
  }

  // Ensure skin attributes can hold up to 58 joint indices safely
  const newIndices = new Uint16Array(vertexCount * 4);
  const newWeights = new Float32Array(vertexCount * 4);
  const segScores = new Float32Array(segments.length);

  const rootBoneIdx = nameToIndex.get('root') ?? 0;
  const hipsBoneIdx = nameToIndex.get('Hips') ?? 1;
  const headBoneIdx = nameToIndex.get('Head') ?? 7;

  for (let i = 0; i < vertexCount; i++) {
    const vx = posAttr.getX(i);
    const vy = posAttr.getY(i);
    const vz = posAttr.getZ(i);
    const absX = Math.abs(vx);

    // Region gates based on exact mesh anatomy
    const isTailCone = vz < -0.055 && vy < -0.06 && absX < Math.max(0.025, 0.068 - (-0.055 - vz) * 0.14);
    const isStrongHead = vy > 0.125 || (vy > 0.08 && vz > 0.125 && absX < 0.14);
    const isNeckBand = vy >= 0.05 && vy <= 0.145 && absX < 0.135;
    const isChinZone = vy >= 0.065 && vy <= 0.168 && vz > 0.135 && absX < 0.095;
    const isCrownZone = vy > 0.365 && Math.hypot(vx, vz - 0.06) < 0.215;
    const isNoseZone = vy >= 0.175 && vy <= 0.31 && vz > 0.17 && absX < 0.085;
    const isBellyZone = vy >= -0.22 && vy <= 0.04 && vz > 0.035 && absX < 0.095;

    let bestIdx0 = 0,
      bestIdx1 = 0,
      bestIdx2 = 0,
      bestIdx3 = 0;
    let bestW0 = 0,
      bestW1 = 0,
      bestW2 = 0,
      bestW3 = 0;

    for (let sIdx = 0; sIdx < segments.length; sIdx++) {
      const seg = segments[sIdx];

      // Side symmetry strict wall
      if (vx > 0.022 && (seg.region === 'rightArm' || seg.region === 'rightLeg')) continue;
      if (vx < -0.022 && (seg.region === 'leftArm' || seg.region === 'leftLeg')) continue;

      // Tail vs Limb/Torso isolation
      if (seg.region === 'tail') {
        if (!isTailCone && !(vz < -0.03 && vy < -0.06 && absX < 0.075)) continue;
      } else if (isTailCone && vz < -0.105) {
        continue;
      }

      // Cranium/Neck isolation
      if (isStrongHead && vy > 0.145) {
        if (
          seg.region !== 'head' &&
          seg.region !== 'chin' &&
          seg.region !== 'crown' &&
          seg.region !== 'nose'
        ) {
          continue;
        }
      }
      if (
        (seg.region === 'head' ||
          seg.region === 'chin' ||
          seg.region === 'crown' ||
          seg.region === 'nose') &&
        vy < 0.06
      ) {
        continue;
      }

      if (seg.region === 'chin' && !isChinZone) continue;
      if (seg.region === 'crown' && !isCrownZone) continue;
      if (seg.region === 'nose' && !isNoseZone) continue;
      if (seg.region === 'belly' && !isBellyZone) continue;
      if (seg.region === 'neck' && vy > 0.16 && !isNeckBand) continue;

      // Forelimb vs Hindlimb vertical/lateral guard
      if ((seg.region === 'leftLeg' || seg.region === 'rightLeg') && vy > -0.09) continue;
      if ((seg.region === 'leftArm' || seg.region === 'rightArm') && vy < -0.31) continue;

      const d2 = distPointToSegmentSq(
        vx,
        vy,
        vz,
        seg.a.x,
        seg.a.y,
        seg.a.z,
        seg.b.x,
        seg.b.y,
        seg.b.z
      );
      const r2 = seg.radius * seg.radius;
      let score = Math.exp(-d2 / (2.0 * r2)) * seg.weightBias;

      // Extra smooth transition weighting at neck (Spine_4 <-> Head)
      if (seg.region === 'neck' && isNeckBand) {
        score *= 1.15;
      }
      if (seg.region === 'head' && isStrongHead) {
        // Keep skull crisp & cohesive so facial proportions never mush
        score = Math.max(score, 0.72 * Math.min(1, (vy - 0.08) / 0.08));
      }
      if (seg.region === 'tail' && isTailCone) {
        score *= 2.4;
      }

      segScores[sIdx] = score;
      if (score <= 1e-5) continue;

      // Insert into top 4
      if (score > bestW0) {
        bestW3 = bestW2;
        bestIdx3 = bestIdx2;
        bestW2 = bestW1;
        bestIdx2 = bestIdx1;
        bestW1 = bestW0;
        bestIdx1 = bestIdx0;
        bestW0 = score;
        bestIdx0 = seg.boneIdx;
      } else if (score > bestW1) {
        bestW3 = bestW2;
        bestIdx3 = bestIdx2;
        bestW2 = bestW1;
        bestIdx2 = bestIdx1;
        bestW1 = score;
        bestIdx1 = seg.boneIdx;
      } else if (score > bestW2) {
        bestW3 = bestW2;
        bestIdx3 = bestIdx2;
        bestW2 = score;
        bestIdx2 = seg.boneIdx;
      } else if (score > bestW3) {
        bestW3 = score;
        bestIdx3 = seg.boneIdx;
      }
    }

    // Deduplicate same-bone hits cleanly if a bone has multiple segments (none should, but guard)
    // and fallback if isolated vertex
    let sum = bestW0 + bestW1 + bestW2 + bestW3;
    if (sum < 1e-6) {
      bestIdx0 = vy > 0.1 ? headBoneIdx : vy < -0.45 ? rootBoneIdx : hipsBoneIdx;
      bestW0 = 1;
      bestW1 = 0;
      bestW2 = 0;
      bestW3 = 0;
      sum = 1;
    }

    // Prune tiny dust (< 2%) to sharpen articulation
    const inv = 1 / sum;
    let w0 = bestW0 * inv;
    let w1 = bestW1 * inv;
    let w2 = bestW2 * inv;
    let w3 = bestW3 * inv;
    if (w3 < 0.025) w3 = 0;
    if (w2 < 0.025) w2 = 0;
    if (w1 < 0.02) w1 = 0;
    const finalSum = w0 + w1 + w2 + w3 || 1;

    const base = i * 4;
    newIndices[base] = bestIdx0;
    newIndices[base + 1] = bestIdx1;
    newIndices[base + 2] = bestIdx2;
    newIndices[base + 3] = bestIdx3;
    newWeights[base] = w0 / finalSum;
    newWeights[base + 1] = w1 / finalSum;
    newWeights[base + 2] = w2 / finalSum;
    newWeights[base + 3] = w3 / finalSum;
  }

  geom.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(newIndices, 4));
  geom.setAttribute('skinWeight', new THREE.Float32BufferAttribute(newWeights, 4));

  // Rebind skeleton cleanly so bind poses match the repaired bone matrices with zero distortion
  mesh.updateMatrixWorld(true);
  skeleton.calculateInverses();
  mesh.bind(skeleton, mesh.matrixWorld);
  skeleton.pose();

  // Compute accurate padded bounding sphere so SkinnedMesh frustum culling never clips animated poses
  geom.computeBoundingBox();
  geom.computeBoundingSphere();
  if (geom.boundingSphere) {
    geom.boundingSphere.radius *= 1.35;
  }

  // AFTER diagnostics verification
  const afterBoneCounts = new Int32Array(bones.length);
  let zeroWeightVertices = 0;
  let unnormalizedVertices = 0;
  let crossSideBleedVertices = 0;
  let afterTailX = 0,
    afterTailY = 0,
    afterTailZ = 0,
    afterTailW = 0;

  for (let i = 0; i < vertexCount; i++) {
    const vx = posAttr.getX(i);
    const vy = posAttr.getY(i);
    const vz = posAttr.getZ(i);
    let wSum = 0;
    for (let k = 0; k < 4; k++) {
      const bi = newIndices[i * 4 + k];
      const w = newWeights[i * 4 + k];
      wSum += w;
      if (w > 0.01 && bi < bones.length) {
        afterBoneCounts[bi]++;
        const bname = bones[bi].name;
        if (bname.startsWith('Tail_Mid')) {
          afterTailX += vx * w;
          afterTailY += vy * w;
          afterTailZ += vz * w;
          afterTailW += w;
        }
        if (w > 0.25 && Math.abs(vx) > 0.04) {
          if ((vx > 0 && bname.endsWith('_R')) || (vx < 0 && bname.endsWith('_L'))) {
            crossSideBleedVertices++;
          }
        }
      }
    }
    if (wSum < 0.001) zeroWeightVertices++;
    if (Math.abs(wSum - 1.0) > 0.01) unnormalizedVertices++;
  }

  const deadBonesAfter: string[] = [];
  bones.forEach((b, idx) => {
    if (afterBoneCounts[idx] === 0 && b.name !== 'root') {
      deadBonesAfter.push(b.name);
    }
  });

  const tailCentroidAfter: [number, number, number] =
    afterTailW > 0
      ? [afterTailX / afterTailW, afterTailY / afterTailW, afterTailZ / afterTailW]
      : [0, 0, 0];

  // Build Rest Info Map for character-space animation authoring
  sceneRoot.updateMatrixWorld(true);
  const rootWorldQuat = new THREE.Quaternion();
  sceneRoot.getWorldQuaternion(rootWorldQuat);
  const invRootWorldQuat = rootWorldQuat.clone().invert();

  const boneMap = new Map<string, BoneRestInfo>();
  bones.forEach((bone, index) => {
    const wq = new THREE.Quaternion();
    const wp = new THREE.Vector3();
    bone.getWorldQuaternion(wq);
    bone.getWorldPosition(wp);
    // Express world orientation relative to sceneRoot so clips work regardless of sceneRoot world transform
    const charWorldQuat = invRootWorldQuat.clone().multiply(wq);
    boneMap.set(bone.name, {
      name: bone.name,
      index,
      bone,
      bindLocalPos: bone.position.clone(),
      bindLocalQuat: bone.quaternion.clone(),
      bindWorldPos: wp,
      bindWorldQuat: charWorldQuat,
      invBindWorldQuat: charWorldQuat.clone().invert(),
    });
  });

  const _tmpQuat = new THREE.Quaternion();
  const charDeltaToLocalQuat = (
    boneName: string,
    charDelta: THREE.Quaternion,
    out?: THREE.Quaternion
  ): THREE.Quaternion => {
    const target = out ?? new THREE.Quaternion();
    const info = boneMap.get(boneName);
    if (!info) {
      return target.identity();
    }
    // Q_local = bindLocalQuat * (invBindWorldQuat * charDelta * bindWorldQuat)
    _tmpQuat
      .copy(info.invBindWorldQuat)
      .multiply(charDelta)
      .multiply(info.bindWorldQuat);
    return target.copy(info.bindLocalQuat).multiply(_tmpQuat).normalize();
  };

  return {
    sceneRoot,
    skinnedMesh: mesh,
    skeleton,
    boneMap,
    report: {
      boneCount: bones.length,
      vertexCount,
      triangleCount,
      fixedBones,
      zeroWeightVertices,
      unnormalizedVertices,
      crossSideBleedVertices,
      deadBonesBefore,
      deadBonesAfter,
      tailCentroidBefore,
      tailCentroidAfter,
      rightArmSymmetryErrorBefore,
      rightArmSymmetryErrorAfter,
    },
    charDeltaToLocalQuat,
  };
}
