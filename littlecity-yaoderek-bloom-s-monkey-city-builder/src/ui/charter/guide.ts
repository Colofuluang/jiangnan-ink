// Interactive goal placement locator, composite area planner, and non-blocking canvas overlay + guidance bar for Charter mode.
// Strictly uses el() + textContent (zero innerHTML concatenation) and static literal t('...') keys.

import type { ProjectedDelta, RecipeDiff } from '@/app/blueprint';
import { CELL_H, DIR4, SIZE_X, SIZE_Z, columnIndex, key, keyX, keyY, keyZ, type CellKey } from '@/core/grid';
import type { FloorKind, PlacedKind } from '@/core/kinds';
import type { Edit, Terrain, World } from '@/core/world';
import { t } from '@/i18n';
import { hasKind, hasRole } from '@/life/economy/bridge';
import type { Crowd } from '@/life/people/crowd';
import type { TownView } from '@/render/api';
import { plazas } from '@/resolve/facts/plazas.fact';
import { resolveShape } from '@/resolve/index';
import { buildNav, usableDoors } from '@/resolve/nav';
import type { ShapePlan, StructureId } from '@/resolve/plan';
import { isRuin } from '@/world/damage';
import { STALL } from '@/style/props';
import type { BlueprintCostDiff, TownSummary } from '@/world/ledger';
import { applyEdit, canApply } from '@/world/world';
import { extractZoneBoundaryEdges, type ZoneKind } from '@/world/zones';
import { el } from '../dom';
import type { ItemId } from '../pieces';
import { recipeLabel } from './hud';

export type CharterGoalId =
  | 'pop'
  | 'well'
  | 'fishing'
  | 'unblock'
  | 'quay_market'
  | 'treasury'
  | 'bread_barn'
  | 'food_stockpile'
  | 'raid_defense'
  | 'monument'
  | 'morale'
  | 'festival'
  | 'chop_trees';

export interface GuidedPlan {
  readonly goalId: CharterGoalId;
  readonly item: ItemId;
  readonly cell: CellKey | null;
  readonly banner: string;
  readonly draftEdits: readonly Edit[];
  readonly areaCols: readonly number[];
  readonly zoneBrush?: ZoneKind;
  readonly zoneCols?: readonly number[];
}

export interface GuideSearchContext {
  readonly world: World;
  readonly terrain: Terrain;
  readonly shape: ShapePlan;
  readonly crowd: Crowd | null;
  readonly summary: TownSummary;
}

export interface CharterGuideDraftMetrics {
  readonly cost: BlueprintCostDiff;
  readonly affordable: boolean;
  readonly projectedDelta: ProjectedDelta;
  readonly recipes?: RecipeDiff;
  readonly hasDraft: boolean;
}

export interface CharterGuideShowMeta {
  readonly areaCols?: readonly number[];
  readonly zoneBrush?: ZoneKind;
  readonly zoneCols?: readonly number[];
  readonly terrain?: Terrain;
  readonly metrics?: CharterGuideDraftMetrics | null;
}

export interface CharterGuideOptions {
  readonly root: HTMLElement;
  readonly view: TownView;
  readonly getTerrain?: () => Terrain;
  readonly onConfirmBuild?: () => void;
  readonly onCancel?: () => void;
  readonly onPreviewDraft?: (edits: readonly Edit[]) => void;
}

export interface CharterGuide {
  readonly overlayEl: Element;
  readonly pinEl: HTMLElement;
  readonly bannerEl: HTMLElement;
  show(
    cell: CellKey | null,
    banner: string,
    draftEdits?: readonly Edit[],
    meta?: CharterGuideShowMeta,
  ): void;
  updateMetrics(metrics: CharterGuideDraftMetrics | null): void;
  update(): void;
  clear(): void;
  isActive(): boolean;
  dispose(): void;
}

const SVG_NS = 'http://www.w3.org/2000/svg';
const CENTER_X = Math.floor(SIZE_X / 2);
const CENTER_Z = Math.floor(SIZE_Z / 2);

function setHidden(node: Element, hidden: boolean): void {
  if (hidden) node.setAttribute('hidden', '');
  else node.removeAttribute('hidden');
}

function createOverlayEl<K extends keyof SVGElementTagNameMap>(tag: K): Element {
  if (typeof document.createElementNS === 'function') {
    return document.createElementNS(SVG_NS, tag);
  }
  return document.createElement(tag);
}

interface TownConnectivity {
  readonly hasBuildings: boolean;
  readonly anchor: { readonly x: number; readonly z: number };
  readonly sameHeightSet: ReadonlySet<number>;
  readonly stepSet: ReadonlySet<number>;
}

function isLandHeight(h: number): boolean {
  return h >= 1 && h < 10;
}

function floodConnectedLand(
  terrain: Terrain,
  seeds: readonly number[],
  maxDelta: number,
): Set<number> {
  const visited = new Set<number>();
  const queue: number[] = [];
  for (const col of seeds) {
    if (visited.has(col)) continue;
    const h = terrain.height[col] ?? 0;
    if (!isLandHeight(h)) continue;
    visited.add(col);
    queue.push(col);
  }
  for (let head = 0; head < queue.length; head++) {
    const col = queue[head]!;
    const x = col % SIZE_X;
    const z = Math.floor(col / SIZE_X);
    const h = terrain.height[col] ?? 0;
    for (const [dx, dz] of DIR4) {
      const nx = x + dx;
      const nz = z + dz;
      if (nx < 1 || nx >= SIZE_X - 1 || nz < 1 || nz >= SIZE_Z - 1) continue;
      const ncol = columnIndex(nx, nz);
      if (visited.has(ncol)) continue;
      const nh = terrain.height[ncol] ?? 0;
      if (!isLandHeight(nh) || Math.abs(nh - h) > maxDelta) continue;
      visited.add(ncol);
      queue.push(ncol);
    }
  }
  return visited;
}

function buildTownConnectivity(world: World, terrain: Terrain): TownConnectivity {
  const seeds: number[] = [];
  let sumX = 0;
  let sumZ = 0;
  for (const [cell, block] of world.blocks) {
    if (block.kind === 'tree') continue;
    const x = keyX(cell);
    const z = keyZ(cell);
    seeds.push(columnIndex(x, z));
    sumX += x;
    sumZ += z;
  }
  if (seeds.length === 0) {
    return {
      hasBuildings: false,
      anchor: { x: CENTER_X, z: CENTER_Z },
      sameHeightSet: new Set(),
      stepSet: new Set(),
    };
  }
  return {
    hasBuildings: true,
    anchor: { x: sumX / seeds.length, z: sumZ / seeds.length },
    sameHeightSet: floodConnectedLand(terrain, seeds, 0),
    stepSet: floodConnectedLand(terrain, seeds, 1),
  };
}

function flatNeighborCount(
  terrain: Terrain,
  x: number,
  z: number,
  h: number,
): { readonly same4: number; readonly same8: number } {
  let same4 = 0;
  let same8 = 0;
  for (let dz = -1; dz <= 1; dz++) {
    for (let dx = -1; dx <= 1; dx++) {
      if (dx === 0 && dz === 0) continue;
      const nx = x + dx;
      const nz = z + dz;
      if (nx < 0 || nx >= SIZE_X || nz < 0 || nz >= SIZE_Z) continue;
      if ((terrain.height[columnIndex(nx, nz)] ?? 0) === h) {
        same8++;
        if (dx === 0 || dz === 0) same4++;
      }
    }
  }
  return { same4, same8 };
}

function scoreLandColumn(
  terrain: Terrain,
  x: number,
  z: number,
  h: number,
  conn: TownConnectivity,
  anchor?: { readonly x: number; readonly z: number; readonly h?: number },
): number {
  const col = columnIndex(x, z);
  const ax = anchor?.x ?? conn.anchor.x;
  const az = anchor?.z ?? conn.anchor.z;
  let score = 0;

  if (anchor?.h !== undefined) {
    if (h === anchor.h) score += 1_500_000;
    else if (Math.abs(h - anchor.h) <= 1) score += 300_000;
  }

  if (conn.hasBuildings) {
    if (conn.sameHeightSet.has(col)) score += 1_000_000;
    else if (conn.stepSet.has(col)) score += 250_000;
  }

  const { same4, same8 } = flatNeighborCount(terrain, x, z, h);
  if (same4 >= 3) score += 40_000;
  else if (same4 === 2) score += 15_000;
  else if (same4 <= 1) score -= 80_000;
  score += same8 * 2_000;
  score -= h * 150;
  score -= (x - ax) ** 2 + (z - az) ** 2;
  return score;
}

function scorePatchBase(
  terrain: Terrain,
  cols: readonly number[],
  cx: number,
  cz: number,
  h: number,
  conn: TownConnectivity,
  anchor?: { readonly x: number; readonly z: number; readonly h?: number },
): number {
  let touchesSame = false;
  let touchesStep = false;
  for (const col of cols) {
    if (conn.sameHeightSet.has(col)) touchesSame = true;
    else if (conn.stepSet.has(col)) touchesStep = true;
  }
  let score = 0;
  if (anchor?.h !== undefined) {
    if (h === anchor.h) score += 1_500_000;
    else if (Math.abs(h - anchor.h) <= 1) score += 300_000;
  }
  if (conn.hasBuildings) {
    if (touchesSame) score += 1_000_000;
    else if (touchesStep) score += 250_000;
  }
  const ax = anchor?.x ?? conn.anchor.x;
  const az = anchor?.z ?? conn.anchor.z;
  score -= h * 150;
  score -= (cx - ax) ** 2 + (cz - az) ** 2;
  return score;
}

function tryPlace(
  sim: World,
  terrain: Terrain,
  edit: Edit,
  out: Edit[],
): World | null {
  if (!canApply(sim, terrain, edit).ok) return null;
  out.push(edit);
  return applyEdit(sim, terrain, edit);
}

