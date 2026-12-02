import * as THREE from 'three';

export interface ProceduralTextureSet {
  oralisSkinMap: THREE.CanvasTexture;
  oralisBumpMap: THREE.CanvasTexture;
  oralisRoughnessMap: THREE.CanvasTexture;
  oralisBiolumMap: THREE.CanvasTexture;
  oralisIrisMap: THREE.CanvasTexture;
  biofilmMap: THREE.CanvasTexture;
  biofilmBumpMap: THREE.CanvasTexture;
  diatomMap: THREE.CanvasTexture;
  diatomAlphaMap: THREE.CanvasTexture;
  membraneMap: THREE.CanvasTexture;
  contactShadowMap: THREE.CanvasTexture;
  sporeSpriteMap: THREE.CanvasTexture;
  dispose: () => void;
}

function hash2D(x: number, y: number): number {
  const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123;
  return n - Math.floor(n);
}

function valueNoise(x: number, y: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);
  const a = hash2D(ix, iy);
  const b = hash2D(ix + 1, iy);
  const c = hash2D(ix, iy + 1);
  const d = hash2D(ix + 1, iy + 1);
  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
}

function fbm(x: number, y: number, octaves = 4): number {
  let sum = 0;
  let amp = 0.5;
  let freq = 1;
  for (let i = 0; i < octaves; i++) {
    sum += amp * valueNoise(x * freq, y * freq);
    freq *= 2.02;
    amp *= 0.5;
  }
  return sum;
}

function configureTexture(
  tex: THREE.CanvasTexture,
  isSRGB: boolean,
  anisotropy: number,
  repeat = 1
): THREE.CanvasTexture {
  tex.colorSpace = isSRGB ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeat, repeat);
  tex.anisotropy = anisotropy;
  tex.needsUpdate = true;
  return tex;
}

