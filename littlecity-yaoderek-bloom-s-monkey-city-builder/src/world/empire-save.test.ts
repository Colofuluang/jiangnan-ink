import { describe, expect, test } from 'vitest';
import { key } from '@/core/grid';
import { flatTerrain } from '@/scenario';
import { computeWorldHash } from '@/world/charter-save';
import {
  MOTHER_ISLAND_NODE_ID,
  allyCityState,
  createEmptyIslandMonumentStats,
  createInitialEmpireState,
  createSeaChart,
  exploreSeaNode,
  foundColony,
  raidPirateLair,
} from '@/world/empire';
import {
  EMPIRE_SAVE_VERSION,
  empireStorageKey,
  loadEmpireFullState,
  loadEmpireState,
  parseEmpirePayload,
  parseEmpireStatePayload,
  saveEmpireFullState,
  saveEmpireState,
  serializeEmpireChart,
  serializeEmpireState,
} from '@/world/empire-save';
import { encodeTown, type TownStorage } from '@/world/save';
import { applyEdit, emptyWorld } from '@/world/world';

const flat = flatTerrain(4);

function makeSampleWorld(seed = 42) {
  let w = emptyWorld(seed);
  w = applyEdit(w, flat, { type: 'placeBlock', cell: key(10, 1, 10), kind: 'house', color: 1, from: null });
  return w;
}

function makeMemoryStorage(): TownStorage & { map: Map<string, string> } {
  const map = new Map<string, string>();
  return {
    map,
    getItem: (k) => map.get(k) ?? null,
    setItem: (k, v) => {
      map.set(k, v);
    },
  };
}

