import * as THREE from 'three';
import {
  Season,
  SEASON_PRESETS,
  TIME_PRESETS,
  TimeOfDay,
  WeatherType,
} from '../style/palette';
import {
  createMountainWashTexture,
  createSkyGradientTexture,
} from '../style/textures';
import { CELL_SIZE, GRID_COLS, GRID_ROWS, GRID_ORIGIN_X, GRID_ORIGIN_Z } from '../world/grid';

interface MountainBandSpec {
  radius: number;
  baseY: number;
  minHeight: number;
  maxHeight: number;
  seedOffset: number;
  opacity: number;
  layerIndex: 0 | 1 | 2;
}

export interface AtmosphereController {
  group: THREE.Group;
  apply: (timeOfDay: TimeOfDay, weather: WeatherType, season?: Season) => void;
  setOrthographic: (enabled: boolean) => void;
  setMistDensity: (mistDensity: number | null, immediate?: boolean) => void;
  update: (dt: number) => void;
  dispose: () => void;
}

/** Reference baseline world span (18 * 6m) used purely as a dimensionless normalization ratio. */
const BASELINE_GRID_CELLS = 18;
const BASELINE_CELL_METERS = 6;

function getWorldSpanScale(): { worldSpan: number; spanScale: number } {
  const worldSpan = Math.max(GRID_COLS, GRID_ROWS) * CELL_SIZE;
  const baselineSpan = BASELINE_GRID_CELLS * BASELINE_CELL_METERS;
  return {
    worldSpan,
    spanScale: worldSpan / baselineSpan,
  };
}