function collectPlanAreaCols(
  edits: readonly Edit[],
  zoneCols?: readonly number[],
  fallbackCell?: CellKey | null,
): number[] {
  const set = new Set<number>();
  for (const e of edits) {
    if ('cell' in e) {
      set.add(columnIndex(keyX(e.cell), keyZ(e.cell)));
    }
  }
  if (zoneCols) {
    for (const col of zoneCols) set.add(col);
  }
  if (set.size === 0 && fallbackCell != null) {
    set.add(columnIndex(keyX(fallbackCell), keyZ(fallbackCell)));
  }
  return [...set].sort((a, b) => a - b);
}

function isNearDock(world: World, x: number, z: number, reach = STALL.dockReach): boolean {
  for (const [cell, block] of world.blocks) {
    if (block.kind !== 'dock') continue;
    if (Math.abs(keyX(cell) - x) + Math.abs(keyZ(cell) - z) <= reach) return true;
  }
  return false;
}

function isMarketStallCell(world: World, cell: CellKey): boolean {
  return world.floors.get(cell) !== 'garden' && !isNearDock(world, keyX(cell), keyZ(cell));
}

function findBestLandBlock(
  world: World,
  terrain: Terrain,
  kind: PlacedKind,
  conn: TownConnectivity,
  anchor?: { readonly x: number; readonly z: number; readonly h?: number },
  predicate?: (cell: CellKey) => boolean,
): { readonly cell: CellKey | null; readonly edits: readonly Edit[] } {
  let bestCell: CellKey | null = null;
  let bestEdit: Edit | null = null;
  let bestScore = -Infinity;

  for (let z = 1; z < SIZE_Z - 1; z++) {
    for (let x = 1; x < SIZE_X - 1; x++) {
      const col = columnIndex(x, z);
      const h = terrain.height[col] ?? 0;
      if (!isLandHeight(h)) continue;
      const cell = key(x, h, z);
      if (predicate && !predicate(cell)) continue;
      const edit: Edit = { type: 'placeBlock', cell, kind, color: 0, from: null };
      if (!canApply(world, terrain, edit).ok) continue;
      const score = scoreLandColumn(terrain, x, z, h, conn, anchor);
      if (score > bestScore || (score === bestScore && (bestCell === null || cell < bestCell))) {
        bestScore = score;
        bestCell = cell;
        bestEdit = edit;
      }
    }
  }

  return bestCell !== null && bestEdit ? { cell: bestCell, edits: [bestEdit] } : { cell: null, edits: [] };
}

function findBestFloorEdit(
  world: World,
  terrain: Terrain,
  floor: FloorKind,
  conn: TownConnectivity,
  anchor?: { readonly x: number; readonly z: number; readonly h?: number },
): { readonly cell: CellKey | null; readonly edits: readonly Edit[] } {
  let bestCell: CellKey | null = null;
  let bestEdit: Edit | null = null;
  let bestScore = -Infinity;

  for (let z = 1; z < SIZE_Z - 1; z++) {
    for (let x = 1; x < SIZE_X - 1; x++) {
      const col = columnIndex(x, z);
      const h = terrain.height[col] ?? 0;
      if (!isLandHeight(h)) continue;
      const cell = key(x, h, z);
      const edit: Edit = { type: 'placeFloor', cell, floor };
      if (!canApply(world, terrain, edit).ok) continue;
      const score = scoreLandColumn(terrain, x, z, h, conn, anchor);
      if (score > bestScore || (score === bestScore && (bestCell === null || cell < bestCell))) {
        bestScore = score;
        bestCell = cell;
        bestEdit = edit;
      }
    }
  }

  return bestCell !== null && bestEdit ? { cell: bestCell, edits: [bestEdit] } : { cell: null, edits: [] };
}

function touchesWaterColumn(terrain: Terrain, x: number, z: number): boolean {
  for (const [dx, dz] of DIR4) {
    const nx = x + dx;
    const nz = z + dz;
    if (nx < 0 || nx >= SIZE_X || nz < 0 || nz >= SIZE_Z) continue;
    if ((terrain.height[columnIndex(nx, nz)] ?? 0) === 0) return true;
  }
  return false;
}

function countPlanShutInHouses(world: World, terrain: Terrain): number {
  const shape = resolveShape(world, terrain, {});
  const nav = buildNav(shape, { props: [], actors: [], sockets: [], nav: null });
  let shutIn = 0;
  for (const s of shape.structures.values()) {
    if (s.kind !== 'house' || s.cells.length === 0) continue;
    if (usableDoors(nav, s.id).length === 0) shutIn++;
  }
  return shutIn;
}

function findFlatColsInRect(
  terrain: Terrain,
  x0: number,
  z0: number,
  w: number,
  d: number,
  h: number,
): number[] | null {
  if (x0 < 1 || z0 < 1 || x0 + w >= SIZE_X || z0 + d >= SIZE_Z) return null;
  const cols: number[] = [];
  for (let dz = 0; dz < d; dz++) {
    for (let dx = 0; dx < w; dx++) {
      const col = columnIndex(x0 + dx, z0 + dz);
      if ((terrain.height[col] ?? 0) !== h) return null;
      cols.push(col);
    }
  }
  return cols;
}

/** Plan a connected residential zone + multi-house + path street cluster for Population goals. */
function findResidentialClusterPlan(
  world: World,
  terrain: Terrain,
  conn: TownConnectivity,
): { readonly cell: CellKey | null; readonly edits: readonly Edit[]; readonly zoneCols: readonly number[] } {
  const candidates: Array<{
    readonly score: number;
    readonly cell: CellKey;
    readonly edits: Edit[];
    readonly zoneCols: number[];
    readonly sim: World;
  }> = [];

  const tryRectPattern = (x0: number, z0: number, horizontal: boolean): void => {
    const w = horizontal ? 4 : 3;
    const d = horizontal ? 3 : 4;
    const h = terrain.height[columnIndex(x0, z0)] ?? 0;
    if (!isLandHeight(h)) return;
    const cols = findFlatColsInRect(terrain, x0, z0, w, d, h);
    if (!cols) return;

    const pathOffsets: readonly (readonly [number, number])[] = horizontal
      ? [
          [0, 1],
          [1, 1],
          [2, 1],
          [3, 1],
        ]
      : [
          [1, 0],
          [1, 1],
          [1, 2],
          [1, 3],
        ];
    const houseOffsets: readonly (readonly [number, number])[] = horizontal
      ? [
          [0, 0],
          [2, 0],
          [1, 2],
          [3, 2],
        ]
      : [
          [0, 0],
          [0, 2],
          [2, 1],
          [2, 3],
        ];

    let sim = world;
    const edits: Edit[] = [];
    let clearedTrees = 0;
    for (const [dx, dz] of pathOffsets) {
      const cell = key(x0 + dx, h, z0 + dz);
      if (sim.floors.get(cell) === 'path' || sim.floors.get(cell) === 'plaza') continue;
      if (sim.blocks.get(cell)?.kind === 'tree') {
        const cleared = tryPlace(sim, terrain, { type: 'eraseBlock', cell }, edits);
        if (!cleared) return;
        sim = cleared;
        clearedTrees++;
      }
      const next = tryPlace(sim, terrain, { type: 'placeFloor', cell, floor: 'path' }, edits);
      if (!next) return;
      sim = next;
    }

    let firstHouse: CellKey | null = null;
    let houseCount = 0;
    for (const [dx, dz] of houseOffsets) {
      if (houseCount >= 3) break;
      const hx = x0 + dx;
      const hz = z0 + dz;
      // Avoid h=1 waterfront tiles: R-H05 makes them boathouses whose door opens into unwalkable water
      if (h === 1 && touchesWaterColumn(terrain, hx, hz)) continue;
      const streetCell = horizontal ? key(hx, h, z0 + 1) : key(x0 + 1, h, hz);
      const streetFloor = sim.floors.get(streetCell);
      if ((streetFloor !== 'path' && streetFloor !== 'plaza') || sim.blocks.has(streetCell)) continue;
      const cell = key(hx, h, hz);
      const next = tryPlace(
        sim,
        terrain,
        { type: 'placeBlock', cell, kind: 'house', color: 'auto', from: null },
        edits,
      );
      if (next) {
        sim = next;
        if (firstHouse === null) firstHouse = cell;
        houseCount++;
      }
    }

    if (firstHouse === null || houseCount < 2) return;
    const score =
      scorePatchBase(terrain, cols, x0 + w / 2, z0 + d / 2, h, conn) +
      houseCount * 50_000 +
      edits.length * 100 -
      clearedTrees * 50_000;
    candidates.push({ score, cell: firstHouse, edits, zoneCols: cols, sim });
  };

  for (let z0 = 1; z0 < SIZE_Z - 3; z0++) {
    for (let x0 = 1; x0 < SIZE_X - 3; x0++) {
      tryRectPattern(x0, z0, true);
      tryRectPattern(x0, z0, false);
    }
  }

  const baselineShutIn = countPlanShutInHouses(world, terrain);
  if (candidates.length > 0) {
    candidates.sort((a, b) => b.score - a.score || a.cell - b.cell);
    for (const cand of candidates) {
      if (countPlanShutInHouses(cand.sim, terrain) <= baselineShutIn) {
        return { cell: cand.cell, edits: cand.edits, zoneCols: cand.zoneCols };
      }
    }
  }

  // Fallback on rugged terrain: anchor on best legal non-boathouse tile and collect connected same-height neighbors
  const single = findBestLandBlock(
    world,
    terrain,
    'house',
    conn,
    undefined,
    (c) => !(keyY(c) === 1 && touchesWaterColumn(terrain, keyX(c), keyZ(c))),
  );
  if (single.cell === null) return { cell: null, edits: [], zoneCols: [] };

  const ax = keyX(single.cell);
  const ah = keyY(single.cell);
  const az = keyZ(single.cell);
  const zoneSet = new Set<number>([columnIndex(ax, az)]);
  const queue: number[] = [columnIndex(ax, az)];
  for (let head = 0; head < queue.length && zoneSet.size < 9; head++) {
    const col = queue[head]!;
    const cx = col % SIZE_X;
    const cz = Math.floor(col / SIZE_X);
    for (const [dx, dz] of DIR4) {
      const nx = cx + dx;
      const nz = cz + dz;
      if (nx < 1 || nx >= SIZE_X - 1 || nz < 1 || nz >= SIZE_Z - 1) continue;
      const ncol = columnIndex(nx, nz);
      if (zoneSet.has(ncol) || (terrain.height[ncol] ?? 0) !== ah) continue;
      zoneSet.add(ncol);
      queue.push(ncol);
      if (zoneSet.size >= 9) break;
    }
  }

  const edits: Edit[] = [];
  let sim = world;
  let pathCell: CellKey | null = null;
  for (const [dx, dz] of DIR4) {
    const nx = ax + dx;
    const nz = az + dz;
    if ((terrain.height[columnIndex(nx, nz)] ?? 0) !== ah) continue;
    const cand = key(nx, ah, nz);
    const next = tryPlace(sim, terrain, { type: 'placeFloor', cell: cand, floor: 'path' }, edits);
    if (next) {
      sim = next;
      pathCell = cand;
      break;
    }
  }
  const houseNext = tryPlace(
    sim,
    terrain,
    { type: 'placeBlock', cell: single.cell, kind: 'house', color: 'auto', from: null },
    edits,
  );
  if (houseNext && pathCell !== null) {
    sim = houseNext;
    const px = keyX(pathCell);
    const pz = keyZ(pathCell);
    for (const [dx, dz] of DIR4) {
      const nx = px + dx;
      const nz = pz + dz;
      if ((terrain.height[columnIndex(nx, nz)] ?? 0) !== ah) continue;
      if (ah === 1 && touchesWaterColumn(terrain, nx, nz)) continue;
      const candHouse = key(nx, ah, nz);
      if (candHouse === single.cell) continue;
      if (
        tryPlace(
          sim,
          terrain,
          { type: 'placeBlock', cell: candHouse, kind: 'house', color: 'auto', from: null },
          edits,
        )
      ) {
        break;
      }
    }
  }

  return {
    cell: single.cell,
    edits: edits.length > 0 ? edits : single.edits,
    zoneCols: [...zoneSet].sort((a, b) => a - b),
  };
}

