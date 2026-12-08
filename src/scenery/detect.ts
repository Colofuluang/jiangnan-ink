import type { JiangnanWorld, StructureType } from '../world/grid';
import { SCENERY_CATALOG } from './catalog';
import type {
  GridCoord,
  SceneDefinition,
  SceneHit,
  SceneNeighborRequirement,
  SceneryAmbience,
} from './types';

const DIRS_4: readonly (readonly [number, number])[] = [
  [0, -1],
  [1, 0],
  [0, 1],
  [-1, 0],
];

const DIRS_8: readonly (readonly [number, number])[] = [
  [-1, -1],
  [0, -1],
  [1, -1],
  [-1, 0],
  [1, 0],
  [-1, 1],
  [0, 1],
  [1, 1],
];

interface WorldIndex {
  readonly cols: number;
  readonly rows: number;
  readonly total: number;
  readonly byType: ReadonlyMap<StructureType, readonly number[]>;
  readonly waterAdj: Uint8Array;
  readonly isolatedIslet: Uint8Array;
}

/**
 * Single O(N) pass over the world grid to build sparse type buckets,
 * 4-way water adjacency mask, and isolated-islet mask.
 */
function buildWorldIndex(world: JiangnanWorld): WorldIndex {
  const { cols, rows, cells } = world;
  const total = cols * rows;
  const byType = new Map<StructureType, number[]>();
  const waterAdj = new Uint8Array(total);
  const isolatedIslet = new Uint8Array(total);
  const isletIndices: number[] = [];

  for (let idx = 0; idx < total; idx += 1) {
    const cell = cells[idx];
    if (!cell) continue;

    const sType = cell.structure.type;
    if (sType !== 'none') {
      let bucket = byType.get(sType);
      if (!bucket) {
        bucket = [];
        byType.set(sType, bucket);
      }
      bucket.push(idx);
    }

    if (cell.terrain === 'islet') {
      isletIndices.push(idx);
    }

    const col = idx % cols;
    const row = (idx - col) / cols;
    if (
      (row > 0 && cells[idx - cols]?.terrain === 'water') ||
      (row + 1 < rows && cells[idx + cols]?.terrain === 'water') ||
      (col > 0 && cells[idx - 1]?.terrain === 'water') ||
      (col + 1 < cols && cells[idx + 1]?.terrain === 'water')
    ) {
      waterAdj[idx] = 1;
    }
  }

  // Classify 4-connected islet components: isolated iff touching water and never touching stoneBank.
  if (isletIndices.length > 0) {
    const visited = new Uint8Array(total);
    const queue: number[] = [];

    for (const start of isletIndices) {
      if (visited[start]) continue;

      visited[start] = 1;
      queue.length = 0;
      queue.push(start);
      let head = 0;
      let touchesBank = false;
      let touchesWater = false;

      while (head < queue.length) {
        const curr = queue[head];
        head += 1;
        if (curr === undefined) break;
        const c = curr % cols;
        const r = (curr - c) / cols;

        for (const [dc, dr] of DIRS_4) {
          const nc = c + dc;
          const nr = r + dr;
          if (nc < 0 || nc >= cols || nr < 0 || nr >= rows) continue;
          const nIdx = nr * cols + nc;
          const nTerrain = cells[nIdx]?.terrain;
          if (nTerrain === 'islet') {
            if (!visited[nIdx]) {
              visited[nIdx] = 1;
              queue.push(nIdx);
            }
          } else if (nTerrain === 'stoneBank') {
            touchesBank = true;
          } else if (nTerrain === 'water') {
            touchesWater = true;
          }
        }
      }

      if (!touchesBank && touchesWater) {
        for (const qIdx of queue) {
          isolatedIslet[qIdx] = 1;
        }
      }
    }
  }

  return { cols, rows, total, byType, waterAdj, isolatedIslet };
}

function matchesAmbience(def: SceneDefinition, ambience: SceneryAmbience): boolean {
  const gate = def.rule.ambience;
  if (!gate) return true;
  if (gate.timeOfDay && !gate.timeOfDay.includes(ambience.timeOfDay)) {
    return false;
  }
  if (gate.weather && !gate.weather.includes(ambience.weather)) {
    return false;
  }
  return true;
}

/**
 * Picks a deterministic representative anchor from a connected component:
 * the member cell closest to the component's centroid, breaking ties by row asc then col asc.
 */
