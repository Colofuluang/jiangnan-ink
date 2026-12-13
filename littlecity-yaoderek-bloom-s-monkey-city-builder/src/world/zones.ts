// Pure Charter zoning mask, boundary extraction, and deterministic growth candidate planning.
// Layer 2 (src/world/): imports only from @/core/*, @/world/world (no RNG/clock/DOM/Three).

import {
  CELL_H,
  DIR4,
  NO_CELL,
  SIZE_X,
  SIZE_Z,
  columnIndex,
  edgeCells,
  inColumnBounds,
  key,
  keyX,
  keyY,
  keyZ,
  type CellKey,
} from '@/core/grid';
import { rand } from '@/core/rand';
import { MAT, type Edit, type Terrain, type World } from '@/core/world';
import { canApply, isSolid } from '@/world/world';

export type ZoneKind = 'residential' | 'agro';
export type ZoneBrush = ZoneKind | 'erase';

export interface ZonesState {
  readonly residential: readonly number[];
  readonly agro: readonly number[];
}

export interface ZoneBoundaryEdge {
  readonly kind: ZoneKind;
  readonly x0: number;
  readonly z0: number;
  readonly x1: number;
  readonly z1: number;
  readonly y: number;
}

export interface ResidentialCandidate {
  readonly houseCell: CellKey;
  readonly pathCells: readonly CellKey[];
  readonly score: number;
}

export type AgroKind = 'tree' | 'garden' | 'wheat';

export interface AgroCandidate {
  readonly cell: CellKey;
  readonly kind: AgroKind;
  readonly score: number;
}

const TOTAL_COLUMNS = SIZE_X * SIZE_Z;

/** Return an empty ZonesState with no painted columns. */
export function createEmptyZones(): ZonesState {
  return { residential: [], agro: [] };
}

/** Deep-copy a ZonesState into fresh sorted arrays. */
export function cloneZones(zones: ZonesState | null | undefined): ZonesState {
  if (!zones) return createEmptyZones();
  return {
    residential: [...zones.residential],
    agro: [...zones.agro],
  };
}

function sanitizeColumnList(raw: unknown): number[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<number>();
  for (const item of raw) {
    if (typeof item !== 'number' || !Number.isInteger(item)) continue;
    if (item < 0 || item >= TOTAL_COLUMNS) continue;
    seen.add(item);
  }
  return [...seen].sort((a, b) => a - b);
}

/** Validate and sanitize an untrusted zones payload into sorted, mutually exclusive columns. */
export function sanitizeZones(raw: unknown): ZonesState {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    return createEmptyZones();
  }
  const obj = raw as Record<string, unknown>;
  const residential = sanitizeColumnList(obj.residential);
  const resSet = new Set(residential);
  const agro = sanitizeColumnList(obj.agro).filter((col) => !resSet.has(col));
  return { residential, agro };
}

/** Look up which zone covers `col`, or null if unzoned. */
export function zoneAtColumn(zones: ZonesState, col: number): ZoneKind | null {
  if (zones.residential.includes(col)) return 'residential';
  if (zones.agro.includes(col)) return 'agro';
  return null;
}

function isPaintableColumn(col: number, terrain?: Terrain): boolean {
  if (!Number.isInteger(col) || col < 0 || col >= TOTAL_COLUMNS) return false;
  const x = col % SIZE_X;
  const z = Math.floor(col / SIZE_X);
  if (x < 1 || x >= SIZE_X - 1 || z < 1 || z >= SIZE_Z - 1) return false;
  if (!terrain) return true;
  const h = terrain.height[col] ?? 0;
  return h >= 1 && h < 10;
}

