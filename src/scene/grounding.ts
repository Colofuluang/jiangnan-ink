import * as THREE from 'three';
import { CELL_SIZE, GRID_COLS, GRID_ROWS, GRID_ORIGIN_X, GRID_ORIGIN_Z } from '../world/grid';
import { FIXED_KEY_LIGHT_DIR, TimeOfDay } from '../style/palette';
import { STAGE_LAYOUT } from './layout';

// Two cells also cover the existing 10.5m islet radius at an outermost cell.
const padding = CELL_SIZE * 2;
export const GROUND_BOUNDS = {
  minX: GRID_ORIGIN_X - padding,
  minZ: GRID_ORIGIN_Z - padding,
  width: GRID_COLS * CELL_SIZE + padding * 2,
  depth: GRID_ROWS * CELL_SIZE + padding * 2,
};
const minHeight = STAGE_LAYOUT.riverBedY - CELL_SIZE;
const heightRange = Math.max(GROUND_BOUNDS.width, GROUND_BOUNDS.depth) * 1.25;
const bounds = new THREE.Vector4(GROUND_BOUNDS.minX, GROUND_BOUNDS.minZ, GROUND_BOUNDS.width, GROUND_BOUNDS.depth);
const emptyTexture = new THREE.DataTexture(new Uint8Array(4), 1, 1);
emptyTexture.needsUpdate = true;

export const GROUND_UNIFORMS = {
  uGroundFields: { value: emptyTexture as THREE.Texture },
  uMovingHeight: { value: emptyTexture as THREE.Texture },
  uGroundBounds: { value: bounds },
  uHeightRange: { value: new THREE.Vector2(minHeight, heightRange) },
  uGroundReady: { value: 0 },
  uGroundDusk: { value: 0 },
};

// All samples use world X/Z; no view direction or animation time enters this calculation.
export const GROUND_GLSL = /* glsl */ `
uniform sampler2D uGroundFields;
uniform sampler2D uMovingHeight;
uniform vec4 uGroundBounds;
uniform vec2 uHeightRange;
uniform float uGroundReady;
uniform float uGroundDusk;
vec2 groundUV(vec2 p) { vec2 uv = (p - uGroundBounds.xy) / uGroundBounds.zw; return vec2(uv.x, 1.0 - uv.y); }
float decodeHeight(vec4 texel) { return uHeightRange.x + (texel.r + texel.g / 255.0) * uHeightRange.y; }
float groundingDarkness(vec3 p, float up) {
  vec2 uv = groundUV(p.xz);
  if (uGroundReady < 0.5 || any(lessThan(uv, vec2(0.0))) || any(greaterThan(uv, vec2(1.0)))) return 0.0;
  vec4 field = texture2D(uGroundFields, uv);
  float gap = field.a - p.y;
  float covered = smoothstep(0.3, 1.2, gap);
  float contact = smoothstep(0.12, 1.1, field.r - p.y) * (1.0 - smoothstep(3.0, 11.0, field.r - p.y));
  float horizon = mix(field.g, field.b, uGroundDusk);
  float jitter = sin(p.x * 19.1 + p.z * 7.7) * sin(p.z * 21.9) * 0.055;
  float castShade = smoothstep(0.12 + jitter, 0.65 + jitter, horizon - p.y);
  float root = exp(-max(0.0, p.y - ${STAGE_LAYOUT.houseTerraceY.toFixed(3)}) * 1.5) * covered;
  float moving = smoothstep(0.15, 0.65, decodeHeight(texture2D(uMovingHeight, uv)) - p.y);
  float horizontal = contact * 0.25 + covered * 0.19 + castShade * 0.35 + moving * 0.2;
  // A top-down map cannot separate a vertical wall from its own top edge: don't paint that as a cast shadow.
  float vertical = covered * exp(-max(gap, 0.0) * 1.4) * 0.12 + root * 0.24;
  return clamp(mix(vertical, horizontal, smoothstep(0.35, 0.85, abs(up))), 0.0, 0.72);
}
`;

