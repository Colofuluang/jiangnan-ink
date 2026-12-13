// The app: wiring and the main loop (CONTRACTS section 12). Owner: Interface.
//
//   world → staged resolve → view → life, once per edit (src/app/game.ts)
//   signals.advance → resolver.poll → life.update → view.render, once per frame
//
// Which town opens:
//   #t=<code>          a share link: that town, as a copy (design section 15)
//   ?scenario=<name>   a scenario (never saved)
//   ?seed=<n>          a fresh island with that seed (&gen=1 for the first island generator)
//   otherwise          the autosaved town, or a fresh island
//
// How sharp the page is drawn governs itself (src/render/quality.ts): it starts at the sharpest the
// screen allows (a step below, on a big 1x screen) and steps down only while frames are slow or uneven. ?quality=<level> holds a level (0
// the sharpest); under automation (browser tests, captures) the sharpest is held unless
// ?quality=auto. ?ink=full|half fixes the ink and the pixel ratio as before. A small touch screen
// also gets a smaller crowd in life; ?density=1|2|3 (the highest rule tier that dresses the town)
// overrides it.
//
// Seasons and weather (design section 13a) run by themselves; ?season=spring|summer|autumn|winter|
// festival|<year 0..1> and ?weather=auto|clear|cloudy|rain|storm|fog|wind|snow hold them (a scenario
// can name them too), and &settle=1 brings the weather in at once (settled snow included).
//
// The words are in the player's language (src/i18n): ?lang=en|zh|es|fr|pt|ja|ko|de|tr shows one without remembering it.
//
// window.__lc is the debug handle browser tests and the console use.

import { sceneNote, type SceneNote } from './scene-note';
import { createStatsStrip } from '@/ui/stats/strip';
import { createStatsWatch } from '@/ui/stats/watch';
import { hash, rand } from '@/core/rand';
import { CELL_H, DIR4, NO_CELL, SIZE_X, SIZE_Z, columnIndex, edgeCells, key, keyX, keyY, keyZ, type CellKey } from '@/core/grid';
import { compose, scaling, translation, type Mat4Like } from '@/core/mat4';
import { MAT, type Edit, type Terrain, type World } from '@/core/world';
import type { InstanceHandle, LifeRuntime } from '@/life/api';
import { crowdOf } from '@/life/doors/table';
import { createLife } from '@/life/runtime';
import { mischiefOf } from '@/life/mischief/director';
import { raidsOf } from '@/life/raid/raids';
import { applyCalendar } from '@/life/season';
import { createSignals, type TownSignals } from '@/life/signals';
import { createTownView, type CameraPose } from '@/render/index';
import { createGovernor, deviceLevel, startLevel } from '@/render/quality';
import { createPace } from './pace';
import type { ShapePlan } from '@/resolve/plan';
import { buildNav, usableDoors } from '@/resolve/nav';
import { buildScenario, scenarioResolveOptions, type CameraSpec, type Scenario } from '@/scenario';
import { islandOf } from '@/terrain/land';
import { generateTerrain, initialWorld, NEW_ISLAND_GEN, terrainOf, type TerrainGen } from '@/terrain/terrain';
import { download, downloadCharterTown, townFromHash, townPicture } from '@/ui/files';
import { dressDue, onlyStartingTrees } from '@/ui/growth';
import { isPhone } from '@/ui/dom';
import { createInterface, type Interface } from '@/ui/interface';
import { isRuin } from '@/world/damage';
import { MeshBuilder, PATTERN, type MeshData } from '@/gen/mesh';
import { DAMAGE_COLORS } from '@/style/damage';
import { decodeTown, encodeTown, loadTown } from '@/world/save';
import { applyEdit, canApply } from '@/world/world';
import { frameDrawn, slowDevice, startAnalytics, track, townShown } from './analytics';
import { createAutosave } from './autosave';
import { createGame, type GameStart } from './game';
import { createMusic } from './music';
import { browserLibrary } from './library';
import { createKeeper, ID_KEY } from './towns';
import { dismissLoader } from './loader';
import { currentLang, LANG_KEY, loadLanguage, pickLang, t, type Lang } from '@/i18n';
import { charterOf, urlCharterChapter, urlCharterMode } from '@/life/economy/bridge';
import { ECONOMY } from '@/style/economy';
import { advanceCharterFrame, createCharterHud, type CharterHud } from '@/ui/charter/hud';
import {
  createCharterBlessingsModal,
  type CharterBlessingsModal,
} from '@/ui/charter/blessings';
import { createCharterGuide, findGuidedPlan, type CharterGoalId, type CharterGuide, type GuidedPlan } from '@/ui/charter/guide';
import { createCharterPieceCard, type CharterPieceCard } from '@/ui/charter/piece-card';
import { createCharterRaidFx, type CharterRaidFx } from '@/ui/charter/raid-fx';
import { createCharterScroll, type CharterScroll } from '@/ui/charter/scroll';
import {
  createCharterSeaChartModal,
  type CharterSeaChartModal,
} from '@/ui/charter/sea-chart';
import { createCharterZonesOverlay, type CharterZonesOverlay } from '@/ui/charter/zones-overlay';
import { loadCharterState, saveCharterState } from '@/world/charter-save';
import { loadEmpireFullState, saveEmpireFullState } from '@/world/empire-save';
import { createInitialLedger, type CharterMode, type CharterSpeed, type LedgerState } from '@/world/ledger';
import {
  createEmptyZones,
  draftBlockedColumns,
  rankAgroCandidates,
  rankResidentialCandidates,
  type AgroKind,
} from '@/world/zones';
import { createBlueprintSession } from './blueprint';

function storage(): Storage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

/** A new island: the newest generator (design section 6), unless the URL asks for the first (tests pin it). */
function freshIsland(seed: number, pinned?: TerrainGen): GameStart {
  const gen: TerrainGen = pinned ?? (new URLSearchParams(location.search).get('gen') === '1' ? 1 : NEW_ISLAND_GEN);
  const terrain = generateTerrain(seed, gen);
  return { terrain, world: initialWorld(seed, terrain, gen) };
}
/** A saved or shared town: on the island its own generator made (World.terrainGen; absent = 1). */
const townOf = (world: World): GameStart => ({ world, terrain: terrainOf(world) });
const newSeed = (): number => hash(Date.now() | 0, 'island', Math.floor(Math.random() * 0x7fffffff)) | 0;

// ── which language (src/i18n) ────────────────────────────────────────────
// Before anything says a word: ?lang= (a preview), the player's choice in the menu, the browser's languages.
await loadLanguage(pickLang({ param: new URLSearchParams(location.search).get('lang'), chosen: storage()?.getItem(LANG_KEY), browser: navigator.languages ?? [navigator.language], path: location.pathname }));
// The tab's name in the player's language (a link shared in another opens with that language's title).
document.title = t('Little City: A hand-drawn city builder in your browser');

// ── which town ───────────────────────────────────────────────────────────
const params = new URLSearchParams(location.search);
const scenarioName = params.get('scenario');
const seedParam = params.get('seed');
// The scenarios are fetched only when one is asked for. Never import them at the top of this file: some
// (scenarios/core/grown-*) plan a whole town as they load, and all of them together were four fifths of
// the page's start on a slow phone, for players who never see one (tests/e2e/start.e2e.test.ts).
let scn: Scenario | undefined = scenarioName ? (await import('@/scenario/discover')).findScenario(scenarioName) : undefined;
if (scenarioName && !scn) console.warn(`no scenario named '${scenarioName}'`);

// My towns (src/app/towns.ts): the keeper files the saved town in the library before anything can be saved over it.
/** The town on screen, once the game exists (the keeper asks before it does). */
let gameNow: { readonly world: World; readonly terrain: Terrain } | null = null;
/** Something of the player's is on the island: more than its starting trees, or reshaped land. */
const isTown = (w: World): boolean => (w.terrainEdits?.size ?? 0) > 0 || !onlyStartingTrees(w, gameNow?.world === w ? gameNow.terrain : terrainOf(w));
const keeper = createKeeper({
  storage: storage(),
  library: browserLibrary(storage()).then((r) => r.library),
  worth: isTown,
  onTrouble: () => ui?.feedback.toast(t('My towns could not be written just now. The town you are on is still saved.')),
});

