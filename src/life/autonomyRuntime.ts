import { getChapterLabel, TownChapter } from '../autonomy/chapters';
import * as THREE from 'three';
import { createAutonomyAudio } from '../audio/autonomyAudio';
import { createSculptAudio } from '../audio/sculptAudio';
import {
  AutonomyChronicleEntry,
  buildChronicleHistory,
  createChronicleEntryFromDecision,
  createChapterChronicleEntries,
  createSculptChronicleEntry,
  prependChronicleEntry,
} from '../autonomy/chronicle';
import {
  advanceDropFocusOnDecision,
  advanceGroundLureOnDecision,
  ArtisanDropFocus,
  buildAutonomyFocusSummary,
  createArtisanDropFocus,
  createGroundLure,
  FocusAutonomySummary,
  getAutonomyFocusStageLabel,
  GROUND_LURE_SPECS,
  GroundLureKind,
  GroundLureState,
  resolveArtisanDropCell,
  ResolvedDropCell,
  tickDropFocus,
  tickGroundLure,
} from '../autonomy/intervention';
import { createAutonomyState, runAutonomySteps, stepAutonomy } from '../autonomy/planner';
import {
  applySculptWorldToAutonomyState,
  hasAnyLandCell,
  SculptBrush,
  SculptCellCoord,
  SculptCellDiff,
  SculptCellPreview,
  SculptStrokeResult,
} from '../autonomy/sculpt';
import {
  canRedoSculpt,
  canUndoSculpt,
  createSculptHistory,
  pushSculptHistory,
  redoSculptHistory,
  SculptHistoryStack,
  undoSculptHistory,
} from '../autonomy/sculptHistory';
import {
  AutonomyInteractionController,
  AutonomyInteractionVisualState,
  createAutonomyInteraction,
} from './autonomyInteraction';
import {
  createSculptInteraction,
  SculptInteractionController,
  SculptVisualState,
} from './sculptInteraction';
import { loadAutonomyState, saveAutonomyState } from '../autonomy/storage';
import {
  ARTISAN_SPECS,
  ArtisanRole,
  AutonomyDecision,
  AutonomyState,
  CustomWaterwayArchetype,
  getWaterwayArchetypeInfo,
  parseAutonomyPreviewParams,
  WATERWAY_ARCHETYPES,
  WaterwayArchetype,
} from '../autonomy/types';
import {
  ArtisanAction,
  ArtisanPersonRole,
  createPeopleBatchRenderer,
  PeopleBatchController,
  ResidentDescriptor,
} from '../models/people';
import {
  createScaffoldBatchRenderer,
  ScaffoldBatchController,
  ScaffoldBatchStats,
  ScaffoldScale,
  ScaffoldSiteDescriptor,
  ScaffoldStage,
} from '../models/scaffolding';
import { STAGE_LAYOUT } from '../scene/layout';
import type { TimeOfDay } from '../style/palette';
import {
  AutonomyChronicleController,
  createAutonomyChronicle,
} from '../ui/autonomyChronicle';
import {
  createSculptToolbar,
  SculptToolbarController,
} from '../ui/sculptToolbar';
import {
  CELL_SIZE,
  getCell,
  GRID_COLS,
  GRID_ROWS,
  gridToWorld,
  JiangnanWorld,
  StructureType,
  worldToGrid,
} from '../world/grid';

export { createAutonomyState, parseAutonomyPreviewParams, runAutonomySteps };

export type ConstructionPhase = 'idle' | 'survey' | 'stake' | 'frame' | 'unveil';

export interface AutonomyRuntimeOptions {
  readonly scene: THREE.Scene;
  readonly container: HTMLElement;
  readonly domElement: HTMLCanvasElement;
  readonly getCamera: () => THREE.PerspectiveCamera | THREE.OrthographicCamera;
  readonly initialTimeOfDay: TimeOfDay;
  readonly persistAllowed: boolean;
  readonly fastMode: boolean;
  readonly previewSearch: string;
  readonly isGlobalShortcutBlocked: () => boolean;
  readonly setCameraOrbitLocked?: (locked: boolean) => void;
  readonly onCommitWorld: (
    world: JiangnanWorld,
    decision: AutonomyDecision,
  ) => void;
  readonly onSculptPreview?: (world: JiangnanWorld) => void;
  readonly onSculptCommit?: (world: JiangnanWorld) => void;
  readonly onSculptCancel?: (world: JiangnanWorld) => void;
  readonly onSculptModeChange?: (sculptMode: boolean) => void;
  readonly onWorldReplaced: (world: JiangnanWorld, reframe: boolean) => void;
  readonly onFlyToCell: (col: number, row: number) => void;
  readonly onStampToFreeScroll: (world: JiangnanWorld) => void;
  readonly onShareAutonomyScroll: (world: JiangnanWorld) => void;
}

export interface AutonomyRuntimeSnapshot {
  readonly active: boolean;
  readonly disposed: boolean;
  readonly fastMode: boolean;
  readonly persistAllowed: boolean;
  readonly seed: number;
  readonly waterway: WaterwayArchetype;
  readonly waterwayLabel: string;
  readonly personality: {
    readonly marketOpera: number;
    readonly secludedGarden: number;
    readonly bridgeWaterway: number;
  };
  readonly step: number;
  readonly chapter: TownChapter;
  readonly chapterLabel: string;
  readonly phase: ConstructionPhase;
  readonly activeArtisan: ArtisanRole | null;
  readonly activeTarget: { readonly col: number; readonly row: number; readonly type: StructureType; readonly kind: AutonomyDecision['kind'] } | null;
  readonly renovationCount: number;
  readonly retireToGardenCount: number;
  readonly commitCount: number;
  readonly hiddenTicksIgnored: number;
  readonly chronicleCount: number;
  readonly latestChronicle: AutonomyChronicleEntry | null;
  readonly scaffoldStats: ScaffoldBatchStats;
  readonly audioEnabled: boolean;
  readonly inspirationActive: boolean;
  readonly focusSessionDecisionCount: number;
  readonly carryingArtisan: ArtisanRole | null;
  readonly armedLureKind: GroundLureKind | null;
  readonly activeLure: GroundLureState | null;
  readonly dropFocus: ArtisanDropFocus | null;
  readonly interactionVisual: AutonomyInteractionVisualState;
  readonly sculptMode: boolean;
  readonly sculptBrush: SculptBrush;
  readonly canUndoSculpt: boolean;
  readonly canRedoSculpt: boolean;
  readonly sculptHistoryDepth: number;
  readonly paused: boolean;
  readonly hasLand: boolean;
  readonly sculptVisual: SculptVisualState;
}

