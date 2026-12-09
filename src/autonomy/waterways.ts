import { createMulberry32 } from '../ai/localPoemEngine';
import {
  createBaseWorld,
  GRID_COLS,
  GRID_ROWS,
  JiangnanWorld,
  TerrainType,
} from '../world/grid';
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

const FOUR_DIRS: ReadonlyArray<readonly [number, number]> = [
  [-1, 0],
  [1, 0],
  [0, -1],
  [0, 1],
];

function inGrid(col: number, row: number): boolean {
  return col >= 0 && col < GRID_COLS && row >= 0 && row < GRID_ROWS;
}

function idxOf(col: number, row: number): number {
  return row * GRID_COLS + col;
}

/**
 * Carves a 1-cell (optionally 2-cell at bends) meandering water channel through the terrain buffer.
 */
function carveChannel(
  grid: TerrainType[],
  points: ReadonlyArray<readonly [number, number]>,
  widenEvery: number,
): void {
  for (let i = 0; i < points.length; i += 1) {
    const [c, r] = points[i]!;
    if (!inGrid(c, r)) continue;
    grid[idxOf(c, r)] = 'water';
    if (widenEvery > 0 && i > 2 && i < points.length - 3 && i % widenEvery === 0) {
      const next = points[i + 1];
      if (next) {
        const dc = next[0] - c;
        const dr = next[1] - r;
        const wc = dr !== 0 ? c + 1 : c;
        const wr = dc !== 0 ? r + 1 : r;
        if (inGrid(wc, wr)) {
          grid[idxOf(wc, wr)] = 'water';
        }
      }
    }
  }
}

/**
 * Generates an organic 4-connected meandering path from rowStart to rowEnd (or colStart to colEnd).
 */
function buildMeanderVertical(
  baseCol: number,
  rowStart: number,
  rowEnd: number,
  amp: number,
  freq: number,
  phase: number,
): Array<readonly [number, number]> {
  const pts: Array<readonly [number, number]> = [];
  let prevCol: number | null = null;
  for (let row = rowStart; row <= rowEnd; row += 1) {
    const t = (row - rowStart) / Math.max(1, rowEnd - rowStart);
    const col = Math.max(
      5,
      Math.min(
        GRID_COLS - 6,
        Math.round(baseCol + Math.sin(t * Math.PI * freq + phase) * amp),
      ),
    );
    if (prevCol !== null && prevCol !== col) {
      const step = col > prevCol ? 1 : -1;
      for (let c: number = prevCol; c !== col; c += step) {
        pts.push([c, row - 1]);
      }
    }
    pts.push([col, row]);
    prevCol = col;
  }
  return pts;
}

function buildMeanderHorizontal(
  baseRow: number,
  colStart: number,
  colEnd: number,
  amp: number,
  freq: number,
  phase: number,
): Array<readonly [number, number]> {
  const pts: Array<readonly [number, number]> = [];
  let prevRow: number | null = null;
  for (let col = colStart; col <= colEnd; col += 1) {
    const t = (col - colStart) / Math.max(1, colEnd - colStart);
    const row = Math.max(
      5,
      Math.min(
        GRID_ROWS - 6,
        Math.round(baseRow + Math.sin(t * Math.PI * freq + phase) * amp),
      ),
    );
    if (prevRow !== null && prevRow !== row) {
      const step = row > prevRow ? 1 : -1;
      for (let r: number = prevRow; r !== row; r += step) {
        pts.push([col - 1, r]);
      }
    }
    pts.push([col, row]);
    prevRow = row;
  }
  return pts;
}

/**
 * Places a classic organic 5-cell river islet surrounded by a clear water moat.
 */
