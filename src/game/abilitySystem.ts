import { OralisRig } from './oralisModel';
import {
  AbsorbableSpecimen,
  MATERIAL_TRAITS,
  MaterialCategory,
  OralisEvolutionState,
} from './types';

export interface GameplayModifiers {
  baseMoveSpeed: number;
  sprintMultiplier: number;
  bioMatSpeedBonus: number;
  waterGlideBonus: number;
  jumpImpulse: number;
  turnSpeed: number;
  structuralResistance: number; // 0..1 reduces heavy landing shock
  biolumIntensity: number;
}

export function computeGameplayModifiers(evolution: OralisEvolutionState): GameplayModifiers {
  const hasBio = evolution.organicLevel > 0;
  const hasMineral = evolution.mineralLevel > 0;
  const hasWater = evolution.hydrationLevel > 0;
  const hasBiolum = evolution.biolumLevel > 0;
  const hasFlex = evolution.flexibilityLevel > 0;

  return {
    baseMoveSpeed: 4.1 + (hasWater ? 0.45 : 0) + (hasFlex ? 0.35 : 0),
    sprintMultiplier: 1.58 + (hasWater ? 0.22 : 0),
    bioMatSpeedBonus: hasBio ? 1.24 : 1.0,
    waterGlideBonus: hasWater ? 1.32 : 0.78,
    jumpImpulse: 6.4 * (hasFlex ? 1.38 : 1.0),
    turnSpeed: 8.5 * (hasFlex ? 1.35 : 1.0),
    structuralResistance: hasMineral ? Math.min(1, 0.65 + evolution.mineralLevel * 0.15) : 0,
    biolumIntensity: hasBiolum ? 1.0 + evolution.biolumLevel * 0.35 : 0,
  };
}

export function applySpecimenAbsorption(
  evolution: OralisEvolutionState,
  specimen: AbsorbableSpecimen
): {
  updated: OralisEvolutionState;
  isNewCategory: boolean;
  traitSpec: (typeof MATERIAL_TRAITS)[MaterialCategory];
} {
  const traitSpec = MATERIAL_TRAITS[specimen.category];
  const isNewCategory = !evolution.discoveredCategories.includes(specimen.category);

  const next: OralisEvolutionState = {
    ...evolution,
    unlockedAbilities: [...evolution.unlockedAbilities],
    discoveredCategories: [...evolution.discoveredCategories],
    history: [
      {
        specimenId: specimen.id,
        name: specimen.name,
        category: specimen.category,
        timestamp: Date.now(),
      },
      ...evolution.history,
    ],
    totalAbsorbed: evolution.totalAbsorbed + 1,
    hydrationEnergy: Math.min(100, evolution.hydrationEnergy + (specimen.category === 'water' ? 32 : 14)),
  };

  if (!next.discoveredCategories.includes(specimen.category)) {
    next.discoveredCategories.push(specimen.category);
  }
  if (!next.unlockedAbilities.includes(traitSpec.abilityId)) {
    next.unlockedAbilities.push(traitSpec.abilityId);
  }

  switch (specimen.category) {
    case 'organic':
      next.organicLevel += 1;
      break;
    case 'mineral':
      next.mineralLevel += 1;
      break;
    case 'water':
      next.hydrationLevel += 1;
      break;
    case 'bioluminescent':
      next.biolumLevel += 1;
      break;
    case 'flexible':
      next.flexibilityLevel += 1;
      break;
  }

  return { updated: next, isNewCategory, traitSpec };
}

export function syncOralisStatusEffects(
  oralis: OralisRig,
  evolution: OralisEvolutionState
): void {
  oralis.applyEvolutionVisuals(evolution);
}

export function getProgressionHint(evolution: OralisEvolutionState): string {
  if (!evolution.discoveredCategories.includes('organic')) {
    return 'Approach the Extracellular Bio-Sprout ahead and tap Absorb.';
  }
  if (!evolution.discoveredCategories.includes('mineral')) {
    return 'Explore east toward the Silica Diatom Ridge for hard mineral fragments.';
  }
  if (!evolution.discoveredCategories.includes('water')) {
    return 'Investigate the glistening Surface-Tension Basin to the west.';
  }
  if (!evolution.discoveredCategories.includes('bioluminescent')) {
    return 'Enter the Shadowed Membrane Cavern to the northwest.';
  }
  if (!evolution.discoveredCategories.includes('flexible')) {
    return 'Explore north toward the Central Archway & Radiolarian Spire.';
  }
  return 'Free Exploration — Experiment with remaining microscopic specimens across the basin.';
}
