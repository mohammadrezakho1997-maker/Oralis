import * as THREE from 'three';
import { MaterialLibrary } from '../materials';
import { LIVING_CELL_WATER_LEVEL, livingCellHeightAt, LivingCellTerrainBundle } from './terrain';
import {
  LivingCellSpecimen,
  PressurePlate,
  PushableBlock,
  RewriteableObject,
  RewriteState,
  WallbreakTarget,
} from './types';

interface DividingOrganismVisual {
  group: THREE.Group;
  cellLeft: THREE.Mesh;
  cellRight: THREE.Mesh;
  membraneBridge: THREE.Mesh;
}

interface AmbientMicrobe {
  group: THREE.Group;
  homeX: number;
  homeZ: number;
  rx: number;
  rz: number;
  speed: number;
  phase: number;
  inWater: boolean;
}

interface ReactiveTendril {
  group: THREE.Group;
  x: number;
  z: number;
  bendX: number;
  bendZ: number;
}

export interface LivingCellBiologyBundle {
  group: THREE.Group;
  specimens: LivingCellSpecimen[];
  pushBlocks: PushableBlock[];
  pressurePlates: PressurePlate[];
  rewriteables: RewriteableObject[];
  wallbreakTargets: WallbreakTarget[];
  channelDoorOpen: () => boolean;
  update: (dt: number, elapsed: number, playerPos: THREE.Vector3) => void;
  dispose: () => void;
}

