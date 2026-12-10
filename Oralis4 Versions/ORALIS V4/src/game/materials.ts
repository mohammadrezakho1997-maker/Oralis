import * as THREE from 'three';
import { ProceduralTextureSet } from './textures';

export interface MaterialLibrary {
  oralisSkin: THREE.MeshPhysicalMaterial;
  oralisMuscle: THREE.MeshPhysicalMaterial;
  oralisMouthMucosa: THREE.MeshPhysicalMaterial;
  oralisTongue: THREE.MeshPhysicalMaterial;
  oralisEye: THREE.MeshPhysicalMaterial;
  oralisFingertipPad: THREE.MeshPhysicalMaterial;
  oralisClaw: THREE.MeshPhysicalMaterial;
  oralisMineralPlate: THREE.MeshPhysicalMaterial;
  biofilmTerrain: THREE.MeshStandardMaterial;
  translucentMembrane: THREE.MeshPhysicalMaterial;
  warmAmberMembrane: THREE.MeshPhysicalMaterial;
  diatomGlass: THREE.MeshPhysicalMaterial;
  waterPool: THREE.MeshPhysicalMaterial;
  waterDroplet: THREE.MeshPhysicalMaterial;
  contactShadow: THREE.MeshBasicMaterial;
  dispose: () => void;
}

