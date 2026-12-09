import { chapterAllows, nextChapter } from './chapters';
import { analyzeTownSpace, getTownFacings, isSpatiallyLegal } from './spatial';
import {
  applyEdit,
  canApply,
  CellStructure,
  Facing,
  getStructureFootprint,
  GRID_COLS,
  GRID_ROWS,
  HouseVariant,
  JiangnanWorld,
  StructureType,
} from '../world/grid';
import {
  AUTONOMY_RECENT_DECISIONS_CAP,
  AUTONOMY_SCHEMA_VERSION,
  AutonomyDecision,
  AutonomyDecisionKind,
  AutonomyState,
  CityPersonality,
  createCityPersonality,
  getArtisanForStructure,
  normalizeAutonomySeed,
  PersonalityPreset,
  selectWaterwayFromSeed,
  WaterwayArchetype,
} from './types';
import {
  AutonomyStepContext,
  computeInterventionScoreBonus,
} from './intervention';
import { generateWaterwayWorld } from './waterways';

const FOUR_DIRS: ReadonlyArray<{ readonly dc: number; readonly dr: number; readonly facing: Facing }> = [
  { dc: 0, dr: -1, facing: 'N' },
  { dc: 1, dr: 0, facing: 'E' },
  { dc: 0, dr: 1, facing: 'S' },
  { dc: -1, dr: 0, facing: 'W' },
];

interface CandidateAction {
  readonly kind: AutonomyDecisionKind;
  readonly col: number;
  readonly row: number;
  readonly structure: CellStructure;
  readonly previousType: StructureType;
  readonly score: number;
  readonly reason: string;
}

/**
 * Pure single-step Mulberry32 generator returning [0, 1) and the next uint32 state.
 */
function stepPrng(state: number): { readonly value: number; readonly nextState: number } {
  const nextState = (state + 0x6d2b79f5) >>> 0;
  let t = Math.imul(nextState ^ (nextState >>> 15), 1 | nextState);
  t ^= t + Math.imul(t ^ (t >>> 7), 61 | t);
  const value = ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  return { value, nextState };
}

function idxOf(col: number, row: number): number {
  return row * GRID_COLS + col;
}

function inGrid(col: number, row: number): boolean {
  return col >= 0 && col < GRID_COLS && row >= 0 && row < GRID_ROWS;
}

function isBridgeType(type: StructureType): boolean {
  return type === 'archBridge' || type === 'zigzagBridge' || type === 'flatBridge';
}

function isGardenType(type: StructureType): boolean {
  return (
    type === 'willow' ||
    type === 'peach' ||
    type === 'bamboo' ||
    type === 'taihuRock' ||
    type === 'pavilion' ||
    type === 'courtyardWall' ||
    type === 'lotus'
  );
}

/**
 * Computes the length of the contiguous same-facing `house` run along the ridge axis
 * that would exist if a `house` with `facing` were placed at `(col, row)`.
 */
export function computeSameFacingHouseRunIfPlaced(
  world: JiangnanWorld,
  col: number,
  row: number,
  facing: Facing,
): number {
  const isNSFacing = facing === 'N' || facing === 'S';
  const dc = isNSFacing ? 1 : 0;
  const dr = isNSFacing ? 0 : 1;

  let run = 1;
  for (const sign of [-1, 1] as const) {
    let c = col + dc * sign;
    let r = row + dr * sign;
    while (inGrid(c, r)) {
      const cell = world.cells[idxOf(c, r)];
      if (!cell || cell.structure.type !== 'house' || cell.structure.facing !== facing) {
        break;
      }
      run += 1;
      c += dc * sign;
      r += dr * sign;
    }
  }
  return run;
}

/**
 * Returns the maximum contiguous same-facing `house` run length across the entire world.
 */
export function computeMaxSameFacingHouseRun(world: JiangnanWorld): number {
  let maxRun = 0;
  for (let row = 0; row < GRID_ROWS; row += 1) {
    for (let col = 0; col < GRID_COLS; col += 1) {
      const cell = world.cells[idxOf(col, row)]!;
      if (cell.structure.type !== 'house' || !cell.structure.facing) continue;
      const run = computeSameFacingHouseRunIfPlaced(world, col, row, cell.structure.facing);
      if (run > maxRun) maxRun = run;
    }
  }
  return maxRun;
}

export interface CreateAutonomyOptions {
  readonly seed?: number | string | null;
  readonly waterway?: WaterwayArchetype | null;
  readonly personalityPreset?: PersonalityPreset | null;
  readonly personality?: CityPersonality | null;
}

export function createAutonomyState(options: CreateAutonomyOptions = {}): AutonomyState {
  const seed = normalizeAutonomySeed(options.seed);
  const waterway = options.waterway ?? selectWaterwayFromSeed(seed);
  const personality =
    options.personality ?? createCityPersonality(seed, options.personalityPreset ?? null);
  const world = generateWaterwayWorld(waterway, seed);
  return Object.freeze({
    version: AUTONOMY_SCHEMA_VERSION,
    seed,
    waterway,
    personality,
    step: 0,
    rngState: (seed ^ 0x9e3779b9) >>> 0,
    chapter: 1,
    chapterStartedAt: 0,
    settled: false,
    chapterEvents: Object.freeze([{ chapter: 1 as const, step: 0 }]),
    world,
    cellCooldownUntil: Object.freeze({}),
    lastRenovationStep: -10,
    renovationCount: 0,
    retireToGardenCount: 0,
    recentDecisions: Object.freeze([]),
  });
}

function hasNearbyType(
  types: readonly StructureType[],
  col: number,
  row: number,
  radius: number,
  predicate: (t: StructureType) => boolean,
): boolean {
  const rMin = Math.max(0, row - radius);
  const rMax = Math.min(GRID_ROWS - 1, row + radius);
  const cMin = Math.max(0, col - radius);
  const cMax = Math.min(GRID_COLS - 1, col + radius);
  for (let r = rMin; r <= rMax; r += 1) {
    for (let c = cMin; c <= cMax; c += 1) {
      if (c === col && r === row) continue;
      if (predicate(types[idxOf(c, r)]!)) return true;
    }
  }
  return false;
}

