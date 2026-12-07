import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import './style/base.css';
import {
  createMulberry32,
  DEFAULT_INSCRIPTION,
  fnv1aHash,
  PoemToSceneResult,
} from './ai/localPoemEngine';
import { requestChronicle, requestPoemToScene } from './ai/poemClient';
import { createAmbientAudio } from './audio/ambientAudio';
import { createFocusGrowthController } from './life/focusGrowth';
import { createRiverLanternSystem } from './life/lanterns';
import { createRainSystem } from './life/rain';
import { createWatercraftSystem } from './life/watercraft';
import { createAtmosphere } from './scene/atmosphere';
import {
  CAMERA_PRESETS,
  CameraPresetName,
  parseCameraPreset,
} from './scene/cameras';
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
import { createPoemInscription } from './ui/poemInscription';
import { createPoemModal } from './ui/poemModal';
import { createPostcardModal } from './ui/postcardModal';
import { createDefaultTown, createEmptyTown } from './world/blueprints';
import { JiangnanWorld } from './world/grid';
import {
  createHistory,
  redoHistory,
  undoHistory,
  WorldHistory,
} from './world/history';
import { clearSavedWorld, loadSavedWorld, saveWorld } from './world/storage';
import { createTownBuilder } from './world/townBuilder';

declare global {
  interface Window {
    __JIANGNAN_READY__?: boolean;
    __JIANGNAN_DEBUG__?: {
      getTownStats: () => {
        cols: number;
        rows: number;
        cellSize: number;
        houseCount: number;
        wallCount: number;
        pagodaCount: number;
        willowCount: number;
        peachCount: number;
        lotusCount: number;
        source: 'url-default' | 'url-empty' | 'storage' | 'default';
        recoveredFromError: boolean;
      };
    };
  }
}

type TownQueryParam = 'default' | 'empty' | null;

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

