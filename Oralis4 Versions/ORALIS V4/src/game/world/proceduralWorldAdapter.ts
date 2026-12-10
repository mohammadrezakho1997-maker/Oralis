import * as THREE from 'three';
import {
  groundHeightAt as proceduralGroundHeightAt,
  MicroscopicEnvironment,
} from '../environment';
import { WorldCollisionSystem, WorldEnvironmentModule } from './worldContracts';

/**
 * Adapts the preserved Classic V2 MicroscopicEnvironment to the clean
 * WorldEnvironmentModule contract without altering any original behavior.
 */
export function wrapMicroscopicEnvironment(env: MicroscopicEnvironment): WorldEnvironmentModule {
  const collision: WorldCollisionSystem = {
    waterLevel: env.waterLevel,
    worldRadius: env.worldRadius,
    groundHeightAt: (x, z) => proceduralGroundHeightAt(x, z),
    resolveHorizontalCollision: (position, playerRadius) => {
      for (const col of env.colliders) {
        const dx = position.x - col.x;
        const dz = position.z - col.z;
        const dist = Math.hypot(dx, dz);
        const minDist = col.radius + playerRadius;
        const colTop = proceduralGroundHeightAt(col.x, col.z) + col.height;
        if (dist < minDist && dist > 0.0001 && position.y < colTop - 0.15) {
          const push = minDist - dist;
          position.x += (dx / dist) * push;
          position.z += (dz / dist) * push;
        }
      }

      const r = Math.hypot(position.x, position.z);
      if (r > env.worldRadius) {
        const s = env.worldRadius / r;
        position.x *= s;
        position.z *= s;
      }
    },
    clampCameraPosition: (cameraPos) => {
      const minY = proceduralGroundHeightAt(cameraPos.x, cameraPos.z) + 0.42;
      if (cameraPos.y < minY) cameraPos.y = minY;
    },
    isWaterAt: (x, z) => env.isWaterAt(x, z),
    isBioMatAt: (x, z) => env.isBioMatAt(x, z),
    getZoneAt: (x, z) => env.getZoneAt(x, z),
  };

  return {
    id: 'classic-biofilm-basin',
    name: 'Biofilm Basin (Classic V2)',
    render: {
      root: env.group,
      update: (dt, elapsed, playerPos) => env.update(dt, elapsed, playerPos),
      dispose: () => env.dispose(),
    },
    collision,
  };
}
