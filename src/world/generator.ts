import { createMulberry32, fnv1aHash } from '../ai/localPoemEngine';
import {
  applyEdit,
  canApply,
  CellStructure,
  createBaseWorld,
  Facing,
  getCell,
  getStructureFootprint,
  GRID_SIZE,
  V2_GRID_OFFSET,
  HouseVariant,
  JiangnanWorld,
  TerrainType,
} from './grid';

export type TownLayoutPreset =
  | 'crossCanal'
  | 'ringLakePagoda'
  | 'windingTeaGarden';

export interface TownLayoutInfo {
  readonly id: TownLayoutPreset;
  readonly label: string;
  readonly subtitle: string;
}

export const TOWN_LAYOUTS: readonly TownLayoutInfo[] = [
  {
    id: 'crossCanal',
    label: '双河十字水镇',
    subtitle: '十字穿城双河 · 四坊粉墙长屋 · 远洲古塔',
  },
  {
    id: 'ringLakePagoda',
    label: '环湖孤洲古塔',
    subtitle: '碧湖环抱孤洲 · 四岸曲桥水榭 · 望塔品茗',
  },
  {
    id: 'windingTeaGarden',
    label: '曲水茶街园林',
    subtitle: '曲水绕街茶肆 · 竹石戏台园林 · 画舫缓行',
  },
];

export interface GeneratedTownResult {
  readonly world: JiangnanWorld;
  readonly layout: TownLayoutInfo;
  readonly seed: number;
}

export function getTownLayoutInfo(id: TownLayoutPreset): TownLayoutInfo {
  return (
    TOWN_LAYOUTS.find((item) => item.id === id) ?? TOWN_LAYOUTS[0]!
  );
}

export function nextTownLayout(
  current: TownLayoutPreset | null,
): TownLayoutPreset {
  if (!current) {
    return TOWN_LAYOUTS[0]!.id;
  }
  const idx = TOWN_LAYOUTS.findIndex((item) => item.id === current);
  return TOWN_LAYOUTS[(idx + 1) % TOWN_LAYOUTS.length]!.id;
}

export function parseTownLayoutParam(
  raw: string | null,
): TownLayoutPreset | null {
  if (
    raw === 'crossCanal' ||
    raw === 'ringLakePagoda' ||
    raw === 'windingTeaGarden'
  ) {
    return raw;
  }
  return null;
}

const STREET_BUILDINGS = new Set(['house', 'teahouse', 'operaStage', 'watersideCorridor']);
const STREET_PASSABLE = new Set(['none', 'willow', 'peach', 'stoneLantern', 'paifang']);
function keepsGeneratorLane(world: JiangnanWorld, col: number, row: number, structure: CellStructure): boolean {
  const footprint = getStructureFootprint(col, row, structure);
  // Full footprints may never cover the front threshold of a previously placed street building.
  if (!STREET_PASSABLE.has(structure.type)) for (const cell of world.cells) {
    if (!STREET_BUILDINGS.has(cell.structure.type)) continue;
    const f = cell.structure.facing ?? 'S';
    const dc = f === 'E' ? 1 : f === 'W' ? -1 : 0, dr = f === 'S' ? 1 : f === 'N' ? -1 : 0;
    for (const p of getStructureFootprint(cell.col, cell.row, cell.structure)) {
      if (footprint.some(q => q.col === p.col + dc && q.row === p.row + dr)) return false;
    }
  }
  if (STREET_BUILDINGS.has(structure.type)) {
    const f = structure.facing ?? 'S';
    const dc = f === 'E' ? 1 : f === 'W' ? -1 : 0, dr = f === 'S' ? 1 : f === 'N' ? -1 : 0;
    for (const p of footprint) {
      const front = getCell(world, p.col + dc, p.row + dr);
      if (!front || (front.terrain !== 'water' && !STREET_PASSABLE.has(front.structure.type))) return false;
    }
  }
  return true;
}

function tryPlace(
  world: JiangnanWorld,
  col: number,
  row: number,
  structure: CellStructure,
): JiangnanWorld {
  const action = {
    kind: 'placeStructure' as const,
    col: col + V2_GRID_OFFSET,
    row: row + V2_GRID_OFFSET,
    structure,
  };
  if (!keepsGeneratorLane(world, action.col, action.row, structure) || !canApply(world, action).ok) {
    return world;
  }
  return applyEdit(world, action);
}

function pick<T>(rng: () => number, items: readonly T[]): T {
  const idx = Math.min(items.length - 1, Math.floor(rng() * items.length));
  return items[idx]!;
}

function isLand(world: JiangnanWorld, col: number, row: number): boolean {
  const cell = getCell(world, col + V2_GRID_OFFSET, row + V2_GRID_OFFSET);
  return cell !== null && (cell.terrain === 'stoneBank' || cell.terrain === 'islet');
}

function isWater(world: JiangnanWorld, col: number, row: number): boolean {
  const cell = getCell(world, col + V2_GRID_OFFSET, row + V2_GRID_OFFSET);
  return cell !== null && cell.terrain === 'water';
}

/**
 * Checks whether a bridge at (col, row) with given axis ('EW' spans East-West across N-S canal,
 * 'NS' spans North-South across E-W canal) has solid land abutments at both ends (1 or 2 cells wide).
 */
