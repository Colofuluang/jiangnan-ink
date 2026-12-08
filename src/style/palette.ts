export type TimeOfDay = 'day' | 'dusk' | 'night';
export type WeatherType = 'clear' | 'rain';

export const INK_PALETTE = {
  xuanPaper: '#f4efe6',
  xuanPaperDeep: '#eae3d6',
  huiInk: '#262321',
  inkLine: '#34312f',
  slateTile: '#4e5961',
  bluestoneLight: '#9ba2a4',
  bluestoneMid: '#80898e',
  bluestoneDark: '#636d73',
  canalWater: '#82a7a1',
  canalBed: '#536c69',
  cinnabar: '#b84438',
  /** Traditional low-saturation mineral pigments for restrained architectural accents (Step 19). */
  mineralAzurite: '#496b7d',   // 石青
  mineralMalachite: '#557a67', // 石绿
  mineralOchre: '#9e6744',     // 赭石
  mineralCinnabar: '#a84237',  // 朱砂
} as const;

/**
 * Single fixed world-space directional key light vector (unit direction toward light).
 * Chosen so every cardinal architectural plane lands cleanly inside its own stepped band:
 * - South gable (+Z): N·L ≈ +0.75 -> Band 1 (1.00)
 * - Horizontal ground & sunny roof (+Y): N·L ≈ +0.62 -> Band 2 (0.90)
 * - West-bank canal facade (+X): N·L ≈ +0.24 -> Band 3 (0.79)
 * - East-bank canal facade (-X): N·L ≈ -0.24 -> Band 4 (0.71)
 * - North back walls (-Z), soffits (-Y) & cast shadows: N·L <= -0.46 -> Band 5 (0.66)
 */
export const FIXED_KEY_LIGHT_DIR: readonly [number, number, number] = [
  0.24,
  0.62,
  0.746,
] as const;

/**
 * Five-parameter whole-page color grade + gouache cool-shadow hue shift (linear RGB space).
 */
export interface ColorGradeSpec {
  /** Sunlit band linear RGB multiplier. */
  readonly tint: readonly [number, number, number];
  /** Shaded band linear RGB multiplier. */
  readonly shade: readonly [number, number, number];
  /** Paper/ink shadow floor lift in linear RGB. */
  readonly lift: readonly [number, number, number];
  /** Smooth mid-tone pivot contrast exponent. */
  readonly contrast: number;
  /** Perceptual luminance-preserving saturation multiplier. */
  readonly saturation: number;
  /** Gouache pigment cool blue-violet multiplier applied progressively across shadow bands. */
  readonly coolShadow: readonly [number, number, number];
  /** Subtle sky/ground hemisphere breath amplitude (keeps flat planes crisp). */
  readonly hemiBlend: number;
}

export interface TimePreset {
  skyTop: string;
  skyMid: string;
  skyHorizon: string;
  fogColor: string;
  /** Reference FogExp2 density at 108m span; scaled inversely by actual world grid span. */
  fogDensity: number;
  rainFogDensity: number;
  hemiSky: string;
  hemiGround: string;
  hemiIntensity: number;
  sunColor: string;
  sunIntensity: number;
  sunPosition: [number, number, number];
  fillColor: string;
  fillIntensity: number;
  waterColor: string;
  mountainLayers: [string, string, string];
  rainColor: string;
  rainOpacity: number;
  grade: ColorGradeSpec;
}

export const TIME_PRESETS: Record<TimeOfDay, TimePreset> = {
  day: {
    skyTop: '#dde8e7',
    skyMid: '#ebe7dc',
    skyHorizon: '#f5f0e6',
    fogColor: '#f3eee4',
    // Reduced to ~49% of v2.0 (0.0082 -> 0.0040, right within 40%~50%) so town & pagoda stay crisp while far horizon softens
    fogDensity: 0.004,
    rainFogDensity: 0.0066,
    hemiSky: '#faf6ee',
    hemiGround: '#829098',
    hemiIntensity: 0.35,
    sunColor: '#fff8ec',
    sunIntensity: 1.65,
    sunPosition: [24, 62, 74.6],
    fillColor: '#d7e3e0',
    fillIntensity: 0.0,
    waterColor: '#7ca39d',
    mountainLayers: ['#85999c', '#a3b3b4', '#c3cecc'],
    rainColor: '#d9e3e1',
    rainOpacity: 0.34,
    grade: {
      tint: [1.04, 1.0, 0.94],
      shade: [0.83, 0.89, 1.03],
      lift: [0.008, 0.011, 0.017],
      contrast: 1.07,
      saturation: 1.08,
      coolShadow: [0.87, 0.93, 1.07],
      hemiBlend: 0.05,
    },
  },
  dusk: {
    skyTop: '#7885a3',
    skyMid: '#c8a3a7',
    skyHorizon: '#eccba9',
    fogColor: '#e4c5ac',
    // Reduced to ~45% of v2.0 (0.0094 -> 0.0042)
    fogDensity: 0.0042,
    rainFogDensity: 0.0068,
    hemiSky: '#f4d5b6',
    hemiGround: '#556078',
    hemiIntensity: 0.33,
    sunColor: '#ffbe82',
    sunIntensity: 1.48,
    sunPosition: [24, 62, 74.6],
    fillColor: '#8ea3b2',
    fillIntensity: 0.0,
    // Keep celadon-cyan undertone so dusk grade doesn't turn water muddy grey
    waterColor: '#5c8f99',
    mountainLayers: ['#5f6e82', '#7e8899', '#a8a2a8'],
    rainColor: '#e2d7cd',
    rainOpacity: 0.3,
    grade: {
      // Warm golden-apricot sunset light vs cool twilight slate-violet shadow
      tint: [1.06, 0.76, 0.54],
      shade: [0.43, 0.51, 0.79],
      lift: [0.016, 0.017, 0.034],
      contrast: 1.09,
      saturation: 1.08,
      coolShadow: [0.85, 0.91, 1.09],
      hemiBlend: 0.045,
    },
  },
  night: {
    // Whole-page cyan-indigo ink paper night (青黛墨蓝画纸), never muddy grey or pitch black;
    // kept deep enough that warm golden windows & crimson lanterns remain unmistakably brightest
    skyTop: '#0d1d2e',
    skyMid: '#162c42',
    skyHorizon: '#203d56',
    fogColor: '#183044',
    // Reduced to ~47% of v2.0 (0.0098 -> 0.0046)
    fogDensity: 0.0046,
    rainFogDensity: 0.0072,
    hemiSky: '#5e88ab',
    hemiGround: '#152838',
    hemiIntensity: 0.32,
    sunColor: '#90badb',
    sunIntensity: 1.05,
    sunPosition: [24, 62, 74.6],
    fillColor: '#4c6678',
    fillIntensity: 0.0,
    waterColor: '#2c5064',
    mountainLayers: ['#122434', '#1b3246', '#254259'],
    rainColor: '#9eb8c7',
    rainOpacity: 0.28,
    grade: {
      tint: [0.095, 0.175, 0.295],
      shade: [0.046, 0.094, 0.178],
      lift: [0.01, 0.022, 0.042],
      contrast: 1.06,
      saturation: 1.14,
      coolShadow: [0.84, 0.93, 1.09],
      hemiBlend: 0.04,
    },
  },
};

