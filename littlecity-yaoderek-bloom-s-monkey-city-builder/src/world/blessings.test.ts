import { describe, expect, test } from 'vitest';
import {
  ALL_BLESSINGS,
  computeBlessingEffects,
  drawBlessingChoices,
  getBlessingDef,
  isBlessingId,
  sanitizeBlessingIds,
  sanitizePendingBlessings,
} from '@/world/blessings';

describe('world/blessings catalog, deterministic draw, and multiplier stacking', () => {
  test('defines exactly 12 unique blessings spanning 3 schools (4 each)', () => {
    expect(ALL_BLESSINGS).toHaveLength(12);
    const ids = new Set(ALL_BLESSINGS.map((b) => b.id));
    expect(ids.size).toBe(12);

    const bySchool = { volley: 0, gold_cannon: 0, sacred_monument: 0 };
    for (const b of ALL_BLESSINGS) {
      bySchool[b.school] += 1;
      expect(isBlessingId(b.id)).toBe(true);
      expect(getBlessingDef(b.id).school).toBe(b.school);
    }
    expect(bySchool).toEqual({ volley: 4, gold_cannon: 4, sacred_monument: 4 });
  });

  test('drawBlessingChoices is deterministic with @/core/rand and excludes owned cards', () => {
    const a = drawBlessingChoices([], 42, 3, 'wave', 1);
    const b = drawBlessingChoices([], 42, 3, 'wave', 1);
    const c = drawBlessingChoices([], 43, 3, 'wave', 1);

    expect(a).toHaveLength(3);
    expect(new Set(a).size).toBe(3);
    expect(a).toEqual(b);
    expect(c).toHaveLength(3);

    const withoutFirst = drawBlessingChoices(a, 42, 3, 'wave', 2);
    expect(withoutFirst).toHaveLength(3);
    for (const id of withoutFirst) {
      expect(a).not.toContain(id);
    }

    // Remaining 2 cards when 10 are already owned -> returns 2 distinct cards, 0 when all 12 owned
    const tenOwned = ALL_BLESSINGS.slice(0, 10).map((x) => x.id);
    const lastTwo = drawBlessingChoices(tenOwned, 99, 3, 'tier', 4);
    expect(lastTwo).toHaveLength(2);
    expect(new Set(lastTwo).size).toBe(2);
    expect(drawBlessingChoices(ALL_BLESSINGS.map((x) => x.id), 99, 3)).toEqual([]);
  });

  test('sanitizes untrusted blessing lists and pending offer queues without duplicates', () => {
    expect(sanitizeBlessingIds(['twin_volley', 'bogus', 'twin_volley', 123, 'bazaar_mint'])).toEqual([
      'twin_volley',
      'bazaar_mint',
    ]);
    expect(
      sanitizePendingBlessings(
        [
          ['twin_volley', 'eagle_watch', 'blood_bounty'],
          ['eagle_watch', 'bazaar_mint'],
          ['invalid'],
          'not-array',
        ],
        ['twin_volley'],
      ),
    ).toEqual([['eagle_watch', 'blood_bounty'], ['bazaar_mint']]);
  });

  test('computes baseline and high-multiplier stacked school effects', () => {
    const base = computeBlessingEffects([]);
    expect(base.count).toBe(0);
    expect(base.arrowVolleyExtra).toBe(0);
    expect(base.arrowVesselFactor).toBe(0.5);
    expect(base.cannonSplashMult).toBe(1);
    expect(base.lootFlorinsMult).toBe(1);
    expect(base.marketFlorinsMult).toBe(1);
    expect(base.monumentScaleBonus).toBe(1);
    expect(base.bellConversion).toBe(false);
    expect(base.upkeepMult).toBe(1);

    const volleyBuild = computeBlessingEffects([
      'twin_volley',
      'tempered_hullbreaker',
      'eagle_watch',
      'blood_bounty',
    ]);
    expect(volleyBuild.schoolCounts.volley).toBe(4);
    expect(volleyBuild.arrowVolleyExtra).toBe(1);
    expect(volleyBuild.arrowDamageMult).toBe(1.35);
    expect(volleyBuild.arrowVesselFactor).toBe(2);
    expect(volleyBuild.arrowRateMult).toBeCloseTo(1.15 * 1.45, 3);
    expect(volleyBuild.arrowRangeMult).toBe(1.4);
    expect(volleyBuild.lootFlorinsMult).toBe(2);
    expect(volleyBuild.waveClearFlorinsMult).toBe(1.5);

    const hybrid = computeBlessingEffects([
      'heavy_blast_cannon',
      'gilded_barrage',
      'bazaar_mint',
      'trade_leverage',
      'monument_resonance',
      'bell_conversion',
      'rapid_districts',
      'sacred_sanctuary',
    ]);
    expect(hybrid.cannonSplashMult).toBe(2);
    expect(hybrid.cannonDamageMult).toBe(1.6);
    expect(hybrid.cannonRateMult).toBe(1.5);
    expect(hybrid.cannonVolleyExtra).toBe(1);
    expect(hybrid.marketFlorinsMult).toBe(2);
    expect(hybrid.tradeOutputMult).toBe(1.6);
    expect(hybrid.exportFlorinsMult).toBe(2);
    expect(hybrid.monumentScaleBonus).toBe(1.5);
    expect(hybrid.monumentMaxMult).toBe(4.5);
    expect(hybrid.bellConversion).toBe(true);
    expect(hybrid.zoneResidentialBonus).toBe(2);
    expect(hybrid.zoneAgroBonus).toBe(2);
    expect(hybrid.zoneProsperityDiscount).toBe(15);
    expect(hybrid.popCapBonus).toBe(8);
    expect(hybrid.dawnMoraleBonus).toBe(5);
    expect(hybrid.moraleGainMult).toBe(1.5);
    expect(hybrid.upkeepMult).toBe(0.5);
  });
});