function canBridgeSpanCleanly(
  world: JiangnanWorld,
  col: number,
  row: number,
  axis: 'EW' | 'NS',
  spanCells: 1 | 2,
): boolean {
  if (axis === 'EW') {
    if (spanCells === 2) {
      return (
        isWater(world, col, row) &&
        isWater(world, col + 1, row) &&
        isLand(world, col - 1, row) &&
        isLand(world, col + 2, row)
      );
    }
    return (
      isWater(world, col, row) &&
      isLand(world, col - 1, row) &&
      isLand(world, col + 1, row)
    );
  }
  if (spanCells === 2) {
    return (
      isWater(world, col, row) &&
      isWater(world, col, row + 1) &&
      isLand(world, col, row - 1) &&
      isLand(world, col, row + 2)
    );
  }
  return (
    isWater(world, col, row) &&
    isLand(world, col, row - 1) &&
    isLand(world, col, row + 1)
  );
}

function tryPlaceSpanningBridge(
  world: JiangnanWorld,
  col: number,
  row: number,
  type: 'archBridge' | 'zigzagBridge' | 'flatBridge',
  axis: 'EW' | 'NS',
  spanCells: 1 | 2,
): JiangnanWorld {
  if (!canBridgeSpanCleanly(world, col, row, axis, spanCells)) {
    return world;
  }
  if (type === 'archBridge') {
    const facing: Facing = axis === 'EW' ? 'E' : 'S';
    return tryPlace(world, col, row, {
      type,
      facing,
      spanCells,
    });
  }
  const facing: Facing = axis === 'EW' ? 'S' : 'E';
  let next = tryPlace(world, col, row, { type, facing });
  if (spanCells === 2) {
    const col2 = axis === 'EW' ? col + 1 : col;
    const row2 = axis === 'NS' ? row + 1 : row;
    next = tryPlace(next, col2, row2, { type, facing });
  }
  return next;
}

function placeLonghouseRun(
  world: JiangnanWorld,
  cells: ReadonlyArray<readonly [number, number]>,
  facing: Facing,
  variant: HouseVariant,
): JiangnanWorld {
  let next = world;
  for (const [index, [col, row]] of cells.entries()) {
    if (index % 4 === 3) continue;
    next = tryPlace(next, col, row, {
      type: 'house',
      facing,
      houseVariant: variant,
    });
  }
  return next;
}

function placeCorridorRun(
  world: JiangnanWorld,
  cells: ReadonlyArray<readonly [number, number]>,
  facing: Facing,
): JiangnanWorld {
  let next = world;
  for (const [col, row] of cells) {
    next = tryPlace(next, col, row, {
      type: 'watersideCorridor',
      facing,
    });
  }
  return next;
}

/**
 * Populates subtle ecological & garden accents (willows, peach blossoms, bamboo,
 * Taihu rockeries, stone lanterns, courtyard walls, and lotus patches) across empty
 * cells while respecting spacing and canApply constraints.
 */
function scatterGardenAndFoliage(
  world: JiangnanWorld,
  rng: () => number,
  lotusBudget: number,
): JiangnanWorld {
  let next = world;
  const bankCandidates: Array<{ col: number; row: number; nearWater: boolean }> = [];
  const waterEdgeCandidates: Array<{ col: number; row: number }> = [];

  for (let row = 4; row < GRID_SIZE - 4; row += 1) {
    for (let col = 4; col < GRID_SIZE - 4; col += 1) {
      const cell = getCell(next, col + V2_GRID_OFFSET, row + V2_GRID_OFFSET);
      if (!cell || cell.structure.type !== 'none') {
        continue;
      }
      if (cell.terrain === 'stoneBank') {
        const nearWater =
          isWater(next, col - 1, row) ||
          isWater(next, col + 1, row) ||
          isWater(next, col, row - 1) ||
          isWater(next, col, row + 1);
        bankCandidates.push({ col, row, nearWater });
      } else if (cell.terrain === 'water') {
        const nearLand =
          isLand(next, col - 1, row) ||
          isLand(next, col + 1, row) ||
          isLand(next, col, row - 1) ||
          isLand(next, col, row + 1);
        if (nearLand) {
          waterEdgeCandidates.push({ col, row });
        }
      }
    }
  }

  // Deterministic Fisher-Yates shuffle
  const shuffle = <T>(arr: T[]): void => {
    for (let i = arr.length - 1; i > 0; i -= 1) {
      const j = Math.floor(rng() * (i + 1));
      const tmp = arr[i]!;
      arr[i] = arr[j]!;
      arr[j] = tmp;
    }
  };
  shuffle(bankCandidates);
  shuffle(waterEdgeCandidates);

  let willowCount = 0;
  let peachCount = 0;
  let bambooCount = 0;
  let rockCount = 0;
  let lanternCount = 0;

  for (const cand of bankCandidates) {
    if (
      willowCount >= 10 &&
      peachCount >= 8 &&
      bambooCount >= 8 &&
      rockCount >= 5 &&
      lanternCount >= 8
    ) {
      break;
    }
    const { col, row, nearWater } = cand;
    // Keep breathing room around existing trees/rocks/lanterns
    let crowded = false;
    for (let dr = -1; dr <= 1 && !crowded; dr += 1) {
      for (let dc = -1; dc <= 1; dc += 1) {
        if (dc === 0 && dr === 0) continue;
        const nb = getCell(next, col + dc + V2_GRID_OFFSET, row + dr + V2_GRID_OFFSET);
        if (
          nb &&
          (nb.structure.type === 'willow' ||
            nb.structure.type === 'peach' ||
            nb.structure.type === 'bamboo' ||
            nb.structure.type === 'taihuRock' ||
            nb.structure.type === 'stoneLantern')
        ) {
          crowded = true;
          break;
        }
      }
    }
    if (crowded) {
      continue;
    }

    if (nearWater && willowCount < 10 && rng() < 0.45) {
      const facing: Facing = isWater(next, col + 1, row)
        ? 'E'
        : isWater(next, col - 1, row)
          ? 'W'
          : isWater(next, col, row + 1)
            ? 'S'
            : 'N';
      next = tryPlace(next, col, row, { type: 'willow', facing });
      willowCount += 1;
    } else if (nearWater && lanternCount < 8 && rng() < 0.35) {
      next = tryPlace(next, col, row, { type: 'stoneLantern' });
      lanternCount += 1;
    } else if (!nearWater && bambooCount < 8 && rng() < 0.38) {
      next = tryPlace(next, col, row, { type: 'bamboo' });
      bambooCount += 1;
    } else if (peachCount < 8 && rng() < 0.34) {
      next = tryPlace(next, col, row, { type: 'peach' });
      peachCount += 1;
    } else if (!nearWater && rockCount < 5 && rng() < 0.28) {
      next = tryPlace(next, col, row, { type: 'taihuRock' });
      rockCount += 1;
    }
  }

  let lotusPlaced = 0;
  for (const cand of waterEdgeCandidates) {
    if (lotusPlaced >= lotusBudget) {
      break;
    }
    const { col, row } = cand;
    // Avoid blocking narrow 2-cell central navigable channels with lotus directly in front of bridges
    let nearBridgeOrDock = false;
    for (let dr = -1; dr <= 1 && !nearBridgeOrDock; dr += 1) {
      for (let dc = -1; dc <= 1; dc += 1) {
        const nb = getCell(next, col + dc + V2_GRID_OFFSET, row + dr + V2_GRID_OFFSET);
        if (
          nb &&
          (nb.structure.type === 'archBridge' ||
            nb.structure.type === 'zigzagBridge' ||
            nb.structure.type === 'flatBridge' ||
            nb.structure.type === 'dock')
        ) {
          nearBridgeOrDock = true;
          break;
        }
      }
    }
    if (nearBridgeOrDock) {
      continue;
    }
    const before = next;
    next = tryPlace(next, col, row, { type: 'lotus' });
    if (next !== before) {
      lotusPlaced += 1;
    }
  }

  return next;
}

