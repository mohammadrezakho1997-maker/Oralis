import * as THREE from 'three';
import { computeGameplayModifiers } from './abilitySystem';
import { BiologicalAudioSystem } from './audio';
import { CircleCollider, groundHeightAt, MicroscopicEnvironment } from './environment';
import { OralisEvolutionState } from './types';

export interface MovementInput {
  moveX: number; // -1..1 (right positive)
  moveY: number; // -1..1 (forward positive)
  sprint: boolean;
  crawl: boolean;
  jumpPressed: boolean;
}

export class OralisCharacterController {
  public position = new THREE.Vector3(0, 0, 8);
  public yaw = { value: Math.PI };
  public currentSpeed = 0;
  public verticalVelocity = 0;
  public isGrounded = true;
  public inWater = false;
  public turnRate = 0;

  private coyoteTimer = 0;
  private jumpBufferTimer = 0;
  private readonly gravity = 18.5;
  private readonly moveVec = new THREE.Vector3();

  public setInitialPosition(
    pos: [number, number, number],
    yaw: number,
    groundHeightFn: (x: number, z: number) => number = groundHeightAt
  ): void {
    const gy = groundHeightFn(pos[0], pos[2]);
    this.position.set(pos[0], Math.max(gy, pos[1]), pos[2]);
    this.yaw.value = yaw;
    this.currentSpeed = 0;
    this.verticalVelocity = 0;
    this.isGrounded = true;
    this.inWater = false;
  }