/** Plan a 3x3 flat market plaza + 2 outer-edge stalls (Grand Market Square). */
function findFlat3x3PlazaAndStallsEdits(
  world: World,
  terrain: Terrain,
  conn: TownConnectivity,
): { readonly cell: CellKey | null; readonly edits: readonly Edit[] } {
  let bestCell: CellKey | null = null;
  let bestEdits: Edit[] = [];
  let bestScore = -Infinity;

  // Prefer south & east visible perimeter positions spaced apart around the 3x3 plaza
  const perimeterOffsets: readonly (readonly [number, number])[] = [
    [-1, 2],
    [1, 2],
    [2, -1],
    [2, 1],
    [0, 2],
    [2, 0],
    [-2, 1],
    [-2, -1],
    [1, -2],
    [-1, -2],
    [-2, 0],
    [0, -2],
  ];

  for (let cz = 2; cz < SIZE_Z - 2; cz++) {
    for (let cx = 2; cx < SIZE_X - 2; cx++) {
      const h = terrain.height[columnIndex(cx, cz)] ?? 0;
      if (!isLandHeight(h)) continue;

      let flat = true;
      let sim = world;
      const edits: Edit[] = [];
      let touchesSame = false;
      let touchesStep = false;

      for (let dz = -1; dz <= 1 && flat; dz++) {
        for (let dx = -1; dx <= 1; dx++) {
          const x = cx + dx;
          const z = cz + dz;
          const col = columnIndex(x, z);
          if ((terrain.height[col] ?? 0) !== h) {
            flat = false;
            break;
          }
          const edit: Edit = { type: 'placeFloor', cell: key(x, h, z), floor: 'plaza' };
          if (!canApply(sim, terrain, edit).ok) {
            flat = false;
            break;
          }
          sim = applyEdit(sim, terrain, edit);
          edits.push(edit);
          if (conn.sameHeightSet.has(col)) touchesSame = true;
          else if (conn.stepSet.has(col)) touchesStep = true;
        }
      }

      if (!flat || edits.length !== 9) continue;

      let stallsPlaced = 0;
      let lastStall: readonly [number, number] | null = null;
      for (const [dx, dz] of perimeterOffsets) {
        if (stallsPlaced >= 2) break;
        const sx = cx + dx;
        const sz = cz + dz;
        if (sx < 1 || sx >= SIZE_X - 1 || sz < 1 || sz >= SIZE_Z - 1) continue;
        if ((terrain.height[columnIndex(sx, sz)] ?? 0) !== h) continue;
        if (lastStall && Math.abs(lastStall[0] - sx) + Math.abs(lastStall[1] - sz) < 2) continue;
        const next = tryPlace(
          sim,
          terrain,
          { type: 'placeBlock', cell: key(sx, h, sz), kind: 'stall', color: 0, from: null },
          edits,
        );
        if (next) {
          sim = next;
          stallsPlaced++;
          lastStall = [sx, sz];
        }
      }
      if (stallsPlaced < 2) {
        for (const [dx, dz] of perimeterOffsets) {
          if (stallsPlaced >= 2) break;
          const sx = cx + dx;
          const sz = cz + dz;
          if (sx < 1 || sx >= SIZE_X - 1 || sz < 1 || sz >= SIZE_Z - 1) continue;
          if ((terrain.height[columnIndex(sx, sz)] ?? 0) !== h) continue;
          const next = tryPlace(
            sim,
            terrain,
            { type: 'placeBlock', cell: key(sx, h, sz), kind: 'stall', color: 0, from: null },
            edits,
          );
          if (next) {
            sim = next;
            stallsPlaced++;
          }
        }
      }

      let score = stallsPlaced * 200_000;
      if (conn.hasBuildings) {
        if (touchesSame) score += 1_000_000;
        else if (touchesStep) score += 250_000;
      }
      score -= h * 150;
      score -= (cx - conn.anchor.x) ** 2 + (cz - conn.anchor.z) ** 2;

      const centerCell = key(cx, h, cz);
      if (score > bestScore || (score === bestScore && (bestCell === null || centerCell < bestCell))) {
        bestScore = score;
        bestCell = centerCell;
        bestEdits = edits;
      }
    }
  }

  return bestCell !== null ? { cell: bestCell, edits: bestEdits } : { cell: null, edits: [] };
}

/** Plan a shallow-shore 3-tile pier + shoreline fish stall (+ optional shore path). */
function findShallowPierAndFishStallEdits(
  world: World,
  terrain: Terrain,
  conn: TownConnectivity,
): { readonly cell: CellKey | null; readonly edits: readonly Edit[] } {
  let bestCell: CellKey | null = null;
  let bestEdits: Edit[] = [];
  let bestScore = -Infinity;

  for (let z = 1; z < SIZE_Z - 1; z++) {
    for (let x = 1; x < SIZE_X - 1; x++) {
      if ((terrain.height[columnIndex(x, z)] ?? 0) !== 0) continue;

      for (const [bx, bz] of DIR4) {
        const lx = x + bx;
        const lz = z + bz;
        if (lx < 1 || lx >= SIZE_X - 1 || lz < 1 || lz >= SIZE_Z - 1) continue;
        const landCol = columnIndex(lx, lz);
        // Strictly shallow shore (h === 1), never cliffs (h >= 2)
        if ((terrain.height[landCol] ?? 0) !== 1) continue;

        const dx = -bx;
        const dz = -bz;
        let openWater = true;
        for (let k = 0; k < 3; k++) {
          const px = x + dx * k;
          const pz = z + dz * k;
          if (px < 1 || px >= SIZE_X - 1 || pz < 1 || pz >= SIZE_Z - 1) {
            openWater = false;
            break;
          }
          if ((terrain.height[columnIndex(px, pz)] ?? 0) !== 0) {
            openWater = false;
            break;
          }
        }
        if (!openWater) continue;

        let sim = world;
        const edits: Edit[] = [];
        let valid = true;
        for (let k = 0; k < 3; k++) {
          const cell = key(x + dx * k, 0, z + dz * k);
          const next = tryPlace(
            sim,
            terrain,
            { type: 'placeBlock', cell, kind: 'dock', color: 0, from: null },
            edits,
          );
          if (!next) {
            valid = false;
            break;
          }
          sim = next;
        }
        if (!valid || edits.length !== 3) continue;

        // Score open lateral water & seaward clearance so real islands pick clean pier silhouettes
        let lateralOpen = 0;
        const perpX = dz;
        const perpZ = dx;
        for (let k = 1; k < 3; k++) {
          const px = x + dx * k;
          const pz = z + dz * k;
          if ((terrain.height[columnIndex(px + perpX, pz + perpZ)] ?? 0) === 0) lateralOpen++;
          if ((terrain.height[columnIndex(px - perpX, pz - perpZ)] ?? 0) === 0) lateralOpen++;
        }
        const tipX = x + dx * 3;
        const tipZ = z + dz * 3;
        if (tipX >= 0 && tipX < SIZE_X && tipZ >= 0 && tipZ < SIZE_Z) {
          if ((terrain.height[columnIndex(tipX, tipZ)] ?? 0) === 0) lateralOpen++;
        }

        // Attach shoreline fish stall (within <= 3 column steps of dock (x, z))
        let hasStall = false;
        for (const [sdx, sdz] of DIR4) {
          const sx = lx + sdx;
          const sz = lz + sdz;
          if (sx < 1 || sx >= SIZE_X - 1 || sz < 1 || sz >= SIZE_Z - 1) continue;
          if (sx === x && sz === z) continue;
          const sh = terrain.height[columnIndex(sx, sz)] ?? 0;
          if (!isLandHeight(sh)) continue;
          if (Math.abs(sx - x) + Math.abs(sz - z) > 3) continue;
          const stallCell = key(sx, sh, sz);
          if (!canApply(sim, terrain, { type: 'placeBlock', cell: stallCell, kind: 'stall', color: 0, from: null }).ok) {
            continue;
          }
          const shoreCell = key(lx, 1, lz);
          if (sim.floors.get(shoreCell) !== 'path' && sim.floors.get(shoreCell) !== 'plaza') {
            const withPath = tryPlace(sim, terrain, { type: 'placeFloor', cell: shoreCell, floor: 'path' }, edits);
            if (withPath) sim = withPath;
          }
          const withStall = tryPlace(
            sim,
            terrain,
            { type: 'placeBlock', cell: stallCell, kind: 'stall', color: 0, from: null },
            edits,
          );
          if (withStall) {
            sim = withStall;
            hasStall = true;
            break;
          }
        }

        if (!hasStall) {
          const shoreCell = key(lx, 1, lz);
          const withStall = tryPlace(
            sim,
            terrain,
            { type: 'placeBlock', cell: shoreCell, kind: 'stall', color: 0, from: null },
            edits,
          );
          if (withStall) {
            hasStall = true;
          }
        }

        let score = (hasStall ? 200_000 : 0) + lateralOpen * 500;
        if (conn.hasBuildings) {
          if (conn.sameHeightSet.has(landCol)) score += 1_000_000;
          else if (conn.stepSet.has(landCol)) score += 250_000;
        }
        score += flatNeighborCount(terrain, lx, lz, 1).same8 * 2_000;
        score -= (x - conn.anchor.x) ** 2 + (z - conn.anchor.z) ** 2;

        const firstCell = key(x, 0, z);
        if (
          score > bestScore ||
          (score === bestScore && (bestCell === null || firstCell < bestCell))
        ) {
          bestScore = score;
          bestCell = firstCell;
          bestEdits = edits;
        }
      }
    }
  }

  return bestCell !== null ? { cell: bestCell, edits: bestEdits } : { cell: null, edits: [] };
}