export interface AutonomyRuntimeController {
  getWorld: () => JiangnanWorld;
  getState: () => AutonomyState;
  getSnapshot: () => AutonomyRuntimeSnapshot;
  getChronicleEntries: () => readonly AutonomyChronicleEntry[];
  setActive: (active: boolean) => void;
  setTimeOfDay: (timeOfDay: TimeOfDay) => void;
  setFocusInspiration: (active: boolean, resetSession?: boolean) => void;
  getFocusSessionSummary: (focusMinutes: number) => FocusAutonomySummary;
  getFocusStageLabel: (progress: number) => string;
  isPointerClaimed: () => boolean;
  cancelTransientInteraction: () => void;
  update: (dt: number, elapsed: number, isPageVisible: boolean) => void;
  resetWaterway: (nextWaterway?: WaterwayArchetype, nextSeed?: number) => void;
  /** Deterministic helper for visual inspection / tests (zero localStorage writes in fast/preview mode). */
  advanceSimulation: (seconds: number, isPageVisible?: boolean) => AutonomyRuntimeSnapshot;
  setChronicleCollapsed: (collapsed: boolean) => void;
  openChronicleConfirm: (kind: 'reset' | 'stamp' | 'custom' | null) => void;
  selectChronicleEntry: (index: number) => AutonomyChronicleEntry | null;
  setSculptMode: (enabled: boolean) => void;
  setSculptBrush: (brush: SculptBrush) => void;
  undoSculpt: () => boolean;
  redoSculpt: () => boolean;
  setPaused: (paused: boolean) => void;
  startBlankWaterway: (kind: CustomWaterwayArchetype, nextSeed?: number) => void;
  hoverSculptCellForTest: (col: number, row: number) => SculptCellPreview | null;
  paintSculptStrokeForTest: (
    cells: readonly SculptCellCoord[],
    brushOverride?: SculptBrush,
  ) => SculptStrokeResult;
  beginSculptDragForTest: (
    cells: readonly SculptCellCoord[],
    brushOverride?: SculptBrush,
  ) => number;
  cancelSculptDragForTest: () => boolean;
  pickupArtisanForTest: (role: ArtisanRole) => boolean;
  hoverDropCellForTest: (col: number, row: number) => ResolvedDropCell | null;
  dropArtisanAtCellForTest: (col: number, row: number) => ResolvedDropCell | null;
  placeLureAtCellForTest: (kind: GroundLureKind, col: number, row: number) => ResolvedDropCell;
  clearLure: () => void;
  getArtisanCell: (role: ArtisanRole) => { col: number; row: number } | null;
  dispose: () => void;
}

interface ActiveConstructionTask {
  readonly decision: AutonomyDecision;
  readonly nextState: AutonomyState;
  phase: Exclude<ConstructionPhase, 'idle'>;
  phaseElapsed: number;
  arrived: boolean;
  travelElapsed: number;
  tapAccumulator: number;
  readonly approachX: number;
  readonly approachY: number;
  readonly approachZ: number;
  readonly targetX: number;
  readonly targetZ: number;
}

interface ArtisanAgent {
  readonly role: ArtisanRole;
  readonly slotIndex: number;
  x: number;
  y: number;
  z: number;
  yaw: number;
  walkPhase: number;
  patrolTargetX: number;
  patrolTargetZ: number;
  patrolDwell: number;
}

const ARTISAN_ORDER: readonly ArtisanRole[] = [
  'carpenter',
  'stonemason',
  'gardener',
  'boatman',
];

const WATERWAY_ORDER: readonly WaterwayArchetype[] = WATERWAY_ARCHETYPES.map(
  (item) => item.id,
);

function getWaterwayLabel(archetype: WaterwayArchetype): string {
  return getWaterwayArchetypeInfo(archetype).label;
}

function getScaffoldScaleForType(type: StructureType): ScaffoldScale {
  if (type === 'teahouse') return 'double';
  if (type === 'pagoda') return 'tower';
  return 'single';
}

function getSiteBaseY(world: JiangnanWorld, col: number, row: number): number {
  const cell = getCell(world, col, row);
  if (!cell) return STAGE_LAYOUT.houseTerraceY;
  if (cell.terrain === 'islet') return STAGE_LAYOUT.pagodaIslet.topY;
  if (cell.terrain === 'water') return STAGE_LAYOUT.waterY + 0.08;
  return STAGE_LAYOUT.houseTerraceY;
}

function findApproachPoint(
  world: JiangnanWorld,
  col: number,
  row: number,
): { x: number; y: number; z: number; targetX: number; targetZ: number } {
  const targetWorld = gridToWorld(world, col, row);
  const targetCell = getCell(world, col, row);
  // If building on water (bridge / dock / lotus), stand on nearest adjacent land/islet bank
  if (targetCell && targetCell.terrain === 'water') {
    const offsets: ReadonlyArray<readonly [number, number]> = [
      [0, 1],
      [1, 0],
      [0, -1],
      [-1, 0],
      [1, 1],
      [-1, 1],
      [1, -1],
      [-1, -1],
    ];
    for (const [dc, dr] of offsets) {
      const nc = col + dc;
      const nr = row + dr;
      const neighbor = getCell(world, nc, nr);
      if (neighbor && neighbor.terrain !== 'water') {
        const nw = gridToWorld(world, nc, nr);
        const edgeX = nw.x + (targetWorld.x - nw.x) * 0.34;
        const edgeZ = nw.z + (targetWorld.z - nw.z) * 0.34;
        const y =
          neighbor.terrain === 'islet'
            ? STAGE_LAYOUT.pagodaIslet.topY
            : STAGE_LAYOUT.houseTerraceY;
        return { x: edgeX, y, z: edgeZ, targetX: targetWorld.x, targetZ: targetWorld.z };
      }
    }
  }

  const y =
    targetCell?.terrain === 'islet'
      ? STAGE_LAYOUT.pagodaIslet.topY
      : STAGE_LAYOUT.houseTerraceY;
  return {
    x: targetWorld.x + CELL_SIZE * 0.42,
    y,
    z: targetWorld.z + CELL_SIZE * 0.44,
    targetX: targetWorld.x,
    targetZ: targetWorld.z,
  };
}

function collectBankAnchors(
  world: JiangnanWorld,
): Array<{ x: number; y: number; z: number }> {
  const anchors: Array<{ x: number; y: number; z: number }> = [];
  for (let row = 4; row < GRID_ROWS - 4; row += 2) {
    for (let col = 4; col < GRID_COLS - 4; col += 2) {
      const cell = getCell(world, col, row);
      if (cell && cell.terrain === 'stoneBank') {
        const pos = gridToWorld(world, col, row);
        anchors.push({ x: pos.x, y: STAGE_LAYOUT.houseTerraceY, z: pos.z });
      }
    }
  }
  if (anchors.length === 0) {
    anchors.push({ x: 0, y: STAGE_LAYOUT.houseTerraceY, z: 0 });
  }
  return anchors;
}

