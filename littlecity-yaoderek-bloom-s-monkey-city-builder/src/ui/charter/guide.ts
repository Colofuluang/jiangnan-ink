// Interactive goal placement locator and non-blocking canvas pin + guidance banner for Charter mode.
// Strictly uses el() + textContent (zero innerHTML concatenation) and static literal t('...') keys.

import { CELL_H, DIR4, SIZE_X, SIZE_Z, columnIndex, key, keyX, keyY, keyZ, type CellKey } from '@/core/grid';
import type { FloorKind, PlacedKind } from '@/core/kinds';
import type { Edit, Terrain, World } from '@/core/world';
import { t } from '@/i18n';
import { hasKind, hasRole } from '@/life/economy/bridge';
import type { Crowd } from '@/life/people/crowd';
import type { TownView } from '@/render/api';
import type { ShapePlan, StructureId } from '@/resolve/plan';
import { isRuin } from '@/world/damage';
import type { TownSummary } from '@/world/ledger';
import { applyEdit, canApply } from '@/world/world';
import { el } from '../dom';
import type { ItemId } from '../pieces';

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
  readonly item: ItemId;
  readonly cell: CellKey | null;
  readonly banner: string;
  readonly draftEdits: readonly Edit[];
}

export interface GuideSearchContext {
  readonly world: World;
  readonly terrain: Terrain;
  readonly shape: ShapePlan;
  readonly crowd: Crowd | null;
  readonly summary: TownSummary;
}

export interface CharterGuideOptions {
  readonly root: HTMLElement;
  readonly view: TownView;
  readonly onPreviewDraft?: (edits: readonly Edit[]) => void;
}

export interface CharterGuide {
  readonly pinEl: HTMLElement;
  readonly bannerEl: HTMLElement;
  show(cell: CellKey | null, banner: string, draftEdits?: readonly Edit[]): void;
  update(): void;
  clear(): void;
  isActive(): boolean;
  dispose(): void;
}

function setHidden(node: HTMLElement, hidden: boolean): void {
  if (hidden) node.setAttribute('hidden', '');
  else node.removeAttribute('hidden');
}

const CENTER_X = Math.floor(SIZE_X / 2);
const CENTER_Z = Math.floor(SIZE_Z / 2);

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
    const col = columnIndex(x, z);
    seeds.push(col);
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

function findBestLandBlock(
  world: World,
  terrain: Terrain,
  kind: PlacedKind,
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

function findFlat3x3PlazaEdits(
  world: World,
  terrain: Terrain,
  conn: TownConnectivity,
): { readonly cell: CellKey | null; readonly edits: readonly Edit[] } {
  let bestCell: CellKey | null = null;
  let bestEdits: Edit[] = [];
  let bestScore = -Infinity;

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

      let score = 0;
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

function findShallowPierEdits(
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

        for (const y of [1, 0]) {
          let sim = world;
          const edits: Edit[] = [];
          let valid = true;
          for (let k = 0; k < 3; k++) {
            const cell = key(x + dx * k, y, z + dz * k);
            const edit: Edit = { type: 'placeBlock', cell, kind: 'dock', color: 0, from: null };
            if (!canApply(sim, terrain, edit).ok) {
              valid = false;
              break;
            }
            sim = applyEdit(sim, terrain, edit);
            edits.push(edit);
          }
          if (!valid || edits.length !== 3) continue;

          let score = 0;
          if (conn.hasBuildings) {
            if (conn.sameHeightSet.has(landCol)) score += 1_000_000;
            else if (conn.stepSet.has(landCol)) score += 250_000;
          }
          score += flatNeighborCount(terrain, lx, lz, 1).same8 * 2_000;
          score += y === 1 ? 500 : 0;
          score -= (x - conn.anchor.x) ** 2 + (z - conn.anchor.z) ** 2;

          const firstCell = key(x, y, z);
          if (
            score > bestScore ||
            (score === bestScore && (bestCell === null || firstCell < bestCell))
          ) {
            bestScore = score;
            bestCell = firstCell;
            bestEdits = edits;
          }
          break;
        }
      }
    }
  }

  return bestCell !== null ? { cell: bestCell, edits: bestEdits } : { cell: null, edits: [] };
}

function findNativeTreeCell(world: World, terrain: Terrain): CellKey | null {
  let bestCell: CellKey | null = null;
  let bestDist = Infinity;
  for (const [cell, block] of world.blocks) {
    if (block.kind !== 'tree') continue;
    if (!canApply(world, terrain, { type: 'eraseBlock', cell }).ok) continue;
    const d = (keyX(cell) - CENTER_X) ** 2 + (keyZ(cell) - CENTER_Z) ** 2;
    if (d < bestDist || (d === bestDist && (bestCell === null || cell < bestCell))) {
      bestDist = d;
      bestCell = cell;
    }
  }
  return bestCell;
}

