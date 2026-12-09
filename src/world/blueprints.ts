import {
  applyEdit,
  canApply,
  CellStructure,
  createBaseWorld,
  JiangnanWorld,
  LEGACY_GRID_OFFSET,
  V2_GRID_OFFSET,
  TerrainType,
} from './grid';
import { shapePeninsulaScroll } from './generator';

/**
 * Creates a tranquil empty Jiangnan water-town stage:
 * - 12m central north-south canal (cols 8..9, x ∈ [-6, +6])
 * - West & East bluestone banks (cols 4..7 and cols 10..13, rows 4..17, z ∈ [-39, +45])
 * - Open misty northern & outer lake water everywhere else
 * - Zero buildings, bridges, or foliage (pure blank canvas for Step 8+ building or ?town=empty)
 */
export function createEmptyTown(): JiangnanWorld {
  return createBaseWorld((col, row): TerrainType => {
    col -= LEGACY_GRID_OFFSET;
    row -= LEGACY_GRID_OFFSET;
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
 * Step 31: 40×40 Grand Jiangnan Water-Town Scroll (江南大画卷).
 * Preserves the golden central axis (single-arch bridge at (0,0), classic waterside houses,
 * south painted-boat canal & distant northern 7-story pagoda at (11,-54)) for both perspective
 * bridge framing and orthographic diorama overview, while expanding west & east wings with
 * branch canals, zigzag/flat bridges, joined waterside corridors, teahouses, opera stage,
 * paifang archways, wooden docks, pavilions, bamboo groves, Taihu rockeries, and stone lanterns,
 * leaving generous outer lake water for free expansion.
 */
export function createDefaultTown(): JiangnanWorld {
  // 1. Terrain: central canal + classic twin banks + dense west/east branch canals & garden wings + northern pagoda islet
  let world = createBaseWorld((col, row): TerrainType => {
    const lc = col - LEGACY_GRID_OFFSET;
    const lr = row - LEGACY_GRID_OFFSET;
    col -= V2_GRID_OFFSET;
    row -= V2_GRID_OFFSET;
    const inBankRows = lr >= 4 && lr <= 17;
    const isWestBank = lc >= 4 && lc <= 7;
    const isEastBank = lc >= 10 && lc <= 13;
    if (inBankRows && (isWestBank || isEastBank)) {
      return 'stoneBank';
    }
    // West tea-street & bamboo garden quarter (separated by west branch canal at col 10,
    // with a 2x3 open lotus pond bay at cols 9..10, rows 19..21 for a 2-cell 3-bend zigzag bridge)
    if (col >= 5 && col <= 9 && row >= 11 && row <= 24) {
      if (col === 9 && row >= 19 && row <= 21) {
        return 'water';
      }
      return 'stoneBank';
    }
    // East opera-stage & waterside-corridor quarter (separated by east branch canal at col 21,
    // with a 3x3 open lotus garden bay at cols 21..23, rows 22..24 for a 3-cell 5-bend zigzag bridge)
    if (col >= 22 && col <= 26 && row >= 11 && row <= 24) {
      if ((col === 22 || col === 23) && row >= 22 && row <= 24) {
        return 'water';
      }
      return 'stoneBank';
    }
    // Southern lakeside embankments flanking the open central painted-boat canal (cols 15..16 stay water)
    if (row >= 25 && row <= 26 && ((col >= 7 && col <= 14) || (col >= 17 && col <= 24))) {
      return 'stoneBank';
    }
    // Distant pagoda river islet centered around (x=11, z=-54)
    if (
      (lc === 10 && lr === 1) ||
      (lc === 9 && lr === 0) ||
      (lc === 9 && lr === 1) ||
      (lc === 11 && lr === 1) ||
      (lc === 12 && lr === 1)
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
      col: item.col + LEGACY_GRID_OFFSET,
      row: item.row + LEGACY_GRID_OFFSET,
      structure: item.structure,
    });
  }

  // 3. Step 16/18 Dense Grand Scroll wings (authored v2 grid coordinates, centered into the current grid, preserving classic central axis & pagoda sightline)
  const grandScrollPlacements: readonly BlueprintPlacement[] = [
    // Subtle bridgehead stone lanterns flanking the central single-arch bridge promenade
    { col: 14, row: 16, structure: { type: 'stoneLantern' } },
    { col: 17, row: 18, structure: { type: 'stoneLantern' } },

    // ---- East Branch Canal (col 21) & Dense East Opera / Corridor Quarter (cols 22..26, rows 11..24) ----
    { col: 21, row: 17, structure: { type: 'zigzagBridge', facing: 'S' } },
    { col: 21, row: 14, structure: { type: 'flatBridge', facing: 'S' } },
    { col: 21, row: 20, structure: { type: 'dock', facing: 'E' } },
    { col: 20, row: 17, structure: { type: 'paifang', facing: 'E' } },
    // 3-cell continuous 5-bend zigzag bridge across the SE lotus garden bay (cols 21..23, row 23)
    { col: 21, row: 23, structure: { type: 'zigzagBridge', facing: 'S' } },
    { col: 22, row: 23, structure: { type: 'zigzagBridge', facing: 'S' } },
    { col: 23, row: 23, structure: { type: 'zigzagBridge', facing: 'S' } },
    // 3 joined waterside corridors along East Island waterfront (auto-connect via resolver)
    { col: 22, row: 18, structure: { type: 'watersideCorridor', facing: 'W' } },
    { col: 22, row: 19, structure: { type: 'watersideCorridor', facing: 'W' } },
    { col: 22, row: 20, structure: { type: 'watersideCorridor', facing: 'W' } },
    // Waterside opera stage & garden teahouse
    { col: 22, row: 15, structure: { type: 'operaStage', facing: 'W' } },
    { col: 23, row: 13, structure: { type: 'teahouse', facing: 'S' } },
    // Dense east waterfront & back-lane merged longhouses
    { col: 22, row: 11, structure: { type: 'house', facing: 'W', houseVariant: 'shopResidence' } },
    { col: 22, row: 12, structure: { type: 'house', facing: 'W', houseVariant: 'shopResidence' } },
    { col: 24, row: 11, structure: { type: 'house', facing: 'S', houseVariant: 'balcony2F' } },
    { col: 25, row: 11, structure: { type: 'house', facing: 'S', houseVariant: 'balcony2F' } },
    { col: 26, row: 11, structure: { type: 'house', facing: 'S', houseVariant: 'balcony2F' } },
    { col: 24, row: 15, structure: { type: 'house', facing: 'W', houseVariant: 'balcony2F' } },
    { col: 24, row: 16, structure: { type: 'house', facing: 'W', houseVariant: 'balcony2F' } },
    { col: 26, row: 14, structure: { type: 'house', facing: 'W', houseVariant: 'cottage1F' } },
    { col: 26, row: 15, structure: { type: 'house', facing: 'W', houseVariant: 'cottage1F' } },
    { col: 26, row: 16, structure: { type: 'house', facing: 'W', houseVariant: 'cottage1F' } },
    { col: 26, row: 18, structure: { type: 'house', facing: 'W', houseVariant: 'shopResidence' } },
    { col: 26, row: 19, structure: { type: 'house', facing: 'W', houseVariant: 'shopResidence' } },
    { col: 26, row: 20, structure: { type: 'house', facing: 'W', houseVariant: 'shopResidence' } },
    { col: 24, row: 21, structure: { type: 'house', facing: 'N', houseVariant: 'cottage1F' } },
    { col: 25, row: 21, structure: { type: 'house', facing: 'N', houseVariant: 'cottage1F' } },
    { col: 25, row: 23, structure: { type: 'house', facing: 'W', houseVariant: 'balcony2F' } },
    { col: 25, row: 24, structure: { type: 'house', facing: 'W', houseVariant: 'balcony2F' } },
    // Classic east bank back-row infill (col 20)
    { col: 20, row: 12, structure: { type: 'house', facing: 'E', houseVariant: 'cottage1F' } },
    { col: 20, row: 13, structure: { type: 'house', facing: 'E', houseVariant: 'cottage1F' } },
    { col: 20, row: 14, structure: { type: 'house', facing: 'E', houseVariant: 'cottage1F' } },
    { col: 20, row: 19, structure: { type: 'house', facing: 'E', houseVariant: 'balcony2F' } },
    { col: 20, row: 20, structure: { type: 'house', facing: 'E', houseVariant: 'balcony2F' } },
    { col: 20, row: 21, structure: { type: 'house', facing: 'E', houseVariant: 'balcony2F' } },
    // Hexagonal pavilion, bamboo grove, Taihu rockery, stone lanterns & canal flora
    { col: 24, row: 18, structure: { type: 'pavilion', pavilionVariant: 'hexagon', facing: 'W' } },
    { col: 25, row: 13, structure: { type: 'bamboo' } },
    { col: 25, row: 14, structure: { type: 'bamboo' } },
    { col: 25, row: 17, structure: { type: 'bamboo' } },
    { col: 23, row: 20, structure: { type: 'bamboo' } },
    { col: 23, row: 17, structure: { type: 'taihuRock' } },
    { col: 25, row: 20, structure: { type: 'taihuRock' } },
    { col: 22, row: 16, structure: { type: 'stoneLantern' } },
    { col: 23, row: 19, structure: { type: 'stoneLantern' } },
    { col: 24, row: 23, structure: { type: 'stoneLantern' } },
    { col: 22, row: 13, structure: { type: 'willow', facing: 'W' } },
    { col: 25, row: 15, structure: { type: 'peach' } },
    { col: 21, row: 16, structure: { type: 'lotus' } },
    { col: 21, row: 12, structure: { type: 'lotus' } },
    { col: 21, row: 22, structure: { type: 'lotus' } },
    { col: 22, row: 22, structure: { type: 'lotus' } },
    { col: 23, row: 24, structure: { type: 'lotus' } },
    { col: 21, row: 24, structure: { type: 'lotus' } },

    // ---- West Branch Canal (col 10) & Dense West Tea-Street / Bamboo Quarter (cols 5..9, rows 11..24) ----
    { col: 10, row: 17, structure: { type: 'flatBridge', facing: 'S' } },
    // 2-cell continuous 3-bend zigzag bridge across the west lotus recess (cols 9..10, row 20)
    { col: 9, row: 20, structure: { type: 'zigzagBridge', facing: 'S' } },
    { col: 10, row: 20, structure: { type: 'zigzagBridge', facing: 'S' } },
    { col: 10, row: 14, structure: { type: 'dock', facing: 'W' } },
    { col: 9, row: 17, structure: { type: 'paifang', facing: 'E' } },
    // 2 joined waterside corridors along West Peninsula waterfront
    { col: 9, row: 15, structure: { type: 'watersideCorridor', facing: 'E' } },
    { col: 9, row: 16, structure: { type: 'watersideCorridor', facing: 'E' } },
    // West teahouse, shop-residence longhouses & compact riverside cottages
    { col: 6, row: 15, structure: { type: 'teahouse', facing: 'S' } },
    { col: 6, row: 17, structure: { type: 'house', facing: 'E', houseVariant: 'shopResidence' } },
    { col: 6, row: 18, structure: { type: 'house', facing: 'E', houseVariant: 'shopResidence' } },
    { col: 6, row: 19, structure: { type: 'house', facing: 'E', houseVariant: 'shopResidence' } },
    { col: 7, row: 11, structure: { type: 'house', facing: 'S', houseVariant: 'balcony2F' } },
    { col: 8, row: 11, structure: { type: 'house', facing: 'S', houseVariant: 'balcony2F' } },
    { col: 9, row: 11, structure: { type: 'house', facing: 'S', houseVariant: 'balcony2F' } },
    { col: 7, row: 13, structure: { type: 'house', facing: 'S', houseVariant: 'cottage1F' } },
    { col: 8, row: 13, structure: { type: 'house', facing: 'S', houseVariant: 'cottage1F' } },
    { col: 5, row: 12, structure: { type: 'house', facing: 'E', houseVariant: 'cottage1F' } },
    { col: 5, row: 13, structure: { type: 'house', facing: 'E', houseVariant: 'cottage1F' } },
    { col: 5, row: 17, structure: { type: 'house', facing: 'E', houseVariant: 'cottage1F' } },
    { col: 5, row: 18, structure: { type: 'house', facing: 'E', houseVariant: 'cottage1F' } },
    { col: 6, row: 22, structure: { type: 'house', facing: 'N', houseVariant: 'balcony2F' } },
    { col: 7, row: 22, structure: { type: 'house', facing: 'N', houseVariant: 'balcony2F' } },
    { col: 8, row: 22, structure: { type: 'house', facing: 'N', houseVariant: 'balcony2F' } },
    { col: 6, row: 24, structure: { type: 'house', facing: 'N', houseVariant: 'cottage1F' } },
    { col: 7, row: 24, structure: { type: 'house', facing: 'N', houseVariant: 'cottage1F' } },
    { col: 8, row: 24, structure: { type: 'house', facing: 'N', houseVariant: 'cottage1F' } },
    // Classic west bank back-row infill (col 11)
    { col: 11, row: 12, structure: { type: 'house', facing: 'W', houseVariant: 'cottage1F' } },
    { col: 11, row: 13, structure: { type: 'house', facing: 'W', houseVariant: 'cottage1F' } },
    { col: 11, row: 14, structure: { type: 'house', facing: 'W', houseVariant: 'cottage1F' } },
    { col: 11, row: 18, structure: { type: 'house', facing: 'W', houseVariant: 'shopResidence' } },
    { col: 11, row: 19, structure: { type: 'house', facing: 'W', houseVariant: 'shopResidence' } },
    { col: 11, row: 22, structure: { type: 'house', facing: 'W', houseVariant: 'cottage1F' } },
    { col: 11, row: 23, structure: { type: 'house', facing: 'W', houseVariant: 'cottage1F' } },
    // Square pavilion, bamboo grove, Taihu rockery, stone lanterns & canal flora
    { col: 7, row: 20, structure: { type: 'pavilion', pavilionVariant: 'square', facing: 'E' } },
    { col: 5, row: 14, structure: { type: 'bamboo' } },
    { col: 5, row: 16, structure: { type: 'bamboo' } },
    { col: 5, row: 19, structure: { type: 'bamboo' } },
    { col: 5, row: 21, structure: { type: 'bamboo' } },
    { col: 8, row: 19, structure: { type: 'taihuRock' } },
    { col: 6, row: 20, structure: { type: 'taihuRock' } },
    { col: 8, row: 17, structure: { type: 'stoneLantern' } },
    { col: 8, row: 20, structure: { type: 'stoneLantern' } },
    { col: 9, row: 14, structure: { type: 'willow', facing: 'E' } },
    { col: 9, row: 22, structure: { type: 'willow', facing: 'E' } },
    { col: 6, row: 13, structure: { type: 'peach' } },
    { col: 9, row: 23, structure: { type: 'peach' } },
    { col: 10, row: 18, structure: { type: 'lotus' } },
    { col: 10, row: 15, structure: { type: 'lotus' } },
    { col: 10, row: 22, structure: { type: 'lotus' } },

    // ---- Southern Riverside Embankments (rows 25..26, flanking the open painted-boat canal cols 15..16) ----
    { col: 9, row: 25, structure: { type: 'house', facing: 'N', houseVariant: 'shopResidence' } },
    { col: 10, row: 25, structure: { type: 'house', facing: 'N', houseVariant: 'shopResidence' } },
    { col: 11, row: 25, structure: { type: 'house', facing: 'N', houseVariant: 'shopResidence' } },
    { col: 13, row: 25, structure: { type: 'watersideCorridor', facing: 'E' } },
    { col: 14, row: 25, structure: { type: 'watersideCorridor', facing: 'E' } },
    { col: 12, row: 26, structure: { type: 'willow', facing: 'E' } },
    { col: 8, row: 26, structure: { type: 'bamboo' } },
    { col: 18, row: 25, structure: { type: 'house', facing: 'N', houseVariant: 'balcony2F' } },
    { col: 19, row: 25, structure: { type: 'house', facing: 'N', houseVariant: 'balcony2F' } },
    { col: 20, row: 25, structure: { type: 'house', facing: 'N', houseVariant: 'balcony2F' } },
    { col: 22, row: 25, structure: { type: 'pavilion', pavilionVariant: 'square', facing: 'N' } },
    { col: 17, row: 26, structure: { type: 'willow', facing: 'W' } },
    { col: 23, row: 26, structure: { type: 'peach' } },
    { col: 21, row: 26, structure: { type: 'stoneLantern' } },
  ];

  for (const item of grandScrollPlacements) {
    const action = {
      kind: 'placeStructure' as const,
      col: item.col + V2_GRID_OFFSET,
      row: item.row + V2_GRID_OFFSET,
      structure: item.structure,
    };
    if (canApply(world, action).ok) {
      world = applyEdit(world, action);
    }
  }

  return shapePeninsulaScroll(world, 'default');
}

/** Session-only curated 21-style Jiangnan garden gallery; never replaces the player's default blueprint. */
export function createShowcaseTown(): JiangnanWorld {
  let world = createBaseWorld((c, r): TerrainType => {
    c -= V2_GRID_OFFSET;
    r -= V2_GRID_OFFSET;
    const inMainGarden = c >= 9 && c <= 21 && r >= 9 && r <= 23;
    const pond = c >= 10 && c <= 20 && r >= 18 && r <= 21;
    const inEastGarden = c >= 23 && c <= 25 && r >= 13 && r <= 23;
    const inPagodaIslet = c >= 24 && c <= 26 && r >= 9 && r <= 11;
    if (inPagodaIslet) return 'islet';
    if ((inMainGarden && !pond) || inEastGarden) return 'stoneBank';
    return 'water';
  });
  const placements: BlueprintPlacement[] = [];
  for (const [col, row, houseVariant] of [
    [11, 12, 'cottage1F'],
    [15, 10, 'balcony2F'],
    [19, 11, 'shopResidence'],
  ] as const) {
    for (const c of [col, col + 1]) {
      placements.push({ col: c, row, structure: { type: 'house', facing: 'S', houseVariant } });
    }
  }
  placements.push(
    // Jiangnan waterside & garden buildings (Step 14)
    { col: 12, row: 17, structure: { type: 'teahouse', facing: 'S' } },
    { col: 17, row: 17, structure: { type: 'operaStage', facing: 'S' } },
    { col: 9, row: 19, structure: { type: 'watersideCorridor', facing: 'E', offsetX: 1.8 } },
    { col: 13, row: 15, structure: { type: 'pavilion', facing: 'S', pavilionVariant: 'square' } },
    { col: 19, row: 14, structure: { type: 'pavilion', facing: 'S', pavilionVariant: 'hexagon' } },
    { col: 25, row: 10, structure: { type: 'pagoda', facing: 'S' } },
    // Courtyard walls & classic foliage
    { col: 10, row: 9, structure: { type: 'courtyardWall', facing: 'S', spanCells: 2, wallWindow: 'circle' } },
    { col: 17, row: 9, structure: { type: 'courtyardWall', facing: 'S', spanCells: 2, wallWindow: 'octagon' } },
    { col: 10, row: 14, structure: { type: 'peach' } },
    { col: 21, row: 16, structure: { type: 'willow', offsetX: 0.6 } },
    { col: 20, row: 22, structure: { type: 'peach' } },
    { col: 14, row: 21, structure: { type: 'lotus' } },
    { col: 20, row: 20, structure: { type: 'lotus' } },
    // Step 15: Three bridges side-by-side across the 6m east canal (col 22)
    { col: 22, row: 15, structure: { type: 'archBridge', facing: 'E' } },
    { col: 22, row: 17, structure: { type: 'zigzagBridge', facing: 'S' } },
    { col: 22, row: 19, structure: { type: 'flatBridge', facing: 'S' } },
    // Step 15: Paifang archway + waterside wooden dock
    { col: 15, row: 17, structure: { type: 'paifang', facing: 'S' } },
    { col: 15, row: 18, structure: { type: 'dock', facing: 'S' } },
    // Step 15: Bamboo grove, Taihu limestone rockeries & hexagonal stone lanterns
    { col: 11, row: 22, structure: { type: 'bamboo' } },
    { col: 12, row: 23, structure: { type: 'bamboo' } },
    { col: 18, row: 22, structure: { type: 'bamboo' } },
    { col: 24, row: 18, structure: { type: 'bamboo' } },
    { col: 14, row: 22, structure: { type: 'taihuRock', facing: 'S' } },
    { col: 16, row: 23, structure: { type: 'taihuRock', facing: 'E' } },
    { col: 24, row: 16, structure: { type: 'taihuRock', facing: 'W' } },
    { col: 13, row: 22, structure: { type: 'stoneLantern' } },
    { col: 15, row: 22, structure: { type: 'stoneLantern' } },
    { col: 17, row: 22, structure: { type: 'stoneLantern' } },
    { col: 14, row: 17, structure: { type: 'stoneLantern' } },
    { col: 21, row: 18, structure: { type: 'stoneLantern' } },
  );
  for (const p of placements) world = applyEdit(world, { kind: 'placeStructure', ...p, col: p.col + V2_GRID_OFFSET, row: p.row + V2_GRID_OFFSET });
  return world;
}
