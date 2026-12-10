import * as THREE from 'three';
import {
  ALL_ANIMATION_NAMES,
  buildAllLittleCupAnimations,
  OralisAnimName,
} from './littleCupAnimations';
import { RepairedLittleCupRig } from './littleCupRigRepair';
import { OralisExpression } from './types';

export interface AnimControllerInput {
  dt: number;
  elapsed: number;
  speed: number;
  isGrounded: boolean;
  verticalVelocity: number;
  turnRate: number;
  isCrawling: boolean;
  inWater: boolean;
  isAbsorbing: boolean;
  isClimbing?: boolean;
  morphForm?: 'normal' | 'compact' | 'adhesive' | 'strong';
  mouthOpenAmount: number;
  tongueExtendAmount: number;
  expression: OralisExpression;
  lookTargetLocal?: THREE.Vector3 | null;
}

const ONE_SHOT_CLIPS = new Set<OralisAnimName>([
  'Jump',
  'Landing',
  'Roar',
  'Hit',
  'Death',
  'Look around',
  'Curious reaction',
  'Happy reaction',
  'Surprised reaction',
]);

export class LittleCupAnimationController {
  public readonly mixer: THREE.AnimationMixer;
  public readonly clips: Map<OralisAnimName, THREE.AnimationClip>;
  public readonly actions: Map<OralisAnimName, THREE.AnimationAction>;
  public currentState: OralisAnimName = 'Idle';

  private rig: RepairedLittleCupRig;
  private activeOneShot: OralisAnimName | null = null;
  private oneShotTimer = 0;
  private oneShotDuration = 0;
  private wasGrounded = true;
  private idleLookTimer = 5.5;

  // Procedural secondary motion state
  private headYaw = 0;
  private headPitch = 0;
  private tailLagYaw = 0;

  private readonly _euler = new THREE.Euler(0, 0, 0, 'YXZ');
  private readonly _deltaQ = new THREE.Quaternion();
  private readonly _tmpLocalQ = new THREE.Quaternion();
  private readonly _baseLocalQ = new THREE.Quaternion();
  private readonly _invBindQ = new THREE.Quaternion();

  constructor(rig: RepairedLittleCupRig) {
    this.rig = rig;
    this.mixer = new THREE.AnimationMixer(rig.sceneRoot);
    this.clips = buildAllLittleCupAnimations(rig);
    this.actions = new Map();

    for (const name of ALL_ANIMATION_NAMES) {
      const clip = this.clips.get(name)!;
      const action = this.mixer.clipAction(clip);
      if (ONE_SHOT_CLIPS.has(name)) {
        action.setLoop(THREE.LoopOnce, 1);
        action.clampWhenFinished = true;
      } else {
        action.setLoop(THREE.LoopRepeat, Infinity);
      }
      this.actions.set(name, action);
    }

    // Start cleanly in Idle
    const idle = this.actions.get('Idle')!;
    idle.reset().play();
    this.currentState = 'Idle';
  }

  public triggerReaction(name: OralisAnimName, force = false): void {
    if (this.currentState === 'Death' && name !== 'Idle') return;
    if (!force && this.activeOneShot === 'Hit') return;
    const clip = this.clips.get(name);
    if (!clip) return;

    if (ONE_SHOT_CLIPS.has(name)) {
      this.activeOneShot = name;
      this.oneShotTimer = 0;
      this.oneShotDuration = clip.duration;
    } else {
      this.activeOneShot = null;
    }
    this.transitionTo(name, name === 'Hit' || name === 'Jump' || name === 'Landing' ? 0.1 : 0.2);
  }

  public reviveToIdle(): void {
    this.activeOneShot = null;
    this.oneShotTimer = 0;
    this.transitionTo('Idle', 0.25);
  }

  public transitionTo(next: OralisAnimName, fadeSeconds = 0.2): void {
    if (next === this.currentState) return;
    const prevAction = this.actions.get(this.currentState);
    const nextAction = this.actions.get(next);
    if (!nextAction) return;

    nextAction.enabled = true;
    nextAction.reset();
    nextAction.setEffectiveTimeScale(1);
    nextAction.setEffectiveWeight(1);
    nextAction.play();

    if (prevAction && prevAction !== nextAction) {
      prevAction.crossFadeTo(nextAction, fadeSeconds, true);
    }
    this.currentState = next;
  }

