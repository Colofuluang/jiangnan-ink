import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { CAMERA_PRESETS, CameraPresetName } from './cameras';
import {
  computeOrthoFraming,
  ContentBounds3D,
  OrthoFramingResult,
} from './cameraFraming';
import { CELL_SIZE } from '../world/grid';
import { WORLD_FOOTPRINT } from './layout';

/** Both projections share the same target and input surface; only the active one renders. */
export function createCameraRig(
  element: HTMLElement,
  initial: CameraPresetName,
  initialBounds?: ContentBounds3D,
) {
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
  controls.minZoom = 0.55;
  controls.maxZoom = 6;

  let transition: {
    startPos: THREE.Vector3;
    endPos: THREE.Vector3;
    startTarget: THREE.Vector3;
    endTarget: THREE.Vector3;
    startFov: number;
    endFov: number;
    startLogZoom: number;
    endLogZoom: number;
    elapsed: number;
    duration: number;
  } | null = null;

  let logZoom = 0;
  let shownZoom = 1;
  let currentAspect = 1;
  let activeOrthoMode: 'overview' | 'build' = initial === 'build' ? 'build' : 'overview';
  let userAdjustedOrtho = false;
  let fitBridgeAfterResize: (() => void) | null = null;
  let framingBounds: ContentBounds3D = initialBounds ?? {
    minX: bounds.minX,
    maxX: bounds.maxX,
    minY: 0,
    maxY: 2.0,
    minZ: bounds.minZ,
    maxZ: bounds.maxZ,
    isEmpty: true,
    structureCount: 0,
    landCellCount: 0,
  };
  let lastFraming: OrthoFramingResult | null = null;

  const solveOrthoFraming = (mode: 'overview' | 'build'): OrthoFramingResult =>
    computeOrthoFraming(framingBounds, {
      aspect: currentAspect,
      worldSpan: span,
      minZoom: controls.minZoom,
      maxZoom: controls.maxZoom,
      paddingCells: 1.0,
      mode,
    });

  const applyOrthoImmediate = (framing: OrthoFramingResult): void => {
    lastFraming = framing;
    transition = null;
    camera.position.set(...framing.position);
    controls.target.set(...framing.target);
    shownZoom = THREE.MathUtils.clamp(framing.zoom, controls.minZoom, controls.maxZoom);
    logZoom = Math.log(shownZoom);
    orthographic.zoom = shownZoom;
    orthographic.updateProjectionMatrix();
    controls.update();
    clamp();
  };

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

  const resize = (width: number, height: number): void => {
    const safeW = Math.max(1, width);
    const safeH = Math.max(1, height);
    const aspect = safeW / safeH;
    currentAspect = aspect;
    perspective.aspect = aspect;
    perspective.updateProjectionMatrix();
    // Fit the grid diagonal plus headroom, independently of camera distance.
    const halfHeight = (Math.hypot(bounds.width, bounds.depth) * 0.62) / Math.min(1, aspect);
    orthographic.left = -halfHeight * aspect;
    orthographic.right = halfHeight * aspect;
    orthographic.top = halfHeight;
    orthographic.bottom = -halfHeight;
    orthographic.updateProjectionMatrix();
    if (camera === orthographic && !userAdjustedOrtho) {
      applyOrthoImmediate(solveOrthoFraming(activeOrthoMode));
    }
    if (camera === perspective) fitBridgeAfterResize?.();
  };
  resize(element.clientWidth || window.innerWidth, element.clientHeight || window.innerHeight);

  const cancel = (): void => {
    fitBridgeAfterResize = null;
    if (transition) {
      transition = null;
    }
    if (camera === orthographic) {
      userAdjustedOrtho = true;
      logZoom = Math.log(THREE.MathUtils.clamp(shownZoom, controls.minZoom, controls.maxZoom));
    }
  };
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

  const setPreset = (
    name: CameraPresetName,
    duration = 1,
    nextBounds?: ContentBounds3D,
  ): void => {
    if (nextBounds) {
      framingBounds = nextBounds;
    }
    const isOrtho = name === 'overview' || name === 'build';
    if (isOrtho) {
      activeOrthoMode = name;
      userAdjustedOrtho = false;
    }
    const nextCamera = isOrtho ? orthographic : perspective;
    let preset = CAMERA_PRESETS[name];
    if (name === 'bridge' && currentAspect < 1) {
      // Fit bridge and distant finial together without a fisheye portrait FOV.
      const target = new THREE.Vector3(1.8, 6, -15);
      const direction = new THREE.Vector3(...preset.position).sub(new THREE.Vector3(...preset.target)).normalize();
      direction.y = 0.20; direction.normalize();
      const right = new THREE.Vector3().crossVectors(new THREE.Vector3(0, 1, 0), direction).normalize();
      const up = new THREE.Vector3().crossVectors(direction, right).normalize();
      const tan = Math.tan(THREE.MathUtils.degToRad(preset.fov / 2));
      let distance = 24;
      for (const point of [[-8, 1, 2], [8, 8, 2], [11, 25, -54], [11, 1, -54]]) {
        const relative = new THREE.Vector3(...point as [number, number, number]).sub(target);
        distance = Math.max(distance, relative.dot(direction) + Math.max(
          Math.abs(relative.dot(right)) / (tan * currentAspect * 0.78),
          Math.abs(relative.dot(up)) / (tan * 0.76),
        ));
      }
      const position = target.clone().addScaledVector(direction, distance);
      preset = { ...preset, position: position.toArray() as [number, number, number], target: target.toArray() as [number, number, number] };
    }
    const orthoFraming = isOrtho ? solveOrthoFraming(activeOrthoMode) : null;
    if (orthoFraming) {
      lastFraming = orthoFraming;
    }
    const endTarget = orthoFraming
      ? new THREE.Vector3(...orthoFraming.target)
      : new THREE.Vector3(...preset.target);
    const endPos = orthoFraming
      ? new THREE.Vector3(...orthoFraming.position)
      : new THREE.Vector3(...preset.position);
    const targetZoom = orthoFraming
      ? THREE.MathUtils.clamp(orthoFraming.zoom, controls.minZoom, controls.maxZoom)
      : 1;
    const endLogZoom = Math.log(targetZoom);

    const wasOrtho = camera === orthographic;
    const startPos = camera.position.clone();
    const startTarget = controls.target.clone();
    const startFov = perspective.fov;
    const startLogZoom = wasOrtho
      ? Math.log(THREE.MathUtils.clamp(shownZoom, controls.minZoom, controls.maxZoom))
      : endLogZoom;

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

    if (duration > 0) {
      logZoom = startLogZoom;
      shownZoom = Math.exp(startLogZoom);
      orthographic.zoom = shownZoom;
      orthographic.updateProjectionMatrix();
      camera.position.copy(startPos);
      controls.target.copy(startTarget);
      perspective.fov = startFov;
      perspective.updateProjectionMatrix();
      transition = {
        startPos,
        endPos,
        startTarget,
        endTarget,
        startFov,
        endFov: preset.fov,
        startLogZoom,
        endLogZoom,
        elapsed: 0,
        duration,
      };
    } else {
      logZoom = endLogZoom;
      shownZoom = targetZoom;
      orthographic.zoom = shownZoom;
      orthographic.updateProjectionMatrix();
      camera.position.copy(endPos);
      controls.target.copy(endTarget);
      perspective.fov = preset.fov;
      perspective.updateProjectionMatrix();
      transition = null;
    }
    controls.update();
    clamp();
    fitBridgeAfterResize = name === 'bridge' ? () => setPreset('bridge', 0) : null;
  };

  /**
   * Updates stored built-content bounds and, when requested while in orthographic mode,
   * smoothly eases camera target/position/logZoom to frame the new town.
   * Never disturbs perspective bridge mode or interrupts user drag/wheel once started.
   */
  const reframeOrtho = (
    nextBounds: ContentBounds3D,
    duration = 0.75,
  ): void => {
    framingBounds = nextBounds;
    if (camera !== orthographic) {
      return;
    }
    userAdjustedOrtho = false;
    const framing = solveOrthoFraming(activeOrthoMode);
    lastFraming = framing;
    const endTarget = new THREE.Vector3(...framing.target);
    const endPos = new THREE.Vector3(...framing.position);
    const targetZoom = THREE.MathUtils.clamp(framing.zoom, controls.minZoom, controls.maxZoom);
    const endLogZoom = Math.log(targetZoom);
    if (duration <= 0) {
      applyOrthoImmediate(framing);
      return;
    }
    const startPos = camera.position.clone();
    const startTarget = controls.target.clone();
    const startLogZoom = Math.log(THREE.MathUtils.clamp(shownZoom, controls.minZoom, controls.maxZoom));
    transition = {
      startPos,
      endPos,
      startTarget,
      endTarget,
      startFov: perspective.fov,
      endFov: perspective.fov,
      startLogZoom,
      endLogZoom,
      elapsed: 0,
      duration,
    };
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
      if (camera === orthographic) {
        logZoom = THREE.MathUtils.lerp(transition.startLogZoom, transition.endLogZoom, ease);
        shownZoom = Math.exp(logZoom);
        orthographic.zoom = shownZoom;
        orthographic.updateProjectionMatrix();
      }
      if (t === 1) transition = null;
    }
    controls.update();
    if (camera === orthographic && !transition) {
      // Touch pinch may update zoom through OrbitControls; ease that input as well.
      if (orthographic.zoom !== shownZoom) {
        userAdjustedOrtho = true;
        logZoom = Math.log(THREE.MathUtils.clamp(orthographic.zoom, controls.minZoom, controls.maxZoom));
      }
      shownZoom = Math.exp(THREE.MathUtils.lerp(Math.log(shownZoom), logZoom, 1 - Math.exp(-dt * 12)));
      orthographic.zoom = shownZoom;
      orthographic.updateProjectionMatrix();
    }
    clamp();
  };

  const setView = (pos: readonly [number, number, number], target: readonly [number, number, number], fov?: number): void => {
    setPreset('bridge', 0);
    fitBridgeAfterResize = null;
    camera.position.set(...pos);
    controls.target.set(...target);
    if (fov !== undefined) perspective.fov = fov;
    perspective.updateProjectionMatrix();
    controls.update();
    clamp();
  };

  /**
   * Smoothly transitions into an unobstructed orthographic oblique focus view centered
   * on a world anchor (framing ~focusCells cells around it). Position, target, and
   * logZoom ease together; any pointer drag or wheel input immediately interrupts.
   */
  const flyToWorldPoint = (
    worldX: number,
    worldY: number,
    worldZ: number,
    focusCells = 6,
    duration = 0.95,
  ): void => {
    const targetY = THREE.MathUtils.clamp(worldY, 1.4, CELL_SIZE * 2.0);
    const endTarget = new THREE.Vector3(worldX, targetY, worldZ);

    // Oblique Jiangnan miniature angle: yaw ~45°, pitch ~35°
    const yaw = THREE.MathUtils.degToRad(45);
    const pitch = THREE.MathUtils.degToRad(35);
    const dist = span * 0.95;
    const horiz = Math.cos(pitch) * dist;
    const endPos = new THREE.Vector3(
      endTarget.x + Math.sin(yaw) * horiz,
      endTarget.y + Math.sin(pitch) * dist,
      endTarget.z + Math.cos(yaw) * horiz,
    );

    // Compute orthographic zoom so ~focusCells (5~7 cells) comfortably fill the short viewport edge
    const halfHeight = (Math.hypot(bounds.width, bounds.depth) * 0.62) / Math.min(1, currentAspect);
    const desiredHalfExtent = Math.max(CELL_SIZE * 2.2, focusCells * CELL_SIZE * 0.56);
    const shortHalfView = currentAspect >= 1 ? halfHeight : halfHeight * currentAspect;
    const targetZoom = THREE.MathUtils.clamp(
      shortHalfView / desiredHalfExtent,
      controls.minZoom,
      controls.maxZoom,
    );
    const endLogZoom = Math.log(targetZoom);

    const wasOrtho = camera === orthographic;
    const startPos = wasOrtho
      ? camera.position.clone()
      : endPos.clone().add(new THREE.Vector3(0, span * 0.14, span * 0.14));
    const startTarget = controls.target.clone();
    const startLogZoom = wasOrtho
      ? Math.log(THREE.MathUtils.clamp(shownZoom, controls.minZoom, controls.maxZoom))
      : Math.log(THREE.MathUtils.clamp(targetZoom * 0.68, controls.minZoom, controls.maxZoom));

    activeOrthoMode = 'overview';
    userAdjustedOrtho = true;

    controls.enableDamping = false;
    controls.update();
    controls.enableDamping = true;
    camera = orthographic;
    controls.object = camera;
    controls.minPolarAngle = THREE.MathUtils.degToRad(5);
    controls.maxPolarAngle = THREE.MathUtils.degToRad(80);
    controls.minDistance = span * 0.5;
    controls.maxDistance = span * 2;
    controls.minZoom = 0.55;
    controls.maxZoom = 6;

    if (duration > 0) {
      logZoom = startLogZoom;
      shownZoom = Math.exp(startLogZoom);
      orthographic.zoom = shownZoom;
      orthographic.updateProjectionMatrix();
      camera.position.copy(startPos);
      controls.target.copy(startTarget);
      transition = {
        startPos,
        endPos,
        startTarget,
        endTarget,
        startFov: perspective.fov,
        endFov: perspective.fov,
        startLogZoom,
        endLogZoom,
        elapsed: 0,
        duration,
      };
    } else {
      logZoom = endLogZoom;
      shownZoom = targetZoom;
      orthographic.zoom = shownZoom;
      orthographic.updateProjectionMatrix();
      camera.position.copy(endPos);
      controls.target.copy(endTarget);
      transition = null;
    }
    controls.update();
    clamp();
  };

  setPreset(initial, 0);
  return {
    get camera() { return camera; },
    get isOrthographic() { return camera === orthographic; },
    getOrthoFramingState: () => ({
      zoom: shownZoom,
      minZoom: controls.minZoom,
      maxZoom: controls.maxZoom,
      target: [controls.target.x, controls.target.y, controls.target.z] as const,
      isTransitioning: transition !== null,
      framing: lastFraming,
    }),
    controls,
    resize,
    update,
    setPreset,
    reframeOrtho,
    flyToWorldPoint,
    setView,
    clamp,
    dispose: () => {
      controls.removeEventListener('start', cancel);
      element.removeEventListener('pointerdown', cancel);
      element.removeEventListener('wheel', onWheel, true);
      controls.dispose();
    },
  };
}
