import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import './style/base.css';
import { createRiverLanternSystem } from './life/lanterns';
import { createRainSystem } from './life/rain';
import { createWatercraftSystem } from './life/watercraft';
import { createArchBridge } from './models/archBridge';
import { createJiangnanFoliage } from './models/foliage';
import { createWaterfrontHouses } from './models/houses';
import { createOctagonalPagoda } from './models/pagoda';
import { createAtmosphere } from './scene/atmosphere';
import {
  CAMERA_PRESETS,
  CameraPresetName,
  parseCameraPreset,
} from './scene/cameras';
import { createCanalStage } from './scene/canal';
import { createLighting } from './scene/lighting';
import {
  parseTimeOfDay,
  parseWeather,
  TimeOfDay,
  WeatherType,
} from './style/palette';
import { createControlBar, ViewMode } from './ui/controlBar';

declare global {
  interface Window {
    __JIANGNAN_READY__?: boolean;
  }
}

interface CameraTransition {
  startPos: THREE.Vector3;
  endPos: THREE.Vector3;
  startTarget: THREE.Vector3;
  endTarget: THREE.Vector3;
  startFov: number;
  endFov: number;
  elapsed: number;
  duration: number;
}

function parseLanternCount(raw: string | null): number {
  if (!raw) {
    return 0;
  }
  const parsed = Number.parseInt(raw, 10);
  if (!Number.isFinite(parsed) || parsed <= 0) {
    return 0;
  }
  return Math.min(24, parsed);
}

function bootstrap(): void {
  const container = document.getElementById('app');
  if (!container) {
    throw new Error('Missing #app root element');
  }

  const params = new URLSearchParams(window.location.search);
  const camName: CameraPresetName = parseCameraPreset(params.get('cam'));
  let timeOfDay: TimeOfDay = parseTimeOfDay(params.get('time'));
  let weather: WeatherType = parseWeather(params.get('weather'));
  let viewMode: ViewMode = camName === 'overview' ? 'overview' : 'bridge';
  const initialLanterns = parseLanternCount(params.get('lanterns'));

  const camPreset = CAMERA_PRESETS[camName];

  const scene = new THREE.Scene();

  const camera = new THREE.PerspectiveCamera(
    camPreset.fov,
    window.innerWidth / window.innerHeight,
    0.2,
    360,
  );
  camera.position.set(...camPreset.position);

  const renderer = new THREE.WebGLRenderer({
    antialias: true,
    powerPreference: 'high-performance',
    preserveDrawingBuffer: true,
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.NoToneMapping;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  container.appendChild(renderer.domElement);

  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.06;
  controls.maxPolarAngle = Math.PI * 0.485;
  controls.minDistance = 6;
  controls.maxDistance = 90;
  controls.target.set(...camPreset.target);
  controls.update();

  // Stage + Step 2 architecture + Step 3 Jiangnan ecology & living motion
  const atmosphere = createAtmosphere(scene, timeOfDay, weather);
  const lighting = createLighting(scene, timeOfDay, weather);
  const canal = createCanalStage(scene, timeOfDay);
  createArchBridge(scene);
  const houses = createWaterfrontHouses(scene, timeOfDay);
  const pagoda = createOctagonalPagoda(scene, timeOfDay);
  const foliage = createJiangnanFoliage(scene);
  const watercraft = createWatercraftSystem(scene, timeOfDay);
  const rain = createRainSystem(scene, weather, timeOfDay);
  const lanterns = createRiverLanternSystem(scene, timeOfDay);

  if (initialLanterns > 0) {
    lanterns.seedInitialLanterns(initialLanterns);
  }

  let cameraTransition: CameraTransition | null = null;
  const cancelTransition = (): void => {
    cameraTransition = null;
  };
  controls.addEventListener('start', cancelTransition);

  const syncControlBar = (): void => {
    controlBar.syncState({
      timeOfDay,
      weather,
      viewMode,
      lanternCount: lanterns.getCount(),
    });
  };

  const applyEnvironment = (): void => {
    atmosphere.apply(timeOfDay, weather);
    lighting.apply(timeOfDay, weather);
    canal.apply(timeOfDay);
    houses.setTimeOfDay(timeOfDay);
    pagoda.setTimeOfDay(timeOfDay);
    watercraft.setTimeOfDay(timeOfDay);
    rain.setState(weather, timeOfDay);
    lanterns.setTimeOfDay(timeOfDay);
    syncControlBar();
  };

  const controlBar = createControlBar(
    container,
    {
      timeOfDay,
      weather,
      viewMode,
      lanternCount: lanterns.getCount(),
    },
    {
      onTimeChange: (nextTime) => {
        if (nextTime === timeOfDay) {
          return;
        }
        timeOfDay = nextTime;
        applyEnvironment();
      },
      onWeatherChange: (nextWeather) => {
        if (nextWeather === weather) {
          return;
        }
        weather = nextWeather;
        applyEnvironment();
      },
      onReleaseLantern: () => {
        lanterns.spawnLantern();
        syncControlBar();
      },
      onViewChange: (nextView) => {
        viewMode = nextView;
        const targetPreset = CAMERA_PRESETS[nextView];
        cameraTransition = {
          startPos: camera.position.clone(),
          endPos: new THREE.Vector3(...targetPreset.position),
          startTarget: controls.target.clone(),
          endTarget: new THREE.Vector3(...targetPreset.target),
          startFov: camera.fov,
          endFov: targetPreset.fov,
          elapsed: 0,
          duration: 0.9,
        };
        syncControlBar();
      },
    },
  );

  const handleResize = (): void => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
  };
  window.addEventListener('resize', handleResize);

  // Render first deterministic t=0 frame immediately and flag readiness for screenshot capture
  renderer.render(scene, camera);
  window.__JIANGNAN_READY__ = true;

  let rafId = 0;
  let lastTimestamp = performance.now();
  let elapsed = 0;

  const renderLoop = (now: number): void => {
    rafId = window.requestAnimationFrame(renderLoop);
    const dt = Math.min(0.05, Math.max(0, (now - lastTimestamp) / 1000));
    lastTimestamp = now;
    elapsed += dt;

    if (cameraTransition) {
      cameraTransition.elapsed += dt;
      const rawT = Math.min(1, cameraTransition.elapsed / cameraTransition.duration);
      const ease = 1 - Math.pow(1 - rawT, 3);

      camera.position.lerpVectors(
        cameraTransition.startPos,
        cameraTransition.endPos,
        ease,
      );
      controls.target.lerpVectors(
        cameraTransition.startTarget,
        cameraTransition.endTarget,
        ease,
      );
      camera.fov =
        cameraTransition.startFov +
        (cameraTransition.endFov - cameraTransition.startFov) * ease;
      camera.updateProjectionMatrix();

      if (rawT >= 1) {
        cameraTransition = null;
      }
    }

    canal.update(dt, elapsed);
    foliage.update(elapsed);
    watercraft.update(elapsed);
    rain.update(dt);
    lanterns.update(dt, elapsed);

    controls.update();
    renderer.render(scene, camera);
  };
  rafId = window.requestAnimationFrame(renderLoop);

  const handleUnload = (): void => {
    window.cancelAnimationFrame(rafId);
    window.removeEventListener('resize', handleResize);
    window.removeEventListener('beforeunload', handleUnload);
    controls.removeEventListener('start', cancelTransition);
    controlBar.dispose();
    atmosphere.dispose();
    rain.dispose();
    lanterns.dispose();
    controls.dispose();
    renderer.dispose();
  };
  window.addEventListener('beforeunload', handleUnload);
}

bootstrap();
