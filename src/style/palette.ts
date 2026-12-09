export type TimeOfDay = 'day' | 'dusk' | 'night';
export type WeatherType = 'clear' | 'rain';
export type Season = 'spring' | 'summer' | 'autumn' | 'winter';

export const SEASONS: readonly Season[] = [
  'spring',
  'summer',
  'autumn',
  'winter',
] as const;

export type SeasonalRole =
  | 'none'
  | 'grass'
  | 'roof'
  | 'willow'
  | 'peach'
  | 'willowCrown'
  | 'peachCrown'
  | 'gardenCrown'
  | 'bamboo'
  | 'lotusPad'
  | 'lotusFlower';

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
  '#ede4d3', '#e3d7c1', '#d3caba', '#dce0d9',
  '#c4c9c2', '#a6b4b3', '#aeb9b7', '#ded3bd',
] as const;

/** Shared cream-pane emission budget, including focus; daylight never becomes a yellow sticker. */
export function windowGlowIntensity(time: TimeOfDay, weather: WeatherType = 'clear', focus = 0): number {
  const boost = Math.max(0, Math.min(1, focus));
  const rain = weather === 'rain';
  if (time === 'day') return Math.min(0.22, (rain ? 0.12 : 0.065) + boost * 0.06);
  if (time === 'dusk') return Math.min(0.74, 0.53 + (rain ? 0.04 : 0) + boost * 0.16);
  return Math.min(0.95, 0.82 + boost * 0.12);
}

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
  { slopeTint: '#c5b9a5', capColor: '#4c4941' }, // Sun-bleached pale ash-slate (霜灰瓦)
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

export function parseSeason(raw: string | null): Season {
  if (raw === 'summer' || raw === 'autumn' || raw === 'winter') {
    return raw;
  }
  return 'spring';
}

export function hasSeasonDebugParam(raw: string | null): boolean {
  return raw !== null && raw.trim().length > 0;
}

export interface SeasonGradeBias {
  readonly tintMul: readonly [number, number, number];
  readonly shadeMul: readonly [number, number, number];
  readonly liftAdd: readonly [number, number, number];
  readonly contrastMul: number;
  readonly saturationMul: number;
  readonly coolShadowMul: readonly [number, number, number];
}

export interface SeasonMaterialSpec {
  readonly grassTarget: string;
  readonly grassAltTarget: string;
  readonly grassMix: number;
  readonly willowTarget: string;
  readonly willowMix: number;
  readonly peachTarget: string;
  readonly peachAltTarget: string;
  readonly peachMix: number;
  readonly bambooTarget: string;
  readonly bambooMix: number;
  readonly lotusPadTarget: string;
  readonly lotusPadMix: number;
  readonly lotusFlowerTint: readonly [number, number, number];
  readonly roofSnow: number;
}

export interface SeasonMorphologySpec {
  readonly peachClusterScale: number;
  readonly willowCurtainScaleX: number;
  readonly willowCurtainScaleY: number;
  readonly lotusPadScale: number;
  readonly lotusFlowerScale: number;
}

export interface SeasonPreset {
  readonly id: Season;
  readonly label: string;
  readonly gradeBias: SeasonGradeBias;
  readonly paperTint: readonly [number, number, number];
  readonly fogTint: readonly [number, number, number];
  readonly waterTint: readonly [number, number, number];
  readonly material: SeasonMaterialSpec;
  readonly morphology: SeasonMorphologySpec;
}

/**
 * Four-season visual presets layered over day/dusk/night whole-page grades.
 * Spring is strictly the identity mapping to guarantee zero regression vs Step 24.
 */