/** Paint or erase `cols` on `zones`, enforcing mutual exclusion and returning `zones` if unchanged. */
export function paintZones(
  zones: ZonesState,
  cols: readonly number[],
  brush: ZoneBrush,
  terrain?: Terrain,
): ZonesState {
  if (cols.length === 0) return zones;
  const resSet = new Set(zones.residential);
  const agroSet = new Set(zones.agro);
  let changed = false;

  for (const col of cols) {
    if (!Number.isInteger(col) || col < 0 || col >= TOTAL_COLUMNS) continue;
    if (brush === 'erase') {
      if (resSet.delete(col)) changed = true;
      if (agroSet.delete(col)) changed = true;
      continue;
    }
    if (!isPaintableColumn(col, terrain)) continue;
    if (brush === 'residential') {
      if (agroSet.delete(col)) changed = true;
      if (!resSet.has(col)) {
        resSet.add(col);
        changed = true;
      }
    } else {
      if (resSet.delete(col)) changed = true;
      if (!agroSet.has(col)) {
        agroSet.add(col);
        changed = true;
      }
    }
  }

  if (!changed) return zones;
  return {
    residential: [...resSet].sort((a, b) => a - b),
    agro: [...agroSet].sort((a, b) => a - b),
  };
}

function extractEdgesForKind(
  cols: readonly number[],
  kind: ZoneKind,
  terrain?: Terrain,
): ZoneBoundaryEdge[] {
  if (cols.length === 0) return [];
  const set = new Set(cols);
  const edges: ZoneBoundaryEdge[] = [];

  for (const col of cols) {
    const x = col % SIZE_X;
    const z = Math.floor(col / SIZE_X);
    const h = terrain ? Math.max(1, terrain.height[col] ?? 1) : 1;
    const y = h * CELL_H + 0.03;

    // N (0, -1), E (1, 0), S (0, 1), W (-1, 0)
    if (z === 0 || !set.has(columnIndex(x, z - 1))) {
      edges.push({ kind, x0: x, z0: z, x1: x + 1, z1: z, y });
    }
    if (x === SIZE_X - 1 || !set.has(columnIndex(x + 1, z))) {
      edges.push({ kind, x0: x + 1, z0: z, x1: x + 1, z1: z + 1, y });
    }
    if (z === SIZE_Z - 1 || !set.has(columnIndex(x, z + 1))) {
      edges.push({ kind, x0: x, z0: z + 1, x1: x + 1, z1: z + 1, y });
    }
    if (x === 0 || !set.has(columnIndex(x - 1, z))) {
      edges.push({ kind, x0: x, z0: z, x1: x, z1: z + 1, y });
    }
  }

  return edges;
}

/** Extract outer boundary edges (world coordinates) for residential and agro zones. */
export function extractZoneBoundaryEdges(
  zones: ZonesState,
  terrain?: Terrain,
): ZoneBoundaryEdge[] {
  return [
    ...extractEdgesForKind(zones.residential, 'residential', terrain),
    ...extractEdgesForKind(zones.agro, 'agro', terrain),
  ];
}

/** Collect all column indices touched by an uncommitted draftWorld so organic growth avoids them. */
export function draftBlockedColumns(draftWorld: World | null | undefined): Set<number> {
  const blocked = new Set<number>();
  if (!draftWorld) return blocked;
  for (const c of draftWorld.blocks.keys()) blocked.add(columnIndex(keyX(c), keyZ(c)));
  for (const c of draftWorld.floors.keys()) blocked.add(columnIndex(keyX(c), keyZ(c)));
  for (const e of draftWorld.edges.keys()) {
    const [ca, cb] = edgeCells(e);
    blocked.add(columnIndex(keyX(ca), keyZ(ca)));
    if (cb !== NO_CELL) blocked.add(columnIndex(keyX(cb), keyZ(cb)));
  }
  if (draftWorld.terrainEdits) {
    for (const col of draftWorld.terrainEdits.keys()) blocked.add(col);
  }
  return blocked;
}

function flatNeighborCount(terrain: Terrain, x: number, z: number, h: number): number {
  let same4 = 0;
  for (const [dx, dz] of DIR4) {
    const nx = x + dx;
    const nz = z + dz;
    if (!inColumnBounds(nx, nz)) continue;
    if ((terrain.height[columnIndex(nx, nz)] ?? 0) === h) same4++;
  }
  return same4;
}

