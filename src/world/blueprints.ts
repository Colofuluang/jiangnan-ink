import {
  applyEdit,
  CellStructure,
  createBaseWorld,
  JiangnanWorld,
  TerrainType,
} from './grid';

/**
 * Creates a tranquil empty Jiangnan water-town stage:
 * - 12m central north-south canal (cols 8..9, x ∈ [-6, +6])
 * - West & East bluestone banks (cols 4..7 and cols 10..13, rows 4..17, z ∈ [-39, +45])
 * - Open misty northern & outer lake water everywhere else
 * - Zero buildings, bridges, or foliage (pure blank canvas for Step 8+ building or ?town=empty)
 */
export function createEmptyTown(): JiangnanWorld {
  return createBaseWorld((col, row): TerrainType => {
    const inBankRows = row >= 4 && row <= 17;
    const isWestBank = col >= 4 && col <= 7;
    const isEastBank = col >= 10 && col <= 13;
    if (inBankRows && (isWestBank || isEastBank)) {
      return 'stoneBank';
    }
    return 'water';
  });
}

interface BlueprintPlacement {
  readonly col: number;
  readonly row: number;
  readonly structure: CellStructure;
}

/**
 * Lossless data-driven blueprint of the classic Step 6 Jiangnan water town,
 * mapped cleanly onto the 18×18 (6m×6m) grid.
 */
