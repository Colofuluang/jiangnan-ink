import assert from 'node:assert/strict';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { chromium } from 'playwright';
import { createServer } from 'vite';
const out = '.context/step14-shots'; await mkdir(out, { recursive: true });
const server = await createServer({ logLevel: 'error', server: { host: 'localhost', port: 4194, strictPort: true } });
await server.listen(); let browser;
try {
  browser = await chromium.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true, args: ['--ignore-gpu-blocklist', '--use-angle=metal'] });
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await context.newPage(), errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  await page.route('**/storage-fixture', route => route.fulfill({ contentType: 'text/html', body: '<!doctype html><title>Storage fixture</title>' }));
  await page.goto('http://localhost:4194/storage-fixture');
  const legacy = await readFile('tools/fixtures/v1-default.json', 'utf8');
  const sentinel = 'player-v2-must-remain-byte-identical';
  await page.evaluate(({ legacy, sentinel }) => { globalThis.localStorage.setItem('jiangnan-ink:world:v1', legacy); globalThis.localStorage.setItem('jiangnan-ink:world:v2', sentinel); }, { legacy, sentinel });
  await context.addInitScript(() => {
    const proto = globalThis.Storage.prototype;
    const get = proto.getItem, set = proto.setItem, remove = proto.removeItem, clear = proto.clear;
    const events = [];
    proto.getItem = function(key) { if (key.startsWith('jiangnan-ink:world:')) events.push(['get', key]); return get.call(this, key); };
    proto.setItem = function(key, value) { if (key.startsWith('jiangnan-ink:world:')) events.push(['set', key]); return set.call(this, key, value); };
    proto.removeItem = function(key) { if (key.startsWith('jiangnan-ink:world:')) events.push(['remove', key]); return remove.call(this, key); };
    proto.clear = function() { events.push(['clear']); return clear.call(this); };
    globalThis.__SAVE_AUDIT__ = { events, snapshot: () => [get.call(globalThis.localStorage, 'jiangnan-ink:world:v1'), get.call(globalThis.localStorage, 'jiangnan-ink:world:v2')] };
  });
  await page.route('**/src/main.ts', async route => {
    const response = await route.fetch();
    const body = (await response.text()).replace('window.__JIANGNAN_READY__ = true;', `globalThis.__STEP14__ = { THREE, scene, renderer, cameraRig, townBuilder, grounding, focusGrowth, getWorld: () => worldHistory.present, applyHistoryState, createHistory }; window.__JIANGNAN_READY__ = true;`);
    await route.fulfill({ response, body });
  });
  const frames = async (n = 12) => page.evaluate(n => new Promise(resolve => {
    const tick = () => { if (--n <= 0) resolve(); else globalThis.requestAnimationFrame(tick); }; globalThis.requestAnimationFrame(tick);
  }), n);
  const ready = async query => { await page.goto(`http://localhost:4194/${query}`); await page.waitForFunction(() => globalThis.__JIANGNAN_READY__); await frames(); };
  await ready('?town=showcase&build=1&time=night');
  const initial = await page.evaluate(() => ({ audit: globalThis.__SAVE_AUDIT__.events, saved: globalThis.__SAVE_AUDIT__.snapshot(), stats: globalThis.__JIANGNAN_DEBUG__.getTownStats(), batch: globalThis.__STEP14__.townBuilder.getBatchStats() }));
  assert.deepEqual(initial.audit, []); assert.deepEqual(initial.saved, [legacy, sentinel]);
  assert.equal(initial.stats.source, 'url-showcase'); assert.equal(initial.stats.recoveredFromError, false);
  assert.ok(initial.batch.instances > 500);
  // Actual keyboard history and existing placement controller pass through the persistence guard.
  assert.equal(await page.evaluate(() => globalThis.__JIANGNAN_DEBUG__.applyCell(11, 12, true)), true);
  await page.keyboard.press('Meta+z'); await frames();
  assert.equal(await page.evaluate(() => globalThis.__STEP14__.getWorld().cells[12 * 32 + 11].structure.houseVariant), 'cottage1F');
  await page.keyboard.press('Meta+Shift+z'); await frames();
  assert.equal(await page.evaluate(() => globalThis.__STEP14__.getWorld().cells[12 * 32 + 11].structure.type), 'none');
  assert.equal(await page.evaluate(() => globalThis.__JIANGNAN_DEBUG__.applyCell(10, 16)), true);
  await frames();
  assert.deepEqual(await page.evaluate(() => globalThis.__SAVE_AUDIT__.events), []);
  assert.deepEqual(await page.evaluate(() => globalThis.__SAVE_AUDIT__.snapshot()), [legacy, sentinel]);
  await ready('?town=showcase&time=night');
  assert.equal(await page.evaluate(() => globalThis.__STEP14__.getWorld().cells[12 * 32 + 11].structure.houseVariant), 'cottage1F');
  assert.deepEqual(await page.evaluate(() => globalThis.__SAVE_AUDIT__.events), []);

  const lighting = await page.evaluate(async () => {
    const a = globalThis.__STEP14__, root = a.townBuilder.rootGroup;
    const snapshot = () => {
      let sprites = 0, orphan = 0; root.traverse(o => { if (o.name !== 'warm-light-halo') return;
        let visible = true; for (let p = o; p; p = p.parent) if (!p.visible) visible = false;
        if (visible && o.material.opacity > 0.01) sprites++;
        if (!o.parent?.isMesh) orphan++;
      }); return { sprites, orphan };
    };
    const night = snapshot(); a.townBuilder.applyTimeOfDay('day'); a.townBuilder.update(0, 0); const day = snapshot();
    a.townBuilder.applyTimeOfDay('night'); a.focusGrowth.setFocusMode(true, 0, true); a.townBuilder.update(0, 0); const hidden = snapshot();
    a.focusGrowth.setFocusMode(false, 1, true); a.townBuilder.update(0, 0);
    return { day, night, hidden };
  });
  assert.ok(lighting.night.sprites > 20); assert.equal(lighting.day.sprites, 0); assert.equal(lighting.hidden.sprites, 0);
  assert.equal(lighting.night.orphan, 0);
  await frames();
  const grounding = await page.evaluate(async () => {
    const a = globalThis.__STEP14__, T = a.THREE;
    const { GROUND_UNIFORMS: U, GROUND_BOUNDS: b } = await import('/src/scene/grounding.ts');
    const shader = new T.ShaderMaterial({ uniforms: { field: U.uGroundFields, at: { value: new T.Vector2() } }, vertexShader: 'void main(){gl_Position=vec4(position.xy,0.,1.);}', fragmentShader: 'uniform sampler2D field; uniform vec2 at; void main(){float h=texture2D(field,at).a; gl_FragColor=vec4(vec3(h/16.),1.);}' });
    const sampleScene = new T.Scene(), quad = new T.Mesh(new T.PlaneGeometry(2,2), shader); sampleScene.add(quad);
    const camera = new T.Camera(), rt = new T.WebGLRenderTarget(1,1), pixel = new Uint8Array(4), prior = a.renderer.getRenderTarget();
    const heights = a.townBuilder.getResolvedTown().buildings.map(v => {
      shader.uniforms.at.value.set((v.x-b.minX)/b.width,1-(v.z-b.minZ)/b.depth);
      a.renderer.setRenderTarget(rt); a.renderer.render(sampleScene,camera); a.renderer.readRenderTargetPixels(rt,0,0,1,1,pixel);
      return { type: v.structure.type, variant: v.structure.pavilionVariant, height: pixel[0]/255*16 };
    });
    a.renderer.setRenderTarget(prior); quad.geometry.dispose(); shader.dispose(); rt.dispose();
    return { heights, stats: a.grounding.getStats() };
  });
  for (const h of grounding.heights) assert.ok(h.height > 4.5, `${h.type} roof must enter the GPU grounding map: ${h.height}`);

  const resource = [];
  for (let i = 0; i < 10; i++) {
    await page.evaluate(async () => {
      const a = globalThis.__STEP14__, { applyEdit } = await import('/src/world/grid.ts');
      const removed = applyEdit(a.getWorld(), { kind: 'clearStructure', col: 12, row: 17 });
      a.applyHistoryState(a.createHistory(removed), true);
    }); await frames(3);
    await page.evaluate(async () => {
      const a = globalThis.__STEP14__, { applyEdit } = await import('/src/world/grid.ts');
      const added = applyEdit(a.getWorld(), { kind: 'placeStructure', col: 12, row: 17, structure: { type: 'teahouse', facing: 'S' } });
      a.applyHistoryState(a.createHistory(added), true);
    }); await frames(4);
    resource.push(await page.evaluate(() => ({ ...globalThis.__STEP14__.renderer.info.memory, halos: globalThis.__STEP14__.townBuilder.getHaloCount() })));
  }
  assert.ok(resource.at(-1).geometries <= resource[1].geometries + 2);
  assert.ok(resource.at(-1).textures <= resource[1].textures + 1);
  assert.equal(resource.at(-1).halos, resource[1].halos);
  assert.deepEqual(await page.evaluate(() => globalThis.__SAVE_AUDIT__.events), []);
  assert.deepEqual(await page.evaluate(() => globalThis.__SAVE_AUDIT__.snapshot()), [legacy, sentinel]);
  assert.deepEqual(errors, []);
  const report = { isolation: { legacyBytes: legacy.length, v2: sentinel, allAccesses: [] }, initial, lighting, grounding, resource, errors };
  await writeFile(`${out}/browser-check.json`, JSON.stringify(report, null, 2));
  console.log('Step 14 browser checks passed', JSON.stringify({ lighting, heights: grounding.heights, resources: [resource[1], resource.at(-1)] }));
  await context.close();
} finally { await browser?.close(); await server.close(); }