function isWalkableLandCell(
  world: World,
  terrain: Terrain,
  x: number,
  z: number,
  blockedCols?: ReadonlySet<number>,
): { readonly ok: boolean; readonly h: number; readonly cell: CellKey } {
  if (x < 1 || x >= SIZE_X - 1 || z < 1 || z >= SIZE_Z - 1) {
    return { ok: false, h: 0, cell: NO_CELL };
  }
  const col = columnIndex(x, z);
  if (blockedCols?.has(col)) return { ok: false, h: 0, cell: NO_CELL };
  const h = terrain.height[col] ?? 0;
  if (h < 1 || h >= 10) return { ok: false, h, cell: NO_CELL };
  const cell = key(x, h, z);
  if (isSolid(world, terrain, cell)) return { ok: false, h, cell };
  return { ok: true, h, cell };
}

function findPathRouteToExisting(
  world: World,
  terrain: Terrain,
  startX: number,
  startZ: number,
  houseCol: number,
  resSet: ReadonlySet<number>,
  blockedCols?: ReadonlySet<number>,
): { readonly pathCells: CellKey[]; readonly connectedExisting: boolean } {
  const startCol = columnIndex(startX, startZ);
  const startH = terrain.height[startCol] ?? 0;
  const startCell = key(startX, startH, startZ);

  const existingFloor = world.floors.get(startCell);
  if (existingFloor === 'path' || existingFloor === 'plaza') {
    return { pathCells: [], connectedExisting: true };
  }

  const queue: number[] = [startCol];
  const parent = new Map<number, number>();
  const depth = new Map<number, number>([[startCol, 0]]);
  let targetCol: number | null = null;
  let fallbackStepCol: number | null = null;

  for (let head = 0; head < queue.length; head++) {
    const col = queue[head]!;
    const d = depth.get(col) ?? 0;
    const x = col % SIZE_X;
    const z = Math.floor(col / SIZE_X);
    const h = terrain.height[col] ?? 0;
    const cell = key(x, h, z);
    const fl = world.floors.get(cell);
    if (col !== startCol && (fl === 'path' || fl === 'plaza')) {
      targetCol = col;
      break;
    }
    if (d >= 12) continue;

    for (const [dx, dz] of DIR4) {
      const nx = x + dx;
      const nz = z + dz;
      const ncol = inColumnBounds(nx, nz) ? columnIndex(nx, nz) : -1;
      if (ncol < 0 || ncol === houseCol || parent.has(ncol) || ncol === startCol) continue;
      const w = isWalkableLandCell(world, terrain, nx, nz, blockedCols);
      if (!w.ok || Math.abs(w.h - h) > 1) continue;
      parent.set(ncol, col);
      depth.set(ncol, d + 1);
      queue.push(ncol);
      if (fallbackStepCol === null && col === startCol && resSet.has(ncol)) {
        fallbackStepCol = ncol;
      }
    }
  }

  const pathCells: CellKey[] = [];
  if (targetCol !== null) {
    const chain: number[] = [];
    let cur: number | undefined = targetCol;
    while (cur !== undefined) {
      chain.push(cur);
      cur = parent.get(cur);
    }
    chain.reverse();
    for (const col of chain) {
      const x = col % SIZE_X;
      const z = Math.floor(col / SIZE_X);
      const h = terrain.height[col] ?? 0;
      const cell = key(x, h, z);
      if (!world.floors.has(cell) && canApply(world, terrain, { type: 'placeFloor', cell, floor: 'path' }).ok) {
        pathCells.push(cell);
      }
    }
    return { pathCells, connectedExisting: true };
  }

  if (canApply(world, terrain, { type: 'placeFloor', cell: startCell, floor: 'path' }).ok) {
    pathCells.push(startCell);
  }
  if (fallbackStepCol !== null) {
    const fx = fallbackStepCol % SIZE_X;
    const fz = Math.floor(fallbackStepCol / SIZE_X);
    const fh = terrain.height[fallbackStepCol] ?? 0;
    const fcell = key(fx, fh, fz);
    if (!world.floors.has(fcell) && canApply(world, terrain, { type: 'placeFloor', cell: fcell, floor: 'path' }).ok) {
      pathCells.push(fcell);
    }
  }
  return { pathCells, connectedExisting: false };
}