export function createDefaultTown(): JiangnanWorld {
  // 1. Terrain: classic canal + twin bluestone banks + distant northern pagoda islet
  let world = createBaseWorld((col, row): TerrainType => {
    const inBankRows = row >= 4 && row <= 17;
    const isWestBank = col >= 4 && col <= 7;
    const isEastBank = col >= 10 && col <= 13;
    if (inBankRows && (isWestBank || isEastBank)) {
      return 'stoneBank';
    }
    // Distant pagoda river islet centered around (x=11, z=-54)
    if (
      (col === 10 && row === 1) ||
      (col === 9 && row === 0) ||
      (col === 9 && row === 1) ||
      (col === 11 && row === 1) ||
      (col === 12 && row === 1)
    ) {
      return 'islet';
    }
    return 'water';
  });

  // 2. Classic structures (bridge, 16 waterfront & back-row houses, 10 courtyard walls,
  //    7-story octagonal pagoda, willows, peach blossoms, and canal-hugging lotus patches)
  const placements: readonly BlueprintPlacement[] = [
    // ---- Single-arch bluestone bridge spanning the 12m canal at z = 0 ----
    {
      col: 8,
      row: 10,
      structure: {
        type: 'archBridge',
        facing: 'E',
        spanCells: 2,
        offsetX: 3.0,
        offsetZ: 0,
      },
    },

    // ---- Distant 7-story octagonal pagoda on the northern river islet (x=11, z=-54) ----
    {
      col: 10,
      row: 1,
      structure: {
        type: 'pagoda',
        facing: 'S',
        offsetX: 2.0,
        offsetZ: 0,
      },
    },

    // ---- West bank front waterside row (col 6, center x = -15) ----
    {
      col: 6,
      row: 5,
      structure: {
        type: 'house',
        facing: 'E',
        houseVariant: 'front2F',
        spanCells: 2,
        offsetX: 0.2,
        offsetZ: 2.0,
      },
    },
    {
      col: 6,
      row: 7,
      structure: {
        type: 'house',
        facing: 'E',
        houseVariant: 'front2F',
        spanCells: 2,
        offsetX: 0.4,
        offsetZ: 2.6,
      },
    },
    // Hero close-up waterside residence south of the bridge
    {
      col: 6,
      row: 12,
      structure: {
        type: 'house',
        facing: 'E',
        houseVariant: 'front2F',
        spanCells: 2,
        offsetX: 0.5,
        offsetZ: 1.6,
      },
    },
    // Lower 1.5-story waterside teahouse
    {
      col: 6,
      row: 14,
      structure: {
        type: 'house',
        facing: 'E',
        houseVariant: 'teahouse1F',
        spanCells: 2,
        offsetX: 0,
        offsetZ: 1.0,
      },
    },
    {
      col: 6,
      row: 16,
      structure: {
        type: 'house',
        facing: 'E',
        houseVariant: 'front2F',
        spanCells: 2,
        offsetX: 0.3,
        offsetZ: 0.2,
      },
    },

    // ---- West bank back row (col 5, center x = -21) ----
    {
      col: 5,
      row: 6,
      structure: {
        type: 'house',
        facing: 'E',
        houseVariant: 'back2F',
        spanCells: 2,
        offsetX: -1.8,
        offsetZ: 1.0,
      },
    },
    {
      col: 5,
      row: 10,
      structure: {
        type: 'house',
        facing: 'E',
        houseVariant: 'back2F',
        spanCells: 2,
        offsetX: -1.2,
        offsetZ: -1.6,
      },
    },
    {
      col: 5,
      row: 12,
      structure: {
        type: 'house',
        facing: 'E',
        houseVariant: 'back2F',
        spanCells: 2,
        offsetX: -1.8,
        offsetZ: -0.6,
      },
    },
    {
      col: 5,
      row: 14,
      structure: {
        type: 'house',
        facing: 'E',
        houseVariant: 'back2F',
        spanCells: 2,
        offsetX: -1.6,
        offsetZ: 1.2,
      },
    },

    // ---- East bank front waterside row (col 11, center x = +15) ----
    {
      col: 11,
      row: 5,
      structure: {
        type: 'house',
        facing: 'W',
        houseVariant: 'front2F',
        spanCells: 2,
        offsetX: -0.1,
        offsetZ: 2.4,
      },
    },
    {
      col: 11,
      row: 7,
      structure: {
        type: 'house',
        facing: 'W',
        houseVariant: 'front2F',
        spanCells: 2,
        offsetX: -0.3,
        offsetZ: 3.0,
      },
    },
    {
      col: 11,
      row: 15,
      structure: {
        type: 'house',
        facing: 'W',
        houseVariant: 'front2F',
        spanCells: 2,
        offsetX: -0.2,
        offsetZ: 0.8,
      },
    },

    // ---- East bank back row (col 12, center x = +21) ----
    {
      col: 12,
      row: 6,
      structure: {
        type: 'house',
        facing: 'W',
        houseVariant: 'back2F',
        spanCells: 2,
        offsetX: 1.8,
        offsetZ: 1.8,
      },
    },
    {
      col: 12,
      row: 10,
      structure: {
        type: 'house',
        facing: 'W',
        houseVariant: 'back2F',
        spanCells: 2,
        offsetX: 1.4,
        offsetZ: -1.4,
      },
    },
    {
      col: 12,
      row: 13,
      structure: {
        type: 'house',
        facing: 'W',
        houseVariant: 'back2F',
        spanCells: 2,
        offsetX: 2.0,
        offsetZ: -2.2,
      },
    },
    {
      col: 12,
      row: 15,
      structure: {
        type: 'house',
        facing: 'W',
        houseVariant: 'back2F',
        spanCells: 2,
        offsetX: 1.8,
        offsetZ: 0,
      },
    },

    // ---- West courtyard walls with decorative lattice windows (漏窗院墙) ----
    {
      col: 6,
      row: 9,
      structure: {
        type: 'courtyardWall',
        facing: 'E',
        wallWindow: 'octagon',
        offsetX: 2.4,
        offsetZ: -0.8,
      },
    },
    {
      col: 6,
      row: 11,
      structure: {
        type: 'courtyardWall',
        facing: 'E',
        wallWindow: 'circle',
        offsetX: 2.4,
        offsetZ: -0.4,
      },
    },
    {
      col: 6,
      row: 6,
      structure: {
        type: 'courtyardWall',
        facing: 'E',
        wallWindow: 'octagon',
        offsetX: 1.8,
        offsetZ: 2.2,
      },
    },
    {
      col: 6,
      row: 13,
      structure: {
        type: 'courtyardWall',
        facing: 'E',
        wallWindow: 'none',
        offsetX: 0.8,
        offsetZ: 1.7,
      },
    },
    {
      col: 6,
      row: 4,
      structure: {
        type: 'courtyardWall',
        facing: 'S',
        wallWindow: 'octagon',
        offsetX: -0.6,
        offsetZ: 1.5,
      },
    },

    // ---- East courtyard walls ----
    {
      col: 11,
      row: 9,
      structure: {
        type: 'courtyardWall',
        facing: 'W',
        wallWindow: 'octagon',
        offsetX: -2.4,
        offsetZ: -0.5,
      },
    },
    {
      col: 11,
      row: 11,
      structure: {
        type: 'courtyardWall',
        facing: 'W',
        wallWindow: 'circle',
        offsetX: -2.4,
        offsetZ: -0.2,
      },
    },
    {
      col: 11,
      row: 12,
      structure: {
        type: 'courtyardWall',
        facing: 'W',
        wallWindow: 'octagon',
        spanCells: 2,
        offsetX: 3.0,
        offsetZ: 2.5,
      },
    },
    {
      col: 11,
      row: 6,
      structure: {
        type: 'courtyardWall',
        facing: 'W',
        wallWindow: 'circle',
        offsetX: -1.6,
        offsetZ: 2.8,
      },
    },
    {
      col: 11,
      row: 4,
      structure: {
        type: 'courtyardWall',
        facing: 'S',
        wallWindow: 'octagon',
        offsetX: 0.8,
        offsetZ: 1.5,
      },
    },

    // ---- Weeping willows (垂柳) along promenades & pagoda islet ----
    {
      col: 7,
      row: 8,
      structure: { type: 'willow', facing: 'E', offsetX: 2.2, offsetZ: 2.8 },
    },
    {
      col: 7,
      row: 11,
      structure: { type: 'willow', facing: 'E', offsetX: 2.2, offsetZ: 0.4 },
    },
    {
      col: 7,
      row: 6,
      structure: { type: 'willow', facing: 'E', offsetX: 2.2, offsetZ: 1.8 },
    },
    {
      col: 7,
      row: 14,
      structure: { type: 'willow', facing: 'E', offsetX: 2.2, offsetZ: -2.8 },
    },
    {
      col: 10,
      row: 8,
      structure: { type: 'willow', facing: 'W', offsetX: -2.2, offsetZ: 2.8 },
    },
    {
      col: 10,
      row: 6,
      structure: { type: 'willow', facing: 'W', offsetX: -2.2, offsetZ: 1.2 },
    },
    {
      col: 10,
      row: 14,
      structure: { type: 'willow', facing: 'W', offsetX: -1.6, offsetZ: -0.4 },
    },
    {
      col: 9,
      row: 0,
      structure: { type: 'willow', facing: 'W', offsetX: 1.4, offsetZ: 2.6 },
    },
    {
      col: 12,
      row: 1,
      structure: { type: 'willow', facing: 'E', offsetX: -3.0, offsetZ: 2.9 },
    },

    // ---- Pale-pink peach blossoms (桃花) ----
    {
      col: 7,
      row: 9,
      structure: { type: 'peach', facing: 'E', offsetX: -1.3, offsetZ: 0.2 },
    },
    {
      col: 7,
      row: 13,
      structure: { type: 'peach', facing: 'E', offsetX: -1.2, offsetZ: 1.6 },
    },
    {
      col: 10,
      row: 9,
      structure: { type: 'peach', facing: 'W', offsetX: 1.3, offsetZ: 0.4 },
    },
    {
      col: 11,
      row: 13,
      structure: { type: 'peach', facing: 'W', offsetX: -1.6, offsetZ: 0.8 },
    },
    {
      col: 9,
      row: 1,
      structure: { type: 'peach', facing: 'S', offsetX: 1.7, offsetZ: 3.0 },
    },

    // ---- Lotus patches (荷塘) hugging the canal embankments ----
    {
      col: 8,
      row: 7,
      structure: { type: 'lotus', offsetX: -1.75, offsetZ: 2.5 },
    },
    {
      col: 8,
      row: 6,
      structure: { type: 'lotus', offsetX: -1.7, offsetZ: -2.2 },
    },
    {
      col: 9,
      row: 6,
      structure: { type: 'lotus', offsetX: 1.75, offsetZ: 2.8 },
    },
    {
      col: 9,
      row: 9,
      structure: { type: 'lotus', offsetX: 1.7, offsetZ: 0.6 },
    },
    {
      col: 8,
      row: 13,
      structure: { type: 'lotus', offsetX: -1.75, offsetZ: -0.4 },
    },
    {
      col: 9,
      row: 12,
      structure: { type: 'lotus', offsetX: 1.75, offsetZ: 0.6 },
    },
    {
      col: 9,
      row: 14,
      structure: { type: 'lotus', offsetX: 1.7, offsetZ: -1.2 },
    },
    {
      col: 9,
      row: 2,
      structure: { type: 'lotus', offsetX: -0.2, offsetZ: 0.4 },
    },
  ];

  for (const item of placements) {
    world = applyEdit(world, {
      kind: 'placeStructure',
      col: item.col,
      row: item.row,
      structure: item.structure,
    });
  }

  return world;
}
