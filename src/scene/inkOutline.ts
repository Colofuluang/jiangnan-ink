import * as THREE from 'three';
import { composeSeasonalGrade, Season, TimeOfDay, WeatherType } from '../style/palette';

type SceneCamera = THREE.PerspectiveCamera | THREE.OrthographicCamera;

/** World metres per CSS pixel, independent of orthographic camera distance. */
export function outlineScale(metresPerPixel: number): { width: number; opacity: number } {
  const t = THREE.MathUtils.smoothstep(metresPerPixel, 0.035, 0.32);
  return { width: THREE.MathUtils.lerp(1.05, 0.65, t), opacity: THREE.MathUtils.lerp(0.36, 0.13, t) };
}

/** Normal/depth only: the beauty image stays on the original sRGB backbuffer. */
export function createInkOutline(renderer: THREE.WebGLRenderer, enabledInitially = true) {
  let enabled = enabledInitially;
  let disposed = false;
  let target: THREE.WebGLRenderTarget | null = null;
  const drawingSize = new THREE.Vector2();
  const cssSize = new THREE.Vector2();
  const clearColor = new THREE.Color();
  const viewport = new THREE.Vector4();
  const scissor = new THREE.Vector4();
  const captures = new Map<THREE.Material, { material: THREE.ShaderMaterial; release: () => void }>();
  const occluders = new Map<THREE.Material, { material: THREE.ShaderMaterial; release: () => void }>();
  const stats = { enabled, drawCalls: 0, captureCalls: 0, offscreenPasses: 0, width: 0, height: 0, materialCount: 0, disposed: false };
  const uniforms = {
    uNormal: { value: null as THREE.Texture | null },
    uDepth: { value: null as THREE.Texture | null },
    uPixel: { value: new THREE.Vector2() },
    uNear: { value: 0.2 }, uFar: { value: 1440 }, uOrtho: { value: false },
    uWorldPixel: { value: 0.1 }, uPixelRatio: { value: 1 },
    uWidth: { value: 1 }, uOpacity: { value: 0.3 },
    uInk: { value: new THREE.Color('#38454b') },
  };
  const composite = new THREE.ShaderMaterial({
    uniforms, transparent: true, depthTest: false, depthWrite: false, toneMapped: false,
    vertexShader: 'varying vec2 vUv; void main(){vUv=uv; gl_Position=vec4(position.xy,0.0,1.0);}',
    fragmentShader: /* glsl */ `
      varying vec2 vUv;
      uniform sampler2D uNormal, uDepth;
      uniform vec2 uPixel;
      uniform float uNear,uFar,uWorldPixel,uPixelRatio,uWidth,uOpacity;
      uniform bool uOrtho;
      uniform vec3 uInk;
      float linearDepth(vec2 uv){
        float d=texture2D(uDepth,uv).x;
        return uOrtho ? mix(uNear,uFar,d) : uNear*uFar/(uFar-d*(uFar-uNear));
      }
      void main(){
        vec4 c=texture2D(uNormal,vUv);
        if(c.a<0.5) discard;
        float z=linearDepth(vUv);
        float pixelWorld=uOrtho ? uWorldPixel : max(0.002,z*uWorldPixel);
        float farFade=smoothstep(0.035,0.32,pixelWorld);
        float radius=mix(uWidth,0.65,farFade)*uPixelRatio;
        vec2 dx=vec2(uPixel.x*radius,0.0),dy=vec2(0.0,uPixel.y*radius);
        vec4 e=texture2D(uNormal,vUv+dx),w=texture2D(uNormal,vUv-dx);
        vec4 n=texture2D(uNormal,vUv+dy),s=texture2D(uNormal,vUv-dy);
        float ze=linearDepth(vUv+dx),zw=linearDepth(vUv-dx);
        float zn=linearDepth(vUv+dy),zs=linearDepth(vUv-dy);
        // Second differences cancel the smooth linear slope of roofs and stone planes.
        float curvature=length(e.rgb+w.rgb+n.rgb+s.rgb-4.0*c.rgb);
        float depthCurve=abs(ze+zw+zn+zs-4.0*z)/max(pixelWorld*2.5,0.04);
        float edge=max(smoothstep(0.24,0.85,curvature),smoothstep(1.1,3.4,depthCurve));
        // Fixed paper grain: no time-varying shimmer while orbiting or exporting.
        float grain=fract(sin(dot(floor(gl_FragCoord.xy/uPixelRatio/2.0),vec2(12.9898,78.233)))*43758.5453);
        float alpha=edge*mix(uOpacity,0.13,farFade)*(0.96+grain*0.04);
        if(alpha<0.002) discard;
        gl_FragColor=vec4(uInk,alpha);
        #include <colorspace_fragment>
      }`,
  });
  const quadGeometry = new THREE.PlaneGeometry(2, 2);
  const overlay = new THREE.Scene();
  overlay.add(new THREE.Mesh(quadGeometry, composite));
  const overlayCamera = new THREE.Camera();

  const captureMaterial = (source: THREE.Material, occluder: boolean): THREE.ShaderMaterial => {
    // Shared source pigments may belong to both an outlined mesh and a depth-only occluder.
    const cache = occluder ? occluders : captures;
    const existing = cache.get(source);
    if (existing) return existing.material;
    const mapped = source as THREE.MeshStandardMaterial;
    const material = new THREE.ShaderMaterial({
      uniforms: {
        uMap: { value: mapped.map ?? null }, uAlphaMap: { value: mapped.alphaMap ?? null },
        uHasMap: { value: !!mapped.map }, uHasAlphaMap: { value: !!mapped.alphaMap },
        uMapTransform: { value: new THREE.Matrix3() }, uAlphaTransform: { value: new THREE.Matrix3() },
        uCutoff: { value: source.alphaTest }, uOpacity: { value: source.opacity }, uMask: { value: occluder ? 0 : 1 },
      },
      side: source.side, depthTest: source.depthTest, depthWrite: source.depthWrite,
      polygonOffset: source.polygonOffset, polygonOffsetFactor: source.polygonOffsetFactor, polygonOffsetUnits: source.polygonOffsetUnits,
      blending: THREE.NoBlending, toneMapped: false,
      vertexShader: /* glsl */ `
        varying vec3 vNormal; varying vec2 vMapUv,vAlphaUv;
        uniform mat3 uMapTransform,uAlphaTransform;
        void main(){
          vMapUv=(uMapTransform*vec3(uv,1.0)).xy;
          vAlphaUv=(uAlphaTransform*vec3(uv,1.0)).xy;
          vec3 objectNormal=normal;
          #include <defaultnormal_vertex>
          vNormal=normalize(transformedNormal);
          vec3 transformed=position;
          #include <project_vertex>
        }`,
      fragmentShader: /* glsl */ `
        varying vec3 vNormal; varying vec2 vMapUv,vAlphaUv;
        uniform sampler2D uMap,uAlphaMap;
        uniform bool uHasMap,uHasAlphaMap;
        uniform float uCutoff,uOpacity,uMask;
        void main(){
          float alpha=uOpacity;
          if(uHasMap) alpha*=texture2D(uMap,vMapUv).a;
          if(uHasAlphaMap) alpha*=texture2D(uAlphaMap,vAlphaUv).g;
          if(alpha<uCutoff) discard;
          vec3 n=normalize(vNormal)*(gl_FrontFacing?1.0:-1.0);
          gl_FragColor=vec4(n*0.5+0.5,uMask);
        }`,
    });
    if (mapped.map) { if (mapped.map.matrixAutoUpdate) mapped.map.updateMatrix(); material.uniforms.uMapTransform!.value.copy(mapped.map.matrix); }
    if (mapped.alphaMap) { if (mapped.alphaMap.matrixAutoUpdate) mapped.alphaMap.updateMatrix(); material.uniforms.uAlphaTransform!.value.copy(mapped.alphaMap.matrix); }
    const release = (): void => { material.dispose(); cache.delete(source); source.removeEventListener('dispose', release); };
    source.addEventListener('dispose', release);
    cache.set(source, { material, release });
    return material;
  };

  const ensureSize = (): void => {
    renderer.getDrawingBufferSize(drawingSize);
    if (!target) {
      target = new THREE.WebGLRenderTarget(drawingSize.x, drawingSize.y, {
        minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter,
        depthTexture: new THREE.DepthTexture(drawingSize.x, drawingSize.y, THREE.UnsignedIntType),
      });
      target.texture.colorSpace = THREE.NoColorSpace;
      target.texture.generateMipmaps = false;
    } else if (target.width !== drawingSize.x || target.height !== drawingSize.y) {
      target.setSize(drawingSize.x, drawingSize.y);
    }
    uniforms.uNormal.value = target.texture;
    uniforms.uDepth.value = target.depthTexture;
    uniforms.uPixel.value.set(1/drawingSize.x, 1/drawingSize.y);
    stats.width = drawingSize.x; stats.height = drawingSize.y;
  };

  const render = (scene: THREE.Scene, camera: SceneCamera): void => {
    if (disposed) return;
    const autoReset = renderer.info.autoReset;
    renderer.info.autoReset = false;
    renderer.info.reset();
    stats.captureCalls = 0; stats.offscreenPasses = 0;
    if (!enabled) {
      try { renderer.render(scene, camera); stats.drawCalls = renderer.info.render.calls; }
      finally { renderer.info.autoReset = autoReset; }
      return;
    }
    ensureSize();
    const savedTarget = renderer.getRenderTarget();
    const savedCubeFace = renderer.getActiveCubeFace();
    const savedMipLevel = renderer.getActiveMipmapLevel();
    renderer.getViewport(viewport); renderer.getScissor(scissor);
    const scissorTest = renderer.getScissorTest();
    renderer.getClearColor(clearColor);
    const clearAlpha = renderer.getClearAlpha();
    const autoClear = renderer.autoClear;
    const background = scene.background;
    const override = scene.overrideMaterial;
    const hidden: THREE.Object3D[] = [];
    const legacy: THREE.Object3D[] = [];
    const replaced: Array<[THREE.Mesh, THREE.Material | THREE.Material[]]> = [];
    try {
      scene.traverseVisible(obj => {
        if (obj.userData.inkLegacyEdge) { legacy.push(obj); obj.visible = false; }
      });
      // Never round-trip the beauty through a texture: unchanged pixels stay byte-identical.
      renderer.render(scene, camera);
      const beautyCalls = renderer.info.render.calls;
      const visit = (obj: THREE.Object3D): void => {
        if (!obj.visible) return;
        if (obj.userData.inkOutlineExclude || obj instanceof THREE.Sprite || obj instanceof THREE.Line || obj instanceof THREE.Points) {
          hidden.push(obj); obj.visible = false; return;
        }
        if (obj instanceof THREE.Mesh && obj.layers.test(camera.layers) && !obj.userData.instancedSource) {
          const sources = Array.isArray(obj.material) ? obj.material : [obj.material];
          if (sources.some(m => m.transparent)) { hidden.push(obj); obj.visible = false; return; }
          replaced.push([obj, obj.material]);
          const mats = sources.map(m => captureMaterial(m, !!obj.userData.inkOutlineOccluder || !!m.userData.inkOutlineOccluder));
          obj.material = Array.isArray(obj.material) ? mats : mats[0]!;
        }
        for (const child of obj.children) visit(child);
      };
      visit(scene);
      scene.background = null; scene.overrideMaterial = null;
      renderer.setRenderTarget(target);
      renderer.setScissorTest(false);
      renderer.setClearColor(0, 0);
      renderer.autoClear = true;
      renderer.render(scene, camera);
      stats.captureCalls = renderer.info.render.calls - beautyCalls;
      stats.offscreenPasses = 1;
      for (const [mesh, material] of replaced) mesh.material = material;
      replaced.length = 0;
      for (const obj of hidden) obj.visible = true;
      hidden.length = 0;
      scene.background = background; scene.overrideMaterial = override;
      renderer.setRenderTarget(savedTarget, savedCubeFace, savedMipLevel);
      renderer.setViewport(viewport); renderer.setScissor(scissor); renderer.setScissorTest(scissorTest);
      renderer.getSize(cssSize);
      const ortho = camera instanceof THREE.OrthographicCamera;
      const worldPixel = ortho ? (camera.top-camera.bottom)/camera.zoom/cssSize.y : 2*Math.tan(THREE.MathUtils.degToRad(camera.fov/2))/camera.zoom/cssSize.y;
      const scale = outlineScale(ortho ? worldPixel : worldPixel * 35);
      uniforms.uNear.value = camera.near; uniforms.uFar.value = camera.far; uniforms.uOrtho.value = ortho;
      uniforms.uWorldPixel.value = worldPixel; uniforms.uPixelRatio.value = renderer.getPixelRatio();
      uniforms.uWidth.value = scale.width; uniforms.uOpacity.value = scale.opacity;
      renderer.autoClear = false;
      renderer.render(overlay, overlayCamera);
      stats.drawCalls = renderer.info.render.calls;
      stats.materialCount = captures.size + occluders.size;
    } finally {
      for (const [mesh, material] of replaced) mesh.material = material;
      for (const obj of [...hidden, ...legacy]) obj.visible = true;
      scene.background = background; scene.overrideMaterial = override;
      renderer.setRenderTarget(savedTarget, savedCubeFace, savedMipLevel);
      renderer.setViewport(viewport); renderer.setScissor(scissor); renderer.setScissorTest(scissorTest);
      renderer.setClearColor(clearColor, clearAlpha);
      renderer.autoClear = autoClear;
      renderer.info.autoReset = autoReset;
    }
  };
  return {
    render,
    setEnabled(value: boolean): void { enabled = value; stats.enabled = value; },
    setEnvironment(time: TimeOfDay, season: Season, weather: WeatherType): void {
      const grade = composeSeasonalGrade(time, season, weather);
      const base = new THREE.Color(time === 'night' ? '#526b7b' : time === 'dusk' ? '#495560' : '#394b50');
      base.multiply(new THREE.Color().setRGB(...grade.shade));
      uniforms.uInk.value.copy(base);
    },
    getStats: () => ({ ...stats }),
    dispose(): void {
      if (disposed) return;
      disposed = true; stats.disposed = true;
      target?.dispose(); target?.depthTexture?.dispose(); target = null;
      for (const { release } of [...captures.values(), ...occluders.values()]) release();
      composite.dispose(); quadGeometry.dispose(); overlay.clear();
      stats.materialCount = 0;
    },
  };
}
