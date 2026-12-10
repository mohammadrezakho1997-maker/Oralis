import * as THREE from 'three';
import { GraphicsQuality, OralisExpression } from '../types';

export type LivingCellAbilityId =
  | 'replication'
  | 'viral_rewrite'
  | 'morphogenesis'
  | 'wallbreak';

export type MorphFormId = 'normal' | 'compact' | 'adhesive' | 'strong';

export type RewriteKind = 'membrane_gate' | 'bio_bridge' | 'elastic_cushion' | 'channel_pump';

export type RewriteState = 'dormant' | 'active' | 'rigid' | 'soft' | 'flexible';

export type LivingCellAreaId =
  | 'area_a'
  | 'area_b'
  | 'area_c'
  | 'area_d'
  | 'area_e_west'
  | 'area_e_east'
  | 'area_f'
  | 'perimeter';

export interface WalkablePlatform {
  id: string;
  shape: 'circle' | 'box';
  x: number;
  z: number;
  topY: number;
  thickness: number;
  radius?: number;
  halfW?: number;
  halfD?: number;
  rotationY?: number;
  bounceImpulse?: number;
  active: boolean;
}

export interface TunnelCeilingZone {
  id: string;
  x: number;
  z: number;
  halfW: number;
  halfD: number;
  rotationY?: number;
  clearanceHeight: number; // height above local ground; < 0.72 requires Compact Form
}

export interface WallSegmentCollider {
  id: string;
  x1: number;
  z1: number;
  x2: number;
  z2: number;
  thickness: number;
  bottomY: number;
  topY: number;
  active: boolean;
}

export interface CircleObstacle {
  id: string;
  x: number;
  z: number;
  radius: number;
  bottomY: number;
  topY: number;
  active: boolean;
}

export interface ClimbableWallSurface {
  id: string;
  x1: number;
  z1: number;
  x2: number;
  z2: number;
  bottomY: number;
  topY: number;
  normalX: number;
  normalZ: number;
  dismountX: number;
  dismountZ: number;
}

export interface PushableBlock {
  id: string;
  name: string;
  mass: 'light' | 'heavy';
  position: THREE.Vector3;
  homePosition: THREE.Vector3;
  radius: number;
  height: number;
  velocity: THREE.Vector3;
  mesh: THREE.Group;
  indicatorRing: THREE.Mesh;
}

export interface PressurePlate {
  id: string;
  groupTag: string;
  position: THREE.Vector3;
  radius: number;
  pressed: boolean;
  pressAmount: number;
  mesh: THREE.Group;
  ringMat: THREE.MeshStandardMaterial;
}

export interface ReplicationClone {
  id: string;
  position: THREE.Vector3;
  yaw: number;
  ttl: number;
  maxTtl: number;
  radius: number;
  topY: number;
  mesh: THREE.Group;
  ringMat: THREE.MeshBasicMaterial;
}

export interface RewriteableObject {
  id: string;
  name: string;
  kind: RewriteKind;
  position: THREE.Vector3;
  radius: number;
  state: RewriteState;
  allowedStates: [RewriteState, RewriteState];
  description: string;
  mesh: THREE.Group;
  ringMesh: THREE.Mesh;
  onStateChanged: (next: RewriteState) => void;
}

export interface WallbreakTarget {
  id: string;
  name: string;
  position: THREE.Vector3;
  radius: number;
  integrity: number; // 1 -> 0 broken
  broken: boolean;
  mesh: THREE.Group;
  ringMesh: THREE.Mesh;
  wallColliderId: string;
}

export interface LivingCellSpecimen {
  id: string;
  name: string;
  areaId: LivingCellAreaId;
  kind:
    | 'spore'
    | 'dividing_colony'
    | 'viral_vector'
    | 'dna_helix'
    | 'ribosome'
    | 'enzyme_microbe'
    | 'submerged_shard'
    | 'mitosis_core';
  grantsAbility?: LivingCellAbilityId;
  position: THREE.Vector3;
  radius: number;
  collected: boolean;
  dissolveProgress: number;
  hintText: string;
  accentColor: string;
  mesh: THREE.Group;
  indicatorRing: THREE.Mesh;
}