function countNeighbors3x3(
  types: readonly StructureType[],
  col: number,
  row: number,
  predicate: (t: StructureType) => boolean,
): number {
  let count = 0;
  for (let dr = -1; dr <= 1; dr += 1) {
    for (let dc = -1; dc <= 1; dc += 1) {
      if (dc === 0 && dr === 0) continue;
      const c = col + dc;
      const r = row + dr;
      if (!inGrid(c, r)) continue;
      if (predicate(types[idxOf(c, r)]!)) count += 1;
    }
  }
  return count;
}

function verifyCandidateLegal(world: JiangnanWorld, candidate: CandidateAction): boolean {
  if (candidate.kind === 'build') {
    return canApply(world, {
      kind: 'placeStructure',
      col: candidate.col,
      row: candidate.row,
      structure: candidate.structure,
    }).ok;
  }
  // Renovate or retireToGarden: verify clearStructure -> placeStructure on cleared world
  const clearCheck = canApply(world, {
    kind: 'clearStructure',
    col: candidate.col,
    row: candidate.row,
  });
  if (!clearCheck.ok) return false;
  const cleared = applyEdit(world, {
    kind: 'clearStructure',
    col: candidate.col,
    row: candidate.row,
  });
  return canApply(cleared, {
    kind: 'placeStructure',
    col: candidate.col,
    row: candidate.row,
    structure: candidate.structure,
  }).ok;
}

function applyCandidateToWorld(world: JiangnanWorld, candidate: CandidateAction): JiangnanWorld {
  if (candidate.kind === 'build') {
    return applyEdit(world, {
      kind: 'placeStructure',
      col: candidate.col,
      row: candidate.row,
      structure: candidate.structure,
    });
  }
  const cleared = applyEdit(world, {
    kind: 'clearStructure',
    col: candidate.col,
    row: candidate.row,
  });
  return applyEdit(cleared, {
    kind: 'placeStructure',
    col: candidate.col,
    row: candidate.row,
    structure: candidate.structure,
  });
}

function pickSoftmax(
  candidates: readonly CandidateAction[],
  temperature: number,
  u: number,
): CandidateAction {
  let maxScore = -Infinity;
  for (const c of candidates) {
    if (c.score > maxScore) maxScore = c.score;
  }
  const invT = 1 / Math.max(0.08, temperature);
  let totalWeight = 0;
  const weights: number[] = new Array<number>(candidates.length);
  for (let i = 0; i < candidates.length; i += 1) {
    const w = Math.exp(Math.max(-30, (candidates[i]!.score - maxScore) * invT));
    weights[i] = w;
    totalWeight += w;
  }
  let target = u * totalWeight;
  for (let i = 0; i < candidates.length; i += 1) {
    target -= weights[i]!;
    if (target <= 0) return candidates[i]!;
  }
  return candidates[candidates.length - 1]!;
}

/**
 * Advances the emergent city evolution by one pure, deterministic decision step.
 * Uses local Jiangnan urbanism rules, bridgehead/dock path dependence, anti-long-box
 * facade staggering, temperature-controlled Softmax sampling, and paced renovation/retirement.
 */
