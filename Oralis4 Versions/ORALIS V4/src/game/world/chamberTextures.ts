import * as THREE from 'three';

export interface ChamberTextureSet {
  floorMicroNormalMap: THREE.CanvasTexture;
  floorMicroRoughnessMap: THREE.CanvasTexture;
  wallAlbedoMap: THREE.CanvasTexture;
  wallNormalMap: THREE.CanvasTexture;
  wallRoughnessMap: THREE.CanvasTexture;
  wallEmissiveMap: THREE.CanvasTexture;
  poolRippleNormalMap: THREE.CanvasTexture;
  dispose: () => void;
}

function hash2D(ix: number, iy: number): number {
  const n = Math.sin(ix * 127.1 + iy * 311.7) * 43758.5453123;
  return n - Math.floor(n);
}

function tileableValueNoise(u: number, v: number, freq: number): number {
  const x = u * freq;
  const y = v * freq;
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);

  const wrap = (k: number) => ((k % freq) + freq) % freq;
  const a = hash2D(wrap(ix), wrap(iy));
  const b = hash2D(wrap(ix + 1), wrap(iy));
  const c = hash2D(wrap(ix), wrap(iy + 1));
  const d = hash2D(wrap(ix + 1), wrap(iy + 1));

  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
}

function tileableFbm(u: number, v: number, baseFreq: number, octaves = 4): number {
  let sum = 0;
  let amp = 0.5;
  let freq = baseFreq;
  let norm = 0;
  for (let i = 0; i < octaves; i++) {
    sum += tileableValueNoise(u, v, freq) * amp;
    norm += amp;
    amp *= 0.5;
    freq *= 2;
  }
  return sum / norm;
}

function tileableCellularPores(u: number, v: number, cells: number): { dist: number; edge: number; id: number } {
  const gx = u * cells;
  const gy = v * cells;
  const ix = Math.floor(gx);
  const iy = Math.floor(gy);
  let d1 = 9;
  let d2 = 9;
  let bestId = 0;

  const wrap = (k: number) => ((k % cells) + cells) % cells;
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      const cx = wrap(ix + dx);
      const cy = wrap(iy + dy);
      const jx = ix + dx + 0.18 + 0.64 * hash2D(cx * 13 + 3, cy * 19 + 7);
      const jy = iy + dy + 0.18 + 0.64 * hash2D(cx * 29 + 11, cy * 37 + 5);
      const d = Math.hypot(gx - jx, gy - jy);
      if (d < d1) {
        d2 = d1;
        d1 = d;
        bestId = hash2D(cx + 17, cy + 43);
      } else if (d < d2) {
        d2 = d;
      }
    }
  }
  return { dist: d1, edge: d2 - d1, id: bestId };
}