/**
 * Deterministically infills compact Jiangnan residential rows (2-3 cell merged longhouses)
 * on remaining open stoneBank lanes while preserving 1-cell alleys and passing `canApply`.
 */
function infillCompactResidentialRows(
  world: JiangnanWorld,
  rng: () => number,
  targetBuiltRatio = 0.56,
): JiangnanWorld {
  const variants: readonly HouseVariant[] = [
    'cottage1F',
    'balcony2F',
    'shopResidence',
  ];
  let next = world;

  const countRatio = (w: JiangnanWorld): number => {
    let land = 0;
    let built = 0;
    for (const c of w.cells) {
      if (c.terrain === 'stoneBank') {
        land += 1;
        if (c.structure.type !== 'none') built += 1;
      }
    }
    return land > 0 ? built / land : 1;
  };

  if (countRatio(next) >= targetBuiltRatio) {
    return next;
  }

  // Scan alternate rows (preserving narrow 1-cell Jiangnan alleys between rows)
  for (let row = 5; row < GRID_SIZE - 5; row += 2) {
    if (countRatio(next) >= targetBuiltRatio) break;
    let col = 5;
    while (col < GRID_SIZE - 5) {
      const cell = getCell(next, col + V2_GRID_OFFSET, row + V2_GRID_OFFSET);
      if (!cell || cell.terrain !== 'stoneBank' || cell.structure.type !== 'none') {
        col += 1;
        continue;
      }
      // Check how many contiguous empty stoneBank cells exist on this row (cap at 3)
      const run: Array<readonly [number, number]> = [];
      let c = col;
      while (c < GRID_SIZE - 5 && run.length < 3) {
        const cur = getCell(next, c + V2_GRID_OFFSET, row + V2_GRID_OFFSET);
        if (!cur || cur.terrain !== 'stoneBank' || cur.structure.type !== 'none') break;
        run.push([c, row]);
        c += 1;
      }
      if (run.length >= 2) {
        const facing: Facing =
          isWater(next, col, row + 1) ? 'S' : isWater(next, col, row - 1) ? 'N' : row < 16 ? 'S' : 'N';
        next = placeLonghouseRun(next, run, facing, pick(rng, variants));
        col = c + 1; // leave 1-cell side alley
      } else {
        col += 1;
      }
    }
  }

  return next;
}

/**
 * Layout 1: 双河十字水镇 (Cross-Canal Water Town)
 * - 2-cell N-S main canal (cols 15..16) + 2-cell E-W cross canal (rows 15..16)
 * - Four densely built Jiangnan town quadrants + isolated northern pagoda islet
 * - Connected outer lake + bridge-free south main canal for Yangzhou painted boat
 */
