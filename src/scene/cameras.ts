export type CameraPresetName =
  | 'bridge'
  | 'overview'
  | 'build'
  | 'pagoda'
  | 'house-close'
  | 'boat';

export interface CameraPreset {
  position: [number, number, number];
  target: [number, number, number];
  fov: number;
}

export const CAMERA_PRESETS: Record<CameraPresetName, CameraPreset> = {
  bridge: {
    position: [10.2, 5.6, 20.4],
    target: [0.8, 4.3, -4.0],
    fov: 40,
  },
  overview: {
    position: [33.5, 25.5, 40.5],
    target: [1.5, 6.0, -11.5],
    fov: 39,
  },
  build: {
    position: [28.0, 36.0, 36.0],
    target: [0.0, 1.4, -8.5],
    fov: 38,
  },
  pagoda: {
    position: [-8.5, 9.6, -19.0],
    target: [11.0, 11.6, -54.0],
    fov: 40,
  },
  'house-close': {
    position: [1.8, 5.8, 22.8],
    target: [-13.6, 5.1, 12.8],
    fov: 34,
  },
  boat: {
    position: [9.2, 3.0, 17.6],
    target: [0.35, 1.45, 10.5],
    fov: 36,
  },
};

export function parseCameraPreset(raw: string | null): CameraPresetName {
  if (
    raw === 'overview' ||
    raw === 'build' ||
    raw === 'pagoda' ||
    raw === 'house-close' ||
    raw === 'boat'
  ) {
    return raw;
  }
  return 'bridge';
}
