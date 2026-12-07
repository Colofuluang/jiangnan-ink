export type TimeOfDay = 'day' | 'dusk' | 'night';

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
}

export const TIME_PRESETS: Record<TimeOfDay, TimePreset> = {
  day: {
    skyTop: '#e7ece8',
    skyMid: '#efeae0',
    skyHorizon: '#f4efe6',
    fogColor: '#f2ede3',
    fogDensity: 0.0082,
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
  },
  dusk: {
    skyTop: '#a8a9b2',
    skyMid: '#d9c5b4',
    skyHorizon: '#ead4bc',
    fogColor: '#e4cfba',
    fogDensity: 0.0095,
    hemiSky: '#f4dec6',
    hemiGround: '#6f6c6b',
    hemiIntensity: 0.92,
    sunColor: '#f7c592',
    sunIntensity: 1.15,
    sunPosition: [-28, 18, -16],
    fillColor: '#9eb0ba',
    fillIntensity: 0.38,
    waterColor: '#7c9292',
    mountainLayers: ['#747d86', '#94989d', '#b8b3b0'],
  },
  night: {
    skyTop: '#1b242c',
    skyMid: '#26333d',
    skyHorizon: '#35444e',
    fogColor: '#2d3b44',
    fogDensity: 0.0105,
    hemiSky: '#7d95a8',
    hemiGround: '#242e33',
    hemiIntensity: 0.62,
    sunColor: '#c9d9e8',
    sunIntensity: 0.65,
    sunPosition: [-18, 28, -22],
    fillColor: '#4e6372',
    fillIntensity: 0.3,
    waterColor: '#435a5e',
    mountainLayers: ['#243139', '#314049', '#41525b'],
  },
};

export function parseTimeOfDay(raw: string | null): TimeOfDay {
  if (raw === 'dusk' || raw === 'night') {
    return raw;
  }
  return 'day';
}