function pickDeterministicAnchor(component: readonly number[], cols: number): GridCoord {
  if (component.length === 1) {
    const idx = component[0] ?? 0;
    const col = idx % cols;
    return [col, (idx - col) / cols];
  }

  let sumCol = 0;
  let sumRow = 0;
  for (const idx of component) {
    const col = idx % cols;
    sumCol += col;
    sumRow += (idx - col) / cols;
  }
  const meanCol = sumCol / component.length;
  const meanRow = sumRow / component.length;

  let bestCol = 0;
  let bestRow = 0;
  let bestDistSq = Infinity;

  for (const idx of component) {
    const col = idx % cols;
    const row = (idx - col) / cols;
    const dc = col - meanCol;
    const dr = row - meanRow;
    const distSq = dc * dc + dr * dr;
    if (
      distSq < bestDistSq - 1e-9 ||
      (Math.abs(distSq - bestDistSq) <= 1e-9 &&
        (row < bestRow || (row === bestRow && col < bestCol)))
    ) {
      bestDistSq = distSq;
      bestCol = col;
      bestRow = row;
    }
  }

  return [bestCol, bestRow];
}

function groupIntoComponents(
  candidates: readonly number[],
  cols: number,
  rows: number,
  total: number,
  mode: '4-way' | '8-way',
): number[][] {
  const eligible = new Uint8Array(total);
  for (const idx of candidates) {
    eligible[idx] = 1;
  }

  const visited = new Uint8Array(total);
  const dirs = mode === '8-way' ? DIRS_8 : DIRS_4;
  const components: number[][] = [];

  for (const start of candidates) {
    if (visited[start]) continue;

    visited[start] = 1;
    const comp: number[] = [start];
    let head = 0;

    while (head < comp.length) {
      const curr = comp[head];
      head += 1;
      if (curr === undefined) break;
      const c = curr % cols;
      const r = (curr - c) / cols;

      for (const [dc, dr] of dirs) {
        const nc = c + dc;
        const nr = r + dr;
        if (nc < 0 || nc >= cols || nr < 0 || nr >= rows) continue;
        const nIdx = nr * cols + nc;
        if (eligible[nIdx] && !visited[nIdx]) {
          visited[nIdx] = 1;
          comp.push(nIdx);
        }
      }
    }

    comp.sort((a, b) => a - b);
    components.push(comp);
  }

  return components;
}

function collectWaterAround(
  world: JiangnanWorld,
  component: readonly number[],
  radius: number,
  minCount: number,
  outCells: Set<number>,
): boolean {
  const { cols, rows, cells } = world;
  const matched = new Set<number>();

  for (const idx of component) {
    const c0 = idx % cols;
    const r0 = (idx - c0) / cols;
    const minR = Math.max(0, r0 - radius);
    const maxR = Math.min(rows - 1, r0 + radius);
    const minC = Math.max(0, c0 - radius);
    const maxC = Math.min(cols - 1, c0 + radius);

    for (let r = minR; r <= maxR; r += 1) {
      const rowOff = r * cols;
      for (let c = minC; c <= maxC; c += 1) {
        const nIdx = rowOff + c;
        if (cells[nIdx]?.terrain === 'water') {
          matched.add(nIdx);
        }
      }
    }
  }

  if (matched.size < minCount) {
    return false;
  }
  for (const nIdx of matched) {
    outCells.add(nIdx);
  }
  return true;
}

function matchNeighborRequirement(
  world: JiangnanWorld,
  index: WorldIndex,
  component: readonly number[],
  componentSet: ReadonlySet<number>,
  req: SceneNeighborRequirement,
  outCells: Set<number>,
): boolean {
  const { cols, rows, cells } = world;
  const radius = req.radius;
  const useManhattan = req.metric === 'manhattan';
  const excludeSelf = req.excludeSelf ?? true;
  const singleType = req.types.length === 1 ? (req.types[0] ?? null) : null;
  const typeSet = singleType === null ? new Set<StructureType>(req.types) : null;
  const matched = new Set<number>();

  for (const idx of component) {
    const c0 = idx % cols;
    const r0 = (idx - c0) / cols;
    const minR = Math.max(0, r0 - radius);
    const maxR = Math.min(rows - 1, r0 + radius);
    const minC = Math.max(0, c0 - radius);
    const maxC = Math.min(cols - 1, c0 + radius);

    for (let r = minR; r <= maxR; r += 1) {
      const dr = Math.abs(r - r0);
      const rowOff = r * cols;
      for (let c = minC; c <= maxC; c += 1) {
        if (useManhattan && dr + Math.abs(c - c0) > radius) continue;
        const nIdx = rowOff + c;
        if (excludeSelf && componentSet.has(nIdx)) continue;
        const cell = cells[nIdx];
        if (!cell) continue;
        const sType = cell.structure.type;
        if (singleType !== null ? sType !== singleType : !typeSet?.has(sType)) {
          continue;
        }
        if (req.requireWaterAdjacent && !index.waterAdj[nIdx]) {
          continue;
        }
        matched.add(nIdx);
      }
    }
  }

  if (matched.size < req.minCount) {
    return false;
  }
  for (const nIdx of matched) {
    outCells.add(nIdx);
  }
  return true;
}

