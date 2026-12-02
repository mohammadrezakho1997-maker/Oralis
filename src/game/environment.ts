import * as THREE from 'three';
import { MaterialLibrary } from './materials';
import { ProceduralTextureSet } from './textures';
import { AbsorbableSpecimen, MATERIAL_TRAITS, MaterialCategory } from './types';

export interface CircleCollider {
  x: number;
  z: number;
  radius: number;
  height: number;
}

interface SwimmingProtozoa {
  group: THREE.Group;
  centerX: number;
  centerZ: number;
  orbitRx: number;
  orbitRz: number;
  speed: number;
  phase: number;
  ciliaRing: THREE.Group;
}

interface FloatingSpore {
  x: number;
  y: number;
  z: number;
  speed: number;
  phase: number;
  scale: number;
}

export interface MicroscopicEnvironment {
  group: THREE.Group;
  colliders: CircleCollider[];
  specimens: AbsorbableSpecimen[];
  waterLevel: number;
  worldRadius: number;
  getZoneAt: (x: number, z: number) => { name: string; inDarkZone: boolean };
  isWaterAt: (x: number, z: number) => boolean;
  isBioMatAt: (x: number, z: number) => boolean;
  update: (dt: number, elapsed: number, playerPos: THREE.Vector3) => void;
  dispose: () => void;
}

export function groundHeightAt(x: number, z: number): number {
  // Multi-octave organic biofilm terrain with natural pools, ridges, and basin rim
  const distFromCenter = Math.hypot(x, z);

  // Base undulating organic waves
  let h =
    Math.sin(x * 0.085) * Math.cos(z * 0.085) * 1.15 +
    Math.sin(x * 0.21 + 1.1) * Math.sin(z * 0.19 - 0.6) * 0.42 +
    Math.cos((x + z) * 0.045) * 0.85;

  // Flatten starting safe membrane hollow around (0, 6)
  const startDist = Math.hypot(x - 0, z - 6.5);
  const startFlatten = Math.exp(-(startDist * startDist) / 48);
  h = THREE.MathUtils.lerp(h, 0.15, startFlatten * 0.82);

  // Sunken surface-tension water pool basin around (-11, 2) and (4, -13)
  const pool1 = Math.hypot(x + 11.5, z - 2.0);
  h -= Math.exp(-(pool1 * pool1) / 52) * 1.55;

  const pool2 = Math.hypot(x - 5.5, z + 13.5);
  h -= Math.exp(-(pool2 * pool2) / 40) * 1.35;

  // Elevated Silica Diatom Ridge on East side (x around +14)
  const ridge = Math.hypot(x - 16, z + 3);
  h += Math.exp(-(ridge * ridge) / 70) * 1.85;

  // Northern Vista Plateau toward distant landmark
  const northRidge = Math.hypot(x - 2, z + 34);
  h += Math.exp(-(northRidge * northRidge) / 140) * 1.9;

  // Gentle natural enclosing rim beyond radius 46m so world blends into cellular canyon walls
  if (distFromCenter > 42) {
    const rimT = (distFromCenter - 42) / 22;
    h += rimT * rimT * 8.5;
  }

  return h;
}

