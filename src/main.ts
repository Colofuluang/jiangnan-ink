import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import './style/base.css';
import { createArchBridge } from './models/archBridge';
import { createWaterfrontHouses } from './models/houses';
import { createOctagonalPagoda } from './models/pagoda';
import { createAtmosphere } from './scene/atmosphere';
import { CAMERA_PRESETS, parseCameraPreset } from './scene/cameras';
import { createCanalStage } from './scene/canal';
import { createLighting } from './scene/lighting';
import { parseTimeOfDay, TIME_PRESETS } from './style/palette';

declare global {
  interface Window {
    __JIANGNAN_READY__?: boolean;
  }
}

function bootstrap(): void {
  const container = document.getElementById('app');
  if (!container) {
    throw new Error('Missing #app root element');
  }

  const params = new URLSearchParams(window.location.search);
  const camName = parseCameraPreset(params.get('cam'));
  const timeOfDay = parseTimeOfDay(params.get('time'));

  const camPreset = CAMERA_PRESETS[camName];
  const timePreset = TIME_PRESETS[timeOfDay];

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

  // Static ink-wash stage: atmosphere, lighting, canal, arch bridge, Step 2 houses & pagoda
  createAtmosphere(scene, timePreset);
  createLighting(scene, timePreset);
  createCanalStage(scene, timePreset);
  createArchBridge(scene);
  createWaterfrontHouses(scene);
  createOctagonalPagoda(scene);

  const handleResize = (): void => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
  };
  window.addEventListener('resize', handleResize);

  // Render first deterministic frame immediately and flag readiness for static screenshot capture
  renderer.render(scene, camera);
  window.__JIANGNAN_READY__ = true;

  let rafId = 0;
  const renderLoop = (): void => {
    rafId = window.requestAnimationFrame(renderLoop);
    controls.update();
    renderer.render(scene, camera);
  };
  rafId = window.requestAnimationFrame(renderLoop);

  window.addEventListener('beforeunload', () => {
    window.cancelAnimationFrame(rafId);
    window.removeEventListener('resize', handleResize);
    controls.dispose();
    renderer.dispose();
  });
}

bootstrap();
