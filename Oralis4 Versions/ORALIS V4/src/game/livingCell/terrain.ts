import * as THREE from 'three';
import {
  ClimbableWallSurface,
  LivingCellAreaId,
  TunnelCeilingZone,
  WalkablePlatform,
  WallSegmentCollider,
} from './types';

export const LIVING_CELL_WATER_LEVEL = 0.0;

/**
 * Normalized radial coordinate inside the pear-oval Living Cell boundary.
 * <= 1.0 is inside the navigable cell interior; > 1.0 rises into the enclosing outer cortex wall.
 */
export function cellNormalizedRadius(x: number, z: number): number {
  const taper = THREE.MathUtils.clamp(-z / 64, -1, 1);
  const rx = 56 - taper * 6.5;
  const rz = 62;
  // Subtle organic lobe undulation
  const theta = Math.atan2(z, x);
  const lobe = 1 + Math.sin(theta * 3 + 0.7) * 0.045 + Math.cos(theta * 5 - 0.4) * 0.025;
  return Math.hypot(x / (rx * lobe), z / (rz * lobe));
}

function gaussian(dx: number, dz: number, radius: number): number {
  return Math.exp(-(dx * dx + dz * dz) / (radius * radius));
}

function rotatedGaussian(
  x: number,
  z: number,
  cx: number,
  cz: number,
  rx: number,
  rz: number,
  angle: number
): number {
  const dx = x - cx;
  const dz = z - cz;
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  const lx = dx * c + dz * s;
  const lz = -dx * s + dz * c;
  return Math.exp(-((lx * lx) / (rx * rx) + (lz * lz) / (rz * rz)));
}

/**
 * Continuous analytical 3D terrain heightfield for Level 01: The Living Cell.
 * All pools, terraced chambers, dividing ridges, perimeter trenches, and outer walls
 * derive deterministically from this function so physics, props, and shaders align identically.
 */
export function livingCellHeightAt(x: number, z: number): number {
  // Base organic cellular ground ripples
  let h =
    1.15 +
    Math.sin(x * 0.075 + 0.4) * Math.cos(z * 0.072 - 0.3) * 0.45 +
    Math.sin(x * 0.19 - z * 0.16) * 0.16;

  // Area A (Lower-Left Arrival Chamber around -22, 34): gentle walkable terrace
  const arrivalMask = gaussian(x + 22, z - 34, 15);
  h = THREE.MathUtils.lerp(h, 0.95, arrivalMask * 0.75);

  // Area B (Central-Lower Replication Colony): stepped mossy terraces rising toward central ridge
  const bTier1 = gaussian(x + 2, z - 25, 16);
  const bTier2 = gaussian(x - 10, z - 21, 10);
  h += bTier1 * 0.85 + bTier2 * 1.15;

  // Raised West Island above West Cyan Pool (-34, -4)
  h += gaussian(x + 34, z + 4, 9.5) * 2.45;

  // Magenta Flora Enclave terrace (Upper-Right Area C around 27, -18)
  h += gaussian(x - 27, z + 18, 9.0) * 1.65;

  // Central-Lower -> Area D dividing ridge boost (sculpted hill ridge with navigable passes)
  // Pass openings at (-16, 4), (2, 2), and (30, 10)
  const ridgeLineZ = 4.0 - x * 0.14 + Math.sin(x * 0.09) * 2.2;
  const distToRidge = Math.abs(z - ridgeLineZ);
  if (x > -24 && x < 28 && distToRidge < 6.0) {
    const passWest = gaussian(x + 16, z - 5, 4.5);
    const passMid = gaussian(x - 2, z - 2.5, 4.2);
    const passEast = gaussian(x - 28, z + 1, 5.2);
    const passMask = 1 - Math.min(1, passWest + passMid + passEast);
    h += Math.exp(-(distToRidge * distToRidge) / 9.5) * 2.8 * passMask;
  }

  // Area D (Large Upper Cell Interior): gently recessed bowl with raised Nucleus & Ribosome terraces
  const areaDBowl = gaussian(x + 4, z + 31, 24);
  h = THREE.MathUtils.lerp(h, 1.55, areaDBowl * 0.55);
  // Nucleus dais (8, -36) & Ribosome mound (-15, -34)
  h += gaussian(x - 8, z + 36, 11.0) * 0.95;
  h += gaussian(x + 15, z + 34, 8.5) * 1.25;

  // Bottom Alcove Dome chamber (14, 48)
  h += gaussian(x - 14, z - 48, 8.0) * 0.5;

  // Area F Growth Chamber dais (44, -44)
  h = THREE.MathUtils.lerp(h, 1.85, gaussian(x - 44, z + 44, 10) * 0.8);

  // --- Carved 3D Cyan Liquid Pools (always genuinely below WATER_LEVEL = 0.0) ---
  // Starter small glowing pool in Area A (-12, 40)
  const starterPool = gaussian(x + 12, z - 40, 4.6);
  h -= starterPool * 2.45;

  // Area E West Elongated Cyan Pool (-35, 11)
  const westPool = rotatedGaussian(x, z, -35, 11, 10.5, 5.6, 0.34);
  h -= westPool * 4.35;

  // Area E East Oval Cyan Pool (42, 7)
  const eastPool = rotatedGaussian(x, z, 42, 7, 5.6, 9.2, -0.14);
  h -= eastPool * 4.25;

  // Area D Interior Cyan Pool (-10, -21)
  const interiorPool = rotatedGaussian(x, z, -10, -21, 7.6, 4.6, 0.12);
  h -= interiorPool * 3.85;

  // Perimeter recessed trench around rNorm in [0.78, 0.89] & dramatic outer cell boundary wall
  const rNorm = cellNormalizedRadius(x, z);
  if (rNorm > 0.74 && rNorm < 0.92) {
    const trenchPhase = (rNorm - 0.83) / 0.065;
    h -= Math.exp(-(trenchPhase * trenchPhase)) * 0.75;
  }
  if (rNorm > 0.9) {
    const wallT = (rNorm - 0.9) / 0.14;
    h += Math.pow(wallT, 1.85) * 10.8;
  }

  return h;
}

