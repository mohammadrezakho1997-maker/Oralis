import * as THREE from 'three';

export type GamePhase = 'title' | 'playing' | 'paused';

export type GraphicsQuality = 'auto' | 'high' | 'performance';

export type MaterialCategory =
  | 'organic'
  | 'mineral'
  | 'water'
  | 'bioluminescent'
  | 'flexible';

export type AbilityId =
  | 'bio_adaptation'
  | 'mineral_carapace'
  | 'cellular_hydration'
  | 'bioluminescence'
  | 'elastic_flexibility';

export interface MaterialTraitSpec {
  category: MaterialCategory;
  abilityId: AbilityId;
  name: string;
  abilityName: string;
  scientificTag: string;
  description: string;
  gameplayEffect: string;
  accentColor: string;
  particleColor: number;
}

export interface AbsorbableSpecimen {
  id: string;
  name: string;
  category: MaterialCategory;
  zone: string;
  position: THREE.Vector3;
  radius: number;
  absorbed: boolean;
  meshGroup: THREE.Group;
  indicatorRing: THREE.Mesh;
  baseScale: number;
  dissolveProgress: number;
  hintText: string;
}

export interface AbsorptionEventRecord {
  specimenId: string;
  name: string;
  category: MaterialCategory;
  timestamp: number;
}

export interface OralisEvolutionState {
  organicLevel: number;
  mineralLevel: number;
  hydrationLevel: number;
  biolumLevel: number;
  flexibilityLevel: number;
  totalAbsorbed: number;
  unlockedAbilities: AbilityId[];
  discoveredCategories: MaterialCategory[];
  history: AbsorptionEventRecord[];
  hydrationEnergy: number; // 0..100 biological vitality
}

export interface SaveData {
  version: number;
  evolution: OralisEvolutionState;
  absorbedIds: string[];
  playerPosition: [number, number, number];
  playerYaw: number;
}

export interface AbsorptionSequenceState {
  active: boolean;
  phase: 'idle' | 'approach' | 'opening' | 'dissolving' | 'ingesting' | 'closing';
  targetId: string | null;
  targetName: string | null;
  category: MaterialCategory | null;
  progress: number;
}

export type OralisExpression = 'curious' | 'happy' | 'surprised' | 'focused';

export interface HUDState {
  phase: GamePhase;
  evolution: OralisEvolutionState;
  nearestTarget: {
    id: string;
    name: string;
    category: MaterialCategory;
    distance: number;
    hintText: string;
  } | null;
  absorbing: AbsorptionSequenceState;
  recentDiscovery: {
    name: string;
    category: MaterialCategory;
    abilityName: string;
    gameplayEffect: string;
    accentColor: string;
  } | null;
  objectiveHint: string;
  currentZone: string;
  isMuted: boolean;
  quality: GraphicsQuality;
  inDarkZone: boolean;
  customModelLoaded: boolean;
  isCrawling: boolean;
  inWater: boolean;
  expression: OralisExpression;
  modelReady: boolean;
  loadingProgress: number; // 0..1
  modelLoadError: string | null;
  currentAnimation: string;
  rigInfo: {
    boneCount: number;
    vertexCount: number;
    triangleCount: number;
    fixedBonesCount: number;
    animationCount: number;
  } | null;
}

export const MATERIAL_TRAITS: Record<MaterialCategory, MaterialTraitSpec> = {
  organic: {
    category: 'organic',
    abilityId: 'bio_adaptation',
    name: 'Extracellular Bio-Sprout',
    abilityName: 'Bio-Membrane Symbiosis',
    scientificTag: 'Polysaccharide Matrix',
    description:
      'Dense fibrous cellular filaments rich in structural polysaccharides and symbiotic surface cilia.',
    gameplayEffect:
      'Increases traction and movement speed across dense organic mats and steep cellular ridges.',
    accentColor: '#98c97b',
    particleColor: 0x98c97b,
  },
  mineral: {
    category: 'mineral',
    abilityId: 'mineral_carapace',
    name: 'Silica Diatom Fragment',
    abilityName: 'Silica Dermal Plating',
    scientificTag: 'Amorphous Biogenic Silica',
    description:
      'Geometric frustule lattice secreted by giant diatoms, offering rigid microstructural reinforcement.',
    gameplayEffect:
      'Hardens Oralis’s dorsal epidermis, eliminating heavy landing shock and stabilizing steep climbs.',
    accentColor: '#e2ba78',
    particleColor: 0xe6be7a,
  },
  water: {
    category: 'water',
    abilityId: 'cellular_hydration',
    name: 'Surface-Tension Droplet',
    abilityName: 'Hydro-Cellular Surge',
    scientificTag: 'Cohesive Micro-Fluid',
    description:
      'Enormous cohesive fluid globule suspended on hydrophobic biofilm membranes, rich in dissolved ions.',
    gameplayEffect:
      'Restores cellular hydration, boosts sprint velocity, and lets Oralis glide effortlessly across pools.',
    accentColor: '#7bc6db',
    particleColor: 0x7fd4ea,
  },
  bioluminescent: {
    category: 'bioluminescent',
    abilityId: 'bioluminescence',
    name: 'Bioluminescent Dinoflagellate',
    abilityName: 'Luciferin Subsurface Glow',
    scientificTag: 'Photoprotein Colony',
    description:
      'Living symbiotic microorganism generating cold blue-cyan bioluminescence through enzymatic oxidation.',
    gameplayEffect:
      'Oralis’s epidermis emits a living bioluminescent glow that illuminates dark membrane caverns.',
    accentColor: '#5ae6d4',
    particleColor: 0x5ae6d4,
  },
  flexible: {
    category: 'flexible',
    abilityId: 'elastic_flexibility',
    name: 'Elastin Flagellate Cluster',
    abilityName: 'Elastin Limb Articulation',
    scientificTag: 'Contractile Micro-Fibers',
    description:
      'Supple, spring-like biological organism composed of recoiling protein microfilaments.',
    gameplayEffect:
      'Enhances limb elasticity—boosting jump height by 38% and sharpening turning agility.',
    accentColor: '#d98fb3',
    particleColor: 0xe096ba,
  },
};
