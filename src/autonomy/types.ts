import type { ChapterEvent, TownChapter } from './chapters';
import type { CellStructure, JiangnanWorld, StructureType } from '../world/grid';
import { createMulberry32, fnv1aHash } from '../ai/localPoemEngine';

export const AUTONOMY_SCHEMA_VERSION = 1 as const;
export const AUTONOMY_STORAGE_KEY = 'jiangnan-ink:autonomy:v1';
export const AUTONOMY_PREVIEW_MAX_STEPS = 300;
export const AUTONOMY_RECENT_DECISIONS_CAP = 24;

export type ProceduralWaterwayArchetype =
  | 'windingCanal'
  | 'twinStreams'
  | 'clearLakeIslet'
  | 'canalNetwork';

export type CustomWaterwayArchetype = 'blankWater' | 'blankBank';

export type WaterwayArchetype =
  | ProceduralWaterwayArchetype
  | CustomWaterwayArchetype;

export interface WaterwayArchetypeInfo {
  readonly id: WaterwayArchetype;
  readonly label: string;
  readonly subtitle: string;
}

export const WATERWAY_ARCHETYPES: readonly WaterwayArchetypeInfo[] = Object.freeze([
  Object.freeze({
    id: 'windingCanal',
    label: '曲水穿镇',
    subtitle: '连贯曲岸半岛 · 蜿蜒窄水巷穿镇 · 外港孤洲',
  }),
  Object.freeze({
    id: 'twinStreams',
    label: '双溪汇湾',
    subtitle: '双支窄溪交汇内湾 · 渡口窄津 · 曲岸成坊',
  }),
  Object.freeze({
    id: 'clearLakeIslet',
    label: '澄湖孤洲',
    subtitle: '新月半岛环抱澄湖 · 内巷引水 · 湖心古塔孤洲',
  }),
  Object.freeze({
    id: 'canalNetwork',
    label: '水网港汊',
    subtitle: '曲港窄汊交错 · 临水长街 · 桥渡连坊',
  }),
]);

export const CUSTOM_WATERWAY_ARCHETYPES: readonly WaterwayArchetypeInfo[] = Object.freeze([
  Object.freeze({
    id: 'blankWater',
    label: '净水自绘',
    subtitle: '一纸澄波 · 筑岸塑洲由心而定',
  }),
  Object.freeze({
    id: 'blankBank',
    label: '素岸自绘',
    subtitle: '一纸素岸 · 开河引渠随笔生镇',
  }),
]);

export const ALL_WATERWAY_ARCHETYPES: readonly WaterwayArchetypeInfo[] = Object.freeze([
  ...WATERWAY_ARCHETYPES,
  ...CUSTOM_WATERWAY_ARCHETYPES,
]);

export const VALID_WATERWAY_ARCHETYPES: ReadonlySet<WaterwayArchetype> = new Set(
  ALL_WATERWAY_ARCHETYPES.map((item) => item.id),
);

export function getWaterwayArchetypeInfo(id: WaterwayArchetype): WaterwayArchetypeInfo {
  return (
    ALL_WATERWAY_ARCHETYPES.find((item) => item.id === id) ?? WATERWAY_ARCHETYPES[0]!
  );
}

export type ArtisanRole = 'stonemason' | 'carpenter' | 'gardener' | 'boatman';

export interface ArtisanSpec {
  readonly role: ArtisanRole;
  readonly label: string;
  readonly structures: readonly StructureType[];
}

export const ARTISAN_SPECS: Readonly<Record<ArtisanRole, ArtisanSpec>> = Object.freeze({
  stonemason: Object.freeze({
    role: 'stonemason',
    label: '石匠',
    structures: Object.freeze<readonly StructureType[]>([
      'archBridge',
      'zigzagBridge',
      'flatBridge',
      'paifang',
      'stoneLantern',
    ]),
  }),
  carpenter: Object.freeze({
    role: 'carpenter',
    label: '木匠',
    structures: Object.freeze<readonly StructureType[]>([
      'house',
      'teahouse',
      'operaStage',
      'watersideCorridor',
      'pagoda',
    ]),
  }),
  gardener: Object.freeze({
    role: 'gardener',
    label: '园丁',
    structures: Object.freeze<readonly StructureType[]>([
      'willow',
      'peach',
      'lotus',
      'bamboo',
      'taihuRock',
      'pavilion',
      'courtyardWall',
    ]),
  }),
  boatman: Object.freeze({
    role: 'boatman',
    label: '船夫',
    structures: Object.freeze<readonly StructureType[]>(['dock']),
  }),
});

