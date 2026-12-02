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

  public updateTitlePan(camera: THREE.PerspectiveCamera, elapsed: number, playerPos: THREE.Vector3): void {
    const orbitAngle = Math.PI + Math.sin(elapsed * 0.18) * 0.45;
    const rad = 4.8;
    const camX = playerPos.x + Math.sin(orbitAngle) * rad;
    const camZ = playerPos.z + Math.cos(orbitAngle) * rad;
    const terrainH = groundHeightAt(camX, camZ);
    const camY = Math.max(terrainH + 0.9, playerPos.y + 1.55 + Math.sin(elapsed * 0.3) * 0.25);

    camera.position.set(camX, camY, camZ);
    camera.lookAt(playerPos.x, playerPos.y + 0.55, playerPos.z - 0.6);
  }

  public update(
    dt: number,
    camera: THREE.PerspectiveCamera,
    playerPos: THREE.Vector3,
    isAbsorbing: boolean,
    colliders: CircleCollider[]
  ): void {
    const targetDist = isAbsorbing ? 3.25 : 4.65;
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
    const minGroundY = groundHeightAt(rawX, rawZ) + 0.42;
    this.desiredCamPos.set(rawX, Math.max(rawY, minGroundY), rawZ);

    // Simple radial push-out against giant membrane blisters / diatom pillars
    for (const col of colliders) {
      const dx = this.desiredCamPos.x - col.x;
      const dz = this.desiredCamPos.z - col.z;
      const d = Math.hypot(dx, dz);
      const minD = col.radius + 0.45;
      if (d < minD && d > 0.001 && this.desiredCamPos.y < groundHeightAt(col.x, col.z) + col.height) {
        this.desiredCamPos.x = col.x + (dx / d) * minD;
        this.desiredCamPos.z = col.z + (dz / d) * minD;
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
