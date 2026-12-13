import { describe, expect, test } from 'vitest';
import { key } from '@/core/grid';
import { flatTerrain } from '@/scenario';
import { computeWorldHash } from '@/world/charter-save';
import { MOTHER_ISLAND_NODE_ID, createSeaChart, exploreSeaNode } from '@/world/empire';
import {
  EMPIRE_SAVE_VERSION,
  empireStorageKey,
  loadEmpireState,
  parseEmpirePayload,
  saveEmpireState,
  serializeEmpireChart,
} from '@/world/empire-save';
import type { TownStorage } from '@/world/save';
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
});
