import * as THREE from 'three';
import { BiologicalAudioSystem } from './audio';
import { OralisRig } from './oralisModel';
import {
  AbsorbableSpecimen,
  AbsorptionSequenceState,
  MATERIAL_TRAITS,
  MaterialCategory,
} from './types';

interface FlowParticle {
  active: boolean;
  progress: number;
  speed: number;
  startPos: THREE.Vector3;
  arcOffset: THREE.Vector3;
  scale: number;
}

export interface AbsorptionSystem {
  state: AbsorptionSequenceState;
  mouthOpenAmount: number;
  tongueExtendAmount: number;
  tongueLookTarget: THREE.Vector3 | null;
  findNearestSpecimen: (
    playerPos: THREE.Vector3,
    specimens: AbsorbableSpecimen[]
  ) => { specimen: AbsorbableSpecimen; distance: number } | null;
  startAbsorption: (
    specimen: AbsorbableSpecimen,
    playerPos: THREE.Vector3,
    audio: BiologicalAudioSystem
  ) => boolean;
  update: (
    dt: number,
    playerPos: THREE.Vector3,
    playerYaw: { value: number },
    oralis: OralisRig,
    audio: BiologicalAudioSystem,
    onCompleted: (specimen: AbsorbableSpecimen) => void
  ) => void;
  dispose: () => void;
}

const INTERACT_RANGE = 3.6;