export function createProceduralTextures(maxAnisotropy: number): ProceduralTextureSet {
  const aniso = Math.max(1, Math.min(8, maxAnisotropy));

  // 1. Oralis Pale-Pink Biological Skin (Albedo, Bump/Pores, Roughness, Bioluminescence)
  const skinSize = 512;
  const skinCanvas = document.createElement('canvas');
  skinCanvas.width = skinSize;
  skinCanvas.height = skinSize;
  const skinCtx = skinCanvas.getContext('2d')!;

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = skinSize;
  bumpCanvas.height = skinSize;
  const bumpCtx = bumpCanvas.getContext('2d')!;

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = skinSize;
  roughCanvas.height = skinSize;
  const roughCtx = roughCanvas.getContext('2d')!;

  const biolumCanvas = document.createElement('canvas');
  biolumCanvas.width = skinSize;
  biolumCanvas.height = skinSize;
  const biolumCtx = biolumCanvas.getContext('2d')!;

  const skinImg = skinCtx.createImageData(skinSize, skinSize);
  const bumpImg = bumpCtx.createImageData(skinSize, skinSize);
  const roughImg = roughCtx.createImageData(skinSize, skinSize);
  const biolumImg = biolumCtx.createImageData(skinSize, skinSize);

  for (let y = 0; y < skinSize; y++) {
    const v = y / skinSize;
    for (let x = 0; x < skinSize; x++) {
      const u = x / skinSize;
      const idx = (y * skinSize + x) * 4;

      const macro = fbm(u * 6, v * 6, 4);
      const microPores = fbm(u * 46, v * 46, 3);
      const striation = Math.sin(u * Math.PI * 26 + fbm(u * 8, v * 8, 2) * 3.0) * 0.5 + 0.5;
      const capillary = Math.abs(fbm(u * 14 + 3.2, v * 14 - 1.7, 3) - 0.5) * 2;
      const crease = Math.sin(v * Math.PI * 18 + macro * 3.5) * 0.5 + 0.5;

      // Stage 0 Color Palette: pale-cream highlight -> pale-pink skin -> rose muscle striations
      const muscleTint = striation * (1 - macro) * 0.42;
      const r = Math.min(
        255,
        Math.floor(224 + macro * 22 - capillary * 14 - muscleTint * 24 + (1 - v) * 14)
      );
      const g = Math.min(
        255,
        Math.floor(154 + macro * 26 - capillary * 26 - muscleTint * 52 + (1 - v) * 18)
      );
      const b = Math.min(
        255,
        Math.floor(160 + macro * 24 - capillary * 20 - muscleTint * 36 + (1 - v) * 15)
      );

      skinImg.data[idx] = r;
      skinImg.data[idx + 1] = g;
      skinImg.data[idx + 2] = b;
      skinImg.data[idx + 3] = 255;

      // Skin pores (micro-texture) & striated muscle folds
      const porePit = microPores < 0.36 ? (0.36 - microPores) * 195 : 0;
      const bumpVal = Math.max(
        0,
        Math.min(255, Math.floor(134 + crease * 24 + striation * 22 + macro * 26 - porePit))
      );
      bumpImg.data[idx] = bumpVal;
      bumpImg.data[idx + 1] = bumpVal;
      bumpImg.data[idx + 2] = bumpVal;
      bumpImg.data[idx + 3] = 255;

      // Moist skin roughness variation
      const roughVal = Math.max(40, Math.min(205, Math.floor(82 + microPores * 68 - crease * 18)));
      roughImg.data[idx] = roughVal;
      roughImg.data[idx + 1] = roughVal;
      roughImg.data[idx + 2] = roughVal;
      roughImg.data[idx + 3] = 255;

      // Bioluminescent subsurface vein / photoprotein map (revealed when absorbed)
      const veinMask = Math.max(0, 1 - capillary * 4.2);
      const dotNoise = microPores > 0.72 ? (microPores - 0.72) * 3.5 : 0;
      const glow = Math.min(1, veinMask * 0.75 + dotNoise * 0.9);
      biolumImg.data[idx] = Math.floor(glow * 70);
      biolumImg.data[idx + 1] = Math.floor(glow * 235);
      biolumImg.data[idx + 2] = Math.floor(glow * 220);
      biolumImg.data[idx + 3] = 255;
    }
  }
  skinCtx.putImageData(skinImg, 0, 0);
  bumpCtx.putImageData(bumpImg, 0, 0);
  roughCtx.putImageData(roughImg, 0, 0);
  biolumCtx.putImageData(biolumImg, 0, 0);

  // 1B. Oralis Photoreceptive Crimson Iris + Dark Pupil Texture (from Eye Details panel)
  const irisSize = 256;
  const irisCanvas = document.createElement('canvas');
  irisCanvas.width = irisSize;
  irisCanvas.height = irisSize;
  const irisCtx = irisCanvas.getContext('2d')!;
  const ic = irisSize / 2;
  irisCtx.fillStyle = '#140305';
  irisCtx.fillRect(0, 0, irisSize, irisSize);

  const irisGrad = irisCtx.createRadialGradient(ic, ic, 24, ic, ic, 118);
  irisGrad.addColorStop(0.0, '#050102');
  irisGrad.addColorStop(0.36, '#0d0103');
  irisGrad.addColorStop(0.42, '#96121a');
  irisGrad.addColorStop(0.68, '#d42029');
  irisGrad.addColorStop(0.88, '#54080e');
  irisGrad.addColorStop(1.0, '#190204');
  irisCtx.fillStyle = irisGrad;
  irisCtx.beginPath();
  irisCtx.arc(ic, ic, 122, 0, Math.PI * 2);
  irisCtx.fill();

  // Radial photoreceptive iris fibers
  for (let i = 0; i < 64; i++) {
    const a = (i / 64) * Math.PI * 2;
    irisCtx.strokeStyle = i % 2 === 0 ? 'rgba(255, 78, 72, 0.28)' : 'rgba(60, 4, 8, 0.45)';
    irisCtx.lineWidth = 1.6;
    irisCtx.beginPath();
    irisCtx.moveTo(ic + Math.cos(a) * 48, ic + Math.sin(a) * 48);
    irisCtx.lineTo(ic + Math.cos(a) * 106, ic + Math.sin(a) * 106);
    irisCtx.stroke();
  }
  // Crisp dark central pupil
  irisCtx.fillStyle = '#040102';
  irisCtx.beginPath();
  irisCtx.arc(ic, ic, 46, 0, Math.PI * 2);
  irisCtx.fill();

  // 2. Microscopic Biofilm Substrate Terrain (amber-olive wet extracellular matrix)
  const terrainSize = 512;
  const bioCanvas = document.createElement('canvas');
  bioCanvas.width = terrainSize;
  bioCanvas.height = terrainSize;
  const bioCtx = bioCanvas.getContext('2d')!;

  const bioBumpCanvas = document.createElement('canvas');
  bioBumpCanvas.width = terrainSize;
  bioBumpCanvas.height = terrainSize;
  const bioBumpCtx = bioBumpCanvas.getContext('2d')!;

  const bioImg = bioCtx.createImageData(terrainSize, terrainSize);
  const bioBumpImg = bioBumpCtx.createImageData(terrainSize, terrainSize);

  for (let y = 0; y < terrainSize; y++) {
    const v = y / terrainSize;
    for (let x = 0; x < terrainSize; x++) {
      const u = x / terrainSize;
      const idx = (y * terrainSize + x) * 4;
      // Tileable-friendly trigonometric wrapping mixed with fbm
      const n1 = fbm(u * 10, v * 10, 4);
      const n2 = fbm(u * 28 + 4, v * 28 + 4, 3);
      const cellWeb = Math.abs(Math.sin(u * Math.PI * 10 + n1 * 4) * Math.cos(v * Math.PI * 10 + n1 * 4));

      const r = Math.min(255, Math.floor(56 + n1 * 62 + cellWeb * 38));
      const g = Math.min(255, Math.floor(52 + n1 * 56 + cellWeb * 26));
      const b = Math.min(255, Math.floor(38 + n2 * 40 + (1 - cellWeb) * 28));

      bioImg.data[idx] = r;
      bioImg.data[idx + 1] = g;
      bioImg.data[idx + 2] = b;
      bioImg.data[idx + 3] = 255;

      const bv = Math.min(255, Math.floor(70 + n1 * 110 + cellWeb * 65));
      bioBumpImg.data[idx] = bv;
      bioBumpImg.data[idx + 1] = bv;
      bioBumpImg.data[idx + 2] = bv;
      bioBumpImg.data[idx + 3] = 255;
    }
  }
  bioCtx.putImageData(bioImg, 0, 0);
  bioBumpCtx.putImageData(bioBumpImg, 0, 0);

  // 3. Giant Silica Diatom Lattice (Radial Wheel Fenestrated Glass)
  const dSize = 512;
  const dCanvas = document.createElement('canvas');
  dCanvas.width = dSize;
  dCanvas.height = dSize;
  const dCtx = dCanvas.getContext('2d')!;

  const dAlphaCanvas = document.createElement('canvas');
  dAlphaCanvas.width = dSize;
  dAlphaCanvas.height = dSize;
  const dAlphaCtx = dAlphaCanvas.getContext('2d')!;

  dCtx.fillStyle = '#cfa86b';
  dCtx.fillRect(0, 0, dSize, dSize);
  dAlphaCtx.fillStyle = '#ffffff';
  dAlphaCtx.fillRect(0, 0, dSize, dSize);

  const cx = dSize / 2;
  const cy = dSize / 2;
  // Radial glass ribs
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * Math.PI * 2;
    dCtx.strokeStyle = 'rgba(255, 232, 178, 0.9)';
    dCtx.lineWidth = 5;
    dCtx.beginPath();
    dCtx.moveTo(cx + Math.cos(a) * 26, cy + Math.sin(a) * 26);
    dCtx.lineTo(cx + Math.cos(a) * (dSize * 0.48), cy + Math.sin(a) * (dSize * 0.48));
    dCtx.stroke();
  }
  // Concentric rings & pores
  const rings = [52, 98, 146, 194, 234];
  rings.forEach((rad, rIdx) => {
    dCtx.strokeStyle = 'rgba(244, 212, 145, 0.92)';
    dCtx.lineWidth = rIdx === rings.length - 1 ? 10 : 4;
    dCtx.beginPath();
    dCtx.arc(cx, cy, rad, 0, Math.PI * 2);
    dCtx.stroke();

    const poreCount = 12 + rIdx * 10;
    for (let j = 0; j < poreCount; j++) {
      const a = (j / poreCount) * Math.PI * 2 + rIdx * 0.14;
      const px = cx + Math.cos(a) * (rad - 22);
      const py = cy + Math.sin(a) * (rad - 22);
      const pr = Math.max(4, 11 - rIdx * 1.1);

      dAlphaCtx.fillStyle = '#4a4a4a';
      dAlphaCtx.beginPath();
      dAlphaCtx.arc(px, py, pr, 0, Math.PI * 2);
      dAlphaCtx.fill();

      dCtx.fillStyle = 'rgba(70, 52, 34, 0.55)';
      dCtx.beginPath();
      dCtx.arc(px, py, pr, 0, Math.PI * 2);
      dCtx.fill();
    }
  });

  // 4. Translucent Cellular Membrane Texture (Iridescent vacuoles & speckles)
  const memSize = 256;
  const memCanvas = document.createElement('canvas');
  memCanvas.width = memSize;
  memCanvas.height = memSize;
  const memCtx = memCanvas.getContext('2d')!;
  const grad = memCtx.createRadialGradient(128, 128, 10, 128, 128, 128);
  grad.addColorStop(0, '#c8b6cf');
  grad.addColorStop(0.55, '#8f7d99');
  grad.addColorStop(1, '#586778');
  memCtx.fillStyle = grad;
  memCtx.fillRect(0, 0, memSize, memSize);
  for (let i = 0; i < 85; i++) {
    const px = hash2D(i, 1.3) * memSize;
    const py = hash2D(i, 7.1) * memSize;
    const rad = 3 + hash2D(i, 3.7) * 14;
    memCtx.fillStyle =
      i % 3 === 0
        ? 'rgba(195, 130, 175, 0.36)'
        : i % 3 === 1
          ? 'rgba(218, 178, 112, 0.34)'
          : 'rgba(110, 175, 200, 0.30)';
    memCtx.beginPath();
    memCtx.arc(px, py, rad, 0, Math.PI * 2);
    memCtx.fill();
  }

  // 5. Soft Radial Contact Shadow
  const shSize = 128;
  const shCanvas = document.createElement('canvas');
  shCanvas.width = shSize;
  shCanvas.height = shSize;
  const shCtx = shCanvas.getContext('2d')!;
  const shGrad = shCtx.createRadialGradient(64, 64, 6, 64, 64, 62);
  shGrad.addColorStop(0, 'rgba(6, 10, 14, 0.72)');
  shGrad.addColorStop(0.55, 'rgba(6, 10, 14, 0.32)');
  shGrad.addColorStop(1, 'rgba(6, 10, 14, 0.0)');
  shCtx.fillStyle = shGrad;
  shCtx.fillRect(0, 0, shSize, shSize);

  // 6. Soft Spore / Particle Sprite
  const spSize = 64;
  const spCanvas = document.createElement('canvas');
  spCanvas.width = spSize;
  spCanvas.height = spSize;
  const spCtx = spCanvas.getContext('2d')!;
  const spGrad = spCtx.createRadialGradient(32, 32, 2, 32, 32, 30);
  spGrad.addColorStop(0, 'rgba(255, 255, 255, 1.0)');
  spGrad.addColorStop(0.35, 'rgba(255, 255, 255, 0.68)');
  spGrad.addColorStop(1, 'rgba(255, 255, 255, 0.0)');
  spCtx.fillStyle = spGrad;
  spCtx.fillRect(0, 0, spSize, spSize);

  const oralisSkinMap = configureTexture(new THREE.CanvasTexture(skinCanvas), true, aniso, 1);
  const oralisBumpMap = configureTexture(new THREE.CanvasTexture(bumpCanvas), false, aniso, 1);
  const oralisRoughnessMap = configureTexture(new THREE.CanvasTexture(roughCanvas), false, aniso, 1);
  const oralisBiolumMap = configureTexture(new THREE.CanvasTexture(biolumCanvas), true, aniso, 1);
  const oralisIrisMap = configureTexture(new THREE.CanvasTexture(irisCanvas), true, aniso, 1);
  oralisIrisMap.wrapS = THREE.ClampToEdgeWrapping;
  oralisIrisMap.wrapT = THREE.ClampToEdgeWrapping;

  const biofilmMap = configureTexture(new THREE.CanvasTexture(bioCanvas), true, aniso, 16);
  const biofilmBumpMap = configureTexture(new THREE.CanvasTexture(bioBumpCanvas), false, aniso, 16);

  const diatomMap = configureTexture(new THREE.CanvasTexture(dCanvas), true, aniso, 1);
  const diatomAlphaMap = configureTexture(new THREE.CanvasTexture(dAlphaCanvas), false, aniso, 1);

  const membraneMap = configureTexture(new THREE.CanvasTexture(memCanvas), true, aniso, 2);

  const contactShadowMap = new THREE.CanvasTexture(shCanvas);
  contactShadowMap.colorSpace = THREE.SRGBColorSpace;
  contactShadowMap.needsUpdate = true;

  const sporeSpriteMap = new THREE.CanvasTexture(spCanvas);
  sporeSpriteMap.colorSpace = THREE.SRGBColorSpace;
  sporeSpriteMap.needsUpdate = true;

  return {
    oralisSkinMap,
    oralisBumpMap,
    oralisRoughnessMap,
    oralisBiolumMap,
    oralisIrisMap,
    biofilmMap,
    biofilmBumpMap,
    diatomMap,
    diatomAlphaMap,
    membraneMap,
    contactShadowMap,
    sporeSpriteMap,
    dispose: () => {
      oralisSkinMap.dispose();
      oralisBumpMap.dispose();
      oralisRoughnessMap.dispose();
      oralisBiolumMap.dispose();
      oralisIrisMap.dispose();
      biofilmMap.dispose();
      biofilmBumpMap.dispose();
      diatomMap.dispose();
      diatomAlphaMap.dispose();
      membraneMap.dispose();
      contactShadowMap.dispose();
      sporeSpriteMap.dispose();
    },
  };
}