describe('world/empire-save sidecar persistence & corruption fallback', () => {
  test('saves and loads explored sea chart nodes cleanly via injected TownStorage', () => {
    const storage = makeMemoryStorage();
    const world = makeSampleWorld(108);
    let chart = createSeaChart(world.seed);

    const ring1 = chart.nodes.find((n) => n.ring === 1)!;
    const res1 = exploreSeaNode(chart, ring1.id, 3);
    expect(res1.ok).toBe(true);
    if (!res1.ok) return;
    chart = res1.chart;

    const ring2 = chart.nodes.find((n) => n.ring === 2)!;
    const res2 = exploreSeaNode(chart, ring2.id, 7);
    expect(res2.ok).toBe(true);
    if (!res2.ok) return;
    chart = res2.chart;

    expect(saveEmpireState(storage, 'town-a', chart, world)).toBe(true);
    expect(storage.map.has(empireStorageKey('town-a'))).toBe(true);

    const loaded = loadEmpireState(storage, 'town-a', world);
    expect(loaded).toEqual(chart);

    // Mismatched world discards snapshot safely
    const otherWorld = makeSampleWorld(209);
    expect(loadEmpireState(storage, 'town-a', otherWorld)).toBeNull();
  });

  test('degrades gracefully on corrupt JSON, wrong version, huge rings, and invalid node ids', () => {
    const storage = makeMemoryStorage();
    const world = makeSampleWorld(312);

    // Malformed JSON
    storage.setItem(empireStorageKey('broken'), '{not-valid-json');
    expect(loadEmpireState(storage, 'broken', world)).toBeNull();

    // Missing / throwing storage
    expect(saveEmpireState(null, 'town-a', createSeaChart(1), world)).toBe(false);
    expect(loadEmpireState(null, 'town-a', world)).toBeNull();
    const throwingStorage: TownStorage = {
      getItem: () => {
        throw new Error('denied');
      },
      setItem: () => {
        throw new Error('quota');
      },
    };
    expect(saveEmpireState(throwingStorage, 'town-a', createSeaChart(1), world)).toBe(false);
    expect(loadEmpireState(throwingStorage, 'town-a', world)).toBeNull();

    // Wrong version / missing seed
    expect(parseEmpirePayload({ v: 99, chartSeed: 1 })).toBeNull();
    expect(parseEmpirePayload({ v: EMPIRE_SAVE_VERSION, chartSeed: 'bad' })).toBeNull();

    // Out-of-bounds ring / junk exploredIds are sanitized cleanly instead of throwing or hanging
    const worldHash = computeWorldHash(world);
    const chart = createSeaChart(world.seed);
    const serialized = serializeEmpireChart(chart, worldHash);
    const dirty = {
      ...serialized,
      maxGeneratedRing: 999999999,
      exploredIds: [MOTHER_ISLAND_NODE_ID, 'bad-id', 'ring-1-999', 'ring-1-0', 'ring-1-0'],
      discoveredDays: { 'ring-1-0': 4.8, 'bad-id': 2, [MOTHER_ISLAND_NODE_ID]: -5 },
    };
    const sanitized = parseEmpirePayload(dirty, worldHash);
    expect(sanitized).not.toBeNull();
    expect(sanitized!.exploredIds).toEqual([MOTHER_ISLAND_NODE_ID, 'ring-1-0']);
    expect(sanitized!.discoveredDays['ring-1-0']).toBe(4);
    expect(sanitized!.discoveredDays[MOTHER_ISLAND_NODE_ID]).toBe(1);
    expect(sanitized!.maxGeneratedRing).toBeLessThanOrEqual(128);
  });

  test('saves and loads multi-island colony snapshots & node states, stays backward-compatible with V1 without islands, and discards corrupt townCode', () => {
    const storage = makeMemoryStorage();
    const motherWorld = makeSampleWorld(501);
    const colonyWorld = makeSampleWorld(888);
    const motherCode = encodeTown(motherWorld);
    const colonyCode = encodeTown(colonyWorld);

    // 1. Old Step 19 EmpireSaveV1 (no activeIslandId/nodeStates/islands) loads cleanly via loadEmpireFullState
    const legacyChart = createSeaChart(motherWorld.seed);
    expect(saveEmpireState(storage, 'legacy-town', legacyChart, motherWorld)).toBe(true);
    const loadedLegacy = loadEmpireFullState(storage, 'legacy-town', motherWorld);
    expect(loadedLegacy).not.toBeNull();
    expect(loadedLegacy!.chart).toEqual(legacyChart);
    expect(loadedLegacy!.activeIslandId).toBe(MOTHER_ISLAND_NODE_ID);
    expect(loadedLegacy!.nodeStates).toEqual({});
    expect(loadedLegacy!.islands).toEqual({});

    // 2. Full Step 20 EmpireState with pirate_cleared, allied city_state, and active colony island
    let empire = createInitialEmpireState(motherWorld.seed);
    for (const node of empire.chart.nodes.filter((n) => n.ring === 1)) {
      const exp = exploreSeaNode(empire.chart, node.id, 2);
      if (exp.ok) empire = { ...empire, chart: exp.chart };
    }
    const pirateNode = empire.chart.nodes.find((n) => n.ring === 1 && n.kind === 'pirate_lair')!;
    const cityNode = empire.chart.nodes.find((n) => n.ring === 1 && n.kind === 'city_state')!;
    const fertileNode = empire.chart.nodes.find((n) => n.ring === 1 && n.kind === 'fertile_island')!;

    const raidOk = raidPirateLair(empire, pirateNode.id, 999);
    expect(raidOk.ok).toBe(true);
    if (!raidOk.ok) return;
    empire = raidOk.empire;

    const allyOk = allyCityState(empire, cityNode.id, 999);
    expect(allyOk.ok).toBe(true);
    if (!allyOk.ok) return;
    empire = allyOk.empire;

    const colOk = foundColony(empire, fertileNode.id, 3, colonyCode);
    expect(colOk.ok).toBe(true);
    if (!colOk.ok) return;
    empire = {
      ...colOk.empire,
      activeIslandId: fertileNode.id,
      islands: {
        ...colOk.empire.islands,
        [MOTHER_ISLAND_NODE_ID]: {
          nodeId: MOTHER_ISLAND_NODE_ID,
          seed: motherWorld.seed,
          nameVariant: 0,
          richness: 3,
          townCode: motherCode,
          zones: { residential: [100], agro: [101] },
          dailyNet: { foodNet: 5, timberNet: 2, florinsNet: 9 },
          population: 18,
          monumentStats: createEmptyIslandMonumentStats(),
          foundedDay: 1,
        },
        [fertileNode.id]: {
          ...colOk.empire.islands[fertileNode.id]!,
          zones: { residential: [], agro: [200, 201] },
          dailyNet: { foodNet: 4, timberNet: 6, florinsNet: 0 },
          population: 6,
        },
      },
    };

    // Anchored to active island (colonyWorld)
    expect(saveEmpireFullState(storage, 'empire-a', empire, colonyWorld)).toBe(true);
    expect(loadEmpireFullState(storage, 'empire-a', motherWorld)).toBeNull();
    const loadedFull = loadEmpireFullState(storage, 'empire-a', colonyWorld);
    expect(loadedFull).not.toBeNull();
    expect(loadedFull!.activeIslandId).toBe(fertileNode.id);
    expect(loadedFull!.nodeStates[pirateNode.id]).toBe('pirate_cleared');
    expect(loadedFull!.nodeStates[cityNode.id]).toBe('allied');
    expect(loadedFull!.nodeStates[fertileNode.id]).toBe('colonized');
    expect(loadedFull!.islands[MOTHER_ISLAND_NODE_ID]?.townCode).toBe(motherCode);
    expect(loadedFull!.islands[fertileNode.id]?.townCode).toBe(colonyCode);
    expect(loadedFull!.islands[fertileNode.id]?.dailyNet).toEqual({
      foodNet: 4,
      timberNet: 6,
      florinsNet: 0,
    });

    // 3. Corrupt townCode and invalid nodeStates/activeIslandId are sanitized safely
    const payload = serializeEmpireState(empire, computeWorldHash(colonyWorld));
    const dirty = {
      ...payload,
      activeIslandId: 'ring-99-0',
      nodeStates: {
        ...payload.nodeStates,
        [MOTHER_ISLAND_NODE_ID]: 'vassal',
        [pirateNode.id]: 'colonized', // wrong kind!
      },
      islands: {
        ...payload.islands,
        [fertileNode.id]: {
          ...payload.islands![fertileNode.id]!,
          townCode: 'CORRUPT-NOT-LC',
        },
      },
    };
    const parsedDirty = parseEmpireStatePayload(dirty, computeWorldHash(colonyWorld));
    expect(parsedDirty).not.toBeNull();
    expect(parsedDirty!.activeIslandId).toBe(MOTHER_ISLAND_NODE_ID);
    expect(parsedDirty!.islands[fertileNode.id]).toBeUndefined();
    expect(parsedDirty!.nodeStates[fertileNode.id]).toBeUndefined();
    expect(parsedDirty!.nodeStates[pirateNode.id]).toBeUndefined();
    expect(parsedDirty!.nodeStates[cityNode.id]).toBe('allied');
  });
});
