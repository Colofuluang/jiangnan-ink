import { describe, expect, test } from 'vitest';
import { SIZE_X, columnIndex, edgeOf, key, N } from '@/core/grid';
import { buildNav, usableDoors } from '@/resolve/nav';
import { resolveShape } from '@/resolve/index';
import { flatTerrain } from '@/scenario';
import { applyEdit, emptyWorld } from '@/world/world';
import {
  createEmptyZones,
  draftBlockedColumns,
  extractZoneBoundaryEdges,
  paintZones,
  rankAgroCandidates,
  rankResidentialCandidates,
  sanitizeZones,
  zoneAtColumn,
} from '@/world/zones';

function steppedTerrain() {
  const t = flatTerrain(2);
  // Carve water at column (5, 5) and high peak (>= 10) at (6, 6)
  (t.height as Uint8Array)[columnIndex(5, 5)] = 0;
  (t.height as Uint8Array)[columnIndex(6, 6)] = 10;
  // Create a 1-level step along x >= 15 (height 2) vs x < 15 (height 1)
  for (let z = 10; z <= 18; z++) {
    for (let x = 15; x <= 18; x++) {
      (t.height as Uint8Array)[columnIndex(x, z)] = 2;
    }
  }
  return t;
}

describe('Charter zoning mask, boundaries, and deterministic growth planner', () => {
  test('paints mutually exclusive zones, erases cleanly, and filters water/peaks/out-of-bounds', () => {
    const t = steppedTerrain();
    let z = createEmptyZones();

    const c1 = columnIndex(10, 10);
    const c2 = columnIndex(11, 10);
    const waterCol = columnIndex(5, 5);
    const peakCol = columnIndex(6, 6);
    const borderCol = columnIndex(0, 10);

    // Painting residential ignores water, peak >= 10, and map edge columns
    z = paintZones(z, [c1, c2, waterCol, peakCol, borderCol], 'residential', t);
    expect(z.residential).toEqual([c1, c2]);
    expect(z.agro).toEqual([]);
    expect(zoneAtColumn(z, c1)).toBe('residential');

    // Painting agro over c2 moves c2 out of residential into agro
    const c3 = columnIndex(12, 10);
    z = paintZones(z, [c2, c3], 'agro', t);
    expect(z.residential).toEqual([c1]);
    expect(z.agro).toEqual([c2, c3]);
    expect(zoneAtColumn(z, c2)).toBe('agro');

    // No-op paint preserves reference identity
    expect(paintZones(z, [c2], 'agro', t)).toBe(z);

    // Erase removes from whichever zone owns the column
    z = paintZones(z, [c1, c2], 'erase', t);
    expect(z).toEqual({ residential: [], agro: [c3] });
  });

  test('extracts outer boundary edges accurately without interior duplicates', () => {
    const t = flatTerrain(2);
    const c1 = columnIndex(10, 10);
    const c2 = columnIndex(11, 10);
    const c3 = columnIndex(10, 11);
    const c4 = columnIndex(11, 11);

    // Single tile -> 4 boundary edges
    const one = paintZones(createEmptyZones(), [c1], 'residential', t);
    expect(extractZoneBoundaryEdges(one, t)).toHaveLength(4);

    // 2x1 horizontal strip -> 6 outer edges
    const two = paintZones(one, [c2], 'residential', t);
    expect(extractZoneBoundaryEdges(two, t)).toHaveLength(6);

    // 2x2 square -> 8 outer edges
    const four = paintZones(two, [c3, c4], 'residential', t);
    expect(extractZoneBoundaryEdges(four, t)).toHaveLength(8);

    // Adjacent different zones keep their own outer boundary along the seam
    const split = paintZones(four, [c2, c4], 'agro', t);
    const edges = extractZoneBoundaryEdges(split, t);
    expect(edges.filter((e) => e.kind === 'residential')).toHaveLength(6);
    expect(edges.filter((e) => e.kind === 'agro')).toHaveLength(6);
  });

  test('sanitizes untrusted zone payloads safely', () => {
    expect(sanitizeZones(null)).toEqual({ residential: [], agro: [] });
    expect(sanitizeZones(['bad'])).toEqual({ residential: [], agro: [] });
    expect(
      sanitizeZones({
        residential: [200, 100, 200, -5, SIZE_X * SIZE_X + 1, 1.5],
        agro: [100, 300, 250],
      }),
    ).toEqual({
      residential: [100, 200],
      agro: [250, 300],
    });
  });

  test('rankResidentialCandidates connects to existing path across 1-level steps and avoids draftWorld', () => {
    const t = steppedTerrain();
    let committed = emptyWorld(77);
    // Existing path at (14, 1, 12) right below the step to (15, 2, 12)
    committed = applyEdit(committed, t, {
      type: 'placeFloor',
      cell: key(14, 1, 12),
      floor: 'path',
    });

    const cols = [
      columnIndex(15, 12),
      columnIndex(16, 12),
      columnIndex(17, 12),
    ];
    const zones = paintZones(createEmptyZones(), cols, 'residential', t);

    // Stage an uncommitted house on (16, 2, 12) and fence on (17, 2, 12) in draftWorld
    let draft = applyEdit(committed, t, {
      type: 'placeBlock',
      cell: key(16, 2, 12),
      kind: 'house',
      color: 0,
      from: null,
    });
    draft = applyEdit(draft, t, {
      type: 'placeEdge',
      edge: edgeOf(key(17, 2, 12), N),
      kind: 'fence',
    });

    const blocked = draftBlockedColumns(draft);
    expect(blocked.has(columnIndex(16, 12))).toBe(true);
    expect(blocked.has(columnIndex(17, 12))).toBe(true);

    const cands = rankResidentialCandidates(committed, t, zones, 2, blocked);
    expect(cands).toHaveLength(1);
    expect(cands[0]!.houseCell).toBe(key(15, 2, 12));
    // Must not place on draft columns 16 or 17
    for (const pc of cands[0]!.pathCells) {
      expect(blocked.has(columnIndex(pc & 63, (pc >> 6) & 63))).toBe(false);
    }

    // Determinism check: identical inputs produce identical ranking
    const candsRepeat = rankResidentialCandidates(committed, t, zones, 2, blocked);
    expect(candsRepeat).toEqual(cands);
  });

  test('rankAgroCandidates rotates tree/garden/wheat deterministically, clusters near windmills, and avoids draftWorld columns', () => {
    const t = flatTerrain(2);
    let world = emptyWorld(99);
    const cols = [
      columnIndex(20, 20),
      columnIndex(21, 20),
      columnIndex(22, 20),
      columnIndex(23, 20),
    ];
    const zones = paintZones(createEmptyZones(), cols, 'agro', t);

    // Block (20, 20) via draftWorld terrainEdit
    const draft = applyEdit(world, t, {
      type: 'land',
      up: [columnIndex(20, 20)],
      down: [],
    });
    const blocked = draftBlockedColumns(draft);

    const picks = rankAgroCandidates(world, t, zones, 1, 3, blocked);
    expect(picks).toHaveLength(3);
    expect(picks.map((p) => p.kind).sort()).toEqual(['garden', 'tree', 'wheat']);
    for (const p of picks) {
      expect(blocked.has(columnIndex(p.cell & 63, (p.cell >> 6) & 63))).toBe(false);
    }

    // Determinism check
    expect(rankAgroCandidates(world, t, zones, 1, 3, blocked)).toEqual(picks);

    // Committing tree + garden causes the next pick to balance with wheat
    const h21 = t.height[columnIndex(21, 20)]!;
    const h22 = t.height[columnIndex(22, 20)]!;
    world = applyEdit(world, t, {
      type: 'placeBlock',
      cell: key(21, h21, 20),
      kind: 'tree',
      color: 0,
      from: null,
    });
    world = applyEdit(world, t, {
      type: 'placeFloor',
      cell: key(22, h22, 20),
      floor: 'garden',
    });
    const balancePick = rankAgroCandidates(world, t, zones, 1, 1, blocked);
    expect(balancePick).toHaveLength(1);
    expect(balancePick[0]?.kind).toBe('wheat');

    // Single-pick 3-way rotation across consecutive days on an empty zone
    const emptyAgro = emptyWorld(99);
    const day1 = rankAgroCandidates(emptyAgro, t, zones, 1, 1, blocked)[0]?.kind;
    const day2 = rankAgroCandidates(emptyAgro, t, zones, 2, 1, blocked)[0]?.kind;
    const day3 = rankAgroCandidates(emptyAgro, t, zones, 3, 1, blocked)[0]?.kind;
    expect(new Set([day1, day2, day3]).size).toBe(3);

    // Placing a windmill near a 2x3 agro patch clusters garden tiles into a resolved wheat-field (never sports 'field')
    let millWorld = applyEdit(emptyWorld(12), t, {
      type: 'placeBlock',
      cell: key(25, 1, 25),
      kind: 'windmill',
      color: 0,
      from: null,
    });
    const millAgroCols: number[] = [];
    for (let z = 24; z <= 26; z++) {
      for (let x = 26; x <= 27; x++) {
        millAgroCols.push(columnIndex(x, z));
      }
    }
    const millZones = paintZones(createEmptyZones(), millAgroCols, 'agro', t);
    for (let step = 1; step <= 3; step++) {
      const batch = rankAgroCandidates(millWorld, t, millZones, step, 2);
      for (const item of batch) {
        millWorld = applyEdit(
          millWorld,
          t,
          item.kind === 'tree'
            ? { type: 'placeBlock', cell: item.cell, kind: 'tree', color: 0, from: null }
            : { type: 'placeFloor', cell: item.cell, floor: 'garden' },
        );
      }
    }
    expect([...millWorld.floors.values()].every((f) => f === 'garden')).toBe(true);
    const resolved = resolveShape(millWorld, t, {});
    expect([...resolved.roles.values()].some((r) => r.role === 'wheat-field')).toBe(true);
  });

  test('residential candidates connect path and keep buildNav usableDoors non-shutIn', () => {
    const t = flatTerrain(1);
    let world = emptyWorld(55);
    world = applyEdit(world, t, {
      type: 'placeFloor',
      cell: key(10, 1, 12),
      floor: 'path',
    });
    const zones = paintZones(
      createEmptyZones(),
      [columnIndex(11, 12), columnIndex(12, 12), columnIndex(11, 13)],
      'residential',
      t,
    );
    const cands = rankResidentialCandidates(world, t, zones, 1);
    expect(cands.length).toBeGreaterThan(0);

    const cand = cands[0]!;
    for (const pc of cand.pathCells) {
      world = applyEdit(world, t, { type: 'placeFloor', cell: pc, floor: 'path' });
    }
    world = applyEdit(world, t, {
      type: 'placeBlock',
      cell: cand.houseCell,
      kind: 'house',
      color: 'auto',
      from: null,
    });
    const shape = resolveShape(world, t, {});
    const nav = buildNav(shape, { props: [], actors: [], sockets: [], nav: null });
    const sid = shape.structureAt.get(cand.houseCell)!;
    expect(usableDoors(nav, sid).length).toBeGreaterThan(0);
  });
});