function buildStatusLine(
  phase: ConstructionPhase,
  task: ActiveConstructionTask | null,
  extra: {
    carryingArtisan: ArtisanRole | null;
    armedLureKind: GroundLureKind | null;
    activeLure: GroundLureState | null;
    inspirationActive: boolean;
    customNotice: string | null;
    sculptMode: boolean;
    sculptBrush: SculptBrush;
    paused: boolean;
    hasLand: boolean;
  },
): string {
  if (!extra.hasLand) {
    return '澄波待绘 · 请先以「筑岸／塑洲」画出水岸，四匠随即登岸营城';
  }
  if (extra.sculptMode) {
    const brushName =
      extra.sculptBrush === 'water'
        ? '开河（水面）'
        : extra.sculptBrush === 'islet'
          ? '塑洲（孤洲）'
          : '筑岸（青石岸）';
    return `治水中 · 当前「${brushName}」，左键连刷改道（滚轮可缩放，Esc 完成）`;
  }
  if (extra.carryingArtisan) {
    const label = ARTISAN_SPECS[extra.carryingArtisan]?.label ?? '匠人';
    return `已拎起${label} · 点击心仪水岸投放（落水自动归岸，右键/Esc 取消）`;
  }
  if (extra.armedLureKind) {
    const spec = GROUND_LURE_SPECS[extra.armedLureKind];
    return `点地落下「${spec.label}」· ${spec.hint}（右键/Esc 取消）`;
  }
  if (extra.customNotice) {
    return extra.customNotice;
  }
  if (extra.paused) {
    return '营城已暂停 · 四匠静候水畔，随时可治水或点击「继续营城」';
  }
  const inspirePrefix = extra.inspirationActive ? '灵感态 · ' : '';
  const lureSuffix = extra.activeLure
    ? ` · ${GROUND_LURE_SPECS[extra.activeLure.kind].label}生效中`
    : '';
  if (!task || phase === 'idle') {
    return extra.inspirationActive
      ? `灵感态 · 四匠沉静从容相地，偏择雅筑佳构${lureSuffix}`
      : `四匠沿岸漫步相地，点选匠人可轻拎投放${lureSuffix}`;
  }
  const artisanLabel = ARTISAN_SPECS[task.decision.artisan]?.label ?? '匠人';
  if (phase === 'survey') {
    return task.arrived
      ? `${inspirePrefix}${artisanLabel}驻足相地定界 · ${task.decision.reason}${lureSuffix}`
      : `${inspirePrefix}${artisanLabel}正沿水巷赶赴工地 · ${task.decision.reason}${lureSuffix}`;
  }
  if (phase === 'stake') {
    return `${inspirePrefix}${artisanLabel}打下杉木桩、拉绳定基${lureSuffix}`;
  }
  if (phase === 'frame') {
    if (task.decision.kind === 'renovate') {
      return `${inspirePrefix}${artisanLabel}搭竹架拆旧翻新营造中${lureSuffix}`;
    }
    if (task.decision.kind === 'retireToGarden') {
      return `${inspirePrefix}${artisanLabel}退屋还园、整理竹石庭隅中${lureSuffix}`;
    }
    return `${inspirePrefix}${artisanLabel}搭杉木竹架、挥臂营造中${lureSuffix}`;
  }
  return `${inspirePrefix}${artisanLabel}揭架落成，新景渐入画卷`;
}

function normalizeAngleDelta(target: number, current: number): number {
  let d = target - current;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}

/**
 * On-demand real-time Autonomy Mode runtime (Step 37).
 * Strictly advances ONLY while the page is visible using clamped `dt` (zero offline progress).
 */