  public update(input: AnimControllerInput): void {
    const {
      dt,
      elapsed,
      speed,
      isGrounded,
      verticalVelocity,
      turnRate,
      isCrawling,
      inWater,
      isAbsorbing,
      mouthOpenAmount,
      tongueExtendAmount,
      expression,
      lookTargetLocal,
    } = input;

    // 1. State selection logic (unless locked by Death)
    if (this.currentState !== 'Death') {
      // Detect landing edge
      if (!this.wasGrounded && isGrounded) {
        if (this.activeOneShot !== 'Hit') {
          this.triggerReaction('Landing', true);
        }
      }
      // Detect jump takeoff edge
      if (this.wasGrounded && !isGrounded && verticalVelocity > 1.8) {
        this.triggerReaction('Jump', true);
      }

      if (this.activeOneShot) {
        this.oneShotTimer += dt;
        const movingFast = speed > 0.55;
        // Player movement interrupts non-critical social/landing one-shots seamlessly
        const interruptible =
          this.activeOneShot === 'Look around' ||
          this.activeOneShot === 'Curious reaction' ||
          this.activeOneShot === 'Happy reaction' ||
          this.activeOneShot === 'Landing';

        if (
          (interruptible && (movingFast || (!isGrounded && verticalVelocity < -1.0))) ||
          this.oneShotTimer >= this.oneShotDuration - 0.04
        ) {
          this.activeOneShot = null;
        }
      }

      if (!this.activeOneShot) {
        let desired: OralisAnimName = 'Idle';
        if (!isGrounded) {
          desired = input.isClimbing ? (speed > 0.25 ? 'Crawl' : 'Idle') : verticalVelocity > 1.4 ? 'Jump' : 'Fall';
        } else if (inWater && speed > 0.35) {
          desired = 'Swim';
        } else if (isCrawling || input.morphForm === 'compact') {
          desired = speed > 0.25 ? 'Crawl' : isCrawling ? 'Crawl' : 'Idle';
        } else if (speed > 5.4) {
          desired = 'Sprint';
        } else if (speed > 3.6) {
          desired = 'Run';
        } else if (speed > 0.28) {
          desired = 'Walk';
        } else if (Math.abs(turnRate) > 0.24) {
          desired = turnRate > 0 ? 'Turn left' : 'Turn right';
        } else {
          desired = 'Idle';
        }

        const fade =
          desired === 'Fall' || desired === 'Jump'
            ? 0.14
            : desired === 'Sprint' || desired === 'Run'
            ? 0.18
            : 0.24;
        this.transitionTo(desired, fade);

        // Periodic ambient curiosity when standing peacefully in Idle
        if (desired === 'Idle' && !isAbsorbing) {
          this.idleLookTimer -= dt;
          if (this.idleLookTimer <= 0) {
            this.idleLookTimer = 6.5 + Math.random() * 5.0;
            this.triggerReaction(
              expression === 'curious' && Math.random() > 0.45 ? 'Look around' : 'Curious reaction'
            );
          }
        } else {
          this.idleLookTimer = 4.5;
        }
      }
    }

    this.wasGrounded = isGrounded;

    // 2. Match locomotion playback speed strictly to ground velocity -> zero foot sliding
    const activeAction = this.actions.get(this.currentState);
    if (activeAction) {
      if (this.currentState === 'Walk') {
        activeAction.setEffectiveTimeScale(THREE.MathUtils.clamp(speed / 2.6, 0.55, 1.55));
      } else if (this.currentState === 'Run') {
        activeAction.setEffectiveTimeScale(THREE.MathUtils.clamp(speed / 4.4, 0.85, 1.4));
      } else if (this.currentState === 'Sprint') {
        activeAction.setEffectiveTimeScale(THREE.MathUtils.clamp(speed / 6.2, 0.9, 1.45));
      } else if (this.currentState === 'Crawl') {
        activeAction.setEffectiveTimeScale(
          speed > 0.2 ? THREE.MathUtils.clamp(speed / 1.9, 0.65, 1.35) : 0.15
        );
      } else if (this.currentState === 'Swim') {
        activeAction.setEffectiveTimeScale(THREE.MathUtils.clamp(speed / 2.8, 0.75, 1.4));
      } else {
        activeAction.setEffectiveTimeScale(1);
      }
    }

    // 3. Evaluate keyframe clips
    this.mixer.update(dt);

    // 4. Layer non-destructive procedural secondary motion (head tracking, breathing, tail inertia, absorption dilation, morph form pose)
    if (this.currentState !== 'Death') {
      this.applySecondaryMotion(
        dt,
        elapsed,
        speed,
        turnRate,
        mouthOpenAmount,
        tongueExtendAmount,
        lookTargetLocal ?? null,
        input.morphForm ?? 'normal',
        Boolean(input.isClimbing)
      );
    }
  }

  private addCharDeltaToBone(boneName: string, rx: number, ry: number, rz: number): void {
    const info = this.rig.boneMap.get(boneName);
    if (!info) return;
    this._euler.set(rx, ry, rz, 'YXZ');
    this._deltaQ.setFromEuler(this._euler);
    // Compute local delta around current bone orientation: q_new = q_cur * (invBindWorld * delta * bindWorld)
    this._invBindQ
      .copy(info.invBindWorldQuat)
      .multiply(this._deltaQ)
      .multiply(info.bindWorldQuat);
    this._baseLocalQ.copy(info.bone.quaternion);
    this._tmpLocalQ.copy(this._baseLocalQ).multiply(this._invBindQ).normalize();
    info.bone.quaternion.copy(this._tmpLocalQ);
  }