const persistedTownId = keeper.savedId ?? (storage()?.getItem(ID_KEY) || null);
const charterLookupId = persistedTownId ?? 'active';
const rawSaved = scn || seedParam !== null ? null : loadTown(storage());
const initialCharterMode = urlCharterMode() === 'charter';
const savedCharter =
  rawSaved && initialCharterMode && urlCharterChapter() === null
    ? loadCharterState(storage(), charterLookupId, rawSaved)
    : null;
const saved = rawSaved && (!initialCharterMode || savedCharter?.mode === 'charter') ? rawSaved : null;
const shared = townFromHash(location.hash);
/** A shared town opened by someone who has a town of their own: shown, but not saved over theirs until they say so. */
let visiting = false;
let start: GameStart;
let scenarioCamera: CameraSpec | undefined;
if (shared?.ok) {
  start = townOf(shared.world);
  visiting = saved !== null;
  scn = undefined;
} else if (scn) {
  const built = buildScenario(scn);
  start = { world: built.world, terrain: built.terrain, resolve: scenarioResolveOptions(scn) };
  scenarioCamera = built.cameras[0];
} else if (saved) {
  start = townOf(saved);
  keeper.current = persistedTownId;
} else {
  start = freshIsland(seedParam !== null ? Number(seedParam) | 0 : newSeed());
}

// ── device settings ──────────────────────────────────────────────────────
const inkParam = params.get('ink');
const densityParam = Number(params.get('density'));
const density = densityParam === 1 || densityParam === 2 || densityParam === 3 ? densityParam : undefined;
/** The town with the decoration density (rule tiers) asked for in the URL, if any. */
const tiered = (s: GameStart): GameStart => (density === undefined ? s : { ...s, resolve: { ...s.resolve, maxTier: density } });

// ── the parts ────────────────────────────────────────────────────────────
const canvas = document.getElementById('town') as HTMLCanvasElement;
// ?draw=packed or ?draw=plain: how the town's target is laid out (src/render/packed.ts), for the tests.
const drawParam = params.get('draw');
const view = createTownView(canvas, {
  ink: inkParam === 'full' || inkParam === 'half' ? inkParam : 'auto',
  ...(drawParam === 'packed' || drawParam === 'plain' ? { packed: drawParam === 'packed' } : {}),
});
let signals: TownSignals = createSignals(start.world.seed);
applyCalendar(signals, params.get('season') ?? scn?.season, params.get('weather') ?? scn?.weather, params.get('settle') === '1' || (scn !== undefined && (scn.season !== undefined || scn.weather !== undefined)));
if (urlCharterMode() === 'charter' && !params.has('season') && !scn?.season) {
  signals.hold('run');
  signals.holdSeason('run');
  signals.setYear(0);
  signals.setPhase(0);
}
let life: LifeRuntime = createLife(view.stage, signals);
let ui: Interface | null = null;
let charterHud: CharterHud | null = null;
let charterBlessings: CharterBlessingsModal | null = null;
let charterSeaChart: CharterSeaChartModal | null = null;
let charterScroll: CharterScroll | null = null;
let charterGuide: CharterGuide | null = null;
let charterPieceCard: CharterPieceCard | null = null;
let charterZonesOverlay: CharterZonesOverlay | null = null;
let charterRaidFx: CharterRaidFx | null = null;
let charterSpeed: CharterSpeed = 1;
let baseTerrain: Terrain = start.terrain;
let note: SceneNote | null = null;
const statsWatch = createStatsWatch({ shape: () => game.shape });
let statsStrip: ReturnType<typeof createStatsStrip> | null = null;
/** The numbers on screen: on, except on a phone, where there is no room for them; the player's own choice (the menu) either way. */
const STATS_KEY = 'little-city.stats';
let statsOn = (storage()?.getItem(STATS_KEY) ?? (isPhone() ? 'off' : 'on')) === 'on';

const autosave = createAutosave({
  storage: storage(),
  world: () => game.world,
  write: (w) => {
    const ok = keeper.save(w);
    persistCharter();
    persistEmpire();
    return ok;
  },
  onFail: () => ui?.feedback.toast(t('This browser will not let the town be saved, so it lasts only until you close the page.')),
});
autosave.enabled = !scn && !visiting;

/**
 * Frames still to come whose length says nothing of how fast the page is drawn: the town was just
 * resolved or rebuilt (an edit, its dressing). The quality governor leaves them out.
 */
let busyFrames = 0;
let lastDressed = -Infinity;
/** Mischief's edit is being shown: its changed buildings are redrawn a few a frame, not all in this one. */
let fromMischief = false;
let ghostQueued = false;
/** The dressed town is ready and the loading drawing is to go once it has been drawn. */
let loaderDue = false;
const BUSY_FRAMES = 3;
/** Milliseconds of the page's own work on the town since the last frame began. */
let townWork = 0;
/** When the dressing is worked out: at once, or on a slow device a little after the edit is drawn. */
const pace = createPace();

const game = createGame(tiered(start), {
  // CONTRACTS section 12: setTown before life.sync, so the instances exist.
  show(shape: ShapePlan, landed: Edit | null, more?: readonly Edit[]) {
    const t = performance.now();
    busyFrames = BUSY_FRAMES;
    pace.shown();
    // Mischief's edits are spread over frames. The player's own (a click, a growth piece) draws what it
    // changed and leaves mischief's waiting rebuilds waiting. Undo, redo, abort and a new town draw all now.
    view.setTown(shape, null, { spread: fromMischief || (landed !== null ? 'waiting' : false) });
    life.sync({ shape, dressing: null });
    townShown(shape, landed !== null);
    for (const e of landed ? [landed, ...(more ?? [])] : []) {
      if (e.type === 'placeBlock') signals.emit('blockLanded', e.cell);
      if (e.type === 'eraseBlock') signals.emit('blockRemoved', e.cell);
    }
    townWork += performance.now() - t;
  },
  changed() {
    ui?.sync();
    autosave.schedule();
  },
});

gameNow = game;
const blueprint = createBlueprintSession(game, baseTerrain, () => charterOf(view.stage));

const charterTownId = (): string => keeper.current ?? 'active';

function persistCharter(): void {
  const bridge = charterOf(view.stage);
  if (!autosave.enabled || bridge?.getState().mode !== 'charter') return;
  saveCharterState(storage(), charterTownId(), bridge.getState(), game.world);
}

function persistEmpire(): void {
  const bridge = charterOf(view.stage);
  if (!autosave.enabled || bridge?.getState().mode !== 'charter' || !bridge.getEmpireState) return;
  bridge.syncActiveIslandSnapshot?.(encodeTown(game.world));
  saveEmpireFullState(storage(), charterTownId(), bridge.getEmpireState(), game.world);
}

function restoreEmpire(world: World, resetOnMissing = true): void {
  const bridge = charterOf(view.stage);
  if (!bridge || bridge.getState().mode !== 'charter') return;
  const loaded =
    urlCharterChapter() === null ? loadEmpireFullState(storage(), charterTownId(), world) : null;
  if (loaded) {
    bridge.loadEmpireState?.(loaded);
  } else if (resetOnMissing) {
    bridge.resetEmpireState?.(world.seed);
  }
}

function restoreCharter(world: World, explicit?: LedgerState | null, fallbackFresh = false): void {
  const bridge = charterOf(view.stage);
  if (!bridge || bridge.getState().mode !== 'charter') return;
  const loaded =
    explicit ?? (urlCharterChapter() === null ? loadCharterState(storage(), charterTownId(), world) : null);
  if (!loaded || loaded.mode !== 'charter') {
    if (fallbackFresh && urlCharterChapter() === null) {
      bridge.loadLedger(createInitialLedger('charter', ECONOMY.basePopCap));
    }
    charterSpeed = bridge.getState().speed;
    return;
  }
  bridge.loadLedger(loaded);
  charterSpeed = loaded.speed;
  if (!params.has('season') && !scn?.season) {
    signals.setYear(loaded.year);
    signals.setPhase(loaded.dayPhase);
  }
}