/**
 * Rank deterministic candidate spots in the residential zone for organic house + connected path growth.
 * Strictly avoids uncommitted draft columns and prefers flat, path-connected ground.
 */
export function rankResidentialCandidates(
  world: World,
  terrain: Terrain,
  zones: ZonesState,
  day: number,
  blockedCols?: ReadonlySet<number>,
): ResidentialCandidate[] {
  const resSet = new Set(zones.residential);
  const candidates: ResidentialCandidate[] = [];

  for (const col of zones.residential) {
    if (blockedCols?.has(col)) continue;
    const x = col % SIZE_X;
    const z = Math.floor(col / SIZE_X);
    if (x < 1 || x >= SIZE_X - 1 || z < 1 || z >= SIZE_Z - 1) continue;
    const h = terrain.height[col] ?? 0;
    if (h < 1 || h >= 10) continue;

    const houseCell = key(x, h, z);
    if (world.blocks.has(houseCell) || world.floors.has(houseCell)) continue;
    const houseEdit: Edit = { type: 'placeBlock', cell: houseCell, kind: 'house', color: 'auto', from: null };
    if (!canApply(world, terrain, houseEdit).ok) continue;

    let bestPath: { pathCells: CellKey[]; connectedExisting: boolean; doorScore: number } | null = null;
    for (const [dx, dz] of DIR4) {
      const nx = x + dx;
      const nz = z + dz;
      const w = isWalkableLandCell(world, terrain, nx, nz, blockedCols);
      if (!w.ok || Math.abs(w.h - h) > 1) continue;
      // Avoid carving onto a neighbor that is the only flat spot if we can pick same-height first.
      const route = findPathRouteToExisting(world, terrain, nx, nz, col, resSet, blockedCols);
      const doorScore =
        (w.h === h ? 200 : 40) +
        (route.connectedExisting ? 5000 - route.pathCells.length * 40 : 0);
      if (!bestPath || doorScore > bestPath.doorScore) {
        bestPath = { ...route, doorScore };
      }
    }
    if (!bestPath) continue;

    const same4 = flatNeighborCount(terrain, x, z, h);
    let nearBuilding = 0;
    for (const [dx, dz] of DIR4) {
      const nx = x + dx;
      const nz = z + dz;
      if (!inColumnBounds(nx, nz)) continue;
      const nh = terrain.height[columnIndex(nx, nz)] ?? 0;
      const b = world.blocks.get(key(nx, nh, nz));
      if (b && b.kind !== 'tree') nearBuilding++;
    }

    const noise = rand(world.seed, 'zone-res', day, x, z) * 25;
    const score =
      same4 * 500 +
      bestPath.doorScore +
      (nearBuilding > 0 ? 180 : 0) -
      h * 15 +
      noise;
    candidates.push({ houseCell, pathCells: bestPath.pathCells, score });
  }

  candidates.sort((a, b) => b.score - a.score || a.houseCell - b.houseCell);
  return candidates;
}

const AGRO_ROTATION: readonly AgroKind[] = ['tree', 'garden', 'wheat'];

interface OpenAgroSpot {
  readonly cell: CellKey;
  readonly x: number;
  readonly z: number;
  readonly h: number;
  readonly baseScore: number;
}

function collectWindmills(world: World): Array<readonly [number, number]> {
  const mills: Array<readonly [number, number]> = [];
  for (const [cell, block] of world.blocks) {
    if (block.kind === 'windmill') {
      mills.push([keyX(cell), keyZ(cell)]);
    }
  }
  return mills;
}

function minWindmillDist(x: number, z: number, mills: readonly (readonly [number, number])[]): number {
  let best = Infinity;
  for (const [mx, mz] of mills) {
    const d = Math.abs(mx - x) + Math.abs(mz - z);
    if (d < best) best = d;
  }
  return best;
}

