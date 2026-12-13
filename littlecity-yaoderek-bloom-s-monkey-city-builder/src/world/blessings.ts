// Pure roguelike Lord's Blessings (3 schools, 12 high-multiplier relic cards),
// deterministic 3-choice draw via @/core/rand, and cumulative multiplier aggregation.
// Strictly depends only on @/core/* (no DOM, no clock, no Math.random, no Three.js).

import { rand } from '@/core/rand';

export type BlessingSchool = 'volley' | 'gold_cannon' | 'sacred_monument';

export type BlessingId =
  | 'twin_volley'
  | 'tempered_hullbreaker'
  | 'eagle_watch'
  | 'blood_bounty'
  | 'heavy_blast_cannon'
  | 'gilded_barrage'
  | 'bazaar_mint'
  | 'trade_leverage'
  | 'monument_resonance'
  | 'bell_conversion'
  | 'rapid_districts'
  | 'sacred_sanctuary';

export interface BlessingDef {
  readonly id: BlessingId;
  readonly school: BlessingSchool;
  readonly icon: string;
}

export const ALL_BLESSINGS: readonly BlessingDef[] = [
  // School 1: Arrow Volley Warlord
  { id: 'twin_volley', school: 'volley', icon: '🏹' },
  { id: 'tempered_hullbreaker', school: 'volley', icon: '🔥' },
  { id: 'eagle_watch', school: 'volley', icon: '🦅' },
  { id: 'blood_bounty', school: 'volley', icon: '💰' },
  // School 2: Golden Artillery & Commerce
  { id: 'heavy_blast_cannon', school: 'gold_cannon', icon: '💣' },
  { id: 'gilded_barrage', school: 'gold_cannon', icon: '🎆' },
  { id: 'bazaar_mint', school: 'gold_cannon', icon: '🪙' },
  { id: 'trade_leverage', school: 'gold_cannon', icon: '⚓' },
  // School 3: Sacred Megastructure
  { id: 'monument_resonance', school: 'sacred_monument', icon: '🏛️' },
  { id: 'bell_conversion', school: 'sacred_monument', icon: '🔔' },
  { id: 'rapid_districts', school: 'sacred_monument', icon: '🏘️' },
  { id: 'sacred_sanctuary', school: 'sacred_monument', icon: '✨' },
] as const;

const BLESSING_MAP = new Map<string, BlessingDef>(ALL_BLESSINGS.map((b) => [b.id, b]));

/** Check whether an unknown value is a valid BlessingId. */
export function isBlessingId(raw: unknown): raw is BlessingId {
  return typeof raw === 'string' && BLESSING_MAP.has(raw);
}

/** Lookup definition metadata for a BlessingId. */
export function getBlessingDef(id: BlessingId): BlessingDef {
  return BLESSING_MAP.get(id)!;
}

/** Sanitize and deduplicate an untrusted array of BlessingIds preserving order. */
export function sanitizeBlessingIds(raw: unknown): BlessingId[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<BlessingId>();
  const out: BlessingId[] = [];
  for (const item of raw) {
    if (!isBlessingId(item) || seen.has(item)) continue;
    seen.add(item);
    out.push(item);
  }
  return out;
}

/** Sanitize and deduplicate a queue of pending 3-choice blessing offers. */
export function sanitizePendingBlessings(raw: unknown, owned: readonly BlessingId[] = []): BlessingId[][] {
  if (!Array.isArray(raw)) return [];
  const blocked = new Set<BlessingId>(owned);
  const offers: BlessingId[][] = [];
  for (const entry of raw) {
    const clean = sanitizeBlessingIds(entry).filter((id) => !blocked.has(id)).slice(0, 3);
    if (clean.length === 0) continue;
    for (const id of clean) blocked.add(id);
    offers.push(clean);
  }
  return offers;
}

/**
 * Deterministically draw up to `count` (default 3) distinct unowned BlessingIds
 * using `@/core/rand`. Never repeats cards in `exclude`.
 */
export function drawBlessingChoices(
  exclude: readonly BlessingId[],
  seed: number,
  count = 3,
  ...parts: (number | string)[]
): BlessingId[] {
  const excluded = new Set<BlessingId>(exclude);
  const pool = ALL_BLESSINGS.map((b) => b.id).filter((id) => !excluded.has(id));
  const want = Math.max(0, Math.min(count, pool.length));
  if (want === 0) return [];

  for (let i = 0; i < want; i++) {
    const remaining = pool.length - i;
    const pickIdx = i + Math.floor(rand(seed, 'blessing-draw', ...parts, i) * remaining);
    const clamped = Math.max(i, Math.min(pool.length - 1, pickIdx));
    const tmp = pool[i]!;
    pool[i] = pool[clamped]!;
    pool[clamped] = tmp;
  }
  return pool.slice(0, want);
}