function buildCrossCanalTown(rng: () => number): JiangnanWorld {
  const isletEast = rng() > 0.5;
  const isletColMin = isletEast ? 20 : 9;
  const isletColMax = isletEast ? 22 : 11;

  let world = createBaseWorld((col, row): TerrainType => {
    col -= V2_GRID_OFFSET;
    row -= V2_GRID_OFFSET;
    // Northern solitary pagoda islet
    if (
      col >= isletColMin &&
      col <= isletColMax &&
      row >= 3 &&
      row <= 5
    ) {
      return 'islet';
    }
    // Four quadrants separated by N-S canal (cols 15..16) and E-W canal (rows 15..16)
    const inNW = col >= 6 && col <= 14 && row >= 7 && row <= 14;
    const inNE = col >= 17 && col <= 25 && row >= 7 && row <= 14;
    const inSW = col >= 6 && col <= 14 && row >= 17 && row <= 24;
    const inSE = col >= 17 && col <= 25 && row >= 17 && row <= 24;
    if (inNW || inNE || inSW || inSE) {
      return 'stoneBank';
    }
    return 'water';
  });

  // 1. Solitary pagoda on northern islet + willow & stone lantern accents
  const pagodaCol = isletColMin + 1;
  world = tryPlace(world, pagodaCol, 4, { type: 'pagoda', facing: 'S' });
  world = tryPlace(world, isletColMin, 5, { type: 'willow', facing: 'S' });
  world = tryPlace(world, isletColMax, 5, { type: 'stoneLantern' });

  // 2. Bridges across the cross canals (2-cell zigzagBridge merges into 3-bend continuous zigzag bridge;
  //    south N-S canal rows >= 21 stay open for Yangzhou painted boat)
  world = tryPlaceSpanningBridge(world, 15, 11, 'archBridge', 'EW', 2);
  world = tryPlaceSpanningBridge(world, 15, 19, 'archBridge', 'EW', 2);
  world = tryPlaceSpanningBridge(world, 10, 15, 'zigzagBridge', 'NS', 2);
  world = tryPlaceSpanningBridge(world, 21, 15, 'flatBridge', 'NS', 2);

  // 3. Docks & paifang archways
  world = tryPlace(world, 15, 13, { type: 'dock', facing: 'W' });
  world = tryPlace(world, 16, 22, { type: 'dock', facing: 'E' });
  world = tryPlace(world, 14, 11, { type: 'paifang', facing: 'E' });
  world = tryPlace(world, 17, 19, { type: 'paifang', facing: 'W' });

  // 4. Dense merged waterfront longhouses along both N-S and E-W canals
  const houseVariants: readonly HouseVariant[] = [
    'cottage1F',
    'balcony2F',
    'shopResidence',
  ];
  const vNW = pick(rng, houseVariants);
  const vNE = pick(rng, houseVariants);
  const vSW = pick(rng, houseVariants);
  const vSE = pick(rng, houseVariants);

  world = placeLonghouseRun(world, [[14, 7], [14, 8], [14, 9], [14, 10]], 'E', vNW);
  world = placeLonghouseRun(world, [[17, 8], [17, 9], [17, 10], [17, 11]], 'W', vNE);
  world = placeLonghouseRun(world, [[14, 17], [14, 18], [14, 19], [14, 20]], 'E', vSW);
  world = placeLonghouseRun(world, [[17, 20], [17, 21], [17, 22], [17, 23]], 'W', vSE);

  // E-W canal waterfront rows & dense back-lane rows
  world = placeLonghouseRun(world, [[7, 14], [8, 14], [9, 14]], 'S', pick(rng, houseVariants));
  world = placeLonghouseRun(world, [[11, 14], [12, 14], [13, 14]], 'S', pick(rng, houseVariants));
  world = placeLonghouseRun(world, [[18, 14], [19, 14], [20, 14]], 'S', pick(rng, houseVariants));
  world = placeLonghouseRun(world, [[22, 14], [23, 14], [24, 14]], 'S', pick(rng, houseVariants));
  world = placeLonghouseRun(world, [[7, 17], [8, 17], [9, 17]], 'N', pick(rng, houseVariants));
  world = placeLonghouseRun(world, [[11, 17], [12, 17], [13, 17]], 'N', pick(rng, houseVariants));
  world = placeLonghouseRun(world, [[21, 17], [22, 17], [23, 17], [24, 17]], 'N', pick(rng, houseVariants));

  // Outer-perimeter compact residential rows
  world = placeLonghouseRun(world, [[7, 8], [8, 8], [9, 8], [10, 8]], 'S', pick(rng, houseVariants));
  world = placeLonghouseRun(world, [[20, 8], [21, 8], [22, 8], [23, 8]], 'S', pick(rng, houseVariants));
  world = placeLonghouseRun(world, [[7, 23], [8, 23], [9, 23], [10, 23]], 'N', pick(rng, houseVariants));
  world = placeLonghouseRun(world, [[20, 23], [21, 23], [22, 23], [23, 23]], 'N', pick(rng, houseVariants));
  world = placeLonghouseRun(world, [[7, 10], [7, 11], [7, 12]], 'E', pick(rng, houseVariants));
  world = placeLonghouseRun(world, [[24, 10], [24, 11], [24, 12]], 'W', pick(rng, houseVariants));
  world = placeLonghouseRun(world, [[7, 19], [7, 20], [7, 21]], 'E', pick(rng, houseVariants));
  world = placeLonghouseRun(world, [[24, 19], [24, 20], [24, 21]], 'W', pick(rng, houseVariants));

  // 5. Landmark Jiangnan buildings: teahouses, opera stage, waterside corridors, pavilions
  world = tryPlace(world, 11, 10, { type: 'teahouse', facing: 'E' });
  world = tryPlace(world, 19, 11, { type: 'teahouse', facing: 'S' });
  world = tryPlace(world, 19, 18, { type: 'operaStage', facing: 'W' });
  world = placeCorridorRun(world, [[14, 21], [14, 22], [14, 23]], 'E');
  world = placeCorridorRun(world, [[17, 13], [18, 13], [19, 13]], 'S');
  world = tryPlace(world, 9, 10, { type: 'pavilion', pavilionVariant: 'square' });
  world = tryPlace(world, 22, 20, { type: 'pavilion', pavilionVariant: 'hexagon' });

  // 6. Courtyard walls & garden clusters
  world = tryPlace(world, 12, 12, { type: 'courtyardWall', facing: 'E', wallWindow: 'octagon' });
  world = tryPlace(world, 20, 19, { type: 'courtyardWall', facing: 'N', wallWindow: 'circle' });
  world = tryPlace(world, 8, 21, { type: 'bamboo' });
  world = tryPlace(world, 9, 21, { type: 'taihuRock' });
  world = tryPlace(world, 10, 21, { type: 'stoneLantern' });
  world = tryPlace(world, 22, 10, { type: 'bamboo' });
  world = tryPlace(world, 23, 10, { type: 'taihuRock' });

  // 7. Compact infill + seeded ecological accents
  world = infillCompactResidentialRows(world, rng, 0.56);
  world = scatterGardenAndFoliage(world, rng, 8);
  return world;
}