export const VALID_ARTISAN_ROLES: ReadonlySet<ArtisanRole> = new Set<ArtisanRole>([
  'stonemason',
  'carpenter',
  'gardener',
  'boatman',
]);

/**
 * Continuous normalized personality gene vector (each axis in [0.05, 0.90], summing to 1.0).
 * Drives emergent specialization without any fixed blueprint or economic counters.
 */
export interface CityPersonality {
  /** 市井茶戏：偏好茶楼、戏台、店宅、挑楼、牌坊与沿河灯市 */
  readonly marketOpera: number;
  /** 隐逸园林：偏好亭台、翠竹、太湖石、垂柳桃花、荷塘、水榭与退屋还园 */
  readonly secludedGarden: number;
  /** 百桥水运：偏好三类石桥、长码头、临水窄巷屋宇与水榭连廊 */
  readonly bridgeWaterway: number;
}

export type PersonalityPreset =
  | 'marketOpera'
  | 'secludedGarden'
  | 'bridgeWaterway'
  | 'balanced';

export const VALID_PERSONALITY_PRESETS: ReadonlySet<PersonalityPreset> = new Set<PersonalityPreset>([
  'marketOpera',
  'secludedGarden',
  'bridgeWaterway',
  'balanced',
]);

export type AutonomyDecisionKind = 'build' | 'renovate' | 'retireToGarden';

export const VALID_DECISION_KINDS: ReadonlySet<AutonomyDecisionKind> = new Set<AutonomyDecisionKind>([
  'build',
  'renovate',
  'retireToGarden',
]);

export interface AutonomyDecision {
  readonly step: number;
  readonly artisan: ArtisanRole;
  readonly kind: AutonomyDecisionKind;
  readonly col: number;
  readonly row: number;
  readonly structure: CellStructure;
  readonly previousType: StructureType;
  readonly score: number;
  readonly reason: string;
}

export interface AutonomyState {
  readonly version: typeof AUTONOMY_SCHEMA_VERSION;
  readonly seed: number;
  readonly waterway: WaterwayArchetype;
  readonly personality: CityPersonality;
  readonly step: number;
  readonly rngState: number;
  readonly chapter: TownChapter;
  readonly chapterStartedAt: number;
  readonly settled: boolean;
  readonly chapterEvents: readonly ChapterEvent[];
  readonly world: JiangnanWorld;
  /** Per-cell cooldown step index to prevent local renovation/retirement thrashing. */
  readonly cellCooldownUntil: Readonly<Record<string, number>>;
  readonly lastRenovationStep: number;
  readonly renovationCount: number;
  readonly retireToGardenCount: number;
  readonly recentDecisions: readonly AutonomyDecision[];
}

export interface AutonomyPreviewParams {
  readonly enabled: boolean;
  readonly steps: number;
  readonly seed: number;
  readonly waterway: WaterwayArchetype;
  readonly personalityPreset: PersonalityPreset | null;
}

export function parseWaterwayArchetype(raw: string | null): WaterwayArchetype | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  return VALID_WATERWAY_ARCHETYPES.has(trimmed as WaterwayArchetype)
    ? (trimmed as WaterwayArchetype)
    : null;
}

export function parsePersonalityPreset(raw: string | null): PersonalityPreset | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  return VALID_PERSONALITY_PRESETS.has(trimmed as PersonalityPreset)
    ? (trimmed as PersonalityPreset)
    : null;
}

export function normalizeAutonomySeed(seedInput?: number | string | null): number {
  if (typeof seedInput === 'number' && Number.isFinite(seedInput)) {
    return (Math.trunc(seedInput) >>> 0) || 1;
  }
  if (typeof seedInput === 'string') {
    const trimmed = seedInput.trim();
    if (trimmed.length > 0) {
      if (/^\d{1,10}$/.test(trimmed)) {
        const parsed = Number.parseInt(trimmed, 10);
        if (Number.isFinite(parsed) && parsed > 0) {
          return parsed >>> 0;
        }
      }
      return fnv1aHash(trimmed.slice(0, 64)) || 1;
    }
  }
  return fnv1aHash('jiangnan-autonomy-v1') || 1;
}

