import { createInkOutline } from './scene/inkOutline';
import { decodeShareHash, encodeShareHash } from './world/share';
import { createShareScroll } from './ui/shareScroll';
import * as THREE from 'three';
import { STAGE_LAYOUT } from './scene/layout';
import './style/base.css';
import {
  createMulberry32,
  DEFAULT_INSCRIPTION,
  fnv1aHash,
  PoemToSceneResult,
} from './ai/localPoemEngine';
import { requestChronicle, requestPoemToScene } from './ai/poemClient';
import { createAmbientAudio } from './audio/ambientAudio';
import { createBuildAudio } from './audio/buildAudio';
import { createSceneryAudio } from './audio/sceneryAudio';
import {
  createFestivalSystem,
  FestivalController,
  FestivalRuntimeStats,
} from './life/festivals';
import { createFocusGrowthController } from './life/focusGrowth';
import { createRiverLanternSystem } from './life/lanterns';
import { createRainSystem } from './life/rain';
import {
  createResidentSystem,
  ResidentSimulationStats,
  ResidentSystemController,
} from './life/residents';
import {
  createSeasonalParticles,
  SeasonalParticlesStats,
} from './life/seasonalParticles';
import { createWatercraftSystem } from './life/watercraft';
import {
  buildShowcaseStaticArtisans,
  buildShowcaseStaticPeople,
  buildSiteContextArtisans,
  buildStressStaticPeople,
  buildTownStaticPeople,
  createPeopleBatchRenderer,
  MAX_RESIDENT_COUNT,
  parsePeopleCountParam,
  parsePeopleParam,
  PeopleBatchController,
  PeopleBatchStats,
} from './models/people';
import type {
  ScaffoldBatchController,
  ScaffoldBatchStats,
} from './models/scaffolding';
import type {
  AutonomyRuntimeController,
  AutonomyRuntimeSnapshot,
} from './life/autonomyRuntime';
import type { GroundLureKind } from './autonomy/intervention';
import type { SculptBrush, SculptCellCoord } from './autonomy/sculpt';
import type { ArtisanRole, CustomWaterwayArchetype } from './autonomy/types';
import { createAtmosphere } from './scene/atmosphere';
import {
  CameraPresetName,
  parseCameraPreset,
} from './scene/cameras';
import { computeBuiltContentBounds } from './scene/cameraFraming';
import { createCameraRig } from './scene/cameraRig';
import { createDiorama } from './scene/diorama';
import { createGrounding } from './scene/grounding';
import { createLighting } from './scene/lighting';
import {
  FestivalId,
  parseFestivalParam,
  resolveActiveFestival,
} from './style/festival';
import {
  parseSeason,
  parseTimeOfDay,
  parseWeather,
  Season,
  TimeOfDay,
  WeatherType,
} from './style/palette';
import {
  BridgeToolVariant,
  BuildBrush,
  BuildToolSelection,
  createBuildToolbar,
  FoliageVariant,
  HouseToolVariant,
} from './ui/buildToolbar';
import { createControlBar, ViewMode } from './ui/controlBar';
import { createFocusBar } from './ui/focusBar';
import { createPoemInscription } from './ui/poemInscription';
import { createLazyModal, type LazyModal } from './ui/lazyModal';
import { createResidentBubble } from './ui/residentBubble';
import type { SceneryAlbumModalController } from './ui/sceneryAlbumModal';
import {
  createSceneryCeremony,
  SceneryCeremonyStateSnapshot,
} from './ui/sceneryCeremony';
import {
  createSceneryDebugOverlay,
  SceneryDebugOverlayController,
} from './ui/sceneryDebugOverlay';
import {
  appendDeferredCeremonies,
  buildPostcardSceneOptions,
  CeremonyQueueItem,
  detectScenes,
  diffSceneryTransitions,
  FocusHintBanner,
  formatFocusHintBanner,
  isSceneryPersistAllowed,
  loadSessionScenery,
  parseSceneryDebugParam,
  pruneExpiredSceneryHotspots,
  registerSceneryHotspots,
  revealNextSceneryHint,
  saveScenerySave,
  SCENERY_CATALOG,
  SceneHit,
  SceneId,
  SceneryHotspotEntry,
  ScenerySaveData,
  shouldDeferSceneryCeremony,
  toWalkHotspotTargets,
} from './scenery';
import { createDefaultTown, createEmptyTown, createShowcaseTown } from './world/blueprints';
import { BuilderHoverSnapshot, MoveStateSnapshot, createBuilderInput } from './world/builderInput';
import {
  generateJiangnanTown,
  nextTownLayout,
  parseTownLayoutParam,
  TownLayoutPreset,
} from './world/generator';
import {
  applyEdit,
  Facing,
  V2_GRID_SIZE,
  gridToWorld,
  JiangnanWorld,
  TerrainType,
  WorldEditAction,
} from './world/grid';
import {
  canRedo,
  canUndo,
  createHistory,
  pushHistory,
  redoHistory,
  undoHistory,
  WorldHistory,
} from './world/history';
import { migrateSceneryAnchors } from './scenery/storage';
import { isWorldPersistAllowed, loadSavedWorld, saveWorld } from './world/storage';
import { createTownBuilder } from './world/townBuilder';

declare global {
  interface Window {
    __JIANGNAN_READY__?: boolean;
    __JIANGNAN_DEBUG__?: {
      getTownStats: () => {
        cols: number;
        rows: number;
        cellSize: number;
        houseCount: number;
        mergedLonghouseCount: number;
        wallCount: number;
        autoWallCount: number;
        bridgeCount: number;
        stairCount: number;
        pagodaCount: number;
        pagodaFromHouseCount: number;
        willowCount: number;
        peachCount: number;
        lotusCount: number;
        awningRouteCount: number;
        hasPaintedBoatRoute: boolean;
        source:
          | 'url-default'
          | 'url-empty'
          | 'url-showcase'
          | 'url-generated'
          | 'storage'
          | 'default';
        recoveredFromError: boolean;
      };
      getRenderingStats: () => ReturnType<ReturnType<typeof createGrounding>['getStats']> & { shadowMapEnabled: boolean; waterOpaque: boolean; haloCount: number; drawCalls: number; geometries: number; textures: number };
      setOutlineEnabled: (enabled: boolean) => void;
      getOutlineStats: () => ReturnType<ReturnType<typeof createInkOutline>['getStats']>;
      getSeason: () => Season;
      setSeason: (next: Season) => void;
      getFestival: () => FestivalId;
      setFestival: (next: FestivalId) => void;
      getSeasonalParticlesStats: () => SeasonalParticlesStats;
      getFestivalStats: () => FestivalRuntimeStats | null;
      getPeopleStats: () => PeopleBatchStats | null;
      getScaffoldStats: () => ScaffoldBatchStats | null;
      verifyScaffoldLifecycle: () => Promise<{
        geometriesBefore: number;
        geometriesPeak: number;
        geometriesAfter: number;
        texturesBefore: number;
        texturesAfter: number;
        disposed: boolean;
        remainingChildren: number;
      }>;
      getSceneryStats: () => {
        hits: readonly SceneHit[];
        uniqueSceneIds: readonly string[];
        foundCount: number;
        foundIds: readonly string[];
        hints: readonly string[];
        source: 'storage' | 'empty' | 'url-reset' | 'url-all';
        recoveredFromError: boolean;
        persistAllowed: boolean;
        debugOverlayActive: boolean;
        detectMs: number;
        ceremony: SceneryCeremonyStateSnapshot;
        deferredCeremonyCount: number;
        activeHotspotCount: number;
        lastFocusHint: FocusHintBanner | null;
        albumOpen: boolean;
      };
      getFocusState: () => {
        active: boolean;
        overlayOpen: boolean;
      };
      openSceneryAlbum: () => void;
      closeSceneryAlbum: () => void;
      openPostcardWithScene: (optionId?: string) => void;
      getResidentSimStats: () => ResidentSimulationStats | null;
      stepResidents: (seconds: number) => ResidentSimulationStats | null;
      openResidentBubbleByRole: (role?: string) => { id: string; role: string; text: string } | null;
      closeResidentBubble: () => void;
      setStaticPeopleCount: (count: number) => PeopleBatchStats | null;
      getOrthoFramingState: () => ReturnType<ReturnType<typeof createCameraRig>['getOrthoFramingState']>;
      getWorldSnapshot: () => JiangnanWorld;
      projectCell: (col: number, row: number) => { x: number; y: number };
      getBuildState: () => {
        pickup: MoveStateSnapshot | null;
        hiddenOwners: number;
        historyDepth: number;
        buildMode: boolean;
        brush: BuildBrush;
        terrainVariant: TerrainType;
        houseVariant: HouseToolVariant;
        bridgeVariant: BridgeToolVariant;
        foliageVariant: FoliageVariant;
        facing: Facing;
        canUndo: boolean;
        canRedo: boolean;
        hovered: BuilderHoverSnapshot | null;
      };
      setBuildTool: (opts: Partial<BuildToolSelection>) => void;
      previewCell: (col: number, row: number) => BuilderHoverSnapshot | null;
      applyCell: (
        col: number,
        row: number,
        forceDemolish?: boolean,
      ) => boolean;
      paintStroke: (cells: ReadonlyArray<{ col: number; row: number }>) => number;
      generateTown: (layout?: TownLayoutPreset, seed?: number | string) => { layout: TownLayoutPreset; label: string; seed: number };
      restoreDefaultTown: () => void;
      clearTown: () => void;
      setCameraView: (
        pos: readonly [number, number, number],
        target: readonly [number, number, number],
        fov?: number,
      ) => void;
      undo: () => boolean;
      redo: () => boolean;
      getAutonomyPreviewStats: () => {
        readonly seed: number;
        readonly waterway: string;
        readonly personality: {
          readonly marketOpera: number;
          readonly secludedGarden: number;
          readonly bridgeWaterway: number;
        };
        readonly step: number;
        readonly renovationCount: number;
        readonly retireToGardenCount: number;
      } | null;
      getScrollMode: () => 'free' | 'autonomy';
      setScrollMode: (mode: 'free' | 'autonomy') => Promise<void>;
      getAutonomyState: () => AutonomyRuntimeSnapshot | null;
      advanceAutonomy: (seconds: number, visible?: boolean) => AutonomyRuntimeSnapshot | null;
      setAutonomyChronicleCollapsed: (collapsed: boolean) => void;
      openAutonomyConfirm: (kind: 'reset' | 'stamp' | null) => void;
      selectAutonomyChronicleEntry: (index: number) => unknown;
      pickupAutonomyArtisan: (role: ArtisanRole) => boolean;
      hoverAutonomyDrop: (col: number, row: number) => unknown;
      dropAutonomyArtisan: (col: number, row: number) => unknown;
      placeAutonomyLure: (kind: GroundLureKind, col: number, row: number) => unknown;
      clearAutonomyLure: () => void;
      getAutonomyArtisanCell: (role: ArtisanRole) => { col: number; row: number } | null;
      getActiveWorldSnapshot: () => JiangnanWorld;
      getFreeHistorySerialized: () => string;
      getOrbitControlsState: () => {
        enabled: boolean;
        enableRotate: boolean;
        enablePan: boolean;
        enableZoom: boolean;
      };
      setAutonomySculptMode: (enabled: boolean) => void;
      setAutonomySculptBrush: (brush: SculptBrush) => void;
      hoverAutonomySculpt: (col: number, row: number) => unknown;
      paintAutonomySculpt: (cells: readonly SculptCellCoord[], brush?: SculptBrush) => unknown;
      beginAutonomySculptDrag: (cells: readonly SculptCellCoord[], brush?: SculptBrush) => number;
      cancelAutonomySculptDrag: () => boolean;
      undoAutonomySculpt: () => boolean;
      redoAutonomySculpt: () => boolean;
      setAutonomyPaused: (paused: boolean) => void;
      startBlankAutonomyWaterway: (kind: CustomWaterwayArchetype, seed?: number) => void;
      verifyAutonomyDispose: () => Promise<{
        geometriesBefore: number;
        geometriesPeak: number;
        geometriesAfter: number;
        texturesBefore: number;
        texturesAfter: number;
        disposed: boolean;
      }>;
    };
  }
}