export const SEASON_PRESETS: Record<Season, SeasonPreset> = {
  spring: {
    id: 'spring',
    label: '春',
    gradeBias: {
      tintMul: [1, 1, 1],
      shadeMul: [1, 1, 1],
      liftAdd: [0, 0, 0],
      contrastMul: 1,
      saturationMul: 1,
      coolShadowMul: [1, 1, 1],
    },
    paperTint: [1, 1, 1],
    fogTint: [1, 1, 1],
    waterTint: [1, 1, 1],
    material: {
      grassTarget: '#a3b38d',
      grassAltTarget: '#a3b38d',
      grassMix: 0,
      willowTarget: '#769562',
      willowMix: 0,
      peachTarget: '#e9b7c2',
      peachAltTarget: '#e9b7c2',
      peachMix: 0,
      bambooTarget: '#587155',
      bambooMix: 0,
      lotusPadTarget: '#58745c',
      lotusPadMix: 0,
      lotusFlowerTint: [1, 1, 1],
      roofSnow: 0,
    },
    morphology: {
      peachClusterScale: 1,
      willowCurtainScaleX: 1,
      willowCurtainScaleY: 1,
      lotusPadScale: 1,
      lotusFlowerScale: 1,
    },
  },
  summer: {
    id: 'summer',
    label: '夏',
    gradeBias: {
      tintMul: [0.99, 1.02, 0.98],
      shadeMul: [0.95, 1.02, 1.01],
      liftAdd: [0, 0.002, 0.001],
      contrastMul: 1.02,
      saturationMul: 1.08,
      coolShadowMul: [0.97, 1.01, 1.01],
    },
    paperTint: [0.99, 1.005, 0.99],
    fogTint: [0.98, 1.01, 0.99],
    waterTint: [0.94, 1.04, 1.01],
    material: {
      grassTarget: '#5a784e',
      grassAltTarget: '#678458',
      grassMix: 0.46,
      willowTarget: '#4f7646',
      willowMix: 0.34,
      peachTarget: '#5f8050',
      peachAltTarget: '#6e8c5b',
      peachMix: 0.86,
      bambooTarget: '#44764c',
      bambooMix: 0.38,
      lotusPadTarget: '#466c49',
      lotusPadMix: 0.3,
      lotusFlowerTint: [1.05, 0.94, 0.97],
      roofSnow: 0,
    },
    morphology: {
      peachClusterScale: 1.08,
      willowCurtainScaleX: 1.04,
      willowCurtainScaleY: 1.05,
      lotusPadScale: 1.14,
      lotusFlowerScale: 1.28,
    },
  },
  autumn: {
    id: 'autumn',
    label: '秋',
    gradeBias: {
      tintMul: [1.05, 0.99, 0.91],
      shadeMul: [1.02, 0.97, 0.94],
      liftAdd: [0.005, 0.003, 0],
      contrastMul: 1.03,
      saturationMul: 1.03,
      coolShadowMul: [1.02, 0.99, 0.96],
    },
    paperTint: [1.01, 0.985, 0.945],
    fogTint: [1.02, 0.985, 0.94],
    waterTint: [0.99, 0.98, 0.96],
    material: {
      grassTarget: '#b89a67',
      grassAltTarget: '#a58454',
      grassMix: 0.64,
      willowTarget: '#a98c51',
      willowMix: 0.68,
      // Restrained low-saturation Chinese painting maple crimson & warm ochre-gold (never neon)
      peachTarget: '#9b4f3e',
      peachAltTarget: '#bc8449',
      peachMix: 0.9,
      bambooTarget: '#5f7350',
      bambooMix: 0.3,
      lotusPadTarget: '#8b7652',
      lotusPadMix: 0.72,
      lotusFlowerTint: [0.92, 0.86, 0.82],
      roofSnow: 0,
    },
    morphology: {
      peachClusterScale: 0.96,
      willowCurtainScaleX: 0.88,
      willowCurtainScaleY: 0.92,
      lotusPadScale: 0.76,
      lotusFlowerScale: 0,
    },
  },
  winter: {
    id: 'winter',
    label: '冬',
    gradeBias: {
      tintMul: [0.95, 0.98, 1.04],
      shadeMul: [0.93, 0.98, 1.06],
      liftAdd: [0.005, 0.008, 0.013],
      contrastMul: 1.01,
      saturationMul: 0.86,
      coolShadowMul: [0.96, 0.99, 1.04],
    },
    paperTint: [0.965, 0.985, 1.02],
    fogTint: [0.95, 0.98, 1.03],
    waterTint: [0.89, 0.96, 1.05],
    material: {
      grassTarget: '#cfd9db',
      grassAltTarget: '#a8b7b6',
      grassMix: 0.72,
      willowTarget: '#949c9e',
      willowMix: 0.78,
      peachTarget: '#ced7da',
      peachAltTarget: '#b6c0c5',
      peachMix: 0.88,
      bambooTarget: '#4a645a',
      bambooMix: 0.42,
      lotusPadTarget: '#747b78',
      lotusPadMix: 0.75,
      lotusFlowerTint: [0.88, 0.9, 0.94],
      roofSnow: 0.64,
    },
    morphology: {
      peachClusterScale: 0.38,
      willowCurtainScaleX: 0.64,
      willowCurtainScaleY: 0.76,
      lotusPadScale: 0.46,
      lotusFlowerScale: 0,
    },
  },
};

export interface ComposedGrade {
  readonly coolShadow: readonly [number, number, number];
  readonly tint: readonly [number, number, number];
  readonly shade: readonly [number, number, number];
  readonly lift: readonly [number, number, number];
  readonly contrast: number;
  readonly saturation: number;
  readonly hemiBlend: number;
}

/**
 * Pure composition of whole-page day/dusk/night grade with weather and season bias.
 * For spring, returns the exact Step 24 values with zero numerical drift.
 */
export function composeSeasonalGrade(
  timeOfDay: TimeOfDay,
  season: Season = 'spring',
  weather: WeatherType = 'clear',
): ComposedGrade {
  const g = TIME_PRESETS[timeOfDay].grade;
  const b = SEASON_PRESETS[season].gradeBias;
  const isRain = weather === 'rain';
  const rainTintMul = isRain ? 0.94 : 1.0;

  // Attenuate seasonal lift slightly at night so cyan-indigo paper stays deep & crisp
  const liftScale = timeOfDay === 'night' ? 0.45 : 1.0;

  return {
    coolShadow: [
      g.coolShadow[0] * b.coolShadowMul[0],
      g.coolShadow[1] * b.coolShadowMul[1],
      g.coolShadow[2] * b.coolShadowMul[2],
    ],
    tint: [
      g.tint[0] * rainTintMul * b.tintMul[0],
      g.tint[1] * rainTintMul * b.tintMul[1],
      g.tint[2] * (isRain ? 0.97 : 1.0) * b.tintMul[2],
    ],
    shade: [
      g.shade[0] * b.shadeMul[0],
      g.shade[1] * b.shadeMul[1],
      g.shade[2] * (isRain ? 1.02 : 1.0) * b.shadeMul[2],
    ],
    lift: [
      g.lift[0] * (isRain ? 1.08 : 1.0) + b.liftAdd[0] * liftScale,
      g.lift[1] * (isRain ? 1.08 : 1.0) + b.liftAdd[1] * liftScale,
      g.lift[2] * (isRain ? 1.1 : 1.0) + b.liftAdd[2] * liftScale,
    ],
    contrast: g.contrast * (isRain ? 0.96 : 1.0) * b.contrastMul,
    saturation: g.saturation * (isRain ? 0.93 : 1.0) * b.saturationMul,
    hemiBlend: g.hemiBlend,
  };
}