export interface GroundingStats {
  staticBakes: number;
  movingBakes: number;
  bounds: typeof GROUND_BOUNDS;
  heightMax: number;
  enclosureMax: number;
  horizonMax: number;
  lastBakeMs: number;
}

/** Capture proxies share immutable geometry; instance buffers are owned by the source batch. */
export function cloneGroundingMesh(obj: THREE.Mesh, material: THREE.Material | THREE.Material[]): THREE.Mesh {
  const copy = obj instanceof THREE.InstancedMesh
    ? new THREE.InstancedMesh(obj.geometry, material, 0)
    : new THREE.Mesh(obj.geometry, material);
  if (copy instanceof THREE.InstancedMesh && obj instanceof THREE.InstancedMesh) {
    copy.instanceMatrix = new THREE.InstancedBufferAttribute(obj.instanceMatrix.array.slice(), 16);
    copy.count = obj.count;
  }
  copy.matrixAutoUpdate = false;
  copy.matrix.copy(obj.matrixWorld);
  // A batch can cover both edges of the town and its matrices can change during focus growth.
  copy.frustumCulled = false;
  return copy;
}

/** Temporary pickup ancestors affect display only; sibling order is not a geometric change. */
export function getTownTransformSignature(town: THREE.Group): string {
  return town.children.flatMap(group => group.children.flatMap(layer =>
    layer.children.flatMap(o => o.userData.movePickupMask ? o.children : [o])
      .filter(o => o instanceof THREE.Group)
      .map(o => `${o.id}:${o.visible}:${o.scale.toArray().map(n => Math.round(n * 50)).join(',')}`),
  )).sort().join('|');
}

export const GROUND_RT_SIZE = 960;