export function buildLivingCellBiology(
  terrain: LivingCellTerrainBundle,
  materials: MaterialLibrary,
  isSoftwareGl: boolean,
  collectedIds: string[],
  savedRewrites: Record<string, RewriteState>,
  brokenWalls: string[]
): LivingCellBiologyBundle {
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

  const specimens: LivingCellSpecimen[] = [];
  const pushBlocks: PushableBlock[] = [];
  const pressurePlates: PressurePlate[] = [];
  const rewriteables: RewriteableObject[] = [];
  const wallbreakTargets: WallbreakTarget[] = [];
  const microbes: AmbientMicrobe[] = [];
  const reactiveTendrils: ReactiveTendril[] = [];

  // Shared PBR biological materials
  const podBaseMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color('#b89a67'),
      roughness: 0.52,
      metalness: 0.04,
    })
  );
  const podRimMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: new THREE.Color('#6fb8a4'),
      emissive: new THREE.Color('#195954'),
      emissiveIntensity: 0.45,
      roughness: 0.25,
      clearcoat: 0.7,
    })
  );
  const geodesicMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: new THREE.Color('#5be0ea'),
      emissive: new THREE.Color('#167285'),
      emissiveIntensity: 0.52,
      roughness: 0.16,
      clearcoat: 0.9,
      transparent: true,
      opacity: 0.72,
      side: THREE.DoubleSide,
    })
  );
  const geodesicStrutMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color('#a4f4fa'),
      roughness: 0.35,
      wireframe: true,
      transparent: true,
      opacity: 0.55,
    })
  );

  // =========================================================================
  // 1. MULTI-PART BIOLOGICAL LANDMARKS (Geodesic Domes, Pod Towers, Nucleus, DNA, Ribosomes)
  // =========================================================================

  // A. Geodesic Cyan Domes (matching reference image: Area B, Bottom Alcove, Area D Ribosome)
  const buildGeodesicDome = (x: number, z: number, radius: number, addCollider = true) => {
    const g = new THREE.Group();
    const y = livingCellHeightAt(x, z) - 0.35;
    g.position.set(x, y, z);

    const shellGeo = trackGeo(new THREE.IcosahedronGeometry(radius, 1));
    const shell = new THREE.Mesh(shellGeo, geodesicMat);
    shell.scale.set(1, 0.78, 1);
    shell.renderOrder = 3;
    g.add(shell);

    const strut = new THREE.Mesh(shellGeo, geodesicStrutMat);
    strut.scale.set(1.01, 0.79, 1.01);
    g.add(strut);

    const baseRing = new THREE.Mesh(
      trackGeo(new THREE.TorusGeometry(radius * 0.96, 0.28, 10, 28)),
      podBaseMat
    );
    baseRing.rotation.x = Math.PI / 2;
    baseRing.position.y = 0.28;
    g.add(baseRing);

    group.add(g);
    if (addCollider) {
      terrain.circleObstacles.push({
        id: `geo_dome_${x}_${z}`,
        x,
        z,
        radius: radius * 0.88,
        bottomY: y - 1,
        topY: y + radius * 0.78,
        active: true,
      });
    }
  };

  buildGeodesicDome(-2, 10, 4.4); // Area B Central-Lower Geodesic Dome
  buildGeodesicDome(14, 50, 3.8); // Bottom Alcove Geodesic Dome
  buildGeodesicDome(-15, -34, 5.2); // Area D Ribosome Geodesic Complex

  // B. Symbiont Pod Towers (layered oval stone/chitin pods with glowing cyan core windows)
  const buildSymbiontPodTower = (x: number, z: number, scale: number) => {
    const g = new THREE.Group();
    const y = livingCellHeightAt(x, z) - 0.15;
    g.position.set(x, y, z);

    const tier1 = new THREE.Mesh(
      trackGeo(new THREE.SphereGeometry(1.15 * scale, 18, 14)),
      podBaseMat
    );
    tier1.scale.set(1.05, 0.82, 1.05);
    tier1.position.y = 0.72 * scale;
    tier1.castShadow = !isSoftwareGl;
    tier1.receiveShadow = true;
    g.add(tier1);

    const tier2 = new THREE.Mesh(
      trackGeo(new THREE.SphereGeometry(0.76 * scale, 16, 12)),
      podBaseMat
    );
    tier2.scale.set(1.0, 0.88, 1.0);
    tier2.position.y = 1.65 * scale;
    tier2.castShadow = !isSoftwareGl;
    g.add(tier2);

    const crown = new THREE.Mesh(
      trackGeo(new THREE.SphereGeometry(0.42 * scale, 14, 10)),
      podRimMat
    );
    crown.position.y = 2.38 * scale;
    g.add(crown);

    const portal = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.32 * scale, 0.36 * scale, 0.16 * scale, 16)),
      podRimMat
    );
    portal.rotation.x = Math.PI / 2;
    portal.position.set(0, 0.75 * scale, 1.05 * scale);
    g.add(portal);

    group.add(g);
    terrain.circleObstacles.push({
      id: `pod_${x}_${z}`,
      x,
      z,
      radius: 1.08 * scale,
      bottomY: y - 0.5,
      topY: y + 2.8 * scale,
      active: true,
    });
  };

  buildSymbiontPodTower(-34, -4, 1.35); // West Raised Island Tower
  buildSymbiontPodTower(-10, 28, 1.15); // Area B Lower-Left Pod
  buildSymbiontPodTower(4, 29, 1.2); // Area B Lower-Mid Pod
  buildSymbiontPodTower(-2, 20, 1.3); // Area B Central Pod
  buildSymbiontPodTower(29, 43, 1.05); // Bottom-Right Pod Alcove

  // C. Area D Giant Translucent Nucleus & Rotating 3D DNA Double Helix + Ribosomes!
  const nucleusCenter = new THREE.Vector3(8, livingCellHeightAt(8, -36), -36);
  const nucleusGroup = new THREE.Group();
  nucleusGroup.position.copy(nucleusCenter);

  const nucleusOuterMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: new THREE.Color('#6fe8f2'),
      emissive: new THREE.Color('#134d5e'),
      emissiveIntensity: 0.45,
      roughness: 0.14,
      clearcoat: 1.0,
      iridescence: 0.65,
      transparent: true,
      opacity: 0.34,
      side: THREE.DoubleSide,
      depthWrite: false,
    })
  );
  // Openable nuclear dome with equatorial nuclear pore portals (South & West open!)
  const nucShell = new THREE.Mesh(
    trackGeo(new THREE.SphereGeometry(8.6, 28, 18, 0, Math.PI * 2, 0, Math.PI * 0.48)),
    nucleusOuterMat
  );
  nucShell.position.y = 2.4;
  nucShell.renderOrder = 4;
  nucleusGroup.add(nucShell);

  // Nuclear envelope ring pillars (leaving spacious open archways for Little Cup to walk inside)
  const poreMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: new THREE.Color('#4aa8b8'),
      roughness: 0.32,
      clearcoat: 0.65,
    })
  );
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + 0.38;
    const px = Math.cos(a) * 8.2;
    const pz = Math.sin(a) * 8.2;
    const pillar = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.65, 0.9, 3.2, 10)), poreMat);
    pillar.position.set(px, 1.4, pz);
    nucleusGroup.add(pillar);
    terrain.circleObstacles.push({
      id: `nuc_pillar_${i}`,
      x: nucleusCenter.x + px,
      z: nucleusCenter.z + pz,
      radius: 0.85,
      bottomY: nucleusCenter.y - 0.5,
      topY: nucleusCenter.y + 4.5,
      active: true,
    });
  }

  // Towering Rotating 3D DNA Double Helix inside the Nucleus
  const dnaGroup = new THREE.Group();
  dnaGroup.position.set(0, 1.1, 0);
  const strandAMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: new THREE.Color('#66f2e8'),
      emissive: new THREE.Color('#209ca3'),
      emissiveIntensity: 0.9,
      roughness: 0.2,
      clearcoat: 0.85,
    })
  );
  const strandBMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: new THREE.Color('#f082d4'),
      emissive: new THREE.Color('#9e2984'),
      emissiveIntensity: 0.85,
      roughness: 0.2,
      clearcoat: 0.85,
    })
  );
  const rungMatA = trackMat(new THREE.MeshStandardMaterial({ color: '#ffe07d', emissive: '#8f6b18', emissiveIntensity: 0.6 }));
  const rungMatB = trackMat(new THREE.MeshStandardMaterial({ color: '#7dffab', emissive: '#1e8042', emissiveIntensity: 0.6 }));

  const ptsA: THREE.Vector3[] = [];
  const ptsB: THREE.Vector3[] = [];
  const helixHeight = 7.4;
  const helixRadius = 1.45;
  const turns = 2.6;
  const steps = 42;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const ang = t * Math.PI * 2 * turns;
    const y = t * helixHeight;
    ptsA.push(new THREE.Vector3(Math.cos(ang) * helixRadius, y, Math.sin(ang) * helixRadius));
    ptsB.push(new THREE.Vector3(Math.cos(ang + Math.PI) * helixRadius, y, Math.sin(ang + Math.PI) * helixRadius));
  }
  const curveA = new THREE.CatmullRomCurve3(ptsA);
  const curveB = new THREE.CatmullRomCurve3(ptsB);
  dnaGroup.add(new THREE.Mesh(trackGeo(new THREE.TubeGeometry(curveA, 48, 0.14, 8, false)), strandAMat));
  dnaGroup.add(new THREE.Mesh(trackGeo(new THREE.TubeGeometry(curveB, 48, 0.14, 8, false)), strandBMat));

  const rungGeo = trackGeo(new THREE.CylinderGeometry(0.065, 0.065, helixRadius * 1.95, 8));
  rungGeo.rotateZ(Math.PI / 2);
  for (let i = 2; i < steps; i += 3) {
    const t = i / steps;
    const ang = t * Math.PI * 2 * turns;
    const rung = new THREE.Mesh(rungGeo, i % 2 === 0 ? rungMatA : rungMatB);
    rung.position.y = t * helixHeight;
    rung.rotation.y = -ang;
    dnaGroup.add(rung);
  }
  nucleusGroup.add(dnaGroup);

  const nucLight = new THREE.PointLight(0x52f2ea, isSoftwareGl ? 3.0 : 5.5, 22, 1.5);
  nucLight.position.set(0, 4.5, 0);
  nucleusGroup.add(nucLight);
  group.add(nucleusGroup);

  // Ribosome Clusters surrounding the Ribosome Geodesic Dome (-15, -34)
  const riboLargeMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: new THREE.Color('#74b8d4'),
      roughness: 0.35,
      clearcoat: 0.55,
    })
  );
  const riboSmallMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: new THREE.Color('#d49ae6'),
      roughness: 0.32,
      clearcoat: 0.65,
    })
  );
  const riboCoords: Array<[number, number, number]> = [
    [-19, -28, 0.95],
    [-10, -29, 0.85],
    [-12, -39, 1.05],
  ];
  for (const [rx, rz, sc] of riboCoords) {
    const rg = new THREE.Group();
    rg.position.set(rx, livingCellHeightAt(rx, rz), rz);
    const largeSub = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.78 * sc, 16, 12)), riboLargeMat);
    largeSub.scale.set(1.2, 0.85, 1.0);
    largeSub.position.y = 0.55 * sc;
    rg.add(largeSub);
    const smallSub = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.55 * sc, 14, 10)), riboSmallMat);
    smallSub.scale.set(1.1, 0.72, 0.95);
    smallSub.position.set(0.1 * sc, 1.22 * sc, 0);
    rg.add(smallSub);
    group.add(rg);
  }

  // D. Magenta Flora Enclave Lights & Glowing Crystals (Area C Upper-Right at 27, -18)
  const magentaMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: new THREE.Color('#f064c9'),
      emissive: new THREE.Color('#b0218e'),
      emissiveIntensity: 1.25,
      roughness: 0.2,
      clearcoat: 0.85,
    })
  );
  const magPositions: Array<[number, number, number]> = [
    [25, -16, 1.0],
    [28.5, -19, 1.25],
    [26, -21, 0.9],
    [30, -15, 0.85],
  ];
  for (const [mx, mz, sc] of magPositions) {
    const fg = new THREE.Group();
    fg.position.set(mx, livingCellHeightAt(mx, mz), mz);
    for (let k = 0; k < 4; k++) {
      const a = (k / 4) * Math.PI * 2;
      const petal = new THREE.Mesh(
        trackGeo(new THREE.ConeGeometry(0.28 * sc, 1.25 * sc, 7)),
        magentaMat
      );
      petal.position.set(Math.cos(a) * 0.35 * sc, 0.58 * sc, Math.sin(a) * 0.35 * sc);
      petal.rotation.set(Math.sin(a) * 0.35, 0, -Math.cos(a) * 0.35);
      fg.add(petal);
    }
    group.add(fg);
  }
  const magLight = new THREE.PointLight(0xf05cd0, 4.5, 16, 1.5);
  magLight.position.set(27, livingCellHeightAt(27, -18) + 2.4, -18);
  group.add(magLight);

  // E. Area E Underwater Arches inside West & East Cyan Pools
  const buildUnderwaterArch = (cx: number, cz: number, rotY: number) => {
    const archCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-2.6, -2.9, 0),
      new THREE.Vector3(-1.4, -1.0, 0),
      new THREE.Vector3(0, -0.75, 0),
      new THREE.Vector3(1.4, -1.0, 0),
      new THREE.Vector3(2.6, -2.9, 0),
    ]);
    const aGeo = trackGeo(new THREE.TubeGeometry(archCurve, 22, 0.42, 10, false));
    const aMesh = new THREE.Mesh(aGeo, podRimMat);
    aMesh.position.set(cx, 0, cz);
    aMesh.rotation.y = rotY;
    group.add(aMesh);
  };
  buildUnderwaterArch(-35, 11, 0.34);
  buildUnderwaterArch(42, 7, -0.14);

  // =========================================================================
  // 2. SPECIAL STORY ORGANISMS & COLLECTIBLES (Abilities 01–04 + Finale)
  // =========================================================================
  const ringGeo = trackGeo(new THREE.RingGeometry(0.82, 1.0, 32));
  ringGeo.rotateX(-Math.PI / 2);

  const registerSpecimen = (
    cfg: Omit<LivingCellSpecimen, 'collected' | 'dissolveProgress' | 'mesh' | 'indicatorRing' | 'position'> & {
      x: number;
      z: number;
      yOffset?: number;
    },
    mesh: THREE.Group
  ) => {
    const y = livingCellHeightAt(cfg.x, cfg.z) + (cfg.yOffset ?? 0);
    const collected = collectedIds.includes(cfg.id);
    mesh.position.set(cfg.x, y, cfg.z);
    if (cfg.kind !== 'dna_helix' && cfg.kind !== 'ribosome') {
      mesh.visible = !collected;
    }

    const rMat = trackMat(
      new THREE.MeshBasicMaterial({
        color: new THREE.Color(cfg.accentColor),
        transparent: true,
        opacity: 0.45,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    const ring = new THREE.Mesh(ringGeo, rMat);
    ring.position.set(0, 0.12, 0);
    mesh.add(ring);
    group.add(mesh);

    specimens.push({
      ...cfg,
      position: new THREE.Vector3(cfg.x, y, cfg.z),
      collected,
      dissolveProgress: collected ? 1 : 0,
      mesh,
      indicatorRing: ring,
    });
  };

  // Area A Starter Spore (teaches Absorption cleanly through play)
  {
    const g = new THREE.Group();
    const sMat = trackMat(
      new THREE.MeshPhysicalMaterial({
        color: '#9ee897',
        emissive: '#3e8a38',
        emissiveIntensity: 0.85,
        roughness: 0.25,
        clearcoat: 0.8,
      })
    );
    const core = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.32, 16, 12)), sMat);
    core.position.y = 0.38;
    g.add(core);
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      const bud = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.13, 10, 8)), sMat);
      bud.position.set(Math.cos(a) * 0.34, 0.45 + (i % 2) * 0.14, Math.sin(a) * 0.34);
      g.add(bud);
    }
    registerSpecimen(
      {
        id: 'lc_area_a_spore',
        name: 'Arrival Bio-Spore',
        areaId: 'area_a',
        kind: 'spore',
        x: -17,
        z: 30,
        radius: 0.75,
        hintText: 'Glowing biological spore — approach and tap Absorb.',
        accentColor: '#9ee897',
      },
      g
    );
  }

  // Area B Dividing Organism Colony -> Unlocks ABILITY 01: REPLICATION
  let dividingOrganismVisual: DividingOrganismVisual | null = null;
  {
    const g = new THREE.Group();
    const divMat = trackMat(
      new THREE.MeshPhysicalMaterial({
        color: '#86e39b',
        emissive: '#2f964e',
        emissiveIntensity: 0.9,
        roughness: 0.2,
        clearcoat: 0.9,
        iridescence: 0.45,
      })
    );
    const cellLeft = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.38, 18, 14)), divMat);
    cellLeft.position.set(-0.22, 0.46, 0);
    g.add(cellLeft);
    const cellRight = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.38, 18, 14)), divMat);
    cellRight.position.set(0.22, 0.46, 0);
    g.add(cellRight);
    const bridge = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.16, 0.16, 0.65, 10)), divMat);
    bridge.rotation.z = Math.PI / 2;
    bridge.position.set(0, 0.46, 0);
    g.add(bridge);
    const pLight = new THREE.PointLight(0x86e39b, 2.8, 9, 1.7);
    pLight.position.y = 0.7;
    g.add(pLight);

    dividingOrganismVisual = { group: g, cellLeft, cellRight, membraneBridge: bridge };
    registerSpecimen(
      {
        id: 'lc_unlock_replication',
        name: 'Dividing Symbiont Organism',
        areaId: 'area_b',
        kind: 'dividing_colony',
        grantsAbility: 'replication',
        x: 2,
        z: 22,
        radius: 0.95,
        hintText: 'Mitosis symbiont actively dividing — Absorb to unlock Replication.',
        accentColor: '#86e39b',
      },
      g
    );
  }

  // Area C Viral Particle Vector -> Unlocks ABILITY 02: VIRAL REWRITE
  const viralMeshGroup = new THREE.Group();
  {
    const capsidMat = trackMat(
      new THREE.MeshPhysicalMaterial({
        color: '#e67ad4',
        emissive: '#94247f',
        emissiveIntensity: 0.95,
        roughness: 0.18,
        clearcoat: 0.9,
        iridescence: 0.6,
      })
    );
    const spikeMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: '#ffacee',
        emissive: '#b53c9f',
        emissiveIntensity: 0.65,
        roughness: 0.25,
      })
    );
    const capsid = new THREE.Mesh(trackGeo(new THREE.IcosahedronGeometry(0.42, 0)), capsidMat);
    capsid.position.y = 0.62;
    viralMeshGroup.add(capsid);

    // Radiating glycoprotein viral spikes
    const dirs = [
      [1, 0, 0],
      [-1, 0, 0],
      [0, 1, 0],
      [0, -1, 0],
      [0, 0, 1],
      [0, 0, -1],
      [0.7, 0.7, 0],
      [-0.7, 0.7, 0],
      [0, 0.7, 0.7],
      [0, 0.7, -0.7],
    ];
    for (const [dx, dy, dz] of dirs) {
      const stalk = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.035, 0.055, 0.34, 6)), spikeMat);
      stalk.position.set(dx * 0.48, 0.62 + dy * 0.48, dz * 0.48);
      stalk.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(dx, dy, dz).normalize());
      viralMeshGroup.add(stalk);
      const knob = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.08, 8, 8)), spikeMat);
      knob.position.set(dx * 0.65, 0.62 + dy * 0.65, dz * 0.65);
      viralMeshGroup.add(knob);
    }
    const vLight = new THREE.PointLight(0xe67ad4, 3.0, 10, 1.6);
    vLight.position.y = 0.7;
    viralMeshGroup.add(vLight);

    registerSpecimen(
      {
        id: 'lc_unlock_viral_rewrite',
        name: 'Spiked Viral Capsid Vector',
        areaId: 'area_c',
        kind: 'viral_vector',
        grantsAbility: 'viral_rewrite',
        x: -7,
        z: -4,
        radius: 0.95,
        hintText: 'Protein-spiked viral vector — Absorb to unlock Viral Rewrite.',
        accentColor: '#e67ad4',
      },
      viralMeshGroup
    );
  }

  // Area D DNA Helix & Ribosome Inspection -> Unlocks ABILITY 03: MORPHOGENESIS
  {
    const dnaNode = new THREE.Group();
    const orb = new THREE.Mesh(
      trackGeo(new THREE.OctahedronGeometry(0.42, 0)),
      trackMat(
        new THREE.MeshPhysicalMaterial({
          color: '#6ce3ef',
          emissive: '#1e8ea3',
          emissiveIntensity: 1.0,
          roughness: 0.15,
          clearcoat: 1.0,
        })
      )
    );
    orb.position.y = 0.55;
    dnaNode.add(orb);
    registerSpecimen(
      {
        id: 'lc_inspect_dna',
        name: 'DNA Double Helix Core',
        areaId: 'area_d',
        kind: 'dna_helix',
        grantsAbility: 'morphogenesis',
        x: 8,
        z: -36,
        radius: 1.4,
        hintText: 'Living 3D DNA sequence — Absorb genetic blueprint to decode Morphogenesis.',
        accentColor: '#6ce3ef',
      },
      dnaNode
    );

    const riboNode = new THREE.Group();
    const rOrb = new THREE.Mesh(
      trackGeo(new THREE.SphereGeometry(0.35, 14, 12)),
      riboSmallMat
    );
    rOrb.position.y = 0.45;
    riboNode.add(rOrb);
    registerSpecimen(
      {
        id: 'lc_inspect_ribosome',
        name: 'Ribosome Translation Unit',
        areaId: 'area_d',
        kind: 'ribosome',
        grantsAbility: 'morphogenesis',
        x: -11,
        z: -30,
        radius: 1.2,
        hintText: 'Ribosome complex — Absorb translation enzyme to empower Morphogenesis.',
        accentColor: '#d49ae6',
      },
      riboNode
    );
  }

  // Area E/F Wall-Degrading Enzyme Microbe -> Unlocks ABILITY 04: WALLBREAK
  {
    const enzGroup = new THREE.Group();
    const enzMat = trackMat(
      new THREE.MeshPhysicalMaterial({
        color: '#f2b166',
        emissive: '#a65c12',
        emissiveIntensity: 1.0,
        roughness: 0.2,
        clearcoat: 0.85,
      })
    );
    const body = new THREE.Mesh(trackGeo(new THREE.DodecahedronGeometry(0.42, 0)), enzMat);
    body.position.y = 0.52;
    enzGroup.add(body);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const fin = new THREE.Mesh(trackGeo(new THREE.ConeGeometry(0.1, 0.35, 6)), enzMat);
      fin.position.set(Math.cos(a) * 0.48, 0.52, Math.sin(a) * 0.48);
      fin.rotation.z = -Math.cos(a) * 1.1;
      fin.rotation.x = Math.sin(a) * 1.1;
      enzGroup.add(fin);
    }
    const eLight = new THREE.PointLight(0xf2b166, 3.2, 11, 1.6);
    eLight.position.y = 0.8;
    enzGroup.add(eLight);

    registerSpecimen(
      {
        id: 'lc_unlock_wallbreak',
        name: 'Lytic Enzyme Microorganism',
        areaId: 'area_e_east',
        kind: 'enzyme_microbe',
        grantsAbility: 'wallbreak',
        x: 42,
        z: -12,
        radius: 0.95,
        hintText: 'Cell-wall degrading enzyme microbe — Absorb to unlock Wallbreak.',
        accentColor: '#f2b166',
      },
      enzGroup
    );
  }

  // Submerged Hidden Collectibles in West & East Cyan Pools + Interior Pool
  const submergedLocations: Array<{ id: string; name: string; areaId: LivingCellSpecimen['areaId']; x: number; z: number }> = [
    { id: 'lc_sub_west', name: 'Submerged West Bio-Shard', areaId: 'area_e_west', x: -35, z: 11 },
    { id: 'lc_sub_east', name: 'Submerged East Enzyme Pearl', areaId: 'area_e_east', x: 42, z: 7 },
    { id: 'lc_sub_interior', name: 'Sunken Vacuole Crystal', areaId: 'area_d', x: -10, z: -21 },
  ];
  const shardMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: '#5cf5ff',
      emissive: '#118ea6',
      emissiveIntensity: 1.2,
      roughness: 0.1,
      clearcoat: 1.0,
    })
  );
  for (const sub of submergedLocations) {
    const sg = new THREE.Group();
    const crystal = new THREE.Mesh(trackGeo(new THREE.OctahedronGeometry(0.36, 0)), shardMat);
    crystal.position.y = 0.45;
    sg.add(crystal);
    registerSpecimen(
      {
        id: sub.id,
        name: sub.name,
        areaId: sub.areaId,
        kind: 'submerged_shard',
        x: sub.x,
        z: sub.z,
        yOffset: 0.25,
        radius: 1.05,
        hintText: 'Submerged biological shard — dive underwater and tap Absorb.',
        accentColor: '#5cf5ff',
      },
      sg
    );
  }

  // Area F Growth Chamber Finale — MITOSIS NUTRIENT CORE at (45, -47)
  const mitosisCoreGroup = new THREE.Group();
  {
    const coreMat = trackMat(
      new THREE.MeshPhysicalMaterial({
        color: '#ffe0a3',
        emissive: '#f287d4',
        emissiveIntensity: 1.25,
        roughness: 0.15,
        clearcoat: 1.0,
        iridescence: 0.85,
      })
    );
    const orb = new THREE.Mesh(trackGeo(new THREE.IcosahedronGeometry(0.75, 1)), coreMat);
    orb.position.y = 1.15;
    mitosisCoreGroup.add(orb);
    const halo = new THREE.Mesh(
      trackGeo(new THREE.TorusGeometry(1.2, 0.08, 10, 32)),
      strandAMat
    );
    halo.position.y = 1.15;
    halo.rotation.x = 0.6;
    mitosisCoreGroup.add(halo);
    const gLight = new THREE.PointLight(0xffb8ec, 4.8, 18, 1.5);
    gLight.position.y = 1.5;
    mitosisCoreGroup.add(gLight);

    registerSpecimen(
      {
        id: 'lc_growth_chamber_core',
        name: 'Growth Chamber Mitosis Core',
        areaId: 'area_f',
        kind: 'mitosis_core',
        x: 45,
        z: -47,
        radius: 1.45,
        hintText: 'Heart of the Growth Chamber — Absorb to complete Stage 0 Evolution!',
        accentColor: '#ffb8ec',
      },
      mitosisCoreGroup
    );
  }

  // =========================================================================
  // 3. PUSHABLE BIO-BOULDERS & PEBBLES (Light in Area A; Heavy needs Strong Form)
  // =========================================================================
  const lightRockMat = trackMat(
    new THREE.MeshStandardMaterial({ color: '#9ab07c', roughness: 0.65 })
  );
  const heavyRockMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: '#c97855',
      emissive: '#471a08',
      emissiveIntensity: 0.35,
      roughness: 0.45,
      clearcoat: 0.4,
    })
  );
  const addPushBlock = (
    id: string,
    name: string,
    mass: 'light' | 'heavy',
    x: number,
    z: number,
    radius: number,
    height: number
  ) => {
    const g = new THREE.Group();
    const y = livingCellHeightAt(x, z);
    g.position.set(x, y, z);
    const main = new THREE.Mesh(
      trackGeo(new THREE.DodecahedronGeometry(radius, 0)),
      mass === 'heavy' ? heavyRockMat : lightRockMat
    );
    main.scale.set(1, height / (radius * 1.8), 1);
    main.position.y = height * 0.48;
    main.castShadow = !isSoftwareGl;
    main.receiveShadow = true;
    g.add(main);

    const indMat = trackMat(
      new THREE.MeshBasicMaterial({
        color: mass === 'heavy' ? '#f29559' : '#a8d98b',
        transparent: true,
        opacity: 0.45,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    const ind = new THREE.Mesh(ringGeo, indMat);
    ind.scale.setScalar(radius * 1.15);
    ind.position.y = 0.08;
    g.add(ind);

    group.add(g);
    pushBlocks.push({
      id,
      name,
      mass,
      position: new THREE.Vector3(x, y, z),
      homePosition: new THREE.Vector3(x, y, z),
      radius,
      height,
      velocity: new THREE.Vector3(),
      mesh: g,
      indicatorRing: ind,
    });
  };

  // Area A light interactive bio-pebble
  addPushBlock('blk_area_a_pebble', 'Bio-Matrix Pebble', 'light', -19, 27, 0.72, 1.1);
  // Area B light boulder pushable onto Pressure Plate
  addPushBlock('blk_area_b_stone', 'Symbiont Bio-Stone', 'light', 6, 20, 0.85, 1.25);
  // Area E East Heavy Organelle Boulder guarding shortcut to Enzyme Grotto (requires Strong Form!)
  addPushBlock('blk_heavy_enzyme_gate', 'Dense Organelle Boulder', 'heavy', 36, -6, 1.18, 1.85);
  // Area F Heavy Organelle Counterweight
  addPushBlock('blk_heavy_area_f', 'Heavy Chromatin Weight', 'heavy', 39, -30, 1.12, 1.75);

  // =========================================================================
  // 4. PRESSURE PLATES (Depressed by Player, Replication Clones, or Push Blocks)
  // =========================================================================
  const addPressurePlate = (id: string, groupTag: string, x: number, z: number) => {
    const g = new THREE.Group();
    const y = livingCellHeightAt(x, z);
    g.position.set(x, y + 0.04, z);

    const plateRimMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: '#2c3d46',
        roughness: 0.65,
        metalness: 0.08,
      })
    );
    const base = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(1.18, 1.32, 0.16, 20)),
      plateRimMat
    );
    g.add(base);

    const padMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: '#4ea37d',
        emissive: '#144d33',
        emissiveIntensity: 0.45,
        roughness: 0.35,
      })
    );
    const pad = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.95, 0.95, 0.18, 20)),
      padMat
    );
    pad.position.y = 0.09;
    g.add(pad);

    group.add(g);
    pressurePlates.push({
      id,
      groupTag,
      position: new THREE.Vector3(x, y, z),
      radius: 1.15,
      pressed: false,
      pressAmount: 0,
      mesh: g,
      ringMat: padMat,
    });
  };

  // Area B Dual Plates (can use player + 1 Replication Clone, or 2 Clones) -> lowers East Ridge barrier
  addPressurePlate('plate_b1', 'area_b_dual', 14, 15);
  addPressurePlate('plate_b2', 'area_b_dual', 18, 15);
  // Area F Dual Channel Plates -> energizes Membrane Transport Protein Channel!
  addPressurePlate('plate_f1', 'area_f_channel', 41, -31);
  addPressurePlate('plate_f2', 'area_f_channel', 47, -31);

  // =========================================================================
  // 5. VIRAL REWRITEABLE OBJECTS (Declared allowed states & physical responses)
  // =========================================================================
  const addRewriteable = (cfg: {
    id: string;
    name: string;
    kind: RewriteableObject['kind'];
    x: number;
    z: number;
    radius: number;
    allowedStates: [RewriteState, RewriteState];
    defaultState: RewriteState;
    description: string;
    build: (
      g: THREE.Group,
      initState: RewriteState
    ) => (next: RewriteState) => void;
  }) => {
    const initialState = savedRewrites[cfg.id] ?? cfg.defaultState;
    const g = new THREE.Group();
    const y = livingCellHeightAt(cfg.x, cfg.z);
    g.position.set(cfg.x, y, cfg.z);

    const rMat = trackMat(
      new THREE.MeshBasicMaterial({
        color: '#e67ad4',
        transparent: true,
        opacity: 0.55,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    const ring = new THREE.Mesh(ringGeo, rMat);
    ring.position.y = 0.1;
    ring.scale.setScalar(cfg.radius * 0.9);
    g.add(ring);

    const onStateChanged = cfg.build(g, initialState);
    onStateChanged(initialState);
    group.add(g);

    rewriteables.push({
      id: cfg.id,
      name: cfg.name,
      kind: cfg.kind,
      position: new THREE.Vector3(cfg.x, y, cfg.z),
      radius: cfg.radius,
      state: initialState,
      allowedStates: cfg.allowedStates,
      description: cfg.description,
      mesh: g,
      ringMesh: ring,
      onStateChanged,
    });
  };

  // RW1: Central Dividing Membrane Gate at (2, 2.5)
  addRewriteable({
    id: 'rw_central_membrane',
    name: 'Central Membrane Partition',
    kind: 'membrane_gate',
    x: 2,
    z: 2.5,
    radius: 2.2,
    allowedStates: ['dormant', 'active'],
    defaultState: 'dormant',
    description: 'Impermeable protein membrane. Viral Rewrite softens it into a passable gel.',
    build: (g) => {
      const gateMat = trackMat(
        new THREE.MeshPhysicalMaterial({
          color: '#b84b9e',
          emissive: '#591648',
          emissiveIntensity: 0.65,
          roughness: 0.22,
          clearcoat: 0.9,
          transparent: true,
          opacity: 0.88,
        })
      );
      const slab = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(7.6, 3.8, 1.3)), gateMat);
      slab.position.y = 1.9;
      g.add(slab);

      terrain.walls.push({
        id: 'wall_rw_central_membrane',
        x1: -2,
        z1: 2.5,
        x2: 6,
        z2: 2.5,
        thickness: 1.5,
        bottomY: livingCellHeightAt(2, 2.5) - 0.5,
        topY: livingCellHeightAt(2, 2.5) + 4.2,
        active: true,
      });

      return (next) => {
        const w = terrain.walls.find((x) => x.id === 'wall_rw_central_membrane');
        if (next === 'active') {
          if (w) w.active = false;
          slab.scale.set(1, 0.22, 1);
          slab.position.y = 0.42;
          gateMat.color.set('#5eead4');
          gateMat.emissive.set('#14695c');
          gateMat.opacity = 0.36;
        } else {
          if (w) w.active = true;
          slab.scale.set(1, 1, 1);
          slab.position.y = 1.9;
          gateMat.color.set('#b84b9e');
          gateMat.emissive.set('#591648');
          gateMat.opacity = 0.88;
        }
      };
    },
  });

  // RW2: Spongy Bio-Bridge over Interior Pool at (-10, -21)
  addRewriteable({
    id: 'rw_pool_bridge',
    name: 'Spongy Bio-Bridge',
    kind: 'bio_bridge',
    x: -10,
    z: -16.5,
    radius: 2.4,
    allowedStates: ['soft', 'rigid'],
    defaultState: 'soft',
    description: 'Limp intracellular filament. Viral Rewrite hardens it into a solid bridge.',
    build: (g) => {
      const brMat = trackMat(
        new THREE.MeshPhysicalMaterial({
          color: '#c978b8',
          roughness: 0.4,
          clearcoat: 0.5,
        })
      );
      const bridge = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(3.2, 0.6, 11.2)), brMat);
      // Positioned across pool from (-10, -16.5) to (-10, -26.5)
      bridge.position.set(0, 0.5, -4.5);
      g.add(bridge);

      terrain.platforms.push({
        id: 'plat_rw_pool_bridge',
        shape: 'box',
        x: -10,
        z: -21.0,
        topY: LIVING_CELL_WATER_LEVEL + 0.55,
        thickness: 0.6,
        halfW: 1.6,
        halfD: 5.6,
        active: false,
      });

      return (next) => {
        const plat = terrain.platforms.find((p) => p.id === 'plat_rw_pool_bridge');
        const yBase = livingCellHeightAt(-10, -16.5);
        if (next === 'rigid') {
          if (plat) plat.active = true;
          bridge.position.y = LIVING_CELL_WATER_LEVEL + 0.25 - yBase;
          bridge.scale.set(1, 1, 1);
          brMat.color.set('#7be399');
        } else {
          if (plat) plat.active = false;
          bridge.position.y = -1.6 - yBase;
          bridge.scale.set(0.65, 0.45, 0.9);
          brMat.color.set('#c978b8');
        }
      };
    },
  });

  // RW3: Elastic Mucus Bounce Cushion at (-8, 11)
  addRewriteable({
    id: 'rw_bounce_cushion',
    name: 'Elastic Mucus Cushion',
    kind: 'elastic_cushion',
    x: -8,
    z: 11,
    radius: 2.0,
    allowedStates: ['dormant', 'flexible'],
    defaultState: 'dormant',
    description: 'Dormant mucus pad. Viral Rewrite energizes its elasticity for high leaps.',
    build: (g) => {
      const padMat = trackMat(
        new THREE.MeshPhysicalMaterial({
          color: '#a86f9e',
          emissive: '#3d1937',
          emissiveIntensity: 0.4,
          roughness: 0.25,
          clearcoat: 0.85,
        })
      );
      const cushion = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(1.5, 1.75, 0.72, 20)), padMat);
      cushion.position.y = 0.36;
      g.add(cushion);

      const y = livingCellHeightAt(-8, 11);
      terrain.platforms.push({
        id: 'plat_rw_bounce',
        shape: 'circle',
        x: -8,
        z: 11,
        topY: y + 0.72,
        thickness: 0.72,
        radius: 1.6,
        bounceImpulse: 0,
        active: true,
      });

      return (next) => {
        const plat = terrain.platforms.find((p) => p.id === 'plat_rw_bounce');
        if (next === 'flexible') {
          if (plat) plat.bounceImpulse = 13.8;
          cushion.scale.set(1.12, 1.35, 1.12);
          padMat.color.set('#f285e2');
          padMat.emissive.set('#8f2180');
          padMat.emissiveIntensity = 0.95;
        } else {
          if (plat) plat.bounceImpulse = 0;
          cushion.scale.set(1, 0.85, 1);
          padMat.color.set('#a86f9e');
          padMat.emissive.set('#3d1937');
          padMat.emissiveIntensity = 0.4;
        }
      };
    },
  });

  // RW4: Transport Channel Activator Pump at (37, -31) in Area F
  addRewriteable({
    id: 'rw_channel_pump',
    name: 'Transport Channel Activator',
    kind: 'channel_pump',
    x: 37,
    z: -31,
    radius: 2.0,
    allowedStates: ['dormant', 'active'],
    defaultState: 'dormant',
    description: 'Dormant transmembrane pump. Rewrite it to power the Cell Membrane Channel.',
    build: (g) => {
      const pumpMat = trackMat(
        new THREE.MeshPhysicalMaterial({
          color: '#886599',
          emissive: '#331942',
          emissiveIntensity: 0.4,
          roughness: 0.3,
          clearcoat: 0.8,
        })
      );
      const base = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.9, 1.1, 1.2, 14)), pumpMat);
      base.position.y = 0.6;
      g.add(base);
      const rotor = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(0.75, 0.16, 8, 18)), strandAMat);
      rotor.position.y = 1.45;
      g.add(rotor);

      return (next) => {
        if (next === 'active') {
          pumpMat.color.set('#66f2e8');
          pumpMat.emissive.set('#1f9e95');
          pumpMat.emissiveIntensity = 1.0;
          rotor.scale.setScalar(1.22);
        } else {
          pumpMat.color.set('#886599');
          pumpMat.emissive.set('#331942');
          pumpMat.emissiveIntensity = 0.4;
          rotor.scale.setScalar(0.92);
        }
      };
    },
  });

  // =========================================================================
  // 6. AREA F — DISTINCT CELL WALL (WALLBREAK) + CELL MEMBRANE TRANSPORT CHANNEL
  // =========================================================================

  // Solid Cell Wall Rampart segments along z = -24 (x = 29..36.5 and 42..52)
  const cellWallMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color('#7a6c45'),
      roughness: 0.82,
      metalness: 0.06,
    })
  );
  const addCellWallRampart = (id: string, x1: number, z1: number, x2: number, z2: number) => {
    const len = Math.hypot(x2 - x1, z2 - z1);
    const mx = (x1 + x2) * 0.5;
    const mz = (z1 + z2) * 0.5;
    const y = livingCellHeightAt(mx, mz);
    const mesh = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(len, 5.2, 2.2)), cellWallMat);
    mesh.position.set(mx, y + 2.3, mz);
    mesh.rotation.y = -Math.atan2(z2 - z1, x2 - x1);
    mesh.castShadow = !isSoftwareGl;
    mesh.receiveShadow = true;
    group.add(mesh);

    terrain.walls.push({
      id,
      x1,
      z1,
      x2,
      z2,
      thickness: 2.3,
      bottomY: y - 0.5,
      topY: y + 5.2,
      active: true,
    });
  };
  addCellWallRampart('cw_left', 26, -24, 36.2, -24);
  addCellWallRampart('cw_right', 42.8, -24, 53, -24);

  // Degradable Weak Cell Wall Matrix at (39.5, -24) — target for Ability 04: Wallbreak!
  {
    const wbGroup = new THREE.Group();
    const wx = 39.5;
    const wz = -24;
    const wy = livingCellHeightAt(wx, wz);
    const isBroken = brokenWalls.includes('wb_outer_wall');
    wbGroup.position.set(wx, wy, wz);
    wbGroup.visible = !isBroken;

    const weakMat = trackMat(
      new THREE.MeshPhysicalMaterial({
        color: '#eb9d49',
        emissive: '#8f460c',
        emissiveIntensity: 0.72,
        roughness: 0.62,
        clearcoat: 0.3,
      })
    );
    const block = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(6.4, 4.4, 2.0)), weakMat);
    block.position.y = 2.0;
    wbGroup.add(block);

    const wbRingMat = trackMat(
      new THREE.MeshBasicMaterial({
        color: '#f2b166',
        transparent: true,
        opacity: 0.65,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    const wbRing = new THREE.Mesh(ringGeo, wbRingMat);
    wbRing.position.set(0, 0.14, 2.0);
    wbRing.scale.setScalar(1.3);
    wbGroup.add(wbRing);
    group.add(wbGroup);

    terrain.walls.push({
      id: 'wall_wb_outer',
      x1: 36.2,
      z1: -24,
      x2: 42.8,
      z2: -24,
      thickness: 2.1,
      bottomY: wy - 0.5,
      topY: wy + 4.8,
      active: !isBroken,
    });

    wallbreakTargets.push({
      id: 'wb_outer_wall',
      name: 'Degraded Cell Wall Matrix',
      position: new THREE.Vector3(wx, wy, wz),
      radius: 3.4,
      integrity: isBroken ? 0 : 1,
      broken: isBroken,
      mesh: wbGroup,
      ringMesh: wbRing,
      wallColliderId: 'wall_wb_outer',
    });
  }

  // Distinct Inner Cell Membrane + Transport Protein Channel at z = -35
  const bilayerMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: '#63b8d9',
      emissive: '#144e69',
      emissiveIntensity: 0.45,
      roughness: 0.18,
      clearcoat: 0.9,
      transparent: true,
      opacity: 0.64,
    })
  );
  const memLeft = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(17.5, 4.8, 1.4)), bilayerMat);
  memLeft.position.set(33.2, livingCellHeightAt(33.2, -35) + 2.2, -35);
  group.add(memLeft);
  terrain.walls.push({
    id: 'mem_left',
    x1: 24.5,
    z1: -35,
    x2: 42.1,
    z2: -35,
    thickness: 1.5,
    bottomY: 0,
    topY: 12,
    active: true,
  });

  const memRight = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(10.5, 4.8, 1.4)), bilayerMat);
  memRight.position.set(50.2, livingCellHeightAt(50.2, -35) + 2.2, -35);
  group.add(memRight);
  terrain.walls.push({
    id: 'mem_right',
    x1: 45.2,
    z1: -35,
    x2: 55.5,
    z2: -35,
    thickness: 1.5,
    bottomY: 0,
    topY: 12,
    active: true,
  });

  // Transport Protein Channel Pore (x = 43.65, z = -35)
  // Requires: Pump Active + Dual Plates Held + Compact Form to squeeze inside!
  const poreCenterY = livingCellHeightAt(43.65, -35);
  const poreGroup = new THREE.Group();
  poreGroup.position.set(43.65, poreCenterY, -35);

  const channelRingMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: '#73f2dc',
      emissive: '#1e8a7d',
      emissiveIntensity: 0.75,
      roughness: 0.2,
      clearcoat: 0.9,
    })
  );
  const channelArch = new THREE.Mesh(
    trackGeo(new THREE.TorusGeometry(1.15, 0.32, 10, 24)),
    channelRingMat
  );
  channelArch.position.y = 0.78;
  poreGroup.add(channelArch);

  const channelIrisMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: '#f278ba',
      emissive: '#781f4f',
      emissiveIntensity: 0.85,
      roughness: 0.25,
      transparent: true,
      opacity: 0.82,
    })
  );
  const channelIris = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.95, 0.95, 0.55, 16)), channelIrisMat);
  channelIris.rotation.x = Math.PI / 2;
  channelIris.position.y = 0.78;
  poreGroup.add(channelIris);
  group.add(poreGroup);

  terrain.walls.push({
    id: 'wall_channel_iris',
    x1: 42.1,
    z1: -35,
    x2: 45.2,
    z2: -35,
    thickness: 1.4,
    bottomY: poreCenterY - 0.5,
    topY: poreCenterY + 5,
    active: true,
  });
  // Tight clearance tunnel through the Transport Protein Pore (requires Compact Form!)
  terrain.tunnels.push({
    id: 'tun_protein_channel',
    x: 43.65,
    z: -35,
    halfW: 1.4,
    halfD: 1.5,
    rotationY: 0,
    clearanceHeight: 0.65,
  });

  // =========================================================================
  // 7. AMBIENT LIVING ECOSYSTEM (Swimming & Wandering Microbes, Touch-Reactive Tendrils)
  // =========================================================================
  const microbeMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: '#a3e8c2',
      emissive: '#27694f',
      emissiveIntensity: 0.45,
      roughness: 0.28,
      clearcoat: 0.7,
    })
  );
  const microbeSpecs: Array<[number, number, number, number, number, boolean]> = [
    [-25, 36, 2.5, 2.0, 0.6, false],
    [-19, 38, 3.0, 2.2, -0.5, false],
    [-1, 27, 3.2, 2.4, 0.55, false],
    [7, 25, 2.8, 3.1, -0.45, false],
    [-35, 11, 4.2, 2.6, 0.5, true],
    [42, 7, 2.6, 4.0, -0.55, true],
    [-10, -21, 3.4, 2.2, 0.48, true],
  ];
  for (const [mx, mz, rx, rz, spd, inWater] of microbeSpecs) {
    const mg = new THREE.Group();
    const mBody = new THREE.Mesh(trackGeo(new THREE.CapsuleGeometry(0.18, 0.35, 5, 8)), microbeMat);
    mBody.rotation.x = Math.PI / 2;
    mBody.position.y = 0.22;
    mg.add(mBody);
    const mEye = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.08, 8, 8)), strandBMat);
    mEye.position.set(0, 0.28, 0.22);
    mg.add(mEye);
    group.add(mg);
    microbes.push({
      group: mg,
      homeX: mx,
      homeZ: mz,
      rx,
      rz,
      speed: spd,
      phase: mx + mz,
      inWater,
    });
  }

  // Touch-Reactive Organic Polyps & Bioluminescent Tendrils in Area A & Area C
  const tendrilMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: '#6ec490',
      emissive: '#144d35',
      emissiveIntensity: 0.35,
      roughness: 0.28,
      clearcoat: 0.78,
      transparent: true,
      opacity: 0.9,
    })
  );
  const budMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: '#a8f7d6',
      emissive: '#3fe0b0',
      emissiveIntensity: 0.85,
      roughness: 0.18,
      clearcoat: 0.95,
    })
  );
  const tendrilCoords: Array<[number, number]> = [
    [-24, 31],
    [-20, 35],
    [-15, 33],
    [24, -15],
    [27, -14],
  ];
  for (const [tx, tz] of tendrilCoords) {
    const tg = new THREE.Group();
    tg.position.set(tx, livingCellHeightAt(tx, tz), tz);
    for (let k = 0; k < 3; k++) {
      const stalkH = 0.55 + k * 0.14;
      const ox = (k - 1) * 0.18;
      const oz = (k % 2) * 0.16;
      const stalk = new THREE.Mesh(trackGeo(new THREE.CapsuleGeometry(0.065, stalkH, 5, 10)), tendrilMat);
      stalk.position.set(ox, stalkH * 0.5 + 0.05, oz);
      stalk.rotation.z = (k - 1) * -0.14;
      tg.add(stalk);

      const bud = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.095, 10, 8)), budMat);
      bud.position.set(ox + (k - 1) * 0.06, stalkH + 0.12, oz);
      tg.add(bud);
    }
    group.add(tg);
    reactiveTendrils.push({ group: tg, x: tx, z: tz, bendX: 0, bendZ: 0 });
  }

  const isAreaFChannelEnergized = () => {
    const pump = rewriteables.find((r) => r.id === 'rw_channel_pump');
    const platesF = pressurePlates.filter((p) => p.groupTag === 'area_f_channel');
    const platesHeld = platesF.length >= 2 && platesF.every((p) => p.pressed);
    return pump?.state === 'active' && platesHeld;
  };

  const update = (dt: number, elapsed: number, playerPos: THREE.Vector3) => {
    // Rotating 3D DNA Double Helix inside Nucleus
    dnaGroup.rotation.y = elapsed * 0.42;

    // Animated mitosis split on the Area B Dividing Organism
    if (dividingOrganismVisual) {
      const splitCycle = (Math.sin(elapsed * 1.9) + 1) * 0.5;
      const sep = 0.18 + splitCycle * 0.28;
      dividingOrganismVisual.cellLeft.position.x = -sep;
      dividingOrganismVisual.cellRight.position.x = sep;
      dividingOrganismVisual.membraneBridge.scale.set(1, 0.6 + splitCycle * 0.8, 1 - splitCycle * 0.45);
    }

    // Spiked viral capsule hover & rotation
    if (viralMeshGroup.visible) {
      viralMeshGroup.rotation.y = elapsed * 0.65;
      viralMeshGroup.position.y =
        livingCellHeightAt(-7, -4) + Math.sin(elapsed * 2.1) * 0.12;
    }

    // Mitosis Core hover
    if (mitosisCoreGroup.visible) {
      mitosisCoreGroup.rotation.y = elapsed * 0.5;
    }

    // Ambient patrolling & swimming microbes
    for (const m of microbes) {
      const t = elapsed * m.speed + m.phase;
      const nx = m.homeX + Math.cos(t) * m.rx;
      const nz = m.homeZ + Math.sin(t * 1.2) * m.rz;
      const dx = -Math.sin(t) * m.rx * m.speed;
      const dz = Math.cos(t * 1.2) * m.rz * m.speed * 1.2;
      const ny = m.inWater
        ? LIVING_CELL_WATER_LEVEL - 0.15 + Math.sin(elapsed * 2.5 + m.phase) * 0.12
        : livingCellHeightAt(nx, nz);
      m.group.position.set(nx, ny, nz);
      m.group.rotation.y = Math.atan2(dx, dz);
    }

    // Touch-reactive swaying tendrils
    for (const tr of reactiveTendrils) {
      const dx = tr.x - playerPos.x;
      const dz = tr.z - playerPos.z;
      const d = Math.hypot(dx, dz);
      let targetBendX = Math.sin(elapsed * 1.4 + tr.x) * 0.05;
      let targetBendZ = Math.cos(elapsed * 1.3 + tr.z) * 0.05;
      if (d < 1.6 && d > 0.01) {
        const push = (1.6 - d) * 0.42;
        targetBendX = (dz / d) * push;
        targetBendZ = -(dx / d) * push;
      }
      tr.bendX = THREE.MathUtils.damp(tr.bendX, targetBendX, 8, dt);
      tr.bendZ = THREE.MathUtils.damp(tr.bendZ, targetBendZ, 8, dt);
      tr.group.rotation.set(tr.bendX, 0, tr.bendZ);
    }

    // Channel Iris visual & collider state
    const channelOpen = isAreaFChannelEnergized();
    const irisWall = terrain.walls.find((w) => w.id === 'wall_channel_iris');
    if (irisWall) irisWall.active = !channelOpen;
    channelIris.visible = !channelOpen;
    channelRingMat.emissiveIntensity = channelOpen ? 1.5 : 0.45;
    channelRingMat.color.set(channelOpen ? '#6effdb' : '#509e94');
  };

  return {
    group,
    specimens,
    pushBlocks,
    pressurePlates,
    rewriteables,
    wallbreakTargets,
    channelDoorOpen: isAreaFChannelEnergized,
    update,
    dispose: () => {
      disposables.forEach((d) => d.dispose());
    },
  };
}