function setCharterMode(nextMode: CharterMode): void {
  const bridge = charterOf(view.stage);
  if (!bridge) return;
  if (nextMode === 'sandbox') {
    cancelAutoBuildQueue();
    activeGuidedPlan = null;
    clearZoneScaffolds();
    if (blueprint.dirty) blueprint.clear();
    view.setGhost(null);
    bridge.setMode('sandbox');
    try {
      raidsOf(view.stage).auto = localStorage.getItem('little-city.raiders') !== 'off';
      mischiefOf(view.stage).rebuild = localStorage.getItem('little-city.rebuild') !== 'off';
    } catch {
      raidsOf(view.stage).auto = true;
      mischiefOf(view.stage).rebuild = true;
    }
    charterGuide?.clear();
    charterHud?.closePopover();
    charterHud?.clearZoneBrush();
    charterBlessings?.reset();
    charterSeaChart?.reset();
    charterScroll?.resetDismissed();
    const url = new URL(location.href);
    url.searchParams.delete('mode');
    url.searchParams.delete('chapter');
    history.replaceState(null, '', url.pathname + url.search + url.hash);
    ui?.sync();
    charterHud?.update();
    charterBlessings?.update();
    charterSeaChart?.update();
    charterScroll?.update();
    charterPieceCard?.update();
    charterZonesOverlay?.update();
    charterRaidFx?.update();
    statsStrip?.hide(!statsOn);
    return;
  }

  const existingCharter = loadCharterState(storage(), charterTownId(), game.world);
  if (!existingCharter || existingCharter.mode !== 'charter') {
    leaving();
    keeper.detach();
    const url = new URL(location.href);
    url.searchParams.set('mode', 'charter');
    url.searchParams.delete('chapter');
    history.replaceState(null, '', url.pathname + url.search + url.hash);
    open(freshIsland(newSeed()), createInitialLedger('charter', ECONOMY.basePopCap));
    charterSpeed = 1;
    statsStrip?.hide(true);
    persistCharter();
    persistEmpire();
    return;
  }

  bridge.setMode('charter');
  blueprint.reset(baseTerrain);
  restoreCharter(game.world, existingCharter, true);
  restoreEmpire(game.world, true);
  charterBlessings?.reset();
  charterSeaChart?.reset();
  charterScroll?.resetDismissed();
  const url = new URL(location.href);
  url.searchParams.set('mode', 'charter');
  url.searchParams.delete('chapter');
  history.replaceState(null, '', url.pathname + url.search + url.hash);
  ui?.sync();
  charterHud?.update();
  charterBlessings?.update();
  charterSeaChart?.update();
  charterScroll?.update();
  charterPieceCard?.update();
  charterZonesOverlay?.update();
  charterRaidFx?.update();
  statsStrip?.hide(true);
  persistCharter();
  persistEmpire();
}

restoreCharter(start.world);
restoreEmpire(start.world);

const ZONE_SCAFFOLD_DURATION_SEC = 1.9;
let cachedZoneScaffoldMesh: MeshData | null = null;
const activeZoneScaffolds: Array<{
  readonly handle: InstanceHandle;
  readonly x: number;
  readonly y: number;
  readonly z: number;
  age: number;
  readonly duration: number;
}> = [];

function getZoneScaffoldMesh(): MeshData {
  if (cachedZoneScaffoldMesh) return cachedZoneScaffoldMesh;
  const b = new MeshBuilder({ ink: 'zone-scaffold' });
  b.setColor(DAMAGE_COLORS.scaffold).setPattern(PATTERN.planks);
  const out = 0.64;
  const poleH = CELL_H + 0.34;
  const poleW = 0.045;
  b.setInk('zone-scaffold-poles');
  for (const sx of [-out, out]) {
    for (const sz of [-out, out]) {
      b.boxAt([sx, 0, sz], [poleW, poleH, poleW]);
    }
  }
  const plankY = CELL_H * 0.72;
  const span = out * 2 + poleW;
  b.setInk('zone-scaffold-planks');
  b.boxAt([0, plankY, -out], [span, 0.04, 0.08]);
  b.boxAt([0, plankY, out], [span, 0.04, 0.08]);
  b.boxAt([-out, plankY, 0], [0.08, 0.04, span]);
  b.boxAt([out, plankY, 0], [0.08, 0.04, span]);
  cachedZoneScaffoldMesh = b.build();
  return cachedZoneScaffoldMesh;
}

function scaffoldMatrix(x: number, y: number, z: number, scaleY: number): Mat4Like {
  return compose(translation(x, y, z), scaling(1, scaleY, 1));
}

function spawnZoneScaffold(cell: CellKey): void {
  const x = keyX(cell) + 0.5;
  const y = keyY(cell) * CELL_H;
  const z = keyZ(cell) + 0.5;
  const handle = view.stage.spawnMesh(getZoneScaffoldMesh(), scaffoldMatrix(x, y, z, 0.12));
  activeZoneScaffolds.push({
    handle,
    x,
    y,
    z,
    age: 0,
    duration: ZONE_SCAFFOLD_DURATION_SEC,
  });
}

function tickZoneScaffolds(dt: number): void {
  if (dt <= 0 || activeZoneScaffolds.length === 0) return;
  for (let i = activeZoneScaffolds.length - 1; i >= 0; i--) {
    const item = activeZoneScaffolds[i]!;
    item.age += dt;
    const t = Math.min(1, item.age / item.duration);
    if (t >= 1) {
      item.handle.release();
      activeZoneScaffolds.splice(i, 1);
      continue;
    }
    let scaleY = 1;
    if (t < 0.16) {
      const u = t / 0.16;
      scaleY = 0.12 + 0.88 * (1 - (1 - u) * (1 - u));
    } else if (t > 0.82) {
      const u = (1 - t) / 0.18;
      scaleY = Math.max(0.05, u * u);
    }
    item.handle.setMatrix(scaffoldMatrix(item.x, item.y, item.z, scaleY));
  }
}

function clearZoneScaffolds(): void {
  while (activeZoneScaffolds.length > 0) {
    activeZoneScaffolds.pop()!.handle.release();
  }
}

const AUTO_BUILD_STEP_SEC = 0.14;
let activeGuidedPlan: GuidedPlan | null = null;
let autoBuildQueue: { readonly edits: Edit[]; timer: number } | null = null;

function cancelAutoBuildQueue(): void {
  autoBuildQueue = null;
}

function emitAutoBuildBatch(batch: readonly Edit[]): void {
  if (batch.length === 0) return;
  const applied = game.editRun(batch);
  if (applied <= 0) return;
  for (const e of batch) {
    if (e.type === 'placeBlock') {
      signals.emit('blockLanded', e.cell);
      spawnZoneScaffold(e.cell);
    }
  }
}

function flushAutoBuildQueue(): void {
  if (!autoBuildQueue) return;
  const remaining = autoBuildQueue.edits.splice(0);
  autoBuildQueue = null;
  if (remaining.length > 0) {
    emitAutoBuildBatch(remaining);
    autosave.flush();
    persistCharter();
  }
}

function tickAutoBuildQueue(dt: number): void {
  if (!autoBuildQueue || dt <= 0) return;
  autoBuildQueue.timer -= dt;
  while (autoBuildQueue && autoBuildQueue.timer <= 0) {
    if (autoBuildQueue.edits.length === 0) {
      autoBuildQueue = null;
      autosave.flush();
      persistCharter();
      charterHud?.update();
      charterScroll?.update();
      charterPieceCard?.update();
      ui?.sync();
      break;
    }
    const first = autoBuildQueue.edits.shift()!;
    const batch: Edit[] = [first];
    if (first.type === 'placeFloor' && autoBuildQueue.edits[0]?.type === 'placeFloor') {
      batch.push(autoBuildQueue.edits.shift()!);
    }
    emitAutoBuildBatch(batch);
    charterHud?.update();
    charterScroll?.update();
    if (autoBuildQueue.edits.length === 0) {
      autoBuildQueue = null;
      autosave.flush();
      persistCharter();
      charterPieceCard?.update();
      ui?.sync();
      break;
    }
    autoBuildQueue.timer += AUTO_BUILD_STEP_SEC;
  }
}

function countShapeShutInHouses(shape: ShapePlan): number {
  const nav = buildNav(shape, { props: [], actors: [], sockets: [], nav: null });
  let shutIn = 0;
  for (const s of shape.structures.values()) {
    if (s.kind !== 'house' || s.cells.length === 0) continue;
    if (usableDoors(nav, s.id).length === 0) shutIn++;
  }
  return shutIn;
}

function hasAdjacentHouse(world: World, terrain: Terrain, cell: CellKey): boolean {
  const x = keyX(cell);
  const z = keyZ(cell);
  for (const [dx, dz] of DIR4) {
    const nx = x + dx;
    const nz = z + dz;
    if (nx < 0 || nx >= SIZE_X || nz < 0 || nz >= SIZE_Z) continue;
    const nh = terrain.height[columnIndex(nx, nz)] ?? 0;
    if (nh < 1) continue;
    if (world.blocks.get(key(nx, nh, nz))?.kind === 'house') return true;
  }
  return false;
}

