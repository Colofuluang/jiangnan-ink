import { describe, expect, test } from 'vitest';
import { edgeKey, key } from '@/core/grid';
import { allStyles } from '@/core/style';
import type { Block, World } from '@/core/world';
import { ECONOMY, blockCost, edgeCost, floorCost } from '@/style/economy';
import {
  applySmithyDiscount,
  canAffordBlueprint,
  checkOutcome,
  computeDailyProvisionsConsumption,
  computeStorageCaps,
  createInitialLedger,
  diffBlueprintCost,
  evaluateChapter,
  type TownSummary,
} from '@/world/ledger';
import { emptyWorld } from '@/world/world';

function withBlocks(w: World, entries: Array<[number, Block]>): World {
  return { ...w, blocks: new Map(entries) };
}

function makeSummary(overrides: Partial<TownSummary> = {}): TownSummary {
  return {
    barns: 0,
    warehouses: 0,
    smithies: 0,
    population: 10,
    shutInCount: 0,
    ruinCount: 0,
    hasWell: false,
    hasFishingChain: false,
    hasQuay: false,
    hasMarketPlaza: false,
    hasBreadChain: false,
    hasCathedralOrKeep: false,
    festivalOrWeddingTriggered: false,
    ...overrides,
  };
}

describe('economy style and piece costs', () => {
  test('registers flat numeric economy style', () => {
    expect(ECONOMY.initProvisions).toBe(35);
    expect(ECONOMY.initMaterials).toBe(45);
    expect(ECONOMY.initFlorins).toBe(20);
    expect(ECONOMY.initProsperity).toBe(60);
    expect(allStyles().some((m) => m.name === 'economy')).toBe(true);
  });

  test('computes tiered block, floor and edge costs', () => {
    expect(blockCost('fence')).toEqual({ materials: 1, florins: 0 });
    expect(blockCost('wall')).toEqual({ materials: 1, florins: 0 });
    expect(blockCost('house')).toEqual({ materials: 3, florins: 0 });
    expect(blockCost('tree')).toEqual({ materials: 3, florins: 0 });
    expect(blockCost('tower')).toEqual({ materials: 5, florins: 0 });
    expect(blockCost('lighthouse')).toEqual({ materials: 5, florins: 0 });
    expect(blockCost('marble')).toEqual({ materials: 8, florins: 5 });
    expect(floorCost('plaza')).toEqual({ materials: 1, florins: 0 });
    expect(edgeCost('wall')).toEqual({ materials: 1, florins: 0 });
  });
});

describe('ledger caps and smithy discounts', () => {
  test('computes storage caps from barns and warehouses', () => {
    expect(computeStorageCaps({ barns: 0, warehouses: 0 })).toEqual({ provisions: 60, materials: 80 });
    expect(computeStorageCaps({ barns: 2, warehouses: 1 })).toEqual({ provisions: 340, materials: 230 });
  });

  test('applies smithy discount (-15% per stack, max 2 stacks, floor 1)', () => {
    expect(applySmithyDiscount(0, 2)).toBe(0);
    expect(applySmithyDiscount(1, 2)).toBe(1);
    expect(applySmithyDiscount(10, 0)).toBe(10);
    expect(applySmithyDiscount(10, 1)).toBe(8);
    expect(applySmithyDiscount(10, 2)).toBe(7);
    expect(applySmithyDiscount(10, 5)).toBe(7);
    // Multiplicative stacking: 2 smithies (0.70) * Royal Builders -25% (0.75) = 0.525 > 0.50 (no arbitrage)
    expect(applySmithyDiscount(100, 2, 0.25)).toBe(52);
    expect(applySmithyDiscount(10, 2, 0.25)).toBe(5);
  });
});

