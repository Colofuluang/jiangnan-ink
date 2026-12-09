import { Facing, getStructureFootprint, JiangnanWorld, CellStructure, StructureType } from '../world/grid';

export const TOWN_DIRECTIONS: readonly { dc: number; dr: number; facing: Facing }[] = [
  { dc: 0, dr: -1, facing: 'N' }, { dc: 1, dr: 0, facing: 'E' },
  { dc: 0, dr: 1, facing: 'S' }, { dc: -1, dr: 0, facing: 'W' },
];
export interface TownSpace {
  readonly shoreDistance: Uint8Array;
  readonly streetDistance: Uint8Array;
  readonly street: Uint8Array;
  readonly gaps: Uint8Array;
  readonly doors: Uint8Array;
  readonly owners: Int16Array;
}
interface Placement { readonly col: number; readonly row: number; readonly structure: CellStructure }
const PASSABLE = new Set<StructureType>(['none', 'willow', 'peach', 'stoneLantern', 'paifang']);
export const isTownBuilding = (type: StructureType): boolean => ['house', 'teahouse', 'operaStage', 'watersideCorridor'].includes(type);
const cache = new WeakMap<JiangnanWorld, TownSpace>();
type TerrainSpace = Pick<TownSpace, 'shoreDistance' | 'streetDistance' | 'street' | 'gaps'>;
const terrainCache = new Map<string, TerrainSpace>();

