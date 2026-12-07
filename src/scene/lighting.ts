import * as THREE from 'three';
import {
  TIME_PRESETS,
  TimeOfDay,
  WeatherType,
} from '../style/palette';

export interface LightingController {
  group: THREE.Group;
  apply: (timeOfDay: TimeOfDay, weather: WeatherType) => void;
}

export function createLighting(
  scene: THREE.Scene,
  initialTime: TimeOfDay,
  initialWeather: WeatherType = 'clear',
): LightingController {
  const group = new THREE.Group();
  group.name = 'lighting';

  const preset = TIME_PRESETS[initialTime];

  const hemiLight = new THREE.HemisphereLight(
    preset.hemiSky,
    preset.hemiGround,
    preset.hemiIntensity,
  );
  hemiLight.position.set(0, 48, 0);
  group.add(hemiLight);

  const keyLight = new THREE.DirectionalLight(
    preset.sunColor,
    preset.sunIntensity,
  );
  keyLight.position.set(...preset.sunPosition);
  keyLight.castShadow = true;
  keyLight.shadow.mapSize.set(2048, 2048);
  keyLight.shadow.camera.near = 6;
  keyLight.shadow.camera.far = 110;
  keyLight.shadow.camera.left = -34;
  keyLight.shadow.camera.right = 34;
  keyLight.shadow.camera.top = 34;
  keyLight.shadow.camera.bottom = -34;
  keyLight.shadow.bias = -0.0005;
  keyLight.shadow.normalBias = 0.025;
  group.add(keyLight);

  const fillLight = new THREE.DirectionalLight(
    preset.fillColor,
    preset.fillIntensity,
  );
  fillLight.position.set(-22, 18, -14);
  group.add(fillLight);

  const apply = (timeOfDay: TimeOfDay, weather: WeatherType): void => {
    const p = TIME_PRESETS[timeOfDay];
    const rainDim = weather === 'rain' ? 0.84 : 1.0;

    hemiLight.color.set(p.hemiSky);
    hemiLight.groundColor.set(p.hemiGround);
    hemiLight.intensity = p.hemiIntensity * (weather === 'rain' ? 0.94 : 1.0);

    keyLight.color.set(p.sunColor);
    keyLight.intensity = p.sunIntensity * rainDim;
    keyLight.position.set(...p.sunPosition);

    fillLight.color.set(p.fillColor);
    fillLight.intensity = p.fillIntensity * (weather === 'rain' ? 1.12 : 1.0);
  };

  apply(initialTime, initialWeather);
  scene.add(group);

  return { group, apply };
}