function buildMountainRibbon(
  spec: MountainBandSpec,
  texture: THREE.CanvasTexture,
): THREE.Mesh {
  const segments = 128;
  const arcStart = -Math.PI * 0.82;
  const arcEnd = Math.PI * 0.82;

  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i <= segments; i += 1) {
    const t = i / segments;
    const angle = arcStart + (arcEnd - arcStart) * t;
    const x = Math.sin(angle) * spec.radius;
    const z = -Math.cos(angle) * spec.radius;

    const p = t * Math.PI * 2 + spec.seedOffset;
    const ridgeNoise =
      0.5 +
      0.24 * Math.sin(p * 2.1 + 0.6) +
      0.16 * Math.sin(p * 4.3 + 1.9) +
      0.1 * Math.cos(p * 7.1 + 0.4);

    const flankFade = Math.sin(t * Math.PI);
    const height =
      spec.minHeight +
      (spec.maxHeight - spec.minHeight) *
        Math.max(0.08, ridgeNoise) *
        (0.45 + 0.55 * flankFade);

    positions.push(x, spec.baseY, z);
    uvs.push(t, 0);

    positions.push(x, spec.baseY + height, z);
    uvs.push(t, 1);

    if (i < segments) {
      const a = i * 2;
      const b = a + 1;
      const c = a + 2;
      const d = a + 3;
      indices.push(a, c, b, b, c, d);
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();

  const material = new THREE.MeshBasicMaterial({
    map: texture,
    transparent: true,
    opacity: spec.opacity,
    side: THREE.DoubleSide,
    fog: true,
    depthWrite: false,
  });

  const mesh = new THREE.Mesh(geometry, material);
  mesh.renderOrder = -1;
  return mesh;
}

export function createAtmosphere(
  scene: THREE.Scene,
  initialTime: TimeOfDay,
  initialWeather: WeatherType = 'clear',
): AtmosphereController {
  const group = new THREE.Group();
  group.name = 'atmosphere';

  const { worldSpan, spanScale } = getWorldSpanScale();

  // Pre-cache sky & mountain wash textures for instant, leak-free time switching
  const skyTexCache: Record<TimeOfDay, THREE.CanvasTexture> = {
    day: createSkyGradientTexture(
      TIME_PRESETS.day.skyTop,
      TIME_PRESETS.day.skyMid,
      TIME_PRESETS.day.skyHorizon,
    ),
    dusk: createSkyGradientTexture(
      TIME_PRESETS.dusk.skyTop,
      TIME_PRESETS.dusk.skyMid,
      TIME_PRESETS.dusk.skyHorizon,
    ),
    night: createSkyGradientTexture(
      TIME_PRESETS.night.skyTop,
      TIME_PRESETS.night.skyMid,
      TIME_PRESETS.night.skyHorizon,
    ),
  };

  const mountainTexCache: Record<
    TimeOfDay,
    [THREE.CanvasTexture, THREE.CanvasTexture, THREE.CanvasTexture]
  > = {
    day: [
      createMountainWashTexture(
        TIME_PRESETS.day.mountainLayers[0],
        TIME_PRESETS.day.fogColor,
      ),
      createMountainWashTexture(
        TIME_PRESETS.day.mountainLayers[1],
        TIME_PRESETS.day.fogColor,
      ),
      createMountainWashTexture(
        TIME_PRESETS.day.mountainLayers[2],
        TIME_PRESETS.day.fogColor,
      ),
    ],
    dusk: [
      createMountainWashTexture(
        TIME_PRESETS.dusk.mountainLayers[0],
        TIME_PRESETS.dusk.fogColor,
      ),
      createMountainWashTexture(
        TIME_PRESETS.dusk.mountainLayers[1],
        TIME_PRESETS.dusk.fogColor,
      ),
      createMountainWashTexture(
        TIME_PRESETS.dusk.mountainLayers[2],
        TIME_PRESETS.dusk.fogColor,
      ),
    ],
    night: [
      createMountainWashTexture(
        TIME_PRESETS.night.mountainLayers[0],
        TIME_PRESETS.night.fogColor,
      ),
      createMountainWashTexture(
        TIME_PRESETS.night.mountainLayers[1],
        TIME_PRESETS.night.fogColor,
      ),
      createMountainWashTexture(
        TIME_PRESETS.night.mountainLayers[2],
        TIME_PRESETS.night.fogColor,
      ),
    ],
  };

  const skyGeo = new THREE.SphereGeometry(worldSpan * 1.95, 32, 24);
  const skyMat = new THREE.MeshBasicMaterial({
    map: skyTexCache[initialTime],
    side: THREE.BackSide,
    fog: false,
    depthWrite: false,
  });
  const skyDome = new THREE.Mesh(skyGeo, skyMat);
  skyDome.renderOrder = -2;
  group.add(skyDome);

  const bands: MountainBandSpec[] = [
    {
      radius: worldSpan * 1.28,
      baseY: -3,
      minHeight: 16 * spanScale,
      maxHeight: 42 * spanScale,
      seedOffset: 0.4,
      opacity: 0.72,
      layerIndex: 2,
    },
    {
      radius: worldSpan * 1.04,
      baseY: -2.5,
      minHeight: 11 * spanScale,
      maxHeight: 30 * spanScale,
      seedOffset: 2.35,
      opacity: 0.82,
      layerIndex: 1,
    },
    {
      radius: worldSpan * 0.82,
      baseY: -2,
      minHeight: 7 * spanScale,
      maxHeight: 20 * spanScale,
      seedOffset: 4.15,
      opacity: 0.88,
      layerIndex: 0,
    },
  ];

  const mountainEntries: Array<{
    material: THREE.MeshBasicMaterial;
    layerIndex: 0 | 1 | 2;
  }> = [];

  for (const band of bands) {
    const mesh = buildMountainRibbon(
      band,
      mountainTexCache[initialTime][band.layerIndex],
    );
    mesh.position.set(GRID_ORIGIN_X + GRID_COLS * CELL_SIZE / 2, 0, GRID_ORIGIN_Z + GRID_ROWS * CELL_SIZE / 2);
    mountainEntries.push({
      material: mesh.material as THREE.MeshBasicMaterial,
      layerIndex: band.layerIndex,
    });
    group.add(mesh);
  }

  const initialFogDensity = TIME_PRESETS[initialTime].fogDensity / spanScale;
  const bgColor = new THREE.Color();
  const fog = new THREE.FogExp2(
    TIME_PRESETS[initialTime].fogColor,
    initialFogDensity,
  );
  scene.background = bgColor;
  scene.fog = fog;

  let baseFogDensity = initialFogDensity;
  let orthographic = false;
  let mistOverride: number | null = null;
  let targetFogDensity = baseFogDensity;

  const recomputeTargetFog = (): void => {
    if (mistOverride === null) {
      targetFogDensity = baseFogDensity;
    } else {
      const clamped = THREE.MathUtils.clamp(mistOverride, 0, 1);
      // Map mistDensity [0, 1] smoothly around base fog density (0.65x clear -> 1.55x misty)
      const factor = 0.65 + clamped * 0.9;
      targetFogDensity = baseFogDensity * factor;
    }
    // Orthographic framing uses zoom, so camera depth must not wash out the finite model.
    if (orthographic) targetFogDensity *= 0.12;
  };

  const apply = (
    timeOfDay: TimeOfDay,
    weather: WeatherType,
    season: Season = 'spring',
  ): void => {
    const preset = TIME_PRESETS[timeOfDay];
    const [ftR, ftG, ftB] = SEASON_PRESETS[season].fogTint;
    const currentSpanScale = getWorldSpanScale().spanScale;
    bgColor.set(preset.fogColor);
    bgColor.setRGB(
      Math.min(1, bgColor.r * ftR),
      Math.min(1, bgColor.g * ftG),
      Math.min(1, bgColor.b * ftB),
    );
    fog.color.copy(bgColor);
    baseFogDensity =
      (weather === 'rain' ? preset.rainFogDensity : preset.fogDensity) /
      currentSpanScale;
    recomputeTargetFog();
    fog.density = targetFogDensity;

    skyMat.map = skyTexCache[timeOfDay];
    skyMat.color.setRGB(
      Math.min(1, ftR),
      Math.min(1, ftG),
      Math.min(1, ftB),
    );
    skyMat.needsUpdate = true;

    for (const entry of mountainEntries) {
      entry.material.map = mountainTexCache[timeOfDay][entry.layerIndex];
      entry.material.color.setRGB(
        Math.min(1, ftR),
        Math.min(1, ftG),
        Math.min(1, ftB),
      );
      entry.material.needsUpdate = true;
    }
  };

  const setMistDensity = (
    mistDensity: number | null,
    immediate = false,
  ): void => {
    mistOverride =
      mistDensity === null || !Number.isFinite(mistDensity)
        ? null
        : THREE.MathUtils.clamp(mistDensity, 0, 1);
    recomputeTargetFog();
    if (immediate) {
      fog.density = targetFogDensity;
    }
  };

  const setOrthographic = (enabled: boolean): void => {
    orthographic = enabled;
    recomputeTargetFog();
    fog.density = targetFogDensity;
    // The overhead composition is paper and model; distant washes belong to the roaming horizon.
    for (const mesh of group.children) if (mesh !== skyDome) mesh.visible = !enabled;
  };

  const update = (dt: number): void => {
    const rate = 1 - Math.exp(-dt * 3.2);
    if (Math.abs(targetFogDensity - fog.density) > 0.00002) {
      fog.density += (targetFogDensity - fog.density) * rate;
    } else {
      fog.density = targetFogDensity;
    }
  };

  apply(initialTime, initialWeather);
  scene.add(group);

  const dispose = (): void => {
    for (const key of ['day', 'dusk', 'night'] as const) {
      skyTexCache[key].dispose();
      for (const tex of mountainTexCache[key]) {
        tex.dispose();
      }
    }
  };

  return { group, apply, setOrthographic, setMistDensity, update, dispose };
}
