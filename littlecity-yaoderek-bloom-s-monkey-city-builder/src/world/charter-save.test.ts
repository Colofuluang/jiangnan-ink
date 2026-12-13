import { describe, expect, test } from 'vitest';
import { key } from '@/core/grid';
import { flatTerrain } from '@/scenario';
import {
  charterStorageKey,
  charterTownFileText,
  computeWorldHash,
  loadCharterState,
  parseCharterPayload,
  readCharterTownFile,
  saveCharterState,
} from '@/world/charter-save';
import { createDefaultUpgrades, createInitialLedger, type LedgerState } from '@/world/ledger';
import { createEmptyZones } from '@/world/zones';
import { encodeTown, readTownFile, townFileText, type TownStorage } from '@/world/save';
import { applyEdit, emptyWorld } from '@/world/world';

const flat = flatTerrain(4);

function makeSampleWorld(seed = 42) {
  let w = emptyWorld(seed);
  w = applyEdit(w, flat, { type: 'placeBlock', cell: key(10, 1, 10), kind: 'house', color: 2, from: null });
  w = applyEdit(w, flat, { type: 'placeBlock', cell: key(11, 1, 10), kind: 'tower', color: 1, from: null });
  w = applyEdit(w, flat, { type: 'placeFloor', cell: key(10, 1, 11), floor: 'plaza' });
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

describe('charter .town envelope round-trip & compatibility', () => {
  test('charterTownFileText is readable by both vanilla readTownFile and readCharterTownFile', () => {
    const world = makeSampleWorld(77);
    const ledger: LedgerState = {
      mode: 'charter',
      day: 4,
      year: 0.31,
      dayPhase: 0.12,
      speed: 2,
      provisions: 54,
      materials: 38,
      florins: 62,
      prosperity: 76,
      chapter: 2,
      lowProsperitySeconds: 12.5,
      peakedPopulation: 18,
      effectiveCap: 58,
      raidedOnce: true,
      steward: { autoFeed: true, autoRepair: false, autoRepel: true },
      zones: { residential: [500, 501], agro: [600, 601] },
      upgrades: { district: 2, workshop: 1, artillery: 3 },
      raidWave: 3,
      raidClearedWaves: 2,
      raidCountdownSec: 120,
      raidEarlyBonusActive: true,
      raidKillsTotal: 14,
      raidSunkTotal: 2,
      blessings: ['twin_volley', 'bazaar_mint'],
      pendingBlessings: [['eagle_watch', 'trade_leverage', 'bell_conversion']],
      triggeredBlessingTiers: [2],
    };

    const text = charterTownFileText(world, ledger);
    const vanilla = readTownFile(text);
    expect(vanilla.ok).toBe(true);
    if (vanilla.ok) {
      expect(vanilla.world).toEqual(world);
    }

    const extended = readCharterTownFile(text);
    expect(extended.ok).toBe(true);
    if (extended.ok) {
      expect(extended.world).toEqual(world);
      expect(extended.charter).toEqual(ledger);
    }
  });

  test('vanilla .town file and bare share codes degrade cleanly to charter: null', () => {
    const world = makeSampleWorld(13);

    const fromVanillaFile = readCharterTownFile(townFileText(world));
    expect(fromVanillaFile.ok).toBe(true);
    if (fromVanillaFile.ok) {
      expect(fromVanillaFile.world).toEqual(world);
      expect(fromVanillaFile.charter).toBeNull();
    }

    const fromShareCode = readCharterTownFile(encodeTown(world));
    expect(fromShareCode.ok).toBe(true);
    if (fromShareCode.ok) {
      expect(fromShareCode.world).toEqual(world);
      expect(fromShareCode.charter).toBeNull();
    }

    const fromInvalid = readCharterTownFile('not-a-valid-town');
    expect(fromInvalid.ok).toBe(false);
  });

  test('discards charter payload when worldHash mismatches town while preserving decoded world', () => {
    const worldA = makeSampleWorld(101);
    const worldB = makeSampleWorld(202);
    const text = charterTownFileText(worldA, createInitialLedger('charter'));
    const parsed = JSON.parse(text) as { littleCity: number; town: string; charter: Record<string, unknown> };
    parsed.town = encodeTown(worldB);

    const result = readCharterTownFile(JSON.stringify(parsed));
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.world).toEqual(worldB);
      expect(result.charter).toBeNull();
    }
  });

  test('sanitizes corrupt or partial charter payloads without throwing', () => {
    expect(parseCharterPayload(null)).toBeNull();
    expect(parseCharterPayload(['not', 'object'])).toBeNull();
    expect(parseCharterPayload({ v: 2 })).toBeNull();
    expect(parseCharterPayload({ v: 1, worldHash: 'bad' }, 123)).toBeNull();

    const world = makeSampleWorld(5);
    const hash = computeWorldHash(world);
    const sanitized = parseCharterPayload(
      {
        v: 1,
        worldHash: hash,
        mode: 'invalid-mode',
        day: -5,
        year: Number.NaN,
        dayPhase: 1.25,
        speed: 99,
        provisions: -10,
        materials: 'bad',
        florins: 42.9,
        prosperity: 250,
        chapter: 9,
        lowProsperitySeconds: -3,
        peakedPopulation: 8.7,
        effectiveCap: -1,
        raidedOnce: 'yes',
      },
      hash,
    );

    expect(sanitized).toEqual({
      mode: 'charter',
      day: 1,
      year: 0,
      dayPhase: 0.25,
      speed: 1,
      provisions: 0,
      materials: 45,
      florins: 42,
      prosperity: 100,
      chapter: 1,
      lowProsperitySeconds: 0,
      peakedPopulation: 8,
      effectiveCap: 0,
      raidedOnce: false,
      steward: { autoFeed: false, autoRepair: false, autoRepel: false },
      zones: createEmptyZones(),
      upgrades: createDefaultUpgrades(),
      raidWave: 0,
      raidClearedWaves: 0,
      raidCountdownSec: 180,
      raidEarlyBonusActive: false,
      raidKillsTotal: 0,
      raidSunkTotal: 0,
      blessings: [],
      pendingBlessings: [],
      triggeredBlessingTiers: [],
    });
  });

  test('loads legacy v1 charter payload omitting steward, zones, and upgrades with Lv.0 defaults', () => {
    const world = makeSampleWorld(19);
    const hash = computeWorldHash(world);
    const legacy = {
      v: 1,
      worldHash: hash,
      mode: 'charter',
      day: 7,
      year: 0.5,
      dayPhase: 0.3,
      speed: 1,
      provisions: 40,
      materials: 30,
      florins: 25,
      prosperity: 70,
      chapter: 2,
      lowProsperitySeconds: 0,
      peakedPopulation: 14,
      effectiveCap: 60,
      raidedOnce: false,
    };
    const loaded = parseCharterPayload(legacy, hash);
    expect(loaded?.chapter).toBe(2);
    expect(loaded?.steward).toEqual({ autoFeed: false, autoRepair: false, autoRepel: false });
    expect(loaded?.zones).toEqual({ residential: [], agro: [] });
    expect(loaded?.upgrades).toEqual({ district: 0, workshop: 0, artillery: 0 });
    expect(loaded?.raidWave).toBe(0);
    expect(loaded?.raidClearedWaves).toBe(0);
    expect(loaded?.raidCountdownSec).toBe(180);
    expect(loaded?.raidEarlyBonusActive).toBe(false);
    expect(loaded?.raidKillsTotal).toBe(0);
    expect(loaded?.raidSunkTotal).toBe(0);
    expect(loaded?.blessings).toEqual([]);
    expect(loaded?.pendingBlessings).toEqual([]);
    expect(loaded?.triggeredBlessingTiers).toEqual([]);
  });

  test('sanitizes corrupt blessing lists, pending offers, and triggered tiers cleanly', () => {
    const world = makeSampleWorld(35);
    const hash = computeWorldHash(world);
    const loaded = parseCharterPayload(
      {
        v: 1,
        worldHash: hash,
        mode: 'charter',
        blessings: ['twin_volley', 'not_real', 'twin_volley', 'blood_bounty'],
        pendingBlessings: [
          ['twin_volley', 'eagle_watch', 'bazaar_mint'],
          ['bad_id'],
          ['bazaar_mint', 'bell_conversion'],
        ],
        triggeredBlessingTiers: [1, 2, 2, 5, 3, 'x'],
      },
      hash,
    );
    expect(loaded?.blessings).toEqual(['twin_volley', 'blood_bounty']);
    expect(loaded?.pendingBlessings).toEqual([
      ['eagle_watch', 'bazaar_mint'],
      ['bell_conversion'],
    ]);
    expect(loaded?.triggeredBlessingTiers).toEqual([2, 3]);
  });

  test('sanitizes corrupt upgrades payloads to Lv.0..3 bounds', () => {
    const world = makeSampleWorld(31);
    const hash = computeWorldHash(world);
    const loaded = parseCharterPayload(
      {
        v: 1,
        worldHash: hash,
        mode: 'charter',
        upgrades: { district: 9, workshop: -1, artillery: 2.8 },
      },
      hash,
    );
    expect(loaded?.upgrades).toEqual({ district: 3, workshop: 0, artillery: 2 });
  });

  test('sanitizes corrupt zones payloads while preserving valid mutually exclusive columns', () => {
    const world = makeSampleWorld(27);
    const hash = computeWorldHash(world);
    const loaded = parseCharterPayload(
      {
        v: 1,
        worldHash: hash,
        mode: 'charter',
        zones: {
          residential: [105, 100, 105, -1, 99999, 'bad'],
          agro: [100, 205, 202, 202.5],
        },
      },
      hash,
    );
    expect(loaded?.zones).toEqual({
      residential: [100, 105],
      agro: [202, 205],
    });
  });
});