export interface LivingCellSaveData {
  version: number;
  unlockedAbilities: LivingCellAbilityId[];
  collectedIds: string[];
  rewrittenStates: Record<string, RewriteState>;
  brokenWalls: string[];
  activeForm: MorphFormId;
  bioEnergy: number;
  playerPosition: [number, number, number];
  playerYaw: number;
  dnaInspected: boolean;
  ribosomeInspected: boolean;
  finaleCompleted: boolean;
}

export interface LivingCellPromptInfo {
  kind: 'absorb' | 'rewrite' | 'wallbreak' | 'push' | 'climb' | 'channel' | 'finale';
  title: string;
  subtitle: string;
  accentColor: string;
}

export interface LivingCellHUDState {
  phase: 'title' | 'playing' | 'paused' | 'finale';
  areaId: LivingCellAreaId;
  areaName: string;
  unlockedAbilities: LivingCellAbilityId[];
  activeForm: MorphFormId;
  bioEnergy: number;
  activeClones: number;
  maxClones: number;
  collectedCount: number;
  totalCollectibles: number;
  dnaDiscovered: boolean;
  ribosomeDiscovered: boolean;
  overviewCamera: boolean;
  inWater: boolean;
  underwaterDepth: number;
  isClimbing: boolean;
  isCrawling: boolean;
  currentAnimation: string;
  expression: OralisExpression;
  quality: GraphicsQuality;
  isMuted: boolean;
  modelReady: boolean;
  loadingProgress: number;
  modelLoadError: string | null;
  rigInfo: {
    boneCount: number;
    vertexCount: number;
    triangleCount: number;
    fixedBonesCount: number;
    animationCount: number;
  } | null;
  contextPrompt: LivingCellPromptInfo | null;
  recentDiscovery: {
    title: string;
    subtitle: string;
    detail: string;
    accentColor: string;
  } | null;
  absorbing: {
    active: boolean;
    targetName: string | null;
    progress: number;
  };
  objectiveHint: string;
  cellWallBreached: boolean;
  channelEnergized: boolean;
  finaleCompleted: boolean;
}

export const LIVING_CELL_ABILITY_INFO: Record<
  LivingCellAbilityId,
  {
    name: string;
    shortLabel: string;
    area: string;
    color: string;
    description: string;
    usage: string;
  }
> = {
  replication: {
    name: 'Ability 01 · Replication',
    shortLabel: 'Replicate',
    area: 'Area B — The Replication Colony',
    color: '#86e39b',
    description:
      'Assimilated from dividing symbiont colonies. Little Cup can project temporary physical 3D copies of himself.',
    usage:
      'Tap Replicate to spawn a physical copy ahead (max 3). Climb copies like steps or place them onto dual pressure plates.',
  },
  viral_rewrite: {
    name: 'Ability 02 · Viral Rewrite',
    shortLabel: 'Rewrite',
    area: 'Area C — The Viral Garden',
    color: '#e67ad4',
    description:
      'Assimilated from spiked viral capsid vectors. Emits a targeted biological pulse that rewrites compatible structures.',
    usage:
      'Face glowing magenta-ringed membranes, spongy bridges, bounce cushions, or dormant pumps and tap Rewrite.',
  },
  morphogenesis: {
    name: 'Ability 03 · Morphogenesis',
    shortLabel: 'Morph',
    area: 'Area D — The Cell Interior (DNA & Ribosome)',
    color: '#6ce3ef',
    description:
      'Unlocked by reading the Nucleus 3D DNA double helix and Ribosome assembly. Reshapes Little Cup’s skeleton into 3 specialized forms.',
    usage:
      'Switch between Compact (tight crevices & transport channels), Adhesive (climb marked vein walls), and Strong (push heavy organelle boulders).',
  },
  wallbreak: {
    name: 'Ability 04 · Wallbreak',
    shortLabel: 'Wallbreak',
    area: 'Area E/F — Enzyme Grotto & Cell Wall',
    color: '#f2b166',
    description:
      'Assimilated from lytic enzyme microbes. Releases a concentrated digestive pulse that dissolves degraded Cell Wall matrix.',
    usage:
      'Approach scarred amber-orange Cell Wall barriers in Area F and tap Wallbreak to open the outer passage.',
  },
};
