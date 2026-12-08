import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { createServer } from 'vite';
import { writeFile } from 'node:fs/promises';
const server = await createServer({ server: { host: 'localhost', port: 4183, strictPort: true }, logLevel: 'warn' });
await server.listen();
let browser;
try {
  browser = await chromium.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true, args: ['--ignore-gpu-blocklist', '--use-angle=metal', '--enable-gpu'] });
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto('http://localhost:4183/?town=empty');
  await page.waitForFunction(() => globalThis.__JIANGNAN_READY__);
  const result = await page.evaluate(async () => {
    const threeURL = performance.getEntriesByType('resource').find(e => /\/\.vite\/deps\/three\.js/.test(e.name)).name;
    const THREE = await import(threeURL);
    const { createGrounding, GROUND_UNIFORMS } = await import('/src/scene/grounding.ts');
    const { createIllustratedWater } = await import('/src/scene/illustratedWater.ts');
    const { createDefaultTown } = await import('/src/world/blueprints.ts');
    const { resolveJiangnanTown } = await import('/src/world/resolver.ts');
    const { STAGE_LAYOUT } = await import('/src/scene/layout.ts');
    const { GROUND_BOUNDS } = await import('/src/scene/grounding.ts');
    const { FIXED_KEY_LIGHT_DIR } = await import('/src/style/palette.ts');
    const world = createDefaultTown();
    const resolved = resolveJiangnanTown(world);
    const water = createIllustratedWater('day');
    water.setWorld(world, resolved.islets);
    const island = resolved.islets[0];
    const radius = island.radius + 0.5 * (STAGE_LAYOUT.pagodaIslet.topY - STAGE_LAYOUT.waterY) / (STAGE_LAYOUT.pagodaIslet.topY - STAGE_LAYOUT.riverBedY);
    const data = water.material.uniforms.uShore.value.image;
    const px = Math.floor((island.centerX + radius - GROUND_BOUNDS.minX) / GROUND_BOUNDS.width * data.width);
    const py = Math.floor((island.centerZ - GROUND_BOUNDS.minZ) / GROUND_BOUNDS.depth * data.height);
    const islandShoreDistance = (data.data[(py * data.width + px) * 4] / 255 - 0.5) * world.cellSize * 6;
    water.dispose(); water.material.dispose();
    globalThis.requestAnimationFrame = () => 0;
    const renderer = new THREE.WebGLRenderer();
    renderer.setSize(64, 64);
    const root = new THREE.Group();
    const boats = new THREE.Group();
    const sourceMat = new THREE.MeshStandardMaterial();
    const floor = new THREE.Mesh(new THREE.BoxGeometry(120, 1, 120), sourceMat);
    floor.position.set(0, -0.5, -9);
    root.add(floor);
    const box = new THREE.Mesh(new THREE.BoxGeometry(2, 4, 2), sourceMat);
    box.position.set(-30, 2, -32);
    root.add(box);
    const alphaTex = new THREE.DataTexture(new Uint8Array([255, 255, 255, 0]), 1, 1);
    alphaTex.needsUpdate = true;
    const alphaMat = new THREE.MeshStandardMaterial({ map: alphaTex, alphaTest: 0.5 });
    const invisibleLeaf = new THREE.Mesh(new THREE.BoxGeometry(2, 8, 2), alphaMat);
    invisibleLeaf.position.set(15, 4, -30);
    root.add(invisibleLeaf);
    const moving = new THREE.Mesh(new THREE.BoxGeometry(2, 3, 2), sourceMat);
    moving.position.set(30, 1.5, 30);
    boats.add(moving);
    const callerRT = new THREE.WebGLRenderTarget(64, 64);
    renderer.setRenderTarget(callerRT);
    renderer.setViewport(3, 4, 40, 40);
    renderer.setScissor(5, 6, 30, 30);
    renderer.setScissorTest(true);
    renderer.setClearColor('#123456', 0.7);
    renderer.autoClear = false;
    const grounding = createGrounding(renderer, root, boats);
    grounding.update(0);
    const restored = {
      target: renderer.getRenderTarget() === callerRT,
      viewport: renderer.getViewport(new THREE.Vector4()).toArray(),
      scissor: renderer.getScissor(new THREE.Vector4()).toArray(),
      scissorTest: renderer.getScissorTest(),
      clearColor: renderer.getClearColor(new THREE.Color()).getHexString(),
      alpha: renderer.getClearAlpha(), autoClear: renderer.autoClear,
    };
    renderer.autoClear = true;
    renderer.setScissorTest(false);
    const sampleRT = new THREE.WebGLRenderTarget(1, 1, { depthBuffer: false });
    const sampleMat = new THREE.ShaderMaterial({
      uniforms: { ...GROUND_UNIFORMS, point: { value: new THREE.Vector2() } },
      vertexShader: 'void main(){gl_Position=vec4(position.xy,0.0,1.0);}',
      fragmentShader: 'uniform sampler2D uGroundFields; uniform vec4 uGroundBounds; uniform vec2 point; void main(){vec2 uv=(point-uGroundBounds.xy)/uGroundBounds.zw; uv.y=1.0-uv.y; gl_FragColor=texture2D(uGroundFields,uv)/20.0;}',
      depthTest: false, depthWrite: false,
    });
    const sampleScene = new THREE.Scene();
    const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), sampleMat);
    sampleScene.add(quad);
    const probe = (x, z) => {
      sampleMat.uniforms.point.value.set(x, z);
      renderer.setRenderTarget(sampleRT);
      renderer.render(sampleScene, new THREE.Camera());
      const pixels = new Uint8Array(4);
      renderer.readRenderTargetPixels(sampleRT, 0, 0, 1, 1, pixels);
      return Array.from(pixels, p => p / 255 * 20);
    };
    const landmark = probe(-30, -32);
    const mirrored = probe(-30, 14);
    const alpha = probe(15, -30);
    const dir = new THREE.Vector2(FIXED_KEY_LIGHT_DIR[0], FIXED_KEY_LIGHT_DIR[2]).normalize();
    const behind = probe(-30 - dir.x * 3.96, -32 - dir.y * 3.96);
    moving.position.x += 3;
    grounding.update(1);
    const stats = grounding.getStats();
    let disposedSource = 0;
    sourceMat.addEventListener('dispose', () => disposedSource++);
    box.geometry.addEventListener('dispose', () => disposedSource++);
    grounding.dispose();
    const disposedOwnTargets = renderer.info.memory.textures;
    for (const o of [floor, box, invisibleLeaf, moving, quad]) o.geometry.dispose();
    sourceMat.dispose(); alphaMat.dispose(); alphaTex.dispose(); sampleMat.dispose();
    callerRT.dispose(); sampleRT.dispose(); renderer.dispose();
    return { islandShoreDistance, restored, landmark, mirrored, alpha, behind, stats, disposedSource: disposedSource - 2, disposedOwnTargets };
  });
  assert.ok(Math.abs(result.islandShoreDistance) < 0.4, `foam must follow the rendered circular islet, distance=${result.islandShoreDistance}`);
  assert.deepEqual(result.restored, { target: true, viewport: [3, 4, 40, 40], scissor: [5, 6, 30, 30], scissorTest: true, clearColor: '123456', alpha: 0.7, autoClear: false });
  assert.ok(Math.abs(result.landmark[3] - 4) < 0.12, 'asymmetric landmark height must sample at the matching world position');
  assert.ok(result.mirrored[3] < 0.12, 'Z must not be mirrored');
  assert.ok(result.alpha[3] < 0.12, 'transparent leaf pixels must not cast a solid rectangle');
  assert.ok(result.behind[2] > result.behind[1] + 0.5, 'dusk horizon reaches further than day');
  assert.equal(result.stats.staticBakes, 1, 'boat movement must not rebake static geometry');
  assert.equal(result.stats.movingBakes, 2);
  assert.equal(result.disposedSource, 0, 'grounding dispose must not destroy source geometry/materials');
  assert.deepEqual(errors, []);
  await writeFile('.context/step11-shots/gpu-checks.json', JSON.stringify(result, null, 2));
  console.log(JSON.stringify(result, null, 2));
} finally { await browser?.close(); await server.close(); }