function placeDistantIslet(grid: TerrainType[], centerCol: number, centerRow: number): void {
  // Ensure a 2-cell water moat around the islet so it stays a true distant islet
  for (let dr = -3; dr <= 3; dr += 1) {
    for (let dc = -3; dc <= 3; dc += 1) {
      const c = centerCol + dc;
      const r = centerRow + dr;
      if (!inGrid(c, r)) continue;
      if (Math.abs(dc) + Math.abs(dr) <= 3) {
        grid[idxOf(c, r)] = 'water';
      }
    }
  }
  const isletOffsets: ReadonlyArray<readonly [number, number]> = [
    [0, 0],
    [-1, 0],
    [1, 0],
    [0, -1],
    [0, 1],
  ];
  for (const [dc, dr] of isletOffsets) {
    const c = centerCol + dc;
    const r = centerRow + dr;
    if (inGrid(c, r)) {
      grid[idxOf(c, r)] = 'islet';
    }
  }
}

/**
 * Removes tiny detached stoneBank fragments and keeps at most `maxComponents` coherent peninsulas.
 */
function pruneTinyLandFragments(grid: TerrainType[], maxComponents = 2, minCells = 24): void {
  const visited = new Uint8Array(GRID_COLS * GRID_ROWS);
  const components: Array<number[]> = [];

  for (let i = 0; i < grid.length; i += 1) {
    if (grid[i] !== 'stoneBank' || visited[i]) continue;
    const comp: number[] = [];
    const queue: number[] = [i];
    visited[i] = 1;
    for (let q = 0; q < queue.length; q += 1) {
      const curr = queue[q]!;
      comp.push(curr);
      const col = curr % GRID_COLS;
      const row = Math.floor(curr / GRID_COLS);
      for (const [dc, dr] of FOUR_DIRS) {
        const nc = col + dc;
        const nr = row + dr;
        if (!inGrid(nc, nr)) continue;
        const ni = idxOf(nc, nr);
        if (!visited[ni] && grid[ni] === 'stoneBank') {
          visited[ni] = 1;
          queue.push(ni);
        }
      }
    }
    components.push(comp);
  }

  components.sort((a, b) => b.length - a.length);
  for (let i = 0; i < components.length; i += 1) {
    const comp = components[i]!;
    if (i >= maxComponents || comp.length < minCells) {
      for (const cellIdx of comp) {
        grid[cellIdx] = 'water';
      }
    }
  }

  // Smooth out isolated 1-cell peninsulas sticking out on 3 sides of water (reduces jagged pixel noise)
  for (let pass = 0; pass < 1; pass += 1) {
    const toWater: number[] = [];
    for (let row = 1; row < GRID_ROWS - 1; row += 1) {
      for (let col = 1; col < GRID_COLS - 1; col += 1) {
        const i = idxOf(col, row);
        if (grid[i] !== 'stoneBank') continue;
        let bankNeighbors = 0;
        for (const [dc, dr] of FOUR_DIRS) {
          if (grid[idxOf(col + dc, row + dr)] === 'stoneBank') bankNeighbors += 1;
        }
        if (bankNeighbors <= 1) {
          toWater.push(i);
        }
      }
    }
    for (const i of toWater) {
      grid[i] = 'water';
    }
  }
}

/**
 * Generates one of four natural Jiangnan waterway archetypes on the 40x40 grid.
 * Emphasizes coherent curving peninsulas + 1-2 cell meandering narrow water alleys +
 * clean ferry narrows + open outer harbor + a distant river islet.
 */