function connectCharterWorldHooks(): void {
  const bridge = charterOf(view.stage);
  if (!bridge) return;
  bridge.connectWorldHooks({
    regrowTrees(day, count) {
      if (count <= 0) return 0;
      const draftWorld = blueprint.dirty ? blueprint.snapshot().draftWorld : null;
      const blockedCols = new Set<number>();
      if (draftWorld) {
        for (const c of draftWorld.blocks.keys()) blockedCols.add(columnIndex(keyX(c), keyZ(c)));
        for (const c of draftWorld.floors.keys()) blockedCols.add(columnIndex(keyX(c), keyZ(c)));
        for (const e of draftWorld.edges.keys()) {
          const [ca, cb] = edgeCells(e);
          blockedCols.add(columnIndex(keyX(ca), keyZ(ca)));
          if (cb !== NO_CELL) blockedCols.add(columnIndex(keyX(cb), keyZ(cb)));
        }
        if (draftWorld.terrainEdits) {
          for (const col of draftWorld.terrainEdits.keys()) blockedCols.add(col);
        }
      }

      const treeCols = new Set<number>();
      for (const [c, b] of game.world.blocks) {
        if (b.kind === 'tree') treeCols.add(columnIndex(keyX(c), keyZ(c)));
      }

      const t = game.terrain;
      const draftTerrain = draftWorld ? islandOf(draftWorld, blueprint.baseTerrain) : null;
      const candidates: Array<{ cell: number; score: number }> = [];
      for (let z = 1; z < SIZE_Z - 1; z++) {
        for (let x = 1; x < SIZE_X - 1; x++) {
          const col = columnIndex(x, z);
          if (blockedCols.has(col)) continue;
          const h = t.height[col] ?? 0;
          if (h < 1 || h >= 10 || t.material[col] !== MAT.grass) continue;
          const cell = key(x, h, z);
          const edit: Edit = { type: 'placeBlock', cell, kind: 'tree', color: 0, from: null };
          if (!canApply(game.world, t, edit).ok) continue;
          if (draftWorld && draftTerrain && !canApply(draftWorld, draftTerrain, edit).ok) continue;

          let nearTree = false;
          for (let dz = -1; dz <= 1 && !nearTree; dz++) {
            for (let dx = -1; dx <= 1; dx++) {
              if (dx === 0 && dz === 0) continue;
              if (treeCols.has(columnIndex(x + dx, z + dz))) {
                nearTree = true;
                break;
              }
            }
          }
          const r = rand(game.world.seed, 'charter-regrow', day, x, z);
          candidates.push({ cell, score: (nearTree ? 10 : 0) + r });
        }
      }

      candidates.sort((a, b) => b.score - a.score || a.cell - b.cell);
      const edits: Edit[] = [];
      let sim = game.world;
      for (const cand of candidates) {
        if (edits.length >= count) break;
        const edit: Edit = { type: 'placeBlock', cell: cand.cell, kind: 'tree', color: 0, from: null };
        if (!canApply(sim, t, edit).ok) continue;
        sim = applyEdit(sim, t, edit);
        edits.push(edit);
      }
      return edits.length > 0 ? game.amend(edits) : 0;
    },
    repairAllRuins() {
      const edits: Edit[] = [];
      for (const [cell, block] of game.world.blocks) {
        if (isRuin(block.ruin)) {
          edits.push({ type: 'repair', cell });
        }
      }
      return edits.length > 0 ? game.amend(edits) : 0;
    },
    growZones(day, zones, limits) {
      const draftWorld = blueprint.dirty ? blueprint.snapshot().draftWorld : null;
      const blockedCols = draftBlockedColumns(draftWorld);
      const draftTerrain = draftWorld ? islandOf(draftWorld, blueprint.baseTerrain) : null;
      const t = game.terrain;

      let simWorld = game.world;
      const allEdits: Edit[] = [];
      let houses = 0;
      let agro = 0;
      const baselineShutIn = countShapeShutInHouses(game.shape);

      if (limits.residential > 0 && zones.residential.length > 0) {
        const candidates = rankResidentialCandidates(simWorld, t, zones, day, blockedCols);
        for (const cand of candidates) {
          if (houses >= limits.residential) break;
          const candEdits: Edit[] = [];
          let testWorld = simWorld;
          let valid = true;

          for (const pc of cand.pathCells) {
            const pcol = columnIndex(keyX(pc), keyZ(pc));
            if (blockedCols.has(pcol)) {
              valid = false;
              break;
            }
            if (testWorld.floors.get(pc) === 'path') continue;
            const pathEdit: Edit = { type: 'placeFloor', cell: pc, floor: 'path' };
            if (!canApply(testWorld, t, pathEdit).ok) {
              valid = false;
              break;
            }
            if (draftWorld && draftTerrain && !canApply(draftWorld, draftTerrain, pathEdit).ok) {
              valid = false;
              break;
            }
            testWorld = applyEdit(testWorld, t, pathEdit);
            candEdits.push(pathEdit);
          }
          if (!valid) continue;

          const hcol = columnIndex(keyX(cand.houseCell), keyZ(cand.houseCell));
          if (blockedCols.has(hcol)) continue;
          const houseEdit: Edit = {
            type: 'placeBlock',
            cell: cand.houseCell,
            kind: 'house',
            color: 'auto',
            from: null,
          };
          if (!canApply(testWorld, t, houseEdit).ok) continue;
          if (draftWorld && draftTerrain && !canApply(draftWorld, draftTerrain, houseEdit).ok) {
            continue;
          }
          testWorld = applyEdit(testWorld, t, houseEdit);
          candEdits.push(houseEdit);

          // Preview verification: new house must have usable door(s) and zero new shut-ins
          const previewShape = game.preview(testWorld);
          const previewNav = buildNav(previewShape, {
            props: [],
            actors: [],
            sockets: [],
            nav: null,
          });
          const newSid = previewShape.structureAt.get(cand.houseCell);
          if (newSid === undefined || usableDoors(previewNav, newSid).length === 0) continue;
          let previewShutIn = 0;
          for (const s of previewShape.structures.values()) {
            if (s.kind !== 'house' || s.cells.length === 0) continue;
            if (usableDoors(previewNav, s.id).length === 0) previewShutIn++;
          }
          if (previewShutIn > baselineShutIn) continue;

          simWorld = testWorld;
          allEdits.push(...candEdits);
          houses++;
        }
      }

      if (limits.agro > 0 && zones.agro.length > 0) {
        const agroPicks = rankAgroCandidates(simWorld, t, zones, day, limits.agro, blockedCols);
        for (const pick of agroPicks) {
          const pcol = columnIndex(keyX(pick.cell), keyZ(pick.cell));
          if (blockedCols.has(pcol)) continue;

          const makeAgroEdit = (kind: AgroKind): Edit =>
            kind === 'tree'
              ? { type: 'placeBlock', cell: pick.cell, kind: 'tree', color: 0, from: null }
              : { type: 'placeFloor', cell: pick.cell, floor: 'garden' };

          let chosenEdit: Edit | null = null;
          const tryKinds: readonly AgroKind[] =
            pick.kind === 'tree' ? ['tree', 'garden'] : [pick.kind];
          for (const kind of tryKinds) {
            const edit = makeAgroEdit(kind);
            if (!canApply(simWorld, t, edit).ok) continue;
            if (draftWorld && draftTerrain && !canApply(draftWorld, draftTerrain, edit).ok) continue;
            if (kind === 'tree' && hasAdjacentHouse(simWorld, t, pick.cell)) {
              const testWorld = applyEdit(simWorld, t, edit);
              if (countShapeShutInHouses(game.preview(testWorld)) > baselineShutIn) continue;
            }
            chosenEdit = edit;
            break;
          }
          if (!chosenEdit) continue;
          simWorld = applyEdit(simWorld, t, chosenEdit);
          allEdits.push(chosenEdit);
          agro++;
        }
      }

      if (allEdits.length > 0) {
        game.amend(allEdits);
        for (const e of allEdits) {
          if (e.type === 'placeBlock') {
            signals.emit('blockLanded', e.cell);
            if (e.kind === 'house') spawnZoneScaffold(e.cell);
          }
        }
      }
      return { houses, agro };
    },
    exportCurrentIsland: () => ({ townCode: encodeTown(game.world) }),
    createColonyTownCode: (seed: number) => encodeTown(freshIsland(seed).world),
    loadIslandWorld: (payload) => {
      cancelAutoBuildQueue();
      activeGuidedPlan = null;
      clearZoneScaffolds();
      if (blueprint.dirty) blueprint.clear();
      view.setGhost(null);
      charterGuide?.clear();
      charterHud?.closePopover();
      charterHud?.clearZoneBrush();
      raidsOf(view.stage).end();

      const curBridge = charterOf(view.stage);
      if (!curBridge) return false;
      const savedLedger = curBridge.getState();
      const savedEmpire = curBridge.getEmpireState?.();
      const savedSession = curBridge.exportSessionSnapshot?.();
      const savedYear = signals.season.year;
      const savedPhase = signals.time.phase;
      const holding = signals.holding;
      const { seasonHolding, weatherHolding } = signals;

      let next: GameStart | null = null;
      if (payload.townCode) {
        const decoded = decodeTown(payload.townCode);
        if (decoded.ok) next = townOf(decoded.world);
      }
      if (!next) {
        next = freshIsland(payload.seed);
      }

      mischief.detach();
      life.dispose();
      lastDressed = -Infinity;
      pace.reset();
      baseTerrain = next.terrain;
      signals = createSignals(next.world.seed);
      signals.hold(holding);
      if (seasonHolding !== 'run') signals.holdSeason(seasonHolding);
      if (weatherHolding !== 'auto') signals.holdWeather(weatherHolding);
      signals.setYear(savedYear);
      signals.setPhase(savedPhase);

      life = createLife(view.stage, signals);
      game.restart(tiered(next));
      blueprint.reset(baseTerrain);
      connectCharterWorldHooks();
      const nextBridge = charterOf(view.stage);
      if (nextBridge) {
        nextBridge.setMode('charter');
        nextBridge.loadLedger({ ...savedLedger, zones: payload.zones });
        if (savedEmpire) nextBridge.loadEmpireState?.(savedEmpire);
        if (savedSession) nextBridge.importSessionSnapshot?.(savedSession);
        nextBridge.syncActiveIslandSnapshot?.(encodeTown(game.world));
      }
      view.setCamera(homeCamera());

      charterBlessings?.reset();
      charterScroll?.resetDismissed();
      charterHud?.update();
      charterBlessings?.update();
      charterSeaChart?.update();
      charterScroll?.update();
      charterPieceCard?.update();
      charterZonesOverlay?.update();
      charterRaidFx?.setSignals(signals);
      charterRaidFx?.update();
      ui?.sync();

      if (autosave.enabled) {
        keeper.save(game.world);
        persistCharter();
        persistEmpire();
      }
      return true;
    },
  });
}

