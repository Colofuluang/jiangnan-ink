export type CameraPresetName = 'bridge' | 'overview' | 'pagoda';

export interface CameraPreset {
  position: [number, number, number];
  target: [number, number, number];
  fov: number;
}

export const CAMERA_PRESETS: Record<CameraPresetName, CameraPreset> = {
  bridge: {
    position: [14.2, 5.4, 17.5],
    target: [-0.4, 1.85, -2.5],
    fov: 38,
  },
  overview: {
    position: [28.0, 23.5, 31.0],
    target: [0.5, 1.0, -7.5],
    fov: 36,
  },
  pagoda: {
    position: [-7.5, 7.6, -24.0],
    target: [11.0, 3.2, -54.0],
    fov: 38,
  },
};

export function parseCameraPreset(raw: string | null): CameraPresetName {
  if (raw === 'overview' || raw === 'pagoda') {
    return raw;
  }
  return 'bridge';
}