export function generateWaterwayWorld(
  archetype: WaterwayArchetype,
  seed: number,
): JiangnanWorld {
  const rng = createMulberry32((seed ^ 0x2f6e2b1) >>> 0);
  const grid: TerrainType[] = new Array<TerrainType>(GRID_COLS * GRID_ROWS).fill('water');

  const phaseA = rng() * Math.PI * 2;
  const phaseB = rng() * Math.PI * 2;
  const shiftX = Math.round((rng() - 0.5) * 2.2);
  const shiftZ = Math.round((rng() - 0.5) * 2.2);
  const flipX = rng() > 0.5 ? 1 : -1;

  // Step 1: Sculpt organic outer peninsula silhouette (strictly non-rectangular)
  const cx = 19.5 + shiftX * 0.5;
  const cz = 19.5 + shiftZ * 0.5;

  for (let row = 4; row <= GRID_ROWS - 5; row += 1) {
    for (let col = 4; col <= GRID_COLS - 5; col += 1) {
      const dx = (col - cx) / 13.4;
      const dz = (row - cz) / 12.8;
      const angle = Math.atan2(dz, dx);
      const organicRadius =
        1.0 +
        0.12 * Math.sin(angle * 2 + phaseA) +
        0.08 * Math.cos(angle * 3 + phaseB) +
        0.05 * Math.sin(angle * 5 - phaseA);
      const dist = Math.hypot(dx, dz);

      if (archetype === 'clearLakeIslet') {
        // Crescent / horseshoe peninsula wrapping a calm inner lake
        const lakeCx = cx + flipX * 2.0;
        const lakeCz = cz - 0.6;
        const ldx = (col - lakeCx) / 5.0;
        const ldz = (row - lakeCz) / 4.6;
        const lakeDist = Math.hypot(ldx, ldz) - 0.08 * Math.sin(Math.atan2(ldz, ldx) * 3 + phaseB);
        // Open southern harbor mouth into the lake
        const harborMouth =
          row >= Math.round(cz + 3) && Math.abs(col - (lakeCx + flipX * 1.5)) <= 1.8;
        if (dist <= organicRadius * 1.18 && lakeDist >= 0.94 && !harborMouth) {
          grid[idxOf(col, row)] = 'stoneBank';
        }
      } else {
        // Organic broad landmass before carving natural canals & harbor bays
        if (dist <= organicRadius * 1.02) {
          grid[idxOf(col, row)] = 'stoneBank';
        }
      }
    }
  }

  // Step 2: Carve outer open harbor cove (south-west or south-east) for long timber piers & boats
  const harborCol = Math.round(cx - flipX * 6.5);
  const harborRow = Math.round(cz + 9.2);
  for (let row = harborRow - 3; row <= GRID_ROWS - 2; row += 1) {
    for (let col = harborCol - 4; col <= harborCol + 4; col += 1) {
      if (!inGrid(col, row)) continue;
      if (Math.hypot((col - harborCol) / 4.2, (row - harborRow) / 3.4) <= 1.0) {
        grid[idxOf(col, row)] = 'water';
      }
    }
  }

  // Step 3: Carve archetype-specific meandering 1-2 cell narrow water alleys & ferry narrows
  if (archetype === 'windingCanal') {
    const mainCanal = buildMeanderVertical(
      Math.round(cx + flipX * 0.5),
      4,
      GRID_ROWS - 5,
      2.6 * flipX,
      1.75,
      phaseA * 0.5,
    );
    carveChannel(grid, mainCanal, 8);

    // Side meandering narrow water-alley cove cutting partway into the larger peninsula (no severance)
    const branchRow = Math.round(cz - 1.5 + (rng() - 0.5) * 3);
    const branchStart = flipX > 0 ? Math.round(cx + 1) : Math.round(cx - 8);
    const branchEnd = flipX > 0 ? Math.round(cx + 8) : Math.round(cx - 1);
    const sideAlley = buildMeanderHorizontal(branchRow, branchStart, branchEnd, 1.3, 1.4, phaseB);
    carveChannel(grid, sideAlley, 0);

    placeDistantIslet(grid, Math.round(cx + flipX * 11), Math.round(cz - 10));
  } else if (archetype === 'twinStreams') {
    // Two meandering 1-cell streams converging into a central inner bay and flowing south to the harbor
    const mergeCol = Math.round(cx);
    const mergeRow = Math.round(cz + 1);

    // West stream (from NW outer water to central bay)
    const westStream: Array<readonly [number, number]> = [];
    for (let step = 0; step <= 14; step += 1) {
      const t = step / 14;
      const c = Math.round(cx - 9 + t * 9 + Math.sin(t * Math.PI * 1.5 + phaseA) * 1.2);
      const r = Math.round(cz - 11 + t * 12);
      westStream.push([c, r]);
      if (step > 0) {
        const prev = westStream[westStream.length - 2]!;
        if (prev[0] !== c && prev[1] !== r) westStream.push([prev[0], r]);
      }
    }
    carveChannel(grid, westStream, 0);

    // East stream (curving inlet from NE into central bay, stopping 2 cells inside north edge so northern peninsula stays cohesive)
    const eastStream: Array<readonly [number, number]> = [];
    for (let step = 0; step <= 10; step += 1) {
      const t = step / 10;
      const c = Math.round(cx + 7 - t * 7 + Math.cos(t * Math.PI * 1.4 + phaseB) * 1.1);
      const r = Math.round(cz - 6 + t * 7);
      eastStream.push([c, r]);
      if (step > 0) {
        const prev = eastStream[eastStream.length - 2]!;
        if (prev[0] !== c && prev[1] !== r) eastStream.push([c, prev[1]]);
      }
    }
    carveChannel(grid, eastStream, 0);

    // Central bay (2x2 confluence) + southern outlet canal
    for (let dr = 0; dr <= 1; dr += 1) {
      for (let dc = -1; dc <= 0; dc += 1) {
        if (inGrid(mergeCol + dc, mergeRow + dr)) {
          grid[idxOf(mergeCol + dc, mergeRow + dr)] = 'water';
        }
      }
    }
    const outlet = buildMeanderVertical(mergeCol, mergeRow + 1, GRID_ROWS - 4, 1.5 * flipX, 1.2, phaseB);
    carveChannel(grid, outlet, 6);

    placeDistantIslet(grid, Math.round(cx + flipX * 10), Math.round(cz + 10));
  } else if (archetype === 'clearLakeIslet') {
    // Carve three 1-cell narrow water alleys piercing the crescent peninsula shoulders into the clear lake
    const westAlley = buildMeanderHorizontal(
      Math.round(cz - 2),
      5,
      Math.round(cx - flipX * 2),
      1.3,
      1.5,
      phaseA,
    );
    carveChannel(grid, westAlley, 0);

    const northAlley = buildMeanderVertical(
      Math.round(cx - flipX * 3),
      5,
      Math.round(cz - 4),
      1.2,
      1.3,
      phaseB,
    );
    carveChannel(grid, northAlley, 0);

    const southAlley = buildMeanderHorizontal(
      Math.round(cz + 5),
      Math.round(cx - 10),
      Math.round(cx + 1),
      1.1,
      1.3,
      phaseA + 0.8,
    );
    carveChannel(grid, southAlley, 0);

    // Prominent 5-cell islet inside the clear lake
    placeDistantIslet(grid, Math.round(cx + flipX * 2), Math.round(cz - 1));
  } else {
    // canalNetwork: primary meandering N-S canal + two non-severing meandering 1-cell side creeks (港汊)
    const mainCanal = buildMeanderVertical(
      Math.round(cx - flipX * 0.5),
      4,
      GRID_ROWS - 5,
      2.1 * flipX,
      1.9,
      phaseA,
    );
    carveChannel(grid, mainCanal, 0);

    const westCreek = buildMeanderHorizontal(
      Math.round(cz - 3),
      Math.round(cx - 8),
      Math.round(cx - 1),
      1.2,
      1.4,
      phaseB,
    );
    carveChannel(grid, westCreek, 0);

    const eastCreek = buildMeanderHorizontal(
      Math.round(cz + 3),
      Math.round(cx + 1),
      Math.round(cx + 8),
      1.2,
      1.4,
      phaseA + 1.1,
    );
    carveChannel(grid, eastCreek, 0);

    placeDistantIslet(grid, Math.round(cx + flipX * 11), Math.round(cz - 9));
  }

  // Step 4: Clean up tiny detached fragments so land remains 1-2 coherent curving peninsulas
  pruneTinyLandFragments(grid, 2, 24);

  return createBaseWorld((col, row) => grid[idxOf(col, row)] ?? 'water');
}

/**
 * Analyzes waterway connectivity, narrow water alleys, ferry narrows, and peninsula coherence.
 */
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