/**
 * 8-step subtle Jiangnan whitewashed lime-plaster wall variants (粉墙 8 级微差色阶).
 * Multiplies the `#f2ede3` procedural plaster texture cleanly across warm cream,
 * aged rice-paper, cool celadon-chalk, and soft ash-white.
 */
export const WHITE_WALL_VARIANTS: readonly string[] = [
  '#ffffff', // Pure luminous Xuan white
  '#f8eedc', // Warm sunlit ivory plaster
  '#e6ece8', // Cool celadon-chalk lime
  '#f2e4cf', // Aged warm rice-straw plaster
  '#e3e8ec', // Pale mist-ash white
  '#f6ebd9', // Soft cream-white
  '#e7e2d4', // Weathered stone-chalk plaster
  '#ecf0e8', // Fresh morning bamboo-paper white
] as const;

export interface SlateTileVariantSpec {
  /** Multiplier applied to `createRoofTileTexture` so vertical tile ribs stay crisp. */
  readonly slopeTint: string;
  /** Matching solid color for ridge caps, verge caps & horse-head wall copings. */
  readonly capColor: string;
}

/**
 * 5-step Jiangnan small grey-blue roof tile variants (黛瓦 5 级微差色阶).
 */
export const SLATE_TILE_VARIANTS: readonly SlateTileVariantSpec[] = [
  { slopeTint: '#e6f3ff', capColor: '#374654' }, // Qing-Dai cool blue-slate (青黛瓦)
  { slopeTint: '#f5f6f8', capColor: '#3f464c' }, // Classic Huizhou ink-slate (徽墨瓦)
  { slopeTint: '#e2f0ea', capColor: '#394845' }, // Rain-washed mossy celadon-slate (苔青瓦)
  { slopeTint: '#ffffff', capColor: '#4c545b' }, // Sun-bleached pale ash-slate (霜灰瓦)
  { slopeTint: '#cfdbe8', capColor: '#2f3944' }, // Deep indigo-charcoal tile (深黛瓦)
] as const;

export interface WoodTimberVariantSpec {
  readonly darkWood: string;
  readonly woodTrim: string;
  readonly doorTint: string;
}

/**
 * 5-step traditional Jiangnan architectural timber variants (木作 5 级微差色阶).
 */
export const WOOD_TIMBER_VARIANTS: readonly WoodTimberVariantSpec[] = [
  { darkWood: '#3a2b23', woodTrim: '#4f3c31', doorTint: '#ffffff' }, // Classic chestnut-lacquer
  { darkWood: '#483428', woodTrim: '#5e4637', doorTint: '#fff3e4' }, // Warm nanmu cedar
  { darkWood: '#302723', woodTrim: '#433731', doorTint: '#eae5e1' }, // Aged ink-ebony fir
  { darkWood: '#50392b', woodTrim: '#664c3a', doorTint: '#ffebd8' }, // Russet oiled camphor
  { darkWood: '#39302a', woodTrim: '#4d4139', doorTint: '#f0ece6' }, // Weathered river-elm
] as const;

/**
 * Deterministic 32-bit FNV-1a hash for grid-anchored color variation (same save -> identical colors).
 */
export function hashGridSeed(key: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < key.length; i += 1) {
    hash ^= key.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

export function pickPaletteVariantIndex(
  col: number,
  row: number,
  channel: 'wall' | 'tile' | 'wood',
  count: number,
): number {
  if (count <= 1) {
    return 0;
  }
  return hashGridSeed(`${channel}:${col},${row}`) % count;
}

export function parseTimeOfDay(raw: string | null): TimeOfDay {
  if (raw === 'dusk' || raw === 'night') {
    return raw;
  }
  return 'day';
}

export function parseWeather(raw: string | null): WeatherType {
  if (raw === 'rain') {
    return 'rain';
  }
  return 'clear';
}
