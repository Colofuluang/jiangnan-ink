import {
  getCell,
  GRID_COLS,
  GRID_ROWS,
  JiangnanWorld,
  StructureType,
  TerrainType,
} from '../world/grid';
import {
  ArtisanRole,
  AutonomyDecision,
  AutonomyDecisionKind,
  getArtisanForStructure,
} from './types';

export type GroundLureKind = 'bridge' | 'market' | 'garden';

export interface GroundLureSpec {
  readonly kind: GroundLureKind;
  readonly label: string;
  readonly shortLabel: string;
  readonly hint: string;
  readonly radius: number;
  readonly maxSteps: number;
  readonly maxDurationSec: number;
}

export const GROUND_LURE_SPECS: Readonly<Record<GroundLureKind, GroundLureSpec>> = Object.freeze({
  bridge: Object.freeze({
    kind: 'bridge',
    label: '桥渡引子',
    shortLabel: '桥渡',
    hint: '淡墨轻引周边水巷架桥立渡',
    radius: 4,
    maxSteps: 5,
    maxDurationSec: 45,
  }),
  market: Object.freeze({
    kind: 'market',
    label: '茶市引子',
    shortLabel: '茶市',
    hint: '淡墨轻引周边街巷兴茶肆戏台',
    radius: 4,
    maxSteps: 5,
    maxDurationSec: 45,
  }),
  garden: Object.freeze({
    kind: 'garden',
    label: '园林引子',
    shortLabel: '园林',
    hint: '淡墨轻引周边水岸辟亭台竹石',
    radius: 4,
    maxSteps: 5,
    maxDurationSec: 45,
  }),
});

export const GROUND_LURE_ORDER: readonly GroundLureKind[] = Object.freeze([
  'bridge',
  'market',
  'garden',
]);

export interface GroundLureState {
  readonly kind: GroundLureKind;
  readonly col: number;
  readonly row: number;
  readonly radius: number;
  readonly remainingSteps: number;
  readonly remainingSec: number;
  readonly createdAtStep: number;
}

export interface ArtisanDropFocus {
  readonly artisan: ArtisanRole;
  readonly col: number;
  readonly row: number;
  readonly radius: number;
  readonly remainingSteps: number;
  readonly remainingSec: number;
}

export interface AutonomyStepContext {
  readonly dropFocus?: ArtisanDropFocus | null;
  readonly lure?: GroundLureState | null;
  readonly inspirationActive?: boolean;
}

export interface ResolvedDropCell {
  readonly col: number;
  readonly row: number;
  readonly snappedToShore: boolean;
  readonly terrain: TerrainType;
}

export interface FocusAutonomySummary {
  readonly badge: string;
  readonly headline: string;
  readonly detail: string;
  readonly count: number;
  readonly items: readonly string[];
}

const ELEGANT_INSPIRATION_TYPES: ReadonlySet<StructureType> = new Set([
  'teahouse',
  'operaStage',
  'watersideCorridor',
  'pavilion',
  'bamboo',
  'taihuRock',
  'pagoda',
  'zigzagBridge',
]);

export function isElegantInspirationStructure(type: StructureType): boolean {
  return ELEGANT_INSPIRATION_TYPES.has(type);
}

export function matchLureStructureStrength(
  kind: GroundLureKind,
  type: StructureType,
): number {
  if (kind === 'bridge') {
    if (
      type === 'archBridge' ||
      type === 'zigzagBridge' ||
      type === 'flatBridge' ||
      type === 'dock'
    ) {
      return 1.0;
    }
    if (type === 'paifang' || type === 'stoneLantern') {
      return 0.45;
    }
    return 0;
  }
  if (kind === 'market') {
    if (type === 'teahouse' || type === 'operaStage' || type === 'paifang') {
      return 1.0;
    }
    if (type === 'stoneLantern' || type === 'house') {
      return 0.42;
    }
    return 0;
  }
  // garden
  if (
    type === 'pavilion' ||
    type === 'bamboo' ||
    type === 'taihuRock' ||
    type === 'willow' ||
    type === 'peach' ||
    type === 'lotus' ||
    type === 'courtyardWall'
  ) {
    return 1.0;
  }
  if (type === 'watersideCorridor') {
    return 0.65;
  }
  return 0;
}

