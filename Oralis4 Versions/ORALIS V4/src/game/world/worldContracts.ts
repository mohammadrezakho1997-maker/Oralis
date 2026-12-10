import * as THREE from 'three';

/**
 * Clean abstraction separating world collision queries from rendering backends
 * (procedural terrains, Classic V2 basin, Living Cell chambers, or SPZ/PLY worlds).
 */
export interface WorldCollisionSystem {
  readonly waterLevel: number;
  readonly worldRadius: number;
  groundHeightAt(x: number, z: number): number;
  resolveHorizontalCollision(position: THREE.Vector3, playerRadius: number): void;
  clampCameraPosition(cameraPos: THREE.Vector3, targetPos: THREE.Vector3): void;
  isWaterAt(x: number, z: number): boolean;
  isBioMatAt(x: number, z: number): boolean;
  getZoneAt(x: number, z: number): { name: string; inDarkZone: boolean };
}

/**
 * Clean abstraction for any 3D world render layer mounted inside OralisGameEngine's
 * single Three.js scene and WebGLRenderer loop.
 */
export interface WorldRenderSystem {
  readonly root: THREE.Group;
  update(dt: number, elapsed: number, playerPos: THREE.Vector3): void;
  dispose(): void;
}

export interface WorldEnvironmentModule {
  readonly id: string;
  readonly name: string;
  readonly render: WorldRenderSystem;
  readonly collision: WorldCollisionSystem;
}