connectCharterWorldHooks();

// Mischief (design section 13b): what it does reaches the town as ordinary edits, one undo step per act.
// The background piano: the page's, not a town's (it plays on through a new island).
const music = createMusic();

const mischief = mischiefOf(view.stage);
/** Runs one of mischief's edits with its rebuilds spread over frames. */
const spreading = (run: () => void): void => {
  fromMischief = true;
  try {
    run();
  } finally {
    fromMischief = false;
  }
};
mischief.connect({
  begin: () => game.begin(),
  apply: (edits) => spreading(() => game.editAll(edits)),
  end: () => game.end(),
  abort: () => void game.abort(),
  edit: (edits) => spreading(() => game.editAll(edits)),
  amend: (edits) => spreading(() => game.amend(edits)),
});

/** A different town: life and the signals start over with its seed; the held time of day carries across. */
function open(next: GameStart, importedCharter?: LedgerState | null): void {
  cancelAutoBuildQueue();
  activeGuidedPlan = null;
  clearZoneScaffolds();
  const targetMode: CharterMode = importedCharter
    ? importedCharter.mode
    : (charterOf(view.stage)?.getState().mode ?? urlCharterMode());
  const holding = signals.holding;
  mischief.detach();
  const { seasonHolding, weatherHolding } = signals;
  life.dispose();
  // A new island must not wait out the old one's dressing interval and show its props meanwhile.
  lastDressed = -Infinity;
  pace.reset();
  baseTerrain = next.terrain;
  signals = createSignals(next.world.seed);
  signals.hold(holding);
  if (seasonHolding !== 'run') signals.holdSeason(seasonHolding);
  if (weatherHolding !== 'auto') signals.holdWeather(weatherHolding);
  if (targetMode === 'charter' && !params.has('season')) {
    signals.hold('run');
    signals.holdSeason('run');
    signals.setYear(0);
    signals.setPhase(0);
  }
  life = createLife(view.stage, signals);
  game.restart(tiered(next));
  blueprint.reset(baseTerrain);
  connectCharterWorldHooks();
  if (targetMode === 'charter') charterOf(view.stage)?.setMode('charter');
  restoreCharter(next.world, importedCharter, importedCharter === undefined);
  restoreEmpire(next.world, true);
  charterGuide?.clear();
  charterHud?.closePopover();
  charterHud?.clearZoneBrush();
  charterBlessings?.reset();
  charterSeaChart?.reset();
  charterScroll?.resetDismissed();
  charterHud?.update();
  charterBlessings?.update();
  charterSeaChart?.update();
  charterScroll?.update();
  charterPieceCard?.update();
  charterZonesOverlay?.update();
  charterRaidFx?.setSignals(signals);
  charterRaidFx?.update();
  ui?.sync();
}

/** A picture of the town on screen for My towns, if it is a kept town. */
function snap(): void {
  if (!autosave.enabled || keeper.current === null) return;
  const pic = townPicture(canvas, render);
  if (pic) keeper.thumb(pic);
}
/** Before the town on screen gives way to another: its last edits saved, its picture taken. */
function leaving(): void {
  if (!autosave.enabled) return;
  autosave.flush();
  persistCharter();
  persistEmpire();
  snap();
}
/** The world when the last growth finished: growing again over it is another try, not a new town. */
let grownWorld: World | null = null;
const fileName = (name: string): string => `${name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'my-town'}.littlecity`;

function leaveSpecialTown(): void {
  scn = undefined;
  visiting = false;
  autosave.enabled = true;
  const inCharter = charterOf(view.stage)?.getState().mode === 'charter';
  if (location.search || location.hash) {
    history.replaceState(null, '', inCharter ? `${location.pathname}?mode=charter` : location.pathname);
  }
}

function resize(): void {
  view.resize(canvas.clientWidth || window.innerWidth, canvas.clientHeight || window.innerHeight);
}
window.addEventListener('resize', resize);
resize();
const opening = view.getCamera();
/** The whole-island view a new island opens on (Escape with nothing open glides back to it). */
function homeCamera(): CameraPose {
  const c = opening;
  // A phone held upright: pull back so the island's width fits the screen.
  return window.innerWidth < window.innerHeight ? { ...c, zoom: Math.max(0.7, c.zoom * Math.min(1, (window.innerWidth / window.innerHeight) * 1.05)) } : c;
}
view.setCamera(scenarioCamera ?? homeCamera());

function render(): void {
  view.render(signals);
}

