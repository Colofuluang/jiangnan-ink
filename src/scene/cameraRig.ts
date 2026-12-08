import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { CAMERA_PRESETS, CameraPresetName } from './cameras';
import { CELL_SIZE } from '../world/grid';
import { WORLD_FOOTPRINT } from './layout';

/** Both projections share the same target and input surface; only the active one renders. */
export function createCameraRig(element: HTMLElement, initial: CameraPresetName) {
  const bounds = WORLD_FOOTPRINT;
  const span = Math.max(bounds.width, bounds.depth);
  const perspective = new THREE.PerspectiveCamera(40, 1, 0.2, span * 6);
  const orthographic = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.2, span * 6);
  let camera: THREE.PerspectiveCamera | THREE.OrthographicCamera = perspective;
  const controls = new OrbitControls(camera, element);
  controls.enableDamping = true;
  controls.dampingFactor = 0.065;
  controls.rotateSpeed = 0.65;
  controls.zoomSpeed = 0.8;
  controls.panSpeed = 0.55;
  controls.screenSpacePanning = false;
  let transition: {
    startPos: THREE.Vector3; endPos: THREE.Vector3;
    startTarget: THREE.Vector3; endTarget: THREE.Vector3;
    startFov: number; endFov: number; elapsed: number; duration: number;
  } | null = null;
  let logZoom = 0;
  let shownZoom = 1;

  const resize = (width: number, height: number): void => {
    const aspect = width / height;
    perspective.aspect = aspect;
    perspective.updateProjectionMatrix();
    // Fit the grid diagonal plus headroom, independently of camera distance.
    const halfHeight = Math.hypot(bounds.width, bounds.depth) * 0.62 / Math.min(1, aspect);
    orthographic.left = -halfHeight * aspect;
    orthographic.right = halfHeight * aspect;
    orthographic.top = halfHeight;
    orthographic.bottom = -halfHeight;
    orthographic.updateProjectionMatrix();
  };
  resize(element.clientWidth || window.innerWidth, element.clientHeight || window.innerHeight);

  const cancel = (): void => { transition = null; };
  controls.addEventListener('start', cancel);
  element.addEventListener('pointerdown', cancel);
  const onWheel = (event: WheelEvent): void => {
    cancel();
    if (camera !== orthographic) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    const pixels = event.deltaY * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? element.clientHeight : 1);
    logZoom = THREE.MathUtils.clamp(logZoom - pixels * 0.0015, Math.log(controls.minZoom), Math.log(controls.maxZoom));
  };
  element.addEventListener('wheel', onWheel, { capture: true, passive: false });

  const clamp = (): void => {
    const previous = controls.target.clone();
    const margin = CELL_SIZE * 3;
    controls.target.x = THREE.MathUtils.clamp(previous.x, bounds.minX - margin, bounds.maxX + margin);
    controls.target.z = THREE.MathUtils.clamp(previous.z, bounds.minZ - margin, bounds.maxZ + margin);
    controls.target.y = THREE.MathUtils.clamp(previous.y, 1.2, CELL_SIZE * 2.4);
    // Move both ends together so hitting a pan boundary cannot tilt the camera.
    camera.position.add(controls.target.clone().sub(previous));
    if (camera === perspective) camera.position.y = Math.max(camera.position.y, 1.45);
    camera.lookAt(controls.target);
    camera.updateMatrixWorld();
  };

  const setPreset = (name: CameraPresetName, duration = 1): void => {
    const isOrtho = name === 'overview' || name === 'build';
    const nextCamera = isOrtho ? orthographic : perspective;
    const preset = CAMERA_PRESETS[name];
    const endTarget = isOrtho
      ? new THREE.Vector3(bounds.centerX, CELL_SIZE * 0.6, bounds.centerZ)
      : new THREE.Vector3(...preset.target);
    const pitch = THREE.MathUtils.degToRad(35);
    const distance = span * 1.35;
    const endPos = isOrtho
      ? endTarget.clone().add(new THREE.Vector3(Math.cos(pitch) / Math.SQRT2, Math.sin(pitch), Math.cos(pitch) / Math.SQRT2).multiplyScalar(distance))
      : new THREE.Vector3(...preset.position);
    const startPos = camera.position.clone();
    const startTarget = controls.target.clone();
    const startFov = perspective.fov;
    // Drain previous input inertia before changing the controls object.
    controls.enableDamping = false;
    controls.update();
    controls.enableDamping = true;
    camera = nextCamera;
    controls.object = camera;
    controls.minPolarAngle = THREE.MathUtils.degToRad(isOrtho ? 5 : 10.3);
    controls.maxPolarAngle = THREE.MathUtils.degToRad(isOrtho ? 80 : 83.7);
    controls.minDistance = isOrtho ? span * 0.5 : CELL_SIZE * 1.33;
    controls.maxDistance = isOrtho ? span * 2 : span * 0.76;
    controls.minZoom = 0.55;
    controls.maxZoom = 6;
    orthographic.zoom = shownZoom = 1;
    logZoom = 0;
    orthographic.updateProjectionMatrix();
    camera.position.copy(duration > 0 ? startPos : endPos);
    controls.target.copy(duration > 0 ? startTarget : endTarget);
    perspective.fov = duration > 0 ? startFov : preset.fov;
    perspective.updateProjectionMatrix();
    transition = duration > 0 ? { startPos, endPos, startTarget, endTarget, startFov, endFov: preset.fov, elapsed: 0, duration } : null;
    controls.update();
    clamp();
  };

  const update = (dt: number): void => {
    if (transition) {
      transition.elapsed += dt;
      const t = Math.min(1, transition.elapsed / transition.duration);
      const ease = t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2;
      camera.position.lerpVectors(transition.startPos, transition.endPos, ease);
      controls.target.lerpVectors(transition.startTarget, transition.endTarget, ease);
      perspective.fov = THREE.MathUtils.lerp(transition.startFov, transition.endFov, ease);
      perspective.updateProjectionMatrix();
      if (t === 1) transition = null;
    }
    controls.update();
    if (camera === orthographic) {
      // Touch pinch may update zoom through OrbitControls; ease that input as well.
      if (orthographic.zoom !== shownZoom) logZoom = Math.log(THREE.MathUtils.clamp(orthographic.zoom, controls.minZoom, controls.maxZoom));
      shownZoom = Math.exp(THREE.MathUtils.lerp(Math.log(shownZoom), logZoom, 1 - Math.exp(-dt * 12)));
      orthographic.zoom = shownZoom;
      orthographic.updateProjectionMatrix();
    }
    clamp();
  };

  const setView = (pos: readonly [number, number, number], target: readonly [number, number, number], fov?: number): void => {
    setPreset('bridge', 0);
    camera.position.set(...pos);
    controls.target.set(...target);
    if (fov !== undefined) perspective.fov = fov;
    perspective.updateProjectionMatrix();
    controls.update();
    clamp();
  };
  setPreset(initial, 0);
  return {
    get camera() { return camera; },
    get isOrthographic() { return camera === orthographic; },
    controls, resize, update, setPreset, setView, clamp,
    dispose: () => {
      controls.removeEventListener('start', cancel);
      element.removeEventListener('pointerdown', cancel);
      element.removeEventListener('wheel', onWheel, true);
      controls.dispose();
    },
  };
}
