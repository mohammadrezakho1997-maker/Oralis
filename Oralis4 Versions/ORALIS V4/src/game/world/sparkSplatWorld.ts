import * as THREE from 'three';
import { SparkRenderer, SplatFileType, SplatMesh } from '@sparkjsdev/spark';
import { ORALIS_ASSETS } from '../assets/manifest';

export interface SparkSplatWorldOptions {
  renderer: THREE.WebGLRenderer;
  url?: string;
  isSoftwareGl?: boolean;
  onProgress?: (fraction: number) => void;
}

export interface SparkSplatWorldHandle {
  readonly root: THREE.Group;
  readonly sparkRenderer: SparkRenderer;
  readonly splatMesh: SplatMesh;
  readonly ready: Promise<{ numSplats: number; bounds: THREE.Box3 }>;
  getWorldInfo: () => { loaded: boolean; numSplats: number; bounds: THREE.Box3 | null };
  dispose: () => void;
}

const EXPECTED_SPZ_BYTES = 11_327_758;

/**
 * Loads and renders the uploaded Oralis Gaussian Splat (.spz) inside the
 * existing Three.js WebGL2 scene via @sparkjsdev/spark.
 *
 * Source coordinate convention: Z-up (X/Y horizontal, +Z elevation).
 * Converted to Three.js Y-up via rotation.x = -Math.PI / 2 on the world root.
 */
export function createSparkSplatWorld(options: SparkSplatWorldOptions): SparkSplatWorldHandle {
  const {
    renderer,
    url = ORALIS_ASSETS.world.gaussianSplatSPZ,
    isSoftwareGl = false,
    onProgress,
  } = options;

  const sparkRenderer = new SparkRenderer({
    renderer,
    enableLod: false,
    sortRadial: true,
    maxStdDev: isSoftwareGl ? Math.sqrt(4) : Math.sqrt(8),
    minPixelRadius: isSoftwareGl ? 1.5 : 0,
    maxPixelRadius: isSoftwareGl ? 64 : 512,
    minSortIntervalMs: isSoftwareGl ? 120 : 0,
  });
  sparkRenderer.name = 'OralisSparkRenderer';

  const root = new THREE.Group();
  root.name = 'OralisSplatWorldRoot';

  const splatMesh = new SplatMesh({
    url,
    fileType: SplatFileType.SPZ,
    nonLod: true,
    onProgress: (evt) => {
      if (!onProgress) return;
      const total = evt.lengthComputable && evt.total > 0 ? evt.total : EXPECTED_SPZ_BYTES;
      onProgress(Math.min(0.98, evt.loaded / total));
    },
  });
  splatMesh.name = 'OralisGaussianSplatMesh';

  // Convert source Z-up coordinates -> Three.js Y-up coordinates:
  // (x, y, z)_src -> (x, z, -y)_three
  splatMesh.rotation.x = -Math.PI / 2;
  root.add(splatMesh);

  let loaded = false;
  let numSplats = 0;
  let worldBounds: THREE.Box3 | null = null;
  let disposed = false;

  const ready = splatMesh.initialized.then((mesh) => {
    if (disposed) {
      return { numSplats: 0, bounds: new THREE.Box3() };
    }
    loaded = true;
    numSplats = mesh.packedSplats?.numSplats ?? mesh.splats?.getNumSplats() ?? 0;
    try {
      const localBox = mesh.getBoundingBox(true);
      mesh.updateMatrixWorld(true);
      worldBounds = localBox.clone().applyMatrix4(mesh.matrixWorld);
    } catch {
      worldBounds = new THREE.Box3(
        new THREE.Vector3(-17, -3, -17),
        new THREE.Vector3(17, 16, 17)
      );
    }
    onProgress?.(1);
    return { numSplats, bounds: worldBounds };
  });

  return {
    root,
    sparkRenderer,
    splatMesh,
    ready,
    getWorldInfo: () => ({
      loaded,
      numSplats,
      bounds: worldBounds,
    }),
    dispose: () => {
      disposed = true;
      splatMesh.dispose();
      sparkRenderer.dispose();
    },
  };
}