ui = createInterface({
  view,
  game,
  language: {
    current: currentLang,
    // The town is saved, the choice remembered, and the page opened again in the new language (the
    // interface is built once, in one language). A ?lang= in the address would win, so it goes.
    choose(lang: Lang) {
      try {
        storage()?.setItem(LANG_KEY, lang);
      } catch {
        // not remembered: this page still changes
      }
      autosave.flush();
      const url = new URL(location.href);
      url.searchParams.set('lang', lang);
      if (storage()?.getItem(LANG_KEY) === lang) url.searchParams.delete('lang');
      // The same address with a #town in it would only move to the anchor: reload it.
      if (url.toString() === location.href) location.reload();
      else location.replace(url.toString());
    },
  },
  stats: {
    get on() {
      return statsOn;
    },
    set(on) {
      statsOn = on;
      statsStrip?.hide(!on);
      try {
        storage()?.setItem(STATS_KEY, on ? 'on' : 'off');
      } catch {
        // No storage: the choice lasts until the page closes.
      }
    },
  },
  time: {
    get holding() {
      return signals.holding;
    },
    hold: (mode) => signals.hold(mode),
    get phase() {
      return signals.time.phase;
    },
    glide: (mode) => signals.glideTime(mode),
    scrub: (phase) => signals.scrubTime(phase),
  },
  seasons: {
    get seasonHolding() {
      return signals.seasonHolding;
    },
    holdSeason: (mode) => signals.holdSeason(mode),
    get year() {
      return signals.season.year;
    },
    glideSeason: (mode) => signals.glideSeason(mode),
    scrubYear: (year) => signals.scrubYear(year),
    get weatherHolding() {
      return signals.weatherHolding;
    },
    holdWeather: (mode) => signals.holdWeather(mode),
  },
  renderNow: render,
  homeCamera,
  newIsland(seed) {
    leaving();
    keeper.detach();
    leaveSpecialTown();
    // A seed found for a kind of island (src/terrain/kinds.ts) was found on the newest generator.
    open(seed === undefined ? freshIsland(newSeed()) : freshIsland(seed, NEW_ISLAND_GEN));
  },
  openTown(world, importedCharter) {
    leaving();
    keeper.detach();
    leaveSpecialTown();
    open(townOf(world), importedCharter);
    autosave.schedule();
    ui?.feedback.toast(t('Town opened. It is in My towns now too.'));
  },
  growing(name, regrow) {
    // Grown over a town built by hand: that town stays as it was in My towns, and this is a new one.
    if (!regrow && autosave.enabled && game.world !== grownWorld && isTown(game.world)) {
      leaving();
      keeper.detach();
    }
    keeper.suggestName(name);
  },
  grown() {
    grownWorld = game.world;
  },
  towns: {
    async list() {
      leaving();
      const towns = await keeper.list();
      return { towns, current: autosave.enabled ? keeper.current : null };
    },
    open(id) {
      leaving();
      const result = keeper.open(id);
      if (!result.ok) return result.reason;
      leaveSpecialTown();
      open(townOf(result.world));
      return null;
    },
    rename: (id, name) => keeper.rename(id, name),
    remove: (id) => keeper.remove(id),
    download(id) {
      void keeper.list().then((all) => {
        const town = all.find((t) => t.id === id);
        if (town) download(new Blob([town.code], { type: 'text/plain' }), fileName(town.name));
      });
    },
  },
  charter: {
    active: () => charterOf(view.stage)?.getState().mode === 'charter',
    blueprint,
    zoneBrush: () => charterHud?.getZoneBrush() ?? null,
    clearZoneBrush: () => charterHud?.clearZoneBrush() ?? false,
    paintZoneAt: (cols, brush) => {
      const bridge = charterOf(view.stage);
      if (!bridge || bridge.getState().mode !== 'charter') return false;
      const changed = bridge.paintZones(cols, brush, game.terrain);
      if (changed) {
        persistCharter();
        charterHud?.update();
        charterZonesOverlay?.update();
      }
      return changed;
    },
    onDraftChange: () => {
      activeGuidedPlan = null;
      charterGuide?.clear();
      charterHud?.update();
      charterPieceCard?.update();
      charterScroll?.update();
    },
    onEscape: () => {
      if (charterScroll?.hasOpenModal() && charterScroll.closeOnEscape()) return true;
      if (charterBlessings?.closeOnEscape()) {
        charterHud?.update();
        return true;
      }
      if (charterSeaChart?.closeOnEscape()) {
        charterHud?.update();
        return true;
      }
      if (charterHud?.closePopover()) return true;
      if (charterHud?.clearZoneBrush()) return true;
      if (charterGuide?.isActive()) {
        cancelCharterGuide();
        return true;
      }
      if (charterScroll?.closeOnEscape()) return true;
      if (blueprint.dirty) {
        blueprint.clear();
        ui?.sync();
        charterHud?.update();
        charterPieceCard?.update();
        return true;
      }
      return false;
    },
    toggleMode: () => {
      const active = charterOf(view.stage)?.getState().mode === 'charter';
      setCharterMode(active ? 'sandbox' : 'charter');
    },
    downloadTown: () => {
      const bridge = charterOf(view.stage);
      if (bridge) downloadCharterTown(game.world, bridge.getState());
    },
  },
});
function syncCharterGuideMetrics(): void {
  if (!charterGuide?.isActive() || !activeGuidedPlan) return;
  if (!blueprint.dirty) {
    charterGuide.updateMetrics(null);
    return;
  }
  const snap = blueprint.snapshot();
  charterGuide.updateMetrics({
    cost: snap.cost,
    affordable: snap.affordable,
    projectedDelta: snap.projectedDelta,
    recipes: snap.recipes,
    hasDraft: true,
  });
}

function cancelCharterGuide(): void {
  activeGuidedPlan = null;
  charterGuide?.clear();
  if (blueprint.dirty) blueprint.clear();
  ui?.sync();
  charterHud?.update();
  charterPieceCard?.update();
  charterScroll?.update();
}

function confirmCharterGuideBuild(): void {
  const bridge = charterOf(view.stage);
  if (!bridge || bridge.getState().mode !== 'charter') return;
  const plan = activeGuidedPlan;

  if (blueprint.dirty) {
    const snap = blueprint.snapshot();
    if (!snap.affordable) {
      const st = bridge.getState();
      ui?.feedback.toast(
        st.materials < snap.cost.netMaterials
          ? t('Not enough timber.')
          : t('Not enough florins.'),
      );
      return;
    }

    const orderedEdits: Edit[] = [];
    if (plan && plan.draftEdits.length > 0) {
      let testWorld = game.world;
      for (const e of plan.draftEdits) {
        if (!canApply(testWorld, game.terrain, e).ok) continue;
        testWorld = applyEdit(testWorld, game.terrain, e);
        orderedEdits.push(e);
      }
    }

    if (orderedEdits.length > 0 && orderedEdits.length === snap.editCount) {
      if (!bridge.applyBlueprintDiff(snap.cost)) {
        ui?.feedback.toast(t('Not enough timber.'));
        return;
      }
      blueprint.clear();
      activeGuidedPlan = null;
      charterGuide?.clear();
      if (plan?.zoneBrush && plan.zoneCols && plan.zoneCols.length > 0) {
        bridge.paintZones(plan.zoneCols, plan.zoneBrush, game.terrain);
        charterZonesOverlay?.update();
      }
      autoBuildQueue = { edits: orderedEdits, timer: 0 };
      tickAutoBuildQueue(0.001);
      ui?.sync();
      charterHud?.update();
      charterPieceCard?.update();
      charterScroll?.update();
      autosave.flush();
      persistCharter();
      ui?.feedback.toast(
        plan?.zoneBrush
          ? t('Auto-build started! Zones painted for ongoing settlement growth.')
          : t('Auto-build started!'),
      );
      return;
    }

    const res = blueprint.commit();
    if (!res.ok) {
      ui?.feedback.toast(
        res.code === 'insufficient_florins' ? t('Not enough florins.') : t('Not enough timber.'),
      );
      return;
    }
    if (plan?.zoneBrush && plan.zoneCols && plan.zoneCols.length > 0) {
      bridge.paintZones(plan.zoneCols, plan.zoneBrush, game.terrain);
      charterZonesOverlay?.update();
    }
    activeGuidedPlan = null;
    charterGuide?.clear();
    ui?.sync();
    charterHud?.update();
    charterPieceCard?.update();
    charterScroll?.update();
    autosave.flush();
    persistCharter();
    ui?.feedback.toast(t('Construction completed.'));
    return;
  }

  if (plan?.zoneBrush && plan.zoneCols && plan.zoneCols.length > 0) {
    bridge.paintZones(plan.zoneCols, plan.zoneBrush, game.terrain);
    charterZonesOverlay?.update();
    activeGuidedPlan = null;
    charterGuide?.clear();
    charterHud?.update();
    charterScroll?.update();
    autosave.flush();
    persistCharter();
    ui?.feedback.toast(t('Zone planned! Settlers will grow this district automatically.'));
    return;
  }

  cancelCharterGuide();
}

