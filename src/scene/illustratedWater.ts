import * as THREE from 'three';
import { buildShoreDistances } from './shoreDistance';
import { CELL_SIZE, JiangnanWorld } from '../world/grid';
import { ResolvedIsletCluster } from '../world/resolver';
import { STAGE_LAYOUT } from './layout';
import { Season, SEASON_PRESETS, TimeOfDay } from '../style/palette';
import { GROUND_BOUNDS, GROUND_GLSL, GROUND_UNIFORMS } from './grounding';

const DISTANCE_SPAN = CELL_SIZE * 3;
const SIZE = 384;

export function createIllustratedWater(initialTime: TimeOfDay) {
  const pixels = new Uint8Array(SIZE * SIZE * 4);
  const shoreTexture = new THREE.DataTexture(pixels, SIZE, SIZE);
  shoreTexture.minFilter = shoreTexture.magFilter = THREE.LinearFilter;
  const uniforms = {
    ...GROUND_UNIFORMS,
    uShore: { value: shoreTexture },
    uTime: { value: 0 },
    uWater: { value: new THREE.Color() },
    uShallow: { value: new THREE.Color() },
    uDeep: { value: new THREE.Color() },
    uFoam: { value: new THREE.Color() },
    ...THREE.UniformsLib.fog,
  };
  const material = new THREE.ShaderMaterial({
    uniforms, fog: true, transparent: false, depthWrite: true,
    vertexShader: /* glsl */ `
      varying vec3 vWorld;
      #include <fog_pars_vertex>
      void main(){
        vec4 world=modelMatrix*vec4(position,1.0);
        vWorld=world.xyz;
        vec4 mvPosition=viewMatrix*world;
        gl_Position=projectionMatrix*mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: /* glsl */ `
      varying vec3 vWorld;
      uniform sampler2D uShore;
      uniform float uTime;
      uniform vec3 uWater, uShallow, uDeep, uFoam;
      #include <fog_pars_fragment>
      ${GROUND_GLSL}
      float pigment(vec2 p){
        return sin(p.x*0.43+sin(p.y*0.19)*1.3)*sin(p.y*0.34+cos(p.x*0.21));
      }
      void main(){
        vec2 uv=(vWorld.xz-uGroundBounds.xy)/uGroundBounds.zw;
        bool inside=all(greaterThanEqual(uv,vec2(0.0))) && all(lessThanEqual(uv,vec2(1.0)));
        vec3 shore=inside ? texture2D(uShore,uv).rgb : vec3(1.0,0.0,0.0);
        float distance=(shore.r-0.5)*${(DISTANCE_SPAN * 2).toFixed(3)};
        float aa=max(fwidth(distance),0.035);
        float shallows=1.0-smoothstep(0.15,2.4,distance);
        float patches=smoothstep(-0.25,0.7,pigment(vWorld.xz*0.8));
        vec3 color=mix(uWater,uDeep,patches*0.22+shore.g*0.17+shore.b*0.12);
        color=mix(color,uShallow,shallows*0.68);
        // A soft pigment wash replaces the old parallel dark ledge beside the foam.
        color=mix(color,uDeep,smoothstep(0.7,2.2,distance)*(1.0-smoothstep(2.2,3.6,distance))*0.06);
        float viewDistance=length(cameraPosition-vWorld);
        float farMix=isOrthographic
          ? smoothstep(${(CELL_SIZE * 0.025).toFixed(3)},${(CELL_SIZE * 0.15).toFixed(3)},max(length(dFdx(vWorld)),length(dFdy(vWorld))))
          : smoothstep(${(CELL_SIZE * 5).toFixed(3)},${(CELL_SIZE * 14).toFixed(3)},viewDistance);
        float fine=sin(vWorld.z*6.2+sin(vWorld.x*1.8)*0.38-uTime*0.65);
        float breaks=smoothstep(-0.15,0.65,sin(vWorld.x*2.7+sin(vWorld.z*0.7)));
        float swell=sin(vWorld.z*0.9+sin(vWorld.x*0.55)*1.6-uTime*0.36);
        float ripple=mix(smoothstep(0.94,0.995,fine)*breaks,smoothstep(0.94,1.0,swell),farMix);
        color=mix(color,uShallow,ripple*mix(0.17,0.13,farMix));
        float grounding=groundingDarkness(vWorld,1.0);
        color*=1.0-grounding*0.43;
        // fwidth is the distance crossed by a fragment: foam spans at least one physical pixel.
        float foam=1.0-smoothstep(max(0.10,aa),max(0.10,aa)+aa*1.35,distance);
        foam*=inside ? 1.0 : 0.0;
        color=mix(color,uFoam,foam*0.87);
        gl_FragColor=vec4(color,1.0);
        #include <colorspace_fragment>
        #include <fog_fragment>
      }`,
  });
  material.userData.inkOutlineOccluder = true;
  const setTimeOfDay = (time: TimeOfDay, season: Season = 'spring'): void => {
    // Independent water pigments keep the dusk grade from neutralising cyan into grey.
    const colors = time === 'night'
      ? ['#254553', '#446a70', '#1d3547', '#a8bec3']
      : time === 'dusk'
        ? ['#365f61', '#779994', '#294e59', '#e5e5cf']
        : ['#356963', '#80a298', '#2b535e', '#edf1dc'];
    const [wr, wg, wb] = SEASON_PRESETS[season].waterTint;
    const tintColor = (target: THREE.Color, hex: string): void => {
      target.set(hex);
      target.setRGB(
        Math.min(1, target.r * wr),
        Math.min(1, target.g * wg),
        Math.min(1, target.b * wb),
      );
    };
    tintColor(uniforms.uWater.value, colors[0]!);
    tintColor(uniforms.uShallow.value, colors[1]!);
    tintColor(uniforms.uDeep.value, colors[2]!);
    tintColor(uniforms.uFoam.value, colors[3]!);
  };
  let terrainKey = '';
  const shoreStats = { updates: 0, lastUpdateMs: 0, segmentChecks: 0 };
  const setWorld = (world: JiangnanWorld, islets: readonly ResolvedIsletCluster[]): void => {
    const nextKey = `${world.cols}:${world.rows}:${world.cellSize}:${world.originX}:${world.originZ}:` + world.cells.map(c => c.terrain).join(',') + islets.map(i => `${i.centerX}:${i.centerZ}:${i.radius}`).join('|');
    if (nextKey === terrainKey) return;
    terrainKey = nextKey;
    const started = performance.now();
    shoreStats.segmentChecks = 0;
    const land = (c: number, r: number): boolean => c >= 0 && r >= 0 && c < world.cols && r < world.rows && world.cells[r * world.cols + c]?.terrain !== 'water';
    const bank = (c: number, r: number): boolean => land(c, r) && world.cells[r * world.cols + c]?.terrain === 'stoneBank';
    const edges: Array<[number, number, number, number]> = [];
    const islandRings = islets.map(islet => ({
      x: islet.centerX, z: islet.centerZ,
      radius: islet.radius + 0.5 * (STAGE_LAYOUT.pagodaIslet.topY - STAGE_LAYOUT.waterY) / (STAGE_LAYOUT.pagodaIslet.topY - STAGE_LAYOUT.riverBedY),
    }));
    for (const ring of islandRings) for (let i = 0; i < 16; i++) {
      const a = i * Math.PI / 8;
      const b = (i + 1) * Math.PI / 8;
      edges.push([ring.x + Math.sin(a) * ring.radius, ring.z + Math.cos(a) * ring.radius, ring.x + Math.sin(b) * ring.radius, ring.z + Math.cos(b) * ring.radius]);
    }
    for (let r = 0; r < world.rows; r++) for (let c = 0; c < world.cols; c++) {
      if (!bank(c, r)) continue;
      const x = world.originX + c * world.cellSize;
      const z = world.originZ + r * world.cellSize;
      const s = world.cellSize;
      if (!bank(c - 1, r)) edges.push([x, z, x, z + s]);
      if (!bank(c + 1, r)) edges.push([x + s, z, x + s, z + s]);
      if (!bank(c, r - 1)) edges.push([x, z, x + s, z]);
      if (!bank(c, r + 1)) edges.push([x, z + s, x + s, z + s]);
    }
    const pitch = world.cellSize;
    const field = buildShoreDistances(edges, GROUND_BOUNDS, SIZE);
    shoreStats.segmentChecks = field.segmentChecks;
    const channels = new Map<number, { lo: number; hi: number; horizontal: boolean }>();
    for (let r = 0; r < world.rows; r++) for (let c = 0; c < world.cols; c++) {
      if (land(c, r)) continue;
      let left = c, right = c, top = r, bottom = r;
      while (left >= 0 && !land(left, r)) left--;
      while (right < world.cols && !land(right, r)) right++;
      while (top >= 0 && !land(c, top)) top--;
      while (bottom < world.rows && !land(c, bottom)) bottom++;
      const horizontal = left >= 0 && right < world.cols && right - left <= 4;
      const vertical = top >= 0 && bottom < world.rows && bottom - top <= 4;
      if (horizontal || vertical) channels.set(r * world.cols + c, {
        horizontal,
        lo: horizontal ? world.originX + (left + 1) * pitch : world.originZ + (top + 1) * pitch,
        hi: horizontal ? world.originX + right * pitch : world.originZ + bottom * pitch,
      });
    }
    const islandMask = new Uint8Array(SIZE * SIZE);
    for (const ring of islandRings) {
      const x0 = Math.max(0, Math.floor((ring.x - ring.radius - GROUND_BOUNDS.minX) / GROUND_BOUNDS.width * SIZE));
      const x1 = Math.min(SIZE - 1, Math.ceil((ring.x + ring.radius - GROUND_BOUNDS.minX) / GROUND_BOUNDS.width * SIZE));
      const y0 = Math.max(0, Math.floor((ring.z - ring.radius - GROUND_BOUNDS.minZ) / GROUND_BOUNDS.depth * SIZE));
      const y1 = Math.min(SIZE - 1, Math.ceil((ring.z + ring.radius - GROUND_BOUNDS.minZ) / GROUND_BOUNDS.depth * SIZE));
      for (let py = y0; py <= y1; py++) for (let px = x0; px <= x1; px++) {
        const dx = GROUND_BOUNDS.minX + (px + 0.5) / SIZE * GROUND_BOUNDS.width - ring.x;
        const dz = GROUND_BOUNDS.minZ + (py + 0.5) / SIZE * GROUND_BOUNDS.depth - ring.z;
        const angle = ((Math.atan2(dx, dz) % (Math.PI / 8)) + Math.PI / 8) % (Math.PI / 8);
        const edgeRadius = ring.radius * Math.cos(Math.PI / 16) / Math.cos(angle - Math.PI / 16);
        if (dx * dx + dz * dz <= edgeRadius * edgeRadius) islandMask[py * SIZE + px] = 1;
      }
    }
    for (let py = 0; py < SIZE; py++) for (let px = 0; px < SIZE; px++) {
      const x = GROUND_BOUNDS.minX + (px + 0.5) / SIZE * GROUND_BOUNDS.width;
      const z = GROUND_BOUNDS.minZ + (py + 0.5) / SIZE * GROUND_BOUNDS.depth;
      const c = Math.floor((x - world.originX) / pitch);
      const r = Math.floor((z - world.originZ) / pitch);
      const distance = Math.min(DISTANCE_SPAN, field.distances[py * SIZE + px]!);
      const channel = c >= 0 && c < world.cols && r >= 0 && r < world.rows ? channels.get(r * world.cols + c) : undefined;
      const center = channel ? Math.max(0, 1 - Math.abs((channel.horizontal ? x : z) - (channel.lo + channel.hi) * 0.5) / ((channel.hi - channel.lo) * 0.28)) : 0;
      const i = (py * SIZE + px) * 4;
      pixels[i] = Math.round((0.5 + (bank(c, r) || islandMask[py * SIZE + px] ? -distance : distance) / (DISTANCE_SPAN * 2)) * 255);
      pixels[i + 1] = channel ? 255 : 0;
      pixels[i + 2] = Math.round(center * 255);
      pixels[i + 3] = 255;
    }
    shoreStats.updates++;
    shoreStats.lastUpdateMs = performance.now() - started;
    shoreTexture.needsUpdate = true;
  };
  setTimeOfDay(initialTime);
  return { material, setWorld, getShoreStats: () => ({ ...shoreStats }), setTimeOfDay, update: (elapsed: number) => { uniforms.uTime.value = elapsed; }, dispose: () => shoreTexture.dispose() };
}
