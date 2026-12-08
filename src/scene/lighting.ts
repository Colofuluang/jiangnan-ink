import * as THREE from 'three';
import {
  FIXED_KEY_LIGHT_DIR,
  Season,
  TIME_PRESETS,
  TimeOfDay,
  WeatherType,
} from '../style/palette';
import {
  CELL_SIZE,
  GRID_COLS,
  GRID_ORIGIN_X,
  GRID_ORIGIN_Z,
  GRID_ROWS,
} from '../world/grid';
import { applyStylizedGrade } from './inkHelper';

export interface LightingController {
  group: THREE.Group;
  apply: (timeOfDay: TimeOfDay, weather: WeatherType, season?: Season) => void;
}

export function createLighting(
  scene: THREE.Scene,
  initialTime: TimeOfDay,
  initialWeather: WeatherType = 'clear',
): LightingController {
  const group = new THREE.Group();
  group.name = 'lighting';

  const preset = TIME_PRESETS[initialTime];

  // Derive world span and center purely from grid constants (never hardcode 108m)
  const worldWidth = GRID_COLS * CELL_SIZE;
  const worldDepth = GRID_ROWS * CELL_SIZE;
  const worldSpan = Math.max(worldWidth, worldDepth);
  const centerX = GRID_ORIGIN_X + worldWidth * 0.5;
  const centerZ = GRID_ORIGIN_Z + worldDepth * 0.5;

  const hemiLight = new THREE.HemisphereLight(
    preset.hemiSky,
    preset.hemiGround,
    preset.hemiIntensity,
  );
  hemiLight.position.set(centerX, worldSpan * 0.5, centerZ);
  group.add(hemiLight);

  const keyDir = new THREE.Vector3(
    FIXED_KEY_LIGHT_DIR[0],
    FIXED_KEY_LIGHT_DIR[1],
    FIXED_KEY_LIGHT_DIR[2],
  ).normalize();
  const keyDistance = worldSpan * 0.85;

  const keyLight = new THREE.DirectionalLight(
    preset.sunColor,
    preset.sunIntensity,
  );
  keyLight.target.position.set(centerX, 0, centerZ);
  group.add(keyLight.target);
  keyLight.position.set(
    centerX + keyDir.x * keyDistance,
    keyDir.y * keyDistance,
    centerZ + keyDir.z * keyDistance,
  );
  // Step 11 world-space grounding replaces the per-frame directional shadow pass.
  keyLight.castShadow = false;
  group.add(keyLight);

  const apply = (
    timeOfDay: TimeOfDay,
    weather: WeatherType,
    season: Season = 'spring',
  ): void => {
    const p = TIME_PRESETS[timeOfDay];
    const rainDim = weather === 'rain' ? 0.88 : 1.0;

    hemiLight.color.set(p.hemiSky);
    hemiLight.groundColor.set(p.hemiGround);
    hemiLight.intensity = p.hemiIntensity * (weather === 'rain' ? 0.95 : 1.0);

    keyLight.color.set(p.sunColor);
    keyLight.intensity = p.sunIntensity * rainDim;
    keyLight.position.set(
      centerX + keyDir.x * keyDistance,
      keyDir.y * keyDistance,
      centerZ + keyDir.z * keyDistance,
    );

    applyStylizedGrade(timeOfDay, weather, season);
  };

  apply(initialTime, initialWeather);
  scene.add(group);

  return { group, apply };
}
