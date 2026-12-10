import { OralisEvolutionState, SaveData } from './types';

const STORAGE_KEY = 'oralis_level1_save_v1';

export function createInitialEvolution(): OralisEvolutionState {
  return {
    organicLevel: 0,
    mineralLevel: 0,
    hydrationLevel: 0,
    biolumLevel: 0,
    flexibilityLevel: 0,
    totalAbsorbed: 0,
    unlockedAbilities: [],
    discoveredCategories: [],
    history: [],
    hydrationEnergy: 68,
  };
}

export function createDefaultSave(): SaveData {
  return {
    version: 1,
    evolution: createInitialEvolution(),
    absorbedIds: [],
    playerPosition: [0, 0, 8],
    playerYaw: Math.PI,
  };
}

export function loadSaveData(): SaveData {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return createDefaultSave();
    const parsed = JSON.parse(raw) as Partial<SaveData>;
    if (!parsed || parsed.version !== 1 || !parsed.evolution) {
      return createDefaultSave();
    }
    return {
      version: 1,
      evolution: {
        ...createInitialEvolution(),
        ...parsed.evolution,
        unlockedAbilities: Array.isArray(parsed.evolution.unlockedAbilities)
          ? parsed.evolution.unlockedAbilities
          : [],
        discoveredCategories: Array.isArray(parsed.evolution.discoveredCategories)
          ? parsed.evolution.discoveredCategories
          : [],
        history: Array.isArray(parsed.evolution.history) ? parsed.evolution.history : [],
      },
      absorbedIds: Array.isArray(parsed.absorbedIds) ? parsed.absorbedIds : [],
      playerPosition:
        Array.isArray(parsed.playerPosition) && parsed.playerPosition.length === 3
          ? [
              Number(parsed.playerPosition[0]) || 0,
              Number(parsed.playerPosition[1]) || 0,
              Number(parsed.playerPosition[2]) || 8,
            ]
          : [0, 0, 8],
      playerYaw: typeof parsed.playerYaw === 'number' ? parsed.playerYaw : Math.PI,
    };
  } catch {
    return createDefaultSave();
  }
}

export function writeSaveData(data: SaveData): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
  } catch {
    // Ignore storage quota or private-mode restrictions
  }
}

export function clearSaveData(): SaveData {
  try {
    window.localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Ignore
  }
  return createDefaultSave();
}