function findShutInCell(world: World, terrain: Terrain, shape: ShapePlan, crowd: Crowd | null): CellKey | null {
  if (!crowd) return null;
  for (const person of crowd.people) {
    if (!person.shutIn || person.mode === 'gone' || person.raider) continue;
    const s = shape.structures.get(person.home);
    if (!s || s.cells.length === 0) continue;
    for (const cell of s.cells) {
      const x = keyX(cell);
      const y = keyY(cell);
      const z = keyZ(cell);
      for (const [dx, dz] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ] as const) {
        const adj = key(x + dx, y, z + dz);
        const blocker = world.blocks.get(adj);
        if (blocker && canApply(world, terrain, { type: 'eraseBlock', cell: adj }).ok) {
          return adj;
        }
      }
    }
    return s.cells[0] ?? null;
  }
  return null;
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

function findRuinCell(world: World): CellKey | null {
  for (const [cell, b] of world.blocks) {
    if (isRuin(b.ruin)) return cell;
  }
  return null;
}

/**
 * Compute a 100% legal recommended tile (`canApply`-verified), tray piece/tool,
 * localized guidance banner, and composite preview draft edits for any Charter goal.
 */
export function findGuidedPlan(goalId: CharterGoalId, ctx: GuideSearchContext): GuidedPlan {
  const { world, terrain, shape, crowd, summary } = ctx;
  const conn = buildTownConnectivity(world, terrain);

  switch (goalId) {
    case 'pop': {
      const pick = findBestLandBlock(world, terrain, 'house', conn);
      return {
        item: 'house',
        cell: pick.cell,
        banner: t('Selected House — click the highlighted spot to build homes with clear doorways.'),
        draftEdits: pick.edits,
      };
    }
    case 'well': {
      const pick = findBestLandBlock(world, terrain, 'fountain', conn);
      return {
        item: 'fountain',
        cell: pick.cell,
        banner: t('Selected Fountain — place it on the highlighted land tile to build a fresh well.'),
        draftEdits: pick.edits,
      };
    }
    case 'fishing': {
      if (!hasRole(shape, 'pier')) {
        const pick = findShallowPierEdits(world, terrain, conn);
        return {
          item: 'dock',
          cell: pick.cell,
          banner: t('Selected Dock — extend 3+ pier tiles out from the highlighted coast.'),
          draftEdits: pick.edits,
        };
      }
      const pierCell = findFirstRoleCell(shape, 'pier');
      const anchor =
        pierCell !== null
          ? { x: keyX(pierCell), z: keyZ(pierCell), h: Math.max(1, keyY(pierCell)) }
          : undefined;
      const pick = findBestLandBlock(world, terrain, 'stall', conn, anchor);
      return {
        item: 'stall',
        cell: pick.cell,
        banner: t('Selected Stall — place a fish stall near your pier at the highlighted tile.'),
        draftEdits: pick.edits,
      };
    }
    case 'unblock': {
      const blocker = findShutInCell(world, terrain, shape, crowd);
      if (blocker !== null && canApply(world, terrain, { type: 'eraseBlock', cell: blocker }).ok) {
        return {
          item: 'erase',
          cell: blocker,
          banner: t('Selected Erase — clear the obstacle blocking the highlighted house doorway.'),
          draftEdits: [{ type: 'eraseBlock', cell: blocker }],
        };
      }
      const fallback = findBestLandBlock(world, terrain, 'house', conn);
      return {
        item: 'erase',
        cell: fallback.cell,
        banner: t('Selected Erase — clear the obstacle blocking the highlighted house doorway.'),
        draftEdits: [],
      };
    }
    case 'quay_market': {
      const pick = findFlat3x3PlazaEdits(world, terrain, conn);
      return {
        item: 'plaza',
        cell: pick.cell,
        banner: t('Selected Plaza — lay a 3×3 market square with 2 stalls along its outer edge.'),
        draftEdits: pick.edits,
      };
    }
    case 'treasury': {
      const plazaCell = findFirstRoleCell(shape, 'plaza');
      const anchor =
        plazaCell !== null
          ? { x: keyX(plazaCell), z: keyZ(plazaCell), h: keyY(plazaCell) }
          : undefined;
      const pick = findBestLandBlock(world, terrain, 'stall', conn, anchor);
      return {
        item: 'stall',
        cell: pick.cell,
        banner: t('Selected Stall — place market stalls beside plazas or harbors to earn florins.'),
        draftEdits: pick.edits,
      };
    }
    case 'bread_barn': {
      if (!hasKind(shape, 'windmill')) {
        const pick = findBestLandBlock(world, terrain, 'windmill', conn);
        return {
          item: 'windmill',
          cell: pick.cell,
          banner: t('Selected Mill — build a windmill at the highlighted tile, then add nearby homes.'),
          draftEdits: pick.edits,
        };
      }
      const millCell = findFirstRoleCell(shape, 'windmill');
      const anchor =
        millCell !== null ? { x: keyX(millCell), z: keyZ(millCell), h: keyY(millCell) } : undefined;
      const pick = findBestLandBlock(world, terrain, 'stall', conn, anchor);
      return {
        item: 'stall',
        cell: pick.cell,
        banner: t('Selected Stall — add a bakery/stall near your windmill to distribute bread.'),
        draftEdits: pick.edits,
      };
    }
    case 'food_stockpile': {
      const pick = findBestLandBlock(world, terrain, 'house', conn);
      return {
        item: 'house',
        cell: pick.cell,
        banner: t('Selected House — stack multi-storey homes or cluster farm houses into barns/warehouses.'),
        draftEdits: pick.edits,
      };
    }
    case 'raid_defense': {
      if (summary.ruinCount > 0) {
        const ruinCell = findRuinCell(world) ?? findBestLandBlock(world, terrain, 'house', conn).cell;
        return {
          item: 'house',
          cell: ruinCell,
          banner: t('Ruins highlighted — keep enough timber in stock for builders to repair damage.'),
          draftEdits: [],
        };
      }
      const hasLight = hasRole(shape, 'lighthouse') || hasKind(shape, 'lighthouse');
      if (hasLight) {
        const pick = findBestLandBlock(world, terrain, 'tower', conn);
        return {
          item: 'tower',
          cell: pick.cell,
          banner: t('Selected Tower — raise towers to fortify a keep before the autumn raid.'),
          draftEdits: pick.edits,
        };
      }
      const pick = findBestLandBlock(world, terrain, 'lighthouse', conn);
      return {
        item: 'lighthouse',
        cell: pick.cell,
        banner: t('Selected Light — build a coastal lighthouse to warn of incoming raiders.'),
        draftEdits: pick.edits,
      };
    }
    case 'monument': {
      const pick = findBestLandBlock(world, terrain, 'marble', conn);
      return {
        item: 'marble',
        cell: pick.cell,
        banner: t('Selected Marble — build a grand cathedral steeple or stone keep at the highlight.'),
        draftEdits: pick.edits,
      };
    }
    case 'morale': {
      const pick = findBestFloorEdit(world, terrain, 'garden', conn);
      return {
        item: 'garden',
        cell: pick.cell,
        banner: t('Selected Garden — place gardens, street lamps, and wells to lift citizen morale.'),
        draftEdits: pick.edits,
      };
    }
    case 'festival': {
      const pick = findFlat3x3PlazaEdits(world, terrain, conn);
      return {
        item: 'plaza',
        cell: pick.cell,
        banner: t('Selected Plaza — host festivals in winter or build a chapel and market square.'),
        draftEdits: pick.edits,
      };
    }
    case 'chop_trees': {
      const treeCell = findNativeTreeCell(world, terrain);
      return {
        item: 'erase',
        cell: treeCell,
        banner: t('Selected Erase — click highlighted native trees to harvest 50% timber refund.'),
        draftEdits: treeCell !== null ? [{ type: 'eraseBlock', cell: treeCell }] : [],
      };
    }
  }
}

