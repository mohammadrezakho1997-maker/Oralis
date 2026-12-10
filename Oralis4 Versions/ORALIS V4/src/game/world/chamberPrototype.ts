import * as THREE from 'three';
import { ORALIS_ASSETS } from '../assets/manifest';
import { CircleCollider, MicroscopicEnvironment } from '../environment';
import { createChamberBioObjects } from './chamberBioObjects';
import { createChamberTextureSet } from './chamberTextures';

interface TerrainDataJson {
  bounds: { minX: number; maxX: number; minZ: number; maxZ: number; size: number };
  gridVerts: number;
  waterLevel: number;
  heights: number[];
  wallMask: number[];
}

export interface ChamberPrototypeStats {
  terrainTriangles: number;
  wallTriangles: number;
  wallHeightMeters: number;
  textureResolution: string;
  bioObjectCount: number;
}

export interface ChamberPrototypeEnvironment extends MicroscopicEnvironment {
  readonly ready: Promise<void>;
  getGroundHeight: (x: number, z: number) => number;
  getBounds: () => { minX: number; maxX: number; minZ: number; maxZ: number };
  getStats: () => ChamberPrototypeStats;
}

const DEFAULT_BOUNDS = { minX: -6.0, maxX: 6.0, minZ: -8.0, maxZ: 4.0, size: 12.0 };

/**
 * Builds a sculpted 3D organic membrane wall along a polyline spine (never a flat box or stretched ground mesh).
 * Cross-section flares outward at the base skirt, bulges with organic folds, and caps cleanly at `height`.
 */