function countGardenAndWheatInAgro(
  world: World,
  agroSet: ReadonlySet<number>,
  mills: readonly (readonly [number, number])[],
): { readonly garden: number; readonly wheat: number; readonly gardenCells: Set<CellKey> } {
  const gardenCells = new Set<CellKey>();
  for (const [cell, fl] of world.floors) {
    if (fl === 'garden') gardenCells.add(cell);
  }

  let garden = 0;
  let wheat = 0;
  const visited = new Set<CellKey>();

  for (const start of gardenCells) {
    if (visited.has(start)) continue;
    const comp: CellKey[] = [start];
    visited.add(start);
    let agroCount = agroSet.has(columnIndex(keyX(start), keyZ(start))) ? 1 : 0;
    let touchesWindmill = minWindmillDist(keyX(start), keyZ(start), mills) <= 2;

    for (let head = 0; head < comp.length; head++) {
      const cur = comp[head]!;
      const cx = keyX(cur);
      const cy = keyY(cur);
      const cz = keyZ(cur);
      for (const [dx, dz] of DIR4) {
        const nx = cx + dx;
        const nz = cz + dz;
        if (!inColumnBounds(nx, nz)) continue;
        const ncell = key(nx, cy, nz);
        if (!gardenCells.has(ncell) || visited.has(ncell)) continue;
        visited.add(ncell);
        comp.push(ncell);
        if (agroSet.has(columnIndex(nx, nz))) agroCount++;
        if (!touchesWindmill && minWindmillDist(nx, nz, mills) <= 2) {
          touchesWindmill = true;
        }
      }
    }

    if (agroCount === 0) continue;
    if (comp.length >= 4 && touchesWindmill) {
      wheat += agroCount;
    } else if (agroCount >= 2) {
      const w = Math.floor(agroCount / 2);
      wheat += w;
      garden += agroCount - w;
    } else {
      garden += agroCount;
    }
  }

  return { garden, wheat, gardenCells };
}

function agroKindBonus(
  world: World,
  terrain: Terrain,
  spot: OpenAgroSpot,
  kind: AgroKind,
  simGardens: ReadonlySet<CellKey>,
  mills: readonly (readonly [number, number])[],
): number {
  if (kind === 'wheat') {
    const millDist = minWindmillDist(spot.x, spot.z, mills);
    let adjacentGarden = false;
    for (const [dx, dz] of DIR4) {
      const nx = spot.x + dx;
      const nz = spot.z + dz;
      if (!inColumnBounds(nx, nz)) continue;
      const nh = terrain.height[columnIndex(nx, nz)] ?? 0;
      if (nh >= 1 && simGardens.has(key(nx, nh, nz))) {
        adjacentGarden = true;
        break;
      }
    }
    return (millDist <= 2 ? 600 : millDist <= 4 ? 150 : 0) + (adjacentGarden ? 350 : 0);
  }

  let nearHouse = false;
  for (const [dx, dz] of DIR4) {
    const nx = spot.x + dx;
    const nz = spot.z + dz;
    if (!inColumnBounds(nx, nz)) continue;
    const nh = terrain.height[columnIndex(nx, nz)] ?? 0;
    if (nh >= 1 && world.blocks.get(key(nx, nh, nz))?.kind === 'house') {
      nearHouse = true;
      break;
    }
  }

  if (kind === 'garden') {
    return nearHouse ? 300 : 0;
  }

  let nearTree = false;
  for (let dz = -1; dz <= 1 && !nearTree; dz++) {
    for (let dx = -1; dx <= 1; dx++) {
      if (dx === 0 && dz === 0) continue;
      const nx = spot.x + dx;
      const nz = spot.z + dz;
      if (!inColumnBounds(nx, nz)) continue;
      const nh = terrain.height[columnIndex(nx, nz)] ?? 0;
      if (nh >= 1 && world.blocks.get(key(nx, nh, nz))?.kind === 'tree') {
        nearTree = true;
        break;
      }
    }
  }
  return (nearTree ? 250 : 0) - (nearHouse ? 300 : 0);
}