export function getLivingCellZoneAt(
  x: number,
  z: number
): { id: LivingCellAreaId; name: string } {
  const rNorm = cellNormalizedRadius(x, z);
  if (x > 30 && z < -18) {
    return { id: 'area_f', name: 'Area F · Cell Wall & Growth Chamber' };
  }
  if (rotatedGaussian(x, z, -35, 11, 11.5, 6.8, 0.34) > 0.32) {
    return { id: 'area_e_west', name: 'Area E · Western Liquid Chamber' };
  }
  if (rotatedGaussian(x, z, 42, 7, 7.2, 11.0, -0.14) > 0.3 || (x > 33 && z < -4 && z > -21)) {
    return { id: 'area_e_east', name: 'Area E · Eastern Pool & Enzyme Grotto' };
  }
  if (z < -16 && x > -30 && x < 24) {
    return { id: 'area_d', name: 'Area D · Cell Interior & Nucleus' };
  }
  if ((x > 19 && z < -8 && z > -26) || (z <= 4 && z >= -16 && x > -22 && x < 24)) {
    return { id: 'area_c', name: 'Area C · The Viral Garden' };
  }
  if (z > 6 && x > -12 && x < 30 && rNorm < 0.82) {
    return { id: 'area_b', name: 'Area B · The Replication Colony' };
  }
  if (rNorm >= 0.78) {
    return { id: 'perimeter', name: 'Outer Cellular Perimeter Corridor' };
  }
  return { id: 'area_a', name: 'Area A · The Arrival Chamber' };
}

export interface LivingCellTerrainBundle {
  group: THREE.Group;
  platforms: WalkablePlatform[];
  tunnels: TunnelCeilingZone[];
  walls: WallSegmentCollider[];
  circleObstacles: Array<{ id: string; x: number; z: number; radius: number; bottomY: number; topY: number; active: boolean }>;
  climbWalls: ClimbableWallSurface[];
  waterMat: THREE.MeshPhysicalMaterial;
  update: (elapsed: number) => void;
  dispose: () => void;
}