function activateCharterGuide(goalId: CharterGoalId): void {
  flushAutoBuildQueue();
  const bridge = charterOf(view.stage);
  if (!bridge || bridge.getState().mode !== 'charter') return;
  const plan = findGuidedPlan(goalId, {
    world: game.world,
    terrain: game.terrain,
    shape: game.shape,
    crowd: crowdOf(view.stage),
    summary: bridge.getSummary(),
  });
  if (blueprint.dirty) blueprint.clear();
  activeGuidedPlan = plan;
  if (plan.draftEdits.length > 0) {
    blueprint.stageAll(plan.draftEdits);
  }
  ui?.tray.select(plan.item);
  if (plan.cell !== null) {
    ui?.glideTo([keyX(plan.cell) + 0.5, keyY(plan.cell), keyZ(plan.cell) + 0.5], 2.2);
  }
  const snap = blueprint.dirty ? blueprint.snapshot() : null;
  charterGuide?.show(plan.cell, plan.banner, plan.draftEdits, {
    areaCols: plan.areaCols,
    zoneBrush: plan.zoneBrush,
    zoneCols: plan.zoneCols,
    terrain: game.terrain,
    metrics: snap
      ? {
          cost: snap.cost,
          affordable: snap.affordable,
          projectedDelta: snap.projectedDelta,
          recipes: snap.recipes,
          hasDraft: true,
        }
      : null,
  });
  ui?.sync();
  charterHud?.update();
  charterPieceCard?.update();
  charterScroll?.update();
}

charterGuide = createCharterGuide({
  root: ui.el,
  view,
  getTerrain: () => game.terrain,
  onConfirmBuild: confirmCharterGuideBuild,
  onCancel: cancelCharterGuide,
});

window.addEventListener(
  'keydown',
  (e) => {
    if (e.isComposing || e.repeat) return;
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.code !== 'Enter') return;
    const target = e.target as HTMLElement | null;
    if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) {
      return;
    }
    if (charterOf(view.stage)?.getState().mode !== 'charter') return;
    if (!charterGuide?.isActive()) return;
    if (
      (ui?.hasOpenPopup() ?? false) ||
      (charterBlessings?.hasOpenModal() ?? false) ||
      (charterSeaChart?.hasOpenModal() ?? false) ||
      (charterScroll?.hasOpenModal() ?? false) ||
      (charterHud?.hasOpenPopover() ?? false)
    ) {
      return;
    }
    e.preventDefault();
    e.stopImmediatePropagation();
    confirmCharterGuideBuild();
  },
  true,
);
charterHud = createCharterHud({
  root: ui.el,
  getBridge: () => charterOf(view.stage),
  blueprint,
  hasOpenModal: () =>
    (ui?.hasOpenPopup() ?? false) ||
    (charterBlessings?.hasOpenModal() ?? false) ||
    (charterSeaChart?.hasOpenModal() ?? false) ||
    (charterScroll?.hasOpenModal() ?? false) ||
    (charterHud?.hasOpenPopover() ?? false),
  getSpeed: () => charterSpeed,
  setSpeed: (s) => {
    charterSpeed = s;
    const bridge = charterOf(view.stage);
    if (bridge) {
      const st = bridge.getState();
      if (st.speed !== s) bridge.loadLedger({ ...st, speed: s });
    }
    if (autosave.enabled && bridge?.getState().mode === 'charter') {
      keeper.save(game.world);
      persistCharter();
    }
  },
  onDraftCommitted: () => {
    const bridge = charterOf(view.stage);
    if (bridge && activeGuidedPlan?.zoneBrush && activeGuidedPlan.zoneCols?.length) {
      bridge.paintZones(activeGuidedPlan.zoneCols, activeGuidedPlan.zoneBrush, game.terrain);
      charterZonesOverlay?.update();
    }
    activeGuidedPlan = null;
    charterGuide?.clear();
    charterPieceCard?.update();
    charterScroll?.update();
    autosave.flush();
    persistCharter();
  },
  onChopTrees: () => activateCharterGuide('chop_trees'),
  onLocateRaid: (pos) => ui?.glideTo([pos[0], pos[1], pos[2]], 2.2),
  onGuideGoal: (goalId) => activateCharterGuide(goalId),
  onStewardChanged: () => {
    if (autosave.enabled && charterOf(view.stage)?.getState().mode === 'charter') {
      keeper.save(game.world);
      persistCharter();
    }
  },
  onUpgradesChanged: () => {
    if (autosave.enabled && charterOf(view.stage)?.getState().mode === 'charter') {
      keeper.save(game.world);
      persistCharter();
    }
  },
  onZoneBrushChange: () => {
    ui?.sync();
  },
  onOpenPendingBlessing: () => {
    charterBlessings?.openPending();
  },
  isSeaChartOpen: () => charterSeaChart?.hasOpenModal() ?? false,
  onToggleSeaChart: () => {
    charterSeaChart?.toggle();
  },
  onDraftMutated: () => {
    ui?.sync();
    charterPieceCard?.update();
  },
  onToast: (msg) => ui?.feedback.toast(msg),
  isDraftSuppressed: () => charterGuide?.isActive() ?? false,
  handleEscapeInHost: true,
});
charterPieceCard = createCharterPieceCard({
  root: ui.el,
  tray: ui.tray,
  isCharter: () => charterOf(view.stage)?.getState().mode === 'charter',
  isDraftOpen: () => blueprint.dirty && !(charterGuide?.isActive() ?? false),
  isGuideOpen: () => charterGuide?.isActive() ?? false,
});
charterZonesOverlay = createCharterZonesOverlay({
  root: ui.el,
  view,
  getZones: () => charterOf(view.stage)?.getZones() ?? createEmptyZones(),
  getTerrain: () => game.terrain,
  isCharter: () => charterOf(view.stage)?.getState().mode === 'charter',
});
charterRaidFx = createCharterRaidFx({
  root: ui.el,
  view,
  getBridge: () => charterOf(view.stage),
  signals,
});
charterScroll = createCharterScroll({
  root: ui.el,
  getBridge: () => charterOf(view.stage),
  activeGoalId: () => activeGuidedPlan?.goalId ?? null,
  onContinueSandbox: () => setCharterMode('sandbox'),
  onRestartCharter: () => {
    leaving();
    keeper.detach();
    leaveSpecialTown();
    open(freshIsland(newSeed()), createInitialLedger('charter', ECONOMY.basePopCap));
    charterSpeed = 1;
    persistCharter();
    persistEmpire();
  },
  onSelectGoal: (goalId) => activateCharterGuide(goalId),
});
charterSeaChart = createCharterSeaChartModal({
  root: ui.el,
  getBridge: () => charterOf(view.stage),
  onBeforeOpen: () => {
    charterHud?.closePopover();
  },
  onExplored: () => {
    if (autosave.enabled && charterOf(view.stage)?.getState().mode === 'charter') {
      keeper.save(game.world);
      persistCharter();
      persistEmpire();
    }
    charterHud?.update();
    charterScroll?.update();
  },
  onStrategyAction: () => {
    if (autosave.enabled && charterOf(view.stage)?.getState().mode === 'charter') {
      keeper.save(game.world);
      persistCharter();
      persistEmpire();
    }
    charterHud?.update();
    charterScroll?.update();
  },
  onIslandSwitched: () => {
    charterHud?.update();
    charterScroll?.update();
    charterZonesOverlay?.update();
  },
  onVisibilityChange: () => {
    charterHud?.update();
  },
  onToast: (msg) => ui?.feedback.toast(msg),
});
charterBlessings = createCharterBlessingsModal({
  root: ui.el,
  getBridge: () => charterOf(view.stage),
  onChosen: () => {
    if (autosave.enabled && charterOf(view.stage)?.getState().mode === 'charter') {
      keeper.save(game.world);
      persistCharter();
    }
    charterHud?.update();
    charterScroll?.update();
  },
  onToast: (msg) => ui?.feedback.toast(msg),
});
if (keeper.savedUnreadable) ui.feedback.toast(t('Your last town could not be opened by this version of Little City. It is kept safe in My towns.'));

// ── analytics (src/app/analytics.ts) ─────────────────────────────────────
const gpu = view.gpu?.() ?? '';
startAnalytics({ scenario: scn !== undefined, gpu });
track('town_opened', { how: shared?.ok ? (visiting ? 'shared_visiting' : 'shared') : saved ? 'saved' : 'new' });
townShown(game.shape, false);

// ── share links ──────────────────────────────────────────────────────────
if (shared && !shared.ok) {
  // A broken link: say so plainly and leave the player's own town as it is (plan Review Focus 2).
  ui.feedback.toast(shared.reason);
  history.replaceState(null, '', location.pathname + location.search);
} else if (shared?.ok && visiting) {
  ui.feedback.banner(t('This is a town someone shared with you.'), [
    {
      label: t('Keep it as mine'),
      primary: true,
      run() {
        track('shared_town_kept');
        keeper.detach();
        leaveSpecialTown();
        autosave.schedule();
      },
    },
    {
      label: t('Back to my town'),
      run() {
        track('shared_town_left');
        leaveSpecialTown();
        const mine = loadTown(storage());
        keeper.current = mine ? storage()?.getItem(ID_KEY) || null : null;
        open(mine ? townOf(mine) : freshIsland(newSeed()));
      },
    },
  ]);
} else if (shared?.ok) {
  // Nobody's town is at stake: the copy simply becomes the player's town.
  leaveSpecialTown();
  autosave.schedule();
}

