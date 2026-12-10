import * as THREE from 'three';
import { CircleCollider, groundHeightAt } from './environment';

export class ThirdPersonCameraController {
  public yaw = Math.PI; // Facing -Z at start (looking toward Bio-Sprout and Radiolarian Spire)
  public pitch = 0.34;
  private distance = 4.6;
  private targetPos = new THREE.Vector3();
  private desiredCamPos = new THREE.Vector3();
  private currentCamPos = new THREE.Vector3(0, 3, 12);
  private lookTarget = new THREE.Vector3();
  private shakeIntensity = 0;

  public rotateBy(deltaYaw: number, deltaPitch: number): void {
    this.yaw -= deltaYaw;
    this.pitch = THREE.MathUtils.clamp(this.pitch + deltaPitch, -0.18, 1.08);
  }

  public addShake(amount: number): void {
    this.shakeIntensity = Math.min(0.28, this.shakeIntensity + amount);
  }

  public snapToGameplay(
    camera: THREE.PerspectiveCamera,
    playerPos: THREE.Vector3,
    groundHeightFn: (x: number, z: number) => number = groundHeightAt,
    boundsClamp?: { minX: number; maxX: number; minZ: number; maxZ: number }
  ): void {
    const dist = boundsClamp ? 3.85 : this.distance;
    this.distance = dist;
    const horizDist = Math.cos(this.pitch) * dist;
    const vertDist = Math.sin(this.pitch) * dist;
    let x = playerPos.x - Math.sin(this.yaw) * horizDist;
    let z = playerPos.z - Math.cos(this.yaw) * horizDist;
    if (boundsClamp) {
      x = THREE.MathUtils.clamp(x, boundsClamp.minX + 0.25, boundsClamp.maxX - 0.25);
      z = THREE.MathUtils.clamp(z, boundsClamp.minZ + 0.25, boundsClamp.maxZ - 0.25);
    }
    const y = Math.max(groundHeightFn(x, z) + 0.55, playerPos.y + 0.68 + vertDist);
    this.currentCamPos.set(x, y, z);
    camera.position.copy(this.currentCamPos);
    camera.lookAt(playerPos.x, playerPos.y + 0.55, playerPos.z);
  }

  public updateTitlePan(
    camera: THREE.PerspectiveCamera,
    elapsed: number,
    playerPos: THREE.Vector3,
    groundHeightFn: (x: number, z: number) => number = groundHeightAt,
    boundsClamp?: { minX: number; maxX: number; minZ: number; maxZ: number }
  ): void {
    // Showcase Oralis from an unobstructed front 3/4 angle inside open space
    const baseAngle = boundsClamp ? 2.28 : Math.PI + 0.42;
    const orbitAngle = baseAngle + Math.sin(elapsed * 0.22) * 0.22;
    const rad = boundsClamp ? 2.55 : 2.85;
    let camX = playerPos.x + Math.sin(orbitAngle) * rad;
    let camZ = playerPos.z + Math.cos(orbitAngle) * rad;
    if (boundsClamp) {
      camX = THREE.MathUtils.clamp(camX, boundsClamp.minX + 0.35, boundsClamp.maxX - 0.35);
      camZ = THREE.MathUtils.clamp(camZ, boundsClamp.minZ + 0.35, boundsClamp.maxZ - 0.35);
    }
    const terrainH = groundHeightFn(camX, camZ);
    const camY = Math.max(terrainH + 0.72, playerPos.y + 1.15 + Math.sin(elapsed * 0.35) * 0.12);

    camera.position.set(camX, camY, camZ);
    // Offset look target slightly so Oralis sits comfortably right of the title lockup
    camera.lookAt(
      playerPos.x + (boundsClamp ? 0.22 : 0.45),
      playerPos.y + 0.56,
      playerPos.z + (boundsClamp ? 0.22 : 0)
    );
  }

