
import * as THREE from "three";

/**
 * ORALIS — LEVEL 01
 * The Living Cell
 *
 * 3D environment blockout based on the supplied top-down map.
 * X/Z = horizontal world coordinates
 * Y = elevation
 */

export function createOralisLevel(): THREE.Group {
  const level = new THREE.Group();
  level.name = "ORALIS_LEVEL_01";

  // ---------- MATERIALS ----------

  const groundMat = new THREE.MeshStandardMaterial({
    color: 0x526d32,
    roughness: 0.94,
  });

  const raisedGroundMat = new THREE.MeshStandardMaterial({
    color: 0x718c42,
    roughness: 0.85,
  });

  const wallMat = new THREE.MeshStandardMaterial({
    color: 0x62685d,
    roughness: 0.95,
  });

  const greenGlowMat = new THREE.MeshStandardMaterial({
    color: 0x8dbb54,
    emissive: 0x314d16,
    emissiveIntensity: 0.6,
  });

  const waterMat = new THREE.MeshPhysicalMaterial({
    color: 0x00cbd0,
    emissive: 0x006f78,
    emissiveIntensity: 0.7,
    roughness: 0.2,
    metalness: 0.05,
    transparent: true,
    opacity: 0.88,
  });

  const domeMat = new THREE.MeshPhysicalMaterial({
    color: 0x80e6d4,
    emissive: 0x164f62,
    emissiveIntensity: 0.7,
    roughness: 0.25,
    metalness: 0.15,
    transparent: true,
    opacity: 0.78,
  });

  const detailMat = new THREE.MeshStandardMaterial({
    color: 0xb8a5a0,
    emissive: 0x33211b,
    roughness: 0.8,
  });

  // ---------- HELPERS ----------

  function makeRegion(
    name: string,
    points: [number, number][],
    height = 0.65
  ) {
    const shape = new THREE.Shape();

    shape.moveTo(points[0][0], points[0][1]);

    for (let i = 1; i < points.length; i++) {
      shape.lineTo(points[i][0], points[i][1]);
    }

    shape.closePath();

    const geometry = new THREE.ExtrudeGeometry(shape, {
      depth: height,
      bevelEnabled: true,
      bevelSegments: 3,
      steps: 1,
      bevelSize: 0.35,
      bevelThickness: 0.25,
    });

    geometry.rotateX(-Math.PI / 2);

    const mesh = new THREE.Mesh(geometry, groundMat);
    mesh.name = name;
    mesh.position.y = 0;

    mesh.receiveShadow = true;
    mesh.castShadow = true;

    level.add(mesh);

    return mesh;
  }

  function addOrganicWall(
    points: [number, number][],
    radius = 0.8,
    height = 2.8
  ) {
    const curvePoints = points.map(
      ([x, z]) => new THREE.Vector3(x, height / 2, z)
    );

    const curve = new THREE.CatmullRomCurve3(
      curvePoints,
      true,
      "centripetal"
    );

    const geometry = new THREE.TubeGeometry(
      curve,
      points.length * 8,
      radius,
      10,
      true
    );

    const wall = new THREE.Mesh(geometry, wallMat);
    wall.name = "Organic_Cell_Boundary";
    wall.castShadow = true;
    wall.receiveShadow = true;

    level.add(wall);
  }

  function addPlatform(
    x: number,
    z: number,
    width: number,
    depth: number,
    height: number
  ) {
    const geometry = new THREE.CylinderGeometry(
      width * 0.55,
      width * 0.7,
      height,
      12
    );

    const platform = new THREE.Mesh(
      geometry,
      raisedGroundMat
    );

    platform.position.set(x, height / 2, z);
    platform.scale.z = depth / width;
    platform.castShadow = true;
    platform.receiveShadow = true;

    level.add(platform);

    return platform;
  }

  function addFluid(
    x: number,
    z: number,
    width: number,
    depth: number
  ) {
    const geometry = new THREE.SphereGeometry(1, 40, 24);

    const fluid = new THREE.Mesh(geometry, waterMat);

    fluid.name = "Biological_Fluid_Reservoir";
    fluid.position.set(x, 0.32, z);
    fluid.scale.set(width, 0.23, depth);

    level.add(fluid);

    // Organic reservoir boundary
    const boundary = new THREE.Mesh(
      new THREE.TorusGeometry(
        1,
        0.18,
        10,
        48
      ),
      wallMat
    );

    boundary.rotation.x = Math.PI / 2;
    boundary.position.set(x, 0.18, z);
    boundary.scale.set(width, depth, 1);

    level.add(boundary);
  }

  function addDome(x: number, z: number, size = 1.5) {
    const dome = new THREE.Mesh(
      new THREE.SphereGeometry(size, 24, 16, 0, Math.PI * 2, 0, Math.PI / 2),
      domeMat
    );

    dome.position.set(x, 0.75, z);
    dome.scale.y = 0.85;
    dome.name = "Biological_Dome";
    dome.castShadow = true;

    level.add(dome);

    // Dome's internal lattice
    const wire = new THREE.Mesh(
      new THREE.SphereGeometry(
        size * 1.015,
        12,
        8,
        0,
        Math.PI * 2,
        0,
        Math.PI / 2
      ),
      new THREE.MeshBasicMaterial({
        color: 0x9ffff0,
        wireframe: true,
        transparent: true,
        opacity: 0.35,
      })
    );

    wire.position.copy(dome.position);
    wire.scale.copy(dome.scale);
    level.add(wire);
  }

  function addOrganismMarker(x: number, z: number) {
    const organism = new THREE.Mesh(
      new THREE.SphereGeometry(0.35, 16, 12),
      detailMat
    );

    organism.position.set(x, 0.55, z);
    organism.scale.set(0.8, 1.1, 0.8);
    organism.name = "Placeholder_Organism";
    organism.castShadow = true;

    level.add(organism);
  }

  // ---------- MAIN TERRAIN ----------

  // Upper chamber
  makeRegion("Upper_Chamber", [
    [-16, -18], [-10, -23], [0, -25],
    [11, -23], [17, -17], [14, -10],
    [7, -7], [-5, -8], [-14, -11]
  ]);

  // Central chamber
  makeRegion("Central_Chamber", [
    [-17, -5], [-8, -9], [3, -9],
    [13, -5], [17, 3], [12, 10],
    [3, 12], [-9, 10], [-17, 5]
  ]);

  // Lower-left chamber
  makeRegion("Lower_Left_Chamber", [
    [-19, 8], [-12, 5], [-4, 8],
    [0, 15], [-3, 23], [-12, 26],
    [-20, 20], [-22, 13]
  ]);

  // Lower-right chamber
  makeRegion("Lower_Right_Chamber", [
    [6, 14], [13, 12], [20, 15],
    [21, 22], [15, 26], [7, 23]
  ]);

  // Small left-side biological island
  makeRegion("Western_Organic_Island", [
    [-23, -8], [-20, -12], [-16, -10],
    [-15, -5], [-19, -3], [-23, -4]
  ]);

  // ---------- CONNECTING PATHWAYS ----------

  function addPath(
    points: [number, number][],
    width = 2.2
  ) {
    const curve = new THREE.CatmullRomCurve3(
      points.map(([x, z]) => new THREE.Vector3(x, 0.4, z))
    );

    const geometry = new THREE.TubeGeometry(
      curve,
      60,
      width,
      12,
      false
    );

    const path = new THREE.Mesh(geometry, raisedGroundMat);
    path.name = "Organic_Connecting_Path";
    path.castShadow = true;

    level.add(path);
  }

  addPath([
    [-12, -9], [-8, -6], [-3, -5],
    [3, -4], [8, -2]
  ]);

  addPath([
    [-10, 9], [-7, 5], [-3, 3],
    [1, 3], [6, 6]
  ]);

  addPath([
    [8, 10], [10, 13], [12, 15]
  ]);

  addPath([
    [-18, -5], [-17, -2], [-14, 2],
    [-13, 7]
  ]);

  // ---------- OUTER CELL BOUNDARY ----------

  addOrganicWall([
    [-23, -19], [-13, -27], [0, -29],
    [14, -25], [22, -17], [24, -5],
    [23, 9], [20, 23], [11, 29],
    [-4, 29], [-17, 25], [-24, 15],
    [-26, 0], [-25, -12]
  ], 1.05, 3.2);

  // ---------- FLUID RESERVOIRS ----------

  addFluid(-20, 4, 3.4, 1.35);
  addFluid(21, -1, 1.5, 3.3);
  addFluid(-2, -17, 2.7, 1.1);
  addFluid(1, 17, 1.4, 0.8);

  // ---------- ELEVATED BIOLOGICAL PLATFORMS ----------

  addPlatform(-10, -16, 3.5, 3, 1.3);
  addPlatform(-2, -13, 2.8, 2.8, 1.8);
  addPlatform(7, -15, 3.5, 3, 1.2);

  addPlatform(-13, 14, 3, 3, 1.4);
  addPlatform(-6, 18, 3.5, 3, 2.1);
  addPlatform(11, 18, 2.8, 2.8, 1.4);

  // ---------- BIOLOGICAL DOMES ----------

  addDome(-9, -18, 1.8);
  addDome(0, -19, 1.6);
  addDome(8, -17, 1.7);

  addDome(-11, 12, 1.5);
  addDome(-5, 16, 1.9);
  addDome(12, 19, 1.3);

  // ---------- ORGANISM PLACEHOLDERS ----------

  [
    [-13, -15], [-7, -13], [3, -17],
    [10, -12], [-17, 13], [-10, 19],
    [-4, 21], [8, 17], [15, 21],
    [-20, -7], [5, 5], [13, 5]
  ].forEach(([x, z]) => addOrganismMarker(x, z));

  // ---------- BIOLOGICAL DETAILS ----------

  for (let i = 0; i < 70; i++) {
    const x = THREE.MathUtils.randFloat(-20, 20);
    const z = THREE.MathUtils.randFloat(-23, 24);

    const particle = new THREE.Mesh(
      new THREE.SphereGeometry(0.06, 8, 8),
      greenGlowMat
    );

    particle.position.set(x, 0.8, z);
    level.add(particle);
  }

  // ---------- LIGHTING ----------

  const ambient = new THREE.AmbientLight(0xc8d7a8, 1.5);
  level.add(ambient);

  const mainLight = new THREE.DirectionalLight(0xffffff, 2.2);
  mainLight.position.set(-15, 35, -20);
  mainLight.castShadow = true;
  level.add(mainLight);

  const cyanLight = new THREE.PointLight(0x00e5e9, 12, 25);
  cyanLight.position.set(-20, 3, 4);
  level.add(cyanLight);

  const greenLight = new THREE.PointLight(0x8cce4a, 8, 30);
  greenLight.position.set(0, 5, 0);
  level.add(greenLight);

  return level;
}