window.addEventListener('pagehide', () => {
  autosave.flush();
  persistCharter();
  persistEmpire();
});
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') leaving();
});

// ── how sharp ────────────────────────────────────────────────────────────
const qualityParam = params.get('quality');
const levelCount = view.quality?.().levels.length ?? 1;
const automated = (navigator as { webdriver?: boolean }).webdriver === true;
if (qualityParam !== null && qualityParam !== 'auto') view.setQuality?.(Number(qualityParam) | 0);
const governed = levelCount > 1 && (qualityParam === 'auto' || (qualityParam === null && !automated));
// Where it starts: a big screen that would be drawn at four times its pixels starts a step down
// (startLevel), a device that says it is a weak one lower (deviceLevel), and a browser that has been
// here before where it ended up last time (the governor tries a step up when frames are fast).
// ('lc:quality' remembered levels that a frame-rate cap or a passing stall had sent a device to: not read any more.)
const QUALITY_KEY = 'lc:quality.2';
const qualities = view.quality?.().levels ?? [];
/** Levels differ by screen: a level is remembered for this many of them at this pixel ratio. */
const qualityScreen = `${levelCount}@${window.devicePixelRatio}`;
function rememberedLevel(): number {
  const [screen, level] = (storage()?.getItem(QUALITY_KEY) ?? '').split(':');
  return screen === qualityScreen ? Number(level) | 0 : 0;
}
const firstLevel = governed
  ? Math.max(
      startLevel(qualities, canvas.clientWidth || window.innerWidth, canvas.clientHeight || window.innerHeight),
      deviceLevel(qualities, { gpu, memory: (navigator as { deviceMemory?: number }).deviceMemory }),
      rememberedLevel(),
    )
  : 0;
if (firstLevel > 0) view.setQuality?.(firstLevel);
if (qualities[firstLevel]?.rough) slowDevice();
const governor = governed ? createGovernor(levelCount, firstLevel, (i) => qualities[i]?.rough === true) : null;
let lastPose = '';

// ── the frame loop ───────────────────────────────────────────────────────
let last = performance.now();
function frame(now: number): void {
  const real = Math.min(0.1, Math.max(0, (now - last) / 1000));
  frameDrawn(now - last, governor?.level ?? 0);
  if (governor) {
    // A change of sharpness waits for the picture to be moving, where it does not show.
    const c = view.getCamera();
    const pose = `${c.yaw}|${c.pitch}|${c.zoom}|${c.target.join(',')}`;
    const moving = pose !== lastPose || (ui?.fly.active ?? false);
    lastPose = pose;
    const next = governor.frame(now - last, moving, busyFrames > 0, townWork);
    if (next !== null) {
      view.setQuality?.(next);
      if (qualities[next]?.rough) slowDevice();
      try {
        storage()?.setItem(QUALITY_KEY, `${qualityScreen}:${next}`);
      } catch {
        // Storage full or refused: it finds its level again next time.
      }
    }
  }
  townWork = 0;
  if (busyFrames > 0) busyFrames--;
  const rawDt = Math.max(0, (now - last) / 1000);
  last = now;
  const inCharter = charterOf(view.stage)?.getState().mode === 'charter';
  // On a slow device the dressing waits for the piece to be drawn first, and takes only a share of the time;
  // and while a town grows it follows a few times a second, not after every piece.
  const dressFrom = performance.now();
  const ready = pace.due(dressFrom) && dressDue(now, lastDressed, (ui?.growth.active ?? false) || mischief.busy) ? game.poll() : null;
  if (ready) {
    lastDressed = now;
    busyFrames = BUSY_FRAMES;
    view.setDressing(ready.dressing);
    life.sync(ready);
    view.drawSeen?.();
    ui?.dressed(ready.dressing);
    const t = performance.now();
    pace.done(t, t - dressFrom);
    townWork += t - dressFrom;
    // The ghost's shaders are linked once, while idle, not on the first hover over the town.
    if (!ghostQueued) {
      ghostQueued = true;
      const prepare = (): void => view.prepareGhost?.();
      const idle = (globalThis as { requestIdleCallback?: (fn: () => void, o?: { timeout: number }) => number }).requestIdleCallback;
      if (idle) idle(prepare, { timeout: 4000 });
      else setTimeout(prepare, 1500);
    }
  }
  // Fly mode moves the eye on real time (it carries on when the town's clock is held).
  ui?.fly.frame(real);
  // Flames turn to whichever eye draws: fly mode's while flying (its pitch is above the horizon, the
  // orbit camera's below it).
  const eye = view.getEyeCamera();
  const cam = view.getCamera();
  mischief.camera = eye ? { yaw: eye.yaw, pitch: -eye.pitch } : { yaw: cam.yaw, pitch: cam.pitch };
  // A frame that dressed the town makes no mischief edit (the two heavy jobs do not share a frame).
  mischief.holdEdits = ready !== null;
  if (inCharter) {
    const blessingPaused = charterBlessings?.hasOpenModal() ?? false;
    const effectiveSpeed = blessingPaused ? 0 : charterSpeed;
    advanceCharterFrame(rawDt, effectiveSpeed, (stepRaw) => {
      const stepDt = signals.advance(stepRaw);
      life.update(stepDt);
    });
    tickAutoBuildQueue(Math.min(rawDt, 0.1));
    tickZoneScaffolds(Math.min(rawDt, 0.1) * Math.max(1, effectiveSpeed));
  } else {
    const dt = signals.advance(rawDt);
    life.update(dt);
    tickZoneScaffolds(dt);
  }
  mischief.flush();
  mischief.holdEdits = false;
  ui?.beforeRender();
  // A frame that rebuilds what mischief left waiting says nothing of how fast the page draws either.
  if (view.pending() > 0) busyFrames = Math.max(busyFrames, 1);
  render();
  // The loading drawing goes when the dressed town is on screen (on Windows the view may still be waiting for its shaders).
  if (ready) loaderDue = true;
  if (loaderDue && view.started?.() !== false) {
    loaderDue = false;
    dismissLoader();
  }
  ui?.frame();
  const wasBlessingsOpen = charterBlessings?.hasOpenModal() ?? false;
  charterBlessings?.update();
  if (!wasBlessingsOpen && charterBlessings?.hasOpenModal()) {
    persistCharter();
  }
  charterHud?.update();
  charterSeaChart?.update();
  charterScroll?.update();
  syncCharterGuideMetrics();
  charterGuide?.update();
  charterPieceCard?.update();
  charterZonesOverlay?.update();
  charterRaidFx?.update();
  // L57, L63: a note when a wedding, a beach day or another scene is on (one at a time, now and then).
  if (ui) (note ??= sceneNote(ui)).update(view.stage);
  // The strip at the top right: how many live here, how happy they are, something silly.
  if (ui) {
    if (inCharter) {
      statsStrip?.hide(true);
    } else {
      const v = statsWatch.update(view.stage, performance.now());
      // (Watched while hidden too: the town's mood goes on, and what has happened is there when it is shown.)
      if (v && statsOn) (statsStrip ??= createStatsStrip(ui.el)).show(v);
    }
  }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

declare global {
  interface Window {
    __lc?: unknown;
  }
}
window.__lc = {
  view,
  get signals() {
    return signals;
  },
  /** Applies an edit if it is legal; returns whether it was. */
  edit: (e: Edit): boolean => game.edit(e).ok,
  world: (): World => game.world,
  terrain: (): Terrain => game.terrain,
  shape: (): ShapePlan => game.shape,
  game,
  ui,
  autosave,
  keeper,
  mischief,
  /** The raid (src/life/raid): `raids.summon({ at, kind })`, `raids.current`. */
  raids: raidsOf(view.stage),
  music,
  /** How sharp the page is drawn: the level in use and the levels (src/render/quality.ts). */
  quality: () => view.quality?.() ?? null,
  charter: {
    blueprint,
    setMode: setCharterMode,
  },
};