function evaluateSceneRule(
  world: JiangnanWorld,
  index: WorldIndex,
  def: SceneDefinition,
): SceneHit[] {
  const { rule } = def;
  const { cols, rows, total, byType, waterAdj, isolatedIslet } = index;

  // 1. Gather sparse candidate indices for this rule's anchorTypes
  const rawCandidates: number[] = [];
  for (const anchorType of rule.anchorTypes) {
    const bucket = byType.get(anchorType);
    if (!bucket) continue;
    for (const idx of bucket) {
      const cell = world.cells[idx];
      if (!cell) continue;
      if (rule.anchorTerrain && cell.terrain !== rule.anchorTerrain) continue;
      if (rule.anchorRequiresWaterAdjacent && !waterAdj[idx]) continue;
      if (rule.anchorRequiresIsolatedIslet && !isolatedIslet[idx]) continue;
      if (rule.componentWaterAdjacentOnly && !waterAdj[idx]) continue;
      rawCandidates.push(idx);
    }
  }

  if (rawCandidates.length === 0) {
    return [];
  }

  // Sort ascending by cell index for deterministic component discovery
  if (rule.anchorTypes.length > 1) {
    rawCandidates.sort((a, b) => a - b);
  }

  // 2. Group into connected components if requested, otherwise each candidate is a singleton
  const minSize = rule.minComponentSize ?? 1;
  const groups: number[][] = rule.groupByComponent
    ? groupIntoComponents(rawCandidates, cols, rows, total, rule.groupByComponent)
    : rawCandidates.map((idx) => [idx]);

  const hits: SceneHit[] = [];

  for (const component of groups) {
    if (component.length < minSize) continue;

    const covered = new Set<number>(component);
    const componentSet = new Set<number>(component);

    if (rule.requireWater) {
      if (
        !collectWaterAround(
          world,
          component,
          rule.requireWater.radius,
          rule.requireWater.minCount,
          covered,
        )
      ) {
        continue;
      }
    }

    let neighborsOk = true;
    if (rule.neighbors) {
      for (const req of rule.neighbors) {
        if (
          !matchNeighborRequirement(
            world,
            index,
            component,
            componentSet,
            req,
            covered,
          )
        ) {
          neighborsOk = false;
          break;
        }
      }
    }
    if (!neighborsOk) continue;

    const anchor = pickDeterministicAnchor(component, cols);
    const sortedIndices = Array.from(covered).sort((a, b) => a - b);
    const coveredCoords: GridCoord[] = sortedIndices.map((idx) => {
      const col = idx % cols;
      return [col, (idx - col) / cols];
    });

    hits.push({
      sceneId: def.id,
      anchor,
      cells: coveredCoords,
    });
  }

  // Deterministic ordering within a single sceneId: anchor row asc, then col asc
  hits.sort((a, b) => a.anchor[1] - b.anchor[1] || a.anchor[0] - b.anchor[0]);
  return hits;
}

/**
 * Pure scenery detection engine: detects all matching scenes on an immutable JiangnanWorld
 * under the given ambience (timeOfDay + weather). Zero DOM or Three.js dependencies.
 */
export function detectScenes(
  world: JiangnanWorld,
  ambience: SceneryAmbience,
): SceneHit[] {
  const index = buildWorldIndex(world);
  const results: SceneHit[] = [];

  for (const def of SCENERY_CATALOG) {
    if (!matchesAmbience(def, ambience)) {
      continue;
    }
    const hits = evaluateSceneRule(world, index, def);
    for (const hit of hits) {
      results.push(hit);
    }
  }

  return results;
}