  private applySecondaryMotion(
    dt: number,
    elapsed: number,
    speed: number,
    turnRate: number,
    mouthOpenAmount: number,
    tongueExtendAmount: number,
    lookTargetLocal: THREE.Vector3 | null,
    morphForm: 'normal' | 'compact' | 'adhesive' | 'strong',
    isClimbing: boolean
  ): void {
    // Head tracking toward turn direction or nearby specimen/target
    let targetYaw = THREE.MathUtils.clamp(turnRate * 0.28, -0.35, 0.35);
    let targetPitch = -mouthOpenAmount * 0.14;
    if (lookTargetLocal) {
      const horiz = Math.hypot(lookTargetLocal.x, lookTargetLocal.z);
      if (horiz > 0.05) {
        targetYaw = THREE.MathUtils.clamp(Math.atan2(lookTargetLocal.x, lookTargetLocal.z), -0.55, 0.55);
        targetPitch = THREE.MathUtils.clamp(-Math.atan2(lookTargetLocal.y - 0.3, horiz), -0.32, 0.25);
      }
    }

    this.headYaw = THREE.MathUtils.damp(this.headYaw, targetYaw, 8, dt);
    this.headPitch = THREE.MathUtils.damp(this.headPitch, targetPitch, 8, dt);
    this.addCharDeltaToBone('Spine_4', this.headPitch * 0.35, this.headYaw * 0.35, 0);
    this.addCharDeltaToBone('Head', this.headPitch * 0.65, this.headYaw * 0.65, 0);

    // Subtle organic breathing & belly pulse
    const breath = Math.sin(elapsed * 2.2) * 0.035;
    this.addCharDeltaToBone('Stomach', breath, 0, 0);
    this.addCharDeltaToBone('Stomach_tip', breath * 1.2, 0, 0);

    // Tail inertia drag during turns + high-frequency subtle tip life
    this.tailLagYaw = THREE.MathUtils.damp(this.tailLagYaw, -turnRate * 0.28, 6, dt);
    const tipLife = Math.sin(elapsed * (2.6 + speed * 0.45)) * 0.08;
    this.addCharDeltaToBone('Tail_Mid', 0, this.tailLagYaw * 0.4 + tipLife * 0.5, 0);
    this.addCharDeltaToBone('Tail_Mid002', 0, this.tailLagYaw * 0.6 + tipLife * 0.8, 0);
    this.addCharDeltaToBone('Tail_Tip', 0, this.tailLagYaw * 0.8 + tipLife, 0);

    // Skeletal Morphogenesis form bone shaping & pose adjustments
    const limbBulk = morphForm === 'strong' ? 1.28 : morphForm === 'compact' ? 0.88 : 1.0;
    const torsoBulk = morphForm === 'strong' ? 1.22 : morphForm === 'compact' ? 0.86 : 1.0;
    for (const bName of ['Front_Leg_Upper_L', 'Front_Leg_Upper_R', 'Front_Leg_Lower_L', 'Front_Leg_Lower_R', 'Back_Leg_Upper_L', 'Back_Leg_Upper_R']) {
      this.rig.boneMap.get(bName)?.bone.scale.setScalar(limbBulk);
    }
    for (const bName of ['Spine_1', 'Spine_2']) {
      this.rig.boneMap.get(bName)?.bone.scale.set(torsoBulk, 1, torsoBulk);
    }
    if (morphForm === 'compact') {
      // Tuck spine & head downward for squeezing through tight pores
      this.addCharDeltaToBone('Spine_2', 0.22, 0, 0);
      this.addCharDeltaToBone('Head', -0.18, 0, 0);
    } else if (morphForm === 'strong') {
      // Assertive broad-shouldered push stance
      this.addCharDeltaToBone('Front_Leg_Shoulder_L', 0, 0, 0.14);
      this.addCharDeltaToBone('Front_Leg_Shoulder_R', 0, 0, -0.14);
    }
    if (isClimbing) {
      // Pitch torso & head upward along vertical wall normal
      this.addCharDeltaToBone('Hips', -0.82, 0, 0);
      this.addCharDeltaToBone('Head', 0.35, 0, 0);
    }

    // Dorsal mouth crown expansion on the GLB Headtip bone during active absorption
    const headtip = this.rig.boneMap.get('Headtip')?.bone;
    if (headtip) {
      const s = 1 + mouthOpenAmount * 0.16 + tongueExtendAmount * 0.06;
      headtip.scale.set(s, 1 + mouthOpenAmount * 0.08, s);
    }
  }

  public dispose(): void {
    this.mixer.stopAllAction();
    this.mixer.uncacheRoot(this.rig.sceneRoot);
  }
}