/**
 * Rank deterministic candidate spots in the agro zone, rotating across tree, garden, and wheat
 * (clustered garden plots for wheat-field resolution) while preferring flat ground and avoiding
 * uncommitted draft columns.
 */
export function rankAgroCandidates(
  world: World,
  terrain: Terrain,
  zones: ZonesState,
  day: number,
  count: number,
  blockedCols?: ReadonlySet<number>,
): AgroCandidate[] {
  if (count <= 0 || zones.agro.length === 0) return [];

  const agroSet = new Set(zones.agro);
  const mills = collectWindmills(world);
  const { garden: gardenCount, wheat: wheatCount, gardenCells } = countGardenAndWheatInAgro(
    world,
    agroSet,
    mills,
  );
  const counts: Record<AgroKind, number> = { tree: 0, garden: gardenCount, wheat: wheatCount };
  const openSpots: OpenAgroSpot[] = [];

  for (const col of zones.agro) {
    const x = col % SIZE_X;
    const z = Math.floor(col / SIZE_X);
    if (x < 1 || x >= SIZE_X - 1 || z < 1 || z >= SIZE_Z - 1) continue;
    const h = terrain.height[col] ?? 0;
    if (h < 1 || h >= 10) continue;
    const cell = key(x, h, z);

    if (world.blocks.get(cell)?.kind === 'tree') counts.tree++;

    if (blockedCols?.has(col)) continue;
    if (world.blocks.has(cell) || world.floors.has(cell)) continue;

    const same4 = flatNeighborCount(terrain, x, z, h);
    const grassBonus = terrain.material[col] === MAT.grass ? 120 : 0;
    const noise = rand(world.seed, 'zone-agro', day, x, z) * 25;
    openSpots.push({
      cell,
      x,
      z,
      h,
      baseScore: same4 * 400 + grassBonus - h * 10 + noise,
    });
  }

  const editFor = (cell: CellKey, kind: AgroKind): Edit =>
    kind === 'tree'
      ? { type: 'placeBlock', cell, kind: 'tree', color: 0, from: null }
      : { type: 'placeFloor', cell, floor: 'garden' };

  const takenCells = new Set<CellKey>();
  const simGardens = new Set<CellKey>(gardenCells);
  const chosen: AgroCandidate[] = [];

  for (let i = 0; i < count && takenCells.size < openSpots.length; i++) {
    const start = (((day - 1 + i) % AGRO_ROTATION.length) + AGRO_ROTATION.length) % AGRO_ROTATION.length;
    const rotated = [
      AGRO_ROTATION[start]!,
      AGRO_ROTATION[(start + 1) % 3]!,
      AGRO_ROTATION[(start + 2) % 3]!,
    ];
    rotated.sort((a, b) => counts[a] - counts[b]);

    let pickedKind: AgroKind | null = null;
    let pickedSpot: OpenAgroSpot | null = null;
    let pickedScore = -Infinity;

    for (const kind of rotated) {
      for (const spot of openSpots) {
        if (takenCells.has(spot.cell)) continue;
        if (!canApply(world, terrain, editFor(spot.cell, kind)).ok) continue;
        const score = spot.baseScore + agroKindBonus(world, terrain, spot, kind, simGardens, mills);
        if (
          pickedKind !== kind
            ? pickedSpot === null
            : score > pickedScore || (score === pickedScore && spot.cell < pickedSpot!.cell)
        ) {
          pickedKind = kind;
          pickedSpot = spot;
          pickedScore = score;
        }
      }
      if (pickedSpot !== null) break;
    }

    if (!pickedKind || !pickedSpot) break;
    takenCells.add(pickedSpot.cell);
    counts[pickedKind]++;
    if (pickedKind === 'garden' || pickedKind === 'wheat') {
      simGardens.add(pickedSpot.cell);
    }
    chosen.push({ cell: pickedSpot.cell, kind: pickedKind, score: pickedScore });
  }

  return chosen;
}
