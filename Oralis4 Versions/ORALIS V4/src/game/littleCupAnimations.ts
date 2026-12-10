import * as THREE from 'three';
import { RepairedLittleCupRig } from './littleCupRigRepair';

export type OralisAnimName =
  | 'Idle'
  | 'Walk'
  | 'Run'
  | 'Sprint'
  | 'Jump'
  | 'Landing'
  | 'Fall'
  | 'Crawl'
  | 'Swim'
  | 'Roar'
  | 'Hit'
  | 'Death'
  | 'Turn left'
  | 'Turn right'
  | 'Look around'
  | 'Curious reaction'
  | 'Happy reaction'
  | 'Surprised reaction';

export const ALL_ANIMATION_NAMES: OralisAnimName[] = [
  'Idle',
  'Walk',
  'Run',
  'Sprint',
  'Jump',
  'Landing',
  'Fall',
  'Crawl',
  'Swim',
  'Roar',
  'Hit',
  'Death',
  'Turn left',
  'Turn right',
  'Look around',
  'Curious reaction',
  'Happy reaction',
  'Surprised reaction',
];

export interface BonePoseSample {
  /** Character-space Euler [rx, ry, rz] in radians (+X pitch forward/down, +Y yaw left, +Z roll) */
  rot?: Record<string, [number, number, number]>;
  /** Hips world-space translation delta [dx, dy, dz] from bind height */
  hipsOffset?: [number, number, number];
}

const _euler = new THREE.Euler(0, 0, 0, 'YXZ');
const _charQuat = new THREE.Quaternion();
const _localQuat = new THREE.Quaternion();
const _vec = new THREE.Vector3();

function buildClipFromSampler(
  rig: RepairedLittleCupRig,
  name: OralisAnimName,
  duration: number,
  fps: number,
  loop: boolean,
  sampler: (u: number, phase: number) => BonePoseSample
): THREE.AnimationClip {
  const numFrames = Math.max(4, Math.round(duration * fps));
  const times = new Float32Array(numFrames + 1);
  for (let i = 0; i <= numFrames; i++) {
    times[i] = (i / numFrames) * duration;
  }

  // First sample frame 0 to discover all animated bone names
  const boneSet = new Set<string>();
  const samples: BonePoseSample[] = new Array(numFrames + 1);
  for (let i = 0; i <= numFrames; i++) {
    const u = loop && i === numFrames ? 0 : i / numFrames;
    const sample = sampler(u, u * Math.PI * 2);
    samples[i] = sample;
    if (sample.rot) {
      for (const bName of Object.keys(sample.rot)) {
        if (rig.boneMap.has(bName)) boneSet.add(bName);
      }
    }
  }

  const tracks: THREE.KeyframeTrack[] = [];

  // Always author clean Hips position track anchored around bindLocalPos
  const hipsInfo = rig.boneMap.get('Hips');
  const rootInfo = rig.boneMap.get('root');
  if (hipsInfo && rootInfo) {
    const invRootWorld = rootInfo.bindWorldQuat.clone().invert();
    const posValues = new Float32Array((numFrames + 1) * 3);
    for (let i = 0; i <= numFrames; i++) {
      const off = samples[i].hipsOffset ?? [0, 0, 0];
      _vec.set(off[0], off[1], off[2]).applyQuaternion(invRootWorld);
      posValues[i * 3] = hipsInfo.bindLocalPos.x + _vec.x;
      posValues[i * 3 + 1] = hipsInfo.bindLocalPos.y + _vec.y;
      posValues[i * 3 + 2] = hipsInfo.bindLocalPos.z + _vec.z;
    }
    tracks.push(new THREE.VectorKeyframeTrack('Hips.position', times, posValues));
  }

  // Quaternion tracks for every touched bone
  for (const bName of boneSet) {
    const qValues = new Float32Array((numFrames + 1) * 4);
    for (let i = 0; i <= numFrames; i++) {
      const r = samples[i].rot?.[bName];
      if (r) {
        _euler.set(r[0], r[1], r[2], 'YXZ');
        _charQuat.setFromEuler(_euler);
      } else {
        _charQuat.identity();
      }
      rig.charDeltaToLocalQuat(bName, _charQuat, _localQuat);
      // Ensure shortest-path hemisphere continuity across consecutive keyframes
      if (i > 0) {
        const prevDot =
          qValues[(i - 1) * 4] * _localQuat.x +
          qValues[(i - 1) * 4 + 1] * _localQuat.y +
          qValues[(i - 1) * 4 + 2] * _localQuat.z +
          qValues[(i - 1) * 4 + 3] * _localQuat.w;
        if (prevDot < 0) {
          _localQuat.set(-_localQuat.x, -_localQuat.y, -_localQuat.z, -_localQuat.w);
        }
      }
      qValues[i * 4] = _localQuat.x;
      qValues[i * 4 + 1] = _localQuat.y;
      qValues[i * 4 + 2] = _localQuat.z;
      qValues[i * 4 + 3] = _localQuat.w;
    }
    tracks.push(new THREE.QuaternionKeyframeTrack(`${bName}.quaternion`, times, qValues));
  }

  return new THREE.AnimationClip(name, duration, tracks);
}

