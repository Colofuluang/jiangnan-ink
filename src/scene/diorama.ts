import * as THREE from 'three';
import { CELL_SIZE } from '../world/grid';
import { Season, SEASON_PRESETS, TimeOfDay } from '../style/palette';
import { createMatteMaterial } from './inkHelper';
import { WORLD_FOOTPRINT } from './layout';

const PAPER_COLORS: Record<TimeOfDay, string> = { day: '#f4efe6', dusk: '#e9d5c1', night: '#182b40' };

/** Original layered stone plinth and a broad, soft contact wash on themed Xuan paper. */
export function createDiorama(scene: THREE.Scene, initialTime: TimeOfDay) {
  const bounds = WORLD_FOOTPRINT;
  const span = Math.max(bounds.width, bounds.depth);
  const group = new THREE.Group();
  group.name = 'jiangnan-diorama';
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#a8a69a';
  ctx.fillRect(0, 0, 512, 128);
  for (let row = 0; row < 8; row++) {
    ctx.fillStyle = row % 2 === 0 ? '#9a9d94' : '#b3afa0';
    ctx.fillRect(0, row * 16, 512, 15);
    ctx.fillStyle = '#858e88';
    ctx.fillRect(0, row * 16 + 15, 512, 1);
    for (let col = 0; col < 8; col++) ctx.fillRect(col * 64 + (row % 2) * 32, row * 16, 1, 15);
  }
  const stoneTexture = new THREE.CanvasTexture(canvas);
  stoneTexture.colorSpace = THREE.SRGBColorSpace;
  stoneTexture.wrapS = THREE.RepeatWrapping;
  stoneTexture.repeat.set(Math.max(bounds.width, bounds.depth) / CELL_SIZE / 3, 1);
  const stone = createMatteMaterial({ color: '#b4b6ad', map: stoneTexture });
  const trim = createMatteMaterial({ color: '#b5b8ac' });
  const baseBottom = -CELL_SIZE * 0.76;
  const baseTop = -0.035;
  const margin = CELL_SIZE * 0.12;
  const body = new THREE.Mesh(new THREE.BoxGeometry(bounds.width + margin * 2, baseTop - baseBottom, bounds.depth + margin * 2), stone);
  body.name = 'diorama-plinth';
  body.position.set(bounds.centerX, (baseTop + baseBottom) / 2, bounds.centerZ);
  body.userData.groundingExclude = true;
  group.add(body);
  const foot = new THREE.Mesh(new THREE.BoxGeometry(bounds.width + margin * 2.5, CELL_SIZE * 0.09, bounds.depth + margin * 2.5), trim);
  foot.position.set(bounds.centerX, baseBottom + CELL_SIZE * 0.045, bounds.centerZ);
  foot.userData.groundingExclude = true;
  group.add(foot);

  const paperY = baseBottom - CELL_SIZE * 0.14;
  const paperMat = new THREE.ShaderMaterial({
    uniforms: { uPaper: { value: new THREE.Color() } },
    vertexShader: 'varying vec2 vPaper; void main(){vPaper=position.xy; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}',
    fragmentShader: `varying vec2 vPaper; uniform vec3 uPaper;
      void main(){float grain=fract(sin(dot(floor(vPaper*28.0),vec2(12.9898,78.233)))*43758.5453);
      gl_FragColor=vec4(uPaper*(0.994+grain*0.012),1.0);
      #include <colorspace_fragment>
      }`,
    fog: false,
  });
  const paper = new THREE.Mesh(new THREE.PlaneGeometry(span * 8, span * 8), paperMat);
  paper.name = 'diorama-paper';
  paper.rotation.x = -Math.PI / 2;
  paper.position.set(bounds.centerX, paperY, bounds.centerZ);
  paper.userData.groundingExclude = true;
  paper.userData.inkOutlineOccluder = true;
  group.add(paper);

  const washMat = new THREE.ShaderMaterial({
    uniforms: { uShadow: { value: new THREE.Color() }, uOpacity: { value: 0.25 }, uBox: { value: new THREE.Vector2(bounds.width / 2, bounds.depth / 2) } },
    vertexShader: 'varying vec2 vWash; void main(){vWash=position.xy; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}',
    fragmentShader: `varying vec2 vWash; uniform vec2 uBox; uniform vec3 uShadow; uniform float uOpacity;
      void main(){vec2 outside=max(abs(vWash)-uBox,0.0); float d=length(outside);
      gl_FragColor=vec4(uShadow,exp(-d*d/${(CELL_SIZE * CELL_SIZE * 0.6).toFixed(3)})*uOpacity);
      #include <colorspace_fragment>
      }`,
    transparent: true, depthWrite: false, fog: false,
  });
  const wash = new THREE.Mesh(new THREE.PlaneGeometry(bounds.width + CELL_SIZE * 6, bounds.depth + CELL_SIZE * 6), washMat);
  wash.name = 'diorama-soft-shadow';
  wash.rotation.x = -Math.PI / 2;
  wash.position.set(bounds.centerX + CELL_SIZE * 0.2, paperY + 0.02, bounds.centerZ - CELL_SIZE * 0.2);
  wash.userData.groundingExclude = true;
  group.add(wash);

  const apply = (time: TimeOfDay, season: Season = 'spring'): void => {
    const [pr, pg, pb] = SEASON_PRESETS[season].paperTint;
    const paperColor = paperMat.uniforms.uPaper!.value as THREE.Color;
    paperColor.set(PAPER_COLORS[time]);
    paperColor.setRGB(
      Math.min(1, paperColor.r * pr),
      Math.min(1, paperColor.g * pg),
      Math.min(1, paperColor.b * pb),
    );
    washMat.uniforms.uShadow!.value.set(time === 'night' ? '#0b1427' : time === 'dusk' ? '#71616d' : '#6a7271');
    washMat.uniforms.uOpacity!.value = time === 'night' ? 0.42 : 0.25;
  };
  apply(initialTime);
  scene.add(group);
  return { group, apply, dispose: () => {
    scene.remove(group);
    for (const mesh of [body, foot, paper, wash]) mesh.geometry.dispose();
    for (const material of [stone, trim, paperMat, washMat]) material.dispose();
    stoneTexture.dispose();
  } };
}