/**
 * Layout 2: 环湖孤洲古塔 (Ring-Lake & Solitary Pagoda Islet)
 * - Central open lake (cols 11..20, rows 10..19) with solitary central pagoda islet
 * - Four densely built surrounding ring banks linked by arch/zigzag/flat bridges over 2-cell radial canals
 */
function buildRingLakePagodaTown(rng: () => number): JiangnanWorld {
  const shiftX = rng() > 0.5 ? 0 : -1;

  let world = createBaseWorld((col, row): TerrainType => {
    col -= V2_GRID_OFFSET;
    row -= V2_GRID_OFFSET;
    const cx = 15.5 + shiftX * 0.5;
    const cy = 14.5;
    // Central pagoda islet (3x3 rounded)
    if (
      col >= 14 + shiftX &&
      col <= 16 + shiftX &&
      row >= 13 &&
      row <= 15
    ) {
      return 'islet';
    }
    // Four surrounding ring banks with 2-cell radial channels on N/S/E/W
    const inNorthBank = col >= 7 && col <= 24 && row >= 5 && row <= 9 && (col < 15 || col > 16);
    const inSouthBank = col >= 7 && col <= 24 && row >= 20 && row <= 24 && (col < 15 || col > 16);
    const inWestBank = col >= 5 && col <= 10 && row >= 10 && row <= 19 && (row < 14 || row > 15);
    const inEastBank = col >= 21 && col <= 26 && row >= 10 && row <= 19 && (row < 14 || row > 15);
    // Slight organic corner trim for circular lake feel
    const dist = Math.hypot(col - cx, row - cy);
    if (dist > 4.2 && (inNorthBank || inSouthBank || inWestBank || inEastBank)) {
      return 'stoneBank';
    }
    return 'water';
  });

  // 1. Central 7-story octagonal pagoda + island willows, peach, rock & lantern
  world = tryPlace(world, 15 + shiftX, 14, { type: 'pagoda', facing: 'S' });
  world = tryPlace(world, 14 + shiftX, 15, { type: 'willow', facing: 'S' });
  world = tryPlace(world, 16 + shiftX, 15, { type: 'peach' });
  world = tryPlace(world, 14 + shiftX, 13, { type: 'taihuRock' });
  world = tryPlace(world, 16 + shiftX, 13, { type: 'stoneLantern' });

  // 2. Bridges spanning radial channels (2-cell zigzagBridge merges into 3-bend continuous zigzag bridge;
  //    keep south channel row 22..24 open for painted boat)
  world = tryPlaceSpanningBridge(world, 15, 7, 'archBridge', 'EW', 2);
  world = tryPlaceSpanningBridge(world, 15, 20, 'archBridge', 'EW', 2);
  world = tryPlaceSpanningBridge(world, 8, 14, 'zigzagBridge', 'NS', 2);
  world = tryPlaceSpanningBridge(world, 22, 14, 'flatBridge', 'NS', 2);

  // 3. Docks & paifang overlooking the lake
  world = tryPlace(world, 12, 10, { type: 'dock', facing: 'N' });
  world = tryPlace(world, 19, 19, { type: 'dock', facing: 'S' });
  world = tryPlace(world, 14, 20, { type: 'paifang', facing: 'E' });
  world = tryPlace(world, 17, 7, { type: 'paifang', facing: 'W' });

  // 4. Lakefront corridors, opera stage, teahouses & pavilions
  world = placeCorridorRun(world, [[11, 9], [12, 9], [13, 9]], 'S');
  world = placeCorridorRun(world, [[18, 20], [19, 20], [20, 20]], 'N');
  world = tryPlace(world, 10, 12, { type: 'operaStage', facing: 'E' });
  world = tryPlace(world, 21, 11, { type: 'teahouse', facing: 'W' });
  world = tryPlace(world, 10, 21, { type: 'teahouse', facing: 'N' });
  world = tryPlace(world, 22, 17, { type: 'pavilion', pavilionVariant: 'hexagon' });
  world = tryPlace(world, 8, 17, { type: 'pavilion', pavilionVariant: 'square' });

  // 5. Dense ring-shore houses (double rows of merged longhouses around all 4 shores)
  const houseVariants: readonly HouseVariant[] = [
    'cottage1F',
    'balcony2F',
    'shopResidence',
  ];
  world = placeLonghouseRun(world, [[18, 9], [19, 9], [20, 9], [21, 9]], 'S', pick(rng, houseVariants));
  world = placeLonghouseRun(world, [[9, 7], [10, 7], [11, 7], [12, 7]], 'S', pick(rng, houseVariants));
  world = placeLonghouseRun(world, [[18, 6], [19, 6], [20, 6], [21, 6]], 'S', pick(rng, houseVariants));
  world = placeLonghouseRun(world, [[9, 5], [10, 5], [11, 5], [12, 5]], 'S', pick(rng, houseVariants));
  world = placeLonghouseRun(world, [[11, 22], [12, 22], [13, 22]], 'N', pick(rng, houseVariants));
  world = placeLonghouseRun(world, [[19, 22], [20, 22], [21, 22], [22, 22]], 'N', pick(rng, houseVariants));
  world = placeLonghouseRun(world, [[10, 24], [11, 24], [12, 24], [13, 24]], 'N', pick(rng, houseVariants));
  world = placeLonghouseRun(world, [[18, 24], [19, 24], [20, 24], [21, 24]], 'N', pick(rng, houseVariants));
  world = placeLonghouseRun(world, [[7, 10], [7, 11], [7, 12], [7, 13]], 'E', pick(rng, houseVariants));
  world = placeLonghouseRun(world, [[5, 11], [5, 12], [5, 13]], 'E', pick(rng, houseVariants));
  world = placeLonghouseRun(world, [[6, 16], [6, 17], [6, 18], [6, 19]], 'E', pick(rng, houseVariants));
  world = placeLonghouseRun(world, [[24, 10], [24, 11], [24, 12], [24, 13]], 'W', pick(rng, houseVariants));
  world = placeLonghouseRun(world, [[26, 11], [26, 12], [26, 13]], 'W', pick(rng, houseVariants));
  world = placeLonghouseRun(world, [[25, 16], [25, 17], [25, 18], [25, 19]], 'W', pick(rng, houseVariants));

  // 6. Garden walls, bamboo, Taihu rockeries & stone lanterns
  world = tryPlace(world, 23, 18, { type: 'courtyardWall', facing: 'W', wallWindow: 'circle' });
  world = tryPlace(world, 8, 18, { type: 'courtyardWall', facing: 'E', wallWindow: 'octagon' });
  world = tryPlace(world, 23, 7, { type: 'bamboo' });
  world = tryPlace(world, 22, 7, { type: 'taihuRock' });
  world = tryPlace(world, 8, 22, { type: 'bamboo' });
  world = tryPlace(world, 9, 22, { type: 'stoneLantern' });

  world = infillCompactResidentialRows(world, rng, 0.55);
  world = scatterGardenAndFoliage(world, rng, 10);
  return world;
}