function neighbors(world: JiangnanWorld, i: number): number[] {
  const c = i % world.cols, r = Math.floor(i / world.cols);
  return TOWN_DIRECTIONS.filter(d => c + d.dc >= 0 && c + d.dc < world.cols && r + d.dr >= 0 && r + d.dr < world.rows)
    .map(d => i + d.dc + d.dr * world.cols);
}
function distanceField(world: JiangnanWorld, sources: readonly number[]): Uint8Array {
  const result = new Uint8Array(world.cells.length).fill(255);
  const queue = [...sources];
  for (const i of sources) result[i] = 0;
  for (let q = 0; q < queue.length; q++) {
    const i = queue[q]!;
    for (const n of neighbors(world, i)) {
      if (world.cells[n]!.terrain !== 'stoneBank' || result[n]! <= result[i]! + 1) continue;
      result[n] = result[i]! + 1;
      queue.push(n);
    }
  }
  return result;
}
export function analyzeTownSpace(world: JiangnanWorld): TownSpace {
  const known = cache.get(world);
  if (known) return known;
  const n = world.cells.length;
  const terrainKey = `${world.cols}:${world.rows}:` + world.cells.map(c => c.terrain[0]).join('');
  let terrainSpace = terrainCache.get(terrainKey);
  if (!terrainSpace) terrainSpace = analyzeTerrainSpace(world);
  const { shoreDistance, streetDistance, gaps } = terrainSpace;
  const street = terrainSpace.street.slice();
  const doors = new Uint8Array(n);
  const owners = new Int16Array(n);
  for (let i = 0; i < n; i++) {
    const cell = world.cells[i]!;
    if (cell.structure.type === 'none') continue;
    if (['archBridge', 'flatBridge', 'zigzagBridge'].includes(cell.structure.type)) {
      const arch = cell.structure.type === 'archBridge';
      const ew = arch ? ['E', 'W'].includes(cell.structure.facing ?? 'S') : ['N', 'S'].includes(cell.structure.facing ?? 'S');
      for (const offset of [-1, arch ? cell.structure.spanCells ?? 1 : 1]) {
        const c = cell.col + (ew ? offset : 0), r = cell.row + (ew ? 0 : offset);
        if (c >= 0 && r >= 0 && c < world.cols && r < world.rows && world.cells[r * world.cols + c]!.terrain === 'stoneBank') street[r * world.cols + c] = 1;
      }
    }
    for (const fp of getStructureFootprint(cell.col, cell.row, cell.structure)) {
      if (fp.col >= 0 && fp.row >= 0 && fp.col < world.cols && fp.row < world.rows) owners[fp.row * world.cols + fp.col] = i + 1;
      if (!isTownBuilding(cell.structure.type)) continue;
      const d = TOWN_DIRECTIONS.find(dir => dir.facing === (cell.structure.facing ?? 'S'))!;
      const c = fp.col + d.dc, r = fp.row + d.dr;
      if (c >= 0 && r >= 0 && c < world.cols && r < world.rows && world.cells[r * world.cols + c]!.terrain === 'stoneBank') doors[r * world.cols + c] = 1;
    }
  }
  const result = { shoreDistance, streetDistance, street, gaps, doors, owners };
  cache.set(world, result);
  return result;
}
function analyzeTerrainSpace(world: JiangnanWorld): TerrainSpace {
  const n = world.cells.length;
  const shoreDistance = distanceField(world, world.cells.flatMap((c, i) => c.terrain === 'water' ? [i] : []));
  const street = new Uint8Array(n), gaps = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    const c = world.cells[i]!;
    if (c.terrain !== 'stoneBank') continue;
    if (shoreDistance[i] === 2) street[i] = 1;
    if (shoreDistance[i] === 1) {
      const water = TOWN_DIRECTIONS.find(d => {
        const nc = c.col + d.dc, nr = c.row + d.dr;
        return nc >= 0 && nc < world.cols && nr >= 0 && nr < world.rows && world.cells[nr * world.cols + nc]?.terrain === 'water';
      });
      if (water && (water.dc ? c.row : c.col) % 4 === 0) { gaps[i] = 1; street[i] = 1; }
    }
  }
  // Link diagonal corners of the offset shore path through its inner bank, never by blocking water.
  const shoreStreet = street.slice();
  for (let i = 0; i < n; i++) {
    if (shoreDistance[i] !== 3) continue;
    const adjacent = neighbors(world, i).filter(j => shoreStreet[j]);
    if (adjacent.some(a => adjacent.some(b => Math.abs(a - b) === world.cols - 1 || Math.abs(a - b) === world.cols + 1))) street[i] = 1;
  }
  // Join all offset-shore segments within each peninsula before any construction can occupy them.
  const landSeen = new Uint8Array(n);
  for (let root = 0; root < n; root++) {
    if (landSeen[root] || world.cells[root]!.terrain !== 'stoneBank') continue;
    const land = [root]; landSeen[root] = 1;
    for (let q = 0; q < land.length; q++) for (const j of neighbors(world, land[q]!)) {
      if (!landSeen[j] && world.cells[j]!.terrain === 'stoneBank') { landSeen[j] = 1; land.push(j); }
    }
    // Start from the largest existing street segment, so joining a tiny corner cannot reserve a whole garden.
    const pending = new Set(land.filter(i => street[i]));
    let roads: number[] = [];
    while (pending.size) {
      const first = pending.values().next().value!;
      const segment = [first]; pending.delete(first);
      for (let q = 0; q < segment.length; q++) for (const j of neighbors(world, segment[q]!)) {
        if (pending.delete(j)) segment.push(j);
      }
      if (segment.length > roads.length) roads = segment;
    }
    if (!roads.length) continue;
    const connected = new Set(roads);
    const parent = new Int16Array(n).fill(-1), queue = [...roads];
    for (const i of roads) parent[i] = i;
    for (let q = 0; q < queue.length; q++) for (const j of neighbors(world, queue[q]!)) {
      if (world.cells[j]!.terrain === 'stoneBank' && parent[j] === -1) { parent[j] = queue[q]!; queue.push(j); }
    }
    for (const i of land) if (street[i] && !connected.has(i)) {
      let j = i;
      while (parent[j] !== -1 && parent[j] !== j && !connected.has(j)) { street[j] = 1; connected.add(j); j = parent[j]!; }
    }
  }
  const streetDistance = distanceField(world, [...street.keys()].filter(i => street[i]));
  const result = { shoreDistance, streetDistance, street, gaps };
  if (terrainCache.size >= 8) terrainCache.delete(terrainCache.keys().next().value!);
  const key = `${world.cols}:${world.rows}:` + world.cells.map(c => c.terrain[0]).join('');
  terrainCache.set(key, result);
  return result;
}
export function getTownFacings(world: JiangnanWorld, col: number, row: number, space: TownSpace): Facing[] {
  const result: Facing[] = [];
  for (const d of TOWN_DIRECTIONS) {
    const c = col + d.dc, r = row + d.dr;
    if (c < 0 || r < 0 || c >= world.cols || r >= world.rows) continue;
    const i = r * world.cols + c;
    if (world.cells[i]!.terrain === 'water' || (space.street[i] && PASSABLE.has(world.cells[i]!.structure.type))) result.push(d.facing);
  }
  // An established street facade wins ties with a new turn at a river corner.
  result.sort((a, b) => {
    const score = (f: Facing): number => TOWN_DIRECTIONS.reduce((sum, d) => {
      const nc = col + d.dc, nr = row + d.dr;
      if (nc < 0 || nc >= world.cols || nr < 0 || nr >= world.rows) return sum;
      const neighbor = world.cells[nr * world.cols + nc];
      return sum + (neighbor?.structure.type === 'house' && neighbor.structure.facing === f ? 1 : 0);
    }, 0);
    return score(b) - score(a);
  });
  return result;
}
export function isSpatiallyLegal(world: JiangnanWorld, placement: Placement, space = analyzeTownSpace(world)): boolean {
  const { col, row, structure } = placement;
  const own = row * world.cols + col + 1;
  const footprint = getStructureFootprint(col, row, structure);
  for (const fp of footprint) {
    if (fp.col < 0 || fp.row < 0 || fp.col >= world.cols || fp.row >= world.rows) return false;
    const i = fp.row * world.cols + fp.col, cell = world.cells[i]!;
    if (space.owners[i] && space.owners[i] !== own) return false;
    if (cell.terrain !== 'stoneBank') continue;
    if (space.doors[i] && space.owners[i] !== own) return false;
    if (space.street[i] && !(space.gaps[i] && PASSABLE.has(structure.type))) return false;
    if (isTownBuilding(structure.type)) {
      if (Math.min(space.shoreDistance[i]!, space.streetDistance[i]!) > 2) return false;
      const d = TOWN_DIRECTIONS.find(dir => dir.facing === (structure.facing ?? 'S'))!;
      const fc = fp.col + d.dc, fr = fp.row + d.dr;
      if (fc < 0 || fr < 0 || fc >= world.cols || fr >= world.rows) return false;
      const front = fr * world.cols + fc, frontCell = world.cells[front]!;
      if (frontCell.terrain !== 'water') {
        if (!space.street[front] || !PASSABLE.has(frontCell.structure.type)) return false;
        if (space.owners[front] && space.owners[front] !== own && !PASSABLE.has(frontCell.structure.type)) return false;
      }
    }
  }
  return true;
}
export function findTownSpaceViolations(world: JiangnanWorld, space = analyzeTownSpace(world)): string[] {
  const violations: string[] = [];
  for (const cell of world.cells) {
    if (isTownBuilding(cell.structure.type) && !isSpatiallyLegal(world, cell, space)) violations.push(`${cell.col},${cell.row}`);
  }
  return violations;
}
