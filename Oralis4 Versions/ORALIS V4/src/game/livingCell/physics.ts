import * as THREE from 'three';
import { BiologicalAudioSystem } from '../audio';
import { MovementInput } from '../characterController';
import { cellNormalizedRadius, LIVING_CELL_WATER_LEVEL, livingCellHeightAt } from './terrain';
import {
  CircleObstacle,
  ClimbableWallSurface,
  MorphFormId,
  PushableBlock,
  ReplicationClone,
  TunnelCeilingZone,
  WalkablePlatform,
  WallSegmentCollider,
} from './types';

export interface LivingCellPhysicsContext {
  platforms: WalkablePlatform[];
  tunnels: TunnelCeilingZone[];
  walls: WallSegmentCollider[];
  circleObstacles: CircleObstacle[];
  climbWalls: ClimbableWallSurface[];
  pushBlocks: PushableBlock[];
  clones: ReplicationClone[];
}

export class LivingCellPhysicsController {
  public position = new THREE.Vector3(-22, livingCellHeightAt(-22, 34), 34);
  public yaw = { value: Math.PI * 0.75 };
  public currentSpeed = 0;
  public verticalVelocity = 0;
  public isGrounded = true;
  public inWater = false;
  public underwaterDepth = 0;
  public isClimbing = false;
  public turnRate = 0;
  public blockedFeedback: string | null = null;
  public activeClimbWall: ClimbableWallSurface | null = null;

  private coyoteTimer = 0;
  private jumpBufferTimer = 0;
  private climbCooldown = 0;
  private readonly gravity = 18.5;

  public getCapsuleDims(form: MorphFormId): { radius: number; height: number } {
    switch (form) {
      case 'compact':
        return { radius: 0.28, height: 0.48 };
      case 'adhesive':
        return { radius: 0.48, height: 1.02 };
      case 'strong':
        return { radius: 0.56, height: 1.15 };
      default:
        return { radius: 0.48, height: 1.02 };
    }
  }

  public setInitialPosition(pos: [number, number, number], yaw: number): void {
    const gy = livingCellHeightAt(pos[0], pos[2]);
    this.position.set(pos[0], Math.max(gy, pos[1]), pos[2]);
    this.yaw.value = yaw;
    this.currentSpeed = 0;
    this.verticalVelocity = 0;
    this.isGrounded = true;
    this.inWater = false;
    this.underwaterDepth = 0;
    this.isClimbing = false;
    this.activeClimbWall = null;
  }

  public evaluateSupportSurface(
    x: number,
    z: number,
    refY: number,
    ctx: LivingCellPhysicsContext
  ): { supportY: number; bounceImpulse: number } {
    let supportY = livingCellHeightAt(x, z);
    let bounceImpulse = 0;

    // 1. Elevated Platforms & Bridges
    for (const p of ctx.platforms) {
      if (!p.active) continue;
      if (refY < p.topY - 0.58) continue;

      let inside = false;
      if (p.shape === 'circle' && p.radius !== undefined) {
        inside = Math.hypot(x - p.x, z - p.z) <= p.radius + 0.12;
      } else if (p.shape === 'box' && p.halfW !== undefined && p.halfD !== undefined) {
        const rot = p.rotationY ?? 0;
        const c = Math.cos(rot);
        const s = Math.sin(rot);
        const dx = x - p.x;
        const dz = z - p.z;
        const lx = dx * c - dz * s;
        const lz = dx * s + dz * c;
        inside = Math.abs(lx) <= p.halfW + 0.16 && Math.abs(lz) <= p.halfD + 0.16;
      }
      if (inside && p.topY > supportY) {
        supportY = p.topY;
        bounceImpulse = p.bounceImpulse ?? 0;
      }
    }

    // 2. Physical Replication Copies (walkable / jumpable biological stepping stones!)
    for (const clone of ctx.clones) {
      if (refY < clone.topY - 0.56) continue;
      if (Math.hypot(x - clone.position.x, z - clone.position.z) <= clone.radius + 0.32) {
        if (clone.topY > supportY) {
          supportY = clone.topY;
        }
      }
    }

    // 3. Pushable Bio-Boulders tops
    for (const blk of ctx.pushBlocks) {
      const top = blk.position.y + blk.height;
      if (refY < top - 0.5) continue;
      if (Math.hypot(x - blk.position.x, z - blk.position.z) <= blk.radius + 0.25) {
        if (top > supportY) {
          supportY = top;
        }
      }
    }

    return { supportY, bounceImpulse };
  }