/**
 * Layout 3: 曲水茶街园林 (Winding-Canal Tea Street & Classical Garden)
 * - S-curved 2-cell main canal winding N -> center -> SE + calm garden lotus branch bay
 * - Densely packed tea-street quarter along west/central bend + classical bamboo/rock/stage garden
 * - 2-cell multi-segment zigzag bridge across the garden lotus pond (keeping main canal open)
 */
function buildWindingTeaGardenTown(rng: () => number): JiangnanWorld {
  const mirror = rng() > 0.5 ? 1 : -1;
  const canalCenterAtRow = (row: number): number => {
    if (row < 11) return 15 - mirror * 2;
    if (row < 14) return 15 - mirror * 1;
    if (row < 18) return 15;
    if (row < 21) return 15 + mirror * 1;
    return 15 + mirror * 2;
  };

  const isletColMin = mirror === 1 ? 6 : 23;
  const isletColMax = isletColMin + 2;
  const branchCol = mirror === 1 ? 21 : 10;
  const branchBayCol = mirror === 1 ? 22 : 9;

  let world = createBaseWorld((col, row): TerrainType => {
    col -= V2_GRID_OFFSET;
    row -= V2_GRID_OFFSET;
    // Distant pagoda islet in northern outer lake
    if (col >= isletColMin && col <= isletColMax && row >= 4 && row <= 6) {
      return 'islet';
    }
    // Main town footprint (cols 6..25, rows 8..24) carved by S-curved 2-cell main canal
    if (col >= 6 && col <= 25 && row >= 8 && row <= 24) {
      const c = canalCenterAtRow(row);
      const inMainCanal = col === c || col === c + 1;
      // Garden branch canal (widened to 2 cells at rows 12..14 for a multi-segment zigzag bridge + lotus)
      const inBranchCanal =
        (col === branchCol && row >= 11 && row <= 21) ||
        (col === branchBayCol && row >= 12 && row <= 14) ||
        (row === 16 &&
          col >= Math.min(c + 1, branchCol) &&
          col <= Math.max(c, branchCol));
      if (!inMainCanal && !inBranchCanal) {
        return 'stoneBank';
      }
    }
    return 'water';
  });

  // 1. Solitary pagoda on northern islet
  world = tryPlace(world, isletColMin + 1, 5, { type: 'pagoda', facing: 'S' });
  world = tryPlace(world, isletColMin, 6, { type: 'willow', facing: 'S' });
  world = tryPlace(world, isletColMax, 6, { type: 'stoneLantern' });

  // 2. Bridges along the winding canal & garden branch (2-cell zigzagBridge merges into 3-bend continuous zigzag!)
  const cTop = canalCenterAtRow(9);
  const cMid = canalCenterAtRow(15);

  world = tryPlaceSpanningBridge(world, cTop, 9, 'archBridge', 'EW', 2);
  world = tryPlaceSpanningBridge(world, cMid, 15, 'archBridge', 'EW', 2);
  const zigStartCol = Math.min(branchCol, branchBayCol);
  world = tryPlaceSpanningBridge(world, zigStartCol, 13, 'zigzagBridge', 'EW', 2);
  world = tryPlaceSpanningBridge(world, branchCol, 18, 'flatBridge', 'EW', 1);

  // 3. Docks & paifang marking tea street entrance
  world = tryPlace(world, cMid, 17, { type: 'dock', facing: 'W' });
  world = tryPlace(world, cTop + 1, 10, { type: 'dock', facing: 'E' });
  world = tryPlace(world, cMid - 1, 15, { type: 'paifang', facing: 'E' });
  world = tryPlace(world, cMid + 2, 15, { type: 'paifang', facing: 'W' });

  // 4. Dense tea-street commercial quarter (teahouses, shop-residences, balcony2F, waterside corridors)
  const teaSideOffset = mirror === 1 ? -1 : 2;
  const teaFacing: Facing = mirror === 1 ? 'E' : 'W';
  const gardenSideCol = mirror === 1 ? 23 : 8;
  const gardenFacing: Facing = mirror === 1 ? 'W' : 'E';

  world = placeLonghouseRun(
    world,
    [
      [cMid + teaSideOffset, 12],
      [cMid + teaSideOffset, 13],
      [cMid + teaSideOffset, 14],
    ],
    teaFacing,
    'shopResidence',
  );
  world = placeLonghouseRun(
    world,
    [
      [cMid + teaSideOffset, 18],
      [cMid + teaSideOffset, 19],
      [cMid + teaSideOffset, 20],
    ],
    teaFacing,
    'balcony2F',
  );
  world = placeCorridorRun(
    world,
    [
      [cMid + (mirror === 1 ? 2 : -1), 11],
      [cMid + (mirror === 1 ? 2 : -1), 12],
      [cMid + (mirror === 1 ? 2 : -1), 13],
    ],
    mirror === 1 ? 'W' : 'E',
  );

  // Teahouses along tea street
  world = tryPlace(world, mirror === 1 ? 10 : 19, 12, {
    type: 'teahouse',
    facing: teaFacing,
  });
  world = tryPlace(world, mirror === 1 ? 10 : 19, 18, {
    type: 'teahouse',
    facing: 'S',
  });

  // Dense back-lane & northern/southern waterfront longhouses
  const laneCol = mirror === 1 ? 8 : 23;
  const outerLaneCol = mirror === 1 ? 6 : 25;
  world = placeLonghouseRun(
    world,
    [
      [laneCol, 14],
      [laneCol, 15],
      [laneCol, 16],
    ],
    teaFacing,
    'cottage1F',
  );
  world = placeLonghouseRun(
    world,
    [
      [outerLaneCol, 10],
      [outerLaneCol, 11],
      [outerLaneCol, 12],
      [outerLaneCol, 13],
    ],
    teaFacing,
    'balcony2F',
  );
  world = placeLonghouseRun(
    world,
    [
      [outerLaneCol, 17],
      [outerLaneCol, 18],
      [outerLaneCol, 19],
      [outerLaneCol, 20],
    ],
    teaFacing,
    'shopResidence',
  );
  // North & south waterfront stretches
  world = placeLonghouseRun(
    world,
    [
      [7, 9],
      [8, 9],
      [9, 9],
      [10, 9],
    ],
    'S',
    'balcony2F',
  );
  world = placeLonghouseRun(
    world,
    [
      [19, 9],
      [20, 9],
      [21, 9],
      [22, 9],
    ],
    'S',
    'shopResidence',
  );
  world = placeLonghouseRun(
    world,
    [
      [8, 22],
      [9, 22],
      [10, 22],
      [11, 22],
    ],
    'N',
    'balcony2F',
  );
  world = placeLonghouseRun(
    world,
    [
      [21, 23],
      [22, 23],
      [23, 23],
      [24, 23],
    ],
    'N',
    'cottage1F',
  );

  // 5. Classical Jiangnan garden quarter (opera stage, pavilions, bamboo, Taihu rock, stone lanterns)
  world = tryPlace(world, gardenSideCol, 15, {
    type: 'operaStage',
    facing: gardenFacing,
  });
  world = tryPlace(world, gardenSideCol, 11, {
    type: 'pavilion',
    pavilionVariant: 'hexagon',
  });
  world = tryPlace(world, gardenSideCol, 20, {
    type: 'pavilion',
    pavilionVariant: 'square',
  });
  world = tryPlace(world, gardenSideCol + (mirror === 1 ? 1 : -1), 12, {
    type: 'bamboo',
  });
  world = tryPlace(world, gardenSideCol + (mirror === 1 ? 1 : -1), 13, {
    type: 'taihuRock',
  });
  world = tryPlace(world, gardenSideCol + (mirror === 1 ? 1 : -1), 18, {
    type: 'bamboo',
  });
  world = tryPlace(world, gardenSideCol, 17, {
    type: 'stoneLantern',
  });
  world = tryPlace(world, gardenSideCol, 13, {
    type: 'courtyardWall',
    facing: gardenFacing,
    wallWindow: 'octagon',
  });

  // Compact residential infill + ecological accents
  world = infillCompactResidentialRows(world, rng, 0.56);
  world = scatterGardenAndFoliage(world, rng, 9);
  return world;
}