function clampGridCoord(v: number, min: number, max: number): number {
  if (!Number.isFinite(v)) return Math.floor((min + max) / 2);
  return Math.max(min, Math.min(max, Math.round(v)));
}

/**
 * Resolves an artisan drop cell, gracefully snapping water or out-of-bounds drops
 * to the nearest valid stoneBank or islet shore cell.
 */
export function resolveArtisanDropCell(
  world: JiangnanWorld,
  rawCol: number,
  rawRow: number,
): ResolvedDropCell {
  const clampedCol = clampGridCoord(rawCol, 1, GRID_COLS - 2);
  const clampedRow = clampGridCoord(rawRow, 1, GRID_ROWS - 2);
  const outOfBounds =
    Math.round(rawCol) !== clampedCol || Math.round(rawRow) !== clampedRow;

  const direct = getCell(world, clampedCol, clampedRow);
  if (direct && direct.terrain !== 'water') {
    return Object.freeze({
      col: clampedCol,
      row: clampedRow,
      snappedToShore: outOfBounds,
      terrain: direct.terrain,
    });
  }

  let bestCol = clampedCol;
  let bestRow = clampedRow;
  let bestTerrain: TerrainType = 'stoneBank';
  let bestMetric = Infinity;

  for (let row = 1; row < GRID_ROWS - 1; row += 1) {
    for (let col = 1; col < GRID_COLS - 1; col += 1) {
      const cell = getCell(world, col, row);
      if (!cell || cell.terrain === 'water') continue;
      const distSq =
        (col - clampedCol) * (col - clampedCol) +
        (row - clampedRow) * (row - clampedRow);
      // Slight preference for unoccupied shore cells at equal distance
      const occupiedBias = cell.structure.type === 'none' ? 0 : 0.15;
      const metric = distSq + occupiedBias;
      if (metric < bestMetric) {
        bestMetric = metric;
        bestCol = col;
        bestRow = row;
        bestTerrain = cell.terrain;
      }
    }
  }

  if (bestMetric === Infinity) {
    return Object.freeze({
      col: clampedCol,
      row: clampedRow,
      snappedToShore: true,
      terrain: direct?.terrain ?? 'water',
    });
  }

  return Object.freeze({
    col: bestCol,
    row: bestRow,
    snappedToShore: true,
    terrain: bestTerrain,
  });
}

/**
 * Resolves a ground lure placement cell. Bridge lures may sit on water or bank;
 * market and garden lures gently snap to the nearest shore bank when clicked on water.
 */
export function resolveLurePlacementCell(
  world: JiangnanWorld,
  rawCol: number,
  rawRow: number,
  kind: GroundLureKind,
): ResolvedDropCell {
  const clampedCol = clampGridCoord(rawCol, 2, GRID_COLS - 3);
  const clampedRow = clampGridCoord(rawRow, 2, GRID_ROWS - 3);
  const direct = getCell(world, clampedCol, clampedRow);
  if (kind === 'bridge' && direct) {
    return Object.freeze({
      col: clampedCol,
      row: clampedRow,
      snappedToShore:
        Math.round(rawCol) !== clampedCol || Math.round(rawRow) !== clampedRow,
      terrain: direct.terrain,
    });
  }
  return resolveArtisanDropCell(world, clampedCol, clampedRow);
}

export function createGroundLure(
  kind: GroundLureKind,
  col: number,
  row: number,
  createdAtStep: number,
): GroundLureState {
  const spec = GROUND_LURE_SPECS[kind];
  return Object.freeze({
    kind,
    col,
    row,
    radius: spec.radius,
    remainingSteps: spec.maxSteps,
    remainingSec: spec.maxDurationSec,
    createdAtStep,
  });
}

export function createArtisanDropFocus(
  artisan: ArtisanRole,
  col: number,
  row: number,
): ArtisanDropFocus {
  return Object.freeze({
    artisan,
    col,
    row,
    radius: 4,
    remainingSteps: 3,
    remainingSec: 36,
  });
}