export function createMaterialLibrary(
  textures: ProceduralTextureSet,
  isSoftwareGl: boolean
): MaterialLibrary {
  // Oralis pale-pink wet biological skin with subsurface scattering approximation
  const oralisSkin = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color('#f2c2be'),
    map: textures.oralisSkinMap,
    bumpMap: textures.oralisBumpMap,
    bumpScale: 0.022,
    roughnessMap: textures.oralisRoughnessMap,
    roughness: 0.42,
    metalness: 0.0,
    sheen: 0.78,
    sheenRoughness: 0.45,
    sheenColor: new THREE.Color('#ffd3ce'),
    clearcoat: 0.46,
    clearcoatRoughness: 0.28,
    iridescence: 0.12,
    iridescenceIOR: 1.33,
    emissive: new THREE.Color('#3af0da'),
    emissiveMap: textures.oralisBiolumMap,
    emissiveIntensity: 0.0, // Scales dynamically when bioluminescence is absorbed
    envMapIntensity: 0.9,
  });

  // Striated dense muscle folds (spine, shoulder joints, inner thigh)
  const oralisMuscle = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color('#d1707c'),
    map: textures.oralisSkinMap,
    bumpMap: textures.oralisBumpMap,
    bumpScale: 0.032,
    roughness: 0.34,
    metalness: 0.0,
    sheen: 0.85,
    sheenColor: new THREE.Color('#ffacb4'),
    clearcoat: 0.52,
    clearcoatRoughness: 0.22,
    emissive: new THREE.Color('#3af0da'),
    emissiveMap: textures.oralisBiolumMap,
    emissiveIntensity: 0.0,
  });

  // Darker fleshy mucosal pink for the pleated dorsal mouth folds
  const oralisMouthMucosa = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color('#c25a6c'),
    bumpMap: textures.oralisBumpMap,
    bumpScale: 0.03,
    roughness: 0.24,
    metalness: 0.0,
    clearcoat: 0.78,
    clearcoatRoughness: 0.14,
    sheen: 0.65,
    sheenColor: new THREE.Color('#f59ca0'),
    emissive: new THREE.Color('#30e0cb'),
    emissiveIntensity: 0.0,
  });

  // Sensory tongue-eye organ inside the dorsal mouth
  const oralisTongue = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color('#db878b'),
    bumpMap: textures.oralisBumpMap,
    bumpScale: 0.014,
    roughness: 0.18,
    metalness: 0.0,
    clearcoat: 0.85,
    clearcoatRoughness: 0.12,
    sheen: 0.7,
    sheenColor: new THREE.Color('#ffbdbf'),
  });

  // Prominent photoreceptive crimson-iris glossy front eyes
  const oralisEye = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color('#ffffff'),
    map: textures.oralisIrisMap,
    emissive: new THREE.Color('#8a0e16'),
    emissiveMap: textures.oralisIrisMap,
    emissiveIntensity: 0.55,
    roughness: 0.03,
    metalness: 0.04,
    clearcoat: 1.0,
    clearcoatRoughness: 0.02,
    ior: 1.48,
    reflectivity: 1.0,
    envMapIntensity: 1.75,
  });

  // Soft adhesive sensory fingertip pads
  const oralisFingertipPad = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color('#f4c7c4'),
    bumpMap: textures.oralisBumpMap,
    bumpScale: 0.018,
    roughness: 0.36,
    clearcoat: 0.45,
    sheen: 0.75,
    sheenColor: new THREE.Color('#ffe4e2'),
  });

  // Translucent pale keratin claws
  const oralisClaw = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color('#ecd9d0'),
    roughness: 0.26,
    metalness: 0.0,
    clearcoat: 0.5,
    transparent: true,
    opacity: 0.9,
  });

  // Mineralized dermal plates (appear subtly after absorbing silica mineral)
  const oralisMineralPlate = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color('#e0ba78'),
    roughness: 0.18,
    metalness: 0.08,
    clearcoat: 0.95,
    clearcoatRoughness: 0.12,
    iridescence: 0.55,
    transparent: true,
    opacity: 0.82,
  });

  // Extracellular biofilm terrain
  const biofilmTerrain = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#9e957d'),
    map: textures.biofilmMap,
    bumpMap: textures.biofilmBumpMap,
    bumpScale: 0.14,
    roughness: 0.54,
    metalness: 0.05,
    envMapIntensity: 0.75,
  });

  // Translucent cellular membrane domes & arches
  const translucentMembrane = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color('#b6a7c9'),
    map: textures.membraneMap,
    roughness: 0.16,
    metalness: 0.02,
    clearcoat: 0.92,
    clearcoatRoughness: 0.12,
    iridescence: 0.72,
    iridescenceIOR: 1.38,
    transmission: isSoftwareGl ? 0 : 0.58,
    thickness: 0.9,
    transparent: true,
    opacity: isSoftwareGl ? 0.52 : 0.88,
    side: THREE.DoubleSide,
    depthWrite: false,
  });

  const warmAmberMembrane = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color('#d4a36a'),
    map: textures.membraneMap,
    roughness: 0.2,
    metalness: 0.02,
    clearcoat: 0.88,
    clearcoatRoughness: 0.14,
    iridescence: 0.55,
    transmission: isSoftwareGl ? 0 : 0.52,
    thickness: 0.7,
    transparent: true,
    opacity: isSoftwareGl ? 0.56 : 0.86,
    side: THREE.DoubleSide,
    depthWrite: false,
  });

  // Giant silica diatom glass architecture
  const diatomGlass = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color('#f2d08f'),
    map: textures.diatomMap,
    alphaMap: textures.diatomAlphaMap,
    roughness: 0.14,
    metalness: 0.05,
    clearcoat: 1.0,
    clearcoatRoughness: 0.08,
    iridescence: 0.68,
    transmission: isSoftwareGl ? 0 : 0.42,
    transparent: true,
    opacity: isSoftwareGl ? 0.76 : 0.94,
    side: THREE.DoubleSide,
  });

  // Liquid water pool with custom animated micro-ripple shader via onBeforeCompile
  const waterPool = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color('#47788a'),
    roughness: 0.05,
    metalness: 0.05,
    clearcoat: 1.0,
    clearcoatRoughness: 0.04,
    iridescence: 0.35,
    transparent: true,
    opacity: 0.82,
    envMapIntensity: 1.45,
  });
  waterPool.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = { value: 0 };
    waterPool.userData.shader = shader;
    shader.vertexShader = 'uniform float uTime;\n' + shader.vertexShader;
    shader.vertexShader = shader.vertexShader.replace(
      '#include <begin_vertex>',
      `
      #include <begin_vertex>
      float w1 = sin(position.x * 1.4 + uTime * 1.7) * 0.025;
      float w2 = cos(position.z * 1.8 - uTime * 1.3) * 0.022;
      transformed.y += w1 + w2;
      `
    );
  };

  // Giant cohesive water droplet material
  const waterDroplet = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color('#9cdbed'),
    roughness: 0.03,
    metalness: 0.0,
    clearcoat: 1.0,
    clearcoatRoughness: 0.03,
    ior: 1.333,
    iridescence: 0.45,
    transmission: isSoftwareGl ? 0 : 0.82,
    thickness: 1.4,
    transparent: true,
    opacity: isSoftwareGl ? 0.58 : 0.96,
    envMapIntensity: 1.6,
  });

  const contactShadow = new THREE.MeshBasicMaterial({
    map: textures.contactShadowMap,
    transparent: true,
    depthWrite: false,
    opacity: 0.58,
  });

  const allMaterials: THREE.Material[] = [
    oralisSkin,
    oralisMuscle,
    oralisMouthMucosa,
    oralisTongue,
    oralisEye,
    oralisFingertipPad,
    oralisClaw,
    oralisMineralPlate,
    biofilmTerrain,
    translucentMembrane,
    warmAmberMembrane,
    diatomGlass,
    waterPool,
    waterDroplet,
    contactShadow,
  ];

  return {
    oralisSkin,
    oralisMuscle,
    oralisMouthMucosa,
    oralisTongue,
    oralisEye,
    oralisFingertipPad,
    oralisClaw,
    oralisMineralPlate,
    biofilmTerrain,
    translucentMembrane,
    warmAmberMembrane,
    diatomGlass,
    waterPool,
    waterDroplet,
    contactShadow,
    dispose: () => {
      allMaterials.forEach((m) => m.dispose());
    },
  };
}