  private isInsideLowTunnel(
    x: number,
    z: number,
    playerHeight: number,
    tunnels: TunnelCeilingZone[]
  ): TunnelCeilingZone | null {
    for (const t of tunnels) {
      if (playerHeight <= t.clearanceHeight) continue;
      const rot = t.rotationY ?? 0;
      const c = Math.cos(rot);
      const s = Math.sin(rot);
      const dx = x - t.x;
      const dz = z - t.z;
      const lx = dx * c - dz * s;
      const lz = dx * s + dz * c;
      if (Math.abs(lx) < t.halfW && Math.abs(lz) < t.halfD) {
        return t;
      }
    }
    return null;
  }

  public update(
    dt: number,
    input: MovementInput,
    cameraYaw: number,
    activeForm: MorphFormId,
    isActionLocked: boolean,
    ctx: LivingCellPhysicsContext,
    audio: BiologicalAudioSystem
  ): void {
    this.blockedFeedback = null;
    this.climbCooldown = Math.max(0, this.climbCooldown - dt);

    const { radius: playerRadius, height: playerHeight } = this.getCapsuleDims(activeForm);

    if (input.jumpPressed) {
      this.jumpBufferTimer = 0.15;
    } else {
      this.jumpBufferTimer = Math.max(0, this.jumpBufferTimer - dt);
    }

    if (this.isGrounded) {
      this.coyoteTimer = 0.13;
    } else {
      this.coyoteTimer = Math.max(0, this.coyoteTimer - dt);
    }

    if (isActionLocked) {
      this.currentSpeed = THREE.MathUtils.damp(this.currentSpeed, 0, 12, dt);
      this.turnRate = THREE.MathUtils.damp(this.turnRate, 0, 10, dt);
      return;
    }

    // --- Adhesive Wall Climbing Mode ---
    if (this.isClimbing && this.activeClimbWall) {
      if (activeForm !== 'adhesive') {
        this.isClimbing = false;
        this.activeClimbWall = null;
      } else {
        const w = this.activeClimbWall;
        const wallDx = w.x2 - w.x1;
        const wallDz = w.z2 - w.z1;
        const wallLen = Math.max(0.01, Math.hypot(wallDx, wallDz));
        const tx = wallDx / wallLen;
        const tz = wallDz / wallLen;

        // Jump dismount away from wall
        if (this.jumpBufferTimer > 0) {
          this.jumpBufferTimer = 0;
          this.isClimbing = false;
          this.activeClimbWall = null;
          this.climbCooldown = 0.35;
          this.verticalVelocity = 6.2;
          this.position.x += w.normalX * 0.55;
          this.position.z += w.normalZ * 0.55;
          audio.playJump(true);
          return;
        }

        // Climb vertically (moveY) and shimmy laterally (moveX)
        const climbSpeed = 3.6;
        this.position.y += input.moveY * climbSpeed * dt;
        const projDist =
          (this.position.x - w.x1) * tx + (this.position.z - w.z1) * tz + input.moveX * 2.4 * dt;
        const clampedProj = THREE.MathUtils.clamp(projDist, 0.35, wallLen - 0.35);

        this.position.x = w.x1 + tx * clampedProj + w.normalX * (0.52 + playerRadius);
        this.position.z = w.z1 + tz * clampedProj + w.normalZ * (0.52 + playerRadius);
        this.yaw.value = Math.atan2(-w.normalX, -w.normalZ);
        this.currentSpeed = Math.hypot(input.moveX, input.moveY) * 2.8;
        this.verticalVelocity = 0;
        this.isGrounded = false;

        // Top ledge clean dismount!
        if (this.position.y >= w.topY - 0.22 && input.moveY > 0.1) {
          this.isClimbing = false;
          this.activeClimbWall = null;
          this.climbCooldown = 0.4;
          this.position.set(w.dismountX, w.topY + 0.04, w.dismountZ);
          this.isGrounded = true;
          return;
        }
        // Bottom release
        if (this.position.y <= w.bottomY + 0.05 && input.moveY < -0.1) {
          this.isClimbing = false;
          this.activeClimbWall = null;
          this.climbCooldown = 0.3;
        }
        return;
      }
    }

    // --- Standard 3D Ground & Swimming Locomotion ---
    const rawMag = Math.min(1, Math.hypot(input.moveX, input.moveY));
    const hasInput = rawMag > 0.08;

    const rawFloorY = livingCellHeightAt(this.position.x, this.position.z);
    const poolDepth = LIVING_CELL_WATER_LEVEL - rawFloorY;
    const isPoolHere = poolDepth > 0.35 && this.position.y < LIVING_CELL_WATER_LEVEL + 0.18;
    this.inWater = isPoolHere;
    this.underwaterDepth = isPoolHere ? Math.max(0, LIVING_CELL_WATER_LEVEL - this.position.y) : 0;

    let formSpeedMul = 1.0;
    if (activeForm === 'compact') formSpeedMul = 0.96;
    else if (activeForm === 'adhesive') formSpeedMul = 0.94;
    else if (activeForm === 'strong') formSpeedMul = 0.88;

    let targetSpeed = 0;
    if (hasInput) {
      const sprintActive = !input.crawl && (input.sprint || rawMag > 0.86);
      const baseSpeed = 4.65 * formSpeedMul;
      targetSpeed =
        baseSpeed *
        rawMag *
        (input.crawl && !this.inWater ? 0.55 : sprintActive ? 1.56 : 1.0) *
        (this.inWater ? 0.88 : 1.0);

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
      this.yaw.value += angleDiff * Math.min(1, dt * 10);
      this.turnRate = THREE.MathUtils.clamp(
        (this.yaw.value - prevYaw) / Math.max(dt, 0.001) / 6,
        -1,
        1
      );
    } else {
      this.turnRate = THREE.MathUtils.damp(this.turnRate, 0, 10, dt);
    }

    this.currentSpeed = THREE.MathUtils.damp(this.currentSpeed, targetSpeed, hasInput ? 11 : 9, dt);

    const prevX = this.position.x;
    const prevZ = this.position.z;
    if (this.currentSpeed > 0.02) {
      this.position.x += Math.sin(this.yaw.value) * this.currentSpeed * dt;
      this.position.z += Math.cos(this.yaw.value) * this.currentSpeed * dt;
    }

    // Tunnel Clearance Check (prevents Normal/Strong/Adhesive entering tight Compact-Form crevices)
    const blockedTunnel = this.isInsideLowTunnel(
      this.position.x,
      this.position.z,
      playerHeight,
      ctx.tunnels
    );
    if (blockedTunnel) {
      this.position.x = prevX;
      this.position.z = prevZ;
      this.currentSpeed = 0;
      this.blockedFeedback = 'Too tall for narrow passage — switch to Compact Form.';
    }

    // Adhesive Wall Latch Check
    if (activeForm === 'adhesive' && this.climbCooldown <= 0 && hasInput) {
      for (const w of ctx.climbWalls) {
        const wdx = w.x2 - w.x1;
        const wdz = w.z2 - w.z1;
        const wLenSq = wdx * wdx + wdz * wdz;
        if (wLenSq < 0.01) continue;
        const t = THREE.MathUtils.clamp(
          ((this.position.x - w.x1) * wdx + (this.position.z - w.z1) * wdz) / wLenSq,
          0,
          1
        );
        const cx = w.x1 + wdx * t;
        const cz = w.z1 + wdz * t;
        const dist = Math.hypot(this.position.x - cx, this.position.z - cz);
        const dotSide = (this.position.x - cx) * w.normalX + (this.position.z - cz) * w.normalZ;
        if (
          dist < 1.15 + playerRadius &&
          dotSide > 0 &&
          this.position.y >= w.bottomY - 0.3 &&
          this.position.y <= w.topY - 0.35
        ) {
          this.isClimbing = true;
          this.activeClimbWall = w;
          this.verticalVelocity = 0;
          return;
        }
      }
    }

    // Resolve horizontal walls, circle obstacles, cell boundary & pushable boulders
    this.resolveObstaclesAndPushBlocks(dt, activeForm, playerRadius, playerHeight, ctx);

    // Vertical physics: Buoyancy swimming/diving vs Air gravity & Jump
    if (this.inWater) {
      const swimSurfaceY = LIVING_CELL_WATER_LEVEL - 0.32;
      if (input.crawl) {
        // Dive down toward submerged arches / shards!
        this.verticalVelocity = THREE.MathUtils.damp(this.verticalVelocity, -2.9, 6, dt);
      } else if (this.jumpBufferTimer > 0 || input.sprint) {
        if (this.position.y >= swimSurfaceY - 0.25 && this.jumpBufferTimer > 0) {
          // Breach jump out of water onto shore/platforms
          this.verticalVelocity = 6.9;
          this.jumpBufferTimer = 0;
          this.isGrounded = false;
          audio.playJump(false);
        } else {
          this.verticalVelocity = THREE.MathUtils.damp(this.verticalVelocity, 3.2, 6, dt);
        }
      } else {
        // Gentle buoyant hover just below surface (or neutral underwater equilibrium if submerged)
        const targetFloatVel = this.position.y < swimSurfaceY ? (swimSurfaceY - this.position.y) * 1.6 : -2.5;
        this.verticalVelocity = THREE.MathUtils.damp(this.verticalVelocity, targetFloatVel, 4, dt);
      }
      this.position.y += this.verticalVelocity * dt;
    } else {
      if (this.jumpBufferTimer > 0 && this.coyoteTimer > 0) {
        this.verticalVelocity = activeForm === 'strong' ? 6.9 : 7.35;
        this.isGrounded = false;
        this.coyoteTimer = 0;
        this.jumpBufferTimer = 0;
        audio.playJump(activeForm === 'compact');
      }
      this.verticalVelocity -= this.gravity * dt;
      this.position.y += this.verticalVelocity * dt;
    }

    // Evaluate ground & platform support
    const { supportY, bounceImpulse } = this.evaluateSupportSurface(
      this.position.x,
      this.position.z,
      this.position.y,
      ctx
    );

    if (this.position.y <= supportY + 0.02) {
      this.position.y = supportY;
      if (bounceImpulse > 0) {
        this.verticalVelocity = bounceImpulse;
        this.isGrounded = false;
        audio.playJump(true);
      } else {
        this.verticalVelocity = 0;
        this.isGrounded = !this.inWater || this.position.y <= rawFloorY + 0.06;
      }
    } else {
      this.isGrounded = this.inWater;
    }

    // Update rolling/settling pushable blocks
    this.updatePushBlocks(dt, ctx);

    audio.update(
      dt,
      this.currentSpeed > 0.35 && (this.isGrounded || this.inWater),
      this.currentSpeed,
      this.inWater,
      activeForm === 'strong'
    );
  }