describe('sidecar TownStorage persistence', () => {
  test('saves and loads per-town snapshots with optional expectedWorld hash verification', () => {
    const storage = makeMemoryStorage();
    const worldA = makeSampleWorld(1);
    const worldB = makeSampleWorld(2);
    const ledger = {
      ...createInitialLedger('charter'),
      florins: 88,
      raidedOnce: true,
      zones: { residential: [550], agro: [650, 651] },
    };

    expect(saveCharterState(storage, 'town-a', ledger, worldA)).toBe(true);
    expect(storage.map.has(charterStorageKey('town-a'))).toBe(true);

    expect(loadCharterState(storage, 'town-a', worldA)).toEqual(ledger);
    expect(loadCharterState(storage, 'town-a')).toEqual(ledger);
    expect(loadCharterState(storage, 'town-a', worldB)).toBeNull();
    expect(loadCharterState(storage, 'town-b', worldA)).toBeNull();
  });

  test('never throws when storage is null, throws, or contains corrupt JSON', () => {
    const world = makeSampleWorld(9);
    const ledger = createInitialLedger('charter');
    expect(saveCharterState(null, 'town-x', ledger, world)).toBe(false);
    expect(saveCharterState(undefined, '', ledger, world)).toBe(false);
    expect(loadCharterState(null, 'town-x', world)).toBeNull();

    const brokenStorage: TownStorage = {
      getItem: () => '{broken json',
      setItem: () => {
        throw new Error('QuotaExceededError');
      },
    };
    expect(saveCharterState(brokenStorage, 'town-x', ledger, world)).toBe(false);
    expect(loadCharterState(brokenStorage, 'town-x', world)).toBeNull();
  });
});
