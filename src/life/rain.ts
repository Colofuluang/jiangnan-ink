import * as THREE from 'three';
import { STAGE_LAYOUT } from '../scene/layout';
import { TIME_PRESETS, TimeOfDay, WeatherType } from '../style/palette';

export interface RainController {
  group: THREE.Group;
  setState: (weather: WeatherType, timeOfDay: TimeOfDay) => void;
  update: (dt: number) => void;
  dispose: () => void;
}

interface DropSeed {
  x: number;
  y: number;
  z: number;
  speed: number;
  length: number;
}

interface RippleRing {
  mesh: THREE.Mesh;
  material: THREE.MeshBasicMaterial;
  age: number;
  duration: number;
}

function createRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Restrained, translucent ink-wash Jiangnan drizzle (江南细雨):
 * slender slanted rain streaks + subtle expanding canal water ripples.
 */
export function createRainSystem(
  scene: THREE.Scene,
  initialWeather: WeatherType,
  initialTime: TimeOfDay,
): RainController {
  const group = new THREE.Group();
  group.name = 'jiangnan-drizzle';
  group.userData.inkOutlineExclude = true;

  const rng = createRng(804219);
  const dropCount = 460;
  const xSpan = 52;
  const yMax = 25;
  const zMin = -44;
  const zMax = 30;
  const slantX = 0.22;
  const slantZ = 0.08;

  const drops: DropSeed[] = [];
  const positions = new Float32Array(dropCount * 2 * 3);

  for (let i = 0; i < dropCount; i += 1) {
    const drop: DropSeed = {
      x: (rng() - 0.5) * xSpan,
      y: rng() * yMax,
      z: zMin + rng() * (zMax - zMin),
      speed: 14.5 + rng() * 5.5,
      length: 0.95 + rng() * 0.65,
    };
    drops.push(drop);

    const idx = i * 6;
    positions[idx] = drop.x;
    positions[idx + 1] = drop.y;
    positions[idx + 2] = drop.z;
    positions[idx + 3] = drop.x + slantX * drop.length;
    positions[idx + 4] = drop.y - drop.length;
    positions[idx + 5] = drop.z + slantZ * drop.length;
  }

  const rainGeo = new THREE.BufferGeometry();
  const posAttr = new THREE.BufferAttribute(positions, 3);
  rainGeo.setAttribute('position', posAttr);

  const rainMat = new THREE.LineBasicMaterial({
    color: TIME_PRESETS[initialTime].rainColor,
    transparent: true,
    opacity: TIME_PRESETS[initialTime].rainOpacity,
    depthWrite: false,
  });

  const rainLines = new THREE.LineSegments(rainGeo, rainMat);
  rainLines.frustumCulled = false;
  group.add(rainLines);

  // Subtle concentric water ripple rings on the canal surface during rain
  const rippleGeo = new THREE.RingGeometry(0.16, 0.21, 20);
  const ripples: RippleRing[] = [];
  const rippleCount = 18;

  for (let i = 0; i < rippleCount; i += 1) {
    const mat = new THREE.MeshBasicMaterial({
      color: TIME_PRESETS[initialTime].rainColor,
      transparent: true,
      opacity: 0.22,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(rippleGeo, mat);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(
      (rng() - 0.5) * (STAGE_LAYOUT.canalHalfWidth * 1.75),
      STAGE_LAYOUT.waterY + 0.02,
      -26 + rng() * 52,
    );
    const duration = 1.1 + rng() * 0.9;
    const age = rng() * duration;
    const progress = age / duration;
    const scale = 0.35 + progress * 2.1;
    mesh.scale.set(scale, scale, 1);
    mat.opacity = (1 - progress) * 0.28;
    group.add(mesh);
    ripples.push({ mesh, material: mat, age, duration });
  }

  let active = initialWeather === 'rain';
  group.visible = active;

  const setState = (weather: WeatherType, timeOfDay: TimeOfDay): void => {
    active = weather === 'rain';
    group.visible = active;
    const preset = TIME_PRESETS[timeOfDay];
    rainMat.color.set(preset.rainColor);
    rainMat.opacity = preset.rainOpacity;
    for (const ripple of ripples) {
      ripple.material.color.set(preset.rainColor);
    }
  };

  const update = (dt: number): void => {
    if (!active) {
      return;
    }

    const arr = posAttr.array as Float32Array;
    for (let i = 0; i < dropCount; i += 1) {
      const drop = drops[i];
      if (!drop) {
        continue;
      }
      drop.y -= drop.speed * dt;
      drop.x += slantX * drop.speed * 0.16 * dt;
      if (drop.y < 0.1) {
        drop.y = yMax + (i % 5) * 0.35;
        drop.x = ((i * 73.13) % xSpan) - xSpan * 0.5;
      }

      const idx = i * 6;
      arr[idx] = drop.x;
      arr[idx + 1] = drop.y;
      arr[idx + 2] = drop.z;
      arr[idx + 3] = drop.x + slantX * drop.length;
      arr[idx + 4] = drop.y - drop.length;
      arr[idx + 5] = drop.z + slantZ * drop.length;
    }
    posAttr.needsUpdate = true;

    for (const ripple of ripples) {
      ripple.age += dt;
      if (ripple.age >= ripple.duration) {
        ripple.age = 0;
        ripple.mesh.position.x =
          (rng() - 0.5) * (STAGE_LAYOUT.canalHalfWidth * 1.75);
        ripple.mesh.position.z = -26 + rng() * 52;
      }
      const progress = ripple.age / ripple.duration;
      const scale = 0.35 + progress * 2.2;
      ripple.mesh.scale.set(scale, scale, 1);
      ripple.material.opacity = (1 - progress) * 0.28;
    }
  };

  const dispose = (): void => {
    rainGeo.dispose();
    rainMat.dispose();
    rippleGeo.dispose();
    for (const ripple of ripples) {
      ripple.material.dispose();
    }
  };

  scene.add(group);
  return { group, setState, update, dispose };
}