  private resolveObstaclesAndPushBlocks(
    dt: number,
    activeForm: MorphFormId,
    playerRadius: number,
    playerHeight: number,
    ctx: LivingCellPhysicsContext
  ): void {
    // 1. Oriented Wall Segments
    for (const w of ctx.walls) {
      if (!w.active) continue;
      if (this.position.y >= w.topY - 0.16 || this.position.y + playerHeight <= w.bottomY) continue;
      const wdx = w.x2 - w.x1;
      const wdz = w.z2 - w.z1;
      const lenSq = wdx * wdx + wdz * wdz;
      if (lenSq < 1e-6) continue;
      const t = THREE.MathUtils.clamp(
        ((this.position.x - w.x1) * wdx + (this.position.z - w.z1) * wdz) / lenSq,
        0,
        1
      );
      const cx = w.x1 + wdx * t;
      const cz = w.z1 + wdz * t;
      const dx = this.position.x - cx;
      const dz = this.position.z - cz;
      const dist = Math.hypot(dx, dz);
      const minD = w.thickness * 0.5 + playerRadius;
      if (dist < minD) {
        const nx = dist > 0.0001 ? dx / dist : 0;
        const nz = dist > 0.0001 ? dz / dist : 1;
        const push = minD - dist;
        this.position.x += nx * push;
        this.position.z += nz * push;
      }
    }

    // 2. Circle Obstacles (pods, domes, locked spheres)
    for (const c of ctx.circleObstacles) {
      if (!c.active) continue;
      if (this.position.y >= c.topY - 0.18 || this.position.y + playerHeight <= c.bottomY) continue;
      const dx = this.position.x - c.x;
      const dz = this.position.z - c.z;
      const dist = Math.hypot(dx, dz);
      const minD = c.radius + playerRadius;
      if (dist < minD && dist > 0.0001) {
        const push = minD - dist;
        this.position.x += (dx / dist) * push;
        this.position.z += (dz / dist) * push;
      }
    }

    // 3. Pushable Bio-Boulders & Pebbles
    for (const blk of ctx.pushBlocks) {
      const blkTop = blk.position.y + blk.height;
      if (this.position.y >= blkTop - 0.25) continue; // standing on top!
      const dx = this.position.x - blk.position.x;
      const dz = this.position.z - blk.position.z;
      const dist = Math.hypot(dx, dz);
      const minD = blk.radius + playerRadius;
      if (dist < minD && dist > 0.0001) {
        const nx = dx / dist;
        const nz = dz / dist;
        const overlap = minD - dist;
        const canPush = blk.mass === 'light' || activeForm === 'strong';
        if (canPush) {
          const pushPower = blk.mass === 'heavy' ? 2.6 : 4.2;
          blk.velocity.x = -nx * pushPower;
          blk.velocity.z = -nz * pushPower;
          this.position.x += nx * overlap * 0.55;
          this.position.z += nz * overlap * 0.55;
        } else {
          this.position.x += nx * overlap;
          this.position.z += nz * overlap;
          this.blockedFeedback = `Heavy ${blk.name} — requires Strong Form to push.`;
        }
      }
    }

    // 4. Outer Cell Rim Clamp (rNorm <= 0.905 keeps Little Cup inside the sculpted cell wall)
    const rNorm = cellNormalizedRadius(this.position.x, this.position.z);
    if (rNorm > 0.905) {
      const s = 0.905 / rNorm;
      this.position.x *= s;
      this.position.z *= s;
    }

    // Clamp unused dt warning cleanly
    void dt;
  }

