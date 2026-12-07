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
  canalWater: '#8ea7a2',
  canalBed: '#5b726f',
  cinnabar: '#b84438',
} as const;

export interface TimePreset {
  skyTop: string;
  skyMid: string;
  skyHorizon: string;
  fogColor: string;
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
}

export const TIME_PRESETS: Record<TimeOfDay, TimePreset> = {
  day: {
    skyTop: '#e7ece8',
    skyMid: '#efeae0',
    skyHorizon: '#f4efe6',
    fogColor: '#f2ede3',
    fogDensity: 0.0082,
    rainFogDensity: 0.0112,
    hemiSky: '#faf6ee',
    hemiGround: '#8b9691',
    hemiIntensity: 1.15,
    sunColor: '#fff6e8',
    sunIntensity: 1.25,
    sunPosition: [26, 36, 20],
    fillColor: '#d7e3e0',
    fillIntensity: 0.42,
    waterColor: '#8ea7a2',
    mountainLayers: ['#8c9c9d', '#a9b5b4', '#c7cfcc'],
    rainColor: '#d9e3e1',
    rainOpacity: 0.34,
  },
  dusk: {
    skyTop: '#8e96a6',
    skyMid: '#ccaeb0',
    skyHorizon: '#e5ccb6',
    fogColor: '#dfc6b2',
    fogDensity: 0.0094,
    rainFogDensity: 0.0124,
    hemiSky: '#f0d8c0',
    hemiGround: '#5f656d',
    hemiIntensity: 0.88,
    sunColor: '#f5be88',
    sunIntensity: 1.05,
    sunPosition: [-28, 17, -16],
    fillColor: '#8ea3b2',
    fillIntensity: 0.4,
    waterColor: '#6f878c',
    mountainLayers: ['#66727f', '#858d97', '#aba8ab'],
    rainColor: '#e2d7cd',
    rainOpacity: 0.3,
  },
  night: {
    // Ink-indigo misty night (青黛墨蓝夜雾), never pitch black
    skyTop: '#16232e',
    skyMid: '#213340',
    skyHorizon: '#2e4350',
    fogColor: '#273a46',
    fogDensity: 0.0098,
    rainFogDensity: 0.0128,
    hemiSky: '#7d9db5',
    hemiGround: '#24343c',
    hemiIntensity: 0.68,
    sunColor: '#bfd4e6',
    sunIntensity: 0.58,
    sunPosition: [-18, 28, -22],
    fillColor: '#4c6678',
    fillIntensity: 0.34,
    waterColor: '#364d56',
    mountainLayers: ['#1f303b', '#2b3e4a', '#394f5c'],
    rainColor: '#9eb8c7',
    rainOpacity: 0.28,
  },
};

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