export function createAutonomyRuntime(
  options: AutonomyRuntimeOptions,
): AutonomyRuntimeController {
  const { scene, container } = options;
  const fastMode = options.fastMode;
  const persistAllowed = options.persistAllowed && !fastMode;

  let timeOfDay: TimeOfDay = options.initialTimeOfDay;
  let active = false;
  let disposed = false;
  let commitCount = 0;
  let hiddenTicksIgnored = 0;
  let idleElapsed = 0;
  let manualAdvance = false;
  let activeTask: ActiveConstructionTask | null = null;
  let resetCounter = 0;
  let activeLure: GroundLureState | null = null;
  let dropFocus: ArtisanDropFocus | null = null;
  let inspirationActive = false;
  let focusSessionDecisions: AutonomyDecision[] = [];
  let customNotice: string | null = null;
  let customNoticeTimer = 0;
  let sculptMode = false;
  let sculptBrush: SculptBrush = 'water';
  let sculptHistory: SculptHistoryStack = createSculptHistory();
  let sculptSeq = 0;
  let paused = false;
  let inSculptDrag = false;

  // Initialize isolated autonomy state
  const previewParams = parseAutonomyPreviewParams(options.previewSearch);
  let state: AutonomyState;
  if (previewParams) {
    const base = createAutonomyState({
      seed: previewParams.seed,
      waterway: previewParams.waterway,
      personalityPreset: previewParams.personalityPreset,
    });
    state =
      previewParams.steps > 0
        ? runAutonomySteps(base, previewParams.steps).finalState
        : base;
  } else if (persistAllowed) {
    state = loadAutonomyState().state;
  } else {
    state = createAutonomyState();
  }

  let chronicleEntries: readonly AutonomyChronicleEntry[] =
    buildChronicleHistory(state);

  // Visual layers owned exclusively by autonomy runtime
  const scaffoldController: ScaffoldBatchController =
    createScaffoldBatchRenderer();
  scaffoldController.rootGroup.visible = false;
  scene.add(scaffoldController.rootGroup);

  const artisanPeople: PeopleBatchController = createPeopleBatchRenderer(
    ARTISAN_ORDER.length,
    timeOfDay,
  );
  artisanPeople.rootGroup.visible = false;
  artisanPeople.lanternHaloMesh.visible = false;
  scene.add(artisanPeople.rootGroup);
  scene.add(artisanPeople.lanternHaloMesh);

  const autonomyAudio = createAutonomyAudio(true);
  const sculptAudio = createSculptAudio(true);

  let hasLand = hasAnyLandCell(state.world);
  let bankAnchors = collectBankAnchors(state.world);
  const artisans: ArtisanAgent[] = ARTISAN_ORDER.map((role, idx) => {
    const anchor = bankAnchors[(idx * 7) % bankAnchors.length]!;
    return {
      role,
      slotIndex: idx,
      x: anchor.x,
      y: anchor.y,
      z: anchor.z,
      yaw: (idx * Math.PI) / 2,
      walkPhase: idx * 1.4,
      patrolTargetX: anchor.x,
      patrolTargetZ: anchor.z,
      patrolDwell: 1.0 + idx * 0.5,
    };
  });

  const seedArtisanDescriptors = (): void => {
    const descriptors: ResidentDescriptor[] = artisans.map((agent, idx) => ({
      id: `autonomy-artisan-${agent.role}`,
      role: agent.role as ArtisanPersonRole,
      seed: 3700 + idx * 97 + (state.seed % 1000),
      pose: {
        x: agent.x,
        y: agent.y,
        z: agent.z,
        yaw: agent.yaw,
        visible: active && hasLand,
        artisanAction: 'idle',
        actionPhase: 0,
      },
    }));
    artisanPeople.setResidents(descriptors);
  };
  seedArtisanDescriptors();

  const buildScaffoldDescriptor = (
    task: ActiveConstructionTask,
    stage: ScaffoldStage,
  ): ScaffoldSiteDescriptor => ({
    id: `autonomy-site-${task.decision.step}`,
    col: task.decision.col,
    row: task.decision.row,
    scale: getScaffoldScaleForType(task.decision.structure.type),
    stage,
    facing: task.decision.structure.facing ?? 'S',
    baseY: getSiteBaseY(state.world, task.decision.col, task.decision.row),
    offsetX: task.decision.structure.offsetX ?? 0,
    offsetZ: task.decision.structure.offsetZ ?? 0,
    seed: state.seed + task.decision.step * 37,
  });

  const showNotice = (text: string, duration = 3.6): void => {
    customNotice = text;
    customNoticeTimer = duration;
  };

  let interaction: AutonomyInteractionController | null = null;
  let sculptInteraction: SculptInteractionController | null = null;
  let sculptToolbar: SculptToolbarController | null = null;

  const syncSculptToolbar = (): void => {
    if (disposed || !sculptToolbar) return;
    sculptToolbar.syncState({
      visible: active && sculptMode,
      timeOfDay,
      brush: sculptBrush,
      canUndo: canUndoSculpt(sculptHistory),
      canRedo: canRedoSculpt(sculptHistory),
    });
  };

  const syncChronicleUI = (): void => {
    if (disposed) return;
    chronicleUI.syncState({
      visible: active,
      timeOfDay,
      waterwayLabel: getWaterwayLabel(state.waterway),
      step: state.step,
      chapterLabel: getChapterLabel(state.chapter),
      statusText: buildStatusLine(activeTask?.phase ?? 'idle', activeTask, {
        carryingArtisan: interaction?.getCarryingArtisan() ?? null,
        armedLureKind: interaction?.getArmedLureKind() ?? null,
        activeLure,
        inspirationActive,
        customNotice,
        sculptMode,
        sculptBrush,
        paused,
        hasLand,
      }),
      audioEnabled: autonomyAudio.isEnabled(),
      paused,
      inspirationActive,
      armedLureKind: interaction?.getArmedLureKind() ?? null,
      activeLureKind: activeLure?.kind ?? null,
      entries: chronicleEntries,
    });
  };

  const syncArtisanVisibilityNow = (): void => {
    const carried = interaction?.getCarryingArtisan() ?? null;
    const showGroup = active && hasLand;
    artisanPeople.rootGroup.visible = showGroup;
    artisanPeople.lanternHaloMesh.visible = showGroup;
    for (const agent of artisans) {
      artisanPeople.updatePose(agent.slotIndex, {
        x: agent.x,
        y: agent.y,
        z: agent.z,
        yaw: agent.yaw,
        visible: showGroup && agent.role !== carried,
      });
    }
  };

  const relocateArtisansForCurrentWorld = (): void => {
    const hadLand = hasLand;
    hasLand = hasAnyLandCell(state.world);
    bankAnchors = collectBankAnchors(state.world);
    if (!hasLand) {
      syncArtisanVisibilityNow();
      return;
    }
    artisans.forEach((agent, idx) => {
      const curGrid = worldToGrid(state.world, agent.x, agent.z);
      const curCell = curGrid ? getCell(state.world, curGrid.col, curGrid.row) : null;
      if (!hadLand || !curCell || curCell.terrain === 'water') {
        const resolved = curGrid
          ? resolveArtisanDropCell(state.world, curGrid.col, curGrid.row)
          : null;
        if (resolved && resolved.terrain !== 'water') {
          const wp = gridToWorld(state.world, resolved.col, resolved.row);
          agent.x = wp.x;
          agent.y = getSiteBaseY(state.world, resolved.col, resolved.row);
          agent.z = wp.z;
          agent.patrolTargetX = wp.x;
          agent.patrolTargetZ = wp.z;
          agent.patrolDwell = 0.8;
        } else {
          const anchor = bankAnchors[(idx * 7) % bankAnchors.length]!;
          agent.x = anchor.x;
          agent.y = anchor.y;
          agent.z = anchor.z;
          agent.patrolTargetX = anchor.x;
          agent.patrolTargetZ = anchor.z;
          agent.patrolDwell = 0.8;
        }
      }
    });
    syncArtisanVisibilityNow();
  };

  const cancelInFlightConstruction = (): void => {
    if (activeTask) {
      activeTask = null;
      idleElapsed = 0;
      scaffoldController.clear();
    }
  };

  const commitSculptedWorld = (
    nextWorld: JiangnanWorld,
    diffs: readonly SculptCellDiff[],
    chronicleMeta?: { readonly brush: SculptBrush; readonly evictedCount: number; readonly terrainChangedCount: number },
  ): void => {
    cancelInFlightConstruction();
    state = applySculptWorldToAutonomyState(state, nextWorld, diffs);
    relocateArtisansForCurrentWorld();
    if (options.onSculptCommit) {
      options.onSculptCommit(state.world);
    } else {
      options.onWorldReplaced(state.world, false);
    }
    if (chronicleMeta && diffs.length > 0) {
      sculptSeq += 1;
      const focus = diffs[Math.floor(diffs.length / 2)]!;
      const entry = createSculptChronicleEntry(
        chronicleMeta.brush,
        chronicleMeta.terrainChangedCount,
        chronicleMeta.evictedCount,
        focus.col,
        focus.row,
        state.step,
        sculptSeq,
      );
      chronicleEntries = prependChronicleEntry(chronicleEntries, entry);
    }
    if (persistAllowed) {
      saveAutonomyState(state);
    }
    syncSculptToolbar();
    syncChronicleUI();
  };

  const setSculptMode = (nextEnabled: boolean): void => {
    if (disposed || sculptMode === nextEnabled) return;
    sculptMode = nextEnabled;
    if (sculptMode) {
      // Mutual exclusion: return carried artisan & disarm ground lure when entering water sculpting
      interaction?.cancelTransient();
      interaction?.setArmedLureKind(null);
    } else {
      inSculptDrag = false;
    }
    sculptInteraction?.setActive(active && sculptMode);
    options.onSculptModeChange?.(sculptMode);
    syncSculptToolbar();
    syncChronicleUI();
  };

  const setSculptBrush = (nextBrush: SculptBrush): void => {
    if (disposed || sculptBrush === nextBrush) return;
    sculptBrush = nextBrush;
    sculptInteraction?.refreshHover();
    syncSculptToolbar();
    syncChronicleUI();
  };

  const undoSculpt = (): boolean => {
    if (disposed || !canUndoSculpt(sculptHistory)) return false;
    sculptInteraction?.cancelActiveStroke();
    const res = undoSculptHistory(state.world, sculptHistory);
    if (!res.applied) return false;
    sculptHistory = res.stack;
    commitSculptedWorld(res.world, res.diffs);
    sculptAudio.playUndo();
    showNotice('已撤销上一笔治水', 2.4);
    syncChronicleUI();
    return true;
  };

  const redoSculpt = (): boolean => {
    if (disposed || !canRedoSculpt(sculptHistory)) return false;
    sculptInteraction?.cancelActiveStroke();
    const res = redoSculptHistory(state.world, sculptHistory);
    if (!res.applied) return false;
    sculptHistory = res.stack;
    commitSculptedWorld(res.world, res.diffs);
    sculptAudio.playCommit(sculptBrush);
    showNotice('已重做治水笔触', 2.4);
    syncChronicleUI();
    return true;
  };

  const setPaused = (nextPaused: boolean): void => {
    if (disposed || paused === nextPaused) return;
    paused = nextPaused;
    syncChronicleUI();
  };

  const resetWaterway = (
    nextWaterway?: WaterwayArchetype,
    nextSeed?: number,
  ): void => {
    if (disposed) return;
    resetCounter += 1;
    const currentIdx = WATERWAY_ORDER.indexOf(state.waterway);
    const chosenWaterway =
      nextWaterway ??
      WATERWAY_ORDER[(currentIdx + 1) % WATERWAY_ORDER.length] ??
      'windingCanal';
    const chosenSeed =
      nextSeed ??
      (((state.seed * 1664525 + 1013904223 + resetCounter * 7919) >>> 0) || 1);

    state = createAutonomyState({
      seed: chosenSeed,
      waterway: chosenWaterway,
    });
    activeTask = null;
    idleElapsed = 0;
    activeLure = null;
    dropFocus = null;
    customNotice = null;
    customNoticeTimer = 0;
    inSculptDrag = false;
    sculptHistory = createSculptHistory();
    sculptInteraction?.cancelActiveStroke();
    interaction?.cancelTransient();
    interaction?.setArmedLureKind(null);
    scaffoldController.clear();
    hasLand = hasAnyLandCell(state.world);
    bankAnchors = collectBankAnchors(state.world);
    artisans.forEach((agent, idx) => {
      const anchor = bankAnchors[(idx * 7) % bankAnchors.length]!;
      agent.x = anchor.x;
      agent.y = anchor.y;
      agent.z = anchor.z;
      agent.patrolTargetX = anchor.x;
      agent.patrolTargetZ = anchor.z;
      agent.patrolDwell = 0.6;
    });
    seedArtisanDescriptors();
    syncArtisanVisibilityNow();
    chronicleEntries = buildChronicleHistory(state);
    if (persistAllowed) {
      saveAutonomyState(state);
    }
    options.onWorldReplaced(state.world, true);
    syncSculptToolbar();
    syncChronicleUI();
  };

  const startBlankWaterway = (
    kind: CustomWaterwayArchetype,
    nextSeed?: number,
  ): void => {
    if (disposed) return;
    resetWaterway(kind, nextSeed);
    sculptBrush = kind === 'blankWater' ? 'stoneBank' : 'water';
    setSculptMode(true);
  };

  const chronicleUI: AutonomyChronicleController = createAutonomyChronicle(
    container,
    {
      visible: false,
      timeOfDay,
      waterwayLabel: getWaterwayLabel(state.waterway),
      step: state.step,
      chapterLabel: getChapterLabel(state.chapter),
      statusText: buildStatusLine('idle', null, {
        carryingArtisan: null,
        armedLureKind: null,
        activeLure: null,
        inspirationActive: false,
        customNotice: null,
        sculptMode: false,
        sculptBrush: 'water',
        paused: false,
        hasLand,
      }),
      audioEnabled: autonomyAudio.isEnabled(),
      paused: false,
      inspirationActive: false,
      armedLureKind: null,
      activeLureKind: null,
      entries: chronicleEntries,
    },
    {
      onSelectEntry: (entry) => {
        options.onFlyToCell(entry.col, entry.row);
      },
      onResetWaterway: () => {
        resetWaterway();
      },
      onStartBlankWaterway: (kind) => {
        startBlankWaterway(kind);
      },
      onTogglePaused: () => {
        setPaused(!paused);
      },
      onStampToFreeScroll: () => {
        options.onStampToFreeScroll(state.world);
      },
      onShareAutonomyScroll: () => {
        options.onShareAutonomyScroll(state.world);
      },
      onToggleAudio: (nextEnabled) => {
        autonomyAudio.setEnabled(nextEnabled);
        sculptAudio.setEnabled(nextEnabled);
        syncChronicleUI();
      },
      onSelectLureKind: (kind) => {
        if (kind !== null && sculptMode) {
          setSculptMode(false);
        }
        interaction?.setArmedLureKind(kind);
        syncChronicleUI();
      },
      onClearLure: () => {
        activeLure = null;
        showNotice('已撤除地面营造引子', 2.4);
        syncChronicleUI();
      },
      isGlobalShortcutBlocked: options.isGlobalShortcutBlocked,
    },
  );

  interaction = createAutonomyInteraction({
    scene,
    domElement: options.domElement,
    getCamera: options.getCamera,
    getWorld: () => state.world,
    getArtisans: () =>
      artisans.map((a) => ({ role: a.role, x: a.x, y: a.y, z: a.z })),
    getActiveLure: () => activeLure,
    isInteractionBlocked: () =>
      options.isGlobalShortcutBlocked() || sculptMode || !hasLand,
    onPickupArtisan: (role) => {
      // Safety guard: if this artisan is mid-construction (not yet unveiled), clear transient scaffold so zero orphans remain.
      if (
        activeTask &&
        activeTask.decision.artisan === role &&
        activeTask.phase !== 'unveil'
      ) {
        activeTask = null;
        idleElapsed = 0;
        scaffoldController.clear();
      }
      customNotice = null;
      syncArtisanVisibilityNow();
      syncChronicleUI();
    },
    onCancelPickup: () => {
      syncArtisanVisibilityNow();
      syncChronicleUI();
    },
    onDropArtisan: (role, target) => {
      const agent = artisans.find((a) => a.role === role);
      if (agent) {
        const wp = gridToWorld(state.world, target.col, target.row);
        const y = getSiteBaseY(state.world, target.col, target.row);
        agent.x = wp.x;
        agent.y = y;
        agent.z = wp.z;
        agent.patrolTargetX = wp.x;
        agent.patrolTargetZ = wp.z;
        agent.patrolDwell = 1.4;
      }
      dropFocus = createArtisanDropFocus(role, target.col, target.row);
      idleElapsed = 99; // prompt next survey promptly around the dropped spot
      autonomyAudio.playWorkTap(role);
      const label = ARTISAN_SPECS[role]?.label ?? '匠人';
      showNotice(
        target.snappedToShore
          ? `${label}已优雅归岸，正于近旁优先相地`
          : `${label}轻落水岸，正于周边优先相地`,
        3.4,
      );
      syncArtisanVisibilityNow();
      syncChronicleUI();
    },
    onPlaceLure: (kind, target) => {
      activeLure = createGroundLure(kind, target.col, target.row, state.step);
      autonomyAudio.playWorkTap('gardener');
      const spec = GROUND_LURE_SPECS[kind];
      showNotice(`已落「${spec.label}」，周边匠人将顺势采纳`, 3.4);
      syncChronicleUI();
    },
    onClearLure: () => {
      activeLure = null;
      showNotice('已撤除地面营造引子', 2.4);
      syncChronicleUI();
    },
    onArmedLureChange: () => {
      syncChronicleUI();
    },
  });

  sculptInteraction = createSculptInteraction({
    scene,
    domElement: options.domElement,
    getCamera: options.getCamera,
    getWorld: () => state.world,
    getBrush: () => sculptBrush,
    isInteractionBlocked: () => options.isGlobalShortcutBlocked() || !active,
    setCameraOrbitLocked: (locked) => {
      options.setCameraOrbitLocked?.(locked);
    },
    onStrokeStart: () => {
      inSculptDrag = true;
    },
    onStrokePreview: (previewWorld) => {
      options.onSculptPreview?.(previewWorld);
    },
    onStrokeCommit: (result, brush) => {
      inSculptDrag = false;
      if (!result.changed) return;
      sculptHistory = pushSculptHistory(sculptHistory, brush, result.diffs);
      sculptAudio.playCommit(brush);
      commitSculptedWorld(result.world, result.diffs, {
        brush,
        evictedCount: result.evictedCells.length,
        terrainChangedCount: result.terrainChangedCount,
      });
    },
    onStrokeCancel: () => {
      inSculptDrag = false;
      options.onSculptCancel?.(state.world);
    },
    onStrokeStepAudio: (brush) => {
      sculptAudio.playStrokeStep(brush);
    },
  });

  sculptToolbar = createSculptToolbar(
    container,
    {
      visible: false,
      timeOfDay,
      brush: sculptBrush,
      canUndo: false,
      canRedo: false,
    },
    {
      onSelectBrush: setSculptBrush,
      onUndo: () => {
        undoSculpt();
      },
      onRedo: () => {
        redoSculpt();
      },
      onExit: () => {
        setSculptMode(false);
      },
      onCancelStrokeOrExit: () => {
        if (sculptInteraction?.cancelActiveStroke()) {
          return;
        }
        setSculptMode(false);
      },
      isGlobalShortcutBlocked: options.isGlobalShortcutBlocked,
    },
  );

  const pickNextPatrolAnchor = (agent: ArtisanAgent, elapsed: number): void => {
    if (bankAnchors.length === 0) return;
    const idx =
      Math.abs(Math.floor(elapsed * 31 + agent.slotIndex * 13 + state.step * 7)) %
      bankAnchors.length;
    const next = bankAnchors[idx]!;
    agent.patrolTargetX = next.x;
    agent.patrolTargetZ = next.z;
    agent.patrolDwell = 1.6 + (agent.slotIndex % 3) * 0.7;
  };

  const updateArtisanPoses = (stepDt: number, elapsed: number): void => {
    const walkSpeed = fastMode ? 14.0 : inspirationActive ? 2.15 : 2.6;
    const carried = interaction?.getCarryingArtisan() ?? null;
    for (const agent of artisans) {
      if (agent.role === carried) {
        artisanPeople.updatePose(agent.slotIndex, {
          x: agent.x,
          y: agent.y,
          z: agent.z,
          yaw: agent.yaw,
          visible: false,
        });
        continue;
      }
      const isActiveBuilder =
        activeTask !== null && activeTask.decision.artisan === agent.role;
      let action: ArtisanAction = 'idle';
      let actionPhase = 0;
      let bobY = 0;
      let legSwing = 0;
      let armSwing = 0;

      if (isActiveBuilder && activeTask) {
        if (activeTask.phase === 'survey' && !activeTask.arrived) {
          const dx = activeTask.approachX - agent.x;
          const dz = activeTask.approachZ - agent.z;
          const dist = Math.hypot(dx, dz);
          activeTask.travelElapsed += stepDt;
          const maxTravel = fastMode ? 0.45 : 4.2;
          if (dist <= 0.45 || activeTask.travelElapsed >= maxTravel) {
            agent.x = activeTask.approachX;
            agent.y = activeTask.approachY;
            agent.z = activeTask.approachZ;
            activeTask.arrived = true;
            activeTask.phaseElapsed = 0;
            syncChronicleUI();
          } else {
            const move = Math.min(dist, walkSpeed * stepDt);
            agent.x += (dx / dist) * move;
            agent.z += (dz / dist) * move;
            agent.y = activeTask.approachY;
            const targetYaw = Math.atan2(dx, dz);
            agent.yaw += normalizeAngleDelta(targetYaw, agent.yaw) * Math.min(1, stepDt * 8);
            agent.walkPhase += stepDt * (fastMode ? 12 : 6.2);
            bobY = Math.abs(Math.sin(agent.walkPhase)) * 0.055;
            legSwing = Math.sin(agent.walkPhase) * 0.48;
            armSwing = -legSwing * 0.55;
          }
        } else {
          // Face the construction target cell
          const faceYaw = Math.atan2(
            activeTask.targetX - agent.x,
            activeTask.targetZ - agent.z,
          );
          agent.yaw += normalizeAngleDelta(faceYaw, agent.yaw) * Math.min(1, stepDt * 9);
          if (activeTask.phase === 'survey' || activeTask.phase === 'stake') {
            action = 'survey';
            actionPhase = (elapsed * 0.42) % 1;
          } else if (activeTask.phase === 'frame') {
            action = 'build';
            actionPhase = (elapsed * (fastMode ? 2.4 : 1.15)) % 1;
          } else {
            action = 'survey';
            actionPhase = (elapsed * 0.35) % 1;
          }
        }
      } else {
        // Gentle idle patrol for the other 3 artisans
        const dx = agent.patrolTargetX - agent.x;
        const dz = agent.patrolTargetZ - agent.z;
        const dist = Math.hypot(dx, dz);
        if (dist > 0.5) {
          const move = Math.min(dist, 1.35 * stepDt);
          agent.x += (dx / dist) * move;
          agent.z += (dz / dist) * move;
          const targetYaw = Math.atan2(dx, dz);
          agent.yaw += normalizeAngleDelta(targetYaw, agent.yaw) * Math.min(1, stepDt * 5);
          agent.walkPhase += stepDt * 4.8;
          bobY = Math.abs(Math.sin(agent.walkPhase)) * 0.04;
          legSwing = Math.sin(agent.walkPhase) * 0.38;
          armSwing = -legSwing * 0.45;
        } else {
          agent.patrolDwell -= stepDt;
          if (agent.patrolDwell <= 0) {
            pickNextPatrolAnchor(agent, elapsed);
          }
        }
      }

      artisanPeople.updatePose(agent.slotIndex, {
        x: agent.x,
        y: agent.y,
        z: agent.z,
        yaw: agent.yaw,
        visible: active,
        bobY,
        leftLegSwing: legSwing,
        rightLegSwing: -legSwing,
        leftArmSwing: armSwing,
        rightArmSwing: -armSwing,
        artisanAction: action,
        actionPhase,
      });
    }
  };

  const stepPhaseMachine = (stepDt: number, elapsed: number): void => {
    const calmScale = !fastMode && inspirationActive ? 1.22 : 1.0;
    const idleDur = (fastMode ? 0.14 : 1.35) * calmScale;
    const surveyDur = (fastMode ? 0.18 : 1.2) * calmScale;
    const stakeDur = (fastMode ? 0.28 : 1.85) * calmScale;
    const frameDur = (fastMode ? 0.52 : 3.4) * calmScale;
    const unveilDur = (fastMode ? 0.28 : 1.75) * calmScale;
    const tapInterval = (fastMode ? 0.24 : 0.92) * calmScale;

    if (customNoticeTimer > 0) {
      customNoticeTimer -= stepDt;
      if (customNoticeTimer <= 0) {
        customNotice = null;
        customNoticeTimer = 0;
        syncChronicleUI();
      }
    }

    const prevLure = activeLure;
    activeLure = tickGroundLure(activeLure, stepDt);
    dropFocus = tickDropFocus(dropFocus, stepDt);
    if (prevLure && !activeLure) {
      syncChronicleUI();
    }

    if (!hasLand || paused || inSculptDrag) {
      if (hasLand) {
        updateArtisanPoses(stepDt, elapsed);
      }
      return;
    }

    if (!activeTask) {
      idleElapsed += stepDt;
      if (idleElapsed >= idleDur) {
        idleElapsed = 0;
        const { nextState, decision } = stepAutonomy(state, {
          dropFocus,
          lure: activeLure,
          inspirationActive,
        });
        if (decision) {
          const approach = findApproachPoint(state.world, decision.col, decision.row);
          activeTask = {
            decision,
            nextState,
            phase: 'survey',
            phaseElapsed: 0,
            arrived: false,
            travelElapsed: 0,
            tapAccumulator: 0,
            approachX: approach.x,
            approachY: approach.y,
            approachZ: approach.z,
            targetX: approach.targetX,
            targetZ: approach.targetZ,
          };
          syncChronicleUI();
        } else {
          const checkpointNeeded = nextState.chapter !== state.chapter || nextState.settled !== state.settled;
          state = nextState;
          if (persistAllowed && checkpointNeeded) saveAutonomyState(state);
          for (const milestone of createChapterChronicleEntries(state)) chronicleEntries = prependChronicleEntry(chronicleEntries, milestone);
          syncChronicleUI();
        }
      }
      updateArtisanPoses(stepDt, elapsed);
      return;
    }

    updateArtisanPoses(stepDt, elapsed);

    if (activeTask.phase === 'survey') {
      if (activeTask.arrived) {
        activeTask.phaseElapsed += stepDt;
        if (activeTask.phaseElapsed >= surveyDur) {
          activeTask.phase = 'stake';
          activeTask.phaseElapsed = 0;
          // Stake stage: zero townBuilder rebuild / zero heightmap bake
          scaffoldController.setSites(state.world, [
            buildScaffoldDescriptor(activeTask, 'stake'),
          ]);
          syncChronicleUI();
        }
      }
      return;
    }

    if (activeTask.phase === 'stake') {
      activeTask.phaseElapsed += stepDt;
      if (activeTask.phaseElapsed >= stakeDur) {
        activeTask.phase = 'frame';
        activeTask.phaseElapsed = 0;
        activeTask.tapAccumulator = 0;
        // Frame stage: zero townBuilder rebuild / zero heightmap bake
        scaffoldController.setSites(state.world, [
          buildScaffoldDescriptor(activeTask, 'frame'),
        ]);
        autonomyAudio.playWorkTap(activeTask.decision.artisan);
        syncChronicleUI();
      }
      return;
    }

    if (activeTask.phase === 'frame') {
      activeTask.phaseElapsed += stepDt;
      activeTask.tapAccumulator += stepDt;
      if (activeTask.tapAccumulator >= tapInterval) {
        activeTask.tapAccumulator -= tapInterval;
        autonomyAudio.playWorkTap(activeTask.decision.artisan);
      }
      if (activeTask.phaseElapsed >= frameDur) {
        // Commit newly built / renovated / retired structure ONCE!
        const committedDecision = activeTask.decision;
        state = activeTask.nextState;
        commitCount += 1;
        activeTask.phase = 'unveil';
        activeTask.phaseElapsed = 0;

        if (inspirationActive) {
          focusSessionDecisions.push(committedDecision);
        }
        const lureAdvance = advanceGroundLureOnDecision(
          activeLure,
          committedDecision,
        );
        activeLure = lureAdvance.next;
        if (lureAdvance.adopted) {
          showNotice('匠人已顺势采纳营造引子，淡墨自然消散', 3.0);
        }
        dropFocus = advanceDropFocusOnDecision(dropFocus, committedDecision);

        options.onCommitWorld(state.world, committedDecision);
        scaffoldController.setSites(state.world, [
          buildScaffoldDescriptor(activeTask, 'unveil'),
        ]);
        autonomyAudio.playUnveil(committedDecision.artisan);

        const newEntry = createChronicleEntryFromDecision(
          committedDecision,
          state.seed,
        );
        chronicleEntries = prependChronicleEntry(chronicleEntries, newEntry);
        for (const milestone of createChapterChronicleEntries(state)) chronicleEntries = prependChronicleEntry(chronicleEntries, milestone);
        if (persistAllowed) {
          saveAutonomyState(state);
        }
        syncChronicleUI();
      }
      return;
    }

    if (activeTask.phase === 'unveil') {
      activeTask.phaseElapsed += stepDt;
      if (activeTask.phaseElapsed >= unveilDur) {
        scaffoldController.clear();
        activeTask = null;
        idleElapsed = 0;
        syncChronicleUI();
      }
    }
  };

  const update = (dt: number, elapsed: number, isPageVisible: boolean): void => {
    if (!active || disposed) {
      return;
    }
    // Hard gate: zero offline progress while hidden
    if (!isPageVisible || document.visibilityState === 'hidden') {
      hiddenTicksIgnored += 1;
      return;
    }
    const clampedDt = Math.min(0.05, Math.max(0, dt));
    if (clampedDt <= 0) {
      return;
    }
    if (manualAdvance || !previewParams || previewParams.steps === 0) stepPhaseMachine(clampedDt, elapsed);
    interaction?.update(clampedDt, elapsed);
  };

  const setActive = (nextActive: boolean): void => {
    if (disposed || active === nextActive) {
      return;
    }
    active = nextActive;
    interaction?.setActive(active);
    if (!active) {
      // Clean exit: clear transient scaffold, sculpt drag & pending uncommitted task so free scroll is untouched
      if (sculptMode) {
        sculptMode = false;
        options.onSculptModeChange?.(false);
      }
      inSculptDrag = false;
      sculptInteraction?.setActive(false);
      activeTask = null;
      idleElapsed = 0;
      customNotice = null;
      customNoticeTimer = 0;
      scaffoldController.clear();
      scaffoldController.rootGroup.visible = false;
      artisanPeople.rootGroup.visible = false;
      artisanPeople.lanternHaloMesh.visible = false;
      for (const agent of artisans) {
        artisanPeople.updatePose(agent.slotIndex, {
          x: agent.x,
          y: agent.y,
          z: agent.z,
          yaw: agent.yaw,
          visible: false,
        });
      }
    } else {
      scaffoldController.rootGroup.visible = true;
      sculptInteraction?.setActive(sculptMode);
      syncArtisanVisibilityNow();
    }
    syncSculptToolbar();
    syncChronicleUI();
  };

  const setFocusInspiration = (
    nextInspired: boolean,
    resetSession = false,
  ): void => {
    if (disposed) return;
    if (resetSession) {
      focusSessionDecisions = [];
    }
    inspirationActive = nextInspired;
    interaction?.setInspirationActive(inspirationActive);
    syncChronicleUI();
  };

  const setTimeOfDay = (nextTime: TimeOfDay): void => {
    if (disposed) return;
    timeOfDay = nextTime;
    artisanPeople.setTimeOfDay(nextTime);
    syncSculptToolbar();
    syncChronicleUI();
  };

  const getSnapshot = (): AutonomyRuntimeSnapshot => ({
    active,
    disposed,
    fastMode,
    persistAllowed,
    seed: state.seed,
    waterway: state.waterway,
    waterwayLabel: getWaterwayLabel(state.waterway),
    personality: {
      marketOpera: state.personality.marketOpera,
      secludedGarden: state.personality.secludedGarden,
      bridgeWaterway: state.personality.bridgeWaterway,
    },
    step: state.step,
    chapter: state.chapter,
    chapterLabel: getChapterLabel(state.chapter),
    phase: activeTask?.phase ?? 'idle',
    activeArtisan: activeTask?.decision.artisan ?? null,
    activeTarget: activeTask
      ? {
          col: activeTask.decision.col,
          row: activeTask.decision.row,
          type: activeTask.decision.structure.type,
          kind: activeTask.decision.kind,
        }
      : null,
    renovationCount: state.renovationCount,
    retireToGardenCount: state.retireToGardenCount,
    commitCount,
    hiddenTicksIgnored,
    chronicleCount: chronicleEntries.length,
    latestChronicle: chronicleEntries[0] ?? null,
    scaffoldStats: scaffoldController.getStats(),
    audioEnabled: autonomyAudio.isEnabled(),
    inspirationActive,
    focusSessionDecisionCount: focusSessionDecisions.length,
    carryingArtisan: interaction?.getCarryingArtisan() ?? null,
    armedLureKind: interaction?.getArmedLureKind() ?? null,
    activeLure,
    dropFocus,
    interactionVisual: interaction?.getVisualState() ?? {
      carryingArtisan: null,
      armedLureKind: null,
      hoveredDrop: null,
      lureVisible: false,
      rippleActive: false,
      inspirationGlowVisible: false,
      disposed: true,
    },
    sculptMode,
    sculptBrush,
    canUndoSculpt: canUndoSculpt(sculptHistory),
    canRedoSculpt: canRedoSculpt(sculptHistory),
    sculptHistoryDepth: sculptHistory.past.length,
    paused,
    hasLand,
    sculptVisual: sculptInteraction?.getVisualState() ?? {
      active: false,
      dragging: false,
      hoveredCell: null,
      willEvict: false,
      ghostVisible: false,
      ghostTint: 'ink',
      strokeCellCount: 0,
      disposed: true,
    },
  });

  const advanceSimulation = (
    seconds: number,
    isPageVisible = true,
  ): AutonomyRuntimeSnapshot => {
    const clampedSec = Math.max(0, Math.min(300, seconds));
    const stepSize = 0.05;
    let remaining = clampedSec;
    let simElapsed = 0;
    manualAdvance = true;
    while (remaining > 1e-6) {
      const dt = Math.min(stepSize, remaining);
      simElapsed += dt;
      update(dt, simElapsed, isPageVisible);
      remaining -= dt;
    }
    manualAdvance = false;
    return getSnapshot();
  };

  const dispose = (): void => {
    if (disposed) {
      return;
    }
    disposed = true;
    active = false;
    sculptMode = false;
    inSculptDrag = false;
    activeTask = null;
    options.setCameraOrbitLocked?.(false);
    scaffoldController.dispose();
    scene.remove(scaffoldController.rootGroup);
    artisanPeople.dispose();
    scene.remove(artisanPeople.rootGroup);
    scene.remove(artisanPeople.lanternHaloMesh);
    autonomyAudio.dispose();
    sculptAudio.dispose();
    sculptInteraction?.dispose();
    sculptToolbar?.dispose();
    interaction?.dispose();
    chronicleUI.dispose();
  };

  return {
    getWorld: () => state.world,
    getState: () => state,
    getSnapshot,
    getChronicleEntries: () => chronicleEntries,
    setActive,
    setTimeOfDay,
    setFocusInspiration,
    getFocusSessionSummary: (focusMinutes: number) =>
      buildAutonomyFocusSummary(focusSessionDecisions, focusMinutes),
    getFocusStageLabel: getAutonomyFocusStageLabel,
    isPointerClaimed: () =>
      sculptMode || (interaction?.isPointerClaimed() ?? false),
    cancelTransientInteraction: () => {
      sculptInteraction?.cancelActiveStroke();
      interaction?.cancelTransient();
    },
    update,
    resetWaterway,
    advanceSimulation,
    setChronicleCollapsed: (c) => chronicleUI.setCollapsed(c),
    openChronicleConfirm: (k) => chronicleUI.openConfirm(k),
    selectChronicleEntry: (idx) => {
      const entry = chronicleEntries[idx] ?? null;
      if (entry) {
        options.onFlyToCell(entry.col, entry.row);
      }
      return entry;
    },
    setSculptMode,
    setSculptBrush,
    undoSculpt,
    redoSculpt,
    setPaused,
    startBlankWaterway,
    hoverSculptCellForTest: (col, row) =>
      sculptInteraction?.hoverCellForTest(col, row) ?? null,
    paintSculptStrokeForTest: (cells, brushOverride) =>
      sculptInteraction!.paintStrokeForTest(cells, brushOverride),
    beginSculptDragForTest: (cells, brushOverride) =>
      sculptInteraction?.beginDragForTest(cells, brushOverride) ?? 0,
    cancelSculptDragForTest: () =>
      sculptInteraction?.cancelActiveStroke() ?? false,
    pickupArtisanForTest: (role) =>
      interaction?.pickupArtisanForTest(role) ?? false,
    hoverDropCellForTest: (col, row) =>
      interaction?.hoverCellForTest(col, row) ?? null,
    dropArtisanAtCellForTest: (col, row) =>
      interaction?.dropArtisanAtCellForTest(col, row) ?? null,
    placeLureAtCellForTest: (kind, col, row) =>
      interaction!.placeLureAtCellForTest(kind, col, row),
    clearLure: () => {
      activeLure = null;
      interaction?.setArmedLureKind(null);
      syncChronicleUI();
    },
    getArtisanCell: (role) => {
      const agent = artisans.find((a) => a.role === role);
      if (!agent) return null;
      return worldToGrid(state.world, agent.x, agent.z);
    },
    dispose,
  };
}
