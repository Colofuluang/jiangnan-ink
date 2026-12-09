import { createMulberry32 } from '../ai/localPoemEngine';
import { createBaseWorld, GRID_COLS, GRID_ROWS, JiangnanWorld, TerrainType } from '../world/grid';
import type { WaterwayArchetype } from './types';

export interface WaterwayGeometryStats {
  readonly waterCells: number;
  readonly stoneBankCells: number;
  readonly isletCells: number;
  readonly singleCellWaterPassages: number;
  readonly ferryNarrowCells: number;
  readonly landComponents: readonly number[];
  readonly waterRatio: number;
}
const FOUR_DIRS: ReadonlyArray<readonly [number, number]> = [[-1, 0], [1, 0], [0, -1], [0, 1]];

/** Long reaches turn only at broad bends; every main-river cross-section stays two cells wide. */
export function generateWaterwayWorld(archetype: WaterwayArchetype, seed: number): JiangnanWorld {
  if (archetype === 'blankWater') {
    return createBaseWorld(() => 'water');
  }
  if (archetype === 'blankBank') {
    return createBaseWorld((c, r) =>
      c >= 4 && c <= GRID_COLS - 5 && r >= 4 && r <= GRID_ROWS - 5 ? 'stoneBank' : 'water',
    );
  }
  const rng = createMulberry32((seed ^ 0x2f6e2b1) >>> 0);
  const grid: TerrainType[] = new Array(GRID_COLS * GRID_ROWS).fill('water');
  const shift = Math.floor(rng() * 3) - 1;
  const flip = rng() < 0.5 ? -1 : 1;
  const bank = (c: number, r: number, t: TerrainType): void => {
    if (c >= 0 && r >= 0 && c < GRID_COLS && r < GRID_ROWS) grid[r * GRID_COLS + c] = t;
  };
  const center = (r: number): number => 19 + shift + flip * (r < 14 ? -1 : r < 25 ? 0 : 1);
  for (let r = 6; r <= 33; r++) {
    const inset = r < 8 || r > 31 ? 2 : r < 10 || r > 29 ? 1 : 0;
    for (let c = center(r) - 12 + inset; c <= center(r) + 13 - inset; c++) bank(c, r, 'stoneBank');
  }
  for (let r = 4; r <= 35; r++) {
    const c = center(r);
    for (let x = Math.min(c, center(r - 1)); x <= Math.max(c, center(r - 1)) + 1; x++) bank(x, r, 'water');
    // A two-row elbow preserves the two-cell navigable corridor through every turn.
    if (center(r + 1) !== c) for (let x = Math.min(c, center(r + 1)); x <= Math.max(c, center(r + 1)) + 1; x++) bank(x, r, 'water');
  }
  const branch = (side: number, start: number, end: number, junction: number): void => {
    // One narrow parallel water alley divides a broad bank into two 4–6-cell-deep street blocks.
    // Both tips stop inside the bank, preserving one coherent peninsula on each river bank.
    for (let r = start; r <= end; r++) {
      const c = center(r) + side * 6 + (side > 0 ? 1 : 0);
      bank(c, r, 'water');
      if (r > start) {
        const previous = center(r - 1) + side * 6 + (side > 0 ? 1 : 0);
        for (let x = Math.min(c, previous); x <= Math.max(c, previous); x++) bank(x, r, 'water');
      }
    }
    const c = center(junction);
    for (let x = side < 0 ? c - 6 : c + 1; x <= (side < 0 ? c : c + 7); x++) bank(x, junction, 'water');
  };
  if (archetype === 'windingCanal') { branch(-flip, 9, 29, 17); branch(flip, 11, 30, 25); }
  else if (archetype === 'twinStreams') { branch(-flip, 9, 28, 13); branch(flip, 10, 30, 23); }
  else if (archetype === 'canalNetwork') { branch(-1, 9, 30, 16); branch(1, 9, 30, 27); }
  else {
    for (let r = 17; r <= 22; r++) for (let c = center(r) - 2; c <= center(r) + 3; c++) bank(c, r, 'water');
    branch(-flip, 9, 29, 12); branch(flip, 10, 30, 27);
  }
  const ic = archetype === 'clearLakeIslet' ? center(20) : 29 + shift;
  const ir = archetype === 'clearLakeIslet' ? 20 : 3;
  for (const [dc, dr] of [[0, 0], [-1, 0], [1, 0], [0, -1], [0, 1]]) bank(ic + dc!, ir + dr!, 'islet');
  return createBaseWorld((c, r) => grid[r * GRID_COLS + c] ?? 'water');
}

export function analyzeWaterwayGeometry(world: JiangnanWorld): WaterwayGeometryStats {
  const { cols, rows, cells } = world;
  let waterCells = 0;
  let stoneBankCells = 0;
  let isletCells = 0;
  let singleCellWaterPassages = 0;
  let ferryNarrowCells = 0;

  const at = (c: number, r: number): TerrainType | null => {
    if (c < 0 || c >= cols || r < 0 || r >= rows) return null;
    return cells[r * cols + c]?.terrain ?? null;
  };

  const visited = new Uint8Array(cols * rows);
  const landComponents: number[] = [];

  for (let r = 0; r < rows; r += 1) {
    for (let c = 0; c < cols; c += 1) {
      const idx = r * cols + c;
      const t = cells[idx]!.terrain;
      if (t === 'water') {
        waterCells += 1;
        const ewBank = at(c - 1, r) === 'stoneBank' && at(c + 1, r) === 'stoneBank';
        const nsBank = at(c, r - 1) === 'stoneBank' && at(c, r + 1) === 'stoneBank';
        if (ewBank || nsBank) {
          singleCellWaterPassages += 1;
          ferryNarrowCells += 1;
        } else {
          // 2-cell ferry narrow check
          const ew2 =
            at(c - 1, r) === 'stoneBank' &&
            at(c + 1, r) === 'water' &&
            at(c + 2, r) === 'stoneBank';
          const ns2 =
            at(c, r - 1) === 'stoneBank' &&
            at(c, r + 1) === 'water' &&
            at(c, r + 2) === 'stoneBank';
          if (ew2 || ns2) {
            ferryNarrowCells += 1;
          }
        }
      } else if (t === 'stoneBank') {
        stoneBankCells += 1;
        if (!visited[idx]) {
          let size = 0;
          const queue: number[] = [idx];
          visited[idx] = 1;
          for (let q = 0; q < queue.length; q += 1) {
            const curr = queue[q]!;
            size += 1;
            const cc = curr % cols;
            const cr = Math.floor(curr / cols);
            for (const [dc, dr] of FOUR_DIRS) {
              const nc = cc + dc;
              const nr = cr + dr;
              if (nc < 0 || nc >= cols || nr < 0 || nr >= rows) continue;
              const ni = nr * cols + nc;
              if (!visited[ni] && cells[ni]!.terrain === 'stoneBank') {
                visited[ni] = 1;
                queue.push(ni);
              }
            }
          }
          landComponents.push(size);
        }
      } else {
        isletCells += 1;
      }
    }
  }

  landComponents.sort((a, b) => b - a);
  return Object.freeze({
    waterCells,
    stoneBankCells,
    isletCells,
    singleCellWaterPassages,
    ferryNarrowCells,
    landComponents: Object.freeze(landComponents),
    waterRatio: waterCells / Math.max(1, cols * rows),
  });
}