export function createMicroscopicEnvironment(
  materials: MaterialLibrary,
  textures: ProceduralTextureSet,
  absorbedIds: string[]
): MicroscopicEnvironment {
  const group = new THREE.Group();
  const colliders: CircleCollider[] = [];
  const specimens: AbsorbableSpecimen[] = [];
  const disposables: Array<{ dispose: () => void }> = [];
  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    disposables.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    disposables.push(m);
    return m;
  };

  const waterLevel = -0.58;
  const worldRadius = 46;

  // 1. Continuous Extracellular Biofilm Terrain Mesh (136m x 136m extending past playable rim)
  const terrainSize = 136;
  const segs = 128;
  const terrainGeo = trackGeo(new THREE.PlaneGeometry(terrainSize, terrainSize, segs, segs));
  terrainGeo.rotateX(-Math.PI / 2);
  const posAttr = terrainGeo.attributes.position;
  const colors = new Float32Array(posAttr.count * 3);
  const colLow = new THREE.Color('#423f35');
  const colMid = new THREE.Color('#7c7557');
  const colHigh = new THREE.Color('#968362');
  const colCavern = new THREE.Color('#3b3248');
  const tmpColor = new THREE.Color();

  for (let i = 0; i < posAttr.count; i++) {
    const vx = posAttr.getX(i);
    const vz = posAttr.getZ(i);
    const vy = groundHeightAt(vx, vz);
    posAttr.setY(i, vy);

    // Subtle vertex coloring by elevation & cavern zone
    const cavernMask = Math.exp(-((vx + 19) ** 2 + (vz + 17) ** 2) / 150);
    if (vy < waterLevel + 0.15) {
      tmpColor.copy(colLow);
    } else if (vy < 1.2) {
      tmpColor.copy(colMid).lerp(colHigh, THREE.MathUtils.clamp((vy - 0.1) / 1.2, 0, 1));
    } else {
      tmpColor.copy(colHigh);
    }
    tmpColor.lerp(colCavern, cavernMask * 0.72);
    colors[i * 3] = tmpColor.r;
    colors[i * 3 + 1] = tmpColor.g;
    colors[i * 3 + 2] = tmpColor.b;
  }
  terrainGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  terrainGeo.computeVertexNormals();

  const terrainMat = materials.biofilmTerrain.clone();
  terrainMat.vertexColors = true;
  trackMat(terrainMat);

  const terrainMesh = new THREE.Mesh(terrainGeo, terrainMat);
  terrainMesh.receiveShadow = true;
  group.add(terrainMesh);

  // 2. Liquid Water Pool Plane
  const waterGeo = trackGeo(new THREE.PlaneGeometry(110, 110, 48, 48));
  waterGeo.rotateX(-Math.PI / 2);
  const waterMesh = new THREE.Mesh(waterGeo, materials.waterPool);
  waterMesh.position.y = waterLevel;
  waterMesh.receiveShadow = true;
  group.add(waterMesh);

  // 3. Giant Translucent Cellular Membrane Blisters / Vacuoles (with organelles inside!)
  const organelleMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color('#6a3959'),
      roughness: 0.45,
    })
  );
  const goldOrganelleMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color('#c79246'),
      roughness: 0.35,
    })
  );

  const blisterSpecs: Array<[number, number, number, number, boolean]> = [
    [-5.5, 11.5, 2.6, 0.55, false],
    [6.5, 10.5, 2.2, 0.52, true],
    [-16.5, 10.0, 3.8, 0.6, false],
    [13.5, 8.5, 3.4, 0.58, true],
    [-5.0, -7.5, 2.9, 0.5, true],
    [22.0, -10.0, 4.4, 0.65, false],
    [-26.0, -4.0, 4.6, 0.68, false],
    [11.0, -28.0, 4.1, 0.6, true],
    [-14.0, -34.0, 4.9, 0.62, false],
  ];

  const domeGeo = trackGeo(new THREE.SphereGeometry(1, 28, 18, 0, Math.PI * 2, 0, Math.PI * 0.62));
  const orgGeo = trackGeo(new THREE.SphereGeometry(0.24, 14, 12));

  for (const [bx, bz, rad, squashY, warm] of blisterSpecs) {
    const by = groundHeightAt(bx, bz) - 0.18;
    const blisterGroup = new THREE.Group();
    blisterGroup.position.set(bx, by, bz);

    const shell = new THREE.Mesh(
      domeGeo,
      warm ? materials.warmAmberMembrane : materials.translucentMembrane
    );
    shell.scale.set(rad, rad * squashY, rad);
    shell.renderOrder = 3;
    blisterGroup.add(shell);

    // Internal organelles floating inside the blister
    for (let k = 0; k < 4; k++) {
      const a = (k / 4) * Math.PI * 2 + bx;
      const org = new THREE.Mesh(orgGeo, k % 2 === 0 ? organelleMat : goldOrganelleMat);
      org.position.set(
        Math.cos(a) * rad * 0.36,
        rad * squashY * 0.28 + (k % 2) * 0.18,
        Math.sin(a) * rad * 0.36
      );
      org.scale.setScalar(rad * 0.32);
      blisterGroup.add(org);
    }

    group.add(blisterGroup);
    colliders.push({ x: bx, z: bz, radius: rad * 0.88, height: rad * squashY });
  }

  // 4. Sweeping Overhead Translucent Cellular Membrane Arches (iconic sense of microscopic scale)
  const createMembraneArch = (
    points: THREE.Vector3[],
    radius: number,
    warm: boolean,
    addEndColliders = true
  ) => {
    const curve = new THREE.CatmullRomCurve3(points);
    const tubeGeo = trackGeo(new THREE.TubeGeometry(curve, 36, radius, 14, false));
    const archMesh = new THREE.Mesh(
      tubeGeo,
      warm ? materials.warmAmberMembrane : materials.translucentMembrane
    );
    archMesh.renderOrder = 4;
    group.add(archMesh);

    // Internal microbe clusters suspended along the arch interior
    const innerSphereGeo = trackGeo(new THREE.SphereGeometry(radius * 0.34, 10, 8));
    for (let t = 0.15; t <= 0.85; t += 0.14) {
      const pt = curve.getPoint(t);
      const inner = new THREE.Mesh(innerSphereGeo, warm ? goldOrganelleMat : organelleMat);
      inner.position.copy(pt).add(
        new THREE.Vector3(
          Math.sin(t * 20) * radius * 0.22,
          Math.cos(t * 17) * radius * 0.2,
          0
        )
      );
      group.add(inner);
    }

    if (addEndColliders) {
      const pStart = points[0];
      const pEnd = points[points.length - 1];
      colliders.push({ x: pStart.x, z: pStart.z, radius: radius * 0.9, height: 6 });
      colliders.push({ x: pEnd.x, z: pEnd.z, radius: radius * 0.9, height: 6 });
    }
  };

  // Arch 1: Framing the starting vista
  createMembraneArch(
    [
      new THREE.Vector3(-12, groundHeightAt(-12, -5) - 0.5, -5),
      new THREE.Vector3(-4, 7.8, -8),
      new THREE.Vector3(6, 9.2, -10),
      new THREE.Vector3(14, groundHeightAt(14, -12) - 0.5, -12),
    ],
    1.55,
    false
  );

  // Arch 2: Giant background cellular bridge
  createMembraneArch(
    [
      new THREE.Vector3(-26, groundHeightAt(-26, -24) - 0.8, -24),
      new THREE.Vector3(-8, 13.5, -28),
      new THREE.Vector3(12, 12.0, -27),
      new THREE.Vector3(28, groundHeightAt(28, -23) - 0.8, -23),
    ],
    2.2,
    true
  );

  // Dark Membrane Cavern Canopy (overlapping dense arches creating a mysterious darker section in NW)
  const cavernCanopyMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: new THREE.Color('#272036'),
      map: textures.membraneMap,
      roughness: 0.35,
      metalness: 0.05,
      clearcoat: 0.6,
      transparent: true,
      opacity: 0.94,
      side: THREE.DoubleSide,
    })
  );
  const cavernDomeGeo = trackGeo(
    new THREE.SphereGeometry(12.5, 28, 18, 0, Math.PI * 2, 0, Math.PI * 0.56)
  );
  const cavernDome = new THREE.Mesh(cavernDomeGeo, cavernCanopyMat);
  cavernDome.position.set(-19, groundHeightAt(-19, -17) - 1.2, -17);
  cavernDome.scale.set(1.15, 0.72, 1.15);
  cavernDome.castShadow = true;
  group.add(cavernDome);

  // Cut/archway pillar framing the cavern entrance so Oralis can walk smoothly inside
  createMembraneArch(
    [
      new THREE.Vector3(-11, groundHeightAt(-11, -13) - 0.5, -13),
      new THREE.Vector3(-13.5, 4.6, -11),
      new THREE.Vector3(-17, 5.2, -8),
      new THREE.Vector3(-21, groundHeightAt(-21, -7) - 0.5, -7),
    ],
    1.25,
    false
  );

  // 5. Giant Silica Diatom Architectural Structures (towering 8–16x over Oralis)
  const createGiantDiatom = (
    x: number,
    z: number,
    radius: number,
    tiltX: number,
    rotY: number,
    boatShape = false
  ) => {
    const dGroup = new THREE.Group();
    const gy = groundHeightAt(x, z);
    dGroup.position.set(x, gy + radius * 0.42, z);
    dGroup.rotation.set(tiltX, rotY, 0.12);

    const discGeo = trackGeo(new THREE.CylinderGeometry(radius, radius, 0.42, 32));
    discGeo.rotateX(Math.PI / 2);
    if (boatShape) {
      discGeo.scale(0.56, 1.35, 1.0);
    }
    const discMesh = new THREE.Mesh(discGeo, materials.diatomGlass);
    discMesh.castShadow = true;
    dGroup.add(discMesh);

    // Outer silica rim ring
    const rimGeo = trackGeo(new THREE.TorusGeometry(radius, 0.22, 12, 36));
    if (boatShape) {
      rimGeo.scale(0.56, 1.35, 1.0);
    }
    const rimMesh = new THREE.Mesh(rimGeo, materials.diatomGlass);
    dGroup.add(rimMesh);

    group.add(dGroup);
    colliders.push({ x, z, radius: radius * 0.45, height: radius * 1.4 });
  };

  createGiantDiatom(-13.5, 13.5, 5.4, 0.18, 0.55, false);
  createGiantDiatom(16.5, 3.0, 6.2, -0.22, -0.7, false);
  createGiantDiatom(19.5, -12.5, 4.8, 0.26, 0.9, true);
  createGiantDiatom(-4.0, -24.0, 6.8, -0.15, 0.2, false);
  createGiantDiatom(-28.0, 12.0, 5.8, 0.2, -0.4, true);

  // 6. Distant Landmark: Luminous Radiolarian Spire on far northern horizon (z = -56)
  const landmarkGroup = new THREE.Group();
  const lx = 0;
  const lz = -54;
  landmarkGroup.position.set(lx, groundHeightAt(lx, lz) - 1, lz);
  const spireGeo = trackGeo(new THREE.ConeGeometry(5.5, 28, 12, 1, true));
  const spireMesh = new THREE.Mesh(spireGeo, materials.diatomGlass);
  spireMesh.position.y = 14;
  landmarkGroup.add(spireMesh);

  const haloGeo = trackGeo(new THREE.TorusGeometry(7.5, 0.45, 12, 36));
  const halo1 = new THREE.Mesh(haloGeo, materials.diatomGlass);
  halo1.position.y = 19;
  halo1.rotation.x = 0.35;
  landmarkGroup.add(halo1);

  const coreMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: new THREE.Color('#70f5e6'),
      transparent: true,
      opacity: 0.85,
    })
  );
  const coreGeo = trackGeo(new THREE.SphereGeometry(2.2, 20, 16));
  const coreOrb = new THREE.Mesh(coreGeo, coreMat);
  coreOrb.position.y = 19;
  landmarkGroup.add(coreOrb);
  group.add(landmarkGroup);

  // 7. Giant Cohesive Water Droplets (decorative scale cues around pools)
  const dropGeo = trackGeo(new THREE.SphereGeometry(1, 24, 18));
  const decoDrops: Array<[number, number, number]> = [
    [-6.2, 5.2, 0.95],
    [-14.0, 0.2, 1.35],
    [2.5, -10.5, 1.05],
    [8.2, -16.5, 1.45],
  ];
  for (const [dx, dz, dr] of decoDrops) {
    const dy = groundHeightAt(dx, dz);
    const drop = new THREE.Mesh(dropGeo, materials.waterDroplet);
    drop.position.set(dx, dy + dr * 0.62, dz);
    drop.scale.set(dr, dr * 0.72, dr);
    drop.renderOrder = 3;
    group.add(drop);
    colliders.push({ x: dx, z: dz, radius: dr * 0.85, height: dr });
  }

  // 8. Instanced Colonies of Rod-Shaped Purple/Magenta Bacteria (Bacilli)
  const bacteriaCount = 220;
  const bacGeo = trackGeo(new THREE.CapsuleGeometry(0.11, 0.28, 6, 10));
  const bacMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: new THREE.Color('#9c569e'),
      roughness: 0.22,
      clearcoat: 0.88,
      iridescence: 0.4,
    })
  );
  const bacteriaInst = new THREE.InstancedMesh(bacGeo, bacMat, bacteriaCount);
  bacteriaInst.castShadow = false;
  bacteriaInst.receiveShadow = true;
  const dummy = new THREE.Object3D();
  const bacTint = new THREE.Color();

  for (let i = 0; i < bacteriaCount; i++) {
    // Cluster colonies naturally near wet zones & starting area
    const angle = (i * 2.39996) % (Math.PI * 2);
    const rad = 3.5 + ((i * 7.13) % 36);
    const bx = Math.cos(angle) * rad;
    const bz = Math.sin(angle) * rad;
    const by = groundHeightAt(bx, bz);
    const s = 0.75 + ((i * 19) % 100) / 160;
    dummy.position.set(bx, Math.max(by, waterLevel) + 0.08 * s, bz);
    dummy.rotation.set(Math.PI / 2 + (i % 5) * 0.08, angle * 1.7, (i % 3) * 0.25);
    dummy.scale.setScalar(s);
    dummy.updateMatrix();
    bacteriaInst.setMatrixAt(i, dummy.matrix);

    bacTint.setHSL(0.79 + ((i % 7) - 3) * 0.025, 0.42, 0.46 + (i % 4) * 0.05);
    bacteriaInst.setColorAt(i, bacTint);
  }
  bacteriaInst.instanceMatrix.needsUpdate = true;
  if (bacteriaInst.instanceColor) bacteriaInst.instanceColor.needsUpdate = true;
  bacteriaInst.computeBoundingSphere();
  group.add(bacteriaInst);

  // 9. Living Swimming Ciliated Protozoa in the Water Pools
  const protozoaList: SwimmingProtozoa[] = [];
  const protoBodyGeo = trackGeo(new THREE.SphereGeometry(0.55, 22, 16));
  protoBodyGeo.scale(0.62, 0.45, 1.55);
  const ciliaGeo = trackGeo(new THREE.CylinderGeometry(0.014, 0.008, 0.22, 6));
  const protoMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: new THREE.Color('#97d2db'),
      roughness: 0.14,
      clearcoat: 0.9,
      transparent: true,
      opacity: 0.72,
      iridescence: 0.5,
    })
  );
  const protoOrganelleMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color('#d4b94c'),
      emissive: new THREE.Color('#4a4210'),
      emissiveIntensity: 0.5,
      roughness: 0.3,
    })
  );

  const protoConfigs: Array<[number, number, number, number, number]> = [
    [-11.5, 2.0, 3.2, 2.4, 0.45],
    [-10.5, 3.5, 2.2, 2.9, -0.52],
    [5.5, -13.5, 2.8, 2.2, 0.48],
    [6.5, -12.5, 1.8, 2.4, -0.6],
  ];

  for (const [cx, cz, rx, rz, spd] of protoConfigs) {
    const pGroup = new THREE.Group();
    const shell = new THREE.Mesh(protoBodyGeo, protoMat);
    pGroup.add(shell);

    // Internal golden/green vacuoles
    for (let v = 0; v < 3; v++) {
      const vac = new THREE.Mesh(
        trackGeo(new THREE.SphereGeometry(0.11 + v * 0.02, 10, 8)),
        protoOrganelleMat
      );
      vac.position.set((v - 1) * 0.08, 0.02, (v - 1) * 0.24);
      pGroup.add(vac);
    }

    // Ring of radiating cilia hairs
    const ciliaRing = new THREE.Group();
    for (let c = 0; c < 18; c++) {
      const ca = (c / 18) * Math.PI * 2;
      const cilium = new THREE.Mesh(ciliaGeo, protoMat);
      cilium.position.set(Math.sin(ca) * 0.34, 0, Math.cos(ca) * 0.78);
      cilium.rotation.z = -Math.sin(ca) * 1.1;
      cilium.rotation.x = Math.cos(ca) * 1.1;
      ciliaRing.add(cilium);
    }
    pGroup.add(ciliaRing);
    pGroup.position.set(cx, waterLevel + 0.04, cz);
    group.add(pGroup);

    protozoaList.push({
      group: pGroup,
      centerX: cx,
      centerZ: cz,
      orbitRx: rx,
      orbitRz: rz,
      speed: spd,
      phase: cx + cz,
      ciliaRing,
    });
  }

  // 10. Floating Microscopic Spores & Bioluminescent Motes
  const sporeCount = 110;
  const sporeGeo = trackGeo(new THREE.SphereGeometry(0.085, 8, 8));
  const sporeMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: new THREE.Color('#d8e8c8'),
      transparent: true,
      opacity: 0.75,
    })
  );
  const sporeInst = new THREE.InstancedMesh(sporeGeo, sporeMat, sporeCount);
  sporeInst.frustumCulled = false;
  const sporeStates: FloatingSpore[] = [];
  const spColor = new THREE.Color();

  for (let i = 0; i < sporeCount; i++) {
    const angle = Math.random() * Math.PI * 2;
    const r = Math.random() * 42;
    const sx = Math.cos(angle) * r;
    const sz = Math.sin(angle) * r;
    const sy = Math.max(groundHeightAt(sx, sz), waterLevel) + 0.7 + Math.random() * 7.5;
    sporeStates.push({
      x: sx,
      y: sy,
      z: sz,
      speed: 0.35 + Math.random() * 0.65,
      phase: Math.random() * Math.PI * 2,
      scale: 0.55 + Math.random() * 1.1,
    });

    const inCavern = Math.hypot(sx + 19, sz + 17) < 13;
    spColor.set(inCavern ? '#58f2df' : i % 3 === 0 ? '#f0c778' : '#b7d4c8');
    sporeInst.setColorAt(i, spColor);
  }
  if (sporeInst.instanceColor) sporeInst.instanceColor.needsUpdate = true;
  group.add(sporeInst);

  // 11. Absorbable Specimens (All 5 Categories + Free Exploration Specimens)
  const buildSpecimenVisual = (category: MaterialCategory): THREE.Group => {
    const sg = new THREE.Group();

    if (category === 'organic') {
      // Cluster of fibrous cellular tendrils & spore pods
      const stalkMat = trackMat(
        new THREE.MeshPhysicalMaterial({
          color: new THREE.Color('#86b86b'),
          roughness: 0.45,
          sheen: 0.85,
          sheenColor: new THREE.Color('#c8ebad'),
        })
      );
      const podMat = trackMat(
        new THREE.MeshPhysicalMaterial({
          color: new THREE.Color('#b6d687'),
          roughness: 0.28,
          clearcoat: 0.5,
        })
      );
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        const stalk = new THREE.Mesh(
          trackGeo(new THREE.CylinderGeometry(0.06, 0.11, 0.72 + (i % 2) * 0.22, 10)),
          stalkMat
        );
        stalk.position.set(Math.cos(a) * 0.22, 0.34, Math.sin(a) * 0.22);
        stalk.rotation.set(Math.sin(a) * 0.28, 0, -Math.cos(a) * 0.28);
        stalk.castShadow = true;
        sg.add(stalk);

        const pod = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.13, 12, 10)), podMat);
        pod.position.set(Math.cos(a) * 0.34, 0.68 + (i % 2) * 0.16, Math.sin(a) * 0.34);
        sg.add(pod);
      }
      const core = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.24, 16, 12)), podMat);
      core.position.y = 0.32;
      sg.add(core);
    } else if (category === 'mineral') {
      // Geometric silica crystal frustule cluster
      const minMat = trackMat(
        new THREE.MeshPhysicalMaterial({
          color: new THREE.Color('#e2b870'),
          roughness: 0.14,
          metalness: 0.1,
          clearcoat: 1.0,
          iridescence: 0.65,
        })
      );
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * Math.PI * 2;
        const h = i === 0 ? 0.88 : 0.45 + (i % 3) * 0.14;
        const shard = new THREE.Mesh(
          trackGeo(new THREE.CylinderGeometry(0.04, 0.17, h, 6)),
          minMat
        );
        shard.position.set(i === 0 ? 0 : Math.cos(a) * 0.22, h * 0.46, i === 0 ? 0 : Math.sin(a) * 0.22);
        shard.rotation.set(i === 0 ? 0.08 : Math.sin(a) * 0.38, a, i === 0 ? 0 : -Math.cos(a) * 0.38);
        shard.castShadow = true;
        sg.add(shard);
      }
    } else if (category === 'water') {
      // Giant glistening cohesive water droplet
      const drop = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.44, 24, 18)), materials.waterDroplet);
      drop.scale.set(1.08, 0.78, 1.08);
      drop.position.y = 0.34;
      drop.renderOrder = 3;
      sg.add(drop);

      const mini = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.16, 16, 12)), materials.waterDroplet);
      mini.position.set(0.38, 0.14, 0.18);
      mini.renderOrder = 3;
      sg.add(mini);
    } else if (category === 'bioluminescent') {
      // Living glowing dinoflagellate / ciliated photoprotein colony
      const bioMat = trackMat(
        new THREE.MeshPhysicalMaterial({
          color: new THREE.Color('#4be3d2'),
          emissive: new THREE.Color('#27c7b8'),
          emissiveIntensity: 1.35,
          roughness: 0.18,
          clearcoat: 0.85,
          transparent: true,
          opacity: 0.9,
        })
      );
      const bulb = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.34, 20, 16)), bioMat);
      bulb.position.y = 0.42;
      sg.add(bulb);

      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2;
        const sat = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.085, 10, 8)), bioMat);
        sat.position.set(Math.cos(a) * 0.44, 0.35 + Math.sin(i * 1.4) * 0.14, Math.sin(a) * 0.44);
        sg.add(sat);
      }
      const light = new THREE.PointLight(0x4ef0dc, 3.2, 10, 1.8);
      light.position.y = 0.55;
      sg.add(light);
    } else {
      // Flexible contractile elastin flagellate organism
      const flexMat = trackMat(
        new THREE.MeshPhysicalMaterial({
          color: new THREE.Color('#d887b0'),
          roughness: 0.24,
          clearcoat: 0.72,
          sheen: 0.85,
          sheenColor: new THREE.Color('#ffc4e3'),
          iridescence: 0.45,
        })
      );
      for (let i = 0; i < 4; i++) {
        const a = (i / 4) * Math.PI * 2;
        const curve = new THREE.CatmullRomCurve3([
          new THREE.Vector3(0, 0.06, 0),
          new THREE.Vector3(Math.cos(a) * 0.26, 0.36, Math.sin(a) * 0.26),
          new THREE.Vector3(Math.cos(a + 0.5) * 0.16, 0.68, Math.sin(a + 0.5) * 0.16),
        ]);
        const tendril = new THREE.Mesh(
          trackGeo(new THREE.TubeGeometry(curve, 14, 0.065, 8, false)),
          flexMat
        );
        tendril.castShadow = true;
        sg.add(tendril);
      }
      const centerNode = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.22, 16, 12)), flexMat);
      centerNode.position.y = 0.24;
      sg.add(centerNode);
    }

    return sg;
  };

  const indicatorGeo = trackGeo(new THREE.RingGeometry(0.68, 0.82, 32));
  indicatorGeo.rotateX(-Math.PI / 2);

  const specimenPlacements: Array<{
    id: string;
    name: string;
    category: MaterialCategory;
    x: number;
    z: number;
    zone: string;
    hint: string;
  }> = [
    // Discovery 1 — First Contact right ahead of starting point
    {
      id: 'disc_organic_1',
      name: 'Extracellular Bio-Sprout',
      category: 'organic',
      x: 0.2,
      z: 1.5,
      zone: 'Starting Membrane Hollow',
      hint: 'Organic biological fiber — approach and tap Absorb.',
    },
    // Discovery 2 — Mineral Experimentation on Diatom Ridge
    {
      id: 'disc_mineral_1',
      name: 'Silica Diatom Fragment',
      category: 'mineral',
      x: 11.0,
      z: 1.0,
      zone: 'Silica Diatom Ridge',
      hint: 'Hard biogenic silica — reinforces Oralis’s outer surface.',
    },
    // Discovery 3 — Water Exploration at Surface Tension Basin
    {
      id: 'disc_water_1',
      name: 'Surface-Tension Droplet',
      category: 'water',
      x: -7.5,
      z: 2.2,
      zone: 'Surface-Tension Basin',
      hint: 'Pure cohesive liquid droplet — restores cellular hydration.',
    },
    // Discovery 4 — Bioluminescent Encounter inside Darker Membrane Cavern
    {
      id: 'disc_biolum_1',
      name: 'Bioluminescent Dinoflagellate',
      category: 'bioluminescent',
      x: -17.5,
      z: -15.5,
      zone: 'Shadowed Membrane Cavern',
      hint: 'Living luminous organism — grants subsurface bioluminescence.',
    },
    // Discovery 5 — Flexible Organism near Northern Arch
    {
      id: 'disc_flex_1',
      name: 'Elastin Flagellate Cluster',
      category: 'flexible',
      x: 3.5,
      z: -19.5,
      zone: 'Central Cellular Archway',
      hint: 'Contractile biological filaments — boosts jump & limb agility.',
    },
    // Free Exploration Secondary Specimens in Wider Ecosystem
    {
      id: 'exp_organic_2',
      name: 'Symbiotic Polysaccharide Mat',
      category: 'organic',
      x: -14.0,
      z: -28.0,
      zone: 'Northern Membrane Expanse',
      hint: 'Rich extracellular matrix — deepens bio-adaptation.',
    },
    {
      id: 'exp_mineral_2',
      name: 'Radiolarian Silica Shard',
      category: 'mineral',
      x: 16.5,
      z: -15.0,
      zone: 'Eastern Diatom Overlook',
      hint: 'Dense frustule mineral — strengthens dermal plating.',
    },
    {
      id: 'exp_water_2',
      name: 'Ionic Micro-Globule',
      category: 'water',
      x: 7.5,
      z: -11.0,
      zone: 'Northern Tidal Pool',
      hint: 'Ion-rich fluid droplet — boosts hydration surge.',
    },
    {
      id: 'exp_biolum_2',
      name: 'Photoprotein Spore Cluster',
      category: 'bioluminescent',
      x: -22.5,
      z: -19.0,
      zone: 'Deep Membrane Cavern',
      hint: 'Dense photoprotein colony — amplifies biological glow.',
    },
    {
      id: 'exp_flex_2',
      name: 'Elastic Flagella Bloom',
      category: 'flexible',
      x: -1.5,
      z: -33.0,
      zone: 'Radiolarian Spire Vista',
      hint: 'Supple contractile organism — enhances flexibility.',
    },
  ];

  for (const spec of specimenPlacements) {
    const isAbsorbed = absorbedIds.includes(spec.id);
    const y = Math.max(groundHeightAt(spec.x, spec.z), waterLevel + 0.02);
    const meshGroup = buildSpecimenVisual(spec.category);
    meshGroup.position.set(spec.x, y, spec.z);
    meshGroup.visible = !isAbsorbed;

    const indicatorMat = trackMat(
      new THREE.MeshBasicMaterial({
        color: new THREE.Color(MATERIAL_TRAITS[spec.category].accentColor),
        transparent: true,
        opacity: 0.0,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    const indicatorRing = new THREE.Mesh(indicatorGeo, indicatorMat);
    indicatorRing.position.set(0, 0.06, 0);
    meshGroup.add(indicatorRing);

    group.add(meshGroup);

    specimens.push({
      id: spec.id,
      name: spec.name,
      category: spec.category,
      zone: spec.zone,
      position: new THREE.Vector3(spec.x, y, spec.z),
      radius: 0.7,
      absorbed: isAbsorbed,
      meshGroup,
      indicatorRing,
      baseScale: 1,
      dissolveProgress: isAbsorbed ? 1 : 0,
      hintText: spec.hint,
    });
  }

  const getZoneAt = (x: number, z: number): { name: string; inDarkZone: boolean } => {
    const dCavern = Math.hypot(x + 19, z + 17);
    if (dCavern < 13.5) {
      return { name: 'Shadowed Membrane Cavern', inDarkZone: true };
    }
    if (Math.hypot(x, z - 6.5) < 9.5) {
      return { name: 'Starting Membrane Hollow', inDarkZone: false };
    }
    if (Math.hypot(x + 11.5, z - 2) < 9.5 || Math.hypot(x - 5.5, z + 13.5) < 8.5) {
      return { name: 'Surface-Tension Basin', inDarkZone: false };
    }
    if (x > 9) {
      return { name: 'Silica Diatom Ridge', inDarkZone: false };
    }
    if (z < -26) {
      return { name: 'Radiolarian Spire Vista', inDarkZone: false };
    }
    return { name: 'Extracellular Expanse', inDarkZone: false };
  };

  const isWaterAt = (x: number, z: number): boolean => groundHeightAt(x, z) < waterLevel + 0.06;

  const isBioMatAt = (x: number, z: number): boolean => {
    const h = groundHeightAt(x, z);
    return h > 0.35 && h < 1.35;
  };

  const update = (dt: number, elapsed: number, playerPos: THREE.Vector3) => {
    // Animate water shader ripples
    if (materials.waterPool.userData.shader) {
      materials.waterPool.userData.shader.uniforms.uTime.value = elapsed;
    }

    // Animate swimming ciliated protozoa
    for (const p of protozoaList) {
      const t = elapsed * p.speed + p.phase;
      const nx = p.centerX + Math.cos(t) * p.orbitRx;
      const nz = p.centerZ + Math.sin(t * 1.15) * p.orbitRz;
      const dx = -Math.sin(t) * p.orbitRx * p.speed;
      const dz = Math.cos(t * 1.15) * p.orbitRz * p.speed * 1.15;
      p.group.position.set(nx, waterLevel + 0.03 + Math.sin(elapsed * 2.2 + p.phase) * 0.03, nz);
      p.group.rotation.y = Math.atan2(dx, dz);
      p.ciliaRing.rotation.z = Math.sin(elapsed * 14 + p.phase) * 0.14;
    }

    // Animate drifting microscopic spores
    for (let i = 0; i < sporeCount; i++) {
      const s = sporeStates[i];
      const bobY = s.y + Math.sin(elapsed * s.speed + s.phase) * 0.45;
      const driftX = s.x + Math.cos(elapsed * 0.3 * s.speed + s.phase) * 0.55;
      const driftZ = s.z + Math.sin(elapsed * 0.25 * s.speed + s.phase) * 0.55;
      dummy.position.set(driftX, bobY, driftZ);
      dummy.rotation.set(0, elapsed * 0.4 + s.phase, 0);
      dummy.scale.setScalar(s.scale * (0.85 + Math.sin(elapsed * 2 + s.phase) * 0.15));
      dummy.updateMatrix();
      sporeInst.setMatrixAt(i, dummy.matrix);
    }
    sporeInst.instanceMatrix.needsUpdate = true;

    // Gentle living idle motion & interaction proximity ring on absorbable specimens
    for (const spec of specimens) {
      if (spec.absorbed) continue;
      const dist = spec.position.distanceTo(playerPos);
      const ringMat = spec.indicatorRing.material as THREE.MeshBasicMaterial;
      if (spec.dissolveProgress > 0) {
        ringMat.opacity = 0;
        const shrink = Math.max(0.01, 1 - spec.dissolveProgress);
        spec.meshGroup.scale.setScalar(shrink);
        spec.meshGroup.rotation.y += dt * 4.5;
      } else {
        const proximity = THREE.MathUtils.clamp(1 - (dist - 1.5) / 5.5, 0, 1);
        ringMat.opacity = proximity * (0.45 + Math.sin(elapsed * 3.5) * 0.2);
        spec.indicatorRing.scale.setScalar(0.95 + Math.sin(elapsed * 3.0) * 0.08);

        // Subtle living hover / sway for organic, biolum, flexible specimens
        if (spec.category === 'bioluminescent' || spec.category === 'flexible') {
          spec.meshGroup.rotation.y = Math.sin(elapsed * 0.8 + spec.position.x) * 0.18;
        }
      }
    }

    // Subtle landmark core rotation
    halo1.rotation.z = elapsed * 0.12;
  };

  const dispose = () => {
    disposables.forEach((d) => d.dispose());
  };

  return {
    group,
    colliders,
    specimens,
    waterLevel,
    worldRadius,
    getZoneAt,
    isWaterAt,
    isBioMatAt,
    update,
    dispose,
  };
}