export function stepAutonomy(
  state: AutonomyState,
  context?: AutonomyStepContext | null,
): {
  readonly nextState: AutonomyState;
  readonly decision: AutonomyDecision | null;
} {
  const { world, personality, step } = state;
  const cells = world.cells;
  const space = analyzeTownSpace(world);
  const chapter = nextChapter(state);
  const chapterEvents = chapter === state.chapter ? state.chapterEvents : Object.freeze([...state.chapterEvents, Object.freeze({ chapter, step: step + 1 })]);
  const progressState = { chapter, chapterEvents, chapterStartedAt: chapter === state.chapter ? state.chapterStartedAt : step + 1 };
  const totalCells = GRID_COLS * GRID_ROWS;

  // 1. Single O(1600) scan to build fast local spatial indices
  const types: StructureType[] = new Array<StructureType>(totalCells);
  const reserved = new Uint8Array(totalCells);
  const vitality = new Float32Array(totalCells);

  let landTotal = 0;
  let landOccupied = 0;
  let waterTotal = 0;
  let waterOccupied = 0;

  let bridgeCount = 0;
  let dockCount = 0;
  let houseCount = 0;
  let teahouseCount = 0;
  let operaStageCount = 0;
  let corridorCount = 0;
  let pavilionCount = 0;
  let paifangCount = 0;
  let lanternCount = 0;
  let willowPeachCount = 0;
  let bambooCount = 0;
  let rockCount = 0;
  let wallCount = 0;
  let lotusCount = 0;

  const anchorNodes: Array<{ col: number; row: number; weight: number }> = [];

  for (let i = 0; i < totalCells; i += 1) {
    const cell = cells[i]!;
    const st = cell.structure.type;
    types[i] = st;

    if (cell.terrain === 'water') {
      waterTotal += 1;
      if (st !== 'none') waterOccupied += 1;
    } else {
      landTotal += 1;
      if (st !== 'none') landOccupied += 1;
    }

    if (st === 'none') continue;
    if (st === 'teahouse') {
      teahouseCount += 1;
      for (const fp of getStructureFootprint(cell.col, cell.row, cell.structure)) {
        if (inGrid(fp.col, fp.row)) {
          const fi = idxOf(fp.col, fp.row);
          reserved[fi] = 1;
          if (fp.col !== cell.col || fp.row !== cell.row) {
            landOccupied += 1;
          }
        }
      }
      anchorNodes.push({ col: cell.col, row: cell.row, weight: 0.75 });
    } else if (isBridgeType(st)) {
      bridgeCount += 1;
      anchorNodes.push({ col: cell.col, row: cell.row, weight: 1.55 });
    } else if (st === 'dock') {
      dockCount += 1;
      anchorNodes.push({ col: cell.col, row: cell.row, weight: 1.25 });
    } else if (st === 'house') {
      houseCount += 1;
    } else if (st === 'operaStage') {
      operaStageCount += 1;
      anchorNodes.push({ col: cell.col, row: cell.row, weight: 0.9 });
    } else if (st === 'watersideCorridor') {
      corridorCount += 1;
    } else if (st === 'pavilion') {
      pavilionCount += 1;
    } else if (st === 'paifang') {
      paifangCount += 1;
    } else if (st === 'stoneLantern') {
      lanternCount += 1;
    } else if (st === 'willow' || st === 'peach') {
      willowPeachCount += 1;
    } else if (st === 'bamboo') {
      bambooCount += 1;
    } else if (st === 'taihuRock') {
      rockCount += 1;
    } else if (st === 'courtyardWall') {
      wallCount += 1;
    } else if (st === 'lotus') {
      lotusCount += 1;
    }
  }

  // Per-component islet index so player-sculpted islets each receive a pagoda & willow in mature chapters
  interface IsletComponentInfo {
    readonly size: number;
    readonly hasTower: boolean;
    readonly bestCenterIdx: number;
  }
  const isletCompByCell = new Map<number, IsletComponentInfo>();
  const isletSeen = new Uint8Array(totalCells);
  for (let i = 0; i < totalCells; i += 1) {
    if (isletSeen[i] || cells[i]!.terrain !== 'islet') continue;
    const compCells: number[] = [i];
    isletSeen[i] = 1;
    let hasTower = false;
    let sumC = 0;
    let sumR = 0;
    for (let q = 0; q < compCells.length; q += 1) {
      const curr = compCells[q]!;
      const cc = curr % GRID_COLS;
      const cr = Math.floor(curr / GRID_COLS);
      sumC += cc;
      sumR += cr;
      const cst = types[curr]!;
      if (cst === 'pagoda' || cst === 'house') {
        hasTower = true;
      }
      for (const d of FOUR_DIRS) {
        const nc = cc + d.dc;
        const nr = cr + d.dr;
        if (!inGrid(nc, nr)) continue;
        const ni = idxOf(nc, nr);
        if (!isletSeen[ni] && cells[ni]!.terrain === 'islet') {
          isletSeen[ni] = 1;
          compCells.push(ni);
        }
      }
    }
    const meanC = sumC / compCells.length;
    const meanR = sumR / compCells.length;
    let bestCenterIdx = compCells[0]!;
    let bestNeighborCount = -1;
    let bestDistSq = Infinity;
    for (const ci of compCells) {
      const cc = ci % GRID_COLS;
      const cr = Math.floor(ci / GRID_COLS);
      if (cc < 2 || cc >= GRID_COLS - 2 || cr < 2 || cr >= GRID_ROWS - 2) continue;
      if (types[ci] !== 'none') continue;
      let nbCount = 0;
      for (const d of FOUR_DIRS) {
        const nc = cc + d.dc;
        const nr = cr + d.dr;
        if (inGrid(nc, nr) && cells[idxOf(nc, nr)]!.terrain === 'islet') {
          nbCount += 1;
        }
      }
      const distSq = (cc - meanC) * (cc - meanC) + (cr - meanR) * (cr - meanR);
      if (
        nbCount > bestNeighborCount ||
        (nbCount === bestNeighborCount && distSq < bestDistSq)
      ) {
        bestNeighborCount = nbCount;
        bestDistSq = distSq;
        bestCenterIdx = ci;
      }
    }
    const info: IsletComponentInfo = {
      size: compCells.length,
      hasTower,
      bestCenterIdx,
    };
    for (const ci of compCells) {
      isletCompByCell.set(ci, info);
    }
  }

  // Stamp path-dependence vitality field around bridges, docks, teahouses & stages
  for (const node of anchorNodes) {
    const rad = 5;
    const rMin = Math.max(0, node.row - rad);
    const rMax = Math.min(GRID_ROWS - 1, node.row + rad);
    const cMin = Math.max(0, node.col - rad);
    const cMax = Math.min(GRID_COLS - 1, node.col + rad);
    for (let r = rMin; r <= rMax; r += 1) {
      for (let c = cMin; c <= cMax; c += 1) {
        const d = Math.abs(c - node.col) + Math.abs(r - node.row);
        if (d > 0 && d <= rad) {
          const vi = idxOf(c, r);
          vitality[vi] = (vitality[vi] ?? 0) + node.weight * (1 - (d - 1) / rad);
        }
      }
    }
  }

  const landRatio = landOccupied / Math.max(1, landTotal);
  const waterRatio = waterOccupied / Math.max(1, waterTotal);
  const settled = state.settled || (chapter === 5 && landRatio >= 0.50);
  const allowNewLandBuild = !settled && landRatio < 0.50;
  const allowNewWaterBuild = waterRatio < 0.135;

  // Personality-modulated soft targets (keeping heavy decoration density within Step 31 perf budget)
  const pMarket = personality.marketOpera;
  const pGarden = personality.secludedGarden;
  const pBridge = personality.bridgeWaterway;

  const inspired = context?.inspirationActive === true;
  const maxBridges = Math.round(6 + pBridge * 9); // 6..14
  const maxDocks = Math.round(2 + pBridge * 6); // 2..8
  const maxTeahouses = Math.round(2 + pMarket * 8) + (inspired ? 2 : 0); // 2..10 (+2 inspired)
  const maxOperaStages = Math.round(1 + pMarket * 3) + (inspired ? 1 : 0); // 1..4 (+1 inspired)
  const maxPaifangs = Math.round(1 + pMarket * 5); // 1..6
  const maxCorridors = Math.round(4 + (pGarden * 0.5 + pBridge * 0.5) * 10) + (inspired ? 2 : 0); // 4..14
  const maxPavilions = Math.round(2 + pGarden * 6) + (inspired ? 2 : 0); // 2..8
  const maxBamboo = Math.round(4 + pGarden * 12) + (inspired ? 2 : 0); // 4..16
  const maxRocks = Math.round(3 + pGarden * 9) + (inspired ? 2 : 0); // 3..12
  const maxWillowPeach = Math.round(14 + pGarden * 22); // 14..36
  const maxLanterns = Math.round(12 + (pMarket * 0.6 + pBridge * 0.4) * 14); // 12..26
  const maxWalls = Math.round(6 + pGarden * 12); // 6..18
  const maxLotus = Math.round(6 + pGarden * 16); // 6..22

  // Renovation / retire-to-garden cooldown gate
  const renoCooldownGap = landRatio > 0.44 ? 4 : 6;
  const canRenovateNow = step >= 18 && step - state.lastRenovationStep >= renoCooldownGap;

  let rngState = state.rngState;
  const nextRand = (): number => {
    const r = stepPrng(rngState);
    rngState = r.nextState;
    return r.value;
  };

  const candidates: CandidateAction[] = [];
  const topLimit = 36;
  let minTopScore = -Infinity;
  const hasContext = Boolean(
    context &&
      (context.dropFocus || context.lure || context.inspirationActive),
  );
  const pushCandidate = (rawCandidate: CandidateAction): void => {
    if (!chapterAllows(chapter, rawCandidate.structure, rawCandidate.kind)) return;
    if (!isSpatiallyLegal(world, rawCandidate, space)) return;
    const landCost = getStructureFootprint(rawCandidate.col, rawCandidate.row, rawCandidate.structure)
      .filter(p => cells[idxOf(p.col, p.row)]?.terrain !== 'water').length;
    const previousCost = rawCandidate.kind === 'build' ? 0 : getStructureFootprint(rawCandidate.col, rawCandidate.row, cells[idxOf(rawCandidate.col, rawCandidate.row)]!.structure)
      .filter(p => cells[idxOf(p.col, p.row)]?.terrain !== 'water').length;
    const additionalLand = landCost - previousCost;
    if (additionalLand > 0 && (landOccupied + additionalLand) / Math.max(1, landTotal) > 0.55) return;
    let c = rawCandidate;
    if (chapter === 4) {
      const t = rawCandidate.structure.type;
      if (isGardenType(t)) c = { ...c, score: c.score + 2.4 };
      else if (t === 'house' && rawCandidate.kind === 'build') c = { ...c, score: c.score - 1.5 };
    }
    if (hasContext) {
      const bonus = computeInterventionScoreBonus(
        {
          col: rawCandidate.col,
          row: rawCandidate.row,
          structureType: rawCandidate.structure.type,
          kind: rawCandidate.kind,
        },
        context,
      );
      if (bonus !== 0) {
        c = { ...c, score: c.score + bonus };
      }
    }
    if (candidates.length < topLimit) {
      candidates.push(c);
      if (candidates.length === topLimit) {
        candidates.sort((a, b) => b.score - a.score);
        minTopScore = candidates[topLimit - 1]!.score;
      }
      return;
    }
    if (c.score <= minTopScore) return;
    // Insert in descending order and drop tail
    let pos = topLimit - 1;
    while (pos > 0 && candidates[pos - 1]!.score < c.score) {
      candidates[pos] = candidates[pos - 1]!;
      pos -= 1;
    }
    candidates[pos] = c;
    minTopScore = candidates[topLimit - 1]!.score;
  };

  // 2. Scan grid and propose locally motivated candidates
  for (let row = 2; row < GRID_ROWS - 2; row += 1) {
    for (let col = 2; col < GRID_COLS - 2; col += 1) {
      const idx = idxOf(col, row);
      const cell = cells[idx]!;
      const st = cell.structure.type;
      const cellVitality = vitality[idx]!;

      // --- A. Water cells: bridges (narrow ferry crossings), docks (outer harbor), lotus ---
      if (cell.terrain === 'water') {
        if (!allowNewWaterBuild || st !== 'none') continue;

        const wBank = cells[idxOf(col - 1, row)]!.terrain === 'stoneBank';
        const eBank = cells[idxOf(col + 1, row)]!.terrain === 'stoneBank';
        const nBank = cells[idxOf(col, row - 1)]!.terrain === 'stoneBank';
        const sBank = cells[idxOf(col, row + 1)]!.terrain === 'stoneBank';

        // 1-cell narrow ferry crossing -> bridge
        if (bridgeCount < maxBridges && !hasNearbyType(types, col, row, 2, isBridgeType)) {
          const abutmentOpen = (c: number, r: number): boolean => {
            const t = types[idxOf(c, r)]!;
            return t === 'none' || t === 'willow' || t === 'peach' || t === 'stoneLantern' || t === 'paifang';
          };
          const ewNarrow = wBank && eBank && abutmentOpen(col - 1, row) && abutmentOpen(col + 1, row);
          const nsNarrow = nBank && sBank && abutmentOpen(col, row - 1) && abutmentOpen(col, row + 1);
          if (ewNarrow || nsNarrow) {
            const axis: 'EW' | 'NS' = ewNarrow ? 'EW' : 'NS';
            const earlyBoost = bridgeCount < 3 ? 2.4 : bridgeCount < 6 ? 1.1 : 0.25;
            const bridgeTypeRoll = nextRand();
            let bridgeType: 'archBridge' | 'zigzagBridge' | 'flatBridge' = 'archBridge';
            if (bridgeTypeRoll < 0.30 + pGarden * 0.22) {
              bridgeType = 'zigzagBridge';
            } else if (bridgeTypeRoll < 0.58) {
              bridgeType = 'flatBridge';
            }
            const facing: Facing =
              bridgeType === 'archBridge'
                ? axis === 'EW'
                  ? 'E'
                  : 'S'
                : axis === 'EW'
                  ? 'S'
                  : 'E';
            const isolatedCanalBoost = !hasNearbyType(types, col, row, 4, isBridgeType) ? 0.65 : 0;
            const score =
              2.6 +
              earlyBoost +
              isolatedCanalBoost +
              pBridge * 1.45 +
              (bridgeType === 'zigzagBridge' ? pGarden * 0.45 : 0) +
              (nextRand() - 0.5) * 0.35;
            pushCandidate({
              kind: 'build',
              col,
              row,
              structure:
                bridgeType === 'archBridge'
                  ? { type: bridgeType, facing, spanCells: 1 }
                  : { type: bridgeType, facing },
              previousType: 'none',
              score,
              reason: '窄津架桥',
            });
          } else {
            // 2-cell ferry crossing -> archBridge spanCells=2
            const ew2 =
              wBank &&
              abutmentOpen(col - 1, row) &&
              cells[idxOf(col + 1, row)]!.terrain === 'water' &&
              types[idxOf(col + 1, row)] === 'none' &&
              col + 2 < GRID_COLS &&
              cells[idxOf(col + 2, row)]!.terrain === 'stoneBank' &&
              abutmentOpen(col + 2, row);
            const ns2 =
              nBank &&
              abutmentOpen(col, row - 1) &&
              cells[idxOf(col, row + 1)]!.terrain === 'water' &&
              types[idxOf(col, row + 1)] === 'none' &&
              row + 2 < GRID_ROWS &&
              cells[idxOf(col, row + 2)]!.terrain === 'stoneBank' &&
              abutmentOpen(col, row + 2);
            if (ew2 || ns2) {
              const facing: Facing = ew2 ? 'E' : 'S';
              const isolatedCanalBoost = !hasNearbyType(types, col, row, 4, isBridgeType) ? 0.65 : 0;
              const score =
                2.5 +
                (bridgeCount < 4 ? 1.8 : 0.3) +
                isolatedCanalBoost +
                pBridge * 1.55 +
                (nextRand() - 0.5) * 0.3;
              pushCandidate({
                kind: 'build',
                col,
                row,
                structure: { type: 'archBridge', facing, spanCells: 2 },
                previousType: 'none',
                score,
                reason: '宽津起拱',
              });
            }
          }
        }

        // Outer harbor dock (water cell adjacent to exactly 1 stoneBank, facing >= 2 open water cells)
        if (dockCount < maxDocks && !hasNearbyType(types, col, row, 3, (t) => t === 'dock' || isBridgeType(t))) {
          const adjBanks = (wBank ? 1 : 0) + (eBank ? 1 : 0) + (nBank ? 1 : 0) + (sBank ? 1 : 0);
          if (adjBanks === 1) {
            let dockFacing: Facing = 'S';
            let openAhead = 0;
            if (nBank) {
              dockFacing = 'S';
              for (let k = 1; k <= 3 && row + k < GRID_ROWS; k += 1) {
                if (cells[idxOf(col, row + k)]!.terrain === 'water') openAhead += 1;
              }
            } else if (sBank) {
              dockFacing = 'N';
              for (let k = 1; k <= 3 && row - k >= 0; k += 1) {
                if (cells[idxOf(col, row - k)]!.terrain === 'water') openAhead += 1;
              }
            } else if (wBank) {
              dockFacing = 'E';
              for (let k = 1; k <= 3 && col + k < GRID_COLS; k += 1) {
                if (cells[idxOf(col + k, row)]!.terrain === 'water') openAhead += 1;
              }
            } else {
              dockFacing = 'W';
              for (let k = 1; k <= 3 && col - k >= 0; k += 1) {
                if (cells[idxOf(col - k, row)]!.terrain === 'water') openAhead += 1;
              }
            }
            if (openAhead >= 2) {
              const earlyDockBoost = dockCount < 2 ? 1.8 : 0.3;
              const score =
                2.0 +
                earlyDockBoost +
                pBridge * 1.45 +
                (openAhead >= 3 ? 0.55 : 0) +
                (nextRand() - 0.5) * 0.35;
              pushCandidate({
                kind: 'build',
                col,
                row,
                structure: { type: 'dock', facing: dockFacing },
                previousType: 'none',
                score,
                reason: '外港立渡',
              });
            }
          }
        }

        // Calm shore lotus (avoid narrow ferry crossings and docks)
        if (
          step >= 12 &&
          lotusCount < maxLotus &&
          !hasNearbyType(types, col, row, 1, (t) => isBridgeType(t) || t === 'dock')
        ) {
          const adjBanks = (wBank ? 1 : 0) + (eBank ? 1 : 0) + (nBank ? 1 : 0) + (sBank ? 1 : 0);
          if (adjBanks === 1 && !(wBank && eBank) && !(nBank && sBank)) {
            const nearLotus = countNeighbors3x3(types, col, row, (t) => t === 'lotus');
            const score =
              1.15 +
              pGarden * 1.45 +
              (nearLotus === 1 ? 0.55 : nearLotus >= 2 ? -0.4 : 0) +
              (nextRand() - 0.5) * 0.45;
            pushCandidate({
              kind: 'build',
              col,
              row,
              structure: { type: 'lotus' },
              previousType: 'none',
              score,
              reason: '水湾植荷',
            });
          }
        }
        continue;
      }

      // --- B. Distant / player-sculpted islet: per-component pagoda + surrounding willow/peach ---
      if (cell.terrain === 'islet') {
        if (st !== 'none' || reserved[idx]) continue;
        const comp = isletCompByCell.get(idx);
        if (!comp) continue;
        if (!comp.hasTower && chapter === 5 && comp.size >= 3 && idx === comp.bestCenterIdx) {
          pushCandidate({
            kind: 'build',
            col,
            row,
            structure: { type: 'pagoda', facing: 'S' },
            previousType: 'none',
            score: 8.6 + pGarden * 0.4 + pBridge * 0.3,
            reason: '孤洲立塔',
          });
        } else if (
          allowNewLandBuild &&
          comp.hasTower &&
          willowPeachCount < maxWillowPeach &&
          step >= 30
        ) {
          const score = 1.4 + pGarden * 0.8 + (nextRand() - 0.5) * 0.3;
          pushCandidate({
            kind: 'build',
            col,
            row,
            structure: { type: nextRand() < 0.65 ? 'willow' : 'peach' },
            previousType: 'none',
            score,
            reason: '洲畔缀柳',
          });
        }
        continue;
      }

      // --- C. StoneBank cells: occupied -> consider renovation or retire-to-garden ---
      if (st !== 'none') {
        if (!canRenovateNow || reserved[idx]) continue;
        const cdKey = `${col},${row}`;
        if ((state.cellCooldownUntil[cdKey] ?? 0) > step) continue;

        const adjHouses = countNeighbors3x3(
          types,
          col,
          row,
          (t) => t === 'house' || t === 'teahouse',
        );

        // 1) In-place renovation: cottage1F -> balcony2F / shopResidence / teahouse
        if (st === 'house' && cell.structure.houseVariant === 'cottage1F') {
          const facing: Facing = cell.structure.facing ?? 'S';
          const upgradeRoll = nextRand();

          if (
            teahouseCount < maxTeahouses &&
            cellVitality >= 0.85 &&
            upgradeRoll < 0.35 + pMarket * 0.35
          ) {
            const score =
              2.25 +
              pMarket * 1.65 +
              cellVitality * 0.6 +
              (landRatio > 0.45 ? 0.9 : 0) +
              (nextRand() - 0.5) * 0.3;
            pushCandidate({
              kind: 'renovate',
              col,
              row,
              structure: { type: 'teahouse', facing },
              previousType: st,
              score,
              reason: '旧屋翻茶肆',
            });
          } else {
            const nextVariant: HouseVariant =
              upgradeRoll < 0.52 ? 'balcony2F' : 'shopResidence';
            const score =
              2.0 +
              pMarket * 1.25 +
              cellVitality * 0.55 +
              (landRatio > 0.45 ? 0.8 : 0) +
              (nextRand() - 0.5) * 0.3;
            pushCandidate({
              kind: 'renovate',
              col,
              row,
              structure: { type: 'house', facing, houseVariant: nextVariant },
              previousType: st,
              score,
              reason: nextVariant === 'balcony2F' ? '拆旧起挑楼' : '改建前店后宅',
            });
          }
        }

        if (chapter === 5 && st === 'house' && cell.structure.houseVariant !== 'cottage1F') {
          const variant: HouseVariant = cell.structure.houseVariant === 'shopResidence' ? 'balcony2F' : 'shopResidence';
          pushCandidate({ kind: 'renovate', col, row, structure: { ...cell.structure, houseVariant: variant },
            previousType: st, score: 1.6 + pMarket * 1.4 + cellVitality * 0.3, reason: '老街修葺' });
        }

        // 2) Prime waterfront balcony2F -> operaStage (rare, marketOpera driven)
        if (
          st === 'house' &&
          cell.structure.houseVariant === 'balcony2F' &&
          operaStageCount < maxOperaStages &&
          cellVitality >= 1.1 &&
          !hasNearbyType(types, col, row, 5, (t) => t === 'operaStage')
        ) {
          const waterDir = FOUR_DIRS.find(
            (d) => cells[idxOf(col + d.dc, row + d.dr)]!.terrain === 'water',
          );
          if (waterDir) {
            pushCandidate({
              kind: 'renovate',
              col,
              row,
              structure: { type: 'operaStage', facing: waterDir.facing },
              previousType: st,
              score: 2.15 + pMarket * 1.7 + (landRatio > 0.46 ? 0.7 : 0),
              reason: '临水兴戏台',
            });
          }
        }

        // 3) Retire-to-garden: dense house cluster -> serene bamboo/taihuRock/pavilion/willow/courtyardWall
        if (st === 'house' && adjHouses >= 2 && houseCount >= 16) {
          const gardenOptions: CellStructure[] = [];
          if (bambooCount < maxBamboo) gardenOptions.push({ type: 'bamboo' });
          if (rockCount < maxRocks) gardenOptions.push({ type: 'taihuRock' });
          if (pavilionCount < maxPavilions) {
            gardenOptions.push({
              type: 'pavilion',
              pavilionVariant: nextRand() < 0.5 ? 'square' : 'hexagon',
            });
          }
          if (wallCount < maxWalls) {
            gardenOptions.push({
              type: 'courtyardWall',
              facing: cell.structure.facing ?? 'S',
              wallWindow: nextRand() < 0.5 ? 'circle' : 'octagon',
            });
          }
          if (gardenOptions.length > 0) {
            const chosen = gardenOptions[Math.floor(nextRand() * gardenOptions.length)]!;
            const score =
              1.95 +
              pGarden * 1.85 +
              (adjHouses >= 4 ? 0.55 : 0) +
              (landRatio > 0.45 ? 0.95 : 0) +
              (nextRand() - 0.5) * 0.3;
            pushCandidate({
              kind: 'retireToGarden',
              col,
              row,
              structure: chosen,
              previousType: st,
              score,
              reason: '退屋还园',
            });
          }
        }
        continue;
      }

      // --- D. Empty stoneBank cell: new emergent construction ---
      if (!allowNewLandBuild || reserved[idx] || space.doors[idx] || (space.street[idx] && !space.gaps[idx])) continue;

      let waterCount = 0;
      const spatialFacings = getTownFacings(world, col, row, space);
      let primaryWaterFacing: Facing = spatialFacings[0] ?? 'S';
      let adjBridge = false;
      let bridgeFacing: Facing = 'S';
      for (let d = 0; d < 4; d += 1) {
        const dir = FOUR_DIRS[d]!;
        const ni = idxOf(col + dir.dc, row + dir.dr);
        if (cells[ni]!.terrain === 'water') {
          waterCount += 1;
          if (waterCount === 1 || nextRand() < 1 / waterCount) {
            primaryWaterFacing = dir.facing;
          }
        }
        if (isBridgeType(types[ni]!)) {
          adjBridge = true;
          bridgeFacing = dir.facing;
        }
      }
      const isWaterfront = waterCount > 0;
      const adjHouses = countNeighbors3x3(
        types,
        col,
        row,
        (t) => t === 'house' || t === 'teahouse',
      );
      const adjGarden = countNeighbors3x3(types, col, row, isGardenType);

      // Soft breathing-room taper as land fills up
      const densityPenalty = landRatio > 0.44 ? (landRatio - 0.44) * 5.5 : 0;

      // D1. Paifang at bridgehead plaza
      if (
        adjBridge &&
        paifangCount < maxPaifangs &&
        !hasNearbyType(types, col, row, 4, (t) => t === 'paifang')
      ) {
        pushCandidate({
          kind: 'build',
          col,
          row,
          structure: { type: 'paifang', facing: bridgeFacing },
          previousType: 'none',
          score: 2.35 + pMarket * 1.45 + pBridge * 0.4 - densityPenalty + (nextRand() - 0.5) * 0.3,
          reason: '桥头立牌坊',
        });
      }

      // D2. Waterfront stone lantern rhythm (keep >= 2 cells between lanterns)
      if (
        isWaterfront &&
        lanternCount < maxLanterns &&
        (cellVitality > 0.35 || adjHouses >= 1) &&
        !hasNearbyType(types, col, row, 2, (t) => t === 'stoneLantern')
      ) {
        pushCandidate({
          kind: 'build',
          col,
          row,
          structure: { type: 'stoneLantern' },
          previousType: 'none',
          score:
            1.65 +
            (adjBridge ? 0.75 : 0) +
            pMarket * 0.6 +
            pBridge * 0.65 -
            densityPenalty * 0.6 +
            (nextRand() - 0.5) * 0.35,
          reason: '沿河置石灯',
        });
      }

      // D3. Teahouse (2-cell) at bridgeheads or lively waterfronts
      if (
        teahouseCount < maxTeahouses &&
        (cellVitality >= 0.7 || (isWaterfront && adjHouses >= 1)) &&
        !hasNearbyType(types, col, row, 3, (t) => t === 'teahouse')
      ) {
        const teaStruct: CellStructure = { type: 'teahouse', facing: primaryWaterFacing };
        const fp = getStructureFootprint(col, row, teaStruct);
        const fpClear = fp.every(
          (p) =>
            inGrid(p.col, p.row) &&
            cells[idxOf(p.col, p.row)]!.terrain === 'stoneBank' &&
            types[idxOf(p.col, p.row)] === 'none' &&
            !reserved[idxOf(p.col, p.row)],
        );
        if (fpClear) {
          pushCandidate({
            kind: 'build',
            col,
            row,
            structure: teaStruct,
            previousType: 'none',
            score:
              1.75 +
              cellVitality * 0.65 +
              pMarket * 1.75 +
              (isWaterfront ? 0.45 : 0) -
              densityPenalty +
              (nextRand() - 0.5) * 0.35,
            reason: '桥头兴茶楼',
          });
        }
      }

      // D4. Opera stage on scenic waterfront with good vitality
      if (
        isWaterfront &&
        operaStageCount < maxOperaStages &&
        step >= 22 &&
        cellVitality >= 0.85 &&
        !hasNearbyType(types, col, row, 6, (t) => t === 'operaStage')
      ) {
        pushCandidate({
          kind: 'build',
          col,
          row,
          structure: { type: 'operaStage', facing: primaryWaterFacing },
          previousType: 'none',
          score:
            1.8 +
            pMarket * 1.85 +
            cellVitality * 0.45 -
            densityPenalty +
            (nextRand() - 0.5) * 0.3,
          reason: '临水起戏台',
        });
      }

      // D5. Waterside corridor along calm riverfront
      if (
        isWaterfront &&
        corridorCount < maxCorridors &&
        step >= 10 &&
        !adjBridge
      ) {
        const adjCorridor = countNeighbors3x3(types, col, row, (t) => t === 'watersideCorridor');
        pushCandidate({
          kind: 'build',
          col,
          row,
          structure: { type: 'watersideCorridor', facing: primaryWaterFacing },
          previousType: 'none',
          score:
            1.45 +
            pGarden * 0.95 +
            pBridge * 0.85 +
            (adjCorridor === 1 ? 0.65 : adjCorridor >= 2 ? -0.35 : 0) -
            densityPenalty +
            (nextRand() - 0.5) * 0.35,
          reason: '临水建水榭',
        });
      }

      // D6. Houses (cottage1F / balcony2F / shopResidence) with strict anti-long-box constraint!
      if (cellVitality > 0.25 || isWaterfront || adjHouses >= 1) {
        // Keep the shore/street direction; end a full street segment instead of twisting its next house.
        const chosenFacing = spatialFacings.find(f => computeSameFacingHouseRunIfPlaced(world, col, row, f) <= 3) ?? null;
        const runLen = chosenFacing ? computeSameFacingHouseRunIfPlaced(world, col, row, chosenFacing) : 0;

        if (chosenFacing !== null) {
          const vRoll = nextRand();
          let variant: HouseVariant = 'cottage1F';
          if (cellVitality >= 0.95 || pMarket > 0.45) {
            variant = vRoll < 0.36 ? 'shopResidence' : vRoll < 0.72 ? 'balcony2F' : 'cottage1F';
          } else {
            variant = vRoll < 0.58 ? 'cottage1F' : vRoll < 0.82 ? 'balcony2F' : 'shopResidence';
          }

          if (chapter === 2) variant = 'cottage1F';
          // Strongly favor 1-2 cell runs; penalize 3-cell runs and overly crowded pockets
          const runPenalty = runLen === 3 ? 0.95 : 0;
          const clusterPenalty = adjHouses >= 4 ? 1.15 : adjHouses === 3 ? 0.35 : 0;
          const score =
            1.75 +
            cellVitality * 0.72 +
            (isWaterfront ? 0.55 : 0) +
            (adjHouses === 1 || adjHouses === 2 ? 0.45 : 0) +
            pMarket * 0.55 +
            pBridge * 0.35 -
            runPenalty -
            clusterPenalty -
            densityPenalty +
            (nextRand() - 0.5) * 0.4;

          pushCandidate({
            kind: 'build',
            col,
            row,
            structure: { type: 'house', facing: chosenFacing, houseVariant: variant },
            previousType: 'none',
            score,
            reason: isWaterfront ? '临水筑居' : '依巷起屋',
          });
        }
      }

      // D7. Garden ensemble (willow/peach, pavilion, bamboo, taihuRock, courtyardWall)
      if (willowPeachCount < maxWillowPeach && (isWaterfront || adjGarden >= 1 || adjHouses >= 1)) {
        const treeType: 'willow' | 'peach' =
          isWaterfront && nextRand() < 0.68 ? 'willow' : nextRand() < 0.55 ? 'peach' : 'willow';
        const scenicTreeBoost = willowPeachCount < 8 && isWaterfront ? 1.15 : 0;
        const score =
          1.4 +
          scenicTreeBoost +
          (isWaterfront ? 0.45 : 0) +
          (adjHouses >= 2 && adjGarden === 0 ? 0.55 : 0) + // break up house blocks with greenery!
          pGarden * 1.25 -
          densityPenalty * 0.75 +
          (nextRand() - 0.5) * 0.45;
        pushCandidate({
          kind: 'build',
          col,
          row,
          structure: { type: treeType },
          previousType: 'none',
          score,
          reason: treeType === 'willow' ? '水岸植柳' : '巷陌栽桃',
        });
      }

      if (
        pavilionCount < maxPavilions &&
        step >= 14 &&
        (isWaterfront || adjGarden >= 1) &&
        !hasNearbyType(types, col, row, 4, (t) => t === 'pavilion')
      ) {
        pushCandidate({
          kind: 'build',
          col,
          row,
          structure: {
            type: 'pavilion',
            pavilionVariant: nextRand() < 0.5 ? 'square' : 'hexagon',
          },
          previousType: 'none',
          score:
            1.45 +
            pGarden * 1.65 +
            (isWaterfront ? 0.4 : 0) +
            (adjGarden >= 1 ? 0.35 : 0) -
            densityPenalty +
            (nextRand() - 0.5) * 0.35,
          reason: '林泉立亭',
        });
      }

      if (
        bambooCount < maxBamboo &&
        step >= 10 &&
        (adjGarden >= 1 || adjHouses >= 1) &&
        !hasNearbyType(types, col, row, 1, (t) => t === 'bamboo')
      ) {
        pushCandidate({
          kind: 'build',
          col,
          row,
          structure: { type: 'bamboo' },
          previousType: 'none',
          score:
            1.25 +
            pGarden * 1.55 +
            (adjGarden >= 1 ? 0.35 : 0) -
            densityPenalty * 0.8 +
            (nextRand() - 0.5) * 0.4,
          reason: '院隅种竹',
        });
      }

      if (
        rockCount < maxRocks &&
        step >= 14 &&
        (adjGarden >= 1 || isWaterfront) &&
        !hasNearbyType(types, col, row, 2, (t) => t === 'taihuRock')
      ) {
        pushCandidate({
          kind: 'build',
          col,
          row,
          structure: { type: 'taihuRock' },
          previousType: 'none',
          score:
            1.2 +
            pGarden * 1.5 +
            (adjGarden >= 1 ? 0.45 : 0) -
            densityPenalty * 0.8 +
            (nextRand() - 0.5) * 0.4,
          reason: '叠石理景',
        });
      }

      if (
        wallCount < maxWalls &&
        step >= 12 &&
        adjHouses >= 1 &&
        adjHouses <= 3 &&
        !hasNearbyType(types, col, row, 1, (t) => t === 'courtyardWall')
      ) {
        pushCandidate({
          kind: 'build',
          col,
          row,
          structure: {
            type: 'courtyardWall',
            facing: primaryWaterFacing,
            wallWindow: nextRand() < 0.5 ? 'octagon' : 'circle',
          },
          previousType: 'none',
          score:
            1.25 +
            pGarden * 1.15 +
            (adjHouses >= 2 ? 0.45 : 0) -
            densityPenalty * 0.8 +
            (nextRand() - 0.5) * 0.4,
          reason: '漏窗围院',
        });
      }
    }
  }

  if (candidates.length === 0) {
    return {
      nextState: Object.freeze({ ...state, ...progressState, settled, step: step + 1, rngState }),
      decision: null,
    };
  }

  // 3. Sort top candidates and sample via temperature-controlled Softmax, verifying with real canApply()
  if (candidates.length < topLimit) {
    candidates.sort((a, b) => b.score - a.score);
  }
  const pool = candidates.slice(0, 16);
  const temperature = step < 12 ? 0.36 : inspired ? 0.44 : 0.58;
  let chosen: CandidateAction | null = null;
  while (pool.length > 0) {
    const pick = pickSoftmax(pool, temperature, nextRand());
    if (verifyCandidateLegal(world, pick)) {
      chosen = pick;
      break;
    }
    const idxToRemove = pool.indexOf(pick);
    if (idxToRemove >= 0) pool.splice(idxToRemove, 1);
  }
  // Fallback scan through remaining top candidates if all 16 failed
  if (!chosen) {
    for (let i = 16; i < candidates.length; i += 1) {
      const c = candidates[i]!;
      if (verifyCandidateLegal(world, c)) {
        chosen = c;
        break;
      }
    }
  }
  if (!chosen) {
    return {
      nextState: Object.freeze({ ...state, ...progressState, settled, step: step + 1, rngState }),
      decision: null,
    };
  }
  const nextWorld = applyCandidateToWorld(world, chosen);

  if (nextWorld === world) {
    return {
      nextState: Object.freeze({ ...state, ...progressState, settled, step: step + 1, rngState }),
      decision: null,
    };
  }

  const nextStep = step + 1;
  const decision: AutonomyDecision = Object.freeze({
    step: nextStep,
    artisan: getArtisanForStructure(chosen.structure.type),
    kind: chosen.kind,
    col: chosen.col,
    row: chosen.row,
    structure: Object.freeze({ ...chosen.structure }),
    previousType: chosen.previousType,
    score: Number(chosen.score.toFixed(3)),
    reason: chosen.reason,
  });

  // Update cooldown map (pruning expired entries to keep save compact)
  const nextCooldowns: Record<string, number> = {};
  for (const [k, until] of Object.entries(state.cellCooldownUntil)) {
    if (until > nextStep) {
      nextCooldowns[k] = until;
    }
  }
  if (chosen.kind !== 'build') {
    nextCooldowns[`${chosen.col},${chosen.row}`] = nextStep + 65;
  }

  const nextRecent = [...state.recentDecisions, decision].slice(-AUTONOMY_RECENT_DECISIONS_CAP);

  const nextState: AutonomyState = Object.freeze({
    ...state,
    step: nextStep,
    ...progressState,
    settled,
    rngState,
    world: nextWorld,
    cellCooldownUntil: Object.freeze(nextCooldowns),
    lastRenovationStep: chosen.kind !== 'build' ? nextStep : state.lastRenovationStep,
    renovationCount: state.renovationCount + (chosen.kind === 'renovate' ? 1 : 0),
    retireToGardenCount: state.retireToGardenCount + (chosen.kind === 'retireToGarden' ? 1 : 0),
    recentDecisions: Object.freeze(nextRecent),
  });

  return { nextState, decision };
}

export function runAutonomySteps(
  initialState: AutonomyState,
  steps: number,
  context?: AutonomyStepContext | null,
): {
  readonly finalState: AutonomyState;
  readonly decisions: readonly AutonomyDecision[];
} {
  const count = Math.max(0, Math.trunc(steps));
  let curr = initialState;
  const decisions: AutonomyDecision[] = [];
  for (let i = 0; i < count; i += 1) {
    const { nextState, decision } = stepAutonomy(curr, context);
    curr = nextState;
    if (decision) {
      decisions.push(decision);
    }
  }
  return {
    finalState: curr,
    decisions: Object.freeze(decisions),
  };
}
