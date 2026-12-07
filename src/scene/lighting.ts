import * as THREE from 'three';
import { TimePreset } from '../style/palette';

export function createLighting(
  scene: THREE.Scene,
  preset: TimePreset,
): THREE.Group {
  const group = new THREE.Group();
  group.name = 'lighting';

  // Soft paper-bounce hemisphere illumination
  const hemiLight = new THREE.HemisphereLight(
    preset.hemiSky,
    preset.hemiGround,
    preset.hemiIntensity,
  );
  hemiLight.position.set(0, 48, 0);
  group.add(hemiLight);

  // Soft warm-white key light casting gentle ink shadows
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

  // Subtle celadon fill from opposite side to keep shadow faces airy and ink-like
  const fillLight = new THREE.DirectionalLight(
    preset.fillColor,
    preset.fillIntensity,
  );
  fillLight.position.set(-22, 18, -14);
  group.add(fillLight);

  scene.add(group);
  return group;
}