/**
 * Softly modulates candidate scores in `stepAutonomy()` for:
 * 1. Artisan drop focus (localized survey priority around the dropped artisan's landing bank)
 * 2. Ground lure ink mark (softly elevates matching bridge/market/garden weights within radius)
 * 3. Incense focus inspiration state (elevates refined Jiangnan architecture & gentle branching)
 */
export function computeInterventionScoreBonus(
  candidate: {
    readonly col: number;
    readonly row: number;
    readonly structureType: StructureType;
    readonly kind: AutonomyDecisionKind;
  },
  context?: AutonomyStepContext | null,
): number {
  if (!context) return 0;
  let bonus = 0;

  const dropFocus = context.dropFocus;
  if (dropFocus && dropFocus.remainingSteps > 0 && dropFocus.remainingSec > 0) {
    const dist =
      Math.abs(candidate.col - dropFocus.col) +
      Math.abs(candidate.row - dropFocus.row);
    if (dist <= dropFocus.radius) {
      const falloff = 1 - dist / (dropFocus.radius + 1.2);
      bonus += 2.35 * falloff;
      const artisan = getArtisanForStructure(candidate.structureType);
      if (artisan === dropFocus.artisan) {
        bonus += 1.05 * falloff;
      }
    }
  }

  const lure = context.lure;
  if (lure && lure.remainingSteps > 0 && lure.remainingSec > 0) {
    const dist =
      Math.abs(candidate.col - lure.col) + Math.abs(candidate.row - lure.row);
    if (dist <= lure.radius) {
      const match = matchLureStructureStrength(lure.kind, candidate.structureType);
      if (match > 0) {
        const falloff = 1 - dist / (lure.radius + 1.2);
        bonus += 2.4 * match * falloff;
      }
    }
  }

  if (context.inspirationActive) {
    if (isElegantInspirationStructure(candidate.structureType)) {
      bonus += 1.25;
      if (candidate.kind === 'renovate' || candidate.kind === 'retireToGarden') {
        bonus += 0.4;
      }
    } else if (candidate.structureType === 'house' && candidate.kind === 'build') {
      bonus -= 0.3;
    }
  }

  return bonus;
}

export function doesDecisionAdoptLure(
  decision: AutonomyDecision,
  lure: GroundLureState,
): boolean {
  const dist =
    Math.abs(decision.col - lure.col) + Math.abs(decision.row - lure.row);
  if (dist > lure.radius) return false;
  return matchLureStructureStrength(lure.kind, decision.structure.type) >= 0.4;
}

export function advanceGroundLureOnDecision(
  lure: GroundLureState | null,
  decision: AutonomyDecision | null,
): {
  readonly next: GroundLureState | null;
  readonly adopted: boolean;
  readonly expired: boolean;
} {
  if (!lure) {
    return { next: null, adopted: false, expired: false };
  }
  if (decision && doesDecisionAdoptLure(decision, lure)) {
    return { next: null, adopted: true, expired: false };
  }
  const nextSteps = lure.remainingSteps - 1;
  if (nextSteps <= 0) {
    return { next: null, adopted: false, expired: true };
  }
  return {
    next: Object.freeze({ ...lure, remainingSteps: nextSteps }),
    adopted: false,
    expired: false,
  };
}

export function tickGroundLure(
  lure: GroundLureState | null,
  dt: number,
): GroundLureState | null {
  if (!lure) return null;
  const nextSec = lure.remainingSec - Math.max(0, dt);
  if (nextSec <= 0) return null;
  return Object.freeze({ ...lure, remainingSec: nextSec });
}

export function advanceDropFocusOnDecision(
  focus: ArtisanDropFocus | null,
  decision: AutonomyDecision | null,
): ArtisanDropFocus | null {
  if (!focus) return null;
  if (decision) {
    const dist =
      Math.abs(decision.col - focus.col) + Math.abs(decision.row - focus.row);
    if (dist <= focus.radius && decision.artisan === focus.artisan) {
      return null;
    }
  }
  const nextSteps = focus.remainingSteps - 1;
  if (nextSteps <= 0) return null;
  return Object.freeze({ ...focus, remainingSteps: nextSteps });
}