export function createAbsorptionSystem(
  scene: THREE.Scene,
  particleSprite: THREE.Texture
): AbsorptionSystem {
  const state: AbsorptionSequenceState = {
    active: false,
    phase: 'idle',
    targetId: null,
    targetName: null,
    category: null,
    progress: 0,
  };

  let currentSpecimen: AbsorbableSpecimen | null = null;
  let phaseTimer = 0;
  let mouthOpenAmount = 0;
  let tongueExtendAmount = 0;
  const tongueLookTarget = new THREE.Vector3();
  let hasLookTarget = false;

  // Pooled biological fragment stream (48 glowing particles flowing into dorsal mouth)
  const POOL_SIZE = 48;
  const particleGeo = new THREE.SphereGeometry(0.068, 8, 8);
  const particleMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    map: particleSprite,
    transparent: true,
    opacity: 0.92,
  });
  const particleInst = new THREE.InstancedMesh(particleGeo, particleMat, POOL_SIZE);
  particleInst.frustumCulled = false;
  particleInst.visible = false;
  scene.add(particleInst);

  const particles: FlowParticle[] = Array.from({ length: POOL_SIZE }, () => ({
    active: false,
    progress: 0,
    speed: 1,
    startPos: new THREE.Vector3(),
    arcOffset: new THREE.Vector3(),
    scale: 1,
  }));

  const dummy = new THREE.Object3D();
  const mouthWorldPos = new THREE.Vector3();
  const _vec = new THREE.Vector3();

  const findNearestSpecimen = (
    playerPos: THREE.Vector3,
    specimens: AbsorbableSpecimen[]
  ): { specimen: AbsorbableSpecimen; distance: number } | null => {
    let best: AbsorbableSpecimen | null = null;
    let bestDist = INTERACT_RANGE;
    for (const s of specimens) {
      if (s.absorbed) continue;
      const d = playerPos.distanceTo(s.position);
      if (d < bestDist) {
        bestDist = d;
        best = s;
      }
    }
    return best ? { specimen: best, distance: bestDist } : null;
  };

  const spawnParticleStream = (origin: THREE.Vector3, category: MaterialCategory) => {
    particleMat.color.setHex(MATERIAL_TRAITS[category].particleColor);
    particleInst.visible = true;
    for (let i = 0; i < POOL_SIZE; i++) {
      const p = particles[i];
      p.active = true;
      p.progress = -(i / POOL_SIZE) * 0.95; // staggered wave
      p.speed = 1.05 + Math.random() * 0.45;
      p.startPos.set(
        origin.x + (Math.random() - 0.5) * 0.65,
        origin.y + 0.25 + Math.random() * 0.45,
        origin.z + (Math.random() - 0.5) * 0.65
      );
      p.arcOffset.set(
        (Math.random() - 0.5) * 0.9,
        0.95 + Math.random() * 0.85,
        (Math.random() - 0.5) * 0.9
      );
      p.scale = 0.6 + Math.random() * 0.9;
    }
  };

  const startAbsorption = (
    specimen: AbsorbableSpecimen,
    playerPos: THREE.Vector3,
    audio: BiologicalAudioSystem
  ): boolean => {
    if (state.active || specimen.absorbed) return false;
    if (playerPos.distanceTo(specimen.position) > INTERACT_RANGE) return false;

    currentSpecimen = specimen;
    state.active = true;
    state.phase = 'approach';
    state.targetId = specimen.id;
    state.targetName = specimen.name;
    state.category = specimen.category;
    state.progress = 0;
    phaseTimer = 0;

    audio.playAbsorptionStart(specimen.category);
    return true;
  };

  const update: AbsorptionSystem['update'] = (
    dt,
    playerPos,
    playerYaw,
    oralis,
    audio,
    onCompleted
  ) => {
    if (!state.active || !currentSpecimen) {
      mouthOpenAmount = THREE.MathUtils.damp(mouthOpenAmount, 0, 8, dt);
      tongueExtendAmount = THREE.MathUtils.damp(tongueExtendAmount, 0, 10, dt);
      hasLookTarget = false;
      particleInst.visible = false;
      return;
    }

    phaseTimer += dt;
    const targetPos = currentSpecimen.position;

    // Smoothly orient Oralis toward target
    const dx = targetPos.x - playerPos.x;
    const dz = targetPos.z - playerPos.z;
    const desiredYaw = Math.atan2(dx, dz);
    let diff = desiredYaw - playerYaw.value;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    playerYaw.value += diff * Math.min(1, dt * 8);

    tongueLookTarget.copy(targetPos).add(new THREE.Vector3(0, 0.35, 0));
    hasLookTarget = true;

    oralis.mouthRingGroup.getWorldPosition(mouthWorldPos);

    if (state.phase === 'approach') {
      // Gentle step into optimal feeding stance (~1.45m)
      const dist = Math.hypot(dx, dz);
      if (dist > 1.55) {
        const moveStep = Math.min(dist - 1.45, dt * 3.2);
        playerPos.x += (dx / dist) * moveStep;
        playerPos.z += (dz / dist) * moveStep;
      }
      mouthOpenAmount = THREE.MathUtils.damp(mouthOpenAmount, 0.45, 7, dt);
      state.progress = Math.min(0.18, (phaseTimer / 0.38) * 0.18);
      if (phaseTimer >= 0.38) {
        state.phase = 'opening';
        phaseTimer = 0;
      }
    } else if (state.phase === 'opening') {
      // Dorsal mouth dilates wide & tongue-eye emerges toward object
      mouthOpenAmount = THREE.MathUtils.damp(mouthOpenAmount, 1.0, 9, dt);
      tongueExtendAmount = THREE.MathUtils.damp(tongueExtendAmount, 1.0, 9, dt);
      state.progress = 0.18 + Math.min(0.22, (phaseTimer / 0.45) * 0.22);
      if (phaseTimer >= 0.45) {
        state.phase = 'dissolving';
        phaseTimer = 0;
        spawnParticleStream(targetPos, currentSpecimen.category);
      }
    } else if (state.phase === 'dissolving') {
      // Target vibrates, dissolves, and streams particles into Oralis's open dorsal mouth
      mouthOpenAmount = 1.0;
      tongueExtendAmount = 0.85 + Math.sin(phaseTimer * 18) * 0.12;
      const t = Math.min(1, phaseTimer / 1.15);
      currentSpecimen.dissolveProgress = t;
      state.progress = 0.4 + t * 0.45;
      if (t >= 1) {
        currentSpecimen.absorbed = true;
        currentSpecimen.meshGroup.visible = false;
        state.phase = 'closing';
        phaseTimer = 0;
        audio.playAbsorptionComplete(currentSpecimen.category);
      }
    } else if (state.phase === 'closing') {
      // Tongue retracts, dorsal mouth closes smoothly, biological integration completes
      tongueExtendAmount = THREE.MathUtils.damp(tongueExtendAmount, 0, 12, dt);
      mouthOpenAmount = THREE.MathUtils.damp(mouthOpenAmount, 0, 8, dt);
      state.progress = 0.85 + Math.min(0.15, (phaseTimer / 0.48) * 0.15);
      if (phaseTimer >= 0.48) {
        const finishedSpecimen = currentSpecimen;
        state.active = false;
        state.phase = 'idle';
        state.targetId = null;
        state.targetName = null;
        state.category = null;
        state.progress = 0;
        currentSpecimen = null;
        particleInst.visible = false;
        onCompleted(finishedSpecimen);
      }
    }

    // Update particle stream flying in parabolic arcs into the dorsal mouth
    if (particleInst.visible) {
      let anyAlive = false;
      for (let i = 0; i < POOL_SIZE; i++) {
        const p = particles[i];
        if (!p.active) {
          dummy.scale.setScalar(0.0001);
          dummy.updateMatrix();
          particleInst.setMatrixAt(i, dummy.matrix);
          continue;
        }
        p.progress += dt * p.speed;
        if (p.progress < 0) {
          anyAlive = true;
          dummy.scale.setScalar(0.0001);
          dummy.updateMatrix();
          particleInst.setMatrixAt(i, dummy.matrix);
          continue;
        }
        if (p.progress >= 1) {
          p.active = false;
          dummy.scale.setScalar(0.0001);
          dummy.updateMatrix();
          particleInst.setMatrixAt(i, dummy.matrix);
          continue;
        }
        anyAlive = true;
        const u = p.progress;
        const inv = 1 - u;
        const arch = Math.sin(u * Math.PI);
        _vec.set(
          p.startPos.x * inv + mouthWorldPos.x * u + p.arcOffset.x * arch,
          p.startPos.y * inv + mouthWorldPos.y * u + p.arcOffset.y * arch,
          p.startPos.z * inv + mouthWorldPos.z * u + p.arcOffset.z * arch
        );
        dummy.position.copy(_vec);
        dummy.scale.setScalar(p.scale * (1 - u * 0.45));
        dummy.updateMatrix();
        particleInst.setMatrixAt(i, dummy.matrix);
      }
      particleInst.instanceMatrix.needsUpdate = true;
      if (!anyAlive && state.phase === 'closing') {
        particleInst.visible = false;
      }
    }
  };

  const dispose = () => {
    particleGeo.dispose();
    particleMat.dispose();
  };

  return {
    state,
    get mouthOpenAmount() {
      return mouthOpenAmount;
    },
    get tongueExtendAmount() {
      return tongueExtendAmount;
    },
    get tongueLookTarget() {
      return hasLookTarget ? tongueLookTarget : null;
    },
    findNearestSpecimen,
    startAbsorption,
    update,
    dispose,
  };
}