  public update(
    dt: number,
    input: MovementInput,
    cameraYaw: number,
    isAbsorbing: boolean,
    env: MicroscopicEnvironment,
    evolution: OralisEvolutionState,
    audio: BiologicalAudioSystem,
    onHeavyLand: () => void,
    groundHeightFn: (x: number, z: number) => number = groundHeightAt,
    worldRadiusOverride?: number,
    boundsClamp?: { minX: number; maxX: number; minZ: number; maxZ: number }
  ): void {
    const mods = computeGameplayModifiers(evolution);

    if (input.jumpPressed) {
      this.jumpBufferTimer = 0.14;
    } else {
      this.jumpBufferTimer = Math.max(0, this.jumpBufferTimer - dt);
    }

    if (this.isGrounded) {
      this.coyoteTimer = 0.12;
    } else {
      this.coyoteTimer = Math.max(0, this.coyoteTimer - dt);
    }

    if (isAbsorbing) {
      this.currentSpeed = THREE.MathUtils.damp(this.currentSpeed, 0, 12, dt);
      this.turnRate = THREE.MathUtils.damp(this.turnRate, 0, 10, dt);
      const gy = groundHeightFn(this.position.x, this.position.z);
      this.position.y = THREE.MathUtils.damp(this.position.y, gy, 12, dt);
      return;
    }

    // Camera-relative movement direction
    const rawMag = Math.min(1, Math.hypot(input.moveX, input.moveY));
    const hasInput = rawMag > 0.08;

    const rawFloorY = groundHeightFn(this.position.x, this.position.z);
    const inWater = env.isWaterAt(this.position.x, this.position.z);
    const submergedDepth = env.waterLevel - rawFloorY;
    this.inWater = inWater && submergedDepth > 0.16;
    const onBioMat = env.isBioMatAt(this.position.x, this.position.z);

    let targetSpeed = 0;
    if (hasInput) {
      const sprintActive = !input.crawl && (input.sprint || rawMag > 0.86);
      targetSpeed =
        mods.baseMoveSpeed *
        rawMag *
        (input.crawl ? 0.48 : sprintActive ? mods.sprintMultiplier : 1.0) *
        (inWater ? mods.waterGlideBonus : 1.0) *
        (onBioMat ? mods.bioMatSpeedBonus : 1.0);

      // Camera forward vector is (sin(cameraYaw), cos(cameraYaw))
      // Camera right vector is (-cos(cameraYaw), sin(cameraYaw))
      const forwardX = Math.sin(cameraYaw);
      const forwardZ = Math.cos(cameraYaw);
      const rightX = -Math.cos(cameraYaw);
      const rightZ = Math.sin(cameraYaw);

      const dirX = forwardX * input.moveY + rightX * input.moveX;
      const dirZ = forwardZ * input.moveY + rightZ * input.moveX;

      const desiredYaw = Math.atan2(dirX, dirZ);
      let angleDiff = desiredYaw - this.yaw.value;
      while (angleDiff > Math.PI) angleDiff -= Math.PI * 2;
      while (angleDiff < -Math.PI) angleDiff += Math.PI * 2;

      const prevYaw = this.yaw.value;
      this.yaw.value += angleDiff * Math.min(1, dt * mods.turnSpeed);
      this.turnRate = THREE.MathUtils.clamp((this.yaw.value - prevYaw) / Math.max(dt, 0.001) / 6, -1, 1);

      this.moveVec.set(Math.sin(this.yaw.value), 0, Math.cos(this.yaw.value));
    } else {
      this.turnRate = THREE.MathUtils.damp(this.turnRate, 0, 10, dt);
    }

    this.currentSpeed = THREE.MathUtils.damp(this.currentSpeed, targetSpeed, hasInput ? 10 : 9, dt);

    if (this.currentSpeed > 0.02) {
      this.position.x += Math.sin(this.yaw.value) * this.currentSpeed * dt;
      this.position.z += Math.cos(this.yaw.value) * this.currentSpeed * dt;
    }

    // Jump with coyote time & input buffer
    if (this.jumpBufferTimer > 0 && this.coyoteTimer > 0) {
      this.verticalVelocity = mods.jumpImpulse;
      this.isGrounded = false;
      this.coyoteTimer = 0;
      this.jumpBufferTimer = 0;
      audio.playJump(evolution.flexibilityLevel > 0);
    }

    // Vertical gravity & ground / buoyant water surface collision
    this.verticalVelocity -= this.gravity * dt;
    this.position.y += this.verticalVelocity * dt;

    // Resolve horizontal obstacle colliders & playable world rim
    this.resolveColliders(
      env.colliders,
      worldRadiusOverride ?? env.worldRadius,
      groundHeightFn,
      boundsClamp
    );

    const floorY = groundHeightFn(this.position.x, this.position.z);
    const swimSurfaceY = env.waterLevel - 0.34;
    const supportY = this.inWater ? Math.max(floorY, swimSurfaceY) : floorY;
    if (this.position.y <= supportY + 0.02) {
      const impactSpeed = -this.verticalVelocity;
      this.position.y = supportY;
      this.verticalVelocity = 0;
      if (!this.isGrounded && !this.inWater && impactSpeed > 7.5 && mods.structuralResistance < 0.5) {
        onHeavyLand();
      }
      this.isGrounded = true;
    } else {
      this.isGrounded = false;
    }

    audio.update(dt, this.currentSpeed > 0.35 && this.isGrounded, this.currentSpeed, inWater, evolution.mineralLevel > 0);
  }

  private resolveColliders(
    colliders: CircleCollider[],
    worldRadius: number,
    groundHeightFn: (x: number, z: number) => number = groundHeightAt,
    boundsClamp?: { minX: number; maxX: number; minZ: number; maxZ: number }
  ): void {
    const playerRad = 0.52;
    for (const col of colliders) {
      const dx = this.position.x - col.x;
      const dz = this.position.z - col.z;
      const dist = Math.hypot(dx, dz);
      const minDist = col.radius + playerRad;
      const colTop = groundHeightFn(col.x, col.z) + col.height;
      if (dist < minDist && dist > 0.0001 && this.position.y < colTop - 0.15) {
        const push = minDist - dist;
        this.position.x += (dx / dist) * push;
        this.position.z += (dz / dist) * push;
      }
    }

    if (boundsClamp) {
      this.position.x = THREE.MathUtils.clamp(this.position.x, boundsClamp.minX, boundsClamp.maxX);
      this.position.z = THREE.MathUtils.clamp(this.position.z, boundsClamp.minZ, boundsClamp.maxZ);
    } else {
      const r = Math.hypot(this.position.x, this.position.z);
      if (r > worldRadius) {
        const s = worldRadius / r;
        this.position.x *= s;
        this.position.z *= s;
      }
    }
  }
}