export interface BlessingEffects {
  readonly count: number;
  readonly schoolCounts: Readonly<Record<BlessingSchool, number>>;
  readonly arrowVolleyExtra: number;
  readonly arrowDamageMult: number;
  readonly arrowVesselFactor: number;
  readonly arrowRateMult: number;
  readonly arrowRangeMult: number;
  readonly cannonSplashMult: number;
  readonly cannonDamageMult: number;
  readonly cannonRateMult: number;
  readonly cannonVolleyExtra: number;
  readonly lootFlorinsMult: number;
  readonly waveClearFlorinsMult: number;
  readonly marketFlorinsMult: number;
  readonly tradeOutputMult: number;
  readonly exportFlorinsMult: number;
  readonly monumentScaleBonus: number;
  readonly monumentMinActiveBonus: number;
  readonly monumentMaxMult: number;
  readonly bellConversion: boolean;
  readonly zoneResidentialBonus: number;
  readonly zoneAgroBonus: number;
  readonly zoneProsperityDiscount: number;
  readonly popCapBonus: number;
  readonly dawnMoraleBonus: number;
  readonly moraleGainMult: number;
  readonly upkeepMult: number;
}

/** Aggregate multiplicative and threshold modifiers from owned Lord's Blessings. */
export function computeBlessingEffects(owned: readonly BlessingId[]): BlessingEffects {
  const unique = sanitizeBlessingIds(owned);
  const has = new Set<BlessingId>(unique);
  const schoolCounts: Record<BlessingSchool, number> = {
    volley: 0,
    gold_cannon: 0,
    sacred_monument: 0,
  };
  for (const id of unique) {
    schoolCounts[getBlessingDef(id).school] += 1;
  }

  let arrowRateMult = 1;
  if (has.has('twin_volley')) arrowRateMult *= 1.15;
  if (has.has('eagle_watch')) arrowRateMult *= 1.45;

  const monumentResonance = has.has('monument_resonance');
  const rapidDistricts = has.has('rapid_districts');
  const sacredSanctuary = has.has('sacred_sanctuary');

  return {
    count: unique.length,
    schoolCounts,
    arrowVolleyExtra: has.has('twin_volley') ? 1 : 0,
    arrowDamageMult: has.has('tempered_hullbreaker') ? 1.35 : 1,
    arrowVesselFactor: has.has('tempered_hullbreaker') ? 2 : 0.5,
    arrowRateMult: Number(arrowRateMult.toFixed(3)),
    arrowRangeMult: has.has('eagle_watch') ? 1.4 : 1,
    cannonSplashMult: has.has('heavy_blast_cannon') ? 2 : 1,
    cannonDamageMult: has.has('heavy_blast_cannon') ? 1.6 : 1,
    cannonRateMult: has.has('gilded_barrage') ? 1.5 : 1,
    cannonVolleyExtra: has.has('gilded_barrage') ? 1 : 0,
    lootFlorinsMult: has.has('blood_bounty') ? 2 : 1,
    waveClearFlorinsMult: has.has('blood_bounty') ? 1.5 : 1,
    marketFlorinsMult: has.has('bazaar_mint') ? 2 : 1,
    tradeOutputMult: has.has('trade_leverage') ? 1.6 : 1,
    exportFlorinsMult: has.has('trade_leverage') ? 2 : 1,
    monumentScaleBonus: monumentResonance ? 1.5 : 1,
    monumentMinActiveBonus: monumentResonance ? 0.35 : 0,
    monumentMaxMult: monumentResonance ? 4.5 : 3,
    bellConversion: has.has('bell_conversion'),
    zoneResidentialBonus: rapidDistricts ? 2 : 0,
    zoneAgroBonus: rapidDistricts ? 2 : 0,
    zoneProsperityDiscount: rapidDistricts ? 15 : 0,
    popCapBonus: rapidDistricts ? 8 : 0,
    dawnMoraleBonus: sacredSanctuary ? 5 : 0,
    moraleGainMult: sacredSanctuary ? 1.5 : 1,
    upkeepMult: sacredSanctuary ? 0.5 : 1,
  };
}