export function tickDropFocus(
  focus: ArtisanDropFocus | null,
  dt: number,
): ArtisanDropFocus | null {
  if (!focus) return null;
  const nextSec = focus.remainingSec - Math.max(0, dt);
  if (nextSec <= 0) return null;
  return Object.freeze({ ...focus, remainingSec: nextSec });
}

export function getAutonomyFocusStageLabel(progress: number): string {
  if (progress < 0.25) return '墨润灵感 · 匠心初动';
  if (progress < 0.58) return '烟波沉静 · 雅筑渐成';
  if (progress < 0.92) return '一炷香深 · 佳构入画';
  return '香尽意满 · 水乡新成';
}

function getSummaryStructureName(decision: AutonomyDecision): string {
  const t = decision.structure.type;
  switch (t) {
    case 'house':
      if (decision.structure.houseVariant === 'balcony2F') return '两层挑楼';
      if (decision.structure.houseVariant === 'shopResidence') return '前店后宅';
      return '临水小屋';
    case 'teahouse':
      return '临水茶楼';
    case 'operaStage':
      return '水畔戏台';
    case 'watersideCorridor':
      return '水榭长廊';
    case 'pagoda':
      return '八角古塔';
    case 'archBridge':
      return '青石拱桥';
    case 'zigzagBridge':
      return '九曲平桥';
    case 'flatBridge':
      return '平石板桥';
    case 'paifang':
      return '青石牌坊';
    case 'dock':
      return '木石码头';
    case 'pavilion':
      return decision.structure.pavilionVariant === 'hexagon' ? '六角攒尖亭' : '四角园林亭';
    case 'willow':
      return '岸边垂柳';
    case 'peach':
      return '淡粉桃树';
    case 'lotus':
      return '碧叶荷塘';
    case 'bamboo':
      return '清雅翠竹';
    case 'taihuRock':
      return '太湖峰石';
    case 'stoneLantern':
      return '青石灯笼';
    case 'courtyardWall':
      return '漏窗粉墙';
    default:
      return '江南雅筑';
  }
}

/**
 * Builds a pure-text summary for the focus completion card:
 * 「本炷香间 · 水乡新成风物」
 */
export function buildAutonomyFocusSummary(
  decisions: readonly AutonomyDecision[],
  focusMinutes: number,
): FocusAutonomySummary {
  const badge = '本炷香间 · 水乡新成风物';
  if (decisions.length === 0) {
    return Object.freeze({
      badge,
      headline: '四匠静观水脉，酝酿新章',
      detail: `本轮 ${focusMinutes} 分钟燃香间，匠人沿水巷沉静相地，暂未揭架落成，静候下一处雅筑。`,
      count: 0,
      items: Object.freeze([]),
    });
  }

  const counts = new Map<string, number>();
  let renovateCount = 0;
  let gardenRetireCount = 0;
  for (const d of decisions) {
    const name = getSummaryStructureName(d);
    counts.set(name, (counts.get(name) ?? 0) + 1);
    if (d.kind === 'renovate') renovateCount += 1;
    if (d.kind === 'retireToGarden') gardenRetireCount += 1;
  }

  const items: string[] = [];
  for (const [name, cnt] of counts.entries()) {
    items.push(cnt > 1 ? `${name} ×${cnt}` : name);
  }
  const displayItems = items.slice(0, 6);
  const extraCount = items.length - displayItems.length;
  const listText =
    extraCount > 0
      ? `${displayItems.join('、')} 等 ${items.length} 类风物`
      : displayItems.join('、');

  const suffixParts: string[] = [];
  if (renovateCount > 0) suffixParts.push(`翻新 ${renovateCount} 处`);
  if (gardenRetireCount > 0) suffixParts.push(`退屋还园 ${gardenRetireCount} 处`);
  const suffix = suffixParts.length > 0 ? `（含${suffixParts.join('、')}）` : '';

  return Object.freeze({
    badge,
    headline: `共成 ${decisions.length} 处江南新景`,
    detail: `此间新成：${listText}${suffix}。`,
    count: decisions.length,
    items: Object.freeze(displayItems),
  });
}