function heightBufferToNormalCanvas(
  size: number,
  heights: Float32Array,
  strength: number
): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(size, size);
  const d = img.data;

  for (let y = 0; y < size; y++) {
    const ym = (y - 1 + size) % size;
    const yp = (y + 1) % size;
    for (let x = 0; x < size; x++) {
      const xm = (x - 1 + size) % size;
      const xp = (x + 1) % size;
      const dx = (heights[y * size + xp] - heights[y * size + xm]) * strength;
      const dy = (heights[yp * size + x] - heights[ym * size + x]) * strength;
      const nx = -dx;
      const ny = -dy;
      const nz = 1.0;
      const inv = 1 / Math.hypot(nx, ny, nz);
      const o = (y * size + x) * 4;
      d[o] = Math.round((nx * inv * 0.5 + 0.5) * 255);
      d[o + 1] = Math.round((ny * inv * 0.5 + 0.5) * 255);
      d[o + 2] = Math.round((nz * inv * 0.5 + 0.5) * 255);
      d[o + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return canvas;
}

function makeRepeatTexture(
  canvas: HTMLCanvasElement,
  repeatX: number,
  repeatY: number,
  isColor: boolean,
  anisotropy: number
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = anisotropy;
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Generates high-resolution biological tissue PBR textures for the prototype chamber:
 * - Tiled floor micro-pores & membrane folds (UV channel 1)
 * - Dedicated sculpted wall rose/pink/mauve/crimson tissue albedo, normal, roughness & emissive pore maps
 * - Seamless dual-ripple cyan pool normal map
 */
export function createChamberTextureSet(
  maxAnisotropy: number,
  isSoftwareGl: boolean
): ChamberTextureSet {
  const ani = Math.min(8, maxAnisotropy || 1);
  const floorSize = isSoftwareGl ? 256 : 512;
  const wallSize = isSoftwareGl ? 256 : 512;
  const poolSize = 256;

  // 1. Floor micro-detail height & roughness (tiled 6x6 across 12m chamber -> ~2m per tile)
  const floorH = new Float32Array(floorSize * floorSize);
  const floorRoughCanvas = document.createElement('canvas');
  floorRoughCanvas.width = floorSize;
  floorRoughCanvas.height = floorSize;
  const frCtx = floorRoughCanvas.getContext('2d')!;
  const frImg = frCtx.createImageData(floorSize, floorSize);

  for (let y = 0; y < floorSize; y++) {
    const v = y / floorSize;
    for (let x = 0; x < floorSize; x++) {
      const u = x / floorSize;
      const cell = tileableCellularPores(u, v, 8);
      const microPore = tileableCellularPores(u, v, 24);
      const veins = Math.pow(Math.max(0, 1 - cell.edge * 4.5), 2.2);
      const fbm = tileableFbm(u, v, 6, 4);
      const poreDimple = Math.max(0, 1 - microPore.dist * 3.1);
      const h = fbm * 0.55 + veins * 0.35 - poreDimple * 0.28;
      floorH[y * floorSize + x] = h;

      // Moist recessed veins & pores are glossier (darker roughness) than raised tissue folds
      const roughVal = Math.round(
        THREE.MathUtils.clamp(0.46 + fbm * 0.26 - veins * 0.18 - poreDimple * 0.12, 0.2, 0.88) * 255
      );
      const o = (y * floorSize + x) * 4;
      frImg.data[o] = roughVal;
      frImg.data[o + 1] = roughVal;
      frImg.data[o + 2] = roughVal;
      frImg.data[o + 3] = 255;
    }
  }
  frCtx.putImageData(frImg, 0, 0);
  const floorNormalCanvas = heightBufferToNormalCanvas(floorSize, floorH, 2.8);

  const floorMicroNormalMap = makeRepeatTexture(floorNormalCanvas, 6, 6, false, ani);
  floorMicroNormalMap.channel = 1;
  const floorMicroRoughnessMap = makeRepeatTexture(floorRoughCanvas, 6, 6, false, ani);
  floorMicroRoughnessMap.channel = 1;

  // 2. Sculpted biological wall albedo, normal, roughness & subtle magenta pore emissive
  const wallH = new Float32Array(wallSize * wallSize);
  const wallAlbCanvas = document.createElement('canvas');
  wallAlbCanvas.width = wallSize;
  wallAlbCanvas.height = wallSize;
  const waCtx = wallAlbCanvas.getContext('2d')!;
  const waImg = waCtx.createImageData(wallSize, wallSize);

  const wallRoughCanvas = document.createElement('canvas');
  wallRoughCanvas.width = wallSize;
  wallRoughCanvas.height = wallSize;
  const wrCtx = wallRoughCanvas.getContext('2d')!;
  const wrImg = wrCtx.createImageData(wallSize, wallSize);

  const wallEmissiveCanvas = document.createElement('canvas');
  wallEmissiveCanvas.width = wallSize;
  wallEmissiveCanvas.height = wallSize;
  const weCtx = wallEmissiveCanvas.getContext('2d')!;
  const weImg = weCtx.createImageData(wallSize, wallSize);

  for (let y = 0; y < wallSize; y++) {
    const v = y / wallSize;
    for (let x = 0; x < wallSize; x++) {
      const u = x / wallSize;
      // Vertical muscle/membrane striation + cellular folds + fine recessed pores
      const fiber = Math.sin(u * Math.PI * 24 + tileableFbm(u, v, 5, 3) * 5.0) * 0.5 + 0.5;
      const cell = tileableCellularPores(u, v, 9);
      const pores = tileableCellularPores(u, v, 20);
      const micro = tileableCellularPores(u, v, 42);
      const fbm = tileableFbm(u, v, 8, 4);

      const ridge = Math.pow(fiber, 1.6) * 0.34 + Math.max(0, 1 - cell.edge * 4.8) * 0.38;
      const porePit = pores.id > 0.8 ? Math.max(0, 1 - pores.dist * 4.4) : 0;
      const smallDimple = Math.max(0, 1 - micro.dist * 4.6) * 0.16;

      const h = fbm * 0.45 + ridge * 0.52 - porePit * 0.48 - smallDimple;
      wallH[y * wallSize + x] = h;

      // Rich rose, mauve, and deep organic crimson-plum palette with natural crevices
      const crevice = THREE.MathUtils.clamp(1 - ridge * 0.88 + porePit * 0.55, 0, 1);
      const r = THREE.MathUtils.lerp(186, 102, crevice) + (fbm - 0.5) * 24;
      const g = THREE.MathUtils.lerp(112, 46, crevice) + (fbm - 0.5) * 16;
      const b = THREE.MathUtils.lerp(134, 70, crevice) + (fbm - 0.5) * 18;

      // Subtle violet-magenta bioluminescence deep inside tiny scattered pores
      const glow = Math.pow(porePit, 2.8) * 0.65;
      const finalR = THREE.MathUtils.clamp(r + glow * 44, 0, 255);
      const finalG = THREE.MathUtils.clamp(g - glow * 10, 0, 255);
      const finalB = THREE.MathUtils.clamp(b + glow * 88, 0, 255);

      const o = (y * wallSize + x) * 4;
      waImg.data[o] = Math.round(finalR);
      waImg.data[o + 1] = Math.round(finalG);
      waImg.data[o + 2] = Math.round(finalB);
      waImg.data[o + 3] = 255;

      const wrVal = Math.round(
        THREE.MathUtils.clamp(0.62 + fbm * 0.22 - ridge * 0.1 - porePit * 0.12, 0.34, 0.92) * 255
      );
      wrImg.data[o] = wrVal;
      wrImg.data[o + 1] = wrVal;
      wrImg.data[o + 2] = wrVal;
      wrImg.data[o + 3] = 255;

      weImg.data[o] = Math.round(glow * 145);
      weImg.data[o + 1] = Math.round(glow * 32);
      weImg.data[o + 2] = Math.round(glow * 175);
      weImg.data[o + 3] = 255;
    }
  }
  waCtx.putImageData(waImg, 0, 0);
  wrCtx.putImageData(wrImg, 0, 0);
  weCtx.putImageData(weImg, 0, 0);
  const wallNormalCanvas = heightBufferToNormalCanvas(wallSize, wallH, 3.2);

  const wallAlbedoMap = makeRepeatTexture(wallAlbCanvas, 1, 1, true, ani);
  const wallNormalMap = makeRepeatTexture(wallNormalCanvas, 1, 1, false, ani);
  const wallRoughnessMap = makeRepeatTexture(wallRoughCanvas, 1, 1, false, ani);
  const wallEmissiveMap = makeRepeatTexture(wallEmissiveCanvas, 1, 1, true, ani);

  // 3. Seamless pool ripple normal map
  const poolH = new Float32Array(poolSize * poolSize);
  for (let y = 0; y < poolSize; y++) {
    const v = y / poolSize;
    for (let x = 0; x < poolSize; x++) {
      const u = x / poolSize;
      const w1 = Math.sin(u * Math.PI * 6 + v * Math.PI * 4);
      const w2 = Math.cos(u * Math.PI * 4 - v * Math.PI * 8);
      const fbm = tileableFbm(u, v, 6, 3);
      poolH[y * poolSize + x] = w1 * 0.25 + w2 * 0.25 + fbm * 0.65;
    }
  }
  const poolNormalCanvas = heightBufferToNormalCanvas(poolSize, poolH, 2.2);
  const poolRippleNormalMap = makeRepeatTexture(poolNormalCanvas, 4, 5, false, ani);

  return {
    floorMicroNormalMap,
    floorMicroRoughnessMap,
    wallAlbedoMap,
    wallNormalMap,
    wallRoughnessMap,
    wallEmissiveMap,
    poolRippleNormalMap,
    dispose: () => {
      floorMicroNormalMap.dispose();
      floorMicroRoughnessMap.dispose();
      wallAlbedoMap.dispose();
      wallNormalMap.dispose();
      wallRoughnessMap.dispose();
      wallEmissiveMap.dispose();
      poolRippleNormalMap.dispose();
    },
  };
}