function easeOutCubic(t: number): number {
  const k = Math.max(0, Math.min(1, t));
  return 1 - Math.pow(1 - k, 3);
}

function easeInOutSine(t: number): number {
  const k = Math.max(0, Math.min(1, t));
  return -(Math.cos(Math.PI * k) - 1) / 2;
}

function bell(t: number, start: number, peak: number, end: number): number {
  if (t <= start || t >= end) return 0;
  if (t < peak) return easeInOutSine((t - start) / Math.max(0.0001, peak - start));
  return 1 - easeInOutSine((t - peak) / Math.max(0.0001, end - peak));
}

/**
 * Generates all 18 production animation clips calibrated strictly to the
 * repaired 58-joint Little Cup skeleton. Every clip runs purely in-place
 * (zero forward/side root-motion drift; locomotion distance is driven cleanly
 * by OralisCharacterController with matched cycle speed).
 */
export function buildAllLittleCupAnimations(
  rig: RepairedLittleCupRig
): Map<OralisAnimName, THREE.AnimationClip> {
  const clips = new Map<OralisAnimName, THREE.AnimationClip>();

  // 1. IDLE (2.4s calm organic breathing + alert micro-curiosity + subtle tail sway)
  clips.set(
    'Idle',
    buildClipFromSampler(rig, 'Idle', 2.4, 24, true, (_u, p) => {
      const b = Math.sin(p);
      const b2 = Math.sin(p * 2);
      const c = Math.cos(p);
      return {
        hipsOffset: [Math.sin(p * 0.5) * 0.004, b * 0.008, 0],
        rot: {
          Hips: [b * 0.02, c * 0.018, 0],
          Spine_1: [b * 0.025, 0, 0],
          Spine_2: [-b * 0.03, 0, Math.sin(p) * 0.015],
          Spine_3: [-b * 0.02, 0, 0],
          Spine_4: [b * 0.015, c * 0.03, 0],
          Head: [-0.04 + b * 0.035, Math.sin(p) * 0.075, c * 0.04],
          Stomach: [b * 0.08, 0, 0],
          Stomach_tip: [b * 0.1, 0, 0],
          Front_Leg_Shoulder_L: [0, 0, b * 0.025],
          Front_Leg_Shoulder_R: [0, 0, -b * 0.025],
          Front_Leg_Upper_L: [-0.04 + b * 0.025, 0, 0.04],
          Front_Leg_Upper_R: [-0.04 + b * 0.025, 0, -0.04],
          Front_Leg_Lower_L: [0.05 - b * 0.02, 0, 0],
          Front_Leg_Lower_R: [0.05 - b * 0.02, 0, 0],
          Tail_Base: [0.08 + b2 * 0.04, Math.sin(p) * 0.09, 0],
          Tail_Mid: [0.06 + c * 0.04, Math.sin(p - 0.6) * 0.14, 0],
          Tail_Mid001: [0.04, Math.sin(p - 1.2) * 0.18, 0],
          Tail_Mid002: [0.03, Math.sin(p - 1.8) * 0.2, 0],
          Tail_Tip: [0.02, Math.sin(p - 2.3) * 0.22, 0],
        },
      };
    })
  );

  // 2. WALK (1.0s balanced quadruped diagonal gait — zero foot slide, grounded contact)
  clips.set(
    'Walk',
    buildClipFromSampler(rig, 'Walk', 1.0, 30, true, (_u, p) => {
      // Phase L fore + R hind together vs R fore + L hind
      const pL = p;
      const pR = p + Math.PI;
      const swFL = Math.sin(pL);
      const swFR = Math.sin(pR);
      const liftFL = Math.max(0, Math.cos(pL));
      const liftFR = Math.max(0, Math.cos(pR));

      // Diagonal pairs for hind legs
      const swHL = Math.sin(pR);
      const swHR = Math.sin(pL);
      const liftHL = Math.max(0, Math.cos(pR));
      const liftHR = Math.max(0, Math.cos(pL));

      const doubleBob = Math.abs(Math.sin(p)) * 0.022;
      const swayX = Math.sin(p) * 0.014;

      return {
        hipsOffset: [swayX, doubleBob - 0.008, 0],
        rot: {
          Hips: [0.06 + Math.cos(p * 2) * 0.03, Math.sin(p) * 0.06, Math.cos(p) * 0.035],
          Spine_1: [0.04, -Math.sin(p) * 0.04, 0],
          Spine_2: [0.05, -Math.sin(p) * 0.06, -Math.cos(p) * 0.03],
          Spine_4: [-0.04, Math.sin(p) * 0.04, 0],
          Head: [-0.08 - Math.cos(p * 2) * 0.03, Math.sin(p) * 0.03, -Math.cos(p) * 0.03],
          // Forelimbs (negative X swings leg FORWARD in character space)
          Front_Leg_Shoulder_L: [-swFL * 0.14, 0, liftFL * 0.06],
          Front_Leg_Shoulder_R: [-swFR * 0.14, 0, -liftFR * 0.06],
          Front_Leg_Upper_L: [-swFL * 0.36, 0, 0.06],
          Front_Leg_Upper_R: [-swFR * 0.36, 0, -0.06],
          Front_Leg_Lower_L: [liftFL * 0.48 + swFL * 0.08, 0, 0],
          Front_Leg_Lower_R: [liftFR * 0.48 + swFR * 0.08, 0, 0],
          Hand_L: [-liftFL * 0.32, 0, 0],
          Hand_R: [-liftFR * 0.32, 0, 0],
          // Hindlimbs
          Back_Leg_Pelvis_L: [-swHL * 0.12, 0, 0],
          Back_Leg_Pelvis_R: [-swHR * 0.12, 0, 0],
          Back_Leg_Upper_L: [-swHL * 0.38, 0, 0.04],
          Back_Leg_Upper_R: [-swHR * 0.38, 0, -0.04],
          Back_Leg_Lower_L: [liftHL * 0.46 - swHL * 0.08, 0, 0],
          Back_Leg_Lower_R: [liftHR * 0.46 - swHR * 0.08, 0, 0],
          Back_Leg_Ankle_L: [-liftHL * 0.35, 0, 0],
          Back_Leg_Ankle_R: [-liftHR * 0.35, 0, 0],
          Back_Leg_Foot_L: [liftHL * 0.25, 0, 0],
          Back_Leg_Foot_R: [liftHR * 0.25, 0, 0],
          // Counterbalancing Tail
          Tail_Base: [0.12 + Math.cos(p * 2) * 0.05, -Math.sin(p) * 0.14, 0],
          Tail_Mid: [0.06, -Math.sin(p - 0.5) * 0.18, 0],
          Tail_Mid001: [0.05, -Math.sin(p - 1.0) * 0.22, 0],
          Tail_Mid002: [0.04, -Math.sin(p - 1.5) * 0.24, 0],
          Tail_Tip: [0.04, -Math.sin(p - 2.0) * 0.26, 0],
        },
      };
    })
  );

  // 3. RUN (0.66s agile energetic trot/lope)
  clips.set(
    'Run',
    buildClipFromSampler(rig, 'Run', 0.66, 30, true, (_u, p) => {
      const pL = p;
      const pR = p + Math.PI * 0.72;
      const swFL = Math.sin(pL);
      const swFR = Math.sin(pR);
      const liftFL = Math.max(0, Math.cos(pL));
      const liftFR = Math.max(0, Math.cos(pR));
      const swHL = Math.sin(pL + Math.PI);
      const swHR = Math.sin(pR + Math.PI);
      const liftHL = Math.max(0, Math.cos(pL + Math.PI));
      const liftHR = Math.max(0, Math.cos(pR + Math.PI));
      const gallop = Math.sin(p);

      return {
        hipsOffset: [0, Math.abs(Math.sin(p)) * 0.055 - 0.015, 0],
        rot: {
          Hips: [0.16 + gallop * 0.1, 0, 0],
          Spine_1: [0.08 + gallop * 0.06, 0, 0],
          Spine_2: [0.1 - gallop * 0.08, 0, 0],
          Spine_4: [-0.08, 0, 0],
          Head: [-0.22 - gallop * 0.06, Math.sin(p) * 0.03, 0],
          Front_Leg_Shoulder_L: [-swFL * 0.22, 0, 0.08],
          Front_Leg_Shoulder_R: [-swFR * 0.22, 0, -0.08],
          Front_Leg_Upper_L: [-swFL * 0.54, 0, 0.07],
          Front_Leg_Upper_R: [-swFR * 0.54, 0, -0.07],
          Front_Leg_Lower_L: [liftFL * 0.68, 0, 0],
          Front_Leg_Lower_R: [liftFR * 0.68, 0, 0],
          Hand_L: [-liftFL * 0.42, 0, 0],
          Hand_R: [-liftFR * 0.42, 0, 0],
          Back_Leg_Upper_L: [-swHL * 0.58, 0, 0.05],
          Back_Leg_Upper_R: [-swHR * 0.58, 0, -0.05],
          Back_Leg_Lower_L: [liftHL * 0.62, 0, 0],
          Back_Leg_Lower_R: [liftHR * 0.62, 0, 0],
          Back_Leg_Ankle_L: [-liftHL * 0.45, 0, 0],
          Back_Leg_Ankle_R: [-liftHR * 0.45, 0, 0],
          Tail_Base: [0.18 - gallop * 0.12, Math.sin(p) * 0.12, 0],
          Tail_Mid: [0.08 - gallop * 0.08, Math.sin(p - 0.6) * 0.16, 0],
          Tail_Mid001: [0.04, Math.sin(p - 1.2) * 0.18, 0],
          Tail_Tip: [0.02, Math.sin(p - 1.8) * 0.2, 0],
        },
      };
    })
  );

  // 4. SPRINT (0.48s fast bounding micro-gallop)
  clips.set(
    'Sprint',
    buildClipFromSampler(rig, 'Sprint', 0.48, 30, true, (_u, p) => {
      const bound = Math.sin(p);
      const swF = Math.sin(p);
      const liftF = Math.max(0, Math.cos(p));
      const swH = -Math.sin(p - 0.25);
      const liftH = Math.max(0, Math.cos(p + Math.PI - 0.25));

      return {
        hipsOffset: [0, Math.max(0, Math.sin(p + 0.4)) * 0.085 - 0.02, 0],
        rot: {
          Hips: [0.24 + bound * 0.16, 0, 0],
          Spine_1: [0.12 + bound * 0.12, 0, 0],
          Spine_2: [0.14 - bound * 0.14, 0, 0],
          Spine_3: [-0.06, 0, 0],
          Spine_4: [-0.1, 0, 0],
          Head: [-0.34 - bound * 0.08, 0, 0],
          Front_Leg_Shoulder_L: [-swF * 0.3, 0, 0.1],
          Front_Leg_Shoulder_R: [-swF * 0.3, 0, -0.1],
          Front_Leg_Upper_L: [-swF * 0.72, 0, 0.08],
          Front_Leg_Upper_R: [-Math.sin(p + 0.25) * 0.72, 0, -0.08],
          Front_Leg_Lower_L: [liftF * 0.85, 0, 0],
          Front_Leg_Lower_R: [liftF * 0.82, 0, 0],
          Back_Leg_Upper_L: [-swH * 0.75, 0, 0.06],
          Back_Leg_Upper_R: [-Math.sin(p + Math.PI - 0.05) * 0.75, 0, -0.06],
          Back_Leg_Lower_L: [liftH * 0.78, 0, 0],
          Back_Leg_Lower_R: [liftH * 0.75, 0, 0],
          Back_Leg_Ankle_L: [-liftH * 0.52, 0, 0],
          Back_Leg_Ankle_R: [-liftH * 0.52, 0, 0],
          Tail_Base: [0.26 - bound * 0.18, Math.sin(p) * 0.08, 0],
          Tail_Mid: [0.12 - bound * 0.1, 0, 0],
          Tail_Mid001: [0.06, 0, 0],
          Tail_Tip: [0.04, 0, 0],
        },
      };
    })
  );

  // 5. JUMP (0.65s launch coil -> burst extension -> aerial tuck)
  clips.set(
    'Jump',
    buildClipFromSampler(rig, 'Jump', 0.65, 30, false, (u) => {
      const crouch = bell(u, 0, 0.18, 0.36);
      const launch = easeOutCubic(Math.max(0, (u - 0.18) / 0.82));
      return {
        hipsOffset: [0, -crouch * 0.085 + launch * 0.04, 0],
        rot: {
          Hips: [crouch * 0.28 - launch * 0.22, 0, 0],
          Spine_1: [crouch * 0.12 - launch * 0.1, 0, 0],
          Spine_2: [crouch * 0.14 - launch * 0.12, 0, 0],
          Head: [-crouch * 0.18 - launch * 0.06, 0, 0],
          Front_Leg_Upper_L: [-0.65 * launch + 0.25 * crouch, 0, 0.18 * launch],
          Front_Leg_Upper_R: [-0.65 * launch + 0.25 * crouch, 0, -0.18 * launch],
          Front_Leg_Lower_L: [0.5 * crouch + 0.38 * launch, 0, 0],
          Front_Leg_Lower_R: [0.5 * crouch + 0.38 * launch, 0, 0],
          Back_Leg_Upper_L: [-0.55 * crouch + 0.65 * launch, 0, 0.08],
          Back_Leg_Upper_R: [-0.55 * crouch + 0.65 * launch, 0, -0.08],
          Back_Leg_Lower_L: [0.75 * crouch - 0.35 * launch, 0, 0],
          Back_Leg_Lower_R: [0.75 * crouch - 0.35 * launch, 0, 0],
          Back_Leg_Ankle_L: [-0.4 * crouch + 0.4 * launch, 0, 0],
          Back_Leg_Ankle_R: [-0.4 * crouch + 0.4 * launch, 0, 0],
          Tail_Base: [-0.22 * launch, 0, 0],
          Tail_Mid: [-0.18 * launch, 0, 0],
          Tail_Tip: [-0.14 * launch, 0, 0],
        },
      };
    })
  );

  // 6. FALL (0.60s airborne balance loop)
  clips.set(
    'Fall',
    buildClipFromSampler(rig, 'Fall', 0.6, 24, true, (_u, p) => {
      const f = Math.sin(p);
      return {
        hipsOffset: [0, 0.02 + f * 0.01, 0],
        rot: {
          Hips: [-0.12 + f * 0.04, 0, 0],
          Spine_2: [0.1, 0, 0],
          Head: [0.12 + f * 0.03, 0, 0],
          Front_Leg_Upper_L: [-0.48 + f * 0.12, 0, 0.32],
          Front_Leg_Upper_R: [-0.48 - f * 0.12, 0, -0.32],
          Front_Leg_Lower_L: [0.35, 0, 0],
          Front_Leg_Lower_R: [0.35, 0, 0],
          Back_Leg_Upper_L: [0.35 - f * 0.1, 0, 0.2],
          Back_Leg_Upper_R: [0.35 + f * 0.1, 0, -0.2],
          Back_Leg_Lower_L: [-0.3, 0, 0],
          Back_Leg_Lower_R: [-0.3, 0, 0],
          Tail_Base: [0.3 + f * 0.08, Math.sin(p) * 0.14, 0],
          Tail_Mid: [0.22, Math.cos(p) * 0.18, 0],
          Tail_Tip: [0.16, Math.sin(p) * 0.22, 0],
        },
      };
    })
  );

  // 7. LANDING (0.42s shock absorption squat -> elastic rebound)
  clips.set(
    'Landing',
    buildClipFromSampler(rig, 'Landing', 0.42, 30, false, (u) => {
      const impact = bell(u, 0, 0.28, 0.92);
      return {
        hipsOffset: [0, -impact * 0.105, 0],
        rot: {
          Hips: [impact * 0.24, 0, 0],
          Spine_1: [impact * 0.14, 0, 0],
          Spine_2: [impact * 0.16, 0, 0],
          Head: [-impact * 0.14, 0, 0],
          Front_Leg_Upper_L: [-impact * 0.2, 0, impact * 0.28],
          Front_Leg_Upper_R: [-impact * 0.2, 0, -impact * 0.28],
          Front_Leg_Lower_L: [impact * 0.58, 0, 0],
          Front_Leg_Lower_R: [impact * 0.58, 0, 0],
          Back_Leg_Upper_L: [-impact * 0.48, 0, impact * 0.18],
          Back_Leg_Upper_R: [-impact * 0.48, 0, -impact * 0.18],
          Back_Leg_Lower_L: [impact * 0.72, 0, 0],
          Back_Leg_Lower_R: [impact * 0.72, 0, 0],
          Back_Leg_Ankle_L: [-impact * 0.35, 0, 0],
          Back_Leg_Ankle_R: [-impact * 0.35, 0, 0],
          Tail_Base: [impact * 0.15, 0, 0],
        },
      };
    })
  );

  // 8. CRAWL (1.10s low-profile sneaky creeping gait)
  clips.set(
    'Crawl',
    buildClipFromSampler(rig, 'Crawl', 1.1, 24, true, (_u, p) => {
      const swL = Math.sin(p);
      const swR = Math.sin(p + Math.PI);
      const liftL = Math.max(0, Math.cos(p));
      const liftR = Math.max(0, Math.cos(p + Math.PI));
      return {
        hipsOffset: [Math.sin(p) * 0.015, -0.095 + Math.abs(Math.sin(p)) * 0.012, 0],
        rot: {
          Hips: [0.22, Math.sin(p) * 0.12, Math.cos(p) * 0.05],
          Spine_1: [0.06, -Math.sin(p) * 0.1, 0],
          Spine_2: [0.06, -Math.sin(p) * 0.12, 0],
          Spine_4: [-0.08, Math.sin(p) * 0.08, 0],
          Head: [-0.26, Math.sin(p) * 0.06, -Math.cos(p) * 0.04],
          Front_Leg_Shoulder_L: [0, 0, 0.25],
          Front_Leg_Shoulder_R: [0, 0, -0.25],
          Front_Leg_Upper_L: [-swL * 0.42 - 0.15, 0, 0.32],
          Front_Leg_Upper_R: [-swR * 0.42 - 0.15, 0, -0.32],
          Front_Leg_Lower_L: [0.35 + liftL * 0.3, 0, -0.15],
          Front_Leg_Lower_R: [0.35 + liftR * 0.3, 0, 0.15],
          Back_Leg_Upper_L: [-swR * 0.38 - 0.25, 0, 0.28],
          Back_Leg_Upper_R: [-swL * 0.38 - 0.25, 0, -0.28],
          Back_Leg_Lower_L: [0.42 + liftR * 0.28, 0, 0],
          Back_Leg_Lower_R: [0.42 + liftL * 0.28, 0, 0],
          Tail_Base: [0.04, -Math.sin(p) * 0.18, 0],
          Tail_Mid: [0.02, -Math.sin(p - 0.7) * 0.22, 0],
          Tail_Mid001: [0.02, -Math.sin(p - 1.4) * 0.25, 0],
          Tail_Tip: [0.02, -Math.sin(p - 2.1) * 0.28, 0],
        },
      };
    })
  );

  // 9. SWIM (0.95s buoyant horizontal aquatic paddle + undulating tail)
  clips.set(
    'Swim',
    buildClipFromSampler(rig, 'Swim', 0.95, 24, true, (_u, p) => {
      const strokeL = Math.sin(p);
      const strokeR = Math.sin(p + Math.PI);
      const kick = Math.sin(p * 2);
      return {
        hipsOffset: [0, Math.sin(p * 2) * 0.022 + 0.02, 0],
        rot: {
          Hips: [0.34 + Math.cos(p * 2) * 0.05, Math.sin(p) * 0.1, 0],
          Spine_1: [0.08, -Math.sin(p) * 0.12, 0],
          Spine_2: [0.08, -Math.sin(p - 0.5) * 0.14, 0],
          Spine_4: [-0.14, 0, 0],
          Head: [-0.42, Math.sin(p) * 0.05, 0],
          Front_Leg_Shoulder_L: [-strokeL * 0.25, 0, 0.22],
          Front_Leg_Shoulder_R: [-strokeR * 0.25, 0, -0.22],
          Front_Leg_Upper_L: [-0.35 - strokeL * 0.45, Math.cos(p) * 0.22, 0.28],
          Front_Leg_Upper_R: [-0.35 - strokeR * 0.45, -Math.cos(p + Math.PI) * 0.22, -0.28],
          Front_Leg_Lower_L: [0.25 + Math.max(0, strokeL) * 0.35, 0, 0],
          Front_Leg_Lower_R: [0.25 + Math.max(0, strokeR) * 0.35, 0, 0],
          Back_Leg_Upper_L: [0.42 + kick * 0.28, 0, 0.14],
          Back_Leg_Upper_R: [0.42 - kick * 0.28, 0, -0.14],
          Back_Leg_Lower_L: [-0.2 + Math.max(0, -kick) * 0.32, 0, 0],
          Back_Leg_Lower_R: [-0.2 + Math.max(0, kick) * 0.32, 0, 0],
          Tail_Base: [0.1, Math.sin(p - 0.6) * 0.24, 0],
          Tail_Mid: [0.06, Math.sin(p - 1.2) * 0.32, 0],
          Tail_Mid001: [0.04, Math.sin(p - 1.8) * 0.36, 0],
          Tail_Tip: [0.02, Math.sin(p - 2.4) * 0.4, 0],
        },
      };
    })
  );

  // 10. ROAR (1.35s crouch charge -> skyward biological roar + chin pulse)
  clips.set(
    'Roar',
    buildClipFromSampler(rig, 'Roar', 1.35, 30, false, (u) => {
      const charge = bell(u, 0, 0.18, 0.34);
      const roar = bell(u, 0.26, 0.46, 0.96);
      const vibe = Math.sin(u * Math.PI * 18) * roar * 0.04;
      return {
        hipsOffset: [0, -charge * 0.06 + roar * 0.045, 0],
        rot: {
          Hips: [charge * 0.18 - roar * 0.24, 0, 0],
          Spine_1: [charge * 0.14 - roar * 0.18, 0, 0],
          Spine_2: [charge * 0.16 - roar * 0.22, 0, 0],
          Spine_3: [-roar * 0.14, 0, 0],
          Spine_4: [-roar * 0.18, 0, 0],
          Head: [charge * 0.22 - roar * 0.36 + vibe, 0, 0],
          Chin: [roar * 0.34 + vibe, 0, 0],
          Chin_Tip: [roar * 0.25, 0, 0],
          Headtip: [-roar * 0.12, 0, 0],
          Front_Leg_Shoulder_L: [-roar * 0.25, 0, roar * 0.28],
          Front_Leg_Shoulder_R: [-roar * 0.25, 0, -roar * 0.28],
          Front_Leg_Upper_L: [-roar * 0.55 + charge * 0.2, 0, roar * 0.42],
          Front_Leg_Upper_R: [-roar * 0.55 + charge * 0.2, 0, -roar * 0.42],
          Front_Leg_Lower_L: [roar * 0.4 + charge * 0.3, 0, 0],
          Front_Leg_Lower_R: [roar * 0.4 + charge * 0.3, 0, 0],
          Tail_Base: [roar * 0.32, 0, 0],
          Tail_Mid: [roar * 0.26, 0, 0],
          Tail_Tip: [roar * 0.22, 0, 0],
        },
      };
    })
  );

  // 11. HIT (0.55s sudden biological stagger & guard tuck)
  clips.set(
    'Hit',
    buildClipFromSampler(rig, 'Hit', 0.55, 30, false, (u) => {
      const k = bell(u, 0, 0.22, 0.96);
      return {
        hipsOffset: [0, -k * 0.04, -k * 0.05],
        rot: {
          Hips: [-k * 0.22, k * 0.18, -k * 0.12],
          Spine_1: [-k * 0.16, k * 0.12, 0],
          Spine_2: [-k * 0.14, 0, 0],
          Head: [-k * 0.28, -k * 0.24, k * 0.18],
          Front_Leg_Upper_L: [-k * 0.45, 0, -k * 0.2],
          Front_Leg_Upper_R: [-k * 0.45, 0, k * 0.2],
          Front_Leg_Lower_L: [k * 0.65, 0, 0],
          Front_Leg_Lower_R: [k * 0.65, 0, 0],
          Back_Leg_Upper_L: [-k * 0.2, 0, 0.1],
          Back_Leg_Upper_R: [-k * 0.2, 0, -0.1],
          Tail_Base: [-k * 0.28, 0, 0],
        },
      };
    })
  );

  // 12. DEATH (2.2s dramatic buckling collapse onto surface)
  clips.set(
    'Death',
    buildClipFromSampler(rig, 'Death', 2.2, 24, false, (u) => {
      const s1 = easeInOutSine(Math.min(1, u / 0.35)); // stumble
      const s2 = easeOutCubic(Math.max(0, Math.min(1, (u - 0.22) / 0.58))); // collapse
      const settle = easeInOutSine(Math.max(0, (u - 0.72) / 0.28)); // limp settle
      return {
        hipsOffset: [s2 * 0.04, -s2 * 0.21, 0],
        rot: {
          Hips: [-s1 * 0.18 + s2 * 0.62, s2 * 0.18, s2 * 0.72],
          Spine_1: [s2 * 0.14, 0, s2 * 0.15],
          Spine_2: [s2 * 0.18, 0, s2 * 0.12],
          Head: [-s1 * 0.2 + s2 * 0.32, s2 * 0.34, s2 * 0.38],
          Front_Leg_Upper_L: [-s1 * 0.3 + s2 * 0.38, 0, s2 * 0.58],
          Front_Leg_Upper_R: [-s1 * 0.25 + s2 * 0.22, 0, -s2 * 0.35],
          Front_Leg_Lower_L: [s2 * 0.45 + settle * 0.15, 0, 0],
          Front_Leg_Lower_R: [s2 * 0.65, 0, 0],
          Back_Leg_Upper_L: [-s2 * 0.38, 0, s2 * 0.45],
          Back_Leg_Upper_R: [-s2 * 0.24, 0, -s2 * 0.32],
          Back_Leg_Lower_L: [s2 * 0.5, 0, 0],
          Back_Leg_Lower_R: [s2 * 0.42, 0, 0],
          Tail_Base: [-s2 * 0.2, s2 * 0.25, 0],
          Tail_Mid: [-s2 * 0.15, s2 * 0.32 + settle * 0.06, 0],
          Tail_Tip: [-s2 * 0.1, s2 * 0.25, 0],
        },
      };
    })
  );

  // 13 & 14. TURN LEFT / TURN RIGHT (0.60s crisp pivot step)
  const buildTurnClip = (dir: 1 | -1, name: OralisAnimName) =>
    buildClipFromSampler(rig, name, 0.6, 24, true, (_u, p) => {
      const stepL = Math.max(0, Math.sin(p));
      const stepR = Math.max(0, Math.sin(p + Math.PI));
      return {
        hipsOffset: [0, (stepL + stepR) * 0.015, 0],
        rot: {
          Hips: [0.04, dir * 0.06, -dir * 0.05],
          Spine_2: [0.02, dir * 0.1, 0],
          Spine_4: [0, dir * 0.14, 0],
          Head: [-0.04, dir * 0.24, dir * 0.06],
          Front_Leg_Upper_L: [-stepL * 0.24, dir * 0.14, 0.08],
          Front_Leg_Upper_R: [-stepR * 0.24, dir * 0.14, -0.08],
          Front_Leg_Lower_L: [stepL * 0.38, 0, 0],
          Front_Leg_Lower_R: [stepR * 0.38, 0, 0],
          Back_Leg_Upper_L: [-stepR * 0.22, dir * 0.1, 0.05],
          Back_Leg_Upper_R: [-stepL * 0.22, dir * 0.1, -0.05],
          Back_Leg_Lower_L: [stepR * 0.3, 0, 0],
          Back_Leg_Lower_R: [stepL * 0.3, 0, 0],
          Tail_Base: [0.1, -dir * 0.22, 0],
          Tail_Mid: [0.06, -dir * 0.26, 0],
        },
      };
    });

  clips.set('Turn left', buildTurnClip(1, 'Turn left'));
  clips.set('Turn right', buildTurnClip(-1, 'Turn right'));

  // 15. LOOK AROUND (2.60s inquisitive head scan left -> up-right -> tilt -> settle)
  clips.set(
    'Look around',
    buildClipFromSampler(rig, 'Look around', 2.6, 24, false, (u) => {
      const lookL = bell(u, 0.04, 0.22, 0.48);
      const lookR = bell(u, 0.4, 0.64, 0.92);
      const yaw = lookL * 0.48 - lookR * 0.52;
      const pitch = -lookR * 0.14 + lookL * 0.06;
      const roll = lookL * 0.14 - lookR * 0.18;
      return {
        hipsOffset: [Math.sin(u * Math.PI * 2) * 0.008, Math.sin(u * Math.PI * 4) * 0.006, 0],
        rot: {
          Hips: [0, yaw * 0.2, 0],
          Spine_2: [0, yaw * 0.25, 0],
          Spine_4: [pitch * 0.3, yaw * 0.3, roll * 0.3],
          Head: [pitch, yaw, roll],
          Tail_Base: [0.1, -yaw * 0.25, 0],
          Tail_Mid: [0.08, -yaw * 0.3, 0],
        },
      };
    })
  );

  // 16. CURIOUS REACTION (1.25s iconic Little Cup head cock + forepaw lift)
  clips.set(
    'Curious reaction',
    buildClipFromSampler(rig, 'Curious reaction', 1.25, 24, false, (u) => {
      const c = bell(u, 0.04, 0.35, 0.94);
      return {
        hipsOffset: [0, c * 0.015, c * 0.018],
        rot: {
          Hips: [c * 0.08, c * 0.06, 0],
          Spine_2: [c * 0.08, c * 0.08, 0],
          Spine_4: [-c * 0.05, c * 0.12, c * 0.12],
          Head: [-c * 0.08, c * 0.16, c * 0.34],
          Front_Leg_Upper_L: [-c * 0.34, 0, c * 0.12],
          Front_Leg_Lower_L: [c * 0.45, 0, 0],
          Tail_Base: [c * 0.24, Math.sin(u * Math.PI * 4) * 0.12, 0],
          Tail_Mid: [c * 0.2, Math.sin(u * Math.PI * 4 - 0.5) * 0.16, 0],
        },
      };
    })
  );

  // 17. HAPPY REACTION (1.20s playful celebratory bounces + rapid tail wag)
  clips.set(
    'Happy reaction',
    buildClipFromSampler(rig, 'Happy reaction', 1.2, 30, false, (u) => {
      const env = bell(u, 0, 0.3, 0.98);
      const bounce = Math.abs(Math.sin(u * Math.PI * 3)) * env;
      const wag = Math.sin(u * Math.PI * 10) * env;
      return {
        hipsOffset: [0, bounce * 0.075, 0],
        rot: {
          Hips: [-bounce * 0.12, wag * 0.06, wag * 0.05],
          Spine_2: [-bounce * 0.08, 0, wag * 0.06],
          Head: [-bounce * 0.1, wag * 0.08, Math.sin(u * Math.PI * 3) * 0.12 * env],
          Front_Leg_Shoulder_L: [0, 0, bounce * 0.22],
          Front_Leg_Shoulder_R: [0, 0, -bounce * 0.22],
          Front_Leg_Upper_L: [-bounce * 0.48, 0, bounce * 0.22],
          Front_Leg_Upper_R: [-bounce * 0.48, 0, -bounce * 0.22],
          Front_Leg_Lower_L: [bounce * 0.42, 0, 0],
          Front_Leg_Lower_R: [bounce * 0.42, 0, 0],
          Tail_Base: [0.28 * env, wag * 0.36, 0],
          Tail_Mid: [0.16 * env, wag * 0.48, 0],
          Tail_Mid001: [0.1 * env, wag * 0.54, 0],
          Tail_Tip: [0.08 * env, wag * 0.62, 0],
        },
      };
    })
  );

  // 18. SURPRISED REACTION (0.95s startled upright hop & wide arms)
  clips.set(
    'Surprised reaction',
    buildClipFromSampler(rig, 'Surprised reaction', 0.95, 30, false, (u) => {
      const pop = bell(u, 0, 0.22, 0.92);
      return {
        hipsOffset: [0, pop * 0.08, -pop * 0.04],
        rot: {
          Hips: [-pop * 0.26, 0, 0],
          Spine_1: [-pop * 0.14, 0, 0],
          Spine_2: [-pop * 0.16, 0, 0],
          Head: [-pop * 0.12, 0, 0],
          Chin: [pop * 0.22, 0, 0],
          Front_Leg_Shoulder_L: [-pop * 0.2, 0, pop * 0.35],
          Front_Leg_Shoulder_R: [-pop * 0.2, 0, -pop * 0.35],
          Front_Leg_Upper_L: [-pop * 0.52, 0, pop * 0.48],
          Front_Leg_Upper_R: [-pop * 0.52, 0, -pop * 0.48],
          Front_Leg_Lower_L: [pop * 0.32, 0, 0],
          Front_Leg_Lower_R: [pop * 0.32, 0, 0],
          Back_Leg_Upper_L: [-pop * 0.18, 0, pop * 0.14],
          Back_Leg_Upper_R: [-pop * 0.18, 0, -pop * 0.14],
          Tail_Base: [pop * 0.28, 0, 0],
        },
      };
    })
  );

  return clips;
}