type TownQueryParam =
  | 'default'
  | 'empty'
  | 'showcase'
  | TownLayoutPreset
  | null;

const FACING_ORDER: readonly Facing[] = ['N', 'E', 'S', 'W'];

function nextFacing(current: Facing): Facing {
  const idx = FACING_ORDER.indexOf(current);
  return FACING_ORDER[(idx + 1) % FACING_ORDER.length] ?? 'E';
}

function parseTownParam(raw: string | null): TownQueryParam {
  if (raw === 'default' || raw === 'empty' || raw === 'showcase') {
    return raw;
  }
  return parseTownLayoutParam(raw);
}

function parseLanternCount(raw: string | null): number {
  if (!raw) {
    return 0;
  }
  const parsed = Number.parseInt(raw, 10);
  if (!Number.isFinite(parsed) || parsed <= 0) {
    return 0;
  }
  return Math.min(24, parsed);
}

function parseFocusProgress(raw: string | null): number | null {
  if (raw === null || raw.trim() === '') {
    return null;
  }
  const parsed = Number.parseFloat(raw);
  if (!Number.isFinite(parsed)) {
    return null;
  }
  return Math.max(0, Math.min(1, parsed));
}

function resolveInitialWorld(
  townParam: TownQueryParam,
  seedParam: string | null,
  persistAllowed: boolean,
): {
  world: JiangnanWorld;
  source:
    | 'url-default'
    | 'url-empty'
    | 'url-showcase'
    | 'url-generated'
    | 'storage'
    | 'default';
  recoveredFromError: boolean;
  migrationPending?: boolean;
  scenerySourceSize?: number;
} {
  // ?town=... only overrides the current debug session and never overwrites localStorage
  if (townParam === 'default') {
    return {
      world: createDefaultTown(),
      source: 'url-default',
      recoveredFromError: false,
    };
  }
  if (townParam === 'empty') {
    return {
      world: createEmptyTown(),
      source: 'url-empty',
      recoveredFromError: false,
    };
  }
  if (townParam === 'showcase') {
    return { world: createShowcaseTown(), source: 'url-showcase', recoveredFromError: false };
  }
  if (
    townParam === 'crossCanal' ||
    townParam === 'ringLakePagoda' ||
    townParam === 'windingTeaGarden'
  ) {
    const generated = generateJiangnanTown(townParam, seedParam ?? 'jiangnan-v3');
    return {
      world: generated.world,
      source: 'url-generated',
      recoveredFromError: false,
    };
  }
  const loaded = loadSavedWorld(persistAllowed);
  return {
    world: loaded.world,
    source: loaded.source,
    recoveredFromError: loaded.recoveredFromError,
    migrationPending: loaded.migrationPending,
    scenerySourceSize: loaded.scenerySourceSize,
  };
}

