import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import './style/base.css';
import { createAmbientAudio } from './audio/ambientAudio';
import { createFocusGrowthController } from './life/focusGrowth';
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
import { STAGE_LAYOUT } from './scene/layout';
import { createLighting } from './scene/lighting';
import {
  parseTimeOfDay,
  parseWeather,
  TimeOfDay,
  WeatherType,
} from './style/palette';
import { createControlBar, ViewMode } from './ui/controlBar';
import { createFocusBar } from './ui/focusBar';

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

function parseFocusProgress(raw: string | null): number | null {
  if (raw === null || raw.trim() === '') {
    return null;
  }
  const parsed = Number.parseFloat(raw);
  if (!Number.isFinite(parsed)) {
    return null;
  }
  return Math.max(0, Math.min(1, parsed));
}

function easeInOutCubic(t: number): number {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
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
  const focusFast =
    params.get('focusFast') === '1' || params.get('focusFast') === 'true';
  const initialFocusProgress = parseFocusProgress(params.get('focusProgress'));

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
  controls.dampingFactor = 0.065;
  controls.rotateSpeed = 0.65;
  controls.zoomSpeed = 0.8;
  controls.panSpeed = 0.55;
  controls.screenSpacePanning = false;
  controls.minPolarAngle = 0.18;
  controls.maxPolarAngle = Math.PI * 0.465;
  controls.minDistance = 8;
  controls.maxDistance = 78;
  controls.target.set(...camPreset.target);
  controls.update();

  // Stage + Step 2 architecture + Step 3 ecology & living motion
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

  if (initialLanterns > 0 && initialFocusProgress === null) {
    lanterns.seedInitialLanterns(initialLanterns);
  }

  // Step 4: Procedural Web Audio ambient synthesizer + Focus-driven town growth
  const ambientAudio = createAmbientAudio(weather);
  const focusGrowth = createFocusGrowthController({
    houses,
    pagoda,
    foliage,
    watercraft,
    lanterns,
  });

  let cameraTransition: CameraTransition | null = null;
  const cancelTransition = (): void => {
    cameraTransition = null;
  };
  controls.addEventListener('start', cancelTransition);
  renderer.domElement.addEventListener('pointerdown', cancelTransition, {
    passive: true,
  });
  renderer.domElement.addEventListener('wheel', cancelTransition, {
    passive: true,
  });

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
    ambientAudio.setWeather(weather);
    focusBar.setTheme(timeOfDay);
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
          duration: 1.05,
        };
        syncControlBar();
      },
    },
  );

  const focusBar = createFocusBar(
    container,
    {
      initialTimeOfDay: timeOfDay,
      fastMode: focusFast,
      initialProgress: initialFocusProgress,
    },
    {
      onFocusModeChange: (active, progress, immediate) => {
        focusGrowth.setFocusMode(active, progress, immediate);
        syncControlBar();
      },
      onFocusProgress: (progress, immediate) => {
        focusGrowth.setProgress(progress, immediate);
        syncControlBar();
      },
      onRunningStateChange: (running) => {
        // Keep ambient sound smoothly audible when running or in free roam;
        // do not hard-cut, only keep smooth GainNode envelope if user toggles
        ambientAudio.setPaused(false);
        if (running) {
          syncControlBar();
        }
      },
      onToggleRainAudio: (enabled) => {
        ambientAudio.setRainEnabled(enabled);
      },
      onToggleWaterAudio: (enabled) => {
        ambientAudio.setWaterEnabled(enabled);
      },
      getStageLabel: (progress) => focusGrowth.getStageLabel(progress),
    },
  );

  const handleResize = (): void => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
  };
  window.addEventListener('resize', handleResize);

  const clampCameraSafetyBounds = (): void => {
    controls.target.x = THREE.MathUtils.clamp(controls.target.x, -24, 24);
    controls.target.y = THREE.MathUtils.clamp(controls.target.y, 1.2, 14);
    controls.target.z = THREE.MathUtils.clamp(controls.target.z, -58, 36);
    const minCamY = STAGE_LAYOUT.waterY + 1.45;
    if (camera.position.y < minCamY) {
      camera.position.y = minCamY;
    }
  };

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
      const rawT = Math.min(
        1,
        cameraTransition.elapsed / cameraTransition.duration,
      );
      const ease = easeInOutCubic(rawT);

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

    focusGrowth.update(dt);
    canal.update(dt, elapsed);
    foliage.update(elapsed);
    watercraft.update(elapsed);
    rain.update(dt);
    lanterns.update(dt, elapsed);

    controls.update();
    clampCameraSafetyBounds();
    renderer.render(scene, camera);
  };
  rafId = window.requestAnimationFrame(renderLoop);

  const handleUnload = (): void => {
    window.cancelAnimationFrame(rafId);
    window.removeEventListener('resize', handleResize);
    window.removeEventListener('beforeunload', handleUnload);
    controls.removeEventListener('start', cancelTransition);
    renderer.domElement.removeEventListener('pointerdown', cancelTransition);
    renderer.domElement.removeEventListener('wheel', cancelTransition);
    focusBar.dispose();
    ambientAudio.dispose();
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
