/**
 * ORALIS Modular Architecture Index
 * Separates character rig, animation, camera, controls, abilities,
 * audio/persistence, assets, and world/collision boundaries cleanly
 * while preserving all original files and paths.
 */

// Assets
export { ORALIS_ASSETS } from './assets/manifest';

// Character & Animation System (Little Cup 58-joint GLB + 18 clips)
export { createOralisRig, type OralisRig, type QuadLimbRig } from './oralisModel';
export { inspectAndRepairLittleCupRig, type RepairedLittleCupRig, type RigRepairReport } from './littleCupRigRepair';
export { ALL_ANIMATION_NAMES, buildAllLittleCupAnimations, type OralisAnimName } from './littleCupAnimations';
export { LittleCupAnimationController, type AnimControllerInput } from './animationStateMachine';

// Camera & Controls
export { ThirdPersonCameraController } from './cameraController';
export { OralisCharacterController, type MovementInput } from './characterController';

// Gameplay, Absorption & Abilities
export {
  applySpecimenAbsorption,
  computeGameplayModifiers,
  getProgressionHint,
  syncOralisStatusEffects,
  type GameplayModifiers,
} from './abilitySystem';
export { createAbsorptionSystem } from './absorptionSystem';

// Audio, Materials, Textures, Save & Types
export { BiologicalAudioSystem } from './audio';
export { createMaterialLibrary, type MaterialLibrary } from './materials';
export { createProceduralTextures, type ProceduralTextureSet } from './textures';
export { clearSaveData, createDefaultSave, createInitialEvolution, loadSaveData, writeSaveData } from './saveSystem';
export * from './types';

// World & Collision Architecture
export * from './world/worldContracts';
export { wrapMicroscopicEnvironment } from './world/proceduralWorldAdapter';
export { createMicroscopicEnvironment, groundHeightAt, type CircleCollider, type MicroscopicEnvironment } from './environment';
export { createOralisLevel } from './oralisLevel';
export {
  createSparkSplatWorld,
  type SparkSplatWorldHandle,
  type SparkSplatWorldOptions,
} from './world/sparkSplatWorld';
export {
  createChamberPrototypeEnvironment,
  type ChamberPrototypeEnvironment,
  type ChamberPrototypeStats,
} from './world/chamberPrototype';
export {
  bakeSpzOrthographicTile,
  type SpzOrthoBakeOptions,
  type SpzOrthoBakeResult,
} from './world/spzOrthoBaker';