async function bootstrap(): Promise<void> {
  const container = document.getElementById('app');
  if (!container) {
    throw new Error('Missing #app root element');
  }

  // Even a malformed share opens an isolated fallback, never a visitor's writable save.
  const shareRequested = window.location.hash.startsWith('#scroll');
  const shared = shareRequested ? decodeShareHash(window.location.hash) : null;
  const readOnly = shareRequested;
  const returningFromShare = window.history.state?.jiangnanShareReturn === true;
  if (returningFromShare) window.history.replaceState(null, '', window.location.href);
  const params = new URLSearchParams(shareRequested ? '' : window.location.search);
  const autonomyPreviewRequested = !shareRequested && params.get('mode') === 'autonomy';
  const autonomyFast =
    !shareRequested &&
    (params.get('autonomyFast') === '1' || params.get('autonomyFast') === 'true');
  const rawCamParam = params.get('cam');
  const initialBuildMode =
    !readOnly && !autonomyPreviewRequested && (params.get('build') === '1' || params.get('build') === 'true');
  const camName: CameraPresetName =
    rawCamParam !== null
      ? parseCameraPreset(rawCamParam)
      : initialBuildMode
        ? 'build'
        : autonomyPreviewRequested
          ? 'overview'
          : 'bridge';
  const townParam = parseTownParam(params.get('town'));
  const peopleParam = parsePeopleParam(params.get('people'));
  const scaffoldParam = !shareRequested && params.get('scaffold') === 'static' ? 'static' : null;
  const peopleCountParam = parsePeopleCountParam(params.get('peopleCount'));
  const seedParam = params.get('seed');
  const rawSeasonParam = params.get('season');
  let season: Season = shared?.ok ? shared.ambience.season : parseSeason(rawSeasonParam);
  const rawFestivalParam = params.get('festival');
  let festival: FestivalId = resolveActiveFestival(rawFestivalParam);
  let timeOfDay: TimeOfDay = shared?.ok ? shared.ambience.timeOfDay : parseTimeOfDay(params.get('time'));
  let weather: WeatherType = shared?.ok ? shared.ambience.weather : parseWeather(params.get('weather'));
  let viewMode: ViewMode = camName === 'overview' ? 'overview' : 'bridge';
  let buildMode = initialBuildMode;
  const initialLanterns = parseLanternCount(params.get('lanterns'));
  const focusFast =
    params.get('focusFast') === '1' || params.get('focusFast') === 'true';
  const initialFocusProgress = parseFocusProgress(params.get('focusProgress'));
  const initialPoemQuery = params.get('poem')?.trim() ?? '';
  const openPoemModalInitially = params.get('poemModal') === '1';
  const openPostcardInitially = params.get('postcard') === '1';
  const sceneryDebugEnabled = parseSceneryDebugParam(shareRequested ? '' : window.location.search);
  const sessionPersistAllowed = isWorldPersistAllowed(window.location.search, window.location.hash);
  let autonomyPreviewSummary: {
    readonly seed: number;
    readonly waterway: string;
    readonly personality: {
      readonly marketOpera: number;
      readonly secludedGarden: number;
      readonly bridgeWaterway: number;
    };
    readonly step: number;
    readonly renovationCount: number;
    readonly retireToGardenCount: number;
  } | null = null;
  let initialLoad: {
    world: JiangnanWorld;
    source: 'url-default' | 'url-empty' | 'url-showcase' | 'url-generated' | 'storage' | 'default';
    recoveredFromError: boolean;
    migrationPending?: boolean;
    scenerySourceSize?: number;
  };
  if (autonomyPreviewRequested) {
    // Load free scroll without writing so worldHistory stays isolated; autonomy runtime boots below.
    initialLoad = resolveInitialWorld(townParam, seedParam, false);
  } else if (shareRequested) {
    initialLoad = { world: shared?.ok ? shared.world : createDefaultTown(), source: 'default', recoveredFromError: !shared?.ok, migrationPending: false, scenerySourceSize: undefined };
  } else {
    initialLoad = resolveInitialWorld(townParam, seedParam, sessionPersistAllowed);
  }
  const worldPersistAllowed = sessionPersistAllowed && !initialLoad.migrationPending;
  const scenerySession = loadSessionScenery(shareRequested ? '' : window.location.search, undefined, undefined, undefined, initialLoad.scenerySourceSize);
  const sceneryPersistAllowed = isSceneryPersistAllowed(
    scenerySession.persistAllowed && worldPersistAllowed,
    townParam,
    peopleParam,
    rawSeasonParam,
    rawFestivalParam,
    scaffoldParam,
  );
  let scenerySave: ScenerySaveData = scenerySession.data;
  let activeSceneIds: ReadonlySet<SceneId> = new Set<SceneId>();
  let sceneryBaselineInitialized = false;
  let currentSceneHits: SceneHit[] = [];
  let lastSceneryDetectMs = 0;
  let elapsed = 0;
  let lastHotspotPruneSec = 0;
  let focusModeActive = initialFocusProgress !== null;
  let focusProgressValue = initialFocusProgress ?? 1;
  let focusOverlayOpen = initialFocusProgress !== null && initialFocusProgress >= 1;
  let deferredCeremonies: readonly CeremonyQueueItem[] = [];
  let activeSceneryHotspots: readonly SceneryHotspotEntry[] = [];
  let focusRevealCount = 0;
  let lastFocusHintBanner: FocusHintBanner | null = null;
  const sceneryDebugOverlay: SceneryDebugOverlayController | null =
    sceneryDebugEnabled ? createSceneryDebugOverlay(container) : null;
  const sceneryAudio = createSceneryAudio();
  const sceneryCeremony = createSceneryCeremony(container, timeOfDay, {
    onUnlockPresented: () => {
      sceneryAudio.playChime();
    },
  });

  const scene = new THREE.Scene();

  const renderer = new THREE.WebGLRenderer({
    antialias: true,
    powerPreference: 'high-performance',
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.NoToneMapping;
  renderer.shadowMap.enabled = false;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  container.appendChild(renderer.domElement);

  // Step 7: Data-driven JiangnanWorld + immutable History stack + TownBuilder
  let worldHistory: WorldHistory = createHistory(initialLoad.world);
  let scrollMode: 'free' | 'autonomy' = 'free';
  let modeEpoch = 0;
  let autonomyRuntime: AutonomyRuntimeController | null = null;
  let autonomyRuntimeModPromise: Promise<typeof import('./life/autonomyRuntime')> | null = null;
  const getActiveWorld = (): JiangnanWorld =>
    scrollMode === 'autonomy' && autonomyRuntime
      ? autonomyRuntime.getWorld()
      : worldHistory.present;

  const cameraRig = createCameraRig(
    renderer.domElement,
    initialBuildMode ? 'build' : camName,
    computeBuiltContentBounds(worldHistory.present),
  );
  if (townParam === 'showcase' && rawCamParam === null && !initialBuildMode) {
    cameraRig.setView([65, 58, 76], [-2, 1, -10], 42);
  }
  const { controls } = cameraRig;
  const inkOutline = createInkOutline(renderer, new URLSearchParams(window.location.search).get('outline') !== '0');
  inkOutline.setEnvironment(timeOfDay, season, weather);
  const renderFrame = (): void => inkOutline.render(scene, cameraRig.camera);

  const atmosphere = createAtmosphere(scene, timeOfDay, weather);
  const lighting = createLighting(scene, timeOfDay, weather);
  const diorama = createDiorama(scene, timeOfDay);
  atmosphere.setOrthographic(cameraRig.isOrthographic);
  const watercraft = createWatercraftSystem(scene, timeOfDay);
  const rain = createRainSystem(scene, weather, timeOfDay);
  const seasonalParticles = createSeasonalParticles(scene, season, timeOfDay);
  const lanterns = createRiverLanternSystem(scene, timeOfDay);

  let focusGrowth: ReturnType<typeof createFocusGrowthController> | null = null;
  let residentSystem: ResidentSystemController | null = null;
  let festivalSystem: FestivalController | null = null;

  let grounding: ReturnType<typeof createGrounding> | null = null;
  let inDragStroke = false;
  let strokeBaseWorld: JiangnanWorld | null = null;
  let strokeWorkingWorld: JiangnanWorld | null = null;
  const townBuilder = createTownBuilder(
    scene,
    worldHistory.present,
    timeOfDay,
    (resolved) => {
      if (!inDragStroke) {
        grounding?.requestBake();
        residentSystem?.setWorld(getActiveWorld(), resolved);
      }
      watercraft.setRoutes(resolved.waterRoutes);
      festivalSystem?.setRoutes(resolved.waterRoutes);
      if (focusGrowth) {
        focusGrowth.rebind({
          houses: townBuilder.getHousesController(),
          pagodas: townBuilder.getPagodaControllers(),
          foliage: townBuilder.getFoliageController(),
          bridgeDocks: townBuilder.getGrowthBridgeDocks(),
          props: townBuilder.getGrowthProps(),
          watercraft,
          lanterns,
          onVisualsApplied: () => townBuilder.syncVisibilityAndEffects(),
          onFocusStateApplied: (active, p) => {
            residentSystem?.setFocusState(active, p);
            seasonalParticles.setFocusState(active, p);
            festivalSystem?.setFocusState(active, p);
          },
        });
      }
    },
  );
  watercraft.setRoutes(townBuilder.getResolvedTown().waterRoutes);
  if (season !== 'spring') {
    atmosphere.apply(timeOfDay, weather, season);
    diorama.apply(timeOfDay, season);
    lighting.apply(timeOfDay, weather, season);
    townBuilder.applySeason(season);
  }
  let scaffoldController: ScaffoldBatchController | null = null;
  let initialScaffoldSites: ReadonlyArray<{
    readonly col: number;
    readonly row: number;
    readonly scale: string;
    readonly stage: string;
  }> = [];
  if (scaffoldParam === 'static') {
    const scaffoldMod = await import('./models/scaffolding');
    scaffoldController = scaffoldMod.createScaffoldBatchRenderer();
    const sites =
      townParam === 'showcase'
        ? scaffoldMod.buildShowcaseStaticScaffolds(worldHistory.present)
        : scaffoldMod.buildTownStaticScaffolds(worldHistory.present);
    initialScaffoldSites = sites;
    scaffoldController.setSites(worldHistory.present, sites);
    townBuilder.rootGroup.add(scaffoldController.rootGroup);
  }
  grounding = createGrounding(renderer, townBuilder.rootGroup, watercraft.group);
  grounding.setTimeOfDay(timeOfDay);

  // Step 20: Session-only static Q-version Jiangnan people (?people=static), zero localStorage writes
  let peopleController: PeopleBatchController | null = null;
  const boatDeckLocalOffset = new THREE.Vector3(0, 0.28, 1.38);
  const boatDeckWorldPos = new THREE.Vector3();
  const boatDeckEuler = new THREE.Euler(0, 0, 0, 'YXZ');

  const syncBoatmenToWatercraft = (): void => {
    if (!peopleController) {
      return;
    }
    const list = peopleController.getResidents();
    for (let i = 0; i < list.length; i += 1) {
      const resident = list[i];
      if (!resident || resident.boatSlot === undefined) {
        continue;
      }
      const boatObj = watercraft.group.children[resident.boatSlot];
      if (!boatObj || !boatObj.visible) {
        continue;
      }
      boatObj.updateMatrixWorld();
      boatDeckWorldPos.copy(boatDeckLocalOffset).applyMatrix4(boatObj.matrixWorld);
      boatDeckEuler.setFromQuaternion(boatObj.quaternion, 'YXZ');
      peopleController.updatePose(i, {
        x: boatDeckWorldPos.x,
        y: boatDeckWorldPos.y,
        z: boatDeckWorldPos.z,
        yaw: boatDeckEuler.y + Math.PI,
      });
    }
  };

  const populateStaticPeople = (explicitCount?: number | null): void => {
    if (!peopleController) {
      return;
    }
    const countOverride = explicitCount !== undefined ? explicitCount : peopleCountParam;
    if (countOverride !== null) {
      peopleController.setResidents(
        buildStressStaticPeople(
          worldHistory.present,
          townBuilder.getResolvedTown(),
          countOverride,
          timeOfDay,
        ),
      );
    } else if (townParam === 'showcase') {
      peopleController.setResidents(buildShowcaseStaticPeople(worldHistory.present));
    } else {
      peopleController.setResidents(
        buildTownStaticPeople(
          worldHistory.present,
          townBuilder.getResolvedTown(),
          timeOfDay,
        ),
      );
    }
    syncBoatmenToWatercraft();
  };

  if (peopleParam === 'static' || scaffoldParam === 'static') {
    peopleController = createPeopleBatchRenderer(MAX_RESIDENT_COUNT, timeOfDay);
    scene.add(peopleController.rootGroup);
    scene.add(peopleController.lanternHaloMesh);
    if (scaffoldParam === 'static' && peopleParam !== 'static') {
      if (townParam === 'showcase') {
        peopleController.setResidents([
          ...buildShowcaseStaticArtisans(worldHistory.present),
          ...buildSiteContextArtisans(worldHistory.present, initialScaffoldSites, timeOfDay),
        ]);
      } else {
        peopleController.setResidents([
          ...buildTownStaticPeople(worldHistory.present, townBuilder.getResolvedTown(), timeOfDay),
          ...buildSiteContextArtisans(worldHistory.present, initialScaffoldSites, timeOfDay),
        ]);
        syncBoatmenToWatercraft();
      }
    } else {
      populateStaticPeople();
    }
  } else {
    // Step 21: Live Jiangnan street-life residents (mutually exclusive with ?people=static)
    residentSystem = createResidentSystem(
      worldHistory.present,
      townBuilder.getResolvedTown(),
      timeOfDay,
      weather,
    );
    residentSystem.setBoatGroup(watercraft.group);
    scene.add(residentSystem.rootGroup);
    scene.add(residentSystem.lanternHaloMesh);
  }

  const residentBubble = createResidentBubble(container, timeOfDay);
  const residentRaycaster = new THREE.Raycaster();
  const residentPickNdc = new THREE.Vector2();
  let residentPointerDown: { x: number; y: number } | null = null;

  const projectResidentBubble = (): void => {
    if (!residentBubble.isOpen() || !residentSystem) {
      return;
    }
    const activeId = residentBubble.getActiveResidentId();
    if (!activeId) {
      return;
    }
    const worldPos = residentSystem.getResidentWorldPosition(activeId);
    if (!worldPos) {
      residentBubble.close();
      return;
    }
    worldPos.project(cameraRig.camera);
    const inFront = worldPos.z >= -1 && worldPos.z <= 1;
    const screenX = (worldPos.x * 0.5 + 0.5) * window.innerWidth;
    const screenY = (-worldPos.y * 0.5 + 0.5) * window.innerHeight;
    residentBubble.updateScreenPosition(screenX, screenY, inFront);
  };

  // Step 16: Grouped 5-brush + 21-style selection & procedural placement audio
  const buildSelection: BuildToolSelection = {
    brush: 'house',
    terrainVariant: 'stoneBank',
    houseVariant: 'cottage1F',
    bridgeVariant: 'archBridge',
    foliageVariant: 'willow',
    facing: 'E',
  };
  const buildAudio = createBuildAudio();

  const syncHotspotsToResidents = (
    nextHotspots: readonly SceneryHotspotEntry[],
  ): void => {
    activeSceneryHotspots = nextHotspots;
    residentSystem?.setExternalHotspots(toWalkHotspotTargets(activeSceneryHotspots));
  };

  const flushDeferredCeremoniesIfReady = (): void => {
    if (shouldDeferSceneryCeremony(focusModeActive, focusOverlayOpen)) {
      return;
    }
    if (deferredCeremonies.length === 0) {
      return;
    }
    const pending = deferredCeremonies;
    deferredCeremonies = [];
    sceneryCeremony.enqueue(pending, getActiveWorld());
    sceneryCeremony.updateProjection(
      cameraRig.camera,
      window.innerWidth,
      window.innerHeight,
    );
  };

  const refreshSceneryState = (allowPersist = true): void => {
    const activeWorld = getActiveWorld();
    const t0 = performance.now();
    currentSceneHits = detectScenes(activeWorld, { timeOfDay, weather });
    lastSceneryDetectMs = performance.now() - t0;

    const isInitialBaseline = !sceneryBaselineInitialized;
    const diff = diffSceneryTransitions(
      activeSceneIds,
      currentSceneHits,
      scenerySave,
      new Date().toISOString(),
      {
        isInitialBaseline,
        seedFoundOnBaseline:
          isInitialBaseline && !readOnly && !returningFromShare &&
          scrollMode === 'free' &&
          scenerySession.source !== 'url-reset' &&
          townParam === null,
      },
    );
    activeSceneIds = diff.nextActiveIds;
    sceneryBaselineInitialized = true;

    if (diff.nextSave !== scenerySave && allowPersist && scrollMode === 'free') {
      scenerySave = diff.nextSave;
      if (sceneryPersistAllowed) {
        saveScenerySave(scenerySave);
      }
    }

    // Prune hotspots whose scene was demolished/lost or expired, then register newly formed scenes
    const keptHotspots = activeSceneryHotspots.filter(
      (entry) =>
        entry.expiresAtSec > elapsed && activeSceneIds.has(entry.sceneId),
    );
    const hotspotsChangedByPrune = keptHotspots.length !== activeSceneryHotspots.length;
    if (diff.ceremonyEvents.length > 0) {
      const nextHotspots = registerSceneryHotspots(
        keptHotspots,
        diff.ceremonyEvents,
        elapsed,
      );
      syncHotspotsToResidents(nextHotspots);

      if (shouldDeferSceneryCeremony(focusModeActive, focusOverlayOpen)) {
        deferredCeremonies = appendDeferredCeremonies(
          deferredCeremonies,
          diff.ceremonyEvents,
        );
      } else {
        sceneryCeremony.enqueue(diff.ceremonyEvents, activeWorld);
        sceneryCeremony.updateProjection(
          cameraRig.camera,
          window.innerWidth,
          window.innerHeight,
        );
      }
    } else if (hotspotsChangedByPrune) {
      syncHotspotsToResidents(keptHotspots);
    }

    sceneryDebugOverlay?.setHits(
      activeWorld,
      currentSceneHits,
      scenerySave,
      lastSceneryDetectMs,
    );
    sceneryAlbumModal?.get()?.refresh();
    if (controlBarRef) {
      syncControlBar();
    }
  };

  const applyHistoryState = (
    nextHistory: WorldHistory,
    persist: boolean,
    highlightCell?: { col: number; row: number },
  ): void => {
    if (readOnly) return;
    worldHistory = nextHistory;
    townBuilder.rebuild(worldHistory.present, highlightCell);
    refreshSceneryState();
    if (persist && worldPersistAllowed) {
      saveWorld(worldHistory.present);
    }
  };

  if (
    initialLanterns > 0 &&
    initialFocusProgress === null &&
    !initialPoemQuery
  ) {
    lanterns.seedInitialLanterns(initialLanterns);
  }

  // Step 4: Procedural Web Audio ambient synthesizer + Focus-driven town growth
  const ambientAudio = createAmbientAudio(weather);
  focusGrowth = createFocusGrowthController({
    houses: townBuilder.getHousesController(),
    pagodas: townBuilder.getPagodaControllers(),
    foliage: townBuilder.getFoliageController(),
    bridgeDocks: townBuilder.getGrowthBridgeDocks(),
    props: townBuilder.getGrowthProps(),
    watercraft,
    lanterns,
    onVisualsApplied: () => townBuilder.syncVisibilityAndEffects(),
    onFocusStateApplied: (active, p) => {
      residentSystem?.setFocusState(active, p);
      seasonalParticles.setFocusState(active, p);
      festivalSystem?.setFocusState(active, p);
    },
  });

  // Step 5: Top-right vertical Xuan-paper poem inscription + cinnabar seal
  const poemInscription = createPoemInscription(
    container,
    timeOfDay,
    DEFAULT_INSCRIPTION,
  );

  const transitionToPreset = (presetName: CameraPresetName, duration = 1): void => {
    cameraRig.setPreset(
      presetName,
      duration,
      computeBuiltContentBounds(getActiveWorld()),
    );
    atmosphere.setOrthographic(cameraRig.isOrthographic);
  };

  let controlBarRef: ReturnType<typeof createControlBar> | null = null;
  let sceneryAlbumModal: LazyModal<SceneryAlbumModalController> | null = null;

  const syncControlBar = (): void => {
    controlBarRef?.syncState({
      timeOfDay,
      weather,
      season,
      viewMode,
      buildMode,
      autonomyMode: scrollMode === 'autonomy',
      sculptMode:
        scrollMode === 'autonomy' &&
        (autonomyRuntime?.getSnapshot().sculptMode ?? false),
      readOnly,
      lanternCount: lanterns.getCount(),
      sceneryFoundCount: Object.keys(scenerySave.found).length,
      sceneryTotalCount: SCENERY_CATALOG.length,
    });
  };

  festivalSystem = createFestivalSystem({
    scene,
    lanterns,
    onLanternWarmBoostChange: (boost) => {
      townBuilder.setFestivalWarmth(boost);
    },
    onLanternCountChanged: () => {
      syncControlBar();
    },
    initialFestival: festival,
    initialTime: timeOfDay,
  });
  festivalSystem.setRoutes(townBuilder.getResolvedTown().waterRoutes);

  const syncBuildToolbar = (): void => {
    buildToolbar.syncState({
      ...buildSelection,
      facing: builderInput.getMoveState()?.facing ?? buildSelection.facing,
      visible: buildMode,
      carrying: builderInput.getMoveState() !== null,
      timeOfDay,
      canUndo: canUndo(worldHistory),
      canRedo: canRedo(worldHistory),
    });
  };

  const applyEnvironment = (): void => {
    inkOutline.setEnvironment(timeOfDay, season, weather);
    atmosphere.apply(timeOfDay, weather, season);
    diorama.apply(timeOfDay, season);
    lighting.apply(timeOfDay, weather, season);
    townBuilder.applyTimeOfDay(timeOfDay);
    townBuilder.applyWeather(weather);
    townBuilder.applySeason(season);
    grounding?.setTimeOfDay(timeOfDay);
    watercraft.setTimeOfDay(timeOfDay);
    peopleController?.setTimeOfDay(timeOfDay);
    residentSystem?.setEnvironment(timeOfDay, weather);
    residentBubble.setTheme(timeOfDay);
    rain.setState(weather, timeOfDay);
    seasonalParticles.setState(season, timeOfDay);
    lanterns.setTimeOfDay(timeOfDay);
    festivalSystem?.setTimeOfDay(timeOfDay);
    ambientAudio.setWeather(weather);
    shareScroll.setTheme(timeOfDay);
    focusBar.setTheme(timeOfDay);
    poemInscription.setTheme(timeOfDay);
    poemModal.get()?.setTheme(timeOfDay);
    postcardModal.get()?.setTheme(timeOfDay);
    sceneryCeremony.setTheme(timeOfDay);
    sceneryAlbumModal?.get()?.setTheme(timeOfDay);
    autonomyRuntime?.setTimeOfDay(timeOfDay);
    builderInput.setTheme(timeOfDay);
    refreshSceneryState();
    syncBuildToolbar();
    syncControlBar();
  };

  /**
   * Applies AI / local poem-to-scene mood JSON combined with deterministic FNV-1a / Mulberry32
   * seed to smoothly drive timeOfDay, weather, lanterns, peachBlossom, mistDensity, and inscription.
   */
  const applyPoemScene = (
    poemResult: PoemToSceneResult,
    seedText: string,
    immediate = false,
  ): void => {
    const seed = fnv1aHash(
      `${seedText}|${poemResult.title}|${poemResult.seal}`,
    );
    const rng = createMulberry32(seed);

    timeOfDay = poemResult.timeOfDay;
    weather = poemResult.weather;

    const seededMist = THREE.MathUtils.clamp(
      poemResult.mistDensity + (rng() - 0.5) * 0.06,
      0,
      1,
    );
    const seededPeach = THREE.MathUtils.clamp(
      poemResult.peachBlossom + (rng() - 0.5) * 0.08,
      0,
      1,
    );

    if (poemResult.lanterns) {
      const targetLanterns = 5 + Math.floor(rng() * 4);
      if (lanterns.getCount() < targetLanterns) {
        lanterns.seedInitialLanterns(targetLanterns - lanterns.getCount());
      }
    } else {
      lanterns.clearLanterns();
    }

    atmosphere.setMistDensity(seededMist, immediate);
    townBuilder.setPeachBlossom(seededPeach, immediate);
    poemInscription.setContent({
      title: poemResult.title,
      poemLines: poemResult.poemLines,
      seal: poemResult.seal,
    });
    if (window.innerWidth > 640) {
      poemInscription.setCollapsed(false);
    }
    applyEnvironment();
  };

  const beforeModalOpen = (): void => {
    shareScroll.dismissNotice();
    residentBubble.close();
    builderInput.cancelPickup();
    builderInput.hidePreview();
    autonomyRuntime?.cancelTransientInteraction();
  };
  const onModalLoadError = (): void => {
    shareScroll.notice('画笺暂未载入，请检查连接后再试');
  };

  const poemModal = createLazyModal({
    beforeOpen: beforeModalOpen,
    isBlocked: () => isAnyModalOpen(),
    onError: onModalLoadError,
    load: async () => {
      const { createPoemModal } = await import('./ui/poemModal');
      return () => createPoemModal(container, timeOfDay, {
        onSubmitPoem: async (text) => {
          const { result, source } = await requestPoemToScene(text);
          applyPoemScene(result, text, false);
          return {
            statusMessage:
              source === 'ai'
                ? `已依诗意「${result.title}」重绘水乡`
                : `已以本地意境「${result.title}」入画`,
          };
        },
      });
    },
  });

  const postcardModal = createLazyModal({
    beforeOpen: beforeModalOpen,
    isBlocked: () => isAnyModalOpen(),
    onError: onModalLoadError,
    load: async () => {
      const { createPostcardModal } = await import('./ui/postcardModal');
      return () => createPostcardModal(container, timeOfDay, {
        onCaptureSnapshot: () => {
          // Hide build ghost before capturing clean postcard frame
          builderInput.cancelPickup();
          builderInput.hidePreview();
          controls.update();
          cameraRig.clamp();
          renderFrame();
          return {
            sourceCanvas: renderer.domElement,
            inscription: poemInscription.getContent(),
            timeOfDay,
            weather,
            season,
            festival,
          };
        },
        getSceneOptions: () =>
          buildPostcardSceneOptions(
            poemInscription.getContent(),
            currentSceneHits,
            scenerySave,
          ),
      });
    },
  });

  sceneryAlbumModal = createLazyModal({
    beforeOpen: beforeModalOpen,
    isBlocked: () => isAnyModalOpen(),
    onError: onModalLoadError,
    load: async () => {
      const { createSceneryAlbumModal } = await import('./ui/sceneryAlbumModal');
      return () => createSceneryAlbumModal(container, timeOfDay, {
        getAlbumData: () => ({
          save: scenerySave,
          activeHits: currentSceneHits,
        }),
        onGoToAnchor: (_sceneId, anchor) => {
          residentBubble.close();
          builderInput.cancelPickup();
          builderInput.hidePreview();
          if (buildMode) {
            buildMode = false;
            builderInput.setEnabled(false);
            syncBuildToolbar();
          }
          viewMode = 'overview';
          const wp = gridToWorld(worldHistory.present, anchor[0], anchor[1]);
          cameraRig.flyToWorldPoint(wp.x, 1.8, wp.z, 6, 0.95);
          atmosphere.setOrthographic(true);
          syncControlBar();
        },
      });
    },
  });

  const isBuildInteractionBlocked = (): boolean => readOnly || isAnyModalOpen() || focusOverlayOpen;
  const isAnyModalOpen = (): boolean =>
    poemModal.isOpen() ||
    postcardModal.isOpen() ||
    (sceneryAlbumModal?.isOpen() ?? false) || shareScroll.isConfirming();

  let modalComposing = false;
  const onModalCompositionStart = (): void => { modalComposing = true; };
  const onModalCompositionEnd = (): void => { modalComposing = false; };
  const onModalLoadingKeyDown = (event: KeyboardEvent): void => {
    if (!poemModal.isLoading() && !postcardModal.isLoading() && !sceneryAlbumModal?.isLoading()) return;
    if (modalComposing || event.isComposing || event.repeat) return;
    if (event.code === 'Escape') {
      poemModal.close();
      postcardModal.close();
      sceneryAlbumModal?.close();
      event.preventDefault();
      event.stopImmediatePropagation();
    } else if (event.code === 'Space') {
      event.preventDefault();
    }
  };
  window.addEventListener('compositionstart', onModalCompositionStart);
  window.addEventListener('compositionend', onModalCompositionEnd);
  window.addEventListener('keydown', onModalLoadingKeyDown, true);

  const playSoundForAction = (action: WorldEditAction): void => {
    if (action.kind === 'clearStructure') {
      buildAudio.playRemove();
      return;
    }
    if (action.kind === 'setTerrain') {
      buildAudio.playPlace(action.terrain === 'water' ? 'water' : 'stone');
      return;
    }
    const st = action.structure.type;
    if (st === 'willow' || st === 'peach' || st === 'lotus' || st === 'bamboo') {
      buildAudio.playPlace('foliage');
    } else if (
      st === 'archBridge' ||
      st === 'zigzagBridge' ||
      st === 'flatBridge' ||
      st === 'paifang' ||
      st === 'taihuRock' ||
      st === 'stoneLantern'
    ) {
      buildAudio.playPlace('stone');
    } else {
      buildAudio.playPlace('wood');
    }
  };

  const handleApplyBuildAction = (
    action: WorldEditAction,
    cell: { col: number; row: number },
  ): void => {
    if (readOnly || scrollMode === 'autonomy') return;
    const nextWorld = applyEdit(worldHistory.present, action);
    if (nextWorld === worldHistory.present) {
      return;
    }
    const nextHist = pushHistory(worldHistory, nextWorld);
    applyHistoryState(
      nextHist,
      true,
      action.kind === 'clearStructure' ? undefined : cell,
    );
    playSoundForAction(action);
    syncBuildToolbar();
  };

  const handleStrokeStart = (): void => {
    if (readOnly || scrollMode === 'autonomy') return;
    inDragStroke = true;
    strokeBaseWorld = worldHistory.present;
    strokeWorkingWorld = worldHistory.present;
  };

  const handleStrokePaint = (
    action: WorldEditAction,
    cell: { col: number; row: number },
  ): void => {
    if (readOnly || scrollMode === 'autonomy') return;
    const current = strokeWorkingWorld ?? worldHistory.present;
    const nextWorld = applyEdit(current, action);
    if (nextWorld === current) {
      return;
    }
    strokeWorkingWorld = nextWorld;
    townBuilder.rebuild(nextWorld, cell);
    playSoundForAction(action);
  };

  const handleStrokeEnd = (): void => {
    const base = strokeBaseWorld;
    const finalWorld = strokeWorkingWorld;
    inDragStroke = false;
    strokeBaseWorld = null;
    strokeWorkingWorld = null;
    if (base && finalWorld && finalWorld !== base) {
      worldHistory = pushHistory(worldHistory, finalWorld);
      refreshSceneryState();
      if (worldPersistAllowed) {
        saveWorld(worldHistory.present);
      }
      grounding?.requestBake();
      syncBuildToolbar();
    }
  };

  let currentGeneratedLayout: TownLayoutPreset | null =
    parseTownLayoutParam(params.get('town'));
  let generatedTownCounter = 0;

  const replaceWholeTown = (nextWorld: JiangnanWorld, notice?: string): void => {
    if (readOnly || scrollMode === 'autonomy') return;
    builderInput.cancelPickup();
    deferredCeremonies = [];
    syncHotspotsToResidents([]);
    sceneryCeremony.clearQueue();
    const nextHist = pushHistory(worldHistory, nextWorld);
    applyHistoryState(nextHist, true);
    cameraRig.reframeOrtho(computeBuiltContentBounds(nextWorld), 0.75);
    buildAudio.playPlace('stone');
    syncBuildToolbar();
    builderInput.refreshPreview();
    if (notice) {
      buildToolbar.showNotice(notice);
    }
  };

  const handleGenerateTown = (
    explicitLayout?: TownLayoutPreset,
    explicitSeed?: number | string,
  ): { layout: TownLayoutPreset; label: string; seed: number } => {
    const targetLayout = explicitLayout ?? nextTownLayout(currentGeneratedLayout);
    currentGeneratedLayout = targetLayout;
    generatedTownCounter += 1;
    const seedInput =
      explicitSeed !== undefined
        ? explicitSeed
        : `${targetLayout}#${generatedTownCounter}`;
    const generated = generateJiangnanTown(targetLayout, seedInput);
    replaceWholeTown(
      generated.world,
      `已另起「${generated.layout.label}」· 可撤销`,
    );
    return {
      layout: generated.layout.id,
      label: generated.layout.label,
      seed: generated.seed,
    };
  };

  const handleRestoreDefaultTown = (): void => {
    currentGeneratedLayout = null;
    replaceWholeTown(createDefaultTown(), '已恢复默认江南大画卷 · 可撤销');
  };

  const handleClearTown = (): void => {
    currentGeneratedLayout = null;
    replaceWholeTown(createEmptyTown(), '已清空画布为烟波水岸 · 可撤销');
  };

  const handleUndo = (): boolean => {
    if (readOnly || scrollMode === 'autonomy') return false;
    builderInput.cancelPickup();
    if (!canUndo(worldHistory)) {
      return false;
    }
    applyHistoryState(undoHistory(worldHistory), true);
    buildAudio.playRemove();
    syncBuildToolbar();
    builderInput.refreshPreview();
    return true;
  };

  const handleRedo = (): boolean => {
    if (readOnly || scrollMode === 'autonomy') return false;
    builderInput.cancelPickup();
    if (!canRedo(worldHistory)) {
      return false;
    }
    applyHistoryState(redoHistory(worldHistory), true);
    buildAudio.playPlace('wood');
    syncBuildToolbar();
    builderInput.refreshPreview();
    return true;
  };

  const setBuildMode = (nextMode: boolean, animate = true): void => {
    if (readOnly || (nextMode && scrollMode === 'autonomy')) return;
    if (nextMode === buildMode) {
      return;
    }
    buildMode = nextMode;
    if (buildMode) {
      residentBubble.close();
    }
    builderInput.setEnabled(buildMode);
    if (animate) {
      transitionToPreset(buildMode ? 'build' : viewMode, 0.9);
    }
    syncBuildToolbar();
    syncControlBar();
  };

  const builderInput = createBuilderInput({
    scene,
    getCamera: () => cameraRig.camera,
    domElement: renderer.domElement,
    overlayContainer: container,
    getWorld: () => strokeWorkingWorld ?? worldHistory.present,
    getSelection: () => buildSelection,
    isInteractionBlocked: isBuildInteractionBlocked,
    setCameraOrbitEnabled: (orbitEnabled) => {
      controls.enabled = orbitEnabled;
    },
    onApplyAction: handleApplyBuildAction,
    onPickupHidden: (cells) => townBuilder.setPickupHidden(cells),
    onPickupChange: () => syncBuildToolbar(),
    onMoveCommit: (world, cell, structure) => {
      buildSelection.facing = structure.facing ?? buildSelection.facing;
      applyHistoryState(pushHistory(worldHistory, world), true, cell);
      playSoundForAction({ kind: 'placeStructure', col: cell.col, row: cell.row, structure });
      syncBuildToolbar();
    },
    onStrokeStart: handleStrokeStart,
    onStrokePaint: handleStrokePaint,
    onStrokeEnd: handleStrokeEnd,
  });
  builderInput.setTheme(timeOfDay);
  builderInput.setEnabled(buildMode);

  const buildToolbar = createBuildToolbar(
    container,
    {
      ...buildSelection,
      visible: buildMode,
      carrying: builderInput.getMoveState() !== null,
      timeOfDay,
      canUndo: canUndo(worldHistory),
      canRedo: canRedo(worldHistory),
    },
    {
      onSelectBrush: (brush) => {
        builderInput.cancelPickup();
        buildSelection.brush = brush;
        syncBuildToolbar();
        builderInput.refreshPreview();
      },
      onSelectTerrainVariant: (variant) => {
        builderInput.cancelPickup();
        buildSelection.terrainVariant = variant;
        syncBuildToolbar();
        builderInput.refreshPreview();
      },
      onSelectHouseVariant: (variant) => {
        builderInput.cancelPickup();
        buildSelection.houseVariant = variant;
        syncBuildToolbar();
        builderInput.refreshPreview();
      },
      onSelectBridgeVariant: (variant) => {
        builderInput.cancelPickup();
        buildSelection.bridgeVariant = variant;
        syncBuildToolbar();
        builderInput.refreshPreview();
      },
      onSelectFoliageVariant: (variant) => {
        builderInput.cancelPickup();
        buildSelection.foliageVariant = variant;
        syncBuildToolbar();
        builderInput.refreshPreview();
      },
      onRotate: () => {
        if (builderInput.rotatePickup() || buildSelection.brush === 'move') return;
        buildSelection.facing = nextFacing(buildSelection.facing);
        syncBuildToolbar();
        builderInput.refreshPreview();
      },
      onUndo: () => {
        handleUndo();
      },
      onRedo: () => {
        handleRedo();
      },
      onGenerateTown: () => {
        handleGenerateTown();
      },
      onRestoreDefaultTown: () => {
        handleRestoreDefaultTown();
      },
      onClearTown: () => {
        handleClearTown();
      },
      onCancelPickup: () => builderInput.cancelPickup(),
      onBeforeTownAction: () => { builderInput.cancelPickup(); },
      onExitBuildMode: () => {
        setBuildMode(false, true);
      },
      isGlobalShortcutBlocked: isBuildInteractionBlocked,
    },
  );

  const handleCanvasPointerDown = (e: PointerEvent): void => {
    if (e.button !== 0) {
      residentPointerDown = null;
      return;
    }
    residentPointerDown = { x: e.clientX, y: e.clientY };
  };

  const handleCanvasPointerUp = (e: PointerEvent): void => {
    if (e.button !== 0 || !residentPointerDown) {
      residentPointerDown = null;
      return;
    }
    const moveDist = Math.hypot(
      e.clientX - residentPointerDown.x,
      e.clientY - residentPointerDown.y,
    );
    residentPointerDown = null;
    if (moveDist > 5) {
      return;
    }
    if (buildMode || isAnyModalOpen() || focusOverlayOpen) {
      residentBubble.close();
      return;
    }
    if (scrollMode === 'autonomy' && autonomyRuntime?.isPointerClaimed()) {
      residentBubble.close();
      return;
    }
    // Clicking blank space closes an open bubble and blocks click-through re-picking
    if (residentBubble.isOpen()) {
      residentBubble.close();
      return;
    }
    if (!residentSystem) {
      return;
    }
    const rect = renderer.domElement.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) {
      return;
    }
    residentPickNdc.set(
      ((e.clientX - rect.left) / rect.width) * 2 - 1,
      -((e.clientY - rect.top) / rect.height) * 2 + 1,
    );
    residentRaycaster.setFromCamera(residentPickNdc, cameraRig.camera);
    const picked = residentSystem.pickResident(residentRaycaster);
    if (picked) {
      residentBubble.show(picked, { timeOfDay, weather });
      projectResidentBubble();
    }
  };

  renderer.domElement.addEventListener('pointerdown', handleCanvasPointerDown);
  renderer.domElement.addEventListener('pointerup', handleCanvasPointerUp);

  // Expose town & build metrics + deterministic helpers for automated verification
  window.__JIANGNAN_DEBUG__ = {
    getAutonomyPreviewStats: () => autonomyPreviewSummary,
    setOutlineEnabled: (enabled) => { inkOutline.setEnabled(enabled); renderFrame(); },
    getOutlineStats: inkOutline.getStats,
    getRenderingStats: () => ({
      ...grounding!.getStats(),
      shadowMapEnabled: renderer.shadowMap.enabled,
      waterOpaque: townBuilder.isWaterOpaque(),
      haloCount:
        townBuilder.getHaloCount() +
        (residentSystem
          ? residentSystem.getStats().lanternHaloCount
          : peopleController
            ? peopleController.getLanternHaloCount()
            : 0),
      drawCalls: renderer.info.render.calls,
      geometries: renderer.info.memory.geometries,
      textures: renderer.info.memory.textures,
    }),
    getSeason: () => season,
    setSeason: (next: Season) => {
      season = parseSeason(next);
      applyEnvironment();
    },
    getFestival: () => festival,
    setFestival: (next: FestivalId) => {
      festival = parseFestivalParam(next) ?? 'none';
      festivalSystem?.setFestival(festival);
      syncControlBar();
    },
    getSeasonalParticlesStats: () => seasonalParticles.getStats(),
    getFestivalStats: () => (festivalSystem ? festivalSystem.getStats() : null),
    getPeopleStats: () =>
      residentSystem
        ? residentSystem.getStats().batchStats
        : peopleController
          ? peopleController.getStats()
          : null,
    getScaffoldStats: () => (scaffoldController ? scaffoldController.getStats() : null),
    verifyScaffoldLifecycle: async () => {
      const scaffoldMod = await import('./models/scaffolding');
      const geometriesBefore = renderer.info.memory.geometries;
      const texturesBefore = renderer.info.memory.textures;
      const probe = scaffoldMod.createScaffoldBatchRenderer();
      const probeSites = scaffoldMod.buildShowcaseStaticScaffolds(worldHistory.present);
      scene.add(probe.rootGroup);
      // Repeated rebuilds + render to allocate GPU buffers, then clean dispose
      probe.setSites(worldHistory.present, probeSites);
      renderFrame();
      const geometriesPeak = renderer.info.memory.geometries;
      probe.setSites(worldHistory.present, probeSites.slice(0, 3));
      renderFrame();
      probe.clear();
      probe.dispose();
      renderFrame();
      return {
        geometriesBefore,
        geometriesPeak,
        geometriesAfter: renderer.info.memory.geometries,
        texturesBefore,
        texturesAfter: renderer.info.memory.textures,
        disposed: probe.getStats().disposed,
        remainingChildren: probe.rootGroup.children.length,
      };
    },
    getSceneryStats: () => ({
      hits: currentSceneHits,
      uniqueSceneIds: Array.from(new Set(currentSceneHits.map((h) => h.sceneId))),
      foundCount: Object.keys(scenerySave.found).length,
      foundIds: Object.keys(scenerySave.found),
      hints: scenerySave.hints,
      source: scenerySession.source,
      recoveredFromError: scenerySession.recoveredFromError,
      persistAllowed: sceneryPersistAllowed,
      debugOverlayActive: sceneryDebugOverlay !== null,
      detectMs: lastSceneryDetectMs,
      ceremony: sceneryCeremony.getState(),
      deferredCeremonyCount: deferredCeremonies.length,
      activeHotspotCount: activeSceneryHotspots.length,
      lastFocusHint: lastFocusHintBanner,
      albumOpen: sceneryAlbumModal?.isOpen() ?? false,
    }),
    getFocusState: () => ({
      active: focusModeActive,
      overlayOpen: focusOverlayOpen,
    }),
    openSceneryAlbum: () => {
      void sceneryAlbumModal?.open();
    },
    closeSceneryAlbum: () => {
      sceneryAlbumModal?.close();
    },
    openPostcardWithScene: (optionId?: string) => {
      void postcardModal.open(optionId);
    },
    getResidentSimStats: () =>
      residentSystem ? residentSystem.getStats() : null,
    stepResidents: (seconds: number) => {
      if (!residentSystem) return null;
      const steps = Math.max(1, Math.round(seconds * 30));
      const stepDt = seconds / steps;
      for (let i = 0; i < steps; i += 1) {
        elapsed += stepDt;
        const pruned = pruneExpiredSceneryHotspots(activeSceneryHotspots, elapsed);
        if (pruned.changed) {
          syncHotspotsToResidents(pruned.next);
        }
        watercraft.update(elapsed);
        residentSystem.update(stepDt, elapsed, cameraRig.camera.quaternion);
      }
      projectResidentBubble();
      renderFrame();
      return residentSystem.getStats();
    },
    openResidentBubbleByRole: (role?: string) => {
      if (!residentSystem || buildMode || isAnyModalOpen()) {
        return null;
      }
      const list = residentSystem.getStats().batchStats;
      if (list.residentCount === 0) return null;
      const graph = residentSystem.getWalkGraph();
      void graph;
      // Pick closest visible in-frustum resident matching role (or any visible resident)
      const camPos = cameraRig.camera.position;
      const testRay = new THREE.Raycaster();
      const targetVec = new THREE.Vector3();
      const projVec = new THREE.Vector3();
      const dirVec = new THREE.Vector3();
      const candidates: Array<{
        picked: NonNullable<ReturnType<ResidentSystemController['pickResident']>>;
        dist: number;
      }> = [];
      for (let i = 1; i <= 200; i += 1) {
        for (const prefix of ['res-walk-', 'res-spot-', 'res-boat-0-', 'res-boat-1-']) {
          const id = `${prefix}${i}`;
          const wp = residentSystem.getResidentWorldPosition(id);
          if (!wp) continue;
          projVec.copy(wp).project(cameraRig.camera);
          if (
            projVec.z < -1 ||
            projVec.z > 1 ||
            Math.abs(projVec.x) > 0.82 ||
            Math.abs(projVec.y) > 0.72
          ) {
            continue;
          }
          targetVec.set(wp.x, wp.y - 0.82, wp.z);
          dirVec.subVectors(targetVec, camPos).normalize();
          testRay.set(camPos, dirVec);
          const hit = residentSystem.pickResident(testRay);
          if (hit && (!role || hit.role === role)) {
            candidates.push({ picked: hit, dist: camPos.distanceTo(targetVec) });
          }
        }
      }
      candidates.sort((a, b) => a.dist - b.dist);
      const chosen = candidates[0]?.picked;
      if (!chosen) return null;
      residentBubble.show(chosen, { timeOfDay, weather });
      projectResidentBubble();
      return {
        id: chosen.id,
        role: chosen.role,
        text: residentBubble.getCurrentText(),
      };
    },
    closeResidentBubble: () => {
      residentBubble.close();
    },
    setStaticPeopleCount: (count: number) => {
      if (residentSystem) {
        residentBubble.close();
        residentSystem.dispose();
        residentSystem = null;
      }
      if (!peopleController) {
        peopleController = createPeopleBatchRenderer(MAX_RESIDENT_COUNT, timeOfDay);
        scene.add(peopleController.rootGroup);
        scene.add(peopleController.lanternHaloMesh);
      }
      populateStaticPeople(count);
      renderFrame();
      return peopleController.getStats();
    },
    getTownStats: () => {
      const w = townBuilder.getWorld();
      const resolved = townBuilder.getResolvedTown();
      const housesCtrl = townBuilder.getHousesController();
      const foliageCtrl = townBuilder.getFoliageController();
      return {
        cols: w.cols,
        rows: w.rows,
        cellSize: w.cellSize,
        houseCount: housesCtrl.houseItems.length,
        mergedLonghouseCount: resolved.houses.filter((h) => h.mergedCount >= 2)
          .length,
        wallCount: housesCtrl.courtyardWallItems.length,
        autoWallCount: resolved.courtyardWalls.filter((cw) => cw.autoGenerated)
          .length,
        bridgeCount: townBuilder.getBridgeCount(),
        stairCount: resolved.stairs.length,
        pagodaCount: townBuilder.getPagodaControllers().length,
        pagodaFromHouseCount: resolved.pagodas.filter((p) => p.fromHouse)
          .length,
        willowCount: foliageCtrl.willows.length,
        peachCount: foliageCtrl.peaches.length,
        lotusCount: foliageCtrl.lotusPatches.length,
        awningRouteCount: resolved.waterRoutes.awningRoutes.length,
        hasPaintedBoatRoute: resolved.waterRoutes.paintedBoatRoute !== null,
        source: initialLoad.source,
        recoveredFromError: initialLoad.recoveredFromError,
      };
    },
    getOrthoFramingState: () => cameraRig.getOrthoFramingState(),
    getWorldSnapshot: () => worldHistory.present,
    projectCell: (col, row) => {
      const p = gridToWorld(worldHistory.present, col, row);
      const v = new THREE.Vector3(p.x, STAGE_LAYOUT.houseTerraceY + 0.06, p.z).project(cameraRig.camera);
      return { x: (v.x * 0.5 + 0.5) * window.innerWidth, y: (-v.y * 0.5 + 0.5) * window.innerHeight };
    },
    getBuildState: () => ({
      pickup: builderInput.getMoveState(),
      hiddenOwners: townBuilder.getPickupHiddenCount(),
      historyDepth: worldHistory.past.length,
      buildMode,
      brush: buildSelection.brush,
      terrainVariant: buildSelection.terrainVariant,
      houseVariant: buildSelection.houseVariant,
      bridgeVariant: buildSelection.bridgeVariant,
      foliageVariant: buildSelection.foliageVariant,
      facing: buildSelection.facing,
      canUndo: canUndo(worldHistory),
      canRedo: canRedo(worldHistory),
      hovered: builderInput.getHoveredCell(),
    }),
    setBuildTool: (opts) => {
      builderInput.cancelPickup();
      if (opts.brush) {
        buildSelection.brush = opts.brush;
      }
      if (opts.terrainVariant) {
        buildSelection.terrainVariant = opts.terrainVariant;
      }
      if (opts.houseVariant) {
        buildSelection.houseVariant = opts.houseVariant;
      }
      if (opts.bridgeVariant) {
        buildSelection.bridgeVariant = opts.bridgeVariant;
      }
      if (opts.foliageVariant) {
        buildSelection.foliageVariant = opts.foliageVariant;
      }
      if (opts.facing) {
        buildSelection.facing = opts.facing;
      }
      syncBuildToolbar();
      builderInput.refreshPreview();
    },
    previewCell: (col, row) => builderInput.previewCellForTest(col, row),
    applyCell: (col, row, forceDemolish) =>
      builderInput.applyAtCell(col, row, forceDemolish),
    paintStroke: (cells) => builderInput.paintStrokeForTest(cells),
    generateTown: (layout, seed) => handleGenerateTown(layout, seed),
    restoreDefaultTown: () => handleRestoreDefaultTown(),
    clearTown: () => handleClearTown(),
    setCameraView: (pos, target, fov) => {
      cameraRig.setView(pos, target, fov);
      atmosphere.setOrthographic(false);
      renderFrame();
    },
    undo: handleUndo,
    redo: handleRedo,
    getScrollMode: () => scrollMode,
    setScrollMode: async (nextMode) => {
      await switchScrollMode(nextMode, false);
    },
    getAutonomyState: () => autonomyRuntime?.getSnapshot() ?? null,
    advanceAutonomy: (seconds, visible = true) => {
      if (!autonomyRuntime) return null;
      const snap = autonomyRuntime.advanceSimulation(seconds, visible);
      renderFrame();
      return snap;
    },
    setAutonomyChronicleCollapsed: (collapsed) => {
      autonomyRuntime?.setChronicleCollapsed(collapsed);
    },
    openAutonomyConfirm: (kind) => {
      autonomyRuntime?.openChronicleConfirm(kind);
    },
    selectAutonomyChronicleEntry: (index) =>
      autonomyRuntime?.selectChronicleEntry(index) ?? null,
    pickupAutonomyArtisan: (role) => {
      const ok = autonomyRuntime?.pickupArtisanForTest(role) ?? false;
      renderFrame();
      return ok;
    },
    hoverAutonomyDrop: (col, row) => {
      const res = autonomyRuntime?.hoverDropCellForTest(col, row) ?? null;
      renderFrame();
      return res;
    },
    dropAutonomyArtisan: (col, row) => {
      const res = autonomyRuntime?.dropArtisanAtCellForTest(col, row) ?? null;
      renderFrame();
      return res;
    },
    placeAutonomyLure: (kind, col, row) => {
      const res = autonomyRuntime?.placeLureAtCellForTest(kind, col, row) ?? null;
      renderFrame();
      return res;
    },
    clearAutonomyLure: () => {
      autonomyRuntime?.clearLure();
      renderFrame();
    },
    getAutonomyArtisanCell: (role) =>
      autonomyRuntime?.getArtisanCell(role) ?? null,
    getActiveWorldSnapshot: () => getActiveWorld(),
    getFreeHistorySerialized: () => JSON.stringify(worldHistory),
    getOrbitControlsState: () => ({
      enabled: controls.enabled,
      enableRotate: controls.enableRotate,
      enablePan: controls.enablePan,
      enableZoom: controls.enableZoom,
    }),
    setAutonomySculptMode: (enabled) => {
      autonomyRuntime?.setSculptMode(enabled);
      renderFrame();
    },
    setAutonomySculptBrush: (brush) => {
      autonomyRuntime?.setSculptBrush(brush);
      renderFrame();
    },
    hoverAutonomySculpt: (col, row) => {
      const res = autonomyRuntime?.hoverSculptCellForTest(col, row) ?? null;
      renderFrame();
      return res;
    },
    paintAutonomySculpt: (cells, brush) => {
      const res = autonomyRuntime?.paintSculptStrokeForTest(cells, brush) ?? null;
      renderFrame();
      return res;
    },
    beginAutonomySculptDrag: (cells, brush) => {
      const n = autonomyRuntime?.beginSculptDragForTest(cells, brush) ?? 0;
      renderFrame();
      return n;
    },
    cancelAutonomySculptDrag: () => {
      const ok = autonomyRuntime?.cancelSculptDragForTest() ?? false;
      renderFrame();
      return ok;
    },
    undoAutonomySculpt: () => {
      const ok = autonomyRuntime?.undoSculpt() ?? false;
      renderFrame();
      return ok;
    },
    redoAutonomySculpt: () => {
      const ok = autonomyRuntime?.redoSculpt() ?? false;
      renderFrame();
      return ok;
    },
    setAutonomyPaused: (p) => {
      autonomyRuntime?.setPaused(p);
    },
    startBlankAutonomyWaterway: (kind, seed) => {
      autonomyRuntime?.startBlankWaterway(kind, seed);
      renderFrame();
    },
    verifyAutonomyDispose: async () => {
      const mod = await loadAutonomyRuntimeModule();
      const geometriesBefore = renderer.info.memory.geometries;
      const texturesBefore = renderer.info.memory.textures;
      const probe = mod.createAutonomyRuntime({
        scene,
        container,
        domElement: renderer.domElement,
        getCamera: () => cameraRig.camera,
        initialTimeOfDay: timeOfDay,
        persistAllowed: false,
        fastMode: true,
        previewSearch: '',
        isGlobalShortcutBlocked: () => true,
        setCameraOrbitLocked: () => {},
        onCommitWorld: () => {},
        onWorldReplaced: () => {},
        onFlyToCell: () => {},
        onStampToFreeScroll: () => {},
        onShareAutonomyScroll: () => {},
      });
      probe.setActive(true);
      probe.setSculptMode(true);
      probe.hoverSculptCellForTest(20, 20);
      probe.paintSculptStrokeForTest([{ col: 20, row: 20 }], 'stoneBank');
      probe.setSculptMode(false);
      probe.advanceSimulation(1.0, true);
      renderFrame();
      const geometriesPeak = renderer.info.memory.geometries;
      probe.dispose();
      renderFrame();
      return {
        geometriesBefore,
        geometriesPeak,
        geometriesAfter: renderer.info.memory.geometries,
        texturesBefore,
        texturesAfter: renderer.info.memory.textures,
        disposed: probe.getSnapshot().disposed,
      };
    },
  };

  const shareWorldScroll = (targetWorld: JiangnanWorld): void => {
    const result = encodeShareHash(targetWorld, { timeOfDay, weather, season });
    if (!result.ok) {
      shareScroll.notice(
        result.error === 'HASH_TOO_LONG'
          ? '这幅画卷细节较多，链接超过长度上限，请精简后再分享'
          : '画卷数据未通过检查，请恢复画卷后再分享',
      );
      return;
    }
    void shareScroll.copy(
      window.location.origin + window.location.pathname + result.hash,
    );
  };

  const loadAutonomyRuntimeModule = async (): Promise<
    typeof import('./life/autonomyRuntime')
  > => {
    if (!autonomyRuntimeModPromise) {
      autonomyRuntimeModPromise = import('./life/autonomyRuntime').catch((err) => {
        autonomyRuntimeModPromise = null;
        throw err;
      });
    }
    return autonomyRuntimeModPromise;
  };

  const flyToAutonomyCell = (col: number, row: number): void => {
    const activeWorld = getActiveWorld();
    const wp = gridToWorld(activeWorld, col, row);
    viewMode = 'overview';
    cameraRig.flyToWorldPoint(wp.x, wp.z, 0.9, 2.75);
    atmosphere.setOrthographic(cameraRig.isOrthographic);
    syncControlBar();
  };

  const switchScrollMode = async (
    nextMode: 'free' | 'autonomy',
    animate = true,
  ): Promise<void> => {
    if (readOnly) return;
    if (nextMode === scrollMode && (nextMode === 'free' || autonomyRuntime !== null)) {
      return;
    }
    const epoch = ++modeEpoch;

    if (nextMode === 'free') {
      autonomyRuntime?.setFocusInspiration(false, false);
      autonomyRuntime?.setActive(false);
      scrollMode = 'free';
      deferredCeremonies = [];
      sceneryCeremony.clearQueue();
      townBuilder.rebuild(worldHistory.present);
      if (focusModeActive) {
        focusGrowth?.setFocusMode(true, focusProgressValue, true);
      } else {
        focusGrowth?.setFocusMode(false, 1, true);
      }
      focusBarRef?.refreshStageLabel();
      refreshSceneryState();
      if (animate) {
        transitionToPreset(viewMode, 0.9);
      } else {
        cameraRig.setPreset(
          viewMode,
          0,
          computeBuiltContentBounds(worldHistory.present),
        );
        atmosphere.setOrthographic(cameraRig.isOrthographic);
      }
      syncBuildToolbar();
      syncControlBar();
      return;
    }

    // Switching to Autonomy Scroll: exit free build/pickup cleanly first
    builderInput.cancelPickup();
    if (buildMode) {
      buildMode = false;
      builderInput.setEnabled(false);
      syncBuildToolbar();
    }
    residentBubble.close();

    let mod: typeof import('./life/autonomyRuntime');
    try {
      mod = await loadAutonomyRuntimeModule();
    } catch {
      if (epoch === modeEpoch) {
        shareScroll.notice('自治画卷模块未能载入，请稍后重试');
      }
      return;
    }
    if (epoch !== modeEpoch) {
      return;
    }

    if (!autonomyRuntime) {
      autonomyRuntime = mod.createAutonomyRuntime({
        scene,
        container,
        domElement: renderer.domElement,
        getCamera: () => cameraRig.camera,
        initialTimeOfDay: timeOfDay,
        persistAllowed: sessionPersistAllowed && !autonomyFast,
        fastMode: autonomyFast,
        previewSearch: autonomyPreviewRequested ? window.location.search : '',
        isGlobalShortcutBlocked: () => isAnyModalOpen() || focusOverlayOpen,
        setCameraOrbitLocked: (locked) => {
          controls.enableRotate = !locked;
          controls.enablePan = !locked;
          controls.enabled = true;
          controls.enableZoom = true;
        },
        onCommitWorld: (nextWorld, decision) => {
          if (scrollMode !== 'autonomy') return;
          townBuilder.rebuild(nextWorld, { col: decision.col, row: decision.row });
          refreshSceneryState(false);
        },
        onSculptPreview: (previewWorld) => {
          if (scrollMode !== 'autonomy') return;
          inDragStroke = true;
          townBuilder.rebuild(previewWorld);
        },
        onSculptCommit: (nextWorld) => {
          if (scrollMode !== 'autonomy') return;
          inDragStroke = false;
          townBuilder.rebuild(nextWorld);
          refreshSceneryState(false);
        },
        onSculptCancel: (restoredWorld) => {
          if (scrollMode !== 'autonomy') return;
          inDragStroke = false;
          townBuilder.rebuild(restoredWorld);
        },
        onSculptModeChange: (activeSculpt) => {
          if (activeSculpt) {
            residentBubble.close();
          }
          syncControlBar();
        },
        onWorldReplaced: (nextWorld, reframe) => {
          if (scrollMode !== 'autonomy') return;
          inDragStroke = false;
          deferredCeremonies = [];
          sceneryCeremony.clearQueue();
          townBuilder.rebuild(nextWorld);
          refreshSceneryState(false);
          if (reframe) {
            cameraRig.reframeOrtho(computeBuiltContentBounds(nextWorld), 0.75);
          }
        },
        onFlyToCell: flyToAutonomyCell,
        onStampToFreeScroll: (stampedWorld) => {
          modeEpoch += 1;
          autonomyRuntime?.setActive(false);
          scrollMode = 'free';
          deferredCeremonies = [];
          syncHotspotsToResidents([]);
          sceneryCeremony.clearQueue();
          const nextHist = pushHistory(worldHistory, stampedWorld);
          applyHistoryState(nextHist, true);
          viewMode = 'overview';
          transitionToPreset('overview', 0.85);
          syncBuildToolbar();
          syncControlBar();
          shareScroll.notice('已拓印至自由画卷，可随时撤销还原');
        },
        onShareAutonomyScroll: (autonomyWorld) => {
          shareWorldScroll(autonomyWorld);
        },
      });
      const initSnap = autonomyRuntime.getSnapshot();
      autonomyPreviewSummary = {
        seed: initSnap.seed,
        waterway: initSnap.waterway,
        personality: initSnap.personality,
        step: initSnap.step,
        renovationCount: initSnap.renovationCount,
        retireToGardenCount: initSnap.retireToGardenCount,
      };
    }

    scrollMode = 'autonomy';
    autonomyRuntime.setTimeOfDay(timeOfDay);
    autonomyRuntime.setActive(true);
    if (focusModeActive) {
      // Mid-focus switch into autonomy: unhide town immediately and activate artisan inspiration!
      focusGrowth?.setFocusMode(false, 1, true);
      autonomyRuntime.setFocusInspiration(true, false);
    } else {
      autonomyRuntime.setFocusInspiration(false, false);
    }
    focusBarRef?.refreshStageLabel();
    deferredCeremonies = [];
    sceneryCeremony.clearQueue();
    townBuilder.rebuild(autonomyRuntime.getWorld());
    refreshSceneryState();
    viewMode = 'overview';
    if (animate) {
      transitionToPreset('overview', 0.9);
    } else {
      cameraRig.setPreset(
        'overview',
        0,
        computeBuiltContentBounds(autonomyRuntime.getWorld()),
      );
      atmosphere.setOrthographic(cameraRig.isOrthographic);
    }
    syncControlBar();
  };

  const returnToMyScroll = (): void => {
    // A one-load history flag prevents baseline scenery collection from mutating the album.
    window.history.replaceState({ jiangnanShareReturn: true }, '', window.location.origin + window.location.pathname);
    window.location.reload();
  };
  const shareScroll = createShareScroll(container, {
    readonly: readOnly, valid: shared?.ok === true, timeOfDay,
    onReturn: returnToMyScroll,
    onClone: () => {
      if (!readOnly || !shared?.ok) return false;
      let saved = false;
      try {
        const previous = loadSavedWorld(false);
        saved = migrateSceneryAnchors(previous.scenerySourceSize ?? V2_GRID_SIZE, window.localStorage) && saveWorld(shared.world);
      } catch { /* Privacy mode can deny access to localStorage itself. */ }
      if (!saved) {
        shareScroll.notice('未能保存复刻画卷，原画卷与景谱均保留，请稍后重试');
        return false;
      }
      returnToMyScroll();
      return true;
    },
  });
  if (shareRequested && shared && !shared.ok) {
    shareScroll.notice('分享链接未能展开，已展示默认画卷；你的本地画卷未改动');
  }
  const handleHashChange = (): void => {
    if (shareRequested || window.location.hash.startsWith('#scroll')) window.location.reload();
  };
  window.addEventListener('hashchange', handleHashChange);

  const controlBar = createControlBar(
    container,
    {
      timeOfDay,
      weather,
      season,
      viewMode,
      buildMode,
      autonomyMode: false,
      readOnly,
      lanternCount: lanterns.getCount(),
      sceneryFoundCount: Object.keys(scenerySave.found).length,
      sceneryTotalCount: SCENERY_CATALOG.length,
    },
    {
      onTimeChange: (nextTime) => {
        if (nextTime === timeOfDay) {
          return;
        }
        timeOfDay = nextTime;
        atmosphere.setMistDensity(null);
        applyEnvironment();
      },
      onWeatherChange: (nextWeather) => {
        if (nextWeather === weather) {
          return;
        }
        weather = nextWeather;
        atmosphere.setMistDensity(null);
        applyEnvironment();
      },
      onSeasonChange: (nextSeason) => {
        if (nextSeason === season) {
          return;
        }
        season = nextSeason;
        applyEnvironment();
      },
      onReleaseLantern: () => {
        lanterns.spawnLantern();
        syncControlBar();
      },
      onViewChange: (nextView) => {
        viewMode = nextView;
        if (buildMode) {
          buildMode = false;
          builderInput.setEnabled(false);
          syncBuildToolbar();
        }
        transitionToPreset(nextView, 1.05);
        syncControlBar();
      },
      onShareScroll: () => {
        shareWorldScroll(getActiveWorld());
      },
      onToggleBuildMode: () => {
        if (scrollMode === 'autonomy' && autonomyRuntime) {
          autonomyRuntime.setSculptMode(!autonomyRuntime.getSnapshot().sculptMode);
          return;
        }
        setBuildMode(!buildMode, true);
      },
      onToggleAutonomyMode: () => {
        void switchScrollMode(scrollMode === 'autonomy' ? 'free' : 'autonomy', true);
      },
      onOpenSceneryAlbum: () => {
        void sceneryAlbumModal?.open();
      },
      onOpenPoemModal: () => {
        void poemModal.open();
      },
      onOpenPostcardModal: () => {
        void postcardModal.open();
      },
      isGlobalShortcutBlocked: isAnyModalOpen,
    },
  );
  controlBarRef = controlBar;

  let focusBarRef: ReturnType<typeof createFocusBar> | null = null;

  const handleFocusComplete = (focusMinutes: number): void => {
    if (scrollMode === 'autonomy' && autonomyRuntime) {
      autonomyRuntime.setFocusInspiration(false, false);
      focusBarRef?.setAutonomySummary(
        autonomyRuntime.getFocusSessionSummary(focusMinutes),
      );
    } else {
      focusBarRef?.setAutonomySummary(null);
    }

    const reveal = revealNextSceneryHint(scenerySave, focusRevealCount);
    focusRevealCount += 1;
    if (reveal.nextSave !== scenerySave) {
      scenerySave = reveal.nextSave;
      if (sceneryPersistAllowed) {
        saveScenerySave(scenerySave);
      }
    }
    lastFocusHintBanner = formatFocusHintBanner(reveal);
    focusBarRef?.setSceneryHint(lastFocusHintBanner);
    sceneryAlbumModal?.get()?.refresh();
    syncControlBar();

    void requestChronicle({
      timeOfDay,
      weather,
      lanternCount: lanterns.getCount(),
      focusMinutes,
    }).then(({ result }) => {
      focusBarRef?.setChronicle(result);
      poemInscription.setContent({
        title: '江南风物志',
        poemLines: result.poemLines,
        seal: '一炷清香',
      });
    });
  };

  const focusBar = createFocusBar(
    container,
    {
      initialTimeOfDay: timeOfDay,
      fastMode: focusFast,
      initialProgress: initialFocusProgress,
    },
    {
      onFocusModeChange: (active, progress, immediate) => {
        focusModeActive = active;
        focusProgressValue = progress;
        if (active) {
          sceneryCeremony.clearQueue();
        }
        if (scrollMode === 'autonomy' && autonomyRuntime) {
          // Autonomy focus mode never hides the existing town; it illuminates artisan inspiration!
          focusGrowth?.setFocusMode(false, 1, true);
          autonomyRuntime.setFocusInspiration(active, active && progress === 0);
        } else {
          focusGrowth?.setFocusMode(active, progress, immediate);
          autonomyRuntime?.setFocusInspiration(false, false);
        }
        syncControlBar();
        flushDeferredCeremoniesIfReady();
      },
      onFocusProgress: (progress, immediate) => {
        focusProgressValue = progress;
        if (scrollMode === 'free') {
          focusGrowth?.setProgress(progress, immediate);
        }
        syncControlBar();
      },
      onRunningStateChange: (running) => {
        ambientAudio.setPaused(false);
        if (running) {
          syncControlBar();
        }
      },
      onFocusComplete: handleFocusComplete,
      onOverlayVisibilityChange: (visible) => {
        if (visible) {
          builderInput.cancelPickup();
          autonomyRuntime?.cancelTransientInteraction();
        }
        focusOverlayOpen = visible;
        flushDeferredCeremoniesIfReady();
      },
      onToggleRainAudio: (enabled) => {
        ambientAudio.setRainEnabled(enabled);
      },
      onToggleWaterAudio: (enabled) => {
        ambientAudio.setWaterEnabled(enabled);
      },
      getStageLabel: (progress) =>
        scrollMode === 'autonomy' && autonomyRuntime
          ? autonomyRuntime.getFocusStageLabel(progress)
          : focusGrowth
            ? focusGrowth.getStageLabel(progress)
            : '烟波清寂',
      isGlobalShortcutBlocked: isAnyModalOpen,
    },
  );
  focusBarRef = focusBar;
  if (lastFocusHintBanner) {
    focusBar.setSceneryHint(lastFocusHintBanner);
  }

  const handleResize = (): void => {
    cameraRig.resize(window.innerWidth, window.innerHeight);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(window.innerWidth, window.innerHeight);
  };
  window.addEventListener('resize', handleResize);

  if (openPoemModalInitially) {
    void poemModal.open();
  }

  const finalizeInitialReady = (): void => {
    refreshSceneryState();
    sceneryDebugOverlay?.updateProjection(
      cameraRig.camera,
      window.innerWidth,
      window.innerHeight,
    );
    renderFrame();
    if (openPostcardInitially) {
      void postcardModal.open();
    }
    window.__JIANGNAN_READY__ = true;
  };

  if (autonomyPreviewRequested) {
    await switchScrollMode('autonomy', false);
  }

  if (initialPoemQuery) {
    void requestPoemToScene(initialPoemQuery).then(({ result }) => {
      applyPoemScene(result, initialPoemQuery, true);
      finalizeInitialReady();
    });
  } else {
    finalizeInitialReady();
  }

  let rafId = 0;
  let lastTimestamp = performance.now();
  let isPageVisible = document.visibilityState === 'visible';
  const handleVisibilityChange = (): void => {
    isPageVisible = document.visibilityState === 'visible';
    if (isPageVisible) {
      // Reset timestamp on return so hidden duration never converts into offline progress.
      lastTimestamp = performance.now();
    }
  };
  document.addEventListener('visibilitychange', handleVisibilityChange);

  const renderLoop = (now: number): void => {
    rafId = window.requestAnimationFrame(renderLoop);
    const dt = Math.min(0.05, Math.max(0, (now - lastTimestamp) / 1000));
    lastTimestamp = now;
    elapsed += dt;

    if (activeSceneryHotspots.length > 0 && elapsed - lastHotspotPruneSec >= 1.0) {
      lastHotspotPruneSec = elapsed;
      const pruned = pruneExpiredSceneryHotspots(activeSceneryHotspots, elapsed);
      if (pruned.changed) {
        syncHotspotsToResidents(pruned.next);
      }
    }

    if (isBuildInteractionBlocked()) builderInput.cancelPickup();
    autonomyRuntime?.update(dt, elapsed, isPageVisible);
    atmosphere.update(dt);
    focusGrowth?.update(dt);
    townBuilder.update(dt, elapsed);
    watercraft.update(elapsed);
    if (residentSystem) {
      residentSystem.update(dt, elapsed, cameraRig.camera.quaternion);
      if (residentBubble.isOpen()) {
        if (buildMode || isAnyModalOpen()) {
          residentBubble.close();
        } else {
          projectResidentBubble();
        }
      }
    } else {
      syncBoatmenToWatercraft();
    }
    rain.update(dt);
    seasonalParticles.update(dt, elapsed);
    lanterns.update(dt, elapsed);
    festivalSystem?.update(dt, elapsed, cameraRig.camera);

    if (renderer.getPixelRatio() !== Math.min(window.devicePixelRatio || 1, 2)) handleResize();
    grounding?.update(elapsed, !townBuilder.isAnimating());
    cameraRig.update(dt);
    sceneryCeremony.updateProjection(
      cameraRig.camera,
      window.innerWidth,
      window.innerHeight,
    );
    sceneryDebugOverlay?.updateProjection(
      cameraRig.camera,
      window.innerWidth,
      window.innerHeight,
    );
    renderFrame();
  };
  rafId = window.requestAnimationFrame(renderLoop);

  const handleUnload = (): void => {
    window.cancelAnimationFrame(rafId);
    window.removeEventListener('compositionstart', onModalCompositionStart);
    window.removeEventListener('compositionend', onModalCompositionEnd);
    window.removeEventListener('keydown', onModalLoadingKeyDown, true);
    deferredCeremonies = [];
    activeSceneryHotspots = [];
    window.removeEventListener('hashchange', handleHashChange);
    document.removeEventListener('visibilitychange', handleVisibilityChange);
    autonomyRuntime?.dispose();
    shareScroll.dispose();
    window.removeEventListener('resize', handleResize);
    window.removeEventListener('beforeunload', handleUnload);
    renderer.domElement.removeEventListener('pointerdown', handleCanvasPointerDown);
    renderer.domElement.removeEventListener('pointerup', handleCanvasPointerUp);
    residentBubble.dispose();
    sceneryCeremony.dispose();
    sceneryAlbumModal?.dispose();
    sceneryAudio.dispose();
    sceneryDebugOverlay?.dispose();
    builderInput.dispose();
    buildToolbar.dispose();
    buildAudio.dispose();
    postcardModal.dispose();
    poemModal.dispose();
    poemInscription.dispose();
    focusBar.dispose();
    ambientAudio.dispose();
    controlBar.dispose();
    grounding?.dispose();
    scaffoldController?.dispose();
    townBuilder.dispose();
    residentSystem?.dispose();
    peopleController?.dispose();
    atmosphere.dispose();
    rain.dispose();
    seasonalParticles.dispose();
    festivalSystem?.dispose();
    lanterns.dispose();
    cameraRig.dispose();
    diorama.dispose();
    inkOutline.dispose();
    renderer.dispose();
  };
  window.addEventListener('beforeunload', handleUnload);
}

void bootstrap();