export function buildLivingCellTerrain(
  isSoftwareGl: boolean,
  biofilmMap: THREE.Texture,
  biofilmBump: THREE.Texture,
  membraneMap: THREE.Texture
): LivingCellTerrainBundle {
  const group = new THREE.Group();
  const disposables: Array<{ dispose: () => void }> = [];
  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    disposables.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    disposables.push(m);
    return m;
  };

  const platforms: WalkablePlatform[] = [];
  const tunnels: TunnelCeilingZone[] = [];
  const walls: WallSegmentCollider[] = [];
  const circleObstacles: LivingCellTerrainBundle['circleObstacles'] = [];
  const climbWalls: ClimbableWallSurface[] = [];

  // 1. High-resolution sculpted 3D biological terrain mesh (156m x 164m)
  const width = 156;
  const depth = 164;
  const segsX = 160;
  const segsZ = 168;
  const terrainGeo = trackGeo(new THREE.PlaneGeometry(width, depth, segsX, segsZ));
  terrainGeo.rotateX(-Math.PI / 2);

  const pos = terrainGeo.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  const cMoss = new THREE.Color('#4f7b45');
  const cMossHi = new THREE.Color('#7ca85b');
  const cSandPool = new THREE.Color('#1d4b59');
  const cOuterCortex = new THREE.Color('#4d586b');
  const cMagenta = new THREE.Color('#693568');
  const cInterior = new THREE.Color('#3b6e56');
  const tmpC = new THREE.Color();

  for (let i = 0; i < pos.count; i++) {
    const vx = pos.getX(i);
    const vz = pos.getZ(i);
    const vy = livingCellHeightAt(vx, vz);
    pos.setY(i, vy);

    const rNorm = cellNormalizedRadius(vx, vz);
    const magGlow = gaussian(vx - 27, vz + 18, 9.5);
    const areaDMask = gaussian(vx + 3, vz + 32, 22);

    if (vy < LIVING_CELL_WATER_LEVEL + 0.18) {
      tmpC.copy(cSandPool).lerp(cMoss, THREE.MathUtils.clamp((vy + 1.4) / 1.5, 0, 1));
    } else if (rNorm > 0.78) {
      tmpC.copy(cMoss).lerp(cOuterCortex, THREE.MathUtils.clamp((rNorm - 0.78) / 0.14, 0, 1));
    } else {
      tmpC.copy(cMoss).lerp(cMossHi, THREE.MathUtils.clamp((vy - 0.9) / 2.6, 0, 1));
    }
    tmpC.lerp(cInterior, areaDMask * 0.42);
    tmpC.lerp(cMagenta, magGlow * 0.65);

    colors[i * 3] = tmpC.r;
    colors[i * 3 + 1] = tmpC.g;
    colors[i * 3 + 2] = tmpC.b;
  }
  terrainGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  terrainGeo.computeVertexNormals();

  const terrainMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color('#c8d4c4'),
      map: biofilmMap,
      bumpMap: biofilmBump,
      bumpScale: 0.18,
      roughness: 0.62,
      metalness: 0.04,
      vertexColors: true,
    })
  );
  const terrainMesh = new THREE.Mesh(terrainGeo, terrainMat);
  terrainMesh.receiveShadow = true;
  group.add(terrainMesh);

  // 2. Sculpted Glowing Cyan Liquid Pools (true 3D water surface with shoreline blending & caustic ripples)
  const waterMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: new THREE.Color('#27cbe0'),
      emissive: new THREE.Color('#0c5e74'),
      emissiveIntensity: 0.78,
      roughness: 0.07,
      metalness: 0.06,
      clearcoat: 1.0,
      clearcoatRoughness: 0.05,
      iridescence: 0.38,
      transparent: true,
      opacity: 0.78,
      envMapIntensity: 1.45,
    })
  );
  waterMat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = { value: 0 };
    waterMat.userData.shader = shader;
    shader.vertexShader = 'uniform float uTime;\n' + shader.vertexShader;
    shader.vertexShader = shader.vertexShader.replace(
      '#include <begin_vertex>',
      `
      #include <begin_vertex>
      float w1 = sin(position.x * 0.9 + uTime * 1.6) * 0.032;
      float w2 = cos(position.z * 1.15 - uTime * 1.25) * 0.028;
      transformed.y += w1 + w2;
      `
    );
  };

  const poolSpecs: Array<{ cx: number; cz: number; rx: number; rz: number; rot: number }> = [
    { cx: -12, cz: 40, rx: 5.5, rz: 5.5, rot: 0 }, // Starter Pool
    { cx: -35, cz: 11, rx: 12.2, rz: 6.6, rot: 0.34 }, // Area E West
    { cx: 42, cz: 7, rx: 6.8, rz: 10.8, rot: -0.14 }, // Area E East
    { cx: -10, cz: -21, rx: 8.8, rz: 5.4, rot: 0.12 }, // Area D Interior
  ];
  for (const ps of poolSpecs) {
    const pGeo = trackGeo(new THREE.CircleGeometry(1, 36));
    pGeo.rotateX(-Math.PI / 2);
    pGeo.scale(ps.rx, 1, ps.rz);
    const pMesh = new THREE.Mesh(pGeo, waterMat);
    pMesh.position.set(ps.cx, LIVING_CELL_WATER_LEVEL, ps.cz);
    pMesh.rotation.y = ps.rot;
    pMesh.receiveShadow = true;
    pMesh.renderOrder = 2;
    group.add(pMesh);
  }

  // 3. Structural Organic Dividing Walls & Arched Tunnels (matching reference image chambers)
  const ridgeWallMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color('#5a7c52'),
      map: biofilmMap,
      bumpMap: biofilmBump,
      bumpScale: 0.22,
      roughness: 0.68,
      metalness: 0.05,
    })
  );
  const cortexWallMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color('#475368'),
      map: biofilmMap,
      bumpMap: biofilmBump,
      bumpScale: 0.24,
      roughness: 0.72,
      metalness: 0.08,
    })
  );
  const climbVeinMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: new THREE.Color('#46d6cb'),
      emissive: new THREE.Color('#1a7069'),
      emissiveIntensity: 0.6,
      roughness: 0.35,
      clearcoat: 0.75,
    })
  );

  // Helper: add a physical multi-part biological wall segment with organic cap & collision
  const addOrganicWallSegment = (
    id: string,
    x1: number,
    z1: number,
    x2: number,
    z2: number,
    thickness: number,
    height: number,
    mat: THREE.Material
  ) => {
    const dx = x2 - x1;
    const dz = z2 - z1;
    const len = Math.hypot(dx, dz);
    const mx = (x1 + x2) * 0.5;
    const mz = (z1 + z2) * 0.5;
    const baseY = Math.min(livingCellHeightAt(x1, z1), livingCellHeightAt(x2, z2), livingCellHeightAt(mx, mz)) - 0.6;
    const rotY = Math.atan2(dx, dz);

    const wGroup = new THREE.Group();
    wGroup.position.set(mx, baseY, mz);
    wGroup.rotation.y = rotY;

    // Tapered trapezoidal cellular wall core
    const wallGeo = trackGeo(new THREE.BoxGeometry(thickness, height, len, 2, 2, 6));
    const wallMesh = new THREE.Mesh(wallGeo, mat);
    wallMesh.position.y = height * 0.5;
    wallMesh.castShadow = !isSoftwareGl;
    wallMesh.receiveShadow = true;
    wGroup.add(wallMesh);

    // Organic rounded crown cap along top
    const capGeo = trackGeo(new THREE.CylinderGeometry(thickness * 0.55, thickness * 0.55, len, 10));
    capGeo.rotateX(Math.PI / 2);
    const capMesh = new THREE.Mesh(capGeo, mat);
    capMesh.position.y = height;
    capMesh.receiveShadow = true;
    wGroup.add(capMesh);

    group.add(wGroup);

    walls.push({
      id,
      x1,
      z1,
      x2,
      z2,
      thickness,
      bottomY: baseY,
      topY: baseY + height + 0.3,
      active: true,
    });
  };

  // Helper: add a real 3D vaulted biological tunnel arch (walkable overhead + real clearance check)
  const addVaultedTunnel = (
    id: string,
    cx: number,
    cz: number,
    widthSpan: number,
    tunnelLength: number,
    clearanceHeight: number,
    rotY: number,
    isTightCompactOnly: boolean
  ) => {
    const groundY = livingCellHeightAt(cx, cz);
    const tGroup = new THREE.Group();
    tGroup.position.set(cx, groundY, cz);
    tGroup.rotation.y = rotY;

    const wallThick = 1.25;
    const roofThick = 1.2;
    const mat = isTightCompactOnly ? cortexWallMat : ridgeWallMat;

    // Left & Right arch pillars
    const sideGeo = trackGeo(new THREE.BoxGeometry(wallThick, clearanceHeight + 0.8, tunnelLength));
    const leftSide = new THREE.Mesh(sideGeo, mat);
    leftSide.position.set(-(widthSpan * 0.5 + wallThick * 0.5), (clearanceHeight + 0.4) * 0.5, 0);
    leftSide.receiveShadow = true;
    tGroup.add(leftSide);

    const rightSide = new THREE.Mesh(sideGeo, mat);
    rightSide.position.set(widthSpan * 0.5 + wallThick * 0.5, (clearanceHeight + 0.4) * 0.5, 0);
    rightSide.receiveShadow = true;
    tGroup.add(rightSide);

    // Roof arch slab
    const roofGeo = trackGeo(new THREE.BoxGeometry(widthSpan + wallThick * 2.2, roofThick, tunnelLength));
    const roofMesh = new THREE.Mesh(roofGeo, mat);
    roofMesh.position.y = clearanceHeight + roofThick * 0.5;
    roofMesh.castShadow = !isSoftwareGl;
    roofMesh.receiveShadow = true;
    tGroup.add(roofMesh);

    // Glowing crevice trim if Compact-Form-only
    if (isTightCompactOnly) {
      const signGeo = trackGeo(new THREE.TorusGeometry(widthSpan * 0.48, 0.08, 8, 20, Math.PI));
      const signMat = trackMat(
        new THREE.MeshBasicMaterial({
          color: new THREE.Color('#6ce3ef'),
          transparent: true,
          opacity: 0.72,
        })
      );
      const signFront = new THREE.Mesh(signGeo, signMat);
      signFront.position.set(0, 0.15, tunnelLength * 0.5 + 0.08);
      tGroup.add(signFront);
      const signBack = new THREE.Mesh(signGeo, signMat);
      signBack.position.set(0, 0.15, -tunnelLength * 0.5 - 0.08);
      tGroup.add(signBack);
    }

    group.add(tGroup);

    // Register side wall colliders in world coordinates
    const cos = Math.cos(rotY);
    const sin = Math.sin(rotY);
    const toWorld = (lx: number, lz: number): [number, number] => [
      cx + lx * cos + lz * sin,
      cz - lx * sin + lz * cos,
    ];
    const halfSpan = widthSpan * 0.5 + wallThick * 0.5;
    const halfLen = tunnelLength * 0.5;
    const [l1x, l1z] = toWorld(-halfSpan, -halfLen);
    const [l2x, l2z] = toWorld(-halfSpan, halfLen);
    const [r1x, r1z] = toWorld(halfSpan, -halfLen);
    const [r2x, r2z] = toWorld(halfSpan, halfLen);

    walls.push({
      id: `${id}_sideL`,
      x1: l1x,
      z1: l1z,
      x2: l2x,
      z2: l2z,
      thickness: wallThick,
      bottomY: groundY - 0.5,
      topY: groundY + clearanceHeight + roofThick + 0.4,
      active: true,
    });
    walls.push({
      id: `${id}_sideR`,
      x1: r1x,
      z1: r1z,
      x2: r2x,
      z2: r2z,
      thickness: wallThick,
      bottomY: groundY - 0.5,
      topY: groundY + clearanceHeight + roofThick + 0.4,
      active: true,
    });

    // Register walkable top-of-tunnel bridge & ceiling headroom check!
    platforms.push({
      id: `${id}_roof`,
      shape: 'box',
      x: cx,
      z: cz,
      topY: groundY + clearanceHeight + roofThick,
      thickness: roofThick,
      halfW: widthSpan * 0.5 + wallThick,
      halfD: halfLen,
      rotationY: rotY,
      active: true,
    });
    tunnels.push({
      id: `${id}_ceil`,
      x: cx,
      z: cz,
      halfW: widthSpan * 0.5 + 0.15,
      halfD: halfLen + 0.2,
      rotationY: rotY,
      clearanceHeight,
    });
  };

  // --- Key Perimeter & Chamber Tunnels ---
  // North Outer Perimeter Vaulted Tunnel (normal height, scenic loop)
  addVaultedTunnel('tun_north_perimeter', -4, -52, 4.4, 14, 2.8, Math.PI * 0.5, false);
  // Northwest Perimeter Tunnel linking West Island behind to Area D
  addVaultedTunnel('tun_nw_arch', -37, -23, 3.8, 10, 2.5, 0.52, false);
  // Area A -> Bottom Alcove Compact Crevice (requires Compact Form for shortcut!)
  addVaultedTunnel('tun_south_compact', 4, 43, 1.45, 7.5, 0.64, Math.PI * 0.45, true);
  // Area D NW Compact Secret Tunnel leading to upper Nucleus rim
  addVaultedTunnel('tun_area_d_compact', -20, -40, 1.45, 6.8, 0.62, 0.45, true);

  // --- Central Dividing Walls & Enclosing Chamber Partitions (faithful to reference image) ---
  // Area D southern enclosure curved arms (leaving central gate at (2, 2) & west pass (-16, 4))
  addOrganicWallSegment('wall_div_w1', -27, 2, -20, 4, 2.4, 4.4, ridgeWallMat);
  addOrganicWallSegment('wall_div_c1', -12, 4, -2, 3, 2.5, 4.6, ridgeWallMat);
  addOrganicWallSegment('wall_div_c2', 6, 2, 23, -3, 2.5, 4.8, ridgeWallMat);
  // Area D northern & eastern partition walls (separating Area D from Area F until Cell Wall breach!)
  addOrganicWallSegment('wall_d_east1', 21, -26, 23, -44, 2.8, 6.4, ridgeWallMat);
  addOrganicWallSegment('wall_d_east2', 23, -44, 14, -50, 2.8, 6.2, ridgeWallMat);
  // Magenta Enclave partition in Area C
  addOrganicWallSegment('wall_mag_s', 20, -10, 32, -10, 2.0, 3.8, ridgeWallMat);
  addOrganicWallSegment('wall_mag_n', 19, -24, 30, -24, 2.0, 4.2, ridgeWallMat);
  // Bottom Alcove framing walls
  addOrganicWallSegment('wall_bot_w', 4, 45, 7, 54, 2.2, 4.0, ridgeWallMat);
  addOrganicWallSegment('wall_bot_e', 21, 44, 25, 53, 2.2, 4.0, ridgeWallMat);

  // --- Elevated Walkable Platforms & Step-Up Ledges (Replication & Climb targets) ---
  const addPlatformMesh = (
    id: string,
    x: number,
    z: number,
    topY: number,
    halfW: number,
    halfD: number,
    rotY = 0,
    colorHex = '#6c9157'
  ) => {
    const pMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: new THREE.Color(colorHex),
        map: biofilmMap,
        bumpMap: biofilmBump,
        bumpScale: 0.14,
        roughness: 0.56,
      })
    );
    const thick = 0.85;
    const pGeo = trackGeo(new THREE.BoxGeometry(halfW * 2, thick, halfD * 2));
    const mesh = new THREE.Mesh(pGeo, pMat);
    mesh.position.set(x, topY - thick * 0.5, z);
    mesh.rotation.y = rotY;
    mesh.castShadow = !isSoftwareGl;
    mesh.receiveShadow = true;
    group.add(mesh);

    platforms.push({
      id,
      shape: 'box',
      x,
      z,
      topY,
      thickness: thick,
      halfW,
      halfD,
      rotationY: rotY,
      active: true,
    });
  };

  // Area B Step-Up Terrace Ledge (requires Replication clone stair OR jumping from clone!)
  addPlatformMesh('plat_b_ledge', 10, 18, 4.1, 3.4, 3.2, 0.2, '#7da15e');
  // Central Ridge Overpass Balcony (reachable via Replication step-up from Area B)
  addPlatformMesh('plat_ridge_overpass', 10, 3.5, 5.2, 3.2, 2.6, 0.1, '#79995a');
  // Area D Upper Nucleus Gallery (reachable via Adhesive Wall climb or Replication)
  addPlatformMesh('plat_d_nucleus_balcony', -1, -35, 5.4, 3.2, 3.2, 0, '#5a948c');
  // Area F Overlook Shelf above Weak Cell Wall
  addPlatformMesh('plat_f_wall_shelf', 34, -29, 5.2, 3.4, 2.6, 0, '#6c7a8e');

  // --- Marked Biological Climbable Walls (require Ability 03: Adhesive Form) ---
  const addClimbWall = (
    id: string,
    x1: number,
    z1: number,
    x2: number,
    z2: number,
    bottomY: number,
    topY: number,
    normalX: number,
    normalZ: number,
    dismountX: number,
    dismountZ: number
  ) => {
    const mx = (x1 + x2) * 0.5;
    const mz = (z1 + z2) * 0.5;
    const len = Math.hypot(x2 - x1, z2 - z1);
    const height = topY - bottomY;
    const rotY = Math.atan2(x2 - x1, z2 - z1);

    const cGroup = new THREE.Group();
    cGroup.position.set(mx, bottomY, mz);
    cGroup.rotation.y = rotY;

    // Backing biological wall slab
    const backGeo = trackGeo(new THREE.BoxGeometry(0.9, height, len));
    const backMesh = new THREE.Mesh(backGeo, cortexWallMat);
    backMesh.position.y = height * 0.5;
    backMesh.receiveShadow = true;
    cGroup.add(backMesh);

    // Distinct glowing cyan-teal adhesive suction ridges facing the climbable normal side
    const localNormalX = normalX * Math.cos(rotY) - normalZ * Math.sin(rotY);
    const numRungs = Math.max(4, Math.floor(height * 1.8));
    const rungGeo = trackGeo(new THREE.CapsuleGeometry(0.11, len * 0.72, 4, 8));
    rungGeo.rotateX(Math.PI / 2);
    for (let i = 0; i < numRungs; i++) {
      const rung = new THREE.Mesh(rungGeo, climbVeinMat);
      rung.position.set(localNormalX * 0.46, 0.45 + (i / numRungs) * (height - 0.6), 0);
      cGroup.add(rung);
    }

    group.add(cGroup);

    walls.push({
      id: `${id}_block`,
      x1,
      z1,
      x2,
      z2,
      thickness: 1.0,
      bottomY,
      topY: topY + 0.15,
      active: true,
    });

    climbWalls.push({
      id,
      x1,
      z1,
      x2,
      z2,
      bottomY,
      topY,
      normalX,
      normalZ,
      dismountX,
      dismountZ,
    });
  };

  // Climb Wall 1: Area D Nucleus Balcony Climb (facing West toward -X)
  addClimbWall(
    'climb_nucleus',
    -4.1,
    -38,
    -4.1,
    -32,
    livingCellHeightAt(-4.5, -35),
    5.4,
    -1,
    0,
    -1.6,
    -35
  );

  // Climb Wall 2: Area F High Conduit Climb (facing South toward +Z)
  addClimbWall(
    'climb_area_f',
    31.5,
    -26.2,
    36.5,
    -26.2,
    livingCellHeightAt(34, -24),
    5.2,
    0,
    1,
    34,
    -28.8
  );

  // Decorative giant translucent boundary membrane canopy ribs curving high over the outer cell wall
  const archMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: new THREE.Color('#7ca3b8'),
      map: membraneMap,
      roughness: 0.22,
      clearcoat: 0.75,
      transparent: true,
      opacity: 0.34,
      side: THREE.DoubleSide,
      depthWrite: false,
    })
  );
  const skyRibAngles = [0.2, 1.15, 2.25, 3.4, 4.5, 5.45];
  for (const ang of skyRibAngles) {
    const sx = Math.cos(ang) * 53;
    const sz = Math.sin(ang) * 59;
    const ex = Math.cos(ang + 0.45) * 53;
    const ez = Math.sin(ang + 0.45) * 59;
    const mx = Math.cos(ang + 0.225) * 32;
    const mz = Math.sin(ang + 0.225) * 36;
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(sx, 7, sz),
      new THREE.Vector3(mx, 24, mz),
      new THREE.Vector3(ex, 7, ez),
    ]);
    const ribGeo = trackGeo(new THREE.TubeGeometry(curve, 22, 1.35, 8, false));
    const rib = new THREE.Mesh(ribGeo, archMat);
    rib.renderOrder = 4;
    group.add(rib);
  }

  return {
    group,
    platforms,
    tunnels,
    walls,
    circleObstacles,
    climbWalls,
    waterMat,
    update: (elapsed: number) => {
      if (waterMat.userData.shader) {
        waterMat.userData.shader.uniforms.uTime.value = elapsed;
      }
    },
    dispose: () => {
      disposables.forEach((d) => d.dispose());
    },
  };
}
