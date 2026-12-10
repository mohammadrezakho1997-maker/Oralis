import * as THREE from 'three';
import { CircleCollider } from '../environment';
import { AbsorbableSpecimen } from '../types';
import { ChamberTextureSet } from './chamberTextures';

export interface ChamberBioObjectsResult {
  group: THREE.Group;
  colliders: CircleCollider[];
  specimens: AbsorbableSpecimen[];
  update: (dt: number, elapsed: number) => void;
  dispose: () => void;
}

interface AnimatedBioActor {
  obj: THREE.Object3D;
  baseY: number;
  bobAmp: number;
  bobFreq: number;
  spinSpeed: number;
  pulseMat?: THREE.MeshStandardMaterial;
  baseEmissive?: number;
}

/**
 * Builds individual, physically modeled 3D biological structures for the prototype chamber:
 * - Dividing micro-organisms & living cells
 * - Icosahedral spiked viruses
 * - Coiled DNA helices & ribosome clusters
 * - Fluted transmembrane transport proteins
 * - Organic coral/spore colonies along wall bases & pool edge
 */
export function createChamberBioObjects(
  textures: ChamberTextureSet,
  getGroundHeight: (x: number, z: number) => number,
  absorbedIds: string[]
): ChamberBioObjectsResult {
  const group = new THREE.Group();
  group.name = 'ChamberBiologicalObjects';

  const colliders: CircleCollider[] = [];
  const specimens: AbsorbableSpecimen[] = [];
  const actors: AnimatedBioActor[] = [];
  const disposables: Array<{ dispose: () => void }> = [];
  const track = <T extends { dispose: () => void }>(item: T): T => {
    disposables.push(item);
    return item;
  };

  // Shared organic PBR materials
  const proteinMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xd9809c,
      map: textures.wallAlbedoMap,
      normalMap: textures.wallNormalMap,
      normalScale: new THREE.Vector2(0.85, 0.85),
      roughness: 0.42,
      metalness: 0.05,
    })
  );

  const cellOuterMat = track(
    new THREE.MeshPhysicalMaterial({
      color: 0xf4a8c0,
      roughness: 0.18,
      metalness: 0.0,
      transparent: true,
      opacity: 0.56,
      clearcoat: 0.85,
      clearcoatRoughness: 0.15,
      depthWrite: false,
    })
  );

  const nucleusMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x9b2d6b,
      emissive: 0x61174a,
      emissiveIntensity: 0.75,
      roughness: 0.35,
    })
  );

  const capsidMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xc24869,
      normalMap: textures.wallNormalMap,
      roughness: 0.32,
      metalness: 0.12,
      emissive: 0x4b1026,
      emissiveIntensity: 0.4,
    })
  );

  const spikeMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x6ce3ef,
      emissive: 0x208ea0,
      emissiveIntensity: 0.65,
      roughness: 0.25,
    })
  );

  const dnaBackboneMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x56d8e4,
      emissive: 0x166d7a,
      emissiveIntensity: 0.55,
      roughness: 0.28,
      metalness: 0.1,
    })
  );

  const dnaRungMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xf287a4,
      emissive: 0x5a1a31,
      emissiveIntensity: 0.4,
      roughness: 0.35,
    })
  );

  const colonyStalkMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xb85673,
      map: textures.wallAlbedoMap,
      normalMap: textures.wallNormalMap,
      roughness: 0.52,
    })
  );

  const colonyCapMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xef8cb4,
      emissive: 0x8c2a6b,
      emissiveIntensity: 0.55,
      roughness: 0.34,
    })
  );

  // 1. Transmembrane Transport Protein Channels (2x)
  const buildTransportProtein = (x: number, z: number, scale = 1): THREE.Group => {
    const gy = getGroundHeight(x, z);
    const g = new THREE.Group();
    g.position.set(x, gy - 0.04, z);
    g.scale.setScalar(scale);

    const subunitGeo = track(new THREE.CapsuleGeometry(0.16, 0.55, 6, 12));
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const sub = new THREE.Mesh(subunitGeo, proteinMat);
      sub.position.set(Math.cos(a) * 0.34, 0.36, Math.sin(a) * 0.34);
      sub.rotation.z = Math.cos(a) * 0.22;
      sub.rotation.x = -Math.sin(a) * 0.22;
      sub.castShadow = true;
      sub.receiveShadow = true;
      g.add(sub);
    }

    const ringGeo = track(new THREE.TorusGeometry(0.28, 0.075, 10, 24));
    const ring = new THREE.Mesh(ringGeo, spikeMat);
    ring.rotation.x = Math.PI / 2;
    ring.position.y = 0.62;
    g.add(ring);

    const coreGeo = track(new THREE.CylinderGeometry(0.18, 0.22, 0.45, 16));
    const core = new THREE.Mesh(coreGeo, nucleusMat);
    core.position.y = 0.32;
    g.add(core);

    group.add(g);
    colliders.push({ x, z, radius: 0.56 * scale, height: 0.9 * scale });
    return g;
  };

  const proteinA = buildTransportProtein(-0.45, -5.05, 1.05);
  buildTransportProtein(3.25, -1.75, 0.95); // Framing the south arch exit toward the cyan pool

  // 2. Dividing Cells & Micro-Organisms (3x)
  const buildCell = (x: number, z: number, r: number, dividing: boolean): THREE.Group => {
    const gy = getGroundHeight(x, z);
    const g = new THREE.Group();
    const baseY = gy + r * 0.88;
    g.position.set(x, baseY, z);

    const outerGeo = track(new THREE.SphereGeometry(r, 22, 16));
    const nucGeo = track(new THREE.SphereGeometry(r * 0.42, 14, 12));
    const orgGeo = track(new THREE.SphereGeometry(r * 0.16, 10, 8));

    if (dividing) {
      const lobeA = new THREE.Mesh(outerGeo, cellOuterMat);
      lobeA.position.x = -r * 0.52;
      lobeA.scale.set(1.05, 0.92, 0.96);
      const lobeB = new THREE.Mesh(outerGeo, cellOuterMat);
      lobeB.position.x = r * 0.52;
      lobeB.scale.set(1.05, 0.92, 0.96);
      const nucA = new THREE.Mesh(nucGeo, nucleusMat);
      nucA.position.x = -r * 0.54;
      const nucB = new THREE.Mesh(nucGeo, nucleusMat);
      nucB.position.x = r * 0.54;
      g.add(lobeA, lobeB, nucA, nucB);
    } else {
      const shell = new THREE.Mesh(outerGeo, cellOuterMat);
      const nuc = new THREE.Mesh(nucGeo, nucleusMat);
      g.add(shell, nuc);
      for (let k = 0; k < 4; k++) {
        const ang = (k / 4) * Math.PI * 2;
        const org = new THREE.Mesh(orgGeo, colonyCapMat);
        org.position.set(Math.cos(ang) * r * 0.56, ((k % 2) - 0.5) * r * 0.25, Math.sin(ang) * r * 0.56);
        g.add(org);
      }
    }

    group.add(g);
    actors.push({ obj: g, baseY, bobAmp: 0.05, bobFreq: 1.4, spinSpeed: 0.22 });
    colliders.push({ x, z, radius: r * (dividing ? 1.35 : 0.95), height: r * 1.8 });
    return g;
  };

  const cellA = buildCell(-3.2, -1.9, 0.42, true);
  buildCell(4.35, -1.1, 0.38, false); // Floating at eastern cyan pool edge
  buildCell(-0.8, 0.45, 0.34, false);

  // 3. Icosahedral Viruses with Glycoprotein Spikes (3x)
  const buildVirus = (x: number, z: number, r: number): THREE.Group => {
    const gy = getGroundHeight(x, z);
    const g = new THREE.Group();
    const baseY = gy + r * 1.45;
    g.position.set(x, baseY, z);

    const headGeo = track(new THREE.IcosahedronGeometry(r, 0));
    const head = new THREE.Mesh(headGeo, capsidMat);
    head.castShadow = true;
    g.add(head);

    const stalkGeo = track(new THREE.CylinderGeometry(r * 0.08, r * 0.12, r * 0.65, 6));
    const tipGeo = track(new THREE.SphereGeometry(r * 0.16, 8, 8));
    const pos = headGeo.attributes.position;
    const seen = new Set<string>();
    const dir = new THREE.Vector3();
    const up = new THREE.Vector3(0, 1, 0);

    for (let i = 0; i < pos.count; i++) {
      dir.fromBufferAttribute(pos, i).normalize();
      const key = `${dir.x.toFixed(2)},${dir.y.toFixed(2)},${dir.z.toFixed(2)}`;
      if (seen.has(key)) continue;
      seen.add(key);

      const spike = new THREE.Group();
      spike.quaternion.setFromUnitVectors(up, dir);
      const stalk = new THREE.Mesh(stalkGeo, capsidMat);
      stalk.position.y = r + r * 0.28;
      const tip = new THREE.Mesh(tipGeo, spikeMat);
      tip.position.y = r + r * 0.62;
      spike.add(stalk, tip);
      g.add(spike);
    }

    group.add(g);
    actors.push({ obj: g, baseY, bobAmp: 0.08, bobFreq: 1.9, spinSpeed: 0.45 });
    colliders.push({ x, z, radius: r * 1.25, height: r * 2.4 });
    return g;
  };

  const virusA = buildVirus(-1.1, -5.8, 0.32);
  buildVirus(4.5, -5.6, 0.28);
  buildVirus(-4.1, -3.5, 0.27);

  // 4. Coiled DNA Helix & Ribosome Cluster (2x)
  const buildDnaRibosomeCluster = (x: number, z: number, scale = 1): THREE.Group => {
    const gy = getGroundHeight(x, z);
    const g = new THREE.Group();
    g.position.set(x, gy - 0.02, z);
    g.scale.setScalar(scale);

    const height = 1.45;
    const radius = 0.24;
    const turns = 2.1;
    const ptsA: THREE.Vector3[] = [];
    const ptsB: THREE.Vector3[] = [];
    const steps = 28;
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const ang = t * Math.PI * 2 * turns;
      const py = 0.1 + t * height;
      ptsA.push(new THREE.Vector3(Math.cos(ang) * radius, py, Math.sin(ang) * radius));
      ptsB.push(new THREE.Vector3(Math.cos(ang + Math.PI) * radius, py, Math.sin(ang + Math.PI) * radius));
    }

    const tubeA = track(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(ptsA), 32, 0.038, 7, false));
    const tubeB = track(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(ptsB), 32, 0.038, 7, false));
    const meshA = new THREE.Mesh(tubeA, dnaBackboneMat);
    const meshB = new THREE.Mesh(tubeB, dnaBackboneMat);
    meshA.castShadow = true;
    meshB.castShadow = true;
    g.add(meshA, meshB);

    const rungGeo = track(new THREE.CylinderGeometry(0.022, 0.022, radius * 1.9, 6));
    rungGeo.rotateZ(Math.PI / 2);
    for (let i = 2; i < steps; i += 3) {
      const t = i / steps;
      const rung = new THREE.Mesh(rungGeo, dnaRungMat);
      rung.position.y = 0.1 + t * height;
      rung.rotation.y = -(t * Math.PI * 2 * turns);
      g.add(rung);
    }

    // Two-subunit Ribosome docked at base
    const ribLargeGeo = track(new THREE.SphereGeometry(0.22, 12, 10));
    const ribSmallGeo = track(new THREE.SphereGeometry(0.15, 10, 8));
    const ribL = new THREE.Mesh(ribLargeGeo, proteinMat);
    ribL.position.set(0.32, 0.2, 0.14);
    ribL.scale.set(1.2, 0.85, 1.0);
    const ribS = new THREE.Mesh(ribSmallGeo, colonyCapMat);
    ribS.position.set(0.34, 0.36, 0.16);
    g.add(ribL, ribS);

    group.add(g);
    colliders.push({ x, z, radius: 0.48 * scale, height: 1.5 * scale });
    return g;
  };

  const dnaA = buildDnaRibosomeCluster(-2.8, -0.35, 0.92);
  buildDnaRibosomeCluster(-0.25, -6.4, 0.85);

  // 5. Organic Coral / Spore Colonies along wall roots & pool rim (10x)
  const buildSporeColony = (x: number, z: number, count: number, scale: number): THREE.Group => {
    const gy = getGroundHeight(x, z);
    const g = new THREE.Group();
    g.position.set(x, gy - 0.03, z);
    g.scale.setScalar(scale);

    const stalkGeo = track(new THREE.CylinderGeometry(0.04, 0.09, 0.42, 7));
    const capGeo = track(new THREE.SphereGeometry(0.11, 10, 8));

    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2 + x * 0.5;
      const dist = (i % 2 === 0 ? 0.18 : 0.08);
      const h = 0.32 + (i % 3) * 0.14;
      const branch = new THREE.Group();
      branch.position.set(Math.cos(a) * dist, 0, Math.sin(a) * dist);
      branch.rotation.z = -Math.cos(a) * 0.25;
      branch.rotation.x = Math.sin(a) * 0.25;

      const stalk = new THREE.Mesh(stalkGeo, colonyStalkMat);
      stalk.scale.y = h / 0.42;
      stalk.position.y = h * 0.5;
      stalk.castShadow = true;

      const cap = new THREE.Mesh(capGeo, colonyCapMat);
      cap.position.y = h + 0.04;
      cap.scale.set(1.15, 0.72, 1.15);
      branch.add(stalk, cap);
      g.add(branch);
    }

    group.add(g);
    return g;
  };

  const colonyHero = buildSporeColony(-0.15, -1.95, 7, 1.15);
  const colonySpots: Array<[number, number, number, number]> = [
    [-4.3, -4.4, 5, 1.0],
    [-4.0, -0.4, 6, 1.05],
    [0.55, 0.45, 5, 0.95],
    [3.35, -2.1, 6, 1.1],
    [3.45, -5.8, 5, 1.0],
    [3.2, 0.5, 5, 0.95],
    [-2.4, -4.1, 4, 0.85],
    [-1.7, -6.9, 5, 0.9],
    [-3.7, 1.2, 6, 1.05],
  ];
  for (const [cx, cz, n, sc] of colonySpots) {
    buildSporeColony(cx, cz, n, sc);
  }

  // Register 5 interactive absorbable specimens so Little Cup's mouth/tongue & trait system work seamlessly
  const specimenSpecs: Array<{
    id: string;
    name: string;
    category: AbsorbableSpecimen['category'];
    meshGroup: THREE.Group;
    radius: number;
    hintText: string;
  }> = [
    {
      id: 'proto_protein_channel',
      name: 'Transmembrane Transport Protein',
      category: 'mineral',
      meshGroup: proteinA,
      radius: 1.55,
      hintText: 'Absorb structural protein subunits to toughen Little Cup’s membrane.',
    },
    {
      id: 'proto_dividing_cell',
      name: 'Dividing Proto-Cell',
      category: 'organic',
      meshGroup: cellA,
      radius: 1.5,
      hintText: 'Absorb cellular lipids to boost vitality and organic regeneration.',
    },
    {
      id: 'proto_capsid_virus',
      name: 'Glycoprotein Capsid Virus',
      category: 'bioluminescent',
      meshGroup: virusA,
      radius: 1.55,
      hintText: 'Absorb viral luminescence for bioluminescent membrane glow.',
    },
    {
      id: 'proto_dna_ribosome',
      name: 'Ribosome & Coiled DNA Complex',
      category: 'flexible',
      meshGroup: dnaA,
      radius: 1.5,
      hintText: 'Absorb nucleic filaments for heightened agility and jump burst.',
    },
    {
      id: 'proto_spore_colony',
      name: 'Vascular Spore Colony',
      category: 'water',
      meshGroup: colonyHero,
      radius: 1.5,
      hintText: 'Absorb moist membrane polyps for faster aquatic glide in the cyan pool.',
    },
  ];

  const ringGeo = new THREE.RingGeometry(0.48, 0.58, 28);
  ringGeo.rotateX(-Math.PI / 2);
  disposables.push(ringGeo);

  const rings: THREE.Mesh[] = [];
  for (const spec of specimenSpecs) {
    const alreadyAbsorbed = absorbedIds.includes(spec.id);
    if (alreadyAbsorbed) {
      spec.meshGroup.visible = false;
    }
    const accentHex =
      spec.category === 'mineral'
        ? 0xf4c37a
        : spec.category === 'organic'
        ? 0xa4df88
        : spec.category === 'bioluminescent'
        ? 0x62f2df
        : spec.category === 'flexible'
        ? 0xe89ec4
        : 0x74d8ef;
    const ringMat = new THREE.MeshBasicMaterial({
      color: accentHex,
      transparent: true,
      opacity: alreadyAbsorbed ? 0 : 0.48,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    disposables.push(ringMat);
    const ring = new THREE.Mesh(ringGeo, ringMat);
    const gx = spec.meshGroup.position.x;
    const gz = spec.meshGroup.position.z;
    ring.position.set(gx, getGroundHeight(gx, gz) + 0.03, gz);
    ring.visible = !alreadyAbsorbed;
    group.add(ring);
    rings.push(ring);

    specimens.push({
      id: spec.id,
      name: spec.name,
      category: spec.category,
      zone: 'Central-West Raised Chamber',
      position: spec.meshGroup.position.clone(),
      radius: spec.radius,
      meshGroup: spec.meshGroup,
      indicatorRing: ring,
      baseScale: 1,
      absorbed: alreadyAbsorbed,
      dissolveProgress: alreadyAbsorbed ? 1 : 0,
      hintText: spec.hintText,
    });
  }

  return {
    group,
    colliders,
    specimens,
    update: (dt: number, elapsed: number) => {
      for (const a of actors) {
        a.obj.position.y = a.baseY + Math.sin(elapsed * a.bobFreq + a.obj.position.x) * a.bobAmp;
        a.obj.rotation.y += dt * a.spinSpeed;
      }
      for (let i = 0; i < specimens.length; i++) {
        const s = specimens[i];
        const ring = rings[i];
        if (s.absorbed) {
          ring.visible = false;
          continue;
        }
        ring.visible = true;
        const pulse = 1 + Math.sin(elapsed * 2.6 + i) * 0.08;
        ring.scale.setScalar(pulse * (1 - s.dissolveProgress));
        if (s.dissolveProgress > 0) {
          const shrink = Math.max(0.05, 1 - s.dissolveProgress);
          s.meshGroup.scale.setScalar(s.baseScale * shrink);
        }
      }
    },
    dispose: () => {
      for (const item of disposables) item.dispose();
    },
  };
}