/**
 * Generates a deterministic 40×40 Jiangnan water-town world for the chosen classic layout
 * and seed. Every placement passes through `canApply` so implicit 2-cell footprints (teahouse),
 * single-pagoda islets, and bridge abutment rules are guaranteed valid.
 */
export function generateJiangnanTown(
  layoutId: TownLayoutPreset,
  seedInput: number | string,
): GeneratedTownResult {
  const layout = getTownLayoutInfo(layoutId);
  const seed =
    typeof seedInput === 'number' && Number.isFinite(seedInput)
      ? seedInput >>> 0
      : fnv1aHash(`${layoutId}|${String(seedInput)}`);
  const rng = createMulberry32(seed);

  let world: JiangnanWorld;
  switch (layoutId) {
    case 'crossCanal':
      world = buildCrossCanalTown(rng);
      break;
    case 'ringLakePagoda':
      world = buildRingLakePagodaTown(rng);
      break;
    case 'windingTeaGarden':
      world = buildWindingTeaGardenTown(rng);
      break;
  }

  return { world: shapePeninsulaScroll(world, layoutId), layout, seed };
}

/** Visual scroll composition only: connected banks, intimate water lanes and open outer harbours. */
export function shapePeninsulaScroll(source: JiangnanWorld, preset: TownLayoutPreset | 'default'): JiangnanWorld {
  let world = source;
  const reserved = new Set<number>();
  for (const cell of source.cells) if (cell.structure.type !== 'none') {
    for (const p of getStructureFootprint(cell.col, cell.row, cell.structure)) reserved.add(p.row * source.cols + p.col);
  }
  const terrain = (col: number, row: number, value: TerrainType, carveHouse = false): void => {
    const x = col + V2_GRID_OFFSET, z = row + V2_GRID_OFFSET, index = z * source.cols + x;
    const cell = world.cells[index];
    if (!cell || cell.terrain === 'islet' || cell.terrain === value) return;
    const removeHouse = carveHouse && cell.structure.type === 'house' && (cell.structure.spanCells ?? 1) === 1;
    if (reserved.has(index) && !removeHouse) return;
    const cells = [...world.cells]; cells[index] = { ...cell, terrain: value, structure: removeHouse ? { type: 'none' } : cell.structure }; world = { ...world, cells };
  };
  if (preset === 'default') {
    // Join side quarters by headlands; the classic central river stays untouched.
    for (const [lo, hi] of [[6, 25]]) for (let c = lo!; c <= hi!; c++) terrain(c, 10, 'stoneBank');
    for (let r = 12; r <= 24; r++) {
      const west = r < 16 ? 5 : r < 21 ? 4 : 5;
      const east = r < 15 ? 26 : r < 20 ? 27 : 26;
      terrain(west, r, 'stoneBank'); terrain(east, r, 'stoneBank');
    }
    for (const [c, r] of [[9, 16], [9, 17], [9, 18], [22, 14], [22, 15], [22, 16]]) terrain(c!, r!, 'water');
  } else if (preset === 'crossCanal') {
    for (let r = 7; r <= 24; r++) {
      const edge = r < 12 ? 6 : r < 20 ? 5 : 6;
      terrain(edge, r, 'stoneBank'); terrain(31 - edge, r, 'stoneBank');
    }
    for (let c = 12; c <= 18; c++) terrain(c, 6, 'stoneBank');
    for (const c of [5, 6, 25, 26]) for (const r of [15, 16]) terrain(c, r, 'stoneBank');
    // Keep the broad cross-river boat reach; a winding one-cell lane cuts through the west garden.
    for (let r = 8; r <= 14; r++) terrain(5, r, 'stoneBank');
    for (const [c, r] of [[6,8],[6,9],[6,10],[7,10],[7,11],[7,12],[6,12],[6,13],[6,14]]) terrain(c!, r!, 'water', true);
  } else if (preset === 'ringLakePagoda') {
    // A continuous C-shaped lake peninsula opens south into a deep-water harbour.
    for (const r of [5, 6]) for (const c of [14, 15, 16, 17]) terrain(c, r, 'stoneBank');
    for (const [c0, c1] of [[7, 10], [21, 24]]) {
      for (const r of [9, 10, 19, 20]) for (let c = c0!; c <= c1!; c++) terrain(c, r, 'stoneBank');
    }
    for (let c = 6; c <= 25; c++) terrain(c, c < 11 || c > 20 ? 6 : 5, 'stoneBank');
    for (const r of [8, 9]) terrain(16, r, 'stoneBank');
    for (const c of [6, 7, 9, 10, 21, 23, 24, 25]) terrain(c, 15, 'stoneBank');
    for (const c of [5, 26]) for (const r of [14, 15]) terrain(c, r, 'stoneBank');
  } else {
    for (let r = 8; r <= 24; r++) {
      const edge = r < 12 ? 6 : r < 19 ? 5 : 6;
      terrain(edge, r, 'stoneBank'); terrain(31 - edge, r, 'stoneBank');
    }

  }
  // Warm punctuation on empty shore cells, never on reserved house footprints.
  let lamps = world.cells.filter(c => c.structure.type === 'stoneLantern').length;
  for (let r = 7; r <= 25 && lamps < 20; r++) for (let c = 5; c <= 27 && lamps < 20; c++) {
    const cell = getCell(world, c + V2_GRID_OFFSET, r + V2_GRID_OFFSET);
    if (cell?.terrain !== 'stoneBank' || cell.structure.type !== 'none' || (c + r) % 3) continue;
    if (![[c - 1, r], [c + 1, r], [c, r - 1], [c, r + 1]].some(([x, z]) => isWater(world, x!, z!))) continue;
    const next = tryPlace(world, c, r, { type: 'stoneLantern' });
    if (next !== world) { world = next; lamps++; }
  }
  for (const [c, r] of preset === 'default' ? [[7, 27], [24, 27]] : preset === 'ringLakePagoda' ? [[9, 25], [23, 25]] : [[8, 25], [23, 25]]) {
    if (isWater(world, c!, r!) && isLand(world, c!, r! - 1)) world = tryPlace(world, c!, r!, { type: 'dock', facing: 'S' });
  }
  return world;
}