export function clampAutonomyPreviewSteps(raw: string | number | null | undefined): number {
  if (raw === null || raw === undefined) return 0;
  const parsed = typeof raw === 'number' ? raw : Number.parseInt(String(raw).trim(), 10);
  if (!Number.isFinite(parsed) || parsed <= 0) return 0;
  return Math.min(AUTONOMY_PREVIEW_MAX_STEPS, Math.trunc(parsed));
}

export function normalizePersonality(
  marketOpera: number,
  secludedGarden: number,
  bridgeWaterway: number,
): CityPersonality {
  const m = Math.max(0.05, Number.isFinite(marketOpera) ? marketOpera : 0.33);
  const g = Math.max(0.05, Number.isFinite(secludedGarden) ? secludedGarden : 0.33);
  const b = Math.max(0.05, Number.isFinite(bridgeWaterway) ? bridgeWaterway : 0.34);
  const sum = m + g + b;
  return Object.freeze({
    marketOpera: Number((m / sum).toFixed(4)),
    secludedGarden: Number((g / sum).toFixed(4)),
    bridgeWaterway: Number((b / sum).toFixed(4)),
  });
}

/**
 * Generates a continuous city personality gene vector from a seed (optionally biased by a preset).
 */
export function createCityPersonality(
  seed: number,
  preset: PersonalityPreset | null = null,
): CityPersonality {
  const rng = createMulberry32((seed ^ 0x51a7c3d1) >>> 0);
  if (preset === 'marketOpera') {
    return normalizePersonality(0.68 + rng() * 0.14, 0.10 + rng() * 0.08, 0.12 + rng() * 0.08);
  }
  if (preset === 'secludedGarden') {
    return normalizePersonality(0.10 + rng() * 0.08, 0.68 + rng() * 0.14, 0.12 + rng() * 0.08);
  }
  if (preset === 'bridgeWaterway') {
    return normalizePersonality(0.12 + rng() * 0.08, 0.10 + rng() * 0.08, 0.68 + rng() * 0.14);
  }
  if (preset === 'balanced') {
    return normalizePersonality(0.30 + rng() * 0.08, 0.30 + rng() * 0.08, 0.30 + rng() * 0.08);
  }
  // Free continuous Dirichlet-like draw via -ln(u) so every seed yields a distinct town soul
  const draw = () => -Math.log(Math.max(1e-4, 1 - rng() * 0.96));
  const rawM = 0.15 + draw();
  const rawG = 0.15 + draw();
  const rawB = 0.15 + draw();
  return normalizePersonality(rawM, rawG, rawB);
}

export function selectWaterwayFromSeed(seed: number): WaterwayArchetype {
  const idx = (fnv1aHash(`waterway:${seed}`) >>> 0) % WATERWAY_ARCHETYPES.length;
  return WATERWAY_ARCHETYPES[idx]!.id;
}

export function getArtisanForStructure(type: StructureType): ArtisanRole {
  if (
    type === 'archBridge' ||
    type === 'zigzagBridge' ||
    type === 'flatBridge' ||
    type === 'paifang' ||
    type === 'stoneLantern'
  ) {
    return 'stonemason';
  }
  if (type === 'dock') {
    return 'boatman';
  }
  if (
    type === 'willow' ||
    type === 'peach' ||
    type === 'lotus' ||
    type === 'bamboo' ||
    type === 'taihuRock' ||
    type === 'pavilion' ||
    type === 'courtyardWall'
  ) {
    return 'gardener';
  }
  return 'carpenter';
}

export function parseAutonomyPreviewParams(search: string): AutonomyPreviewParams | null {
  const params = new URLSearchParams(search);
  if (params.get('mode') !== 'autonomy') {
    return null;
  }
  const steps = clampAutonomyPreviewSteps(params.get('autonomyPreviewSteps'));
  const seed = normalizeAutonomySeed(params.get('autonomySeed') ?? params.get('seed'));
  const waterway = parseWaterwayArchetype(params.get('waterway')) ?? selectWaterwayFromSeed(seed);
  const personalityPreset = parsePersonalityPreset(params.get('personality'));
  return Object.freeze({
    enabled: true,
    steps,
    seed,
    waterway,
    personalityPreset,
  });
}