/** Plan agro zone + 2x2 wheat field (garden) + windmill + bakery stall (+ path). */
function findBreadChainPlan(
  world: World,
  terrain: Terrain,
  shape: ShapePlan,
  conn: TownConnectivity,
): { readonly cell: CellKey | null; readonly edits: readonly Edit[]; readonly zoneCols: readonly number[] } {
  const existingMill = findFirstKindCell(world, 'windmill');
  if (existingMill !== null) {
    const mx = keyX(existingMill);
    const mh = keyY(existingMill);
    const mz = keyZ(existingMill);
    const edits: Edit[] = [];
    let sim = world;
    const zoneSet = new Set<number>([columnIndex(mx, mz)]);
    let gardenCount = 0;

    for (let dz = -2; dz <= 2; dz++) {
      for (let dx = -2; dx <= 2; dx++) {
        if (Math.abs(dx) + Math.abs(dz) > 2 || (dx === 0 && dz === 0)) continue;
        const gx = mx + dx;
        const gz = mz + dz;
        if (gx < 1 || gx >= SIZE_X - 1 || gz < 1 || gz >= SIZE_Z - 1) continue;
        if ((terrain.height[columnIndex(gx, gz)] ?? 0) !== mh) continue;
        zoneSet.add(columnIndex(gx, gz));
        const gcell = key(gx, mh, gz);
        if (sim.floors.get(gcell) === 'garden') {
          gardenCount++;
          continue;
        }
        if (gardenCount < 4) {
          const next = tryPlace(sim, terrain, { type: 'placeFloor', cell: gcell, floor: 'garden' }, edits);
          if (next) {
            sim = next;
            gardenCount++;
          }
        }
      }
    }

    const stallPick = findBestLandBlock(
      sim,
      terrain,
      'stall',
      conn,
      { x: mx, z: mz, h: mh },
      (c) => isMarketStallCell(sim, c),
    );
    let focusCell: CellKey | null = stallPick.cell;
    if (stallPick.edits.length > 0 && stallPick.cell !== null) {
      tryPlace(sim, terrain, stallPick.edits[0]!, edits);
    } else if (edits.length > 0 && 'cell' in edits[0]!) {
      focusCell = edits[0].cell;
    }

    if (edits.length > 0) {
      return {
        cell: focusCell ?? existingMill,
        edits,
        zoneCols: [...zoneSet].sort((a, b) => a - b),
      };
    }
  }

  let bestScore = -Infinity;
  let bestCell: CellKey | null = null;
  let bestEdits: Edit[] = [];
  let bestZoneCols: number[] = [];

  for (let z0 = 1; z0 < SIZE_Z - 3; z0++) {
    for (let x0 = 1; x0 < SIZE_X - 4; x0++) {
      const h = terrain.height[columnIndex(x0, z0)] ?? 0;
      if (!isLandHeight(h)) continue;
      const cols = findFlatColsInRect(terrain, x0, z0, 4, 3, h);
      if (!cols) continue;

      let sim = world;
      const edits: Edit[] = [];
      let fieldOk = true;
      for (const [dx, dz] of [
        [0, 0],
        [1, 0],
        [0, 1],
        [1, 1],
      ] as const) {
        const next = tryPlace(
          sim,
          terrain,
          { type: 'placeFloor', cell: key(x0 + dx, h, z0 + dz), floor: 'garden' },
          edits,
        );
        if (!next) {
          fieldOk = false;
          break;
        }
        sim = next;
      }
      if (!fieldOk) continue;

      const millCell = key(x0 + 2, h, z0);
      const withMill = tryPlace(
        sim,
        terrain,
        { type: 'placeBlock', cell: millCell, kind: 'windmill', color: 0, from: null },
        edits,
      );
      if (!withMill) continue;
      sim = withMill;

      const withPath = tryPlace(
        sim,
        terrain,
        { type: 'placeFloor', cell: key(x0 + 2, h, z0 + 1), floor: 'path' },
        edits,
      );
      if (withPath) sim = withPath;

      let hasBakery = false;
      for (const [dx, dz] of [
        [3, 1],
        [2, 2],
        [3, 0],
      ] as const) {
        const stallCell = key(x0 + dx, h, z0 + dz);
        if (!isMarketStallCell(sim, stallCell)) continue;
        const next = tryPlace(
          sim,
          terrain,
          { type: 'placeBlock', cell: stallCell, kind: 'stall', color: 0, from: null },
          edits,
        );
        if (next) {
          hasBakery = true;
          break;
        }
      }
      if (!hasBakery) continue;

      const score = scorePatchBase(terrain, cols, x0 + 2, z0 + 1, h, conn) + (hasRole(shape, 'windmill') ? 0 : 100_000);
      if (score > bestScore || (score === bestScore && (bestCell === null || millCell < bestCell))) {
        bestScore = score;
        bestCell = millCell;
        bestEdits = edits;
        bestZoneCols = cols;
      }
    }
  }

  if (bestCell !== null) {
    return { cell: bestCell, edits: bestEdits, zoneCols: bestZoneCols };
  }

  const single = findBestLandBlock(world, terrain, 'windmill', conn);
  if (single.cell === null) return { cell: null, edits: [], zoneCols: [] };
  const mx = keyX(single.cell);
  const mh = keyY(single.cell);
  const mz = keyZ(single.cell);
  const edits: Edit[] = [single.edits[0]!];
  let sim = applyEdit(world, terrain, single.edits[0]!);
  const zoneSet = new Set<number>([columnIndex(mx, mz)]);
  let gardenCount = 0;
  for (let dz = -2; dz <= 2 && gardenCount < 4; dz++) {
    for (let dx = -2; dx <= 2 && gardenCount < 4; dx++) {
      if (dx === 0 && dz === 0) continue;
      const gx = mx + dx;
      const gz = mz + dz;
      if (gx < 1 || gx >= SIZE_X - 1 || gz < 1 || gz >= SIZE_Z - 1) continue;
      if ((terrain.height[columnIndex(gx, gz)] ?? 0) !== mh) continue;
      const next = tryPlace(sim, terrain, { type: 'placeFloor', cell: key(gx, mh, gz), floor: 'garden' }, edits);
      if (next) {
        sim = next;
        gardenCount++;
        zoneSet.add(columnIndex(gx, gz));
      }
    }
  }
  const stall = findBestLandBlock(
    sim,
    terrain,
    'stall',
    conn,
    { x: mx, z: mz, h: mh },
    (c) => isMarketStallCell(sim, c),
  );
  if (stall.edits[0]) edits.push(stall.edits[0]);
  return { cell: single.cell, edits, zoneCols: [...zoneSet].sort((a, b) => a - b) };
}