function createSculptedBioWallGeometry(
  pointsXZ: Array<[number, number]>,
  halfWidth: number,
  height: number,
  lengthSteps: number,
  radialSteps: number,
  seed: number
): { geometry: THREE.BufferGeometry; triangleCount: number } {
  const curve = new THREE.CatmullRomCurve3(
    pointsXZ.map(([x, z]) => new THREE.Vector3(x, 0, z)),
    false,
    'catmullrom',
    0.4
  );
  const totalLen = curve.getLength();
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  const up = new THREE.Vector3(0, 1, 0);
  const tmpPt = new THREE.Vector3();
  const tmpTan = new THREE.Vector3();
  const tmpRight = new THREE.Vector3();

  // Cross-section around half-loop from left floor -> left ridge -> crown -> right ridge -> right floor
  const ringVerts = radialSteps + 1;
  for (let i = 0; i <= lengthSteps; i++) {
    const t = i / lengthSteps;
    curve.getPointAt(t, tmpPt);
    curve.getTangentAt(t, tmpTan).normalize();
    tmpRight.crossVectors(tmpTan, up).normalize();

    // End taper so wall ends round off organically into buttresses
    const endCap = Math.sin(Math.min(1, t * 5.2) * Math.PI * 0.5) * Math.sin(Math.min(1, (1 - t) * 5.2) * Math.PI * 0.5);
    const localHeight = height * (0.76 + 0.24 * endCap) + Math.sin(t * Math.PI * 5 + seed) * 0.16;

    for (let j = 0; j <= radialSteps; j++) {
      const s = j / radialSteps; // 0 = left ground base, 0.5 = crest, 1 = right ground base
      const theta = s * Math.PI; // 0 -> PI

      // Organic cross-section profile: wide flared root skirt near s=0/1, slightly pinched mid, bulbous upper lip
      const horizSign = Math.cos(theta); // +1 left -> -1 right
      const vertFrac = Math.sin(theta);  // 0 base -> 1 crest -> 0 base
      const baseFlare = Math.pow(1 - vertFrac, 2.4) * 0.36;
      const upperPinch = -Math.sin(vertFrac * Math.PI) * 0.12;
      const longitudinalFold =
        Math.sin(t * totalLen * 3.4 + seed * 1.7 + vertFrac * 4.2) * 0.12 +
        Math.cos(t * totalLen * 6.5 - vertFrac * 6.0 + seed) * 0.05;

      const latOffset =
        horizSign *
        halfWidth *
        (0.55 + 0.45 * endCap) *
        (1.0 + baseFlare + upperPinch + longitudinalFold);

      const ridgeCrestRipple = Math.sin(t * totalLen * 2.6 + seed * 3.1) * 0.14 * vertFrac;
      const y = -0.14 + Math.pow(vertFrac, 0.82) * localHeight + ridgeCrestRipple;

      const wx = tmpPt.x + tmpRight.x * latOffset;
      const wz = tmpPt.z + tmpRight.z * latOffset;

      positions.push(wx, y, wz);
      // Clean world-proportioned UVs so dedicated organic wall texture never stretches
      uvs.push(t * totalLen * 0.42, s * 1.45);
    }
  }

  for (let i = 0; i < lengthSteps; i++) {
    for (let j = 0; j < radialSteps; j++) {
      const a = i * ringVerts + j;
      const b = (i + 1) * ringVerts + j;
      const c = (i + 1) * ringVerts + (j + 1);
      const d = i * ringVerts + (j + 1);
      indices.push(a, b, d);
      indices.push(b, c, d);
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return { geometry, triangleCount: indices.length / 3 };
}

/**
 * Builds a sculpted raised organic cellular island with flared base & radiating root tendrils.
 */
function createCellularIslandGroup(
  cx: number,
  cz: number,
  baseY: number,
  rx: number,
  rz: number,
  height: number,
  tendrilCount: number,
  wallMat: THREE.MeshStandardMaterial,
  poreMat: THREE.MeshStandardMaterial,
  disposables: Array<{ dispose: () => void }>,
  seed: number
): { group: THREE.Group; triangles: number } {
  const g = new THREE.Group();
  g.position.set(cx, baseY - 0.12, cz);

  const segsR = 24;
  const segsH = 14;
  const geo = new THREE.CylinderGeometry(0.44, 1.08, height, segsR, segsH, false);
  geo.translate(0, height * 0.5, 0);

  const pos = geo.attributes.position;
  const uv = geo.attributes.uv;
  const v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    const hNorm = THREE.MathUtils.clamp(v.y / height, 0, 1);
    const ang = Math.atan2(v.z, v.x);
    const fold =
      1 +
      Math.sin(ang * 5 + seed) * 0.11 * (1 - hNorm * 0.45) +
      Math.cos(ang * 3 - hNorm * 4 + seed) * 0.08 +
      Math.sin(hNorm * Math.PI * 2.5) * 0.05;
    const baseFlare = Math.pow(1 - hNorm, 2.8) * 0.25;
    const crownTaper = hNorm > 0.68 ? 1 - Math.pow((hNorm - 0.68) / 0.32, 1.7) * 0.32 : 1;
    v.x *= rx * (fold + baseFlare) * crownTaper;
    v.z *= rz * (fold + baseFlare) * crownTaper;
    if (hNorm > 0.88) {
      const radial = Math.hypot(v.x / (rx * 0.45), v.z / (rz * 0.45));
      v.y += Math.max(0, 1 - radial * radial * 0.85) * 0.22;
    }
    pos.setXYZ(i, v.x, v.y, v.z);
    uv.setXY(i, uv.getX(i) * 2.0, hNorm * 1.35);
  }
  geo.computeVertexNormals();
  disposables.push(geo);

  const body = new THREE.Mesh(geo, wallMat);
  body.castShadow = true;
  body.receiveShadow = true;
  g.add(body);

  let triangles = geo.index ? geo.index.count / 3 : pos.count / 3;

  // Radiating organic root tendrils gripping into the floor (matching SPZ tendrils)
  for (let t = 0; t < tendrilCount; t++) {
    const a = (t / tendrilCount) * Math.PI * 2 + seed * 0.7;
    const rStart = Math.max(rx, rz) * 0.72;
    const rEnd = Math.max(rx, rz) * 1.48;
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(Math.cos(a) * rStart, height * 0.42, Math.sin(a) * rStart),
      new THREE.Vector3(Math.cos(a + 0.08) * (rStart + 0.35), height * 0.16, Math.sin(a + 0.08) * (rStart + 0.35)),
      new THREE.Vector3(Math.cos(a - 0.05) * rEnd, 0.02, Math.sin(a - 0.05) * rEnd),
    ]);
    const tGeo = new THREE.TubeGeometry(curve, 10, 0.055, 6, false);
    disposables.push(tGeo);
    const tMesh = new THREE.Mesh(tGeo, wallMat);
    tMesh.castShadow = true;
    tMesh.receiveShadow = true;
    g.add(tMesh);
    triangles += tGeo.index ? tGeo.index.count / 3 : 0;
  }

  // Embedded glowing violet-magenta pore nodules on the crown/sides
  const poreGeo = new THREE.SphereGeometry(0.08, 8, 8);
  disposables.push(poreGeo);
  for (let p = 0; p < 5; p++) {
    const a = (p / 5) * Math.PI * 2 + seed;
    const pore = new THREE.Mesh(poreGeo, poreMat);
    pore.position.set(
      Math.cos(a) * rx * 0.42,
      height * (p % 2 === 0 ? 0.96 : 0.62),
      Math.sin(a) * rz * 0.42
    );
    pore.scale.set(1.2, 0.65, 1.2);
    g.add(pore);
    triangles += poreGeo.index ? poreGeo.index.count / 3 : 0;
  }

  return { group: g, triangles };
}