export function createCharterGuide(opts: CharterGuideOptions): CharterGuide {
  let targetCell: CellKey | null = null;
  let active = false;
  let currentDraftEdits: readonly Edit[] = [];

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
  const previewBtn = el('button', {
    class: 'lc-charter-btn lc-primary',
    text: t('Preview Draft Here'),
    attrs: {
      type: 'button',
      'data-charter-preview-draft': 'true',
      hidden: '',
    },
    on: {
      click: () => {
        if (currentDraftEdits.length > 0) {
          opts.onPreviewDraft?.(currentDraftEdits);
        }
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
      click: () => api.clear(),
    },
  });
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
      el('div', { class: 'lc-charter-guide-row' }, [bannerText, previewBtn, closeBtn]),
      stairsTipEl,
    ],
  );

  opts.root.append(pinEl, bannerEl);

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
    pinEl,
    bannerEl,
    show(cell, banner, draftEdits = []) {
      targetCell = cell;
      active = true;
      currentDraftEdits = draftEdits;
      bannerText.textContent = banner;
      setHidden(previewBtn, draftEdits.length === 0);
      setHidden(bannerEl, false);
      projectPin();
    },
    update() {
      if (!active) return;
      projectPin();
    },
    clear() {
      if (!active && targetCell === null && currentDraftEdits.length === 0) return;
      active = false;
      targetCell = null;
      currentDraftEdits = [];
      setHidden(previewBtn, true);
      setHidden(pinEl, true);
      setHidden(bannerEl, true);
    },
    isActive: () => active,
    dispose() {
      api.clear();
      pinEl.remove();
      bannerEl.remove();
    },
  };

  return api;
}