export function createGrounding(renderer: THREE.WebGLRenderer, town: THREE.Group, boats: THREE.Group) {
  const heightRT = new THREE.WebGLRenderTarget(GROUND_RT_SIZE, GROUND_RT_SIZE, { minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
  const fieldsRT = new THREE.WebGLRenderTarget(GROUND_RT_SIZE, GROUND_RT_SIZE, { type: THREE.HalfFloatType, depthBuffer: false });
  const movingRT = new THREE.WebGLRenderTarget(256, 256);
  const camera = new THREE.OrthographicCamera(-bounds.z / 2, bounds.z / 2, bounds.w / 2, -bounds.w / 2, 0.1, heightRange * 2);
  camera.position.set(bounds.x + bounds.z / 2, minHeight + heightRange, bounds.y + bounds.w / 2);
  camera.up.set(0, 0, -1);
  camera.lookAt(camera.position.x, minHeight, camera.position.z);
  camera.updateMatrixWorld();
  const keyXZ = new THREE.Vector2(FIXED_KEY_LIGHT_DIR[0], FIXED_KEY_LIGHT_DIR[2]).normalize();
  const deriveMat = new THREE.ShaderMaterial({
    uniforms: { uHeight: { value: heightRT.texture }, uBounds: { value: bounds }, uHeightRange: GROUND_UNIFORMS.uHeightRange, uLightXZ: { value: keyXZ } },
    vertexShader: 'varying vec2 vUV; void main(){vUV=uv; gl_Position=vec4(position.xy,0.0,1.0);}',
    fragmentShader: /* glsl */ `
      uniform sampler2D uHeight;
      uniform vec4 uBounds;
      uniform vec2 uHeightRange;
      uniform vec2 uLightXZ;
      varying vec2 vUV;
      float heightAt(vec2 uv) {
        if(any(lessThan(uv,vec2(0.0))) || any(greaterThan(uv,vec2(1.0)))) return uHeightRange.x;
        vec4 h=texture2D(uHeight,uv);
        return uHeightRange.x+(h.r+h.g/255.0)*uHeightRange.y;
      }
      void main(){
        float h=heightAt(vUV);
        float enclosure=0.0;
        for(int i=0;i<8;i++){
          float angle=float(i)*0.785398163;
          vec2 d=vec2(cos(angle),sin(angle));
          enclosure+=heightAt(vUV+d*${(CELL_SIZE * 0.10).toFixed(3)}/uBounds.zw)*0.065;
          enclosure+=heightAt(vUV+d*${(CELL_SIZE * 0.23).toFixed(3)}/uBounds.zw)*0.06;
        }
        float day=h-0.3;
        float dusk=h-0.3;
        for(int i=1;i<=32;i++){
          float distance=float(i)*${(CELL_SIZE * 0.22).toFixed(3)};
          // Texture +Y corresponds to world -Z because the camera's up is -Z.
          float blocker=heightAt(vUV+uLightXZ*vec2(1.0,-1.0)*distance/uBounds.zw);
          day=max(day,blocker-distance*1.7);
          dusk=max(dusk,blocker-distance*0.62);
        }
        gl_FragColor=vec4(enclosure,day,dusk,h);
      }`,
    depthTest: false, depthWrite: false,
  });
  const deriveScene = new THREE.Scene();
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), deriveMat);
  deriveScene.add(quad);
  const materials = new Map<THREE.Material, THREE.ShaderMaterial>();
  const stats: GroundingStats = { staticBakes: 0, movingBakes: 0, bounds: GROUND_BOUNDS, heightMax: 0, enclosureMax: 0, horizonMax: 0, lastBakeMs: 0 };
  let pending = true;
  let lastMoving = -1;
  let lastTransformCheck = -1;
  let lastSignature = '';

  const capture = (root: THREE.Group, target: THREE.WebGLRenderTarget): void => {
    const captureScene = new THREE.Scene();
    root.updateWorldMatrix(true, true);
    root.traverseVisible(obj => {
      if (!(obj instanceof THREE.Mesh) || obj.userData.groundingExclude || obj.userData.instancedSource) return;
      const original = Array.isArray(obj.material) ? obj.material : [obj.material];
      if (!original.every(m => m instanceof THREE.MeshStandardMaterial)) return;
      const overrides = original.map(source => {
        let mat = materials.get(source);
        if (!mat) {
          const src = source as THREE.MeshStandardMaterial;
          mat = new THREE.ShaderMaterial({
            uniforms: { uMap: { value: src.map ?? emptyTexture }, uCutoff: { value: src.alphaTest }, uHeightRange: GROUND_UNIFORMS.uHeightRange },
            vertexShader: /* glsl */ `
              varying vec2 vUV; varying float vHeight;
              void main(){
                vUV=uv; vec4 p=vec4(position,1.0);
                #ifdef USE_INSTANCING
                  p=instanceMatrix*p;
                #endif
                vec4 world=modelMatrix*p; vHeight=world.y;
                gl_Position=projectionMatrix*viewMatrix*world;
              }`,
            fragmentShader: /* glsl */ `
              uniform sampler2D uMap; uniform float uCutoff; uniform vec2 uHeightRange;
              varying vec2 vUV; varying float vHeight;
              void main(){
                if(uCutoff>0.0 && texture2D(uMap,vUV).a<uCutoff) discard;
                float h=clamp((vHeight-uHeightRange.x)/uHeightRange.y,0.0,0.99999)*255.0;
                gl_FragColor=vec4(floor(h)/255.0,fract(h),0.0,1.0);
              }`,
            side: src.side, blending: THREE.NoBlending,
          });
          materials.set(source, mat);
        }
        return mat;
      });
      const copy = cloneGroundingMesh(obj, Array.isArray(obj.material) ? overrides : overrides[0]!);
      captureScene.add(copy);
    });
    renderer.setRenderTarget(target);
    renderer.setClearColor(0, 0);
    renderer.clear();
    renderer.render(captureScene, camera);
    captureScene.traverse(obj => { if (obj instanceof THREE.InstancedMesh) obj.dispose(); });
  };

  // Restore caller-owned render state even if an offscreen pass fails.
  const withRenderState = (run: () => void): void => {
    const target = renderer.getRenderTarget();
    const color = renderer.getClearColor(new THREE.Color());
    const alpha = renderer.getClearAlpha();
    const autoClear = renderer.autoClear;
    const viewport = renderer.getViewport(new THREE.Vector4());
    const scissor = renderer.getScissor(new THREE.Vector4());
    const scissorTest = renderer.getScissorTest();
    const xrEnabled = renderer.xr.enabled;
    try {
      renderer.xr.enabled = false;
      renderer.autoClear = true;
      renderer.setScissorTest(false);
      run();
    } finally {
      renderer.setRenderTarget(target);
      renderer.setClearColor(color, alpha);
      renderer.autoClear = autoClear;
      renderer.setViewport(viewport);
      renderer.setScissor(scissor);
      renderer.setScissorTest(scissorTest);
      renderer.xr.enabled = xrEnabled;
    }
  };
  const signature = (): string => getTownTransformSignature(town);
  const requestBake = (): void => { pending = true; };
  const update = (elapsed: number, settled = true): void => {
    if (elapsed - lastTransformCheck >= 0.5) {
      lastTransformCheck = elapsed;
      const next = signature();
      if (lastSignature && next !== lastSignature && !pending) requestBake();
      lastSignature = next;
    }
    if (!pending && elapsed - lastMoving < 0.65) return;
    withRenderState(() => {
      if (pending && settled) {
        const start = performance.now();
        // Source materials may have been disposed by rebuild; don't retain their texture references.
        for (const mat of materials.values()) mat.dispose();
        materials.clear();
        capture(town, heightRT);
        renderer.setRenderTarget(fieldsRT);
        renderer.clear();
        renderer.render(deriveScene, camera);
        stats.staticBakes++;
        stats.lastBakeMs = performance.now() - start;
        pending = false;
        lastSignature = signature();
        GROUND_UNIFORMS.uGroundReady.value = 1;
      }
      if (elapsed - lastMoving >= 0.65) {
        capture(boats, movingRT);
        stats.movingBakes++;
        lastMoving = elapsed;
      }
    });
  };
  GROUND_UNIFORMS.uGroundFields.value = fieldsRT.texture;
  GROUND_UNIFORMS.uMovingHeight.value = movingRT.texture;
  return {
    requestBake, update,
    setTimeOfDay: (t: TimeOfDay) => { GROUND_UNIFORMS.uGroundDusk.value = t === 'dusk' ? 1 : 0; },
    getStats: (): GroundingStats => {
      // Readback is debug-only, never part of the frame loop.
      const pixels = new Uint16Array(GROUND_RT_SIZE * GROUND_RT_SIZE * 4);
      renderer.readRenderTargetPixels(fieldsRT, 0, 0, GROUND_RT_SIZE, GROUND_RT_SIZE, pixels);
      stats.heightMax = stats.enclosureMax = stats.horizonMax = 0;
      for (let i = 0; i < pixels.length; i += 4) {
        stats.enclosureMax = Math.max(stats.enclosureMax, THREE.DataUtils.fromHalfFloat(pixels[i]!));
        stats.horizonMax = Math.max(stats.horizonMax, THREE.DataUtils.fromHalfFloat(pixels[i + 1]!));
        stats.heightMax = Math.max(stats.heightMax, THREE.DataUtils.fromHalfFloat(pixels[i + 3]!));
      }
      return { ...stats };
    },
    dispose: (): void => {
      heightRT.dispose(); fieldsRT.dispose(); movingRT.dispose();
      quad.geometry.dispose(); deriveMat.dispose();
      for (const mat of materials.values()) mat.dispose();
      materials.clear();
      GROUND_UNIFORMS.uGroundReady.value = 0;
      GROUND_UNIFORMS.uGroundFields.value = emptyTexture;
      GROUND_UNIFORMS.uMovingHeight.value = emptyTexture;
    },
  };
}