  public update(
    dt: number,
    camera: THREE.PerspectiveCamera,
    playerPos: THREE.Vector3,
    isAbsorbing: boolean,
    colliders: CircleCollider[],
    groundHeightFn: (x: number, z: number) => number = groundHeightAt,
    boundsClamp?: { minX: number; maxX: number; minZ: number; maxZ: number }
  ): void {
    const targetDist = isAbsorbing ? 3.15 : boundsClamp ? 3.85 : 4.65;
    this.distance = THREE.MathUtils.damp(this.distance, targetDist, 6, dt);

    const targetHeightOffset = isAbsorbing ? 0.72 : 0.68;
    this.targetPos.set(playerPos.x, playerPos.y + targetHeightOffset, playerPos.z);

    // Compute orbital offset behind camera yaw
    const horizDist = Math.cos(this.pitch) * this.distance;
    const vertDist = Math.sin(this.pitch) * this.distance;

    const rawX = this.targetPos.x - Math.sin(this.yaw) * horizDist;
    const rawZ = this.targetPos.z - Math.cos(this.yaw) * horizDist;
    const rawY = this.targetPos.y + vertDist;

    // Terrain collision clamp so camera never clips underground
    const minGroundY = groundHeightFn(rawX, rawZ) + 0.42;
    this.desiredCamPos.set(rawX, Math.max(rawY, minGroundY), rawZ);

    // Line-of-sight pull-in if a tall wall/island collider blocks view between player and camera
    const steps = 10;
    for (let s = 1; s <= steps; s++) {
      const t = s / steps;
      const sx = THREE.MathUtils.lerp(this.targetPos.x, this.desiredCamPos.x, t);
      const sy = THREE.MathUtils.lerp(this.targetPos.y, this.desiredCamPos.y, t);
      const sz = THREE.MathUtils.lerp(this.targetPos.z, this.desiredCamPos.z, t);

      let blocked = false;
      for (const col of colliders) {
        if (col.height < 1.35) continue; // Only pull in for tall walls/islands, not low spores
        const dx = sx - col.x;
        const dz = sz - col.z;
        const d = Math.hypot(dx, dz);
        const minD = col.radius + 0.35;
        if (d < minD && sy < groundHeightFn(col.x, col.z) + col.height) {
          const safeT = Math.max(0.28, (s - 1) / steps);
          this.desiredCamPos.lerpVectors(this.targetPos, this.desiredCamPos, safeT);
          this.desiredCamPos.y = Math.max(
            this.desiredCamPos.y,
            groundHeightFn(this.desiredCamPos.x, this.desiredCamPos.z) + 0.55
          );
          blocked = true;
          break;
        }
      }
      if (blocked) break;
    }

    // Also clamp camera inside bounded chamber interiors so perimeter walls don't occlude Little Cup
    if (boundsClamp) {
      const clampedX = THREE.MathUtils.clamp(
        this.desiredCamPos.x,
        boundsClamp.minX + 0.25,
        boundsClamp.maxX - 0.25
      );
      const clampedZ = THREE.MathUtils.clamp(
        this.desiredCamPos.z,
        boundsClamp.minZ + 0.25,
        boundsClamp.maxZ - 0.25
      );
      if (clampedX !== this.desiredCamPos.x || clampedZ !== this.desiredCamPos.z) {
        this.desiredCamPos.x = clampedX;
        this.desiredCamPos.z = clampedZ;
        // Slightly elevate camera when backed near a boundary wall
        this.desiredCamPos.y = Math.max(this.desiredCamPos.y, this.targetPos.y + 1.35);
      }
    }

    // Exponentially damped follow
    const smoothLambda = 11;
    this.currentCamPos.x = THREE.MathUtils.damp(this.currentCamPos.x, this.desiredCamPos.x, smoothLambda, dt);
    this.currentCamPos.y = THREE.MathUtils.damp(this.currentCamPos.y, this.desiredCamPos.y, smoothLambda, dt);
    this.currentCamPos.z = THREE.MathUtils.damp(this.currentCamPos.z, this.desiredCamPos.z, smoothLambda, dt);

    camera.position.copy(this.currentCamPos);

    if (this.shakeIntensity > 0.001) {
      camera.position.x += (Math.random() - 0.5) * this.shakeIntensity;
      camera.position.y += (Math.random() - 0.5) * this.shakeIntensity * 0.7;
      this.shakeIntensity = THREE.MathUtils.damp(this.shakeIntensity, 0, 12, dt);
    }

    this.lookTarget.set(
      playerPos.x,
      playerPos.y + (isAbsorbing ? 0.62 : 0.55),
      playerPos.z
    );
    camera.lookAt(this.lookTarget);
  }
}