/** Plan a 3x2 farm barn + 3x2 field + agro zone for Food Stockpile goals. */
function findBarnAndFieldPlan(
  world: World,
  terrain: Terrain,
  shape: ShapePlan,
  conn: TownConnectivity,
): { readonly cell: CellKey | null; readonly edits: readonly Edit[]; readonly zoneCols: readonly number[] } {
  const squares = plazas(shape.facts).list.filter((p) => p.square);
  const candidates: Array<{
    readonly score: number;
    readonly cell: CellKey;
    readonly edits: Edit[];
    readonly zoneCols: number[];
    readonly sim: World;
  }> = [];

  for (let z0 = 1; z0 < SIZE_Z - 4; z0++) {
    for (let x0 = 1; x0 < SIZE_X - 3; x0++) {
      const h = terrain.height[columnIndex(x0, z0)] ?? 0;
      if (!isLandHeight(h)) continue;
      const cols = findFlatColsInRect(terrain, x0, z0, 3, 4, h);
      if (!cols) continue;

      let sim = world;
      const edits: Edit[] = [];
      let fieldOk = true;
      const agroCols: number[] = [];
      for (let dz = 0; dz < 2 && fieldOk; dz++) {
        for (let dx = 0; dx < 3; dx++) {
          const next = tryPlace(
            sim,
            terrain,
            { type: 'placeFloor', cell: key(x0 + dx, h, z0 + dz), floor: 'garden' },
            edits,
          );
          if (!next) {
            fieldOk = false;
            break;
          }
          sim = next;
          agroCols.push(columnIndex(x0 + dx, z0 + dz));
        }
      }
      if (!fieldOk) continue;

      let barnOk = true;
      let firstHouse: CellKey | null = null;
      for (let dz = 2; dz < 4 && barnOk; dz++) {
        for (let dx = 0; dx < 3; dx++) {
          const hcell = key(x0 + dx, h, z0 + dz);
          const next = tryPlace(
            sim,
            terrain,
            { type: 'placeBlock', cell: hcell, kind: 'house', color: 0, from: null },
            edits,
          );
          if (!next) {
            barnOk = false;
            break;
          }
          if (firstHouse === null) firstHouse = hcell;
          sim = next;
        }
      }
      if (!barnOk || firstHouse === null) continue;

      const awayFromPlaza = squares.every((sq) =>
        sq.cells.every((pc) => Math.abs(keyX(pc) - (x0 + 1)) > 6 || Math.abs(keyZ(pc) - (z0 + 2)) > 6),
      );
      const score = scorePatchBase(terrain, cols, x0 + 1, z0 + 2, h, conn) + (awayFromPlaza ? 300_000 : 0);
      candidates.push({ score, cell: firstHouse, edits, zoneCols: agroCols, sim });
    }
  }

  if (candidates.length > 0) {
    const baselineShutIn = countPlanShutInHouses(world, terrain);
    candidates.sort((a, b) => b.score - a.score || a.cell - b.cell);
    for (const cand of candidates) {
      if (countPlanShutInHouses(cand.sim, terrain) <= baselineShutIn) {
        return { cell: cand.cell, edits: cand.edits, zoneCols: cand.zoneCols };
      }
    }
    return { cell: candidates[0]!.cell, edits: candidates[0]!.edits, zoneCols: candidates[0]!.zoneCols };
  }
  return findBreadChainPlan(world, terrain, shape, conn);
}

/** Plan a 2-cell chapel + 3-storey steeple tower (21 timber, 0 florins) for Monument goals. */
function findCathedralSteeplePlan(
  world: World,
  terrain: Terrain,
  conn: TownConnectivity,
): { readonly cell: CellKey | null; readonly edits: readonly Edit[] } {
  const candidates: Array<{
    readonly score: number;
    readonly cell: CellKey;
    readonly edits: Edit[];
    readonly sim: World;
  }> = [];

  const tryFootprint = (
    c0: readonly [number, number],
    c1: readonly [number, number],
    c2: readonly [number, number],
    h: number,
  ): void => {
    const cols = [
      columnIndex(c0[0], c0[1]),
      columnIndex(c1[0], c1[1]),
      columnIndex(c2[0], c2[1]),
    ];
    let sim = world;
    const edits: Edit[] = [];
    for (const [x, z] of [c0, c1]) {
      const next = tryPlace(
        sim,
        terrain,
        { type: 'placeBlock', cell: key(x, h, z), kind: 'house', color: 0, from: null },
        edits,
      );
      if (!next) return;
      sim = next;
    }
    const steepleBase = key(c2[0], h, c2[1]);
    for (let dy = 0; dy < 3; dy++) {
      const next = tryPlace(
        sim,
        terrain,
        { type: 'placeBlock', cell: key(c2[0], h + dy, c2[1]), kind: 'tower', color: 0, from: null },
        edits,
      );
      if (!next) return;
      sim = next;
    }

    let isolatedFromNeighbors = true;
    for (const [x, z] of [c0, c1, c2]) {
      for (const [dx, dz] of DIR4) {
        const nx = x + dx;
        const nz = z + dz;
        if (nx < 0 || nx >= SIZE_X || nz < 0 || nz >= SIZE_Z) continue;
        const nh = terrain.height[columnIndex(nx, nz)] ?? 0;
        const nb = world.blocks.get(key(nx, nh, nz));
        if (nb && (nb.kind === 'house' || nb.kind === 'tower')) {
          isolatedFromNeighbors = false;
          break;
        }
      }
      if (!isolatedFromNeighbors) break;
    }

    const score =
      scorePatchBase(terrain, cols, (c0[0] + c1[0] + c2[0]) / 3, (c0[1] + c1[1] + c2[1]) / 3, h, conn) +
      (isolatedFromNeighbors ? 250_000 : 0);
    candidates.push({ score, cell: steepleBase, edits, sim });
  };

  for (let z = 1; z < SIZE_Z - 1; z++) {
    for (let x = 1; x < SIZE_X - 1; x++) {
      const h = terrain.height[columnIndex(x, z)] ?? 0;
      if (!isLandHeight(h)) continue;
      if (x + 2 < SIZE_X - 1 && findFlatColsInRect(terrain, x, z, 3, 1, h)) {
        tryFootprint([x, z], [x + 1, z], [x + 2, z], h);
      }
      if (z + 2 < SIZE_Z - 1 && findFlatColsInRect(terrain, x, z, 1, 3, h)) {
        tryFootprint([x, z], [x, z + 1], [x, z + 2], h);
      }
    }
  }

  if (candidates.length > 0) {
    const baselineShutIn = countPlanShutInHouses(world, terrain);
    candidates.sort((a, b) => b.score - a.score || a.cell - b.cell);
    for (const cand of candidates) {
      if (countPlanShutInHouses(cand.sim, terrain) <= baselineShutIn) {
        return { cell: cand.cell, edits: cand.edits };
      }
    }
  }
  return findMonumentClusterPlan(world, terrain, conn);
}

/** Plan a 2x2x3 marble keep (6 marble blocks) or stacked marble tower for Monument goals. */
function findMonumentClusterPlan(
  world: World,
  terrain: Terrain,
  conn: TownConnectivity,
): { readonly cell: CellKey | null; readonly edits: readonly Edit[] } {
  let bestScore = -Infinity;
  let bestCell: CellKey | null = null;
  let bestEdits: Edit[] = [];

  for (let z0 = 1; z0 < SIZE_Z - 2; z0++) {
    for (let x0 = 1; x0 < SIZE_X - 2; x0++) {
      const h = terrain.height[columnIndex(x0, z0)] ?? 0;
      if (!isLandHeight(h)) continue;
      const cols = findFlatColsInRect(terrain, x0, z0, 2, 2, h);
      if (!cols) continue;

      let sim = world;
      const edits: Edit[] = [];
      let valid = true;
      for (const [dx, dz] of [
        [0, 0],
        [1, 0],
        [0, 1],
        [1, 1],
      ] as const) {
        const next = tryPlace(
          sim,
          terrain,
          { type: 'placeBlock', cell: key(x0 + dx, h, z0 + dz), kind: 'marble', color: 0, from: null },
          edits,
        );
        if (!next) {
          valid = false;
          break;
        }
        sim = next;
      }
      if (!valid) continue;

      for (const dy of [1, 2]) {
        const next = tryPlace(
          sim,
          terrain,
          { type: 'placeBlock', cell: key(x0, h + dy, z0), kind: 'marble', color: 0, from: null },
          edits,
        );
        if (next) sim = next;
      }

      const rootCell = key(x0, h, z0);
      const score = scorePatchBase(terrain, cols, x0 + 0.5, z0 + 0.5, h, conn) + edits.length * 10_000;
      if (score > bestScore || (score === bestScore && (bestCell === null || rootCell < bestCell))) {
        bestScore = score;
        bestCell = rootCell;
        bestEdits = edits;
      }
    }
  }

  if (bestCell !== null) return { cell: bestCell, edits: bestEdits };
  return findBestLandBlock(world, terrain, 'marble', conn);
}

function findNativeTreeEdits(world: World, terrain: Terrain, limit = 5): {
  readonly cell: CellKey | null;
  readonly edits: readonly Edit[];
} {
  const candidates: Array<{ readonly cell: CellKey; readonly dist: number }> = [];
  for (const [cell, block] of world.blocks) {
    if (block.kind !== 'tree') continue;
    if (!canApply(world, terrain, { type: 'eraseBlock', cell }).ok) continue;
    const dist = (keyX(cell) - CENTER_X) ** 2 + (keyZ(cell) - CENTER_Z) ** 2;
    candidates.push({ cell, dist });
  }
  candidates.sort((a, b) => a.dist - b.dist || a.cell - b.cell);
  const picked = candidates.slice(0, limit);
  return {
    cell: picked[0]?.cell ?? null,
    edits: picked.map((c) => ({ type: 'eraseBlock', cell: c.cell })),
  };
}

function findShutInEdits(
  world: World,
  terrain: Terrain,
  shape: ShapePlan,
  crowd: Crowd | null,
): { readonly cell: CellKey | null; readonly edits: readonly Edit[] } {
  if (!crowd) return { cell: null, edits: [] };
  const edits: Edit[] = [];
  const seen = new Set<CellKey>();
  let firstCell: CellKey | null = null;
  let sim = world;

  for (const person of crowd.people) {
    if (!person.shutIn || person.mode === 'gone' || person.raider) continue;
    const s = shape.structures.get(person.home);
    if (!s || s.cells.length === 0) continue;
    let foundBlocker = false;
    for (const cell of s.cells) {
      const x = keyX(cell);
      const y = keyY(cell);
      const z = keyZ(cell);
      for (const [dx, dz] of DIR4) {
        const adj = key(x + dx, y, z + dz);
        if (seen.has(adj)) continue;
        const blocker = sim.blocks.get(adj);
        if (blocker && canApply(sim, terrain, { type: 'eraseBlock', cell: adj }).ok) {
          seen.add(adj);
          sim = applyEdit(sim, terrain, { type: 'eraseBlock', cell: adj });
          edits.push({ type: 'eraseBlock', cell: adj });
          if (firstCell === null) firstCell = adj;
          foundBlocker = true;
          break;
        }
      }
      if (foundBlocker || edits.length >= 4) break;
    }
    if (!foundBlocker && firstCell === null) firstCell = s.cells[0] ?? null;
    if (edits.length >= 4) break;
  }
  return { cell: firstCell, edits };
}

