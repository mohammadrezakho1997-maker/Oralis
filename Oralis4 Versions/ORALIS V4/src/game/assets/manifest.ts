/**
 * Verified static asset manifest for ORALIS.
 * All paths resolve from Vite's `public/` directory at runtime.
 */
export const ORALIS_ASSETS = {
  character: {
    primaryRiggedGLB: '/models/little-cup-rigged.glb',
    readme: '/models/README-little-cup-rigged.txt',
  },
  world: {
    gaussianSplatSPZ: '/assets/oralis-world/64d06a0d238de0608ace201b15073d76.spz',
    colliderMeshPLY: '/assets/oralis-world/844960998bb9aed080def3a8a99e851f.ply',
    prototypeChamberAlbedo: '/assets/oralis-world/baked/chamber_cw_2048.webp',
    prototypeChamberTerrain: '/assets/oralis-world/baked/chamber_cw_terrain.json',
  },
  references: {
    conceptIllustration: '/assets/aistudio/6F501CAF-9A6C-4BBA-907E-987BAC1C4528_2389a289.png',
    characterSheet: '/assets/aistudio/8C96FB46-39E4-4E58-846B-41A20F12AC7A_36a072b9.png',
    livingCellMapReference:
      '/assets/aistudio/9WdzatnZ9uQW_AzpwNg4U3-1HoyXqZuW1tnbEujhVsuS246Pf48DY7qkEnz5WrpPRM6XZZiFB4egESk8jK4_DYsTT8IUU1gUZOS7SXgOigo6i2kX7rrFRCbZwQ2gC-CZb4jsJUuQ64S66AAzvg6gZp74zBBZrG26hPlHVkDlAMamQhk7LRHdKPWjzLzkDSiN_68fb5f0b.jfif',
  },
} as const;
