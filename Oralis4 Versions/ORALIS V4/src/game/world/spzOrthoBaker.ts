import * as THREE from 'three';
import { SparkRenderer, SplatFileType, SplatMesh } from '@sparkjsdev/spark';
import { ORALIS_ASSETS } from '../assets/manifest';

export interface SpzOrthoBakeOptions {
  url?: string;
  centerX: number;
  centerZ: number;
  sizeMeters: number;
  resolution?: number;
  clipTopY?: number;
  clipBottomY?: number;
  backgroundHex?: string;
}

export interface SpzOrthoBakeResult {
  canvas: HTMLCanvasElement;
  dataUrl: string;
  width: number;
  height: number;
  numSplats: number;
  activeSplats: number;
}

async function waitForWebGLSync(gl: WebGL2RenderingContext): Promise<void> {
  const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
  gl.flush();
  if (!sync) return;
  while (true) {
    const status = gl.getSyncParameter(sync, gl.SYNC_STATUS);
    if (status !== gl.UNSIGNALED) break;
    await new Promise<void>((r) => setTimeout(r, 10));
  }
  gl.deleteSync(sync);
}

/**
 * Renders a top-down orthographic colour bake from the uploaded .spz Gaussian Splat world.
 * Uses camera near/far clipping below overhead sky/mist splats (Z_src > ~1.6m) so the
 * ground, chamber ridges, and pool basins remain crisp and haze-free.
 */
export async function bakeSpzOrthographicTile(
  options: SpzOrthoBakeOptions
): Promise<SpzOrthoBakeResult> {
  const {
    url = ORALIS_ASSETS.world.gaussianSplatSPZ,
    centerX,
    centerZ,
    sizeMeters,
    resolution = 2048,
    clipTopY = 1.6,
    clipBottomY = -3.2,
    backgroundHex = '#4a3236',
  } = options;

  const half = sizeMeters * 0.5;
  const renderer = new THREE.WebGLRenderer({
    antialias: false,
    preserveDrawingBuffer: true,
    powerPreference: 'high-performance',
  });
  renderer.setPixelRatio(1);
  renderer.setSize(resolution, resolution, false);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.NoToneMapping;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(backgroundHex);

  const near = 0.05;
  const far = Math.max(1.0, clipTopY - clipBottomY + near);
  const camera = new THREE.OrthographicCamera(-half, half, half, -half, near, far);
  camera.position.set(centerX, clipTopY + near, centerZ);
  camera.up.set(0, 0, -1);
  camera.lookAt(centerX, clipBottomY, centerZ);
  camera.updateMatrixWorld(true);
  camera.updateProjectionMatrix();

  const sparkRenderer = new SparkRenderer({
    renderer,
    autoUpdate: false,
    enableLod: false,
    sortRadial: true,
    maxStdDev: Math.sqrt(8),
    maxPixelRadius: 512,
    minSortIntervalMs: 0,
  });
  scene.add(sparkRenderer);

  const splatMesh = new SplatMesh({
    url,
    fileType: SplatFileType.SPZ,
    nonLod: true,
  });
  // Convert source Z-up -> Three.js Y-up: (x, y, z)_src -> (x, z, -y)_three
  splatMesh.rotation.x = -Math.PI / 2;
  scene.add(splatMesh);

  await splatMesh.initialized;
  scene.updateMatrixWorld(true);
  const numSplats = splatMesh.packedSplats?.numSplats ?? splatMesh.splats?.getNumSplats() ?? 0;

  // Explicitly await Spark accumulator generation + GPU depth readback + WASM sort
  await sparkRenderer.update({ scene, camera });
  await waitForWebGLSync(renderer.getContext() as WebGL2RenderingContext);

  renderer.render(scene, camera);
  await waitForWebGLSync(renderer.getContext() as WebGL2RenderingContext);

  const activeSplats = sparkRenderer.activeSplats;

  const outCanvas = document.createElement('canvas');
  outCanvas.width = resolution;
  outCanvas.height = resolution;
  const ctx = outCanvas.getContext('2d')!;
  ctx.drawImage(renderer.domElement, 0, 0, resolution, resolution);
  const dataUrl = outCanvas.toDataURL('image/png');

  splatMesh.dispose();
  sparkRenderer.dispose();
  renderer.forceContextLoss();
  renderer.dispose();

  return {
    canvas: outCanvas,
    dataUrl,
    width: resolution,
    height: resolution,
    numSplats,
    activeSplats,
  };
}
