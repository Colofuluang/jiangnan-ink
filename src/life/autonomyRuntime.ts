import { getChapterLabel, TownChapter } from '../autonomy/chapters';
import * as THREE from 'three';
import { createAutonomyAudio } from '../audio/autonomyAudio';
import {
  AutonomyChronicleEntry,
  buildChronicleHistory,
  createChronicleEntryFromDecision,
  createChapterChronicleEntries,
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
  ResolvedDropCell,
  tickDropFocus,
  tickGroundLure,
} from '../autonomy/intervention';
import { createAutonomyState, runAutonomySteps, stepAutonomy } from '../autonomy/planner';
import {
  AutonomyInteractionController,
  AutonomyInteractionVisualState,
  createAutonomyInteraction,
} from './autonomyInteraction';
import { loadAutonomyState, saveAutonomyState } from '../autonomy/storage';
import {
  ARTISAN_SPECS,
  ArtisanRole,
  AutonomyDecision,
  AutonomyState,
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
  readonly onCommitWorld: (
    world: JiangnanWorld,
    decision: AutonomyDecision,
  ) => void;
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
  openChronicleConfirm: (kind: 'reset' | 'stamp' | null) => void;
  selectChronicleEntry: (index: number) => AutonomyChronicleEntry | null;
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
  return (
    WATERWAY_ARCHETYPES.find((w) => w.id === archetype)?.label ?? '曲水穿镇'
  );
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
  },
): string {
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
        visible: active,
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
      }),
      audioEnabled: autonomyAudio.isEnabled(),
      inspirationActive,
      armedLureKind: interaction?.getArmedLureKind() ?? null,
      activeLureKind: activeLure?.kind ?? null,
      entries: chronicleEntries,
    });
  };

  const syncArtisanVisibilityNow = (): void => {
    const carried = interaction?.getCarryingArtisan() ?? null;
    for (const agent of artisans) {
      artisanPeople.updatePose(agent.slotIndex, {
        x: agent.x,
        y: agent.y,
        z: agent.z,
        yaw: agent.yaw,
        visible: active && agent.role !== carried,
      });
    }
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
    interaction?.cancelTransient();
    interaction?.setArmedLureKind(null);
    scaffoldController.clear();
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
    chronicleEntries = buildChronicleHistory(state);
    if (persistAllowed) {
      saveAutonomyState(state);
    }
    options.onWorldReplaced(state.world, true);
    syncChronicleUI();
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
      }),
      audioEnabled: autonomyAudio.isEnabled(),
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
      onStampToFreeScroll: () => {
        options.onStampToFreeScroll(state.world);
      },
      onShareAutonomyScroll: () => {
        options.onShareAutonomyScroll(state.world);
      },
      onToggleAudio: (nextEnabled) => {
        autonomyAudio.setEnabled(nextEnabled);
        syncChronicleUI();
      },
      onSelectLureKind: (kind) => {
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
    isInteractionBlocked: options.isGlobalShortcutBlocked,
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
    if (!isPageVisible) {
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
      // Clean exit: clear transient scaffold & pending uncommitted task so free scroll is untouched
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
      artisanPeople.rootGroup.visible = true;
      artisanPeople.lanternHaloMesh.visible = true;
      for (const agent of artisans) {
        artisanPeople.updatePose(agent.slotIndex, {
          x: agent.x,
          y: agent.y,
          z: agent.z,
          yaw: agent.yaw,
          visible: true,
        });
      }
    }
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
    activeTask = null;
    scaffoldController.dispose();
    scene.remove(scaffoldController.rootGroup);
    artisanPeople.dispose();
    scene.remove(artisanPeople.rootGroup);
    scene.remove(artisanPeople.lanternHaloMesh);
    autonomyAudio.dispose();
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
    isPointerClaimed: () => interaction?.isPointerClaimed() ?? false,
    cancelTransientInteraction: () => {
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