function parseTownParam(raw: string | null): TownQueryParam {
  if (raw === 'default' || raw === 'empty') {
    return raw;
  }
  return null;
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

function resolveInitialWorld(townParam: TownQueryParam): {
  world: JiangnanWorld;
  source: 'url-default' | 'url-empty' | 'storage' | 'default';
  recoveredFromError: boolean;
} {
  // ?town=default|empty only overrides the current debug session and never overwrites localStorage
  if (townParam === 'default') {
    return {
      world: createDefaultTown(),
      source: 'url-default',
      recoveredFromError: false,
    };
  }
  if (townParam === 'empty') {
    return {
      world: createEmptyTown(),
      source: 'url-empty',
      recoveredFromError: false,
    };
  }
  const loaded = loadSavedWorld();
  return {
    world: loaded.world,
    source: loaded.source,
    recoveredFromError: loaded.recoveredFromError,
  };
}

function bootstrap(): void {
  const container = document.getElementById('app');
  if (!container) {
    throw new Error('Missing #app root element');
  }

  const params = new URLSearchParams(window.location.search);
  const camName: CameraPresetName = parseCameraPreset(params.get('cam'));
  const townParam = parseTownParam(params.get('town'));
  let timeOfDay: TimeOfDay = parseTimeOfDay(params.get('time'));
  let weather: WeatherType = parseWeather(params.get('weather'));
  let viewMode: ViewMode = camName === 'overview' ? 'overview' : 'bridge';
  const initialLanterns = parseLanternCount(params.get('lanterns'));
  const focusFast =
    params.get('focusFast') === '1' || params.get('focusFast') === 'true';
  const initialFocusProgress = parseFocusProgress(params.get('focusProgress'));
  const initialPoemQuery = params.get('poem')?.trim() ?? '';
  const openPoemModalInitially = params.get('poemModal') === '1';
  const openPostcardInitially = params.get('postcard') === '1';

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

  // Step 7: Data-driven JiangnanWorld + immutable History stack + TownBuilder
  const initialLoad = resolveInitialWorld(townParam);
  let worldHistory: WorldHistory = createHistory(initialLoad.world);

  const atmosphere = createAtmosphere(scene, timeOfDay, weather);
  const lighting = createLighting(scene, timeOfDay, weather);
  const watercraft = createWatercraftSystem(scene, timeOfDay);
  const rain = createRainSystem(scene, weather, timeOfDay);
  const lanterns = createRiverLanternSystem(scene, timeOfDay);

  let focusGrowth: ReturnType<typeof createFocusGrowthController> | null = null;

  const townBuilder = createTownBuilder(
    scene,
    worldHistory.present,
    timeOfDay,
    () => {
      if (focusGrowth) {
        focusGrowth.rebind({
          houses: townBuilder.getHousesController(),
          pagodas: townBuilder.getPagodaControllers(),
          foliage: townBuilder.getFoliageController(),
          watercraft,
          lanterns,
        });
      }
    },
  );

  // Keep Step 7 history/storage primitives wired cleanly for upcoming Step 8 editing
  const applyHistoryState = (
    nextHistory: WorldHistory,
    persist: boolean,
  ): void => {
    worldHistory = nextHistory;
    townBuilder.rebuild(worldHistory.present);
    if (persist && townParam === null) {
      saveWorld(worldHistory.present);
    }
  };
  void undoHistory;
  void redoHistory;
  void clearSavedWorld;
  void applyHistoryState;

  if (
    initialLanterns > 0 &&
    initialFocusProgress === null &&
    !initialPoemQuery
  ) {
    lanterns.seedInitialLanterns(initialLanterns);
  }

  // Step 4: Procedural Web Audio ambient synthesizer + Focus-driven town growth
  const ambientAudio = createAmbientAudio(weather);
  focusGrowth = createFocusGrowthController({
    houses: townBuilder.getHousesController(),
    pagodas: townBuilder.getPagodaControllers(),
    foliage: townBuilder.getFoliageController(),
    watercraft,
    lanterns,
  });

  // Expose read-only town metrics for Step 7 automated verification
  window.__JIANGNAN_DEBUG__ = {
    getTownStats: () => {
      const w = townBuilder.getWorld();
      const housesCtrl = townBuilder.getHousesController();
      const foliageCtrl = townBuilder.getFoliageController();
      return {
        cols: w.cols,
        rows: w.rows,
        cellSize: w.cellSize,
        houseCount: housesCtrl.houseItems.length,
        wallCount: housesCtrl.courtyardWallItems.length,
        pagodaCount: townBuilder.getPagodaControllers().length,
        willowCount: foliageCtrl.willows.length,
        peachCount: foliageCtrl.peaches.length,
        lotusCount: foliageCtrl.lotusPatches.length,
        source: initialLoad.source,
        recoveredFromError: initialLoad.recoveredFromError,
      };
    },
  };

  // Step 5: Top-right vertical Xuan-paper poem inscription + cinnabar seal
  const poemInscription = createPoemInscription(
    container,
    timeOfDay,
    DEFAULT_INSCRIPTION,
  );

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
    townBuilder.applyTimeOfDay(timeOfDay);
    watercraft.setTimeOfDay(timeOfDay);
    rain.setState(weather, timeOfDay);
    lanterns.setTimeOfDay(timeOfDay);
    ambientAudio.setWeather(weather);
    focusBar.setTheme(timeOfDay);
    poemInscription.setTheme(timeOfDay);
    poemModal.setTheme(timeOfDay);
    postcardModal.setTheme(timeOfDay);
    syncControlBar();
  };

  /**
   * Applies AI / local poem-to-scene mood JSON combined with deterministic FNV-1a / Mulberry32
   * seed to smoothly drive timeOfDay, weather, lanterns, peachBlossom, mistDensity, and inscription.
   */
  const applyPoemScene = (
    poemResult: PoemToSceneResult,
    seedText: string,
    immediate = false,
  ): void => {
    const seed = fnv1aHash(
      `${seedText}|${poemResult.title}|${poemResult.seal}`,
    );
    const rng = createMulberry32(seed);

    timeOfDay = poemResult.timeOfDay;
    weather = poemResult.weather;

    const seededMist = THREE.MathUtils.clamp(
      poemResult.mistDensity + (rng() - 0.5) * 0.06,
      0,
      1,
    );
    const seededPeach = THREE.MathUtils.clamp(
      poemResult.peachBlossom + (rng() - 0.5) * 0.08,
      0,
      1,
    );

    if (poemResult.lanterns) {
      const targetLanterns = 5 + Math.floor(rng() * 4);
      if (lanterns.getCount() < targetLanterns) {
        lanterns.seedInitialLanterns(targetLanterns - lanterns.getCount());
      }
    } else {
      lanterns.clearLanterns();
    }

    atmosphere.setMistDensity(seededMist, immediate);
    townBuilder.setPeachBlossom(seededPeach, immediate);
    poemInscription.setContent({
      title: poemResult.title,
      poemLines: poemResult.poemLines,
      seal: poemResult.seal,
    });
    if (window.innerWidth > 640) {
      poemInscription.setCollapsed(false);
    }
    applyEnvironment();
  };

  const poemModal = createPoemModal(container, timeOfDay, {
    onSubmitPoem: async (text) => {
      const { result, source } = await requestPoemToScene(text);
      applyPoemScene(result, text, false);
      return {
        statusMessage:
          source === 'ai'
            ? `已依诗意「${result.title}」重绘水乡`
            : `已以本地意境「${result.title}」入画`,
      };
    },
  });

  const postcardModal = createPostcardModal(container, timeOfDay, {
    onCaptureSnapshot: () => {
      // Synchronously render one fresh frame outside the rAF loop to guarantee zero black-screen capture
      controls.update();
      clampCameraSafetyBounds();
      renderer.render(scene, camera);
      return {
        sourceCanvas: renderer.domElement,
        inscription: poemInscription.getContent(),
        timeOfDay,
        weather,
      };
    },
  });

  const isAnyModalOpen = (): boolean =>
    poemModal.isOpen() || postcardModal.isOpen();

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
        atmosphere.setMistDensity(null);
        applyEnvironment();
      },
      onWeatherChange: (nextWeather) => {
        if (nextWeather === weather) {
          return;
        }
        weather = nextWeather;
        atmosphere.setMistDensity(null);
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
      onOpenPoemModal: () => {
        poemModal.open();
      },
      onOpenPostcardModal: () => {
        postcardModal.open();
      },
      isGlobalShortcutBlocked: isAnyModalOpen,
    },
  );

  const handleFocusComplete = (focusMinutes: number): void => {
    void requestChronicle({
      timeOfDay,
      weather,
      lanternCount: lanterns.getCount(),
      focusMinutes,
    }).then(({ result }) => {
      focusBar.setChronicle(result);
      poemInscription.setContent({
        title: '江南风物志',
        poemLines: result.poemLines,
        seal: '一炷清香',
      });
    });
  };

  const focusBar = createFocusBar(
    container,
    {
      initialTimeOfDay: timeOfDay,
      fastMode: focusFast,
      initialProgress: initialFocusProgress,
    },
    {
      onFocusModeChange: (active, progress, immediate) => {
        focusGrowth?.setFocusMode(active, progress, immediate);
        syncControlBar();
      },
      onFocusProgress: (progress, immediate) => {
        focusGrowth?.setProgress(progress, immediate);
        syncControlBar();
      },
      onRunningStateChange: (running) => {
        ambientAudio.setPaused(false);
        if (running) {
          syncControlBar();
        }
      },
      onFocusComplete: handleFocusComplete,
      onToggleRainAudio: (enabled) => {
        ambientAudio.setRainEnabled(enabled);
      },
      onToggleWaterAudio: (enabled) => {
        ambientAudio.setWaterEnabled(enabled);
      },
      getStageLabel: (progress) =>
        focusGrowth ? focusGrowth.getStageLabel(progress) : '烟波清寂',
      isGlobalShortcutBlocked: isAnyModalOpen,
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

  if (openPoemModalInitially) {
    poemModal.open();
  }

  const finalizeInitialReady = (): void => {
    renderer.render(scene, camera);
    if (openPostcardInitially) {
      postcardModal.open();
    }
    window.__JIANGNAN_READY__ = true;
  };

  if (initialPoemQuery) {
    void requestPoemToScene(initialPoemQuery).then(({ result }) => {
      applyPoemScene(result, initialPoemQuery, true);
      finalizeInitialReady();
    });
  } else {
    finalizeInitialReady();
  }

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

    atmosphere.update(dt);
    focusGrowth?.update(dt);
    townBuilder.update(dt, elapsed);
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
    postcardModal.dispose();
    poemModal.dispose();
    poemInscription.dispose();
    focusBar.dispose();
    ambientAudio.dispose();
    controlBar.dispose();
    townBuilder.dispose();
    atmosphere.dispose();
    rain.dispose();
    lanterns.dispose();
    controls.dispose();
    renderer.dispose();
  };
  window.addEventListener('beforeunload', handleUnload);
}

bootstrap();