function findFirstRoleCell(shape: ShapePlan, role: string): CellKey | null {
  let targetSid: StructureId | null = null;
  for (const [sid, r] of shape.roles) {
    if (r.role === role) {
      targetSid = sid;
      break;
    }
  }
  if (targetSid === null) return null;
  return shape.structures.get(targetSid)?.cells[0] ?? null;
}

function findFirstKindCell(world: World, kind: PlacedKind): CellKey | null {
  for (const [cell, block] of world.blocks) {
    if (block.kind === kind) return cell;
  }
  return null;
}

function findRuinCell(world: World): CellKey | null {
  for (const [cell, b] of world.blocks) {
    if (isRuin(b.ruin)) return cell;
  }
  return null;
}

/**
 * Compute a 100% legal recommended construction area (`canApply`-verified composite
 * blueprint `draftEdits`, associated `zoneBrush`/`zoneCols`, tray piece, and banner)
 * for any Charter goal.
 */
export function findGuidedPlan(goalId: CharterGoalId, ctx: GuideSearchContext): GuidedPlan {
  const { world, terrain, shape, crowd, summary } = ctx;
  const conn = buildTownConnectivity(world, terrain);

  switch (goalId) {
    case 'pop': {
      const pick = findResidentialClusterPlan(world, terrain, conn);
      return {
        goalId,
        item: 'house',
        cell: pick.cell,
        banner: t('Population Plan: Connected residential zone + multi-house street cluster.'),
        draftEdits: pick.edits,
        areaCols: collectPlanAreaCols(pick.edits, pick.zoneCols, pick.cell),
        zoneBrush: pick.zoneCols.length > 0 ? 'residential' : undefined,
        zoneCols: pick.zoneCols,
      };
    }
    case 'well': {
      const pick = findBestLandBlock(world, terrain, 'fountain', conn);
      const edits: Edit[] = [...pick.edits];
      if (pick.cell !== null && pick.edits[0]) {
        let sim = applyEdit(world, terrain, pick.edits[0]);
        const fx = keyX(pick.cell);
        const fy = keyY(pick.cell);
        const fz = keyZ(pick.cell);
        let extras = 0;
        for (const [dx, dz] of DIR4) {
          if (extras >= 2) break;
          const nx = fx + dx;
          const nz = fz + dz;
          if ((terrain.height[columnIndex(nx, nz)] ?? 0) !== fy) continue;
          const next = tryPlace(sim, terrain, { type: 'placeFloor', cell: key(nx, fy, nz), floor: 'path' }, edits);
          if (next) {
            sim = next;
            extras++;
          }
        }
      }
      return {
        goalId,
        item: 'fountain',
        cell: pick.cell,
        banner: t('Well Plan: Freshwater fountain with paved town footpath.'),
        draftEdits: edits,
        areaCols: collectPlanAreaCols(edits, undefined, pick.cell),
      };
    }
    case 'fishing': {
      if (!hasRole(shape, 'pier')) {
        const pick = findShallowPierAndFishStallEdits(world, terrain, conn);
        return {
          goalId,
          item: 'dock',
          cell: pick.cell,
          banner: t('Harbor Plan: 3-tile shallow pier + coastal fish stall & path.'),
          draftEdits: pick.edits,
          areaCols: collectPlanAreaCols(pick.edits, undefined, pick.cell),
        };
      }
      const pierCell = findFirstRoleCell(shape, 'pier');
      const anchor =
        pierCell !== null
          ? { x: keyX(pierCell), z: keyZ(pierCell), h: Math.max(1, keyY(pierCell)) }
          : undefined;
      const pick = findBestLandBlock(world, terrain, 'stall', conn, anchor);
      return {
        goalId,
        item: 'stall',
        cell: pick.cell,
        banner: t('Harbor Plan: Add a coastal fish stall beside your pier.'),
        draftEdits: pick.edits,
        areaCols: collectPlanAreaCols(pick.edits, undefined, pick.cell),
      };
    }
    case 'unblock': {
      const pick = findShutInEdits(world, terrain, shape, crowd);
      if (pick.edits.length > 0) {
        return {
          goalId,
          item: 'erase',
          cell: pick.cell,
          banner: t('Clear Doorways: Remove obstacles blocking house entrances.'),
          draftEdits: pick.edits,
          areaCols: collectPlanAreaCols(pick.edits, undefined, pick.cell),
        };
      }
      const fallback = findBestLandBlock(world, terrain, 'house', conn);
      return {
        goalId,
        item: 'erase',
        cell: fallback.cell,
        banner: t('Clear Doorways: Keep at least one open tile in front of every house door.'),
        draftEdits: [],
        areaCols: collectPlanAreaCols([], undefined, fallback.cell),
      };
    }
    case 'quay_market': {
      const pick = findFlat3x3PlazaAndStallsEdits(world, terrain, conn);
      return {
        goalId,
        item: 'plaza',
        cell: pick.cell,
        banner: t('Market Plan: 3×3 Grand Market plaza with 2 outer-edge stalls.'),
        draftEdits: pick.edits,
        areaCols: collectPlanAreaCols(pick.edits, undefined, pick.cell),
      };
    }
    case 'treasury': {
      if (!summary.hasMarketPlaza) {
        const plazaPick = findFlat3x3PlazaAndStallsEdits(world, terrain, conn);
        if (plazaPick.cell !== null) {
          return {
            goalId,
            item: 'plaza',
            cell: plazaPick.cell,
            banner: t('Commerce Plan: 3×3 Market Square + dual stalls for steady florins.'),
            draftEdits: plazaPick.edits,
            areaCols: collectPlanAreaCols(plazaPick.edits, undefined, plazaPick.cell),
          };
        }
      }
      const plazaCell = findFirstRoleCell(shape, 'plaza');
      const anchor =
        plazaCell !== null
          ? { x: keyX(plazaCell), z: keyZ(plazaCell), h: keyY(plazaCell) }
          : undefined;
      const firstStall = findBestLandBlock(world, terrain, 'stall', conn, anchor);
      const edits: Edit[] = [...firstStall.edits];
      if (firstStall.edits[0]) {
        const sim = applyEdit(world, terrain, firstStall.edits[0]);
        const secondStall = findBestLandBlock(sim, terrain, 'stall', conn, anchor);
        if (secondStall.edits[0]) edits.push(secondStall.edits[0]);
      }
      return {
        goalId,
        item: 'stall',
        cell: firstStall.cell,
        banner: t('Commerce Plan: Add market stalls beside your plaza to boost tax income.'),
        draftEdits: edits,
        areaCols: collectPlanAreaCols(edits, undefined, firstStall.cell),
      };
    }
    case 'bread_barn': {
      const pick = findBreadChainPlan(world, terrain, shape, conn);
      return {
        goalId,
        item: 'windmill',
        cell: pick.cell,
        banner: t('Bakery Plan: Agro zone + wheat field + windmill + bakery stall.'),
        draftEdits: pick.edits,
        areaCols: collectPlanAreaCols(pick.edits, pick.zoneCols, pick.cell),
        zoneBrush: pick.zoneCols.length > 0 ? 'agro' : undefined,
        zoneCols: pick.zoneCols,
      };
    }
    case 'food_stockpile': {
      const pick = findBarnAndFieldPlan(world, terrain, shape, conn);
      return {
        goalId,
        item: 'house',
        cell: pick.cell,
        banner: t('Granary Plan: 3×2 farm barn + 3×2 wheat field + agro zone.'),
        draftEdits: pick.edits,
        areaCols: collectPlanAreaCols(pick.edits, pick.zoneCols, pick.cell),
        zoneBrush: pick.zoneCols.length > 0 ? 'agro' : undefined,
        zoneCols: pick.zoneCols,
      };
    }
    case 'raid_defense': {
      if (summary.ruinCount > 0) {
        const ruinCell = findRuinCell(world) ?? findBestLandBlock(world, terrain, 'house', conn).cell;
        return {
          goalId,
          item: 'house',
          cell: ruinCell,
          banner: t('Ruins highlighted — keep enough timber in stock for builders to repair damage.'),
          draftEdits: [],
          areaCols: collectPlanAreaCols([], undefined, ruinCell),
        };
      }
      const hasLight = hasRole(shape, 'lighthouse') || hasKind(shape, 'lighthouse');
      if (hasLight) {
        const firstTower = findBestLandBlock(world, terrain, 'tower', conn);
        const edits: Edit[] = [...firstTower.edits];
        if (firstTower.cell !== null && firstTower.edits[0]) {
          const sim = applyEdit(world, terrain, firstTower.edits[0]);
          const topCell = key(keyX(firstTower.cell), keyY(firstTower.cell) + 1, keyZ(firstTower.cell));
          tryPlace(sim, terrain, { type: 'placeBlock', cell: topCell, kind: 'tower', color: 0, from: null }, edits);
        }
        return {
          goalId,
          item: 'tower',
          cell: firstTower.cell,
          banner: t('Defense Plan: Raise a 2-storey watchtower bastion before the raid.'),
          draftEdits: edits,
          areaCols: collectPlanAreaCols(edits, undefined, firstTower.cell),
        };
      }
      const lightPick = findBestLandBlock(world, terrain, 'lighthouse', conn);
      const edits: Edit[] = [...lightPick.edits];
      if (lightPick.cell !== null && lightPick.edits[0]) {
        const sim = applyEdit(world, terrain, lightPick.edits[0]);
        const towerPick = findBestLandBlock(sim, terrain, 'tower', conn, {
          x: keyX(lightPick.cell),
          z: keyZ(lightPick.cell),
          h: keyY(lightPick.cell),
        });
        if (towerPick.edits[0]) edits.push(towerPick.edits[0]);
      }
      return {
        goalId,
        item: 'lighthouse',
        cell: lightPick.cell,
        banner: t('Defense Plan: Coastal lighthouse + watchtower early warning network.'),
        draftEdits: edits,
        areaCols: collectPlanAreaCols(edits, undefined, lightPick.cell),
      };
    }
    case 'monument': {
      const pick = findCathedralSteeplePlan(world, terrain, conn);
      return {
        goalId,
        item: 'tower',
        cell: pick.cell,
        banner: t('Monument Plan: Cathedral chapel + 3-storey steeple.'),
        draftEdits: pick.edits,
        areaCols: collectPlanAreaCols(pick.edits, undefined, pick.cell),
      };
    }
    case 'morale': {
      const pick = findBestFloorEdit(world, terrain, 'garden', conn);
      const edits: Edit[] = [...pick.edits];
      const zoneCols: number[] = [];
      if (pick.cell !== null && pick.edits[0]) {
        let sim = applyEdit(world, terrain, pick.edits[0]);
        const gx = keyX(pick.cell);
        const gh = keyY(pick.cell);
        const gz = keyZ(pick.cell);
        zoneCols.push(columnIndex(gx, gz));
        for (const [dx, dz] of [
          [1, 0],
          [0, 1],
          [1, 1],
        ] as const) {
          const nx = gx + dx;
          const nz = gz + dz;
          if ((terrain.height[columnIndex(nx, nz)] ?? 0) !== gh) continue;
          const next = tryPlace(sim, terrain, { type: 'placeFloor', cell: key(nx, gh, nz), floor: 'garden' }, edits);
          if (next) {
            sim = next;
            zoneCols.push(columnIndex(nx, nz));
          }
        }
        if (!summary.hasWell) {
          const well = findBestLandBlock(sim, terrain, 'fountain', conn, { x: gx, z: gz, h: gh });
          if (well.edits[0]) edits.push(well.edits[0]);
        }
      }
      return {
        goalId,
        item: 'garden',
        cell: pick.cell,
        banner: t('Morale Plan: 2×2 town park garden & civic amenity cluster.'),
        draftEdits: edits,
        areaCols: collectPlanAreaCols(edits, zoneCols, pick.cell),
        zoneBrush: zoneCols.length > 0 ? 'agro' : undefined,
        zoneCols,
      };
    }
    case 'festival': {
      const pick = findFlat3x3PlazaAndStallsEdits(world, terrain, conn);
      return {
        goalId,
        item: 'plaza',
        cell: pick.cell,
        banner: t('Festival Plan: 3×3 Market Square + dual stalls for town celebrations.'),
        draftEdits: pick.edits,
        areaCols: collectPlanAreaCols(pick.edits, undefined, pick.cell),
      };
    }
    case 'chop_trees': {
      const pick = findNativeTreeEdits(world, terrain, 5);
      return {
        goalId,
        item: 'erase',
        cell: pick.cell,
        banner: t('Timber Harvest: Clear highlighted native trees for 50% timber refund.'),
        draftEdits: pick.edits,
        areaCols: collectPlanAreaCols(pick.edits, undefined, pick.cell),
      };
    }
  }
}

