import { describe, expect, test } from 'vitest';
import { edgeKey, key } from '@/core/grid';
import { allStyles } from '@/core/style';
import type { Block, World } from '@/core/world';
import { ECONOMY, blockCost, edgeCost, floorCost } from '@/style/economy';
import { computeBlessingEffects } from '@/world/blessings';
import {
  applySmithyDiscount,
  canAffordBlueprint,
  canAffordUpgrade,
  checkOutcome,
  computeDailyProvisionsConsumption,
  computeMonumentMultiplier,
  computeNextRaidInterval,
  computeRaidLoot,
  computeStorageCaps,
  computeTotalUpgradesUpkeep,
  createDefaultUpgrades,
  createInitialLedger,
  diffBlueprintCost,
  evaluateChapter,
  evaluateCitizenTier,
  getDistrictTaxMultiplier,
  getRaidWaveConfig,
  getUpgradeCost,
  getUpgradeDailyUpkeep,
  getWorkshopOutputMultiplier,
  sanitizeUpgrades,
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
    hasMarketStall: false,
    hasGreenery: false,
    hasPavedRoad: false,
    hasSecurity: false,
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

  test('evaluates 4-tier citizen demands, food multipliers, morale caps, and tax multipliers', () => {
    // Tier 1 (1..12): 1.0x food, no morale cap even without well
    const t1 = evaluateCitizenTier(makeSummary({ population: 12, hasWell: false }));
    expect(t1.tier).toBe(1);
    expect(t1.foodMultiplier).toBe(1);
    expect(t1.moraleCap).toBe(100);
    expect(t1.taxMultiplier).toBe(1);
    expect(t1.blockResidentialGrowth).toBe(false);
    expect(computeDailyProvisionsConsumption(12, 0.2)).toBe(12);

    // Tier 2 (13..25): 1.2x food; unmet bread/stall locks morale at 65 and halves tax
    const t2Unmet = evaluateCitizenTier(makeSummary({ population: 20, hasBreadChain: true, hasMarketStall: false }));
    expect(t2Unmet.tier).toBe(2);
    expect(t2Unmet.foodMultiplier).toBe(1.2);
    expect(t2Unmet.moraleCap).toBe(65);
    expect(t2Unmet.taxMultiplier).toBe(0.5);
    expect(t2Unmet.needsMet).toBe(false);
    expect(computeDailyProvisionsConsumption(20, 0.2)).toBe(24);
    expect(computeDailyProvisionsConsumption(20, 0.8)).toBe(36);

    const t2Met = evaluateCitizenTier(makeSummary({ population: 20, hasBreadChain: true, hasMarketStall: true }));
    expect(t2Met.moraleCap).toBe(100);
    expect(t2Met.taxMultiplier).toBe(1);
    expect(t2Met.needsMet).toBe(true);

    // Tier 3 (26..42): 1.35x food; unmet greenery/road/security locks morale at 70 & blocks residential growth
    const t3Unmet = evaluateCitizenTier(
      makeSummary({
        population: 30,
        hasBreadChain: true,
        hasMarketStall: true,
        hasGreenery: true,
        hasPavedRoad: false,
        hasSecurity: true,
      }),
    );
    expect(t3Unmet.tier).toBe(3);
    expect(t3Unmet.foodMultiplier).toBe(1.35);
    expect(t3Unmet.moraleCap).toBe(70);
    expect(t3Unmet.blockResidentialGrowth).toBe(true);
    expect(computeDailyProvisionsConsumption(30, 0.2)).toBe(41);

    // Tier 4 (43..60): 1.5x food (stacks with winter 1.5x); fulfilled doubles tax, unmet caps morale at 75
    const t4Unmet = evaluateCitizenTier(
      makeSummary({
        population: 50,
        hasBreadChain: true,
        hasMarketStall: true,
        hasGreenery: true,
        hasPavedRoad: true,
        hasSecurity: true,
        hasCathedralOrKeep: false,
      }),
    );
    expect(t4Unmet.tier).toBe(4);
    expect(t4Unmet.foodMultiplier).toBe(1.5);
    expect(t4Unmet.moraleCap).toBe(75);
    expect(t4Unmet.taxMultiplier).toBe(1);
    expect(computeDailyProvisionsConsumption(50, 0.2)).toBe(75);
    expect(computeDailyProvisionsConsumption(50, 0.8)).toBe(113);

    const t4Met = evaluateCitizenTier(
      makeSummary({
        population: 50,
        hasBreadChain: true,
        hasMarketStall: true,
        hasGreenery: true,
        hasPavedRoad: true,
        hasSecurity: true,
        hasCathedralOrKeep: true,
      }),
    );
    expect(t4Met.moraleCap).toBe(100);
    expect(t4Met.taxMultiplier).toBe(2);
    expect(t4Met.needsMet).toBe(true);
  });

  test('computes escalating upgrade costs, daily upkeep, and modular monument multipliers', () => {
    const defaults = createDefaultUpgrades();
    expect(defaults).toEqual({ district: 0, workshop: 0, artillery: 0 });
    expect(computeTotalUpgradesUpkeep(defaults)).toBe(0);

    // Costs strictly escalate Lv.0 -> 1 -> 2 -> null at Lv.3
    const w0 = getUpgradeCost('workshop', 0)!;
    const w1 = getUpgradeCost('workshop', 1)!;
    const w2 = getUpgradeCost('workshop', 2)!;
    expect(w0.materials).toBeLessThan(w1.materials);
    expect(w1.materials).toBeLessThan(w2.materials);
    expect(w0.florins).toBeLessThan(w1.florins);
    expect(w1.florins).toBeLessThan(w2.florins);
    expect(getUpgradeCost('workshop', 3)).toBeNull();

    expect(canAffordUpgrade({ materials: w0.materials, florins: w0.florins }, w0)).toBe(true);
    expect(canAffordUpgrade({ materials: w0.materials - 1, florins: w0.florins }, w0)).toBe(false);

    expect(getUpgradeDailyUpkeep('district', 0)).toBe(0);
    expect(getUpgradeDailyUpkeep('district', 3)).toBeGreaterThan(getUpgradeDailyUpkeep('district', 1));
    expect(computeTotalUpgradesUpkeep({ district: 2, workshop: 3, artillery: 1 })).toBe(
      getUpgradeDailyUpkeep('district', 2) +
        getUpgradeDailyUpkeep('workshop', 3) +
        getUpgradeDailyUpkeep('artillery', 1),
    );
    expect(getWorkshopOutputMultiplier(2)).toBe(1.4);
    expect(getDistrictTaxMultiplier(3)).toBe(1.3);
    expect(sanitizeUpgrades({ district: 99, workshop: -2, artillery: 2 })).toEqual({
      district: 3,
      workshop: 0,
      artillery: 2,
    });

    // Modular monument multipliers scale with blocks & height and cap cleanly
    expect(computeMonumentMultiplier('castle', { blocks: 0, height: 0 })).toBe(1);
    const smallCastle = computeMonumentMultiplier('castle', { blocks: 12, height: 3 });
    const hugeCastle = computeMonumentMultiplier('castle', { blocks: 40, height: 6 });
    expect(smallCastle).toBeGreaterThan(1);
    expect(hugeCastle).toBeGreaterThan(smallCastle);
    expect(computeMonumentMultiplier('cathedral', { blocks: 200, height: 20 })).toBe(
      ECONOMY.monumentMaxMultiplier,
    );
  });

  test('computes Wave 1-5 and Wave 6+ endless raid scaling and +50% early-bell bounty loot', () => {
    const w1 = getRaidWaveConfig(1);
    const w5 = getRaidWaveConfig(5);
    const w6 = getRaidWaveConfig(6);
    const w7 = getRaidWaveConfig(7);

    expect(w1.endless).toBe(false);
    expect(w5.endless).toBe(false);
    expect(w6.endless).toBe(true);
    expect(w5.raiderCount).toBeGreaterThan(w1.raiderCount);
    expect(w6.raiderCount).toBeGreaterThan(w5.raiderCount);
    expect(w7.raiderCount).toBeGreaterThan(w6.raiderCount);
    expect(w5.vesselHp).toBeGreaterThan(w1.vesselHp);
    expect(computeNextRaidInterval(0)).toBe(w1.intervalSec);
    expect(computeNextRaidInterval(5)).toBe(w6.intervalSec);

    const normalKill = computeRaidLoot('raider', false);
    const earlyKill = computeRaidLoot('raider', true);
    expect(earlyKill.florins).toBe(Math.round(normalKill.florins * 1.5));
    expect(earlyKill.materials).toBeGreaterThanOrEqual(normalKill.materials);

    const normalSink = computeRaidLoot('vessel', false);
    const earlySink = computeRaidLoot('vessel', true);
    expect(earlySink.florins).toBe(Math.round(normalSink.florins * 1.5));
    expect(earlySink.materials).toBe(Math.round(normalSink.materials * 1.5));
  });

  test('applies blessing multipliers to monument resonance, raid loot, and upkeep reduction', () => {
    const effects = computeBlessingEffects([
      'monument_resonance',
      'blood_bounty',
      'sacred_sanctuary',
    ]);
    const baseCastle = computeMonumentMultiplier('castle', { blocks: 12, height: 3 });
    const boostedCastle = computeMonumentMultiplier('castle', { blocks: 12, height: 3 }, effects);
    expect(boostedCastle).toBeGreaterThan(baseCastle);
    expect(
      computeMonumentMultiplier('cathedral', { blocks: 200, height: 20 }, effects),
    ).toBe(4.5);

    const baseLoot = computeRaidLoot('raider', false);
    const doubledLoot = computeRaidLoot('raider', false, effects.lootFlorinsMult);
    expect(doubledLoot.florins).toBe(baseLoot.florins * 2);
    expect(doubledLoot.materials).toBe(baseLoot.materials);

    const fullUpkeep = computeTotalUpgradesUpkeep({ district: 2, workshop: 2, artillery: 2 });
    const halvedUpkeep = computeTotalUpgradesUpkeep(
      { district: 2, workshop: 2, artillery: 2 },
      effects.upkeepMult,
    );
    expect(halvedUpkeep).toBe(Math.round(fullUpkeep * 0.5));
  });
});