/**
 * Builds the 12m x 12m Central-West Raised Chamber & Adjoining Pool Edge physical 3D prototype
 * ("Oralis World V2") from the extracted PLY geometry and 2048x2048 baked SPZ texture.
 */
export function createChamberPrototypeEnvironment(
  maxAnisotropy: number,
  isSoftwareGl: boolean,
  absorbedIds: string[],
  onProgress?: (fraction: number) => void
): ChamberPrototypeEnvironment {
  const group = new THREE.Group();
  group.name = 'OralisWorldV2ChamberPrototype';

  const textures = createChamberTextureSet(maxAnisotropy, isSoftwareGl);
  const disposables: Array<{ dispose: () => void }> = [];
  const colliders: CircleCollider[] = [];

  let terrainData: TerrainDataJson | null = null;
  let terrainTriangles = 0;
  let wallTriangles = 0;
  let bioObjectCount = 0;
  let specimens: ChamberPrototypeEnvironment['specimens'] = [];
  let bioUpdateFn: ((dt: number, elapsed: number) => void) | null = null;
  let waterMesh: THREE.Mesh | null = null;

  const getGroundHeight = (x: number, z: number): number => {
    if (!terrainData) return 0;
    const { bounds, gridVerts, heights } = terrainData;
    const fx = THREE.MathUtils.clamp(((x - bounds.minX) / bounds.size) * (gridVerts - 1), 0, gridVerts - 1.001);
    const fz = THREE.MathUtils.clamp(((z - bounds.minZ) / bounds.size) * (gridVerts - 1), 0, gridVerts - 1.001);
    const ix = Math.floor(fx);
    const iz = Math.floor(fz);
    const tx = fx - ix;
    const tz = fz - iz;
    const h00 = heights[iz * gridVerts + ix];
    const h10 = heights[iz * gridVerts + ix + 1];
    const h01 = heights[(iz + 1) * gridVerts + ix];
    const h11 = heights[(iz + 1) * gridVerts + ix + 1];
    const hx0 = h00 + (h10 - h00) * tx;
    const hx1 = h01 + (h11 - h01) * tx;
    return hx0 + (hx1 - hx0) * tz;
  };

  const isWaterAt = (x: number, z: number): boolean => {
    const h = getGroundHeight(x, z);
    return x > 3.15 && h < -0.17;
  };

  // Sculpted 3.2m wall & island materials (separate from ground albedo)
  const wallMat = new THREE.MeshPhysicalMaterial({
    map: textures.wallAlbedoMap,
    normalMap: textures.wallNormalMap,
    normalScale: new THREE.Vector2(1.05, 1.05),
    roughnessMap: textures.wallRoughnessMap,
    roughness: 0.78,
    metalness: 0.02,
    emissive: new THREE.Color(0xffffff),
    emissiveMap: textures.wallEmissiveMap,
    emissiveIntensity: 0.26,
    clearcoat: 0.08,
    clearcoatRoughness: 0.58,
  });
  disposables.push(wallMat);

  const poreEmissiveMat = new THREE.MeshStandardMaterial({
    color: 0xc254cc,
    emissive: 0x7c1f9c,
    emissiveIntensity: 0.85,
    roughness: 0.38,
  });
  disposables.push(poreEmissiveMat);

  // Subtle ambient chamber point lights (cyan pool glow + warm magenta ridge bounce)
  const poolGlowLight = new THREE.PointLight(0x2be6ee, 1.55, 10, 1.5);
  poolGlowLight.position.set(4.6, 1.0, -2.5);
  group.add(poolGlowLight);

  const chamberWarmLight = new THREE.PointLight(0xe5759b, 0.72, 11, 1.6);
  chamberWarmLight.position.set(-1.5, 2.6, -2.5);
  group.add(chamberWarmLight);

  // Overhead microscopic cellular atmosphere dome so sky above 3.2m walls has depth
  const skyDomeGeo = new THREE.SphereGeometry(26, 24, 16, 0, Math.PI * 2, 0, Math.PI * 0.6);
  const skyDomeMat = new THREE.MeshBasicMaterial({
    color: 0x3d1e2e,
    side: THREE.BackSide,
    fog: true,
  });
  const skyDome = new THREE.Mesh(skyDomeGeo, skyDomeMat);
  skyDome.position.set(0, -1, -2);
  group.add(skyDome);
  disposables.push(skyDomeGeo, skyDomeMat);

  const ready = (async () => {
    await Promise.resolve();
    onProgress?.(0.15);

    const [terrainResp, albedoTex] = await Promise.all([
      fetch(ORALIS_ASSETS.world.prototypeChamberTerrain).then((r) => {
        if (!r.ok) throw new Error(`Failed to fetch prototype terrain: ${r.status}`);
        return r.json() as Promise<TerrainDataJson>;
      }),
      new Promise<THREE.Texture>((resolve, reject) => {
        const loader = new THREE.TextureLoader();
        loader.load(
          ORALIS_ASSETS.world.prototypeChamberAlbedo,
          (tex) => resolve(tex),
          undefined,
          (err) => reject(err)
        );
      }),
    ]);

    onProgress?.(0.65);
    terrainData = terrainResp;

    albedoTex.colorSpace = THREE.SRGBColorSpace;
    albedoTex.anisotropy = Math.min(8, maxAnisotropy || 1);
    albedoTex.minFilter = THREE.LinearMipmapLinearFilter;
    albedoTex.magFilter = THREE.LinearFilter;
    albedoTex.needsUpdate = true;
    disposables.push(albedoTex);

    // 1. Build clean PLY-derived terrain mesh with planar UV0 (2048x2048 SPZ) + tiled UV1 (micro-pores)
    const { bounds, gridVerts, heights, wallMask } = terrainResp;
    const terrainGeo = new THREE.PlaneGeometry(bounds.size, bounds.size, gridVerts - 1, gridVerts - 1);
    terrainGeo.rotateX(-Math.PI / 2);
    terrainGeo.translate((bounds.minX + bounds.maxX) * 0.5, 0, (bounds.minZ + bounds.maxZ) * 0.5);

    const posAttr = terrainGeo.attributes.position;
    const uvAttr = terrainGeo.attributes.uv;
    const uv1Array = new Float32Array(posAttr.count * 2);

    for (let i = 0; i < posAttr.count; i++) {
      const gx = i % gridVerts;
      const gz = Math.floor(i / gridVerts);
      const dataIdx = gz * gridVerts + gx;
      const wx = posAttr.getX(i);
      const wz = posAttr.getZ(i);
      const isWall = wallMask[dataIdx] > 0;

      // Subtle organic jitter on flat floor vertices to eliminate synthetic grid alignment
      const jx = !isWall && gx > 0 && gx < gridVerts - 1 ? Math.sin(wx * 5.7 + wz * 3.1) * 0.025 : 0;
      const jz = !isWall && gz > 0 && gz < gridVerts - 1 ? Math.cos(wz * 4.9 - wx * 3.7) * 0.025 : 0;
      const finalX = wx + jx;
      const finalZ = wz + jz;

      posAttr.setXYZ(i, finalX, heights[dataIdx], finalZ);

      // Exact 1:1 planar UV0 matching top-down orthographic SPZ bake
      const u0 = (finalX - bounds.minX) / bounds.size;
      const v0 = 1 - (finalZ - bounds.minZ) / bounds.size;
      uvAttr.setXY(i, u0, v0);
      uv1Array[i * 2] = u0;
      uv1Array[i * 2 + 1] = v0;
    }

    terrainGeo.setAttribute('uv1', new THREE.BufferAttribute(uv1Array, 2));
    terrainGeo.computeVertexNormals();
    disposables.push(terrainGeo);
    terrainTriangles = terrainGeo.index ? terrainGeo.index.count / 3 : posAttr.count / 3;

    const terrainMat = new THREE.MeshPhysicalMaterial({
      map: albedoTex,
      normalMap: textures.floorMicroNormalMap,
      normalScale: new THREE.Vector2(0.75, 0.75),
      roughnessMap: textures.floorMicroRoughnessMap,
      roughness: 0.84,
      metalness: 0.01,
      clearcoat: 0.06,
      clearcoatRoughness: 0.6,
    });
    disposables.push(terrainMat);

    const terrainMesh = new THREE.Mesh(terrainGeo, terrainMat);
    terrainMesh.receiveShadow = true;
    terrainMesh.name = 'PrototypeChamberTerrain';
    group.add(terrainMesh);

    // 2. Sculpted 3.2m Physical Biological Walls matching SPZ L-wall + islands + archway to pool
    const addWallSegment = (
      pts: Array<[number, number]>,
      halfW: number,
      h: number,
      lenSteps: number,
      seed: number,
      colliderRange: { tMin?: number; tMax?: number; enabled?: boolean } = {}
    ) => {
      const { geometry, triangleCount } = createSculptedBioWallGeometry(pts, halfW, h, lenSteps, 14, seed);
      disposables.push(geometry);
      wallTriangles += triangleCount;
      const mesh = new THREE.Mesh(geometry, wallMat);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      group.add(mesh);

      if (colliderRange.enabled !== false) {
        const curve = new THREE.CatmullRomCurve3(pts.map(([x, z]) => new THREE.Vector3(x, 0, z)));
        const tMin = colliderRange.tMin ?? 0;
        const tMax = colliderRange.tMax ?? 1;
        const span = Math.max(0.1, tMax - tMin);
        const colSamples = Math.max(3, Math.ceil((curve.getLength() * span) / (halfW * 0.85)));
        for (let i = 0; i <= colSamples; i++) {
          const p = curve.getPointAt(tMin + (i / colSamples) * span);
          colliders.push({ x: p.x, z: p.z, radius: halfW * 0.92, height: h });
        }
      }
    };

    // Main L-wall North Spine (X ≈ +1.95, Z = -7.8 to -5.35, height 3.35m)
    addWallSegment(
      [
        [2.0, -7.8],
        [1.92, -6.55],
        [1.95, -5.35],
      ],
      0.92,
      3.35,
      18,
      1.1,
      { tMin: 0, tMax: 0.72 }
    );
    // Tapered north arch pillar collider (leaves generous walkable passage Z ∈ [-4.31, -3.24])
    colliders.push({ x: 1.95, z: -5.35, radius: 0.52, height: 3.35 });

    // Organic Arched Tunnel Bridge over passage (Z = -5.5 to -2.05 at X = +1.95)
    // Built high (yOffset 1.92..2.42m) so Little Cup can walk cleanly underneath to the cyan pool!
    const archBridgePts = [
      new THREE.Vector3(1.95, 1.92, -5.5),
      new THREE.Vector3(1.92, 2.42, -3.78),
      new THREE.Vector3(1.95, 1.92, -2.05),
    ];
    const archGeo = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(archBridgePts), 18, 0.86, 12, false);
    const aPos = archGeo.attributes.position;
    for (let i = 0; i < aPos.count; i++) {
      const ay = aPos.getY(i);
      const ax = aPos.getX(i);
      const az = aPos.getZ(i);
      const fold = Math.sin(az * 4.5) * 0.08 + Math.cos(ay * 5.2) * 0.06;
      aPos.setXYZ(i, ax + fold, Math.max(1.86, ay), az);
    }
    archGeo.computeVertexNormals();
    disposables.push(archGeo);
    wallTriangles += archGeo.index ? archGeo.index.count / 3 : 0;
    const archMesh = new THREE.Mesh(archGeo, wallMat);
    archMesh.castShadow = true;
    archMesh.receiveShadow = true;
    group.add(archMesh);

    // Main L-wall Mid Vertical Wing (X ≈ +1.95, Z = -2.20 to +2.05, height 3.22m)
    colliders.push({ x: 1.95, z: -2.2, radius: 0.52, height: 3.22 });
    addWallSegment(
      [
        [1.95, -2.2],
        [1.9, -0.1],
        [2.0, 2.05],
      ],
      0.94,
      3.22,
      24,
      2.4,
      { tMin: 0.16, tMax: 1 }
    );

    // Main L-wall Horizontal Lower Arm (X = -1.95 to +2.15, Z ≈ +2.05, height 3.15m)
    addWallSegment(
      [
        [-1.95, 2.1],
        [0.05, 2.05],
        [2.1, 2.05],
      ],
      0.92,
      3.15,
      22,
      3.7
    );

    // Western Perimeter Chamber Framing Wall (encloses the west edge cleanly at ~2.8m–3.2m tall)
    addWallSegment(
      [
        [-5.95, -7.7],
        [-6.02, -4.6],
        [-5.88, -1.6],
        [-5.45, 1.45],
      ],
      0.85,
      2.95,
      28,
      4.9
    );

    // North-West Organic Arch Spur framing north exit
    addWallSegment(
      [
        [-5.6, -7.75],
        [-3.4, -7.85],
      ],
      0.78,
      2.65,
      14,
      6.1
    );

    // 3. Sculpted Cellular Islands matching exact SPZ island positions
    const islands: Array<{
      x: number;
      z: number;
      rx: number;
      rz: number;
      h: number;
      tendrils: number;
      seed: number;
      colR: number;
    }> = [
      // Top-left island in chamber_cw_2048.webp
      { x: -3.05, z: -5.45, rx: 1.05, rz: 1.02, h: 1.88, tendrils: 7, seed: 1.3, colR: 1.05 },
      // Central tendril island in chamber_cw_2048.webp
      { x: -1.35, z: -1.68, rx: 0.92, rz: 0.9, h: 1.18, tendrils: 9, seed: 2.8, colR: 0.96 },
      // Bottom-left raised bastion in chamber_cw_2048.webp
      { x: -5.05, z: 1.35, rx: 1.15, rz: 1.18, h: 2.55, tendrils: 6, seed: 4.1, colR: 1.18 },
    ];

    for (const isl of islands) {
      const gy = getGroundHeight(isl.x, isl.z);
      const built = createCellularIslandGroup(
        isl.x,
        isl.z,
        gy,
        isl.rx,
        isl.rz,
        isl.h,
        isl.tendrils,
        wallMat,
        poreEmissiveMat,
        disposables,
        isl.seed
      );
      group.add(built.group);
      wallTriangles += built.triangles;
      colliders.push({ x: isl.x, z: isl.z, radius: isl.colR, height: isl.h });
    }

    // 4. Separate Translucent Cyan/Turquoise Pool Fluid Surface (east pool edge X ∈ [2.9, 6.0])
    const poolGeo = new THREE.PlaneGeometry(3.2, 11.9, 28, 48);
    poolGeo.rotateX(-Math.PI / 2);
    disposables.push(poolGeo);

    const poolMat = new THREE.MeshPhysicalMaterial({
      color: 0x22dbe6,
      emissive: 0x0a5666,
      emissiveIntensity: 0.48,
      roughness: 0.14,
      metalness: 0.04,
      normalMap: textures.poolRippleNormalMap,
      normalScale: new THREE.Vector2(0.45, 0.45),
      transparent: true,
      opacity: 0.78,
      clearcoat: 0.92,
      clearcoatRoughness: 0.1,
    });
    disposables.push(poolMat);

    waterMesh = new THREE.Mesh(poolGeo, poolMat);
    waterMesh.position.set(4.4, terrainResp.waterLevel, -2.0);
    waterMesh.receiveShadow = true;
    waterMesh.name = 'PrototypeCyanPoolFluid';
    group.add(waterMesh);

    // Glistening turquoise shoreline foam/rim strip along X ≈ 3.15
    const rimMat = new THREE.MeshBasicMaterial({
      color: 0x8ef5fa,
      transparent: true,
      opacity: 0.28,
      depthWrite: false,
    });
    disposables.push(rimMat);
    const rimGeo = new THREE.PlaneGeometry(0.45, 11.6);
    rimGeo.rotateX(-Math.PI / 2);
    disposables.push(rimGeo);
    const rimMesh = new THREE.Mesh(rimGeo, rimMat);
    rimMesh.position.set(3.28, terrainResp.waterLevel + 0.015, -2.0);
    group.add(rimMesh);

    // 5. Individual 3D Biological Objects (cells, viruses, DNA/ribosomes, transport proteins, colonies)
    const bioRes = createChamberBioObjects(textures, getGroundHeight, absorbedIds);
    group.add(bioRes.group);
    disposables.push(bioRes);
    colliders.push(...bioRes.colliders);
    specimens = bioRes.specimens;
    bioObjectCount = 20;
    bioUpdateFn = bioRes.update;

    onProgress?.(1);
  })();

  return {
    group,
    get specimens() {
      return specimens;
    },
    colliders,
    waterLevel: -0.16,
    worldRadius: 9.5,
    isWaterAt,
    isBioMatAt: () => false,
    getZoneAt: (x: number, z: number) => {
      if (x > 3.1) {
        return { name: 'Oralis V2 · Cyan Pool Edge', inDarkZone: false };
      }
      if (z < -4.2) {
        return { name: 'Oralis V2 · North Bio-Archway', inDarkZone: false };
      }
      return { name: 'Oralis V2 · Central-West Chamber', inDarkZone: false };
    },
    getGroundHeight,
    getBounds: () => ({
      minX: DEFAULT_BOUNDS.minX + 0.95,
      maxX: DEFAULT_BOUNDS.maxX - 0.55,
      minZ: DEFAULT_BOUNDS.minZ + 0.75,
      maxZ: DEFAULT_BOUNDS.maxZ - 0.65,
    }),
    getStats: () => ({
      terrainTriangles,
      wallTriangles,
      wallHeightMeters: 3.25,
      textureResolution: '2048×2048 WebP (Ground) + 512×512 PBR (Walls/Micro)',
      bioObjectCount,
    }),
    ready,
    update: (dt: number, elapsed: number) => {
      bioUpdateFn?.(dt, elapsed);
      textures.poolRippleNormalMap.offset.x = (elapsed * 0.045) % 1;
      textures.poolRippleNormalMap.offset.y = (elapsed * 0.03) % 1;
      poolGlowLight.intensity = 1.45 + Math.sin(elapsed * 1.8) * 0.2;
      chamberWarmLight.intensity = 0.7 + Math.cos(elapsed * 1.3) * 0.12;
      if (waterMesh) {
        waterMesh.position.y = -0.16 + Math.sin(elapsed * 1.5) * 0.012;
      }
    },
    dispose: () => {
      for (const d of disposables) d.dispose();
      textures.dispose();
    },
  };
}