export function createCharterGuide(opts: CharterGuideOptions): CharterGuide {
  let targetCell: CellKey | null = null;
  let active = false;
  let currentDraftEdits: readonly Edit[] = [];
  let currentAreaCols: readonly number[] = [];
  let currentZoneBrush: ZoneKind | undefined;
  let currentZoneCols: readonly number[] = [];
  let currentTerrain: Terrain | null = null;
  let currentMetrics: CharterGuideDraftMetrics | null = null;
  let lastOverlaySig = '';
  let lastMetricsSig = '';

  const overlayEl = createOverlayEl('svg');
  overlayEl.setAttribute('class', 'lc-charter-guide-overlay');
  overlayEl.setAttribute('data-ui', 'charter-guide-overlay');
  overlayEl.setAttribute('aria-hidden', 'true');
  overlayEl.setAttribute('hidden', '');

  const cellGroup = createOverlayEl('g');
  const edgeGroup = createOverlayEl('g');
  overlayEl.append(cellGroup, edgeGroup);

  const cellPool: Element[] = [];
  const edgePool: Element[] = [];

  const pinEl = el(
    'div',
    {
      class: 'lc-charter-pin',
      attrs: { 'data-ui': 'charter-pin', 'aria-hidden': 'true', hidden: '' },
    },
    [
      el('div', { class: 'lc-charter-pin-ring' }),
      el('div', { class: 'lc-charter-pin-dot' }),
    ],
  );

  const bannerText = el('span', { class: 'lc-charter-guide-text' });

  const confirmBtn = el('button', {
    class: 'lc-charter-btn lc-primary',
    text: t('Confirm Auto-Build (Enter)'),
    attrs: {
      type: 'button',
      'data-charter-confirm-build': 'true',
      hidden: '',
    },
    on: {
      click: () => {
        if (opts.onConfirmBuild) opts.onConfirmBuild();
        else if (currentDraftEdits.length > 0) opts.onPreviewDraft?.(currentDraftEdits);
      },
    },
  });

  const cancelBtn = el('button', {
    class: 'lc-charter-btn',
    text: t('Cancel (Esc)'),
    attrs: {
      type: 'button',
      'data-charter-cancel-guide': 'true',
    },
    on: {
      click: () => {
        if (opts.onCancel) opts.onCancel();
        else api.clear();
      },
    },
  });

  const closeBtn = el('button', {
    class: 'lc-charter-guide-close',
    text: '×',
    attrs: {
      type: 'button',
      'aria-label': t('Dismiss guidance'),
      'data-charter-guide-close': 'true',
    },
    on: {
      click: () => {
        if (opts.onCancel) opts.onCancel();
        else api.clear();
      },
    },
  });

  const costEl = el('span', {
    class: 'lc-charter-guide-cost',
    attrs: { 'data-charter-guide-cost': 'true' },
  });
  const deltasEl = el('div', {
    class: 'lc-charter-guide-deltas',
    attrs: { 'data-charter-guide-deltas': 'true' },
  });
  const metricsRowEl = el(
    'div',
    {
      class: 'lc-charter-guide-metrics',
      attrs: { 'data-charter-guide-metrics': 'true', hidden: '' },
    },
    [costEl, deltasEl],
  );

  const stairsTipEl = el('div', {
    class: 'lc-charter-guide-tip',
    text: t('Tip: Lay Path on both ends of a 1-step height difference to carve stone stairs automatically.'),
  });

  const bannerEl = el(
    'div',
    {
      class: 'lc-card lc-charter-guide-banner',
      attrs: { 'data-ui': 'charter-guide-banner', role: 'status', hidden: '' },
    },
    [
      el('div', { class: 'lc-charter-guide-row' }, [
        bannerText,
        el('div', { class: 'lc-charter-guide-actions' }, [confirmBtn, cancelBtn, closeBtn]),
      ]),
      metricsRowEl,
      stairsTipEl,
    ],
  );

  opts.root.append(overlayEl as unknown as Node, pinEl, bannerEl);

  const hideOverlay = (): void => {
    if (lastOverlaySig === '' && overlayEl.hasAttribute('hidden')) return;
    lastOverlaySig = '';
    setHidden(overlayEl, true);
    for (const p of cellPool) p.setAttribute('display', 'none');
    for (const l of edgePool) l.setAttribute('display', 'none');
  };

  const projectArea = (): void => {
    const terrain = currentTerrain ?? opts.getTerrain?.() ?? null;
    if (!active || currentAreaCols.length === 0 || !terrain) {
      hideOverlay();
      return;
    }
    const w = opts.view.canvas.clientWidth || 1280;
    const h = opts.view.canvas.clientHeight || 800;
    const cam = opts.view.getCamera?.();
    const camSig = cam ? `${cam.yaw}:${cam.pitch}:${cam.zoom}:${cam.target.join(',')}` : 'nocam';
    const sig = `${currentZoneBrush ?? 'build'}|${currentAreaCols.join(',')}@${camSig}:${w}x${h}`;
    if (sig === lastOverlaySig && !overlayEl.hasAttribute('hidden')) return;
    lastOverlaySig = sig;

    setHidden(overlayEl, false);
    overlayEl.setAttribute('viewBox', `0 0 ${w} ${h}`);
    overlayEl.setAttribute('width', String(w));
    overlayEl.setAttribute('height', String(h));

    const project = (wx: number, wy: number, wz: number): readonly [number, number] | null => {
      const [sx, sy] = opts.view.worldToScreen([wx, wy, wz]);
      if (!Number.isFinite(sx) || !Number.isFinite(sy)) return null;
      return [sx, sy];
    };

    const zoneCls =
      currentZoneBrush === 'residential'
        ? 'lc-guide-zone-residential'
        : currentZoneBrush === 'agro'
          ? 'lc-guide-zone-agro'
          : 'lc-guide-zone-build';

    let cellCount = 0;
    for (const col of currentAreaCols) {
      const x = col % SIZE_X;
      const z = Math.floor(col / SIZE_X);
      const y = Math.max(1, terrain.height[col] ?? 1) * CELL_H + 0.04;
      const p0 = project(x, y, z);
      const p1 = project(x + 1, y, z);
      const p2 = project(x + 1, y, z + 1);
      const p3 = project(x, y, z + 1);
      if (!p0 || !p1 || !p2 || !p3) continue;
      if (
        Math.max(p0[0], p1[0], p2[0], p3[0]) < -40 ||
        Math.min(p0[0], p1[0], p2[0], p3[0]) > w + 40 ||
        Math.max(p0[1], p1[1], p2[1], p3[1]) < -40 ||
        Math.min(p0[1], p1[1], p2[1], p3[1]) > h + 40
      ) {
        continue;
      }
      while (cellPool.length <= cellCount) {
        const poly = createOverlayEl('polygon');
        cellPool.push(poly);
        cellGroup.append(poly);
      }
      const poly = cellPool[cellCount++]!;
      poly.removeAttribute('display');
      poly.setAttribute('class', `lc-guide-area-cell ${zoneCls}`);
      poly.setAttribute('data-guide-cell', 'true');
      poly.setAttribute(
        'points',
        `${p0[0].toFixed(1)},${p0[1].toFixed(1)} ${p1[0].toFixed(1)},${p1[1].toFixed(1)} ${p2[0].toFixed(1)},${p2[1].toFixed(1)} ${p3[0].toFixed(1)},${p3[1].toFixed(1)}`,
      );
    }
    for (let i = cellCount; i < cellPool.length; i++) {
      cellPool[i]!.setAttribute('display', 'none');
    }

    const edges = extractZoneBoundaryEdges({ residential: currentAreaCols, agro: [] }, terrain);
    let edgeCount = 0;
    for (const e of edges) {
      const a = project(e.x0, e.y + 0.01, e.z0);
      const b = project(e.x1, e.y + 0.01, e.z1);
      if (!a || !b) continue;
      if (
        Math.max(a[0], b[0]) < -40 ||
        Math.min(a[0], b[0]) > w + 40 ||
        Math.max(a[1], b[1]) < -40 ||
        Math.min(a[1], b[1]) > h + 40
      ) {
        continue;
      }
      while (edgePool.length <= edgeCount) {
        const line = createOverlayEl('line');
        edgePool.push(line);
        edgeGroup.append(line);
      }
      const line = edgePool[edgeCount++]!;
      line.removeAttribute('display');
      line.setAttribute('class', `lc-guide-area-edge ${zoneCls}`);
      line.setAttribute('data-guide-edge', 'true');
      line.setAttribute('x1', a[0].toFixed(1));
      line.setAttribute('y1', a[1].toFixed(1));
      line.setAttribute('x2', b[0].toFixed(1));
      line.setAttribute('y2', b[1].toFixed(1));
    }
    for (let i = edgeCount; i < edgePool.length; i++) {
      edgePool[i]!.setAttribute('display', 'none');
    }
  };

  const renderMetrics = (): void => {
    const m = currentMetrics;
    const hasZone = Boolean(currentZoneBrush && currentZoneCols.length > 0);
    const hasConfirmable = currentDraftEdits.length > 0 || (m?.hasDraft ?? false) || hasZone;
    setHidden(confirmBtn, !hasConfirmable);

    if (!m && !hasZone) {
      lastMetricsSig = '';
      confirmBtn.disabled = false;
      setHidden(metricsRowEl, true);
      return;
    }

    const d = m?.projectedDelta;
    const recUnlocked = m?.recipes?.unlocked.join(',') ?? '';
    const recUpgraded = m?.recipes?.upgraded.join(',') ?? '';
    const sig = `${m?.hasDraft ?? false}:${m?.affordable ?? true}:${m?.cost.netMaterials ?? 0}:${m?.cost.florins ?? 0}:${d?.foodNet ?? 0}:${d?.timberNet ?? 0}:${d?.florinsNet ?? 0}:${d?.foodCap ?? 0}:${d?.timberCap ?? 0}:${recUnlocked}:${recUpgraded}:${currentZoneBrush ?? ''}:${currentZoneCols.length}`;
    if (sig === lastMetricsSig) return;
    lastMetricsSig = sig;

    setHidden(metricsRowEl, false);
    const affordable = m ? m.affordable : true;
    confirmBtn.disabled = !affordable && (m?.hasDraft ?? false);

    const costParts: string[] = [];
    if (m && m.hasDraft) {
      if (m.cost.netMaterials > 0) {
        costParts.push(t('Net Cost: {mat} timber', { mat: m.cost.netMaterials }));
      } else if (m.cost.netMaterials < 0) {
        costParts.push(t('Refund +{n} timber', { n: -m.cost.netMaterials }));
      } else if (m.cost.florins === 0) {
        costParts.push(t('Free adjustment (no timber cost)'));
      }
      if (m.cost.florins > 0) {
        costParts.push(t('Surcharge +{n} florins', { n: m.cost.florins }));
      }
      if (!m.affordable) {
        costParts.push(t('Insufficient funds'));
      }
    } else if (hasZone) {
      costParts.push(t('Free zone planning'));
    }
    costEl.textContent = costParts.join(' · ');
    costEl.classList.toggle('lc-refuse', !affordable);

    const badges: HTMLElement[] = [];
    if (d) {
      if (d.foodNet > 0) {
        badges.push(el('span', { class: 'lc-charter-projected-badge lc-pos', text: t('Est Food +{n}/d ↑', { n: d.foodNet }) }));
      } else if (d.foodNet < 0) {
        badges.push(el('span', { class: 'lc-charter-projected-badge lc-neg', text: t('Est Food {n}/d ↓', { n: d.foodNet }) }));
      }
      if (d.timberNet > 0) {
        badges.push(el('span', { class: 'lc-charter-projected-badge lc-pos', text: t('Est Timber +{n}/d ↑', { n: d.timberNet }) }));
      } else if (d.timberNet < 0) {
        badges.push(el('span', { class: 'lc-charter-projected-badge lc-neg', text: t('Est Timber {n}/d ↓', { n: d.timberNet }) }));
      }
      if (d.florinsNet > 0) {
        badges.push(el('span', { class: 'lc-charter-projected-badge lc-pos', text: t('Est Florins +{n}/d ↑', { n: d.florinsNet }) }));
      } else if (d.florinsNet < 0) {
        badges.push(el('span', { class: 'lc-charter-projected-badge lc-neg', text: t('Est Florins {n}/d ↓', { n: d.florinsNet }) }));
      }
      if (d.foodCap > 0) {
        badges.push(el('span', { class: 'lc-charter-projected-badge', text: t('Food Cap +{n}', { n: d.foodCap }) }));
      }
      if (d.timberCap > 0) {
        badges.push(el('span', { class: 'lc-charter-projected-badge', text: t('Timber Cap +{n}', { n: d.timberCap }) }));
      }
    }
    if (currentZoneBrush === 'residential' && currentZoneCols.length > 0) {
      badges.push(
        el('span', {
          class: 'lc-charter-projected-badge lc-guide-zone-badge lc-res',
          text: t('Residential +{n} tiles', { n: currentZoneCols.length }),
        }),
      );
    } else if (currentZoneBrush === 'agro' && currentZoneCols.length > 0) {
      badges.push(
        el('span', {
          class: 'lc-charter-projected-badge lc-guide-zone-badge lc-agro',
          text: t('Agro +{n} tiles', { n: currentZoneCols.length }),
        }),
      );
    }
    if (m?.recipes) {
      for (const id of m.recipes.unlocked) {
        badges.push(
          el('span', { class: 'lc-charter-recipe', text: t('Unlocked: {list}', { list: recipeLabel(id) }) }),
        );
      }
      for (const id of m.recipes.upgraded) {
        badges.push(
          el('span', { class: 'lc-charter-recipe', text: t('Upgraded: {list}', { list: recipeLabel(id) }) }),
        );
      }
    }
    deltasEl.replaceChildren(...badges);
  };

  const projectPin = (): void => {
    if (!active || targetCell === null) {
      setHidden(pinEl, true);
      return;
    }
    const [x, y] = opts.view.worldToScreen([
      keyX(targetCell) + 0.5,
      (keyY(targetCell) + 0.5) * CELL_H,
      keyZ(targetCell) + 0.5,
    ]);
    const w = opts.view.canvas.clientWidth || 1280;
    const h = opts.view.canvas.clientHeight || 800;
    if (!Number.isFinite(x) || !Number.isFinite(y) || x < -40 || y < -40 || x > w + 40 || y > h + 40) {
      setHidden(pinEl, true);
      return;
    }
    setHidden(pinEl, false);
    pinEl.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
  };

  const api: CharterGuide = {
    overlayEl,
    pinEl,
    bannerEl,
    show(cell, banner, draftEdits = [], meta) {
      targetCell = cell;
      active = true;
      currentDraftEdits = draftEdits;
      currentZoneBrush = meta?.zoneBrush;
      currentZoneCols = meta?.zoneCols ?? [];
      currentTerrain = meta?.terrain ?? null;
      currentAreaCols = meta?.areaCols ?? collectPlanAreaCols(draftEdits, currentZoneCols, cell);
      currentMetrics = meta?.metrics ?? null;
      lastOverlaySig = '';
      lastMetricsSig = '';
      bannerText.textContent = banner;
      renderMetrics();
      setHidden(bannerEl, false);
      projectPin();
      projectArea();
    },
    updateMetrics(metrics) {
      if (!active) return;
      currentMetrics = metrics;
      renderMetrics();
    },
    update() {
      if (!active) return;
      projectPin();
      projectArea();
    },
    clear() {
      if (!active && targetCell === null && currentDraftEdits.length === 0) return;
      active = false;
      targetCell = null;
      currentDraftEdits = [];
      currentAreaCols = [];
      currentZoneBrush = undefined;
      currentZoneCols = [];
      currentTerrain = null;
      currentMetrics = null;
      lastOverlaySig = '';
      lastMetricsSig = '';
      setHidden(confirmBtn, true);
      setHidden(metricsRowEl, true);
      setHidden(pinEl, true);
      setHidden(bannerEl, true);
      hideOverlay();
    },
    isActive: () => active,
    dispose() {
      api.clear();
      overlayEl.remove();
      pinEl.remove();
      bannerEl.remove();
    },
  };

  return api;
}