  private updatePushBlocks(dt: number, ctx: LivingCellPhysicsContext): void {
    for (const blk of ctx.pushBlocks) {
      if (Math.hypot(blk.velocity.x, blk.velocity.z) > 0.02) {
        const nx = blk.position.x + blk.velocity.x * dt;
        const nz = blk.position.z + blk.velocity.z * dt;
        // Keep pushed block inside cell & out of solid walls
        let blocked = cellNormalizedRadius(nx, nz) > 0.88;
        if (!blocked) {
          for (const w of ctx.walls) {
            if (!w.active) continue;
            if (blk.position.y >= w.topY - 0.2 || blk.position.y + blk.height <= w.bottomY) continue;
            const wdx = w.x2 - w.x1;
            const wdz = w.z2 - w.z1;
            const lenSq = wdx * wdx + wdz * wdz;
            if (lenSq < 1e-6) continue;
            const t = THREE.MathUtils.clamp(((nx - w.x1) * wdx + (nz - w.z1) * wdz) / lenSq, 0, 1);
            const cx = w.x1 + wdx * t;
            const cz = w.z1 + wdz * t;
            if (Math.hypot(nx - cx, nz - cz) < w.thickness * 0.5 + blk.radius) {
              blocked = true;
              break;
            }
          }
        }
        if (!blocked) {
          blk.position.x = nx;
          blk.position.z = nz;
        }
      }
      blk.velocity.x = THREE.MathUtils.damp(blk.velocity.x, 0, 8, dt);
      blk.velocity.z = THREE.MathUtils.damp(blk.velocity.z, 0, 8, dt);
      blk.position.y = livingCellHeightAt(blk.position.x, blk.position.z);
      blk.mesh.position.copy(blk.position);
    }
  }
}