describe('diffBlueprintCost', () => {
  const base = emptyWorld(1);

  test('draft add then revert equals zero net cost', () => {
    const draft = withBlocks(base, [[key(10, 1, 10), { kind: 'house', color: 0, rot: 0, seq: 1 }]]);
    const reverted = base;
    expect(diffBlueprintCost(base, draft)).toEqual({
      grossMaterials: 3,
      discountedMaterials: 3,
      refundMaterials: 0,
      netMaterials: 3,
      florins: 0,
      terrainSteps: 0,
    });
    expect(diffBlueprintCost(base, reverted)).toEqual({
      grossMaterials: 0,
      discountedMaterials: 0,
      refundMaterials: 0,
      netMaterials: 0,
      florins: 0,
      terrainSteps: 0,
    });
  });

  test('erasing native trees, buildings, and marble refunds 50% materials and zero florins', () => {
    const committed = withBlocks(base, [
      [key(10, 1, 10), { kind: 'tree', color: 0, rot: 0, seq: 1 }],
      [key(11, 1, 10), { kind: 'tower', color: 0, rot: 0, seq: 2 }],
      [key(12, 1, 10), { kind: 'marble', color: 0, rot: 0, seq: 3 }],
    ]);
    // floor(3*0.5)=1 + floor(5*0.5)=2 + floor(8*0.5)=4 => 7 materials, 0 florins
    expect(diffBlueprintCost(committed, base)).toEqual({
      grossMaterials: 0,
      discountedMaterials: 0,
      refundMaterials: 7,
      netMaterials: -7,
      florins: 0,
      terrainSteps: 0,
    });
  });

  test('handles same-cell kind upgrade, downgrade, and cosmetic edits without exploit', () => {
    const committed = withBlocks(base, [
      [key(10, 1, 10), { kind: 'house', color: 0, rot: 0, seq: 1 }],
      [key(11, 1, 10), { kind: 'marble', color: 0, rot: 0, seq: 2 }],
      [key(12, 1, 10), { kind: 'house', color: 1, rot: 0, seq: 3, style: 1 }],
    ]);
    const draft = withBlocks(base, [
      [key(10, 1, 10), { kind: 'marble', color: 0, rot: 0, seq: 1 }], // +5m, +5f
      [key(11, 1, 10), { kind: 'house', color: 0, rot: 0, seq: 2 }], // downgrade: floor((8-3)*0.5)=+2 refund, 0 florin refund
      [key(12, 1, 10), { kind: 'house', color: 4, rot: 2, seq: 3, style: 3 }], // cosmetic: 0
    ]);
    expect(diffBlueprintCost(committed, draft)).toEqual({
      grossMaterials: 5,
      discountedMaterials: 5,
      refundMaterials: 2,
      netMaterials: 3,
      florins: 5,
      terrainSteps: 0,
    });
  });

  test('prices floors and edges accurately', () => {
    const draft: World = {
      ...base,
      floors: new Map([
        [key(10, 1, 10), 'plaza'],
        [key(11, 1, 10), 'field'],
      ]),
      edges: new Map([[edgeKey(10, 1, 10, 'E'), 'wall']]),
    };
    expect(diffBlueprintCost(base, draft)).toEqual({
      grossMaterials: 3,
      discountedMaterials: 3,
      refundMaterials: 0,
      netMaterials: 3,
      florins: 0,
      terrainSteps: 0,
    });
  });

  test('charges terrainEdits against baseTerrainHeight with zero refund when reverted after commit', () => {
    const col = 10 + 10 * 48;
    const baseHeight: Record<number, number> = { [col]: 2 };

    // Raising from base 2 to 4 in draft: 2 steps -> 4 materials
    const raised: World = { ...base, terrainEdits: new Map([[col, 4]]) };
    expect(diffBlueprintCost(base, raised, 0, baseHeight)).toEqual({
      grossMaterials: 4,
      discountedMaterials: 4,
      refundMaterials: 0,
      netMaterials: 4,
      florins: 0,
      terrainSteps: 2,
    });

    // Lowering committed height 4 back down to base 2 (map entry removed): 2 steps -> +4 materials, 0 refund
    expect(diffBlueprintCost(raised, base, 0, baseHeight)).toEqual({
      grossMaterials: 4,
      discountedMaterials: 4,
      refundMaterials: 0,
      netMaterials: 4,
      florins: 0,
      terrainSteps: 2,
    });
  });

  test('applies smithy discount to grossMaterials before subtracting refundMaterials', () => {
    const committed = withBlocks(base, [[key(10, 1, 10), { kind: 'house', color: 0, rot: 0, seq: 1 }]]);
    const draft = withBlocks(base, [
      [key(11, 1, 10), { kind: 'tower', color: 0, rot: 0, seq: 2 }],
      [key(12, 1, 10), { kind: 'tower', color: 0, rot: 0, seq: 3 }],
    ]);
    // gross=10, 2 smithies (-30%) -> discounted=7, refund=1 -> net=6
    const diff = diffBlueprintCost(committed, draft, 2);
    expect(diff).toEqual({
      grossMaterials: 10,
      discountedMaterials: 7,
      refundMaterials: 1,
      netMaterials: 6,
      florins: 0,
      terrainSteps: 0,
    });
    expect(canAffordBlueprint({ materials: 6, florins: 0 }, diff)).toBe(true);
    expect(canAffordBlueprint({ materials: 5, florins: 0 }, diff)).toBe(false);
  });
});

describe('consumption, chapters, and win/loss outcomes', () => {
  test('winter coldness multiplies provisions consumption by 1.5x', () => {
    expect(computeDailyProvisionsConsumption(10, 0.2)).toBe(10);
    expect(computeDailyProvisionsConsumption(10, 0.8)).toBe(15);
    expect(computeDailyProvisionsConsumption(11, 0.8)).toBe(17);
  });

  test('advances chapters monotonically from 1 to 4', () => {
    const ledger = createInitialLedger('charter');
    expect(evaluateChapter(ledger, makeSummary())).toBe(1);

    const ch1Done = makeSummary({ population: 12, hasWell: true, hasFishingChain: true, shutInCount: 0 });
    expect(evaluateChapter(ledger, ch1Done)).toBe(2);

    ledger.chapter = 2;
    ledger.florins = 60;
    const ch2Done = makeSummary({ hasQuay: true });
    expect(evaluateChapter(ledger, ch2Done)).toBe(3);

    ledger.chapter = 3;
    ledger.provisions = 120;
    ledger.raidedOnce = true;
    const ch3Done = makeSummary({ hasBreadChain: true, ruinCount: 0 });
    expect(evaluateChapter(ledger, ch3Done)).toBe(4);
  });

  test('evaluates victory and defeat conditions accurately', () => {
    const ledger = createInitialLedger('charter');
    expect(checkOutcome(ledger, makeSummary({ population: 0 }))).toBe('playing');

    ledger.peakedPopulation = 6;
    expect(checkOutcome(ledger, makeSummary({ population: 0 }))).toBe('defeat_depopulated');

    ledger.peakedPopulation = 15;
    ledger.lowProsperitySeconds = 960;
    expect(checkOutcome(ledger, makeSummary({ population: 10 }))).toBe('defeat_unrest');

    ledger.lowProsperitySeconds = 0;
    ledger.chapter = 4;
    ledger.prosperity = 75;
    expect(
      checkOutcome(
        ledger,
        makeSummary({
          population: 20,
          hasCathedralOrKeep: true,
          festivalOrWeddingTriggered: true,
        }),
      ),
    ).toBe('victory');
  });
});
