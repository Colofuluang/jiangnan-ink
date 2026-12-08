import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { chromium } from 'playwright';
import { createServer } from 'vite';

const out = '.context/step13-shots';
await mkdir(out, { recursive: true });
const server = await createServer({ logLevel: 'warn', server: { host: 'localhost', port: 4185, strictPort: true } });
await server.listen();
let browser;
try {
  browser = await chromium.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true, args: ['--ignore-gpu-blocklist', '--use-angle=metal', '--enable-gpu'] });
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  // Runtime access belongs to verification only, without adding product UI or test-only methods.
  await page.route('**/src/main.ts', async route => {
    const response = await route.fetch();
    const body = (await response.text()).replace('window.__JIANGNAN_READY__ = true;', `
      globalThis.__STEP13__ = { THREE, scene, renderer, cameraRig, controls, townBuilder, grounding, focusGrowth, getWorld: () => worldHistory.present, applyHistoryState, createHistory };
      window.__JIANGNAN_READY__ = true;`);
    await route.fulfill({ response, body });
  });
  const ready = async query => {
    await page.goto(`http://localhost:4185/${query}`);
    await page.waitForFunction(() => globalThis.__JIANGNAN_READY__, { timeout: 30000 });
    await page.waitForTimeout(900);
  };
  const metrics = () => page.evaluate(() => {
    const a = globalThis.__STEP13__;
    return { town: globalThis.__JIANGNAN_DEBUG__.getTownStats(), batch: a.townBuilder.getBatchStats(), shore: a.townBuilder.getShoreStats(), rendering: globalThis.__JIANGNAN_DEBUG__.getRenderingStats() };
  });
  await ready('?town=default&cam=overview');
  const overview = await metrics();
  const gpuRemoval = await page.evaluate(async () => {
    const { THREE: T, renderer } = globalThis.__STEP13__;
    const { createInstanceBatches } = await import('/src/world/instanceBatches.ts');
    const scene = new T.Scene(), root = new T.Group(); scene.add(root, new T.AmbientLight('white', 3));
    const pool = createInstanceBatches(root), sources = [];
    for (const x of [-2, 2]) { const g = new T.Group(); g.position.x = x; g.add(new T.Mesh(new T.BoxGeometry(2, 2, 2), new T.MeshStandardMaterial({ color: 'white' }))); root.add(g); pool.add(g, true); sources.push(g); }
    const camera = new T.OrthographicCamera(-4, 4, 4, -4, 0.1, 30); camera.position.z = 10; camera.lookAt(0, 0, 0);
    const rt = new T.WebGLRenderTarget(64, 64); const savedTarget = renderer.getRenderTarget(), savedColor = renderer.getClearColor(new T.Color()), savedAlpha = renderer.getClearAlpha();
    const pixel = () => { renderer.setRenderTarget(rt); renderer.setClearColor('black', 1); renderer.clear(); renderer.render(scene, camera); const data = new Uint8Array(4); renderer.readRenderTargetPixels(rt, 16, 32, 1, 1, data); return [...data]; };
    pool.sync(); pixel(); sources[1].scale.y = 0.99; pool.sync(); const before = pixel();
    pool.remove(sources[0]); sources[0].removeFromParent(); sources[1].scale.y = 0.7; pool.sync(); const after = pixel();
    pool.dispose(); for (const g of sources) g.traverse(o => { o.geometry?.dispose(); o.material?.dispose(); });
    rt.dispose(); renderer.setRenderTarget(savedTarget); renderer.setClearColor(savedColor, savedAlpha);
    return { before, after };
  });
  const reviewRegressions = [];
  if (gpuRemoval.before[0] <= 50 || gpuRemoval.after[0] !== 0) reviewRegressions.push({ name: 'real GPU interior-slot removal', gpuRemoval });
  assert.equal(overview.town.cols, 32); assert.equal(overview.town.houseCount, 16);
  assert.ok(overview.batch.instances > 1000); assert.ok(overview.batch.batches < 300);
  await page.screenshot({ path: `${out}/world32-overview-day.png` });
  await ready('?town=default&cam=bridge');
  const bridge = await metrics();
  await page.screenshot({ path: `${out}/bridge-day.png` });

  await ready('?town=default&build=1');
  const interaction = await page.evaluate(() => ({ beforeBakes: globalThis.__JIANGNAN_DEBUG__.getRenderingStats().staticBakes, houseId: globalThis.__STEP13__.townBuilder.getHousesController().houseItems[0].uuid }));
  const point = await page.evaluate(async () => {
    const a = globalThis.__STEP13__, w = a.getWorld();
    const p = a.cameraRig.camera.position.clone().set(w.originX + 11.5 * 6, 1.48, w.originZ + 18.5 * 6).project(a.cameraRig.camera);
    return { x: (p.x + 1) * globalThis.innerWidth / 2, y: (1 - p.y) * globalThis.innerHeight / 2 };
  });
  await page.mouse.move(point.x, point.y);
  assert.deepEqual(await page.evaluate(() => globalThis.__JIANGNAN_DEBUG__.getBuildState().hovered), { col: 11, row: 18, valid: true, reason: null });
  await page.mouse.click(point.x, point.y);
  await page.waitForTimeout(1000);
  const incremental = await metrics();
  assert.ok(incremental.batch.reused > 150); assert.ok(incremental.batch.rebuilt < 20);
  assert.equal(await page.evaluate(() => globalThis.__STEP13__.townBuilder.getHousesController().houseItems[0].uuid), interaction.houseId);
  assert.equal(incremental.rendering.staticBakes, interaction.beforeBakes + 1);
  await page.screenshot({ path: `${out}/build-mode.png` });
  await page.mouse.click(point.x, point.y, { button: 'right' });
  await page.waitForTimeout(1000);
  assert.equal(await page.evaluate(() => globalThis.__STEP13__.getWorld().cells[18 * 32 + 11].structure.type), 'none');
  await page.keyboard.press('Meta+z');
  assert.equal(await page.evaluate(() => globalThis.__STEP13__.getWorld().cells[18 * 32 + 11].structure.type), 'house');
  await page.keyboard.press('Meta+Shift+z');
  assert.equal(await page.evaluate(() => globalThis.__STEP13__.getWorld().cells[18 * 32 + 11].structure.type), 'none');
  await ready('?town=default&cam=overview&time=night');
  await page.screenshot({ path: `${out}/world32-night.png` });
  const night = await metrics();
  assert.ok(night.rendering.haloCount > 0);
  const focus = await page.evaluate(() => {
    const a = globalThis.__STEP13__;
    a.focusGrowth.setFocusMode(true, 0, true); a.townBuilder.update(0, 0);
    let visibleHalos = 0;
    a.scene.traverse(o => { if (o.name !== 'warm-light-halo') return; let visible = true; for (let p = o; p; p = p.parent) if (!p.visible) visible = false; if (visible && o.material.opacity > 0.01) visibleHalos++; });
    return { visibleHalos, hiddenHouses: a.townBuilder.getHousesController().houseItems.every(g => !g.visible) };
  });
  assert.equal(focus.visibleHalos, 0); assert.equal(focus.hiddenHouses, true);
  await page.screenshot({ path: `${out}/focus-tranquil-night.png` });
  const legacy = JSON.parse(await readFile('tools/fixtures/v1-default.json', 'utf8'));
  await page.evaluate(v1 => { globalThis.localStorage.clear(); globalThis.localStorage.setItem('jiangnan-ink:world:v1', JSON.stringify(v1)); }, legacy);
  await ready('?cam=overview');
  const migration = await metrics();
  assert.equal(migration.town.source, 'storage'); assert.equal(migration.town.cols, 32);
  assert.equal(migration.town.recoveredFromError, false);
  await page.screenshot({ path: `${out}/v1-migration.png` });
  const persistence = await page.evaluate(() => {
    const old = JSON.parse(globalThis.localStorage.getItem('jiangnan-ink:world:v1'));
    const next = JSON.parse(globalThis.localStorage.getItem('jiangnan-ink:world:v2'));
    return { legacyVersion: old.version, nextVersion: next.version, ringWater: next.cells.filter(c => c.col < 7 || c.col > 24 || c.row < 7 || c.row > 24).every(c => c.terrain === 'water' && c.structure.type === 'none') };
  });
  assert.deepEqual(persistence, { legacyVersion: 1, nextVersion: 2, ringWater: true });
  await page.evaluate(() => globalThis.localStorage.setItem('jiangnan-ink:world:v2', '{bad'));
  await ready('?cam=overview');
  assert.equal((await metrics()).town.recoveredFromError, true);

  const identities = await page.evaluate(async () => {
    const a = globalThis.__STEP13__, { applyEdit, createBaseWorld } = await import('/src/world/grid.ts');
    let w = createBaseWorld((c, r) => c === 14 && r >= 14 && r <= 20 ? 'stoneBank' : 'water');
    for (const row of [14, 15, 17, 18]) w = applyEdit(w, { kind: 'placeStructure', col: 14, row, structure: { type: 'house', facing: 'E' } });
    a.applyHistoryState(a.createHistory(w), false);
    const walls = a.townBuilder.getHousesController().courtyardWallItems;
    const wallIds = walls.map(g => g.uuid), attached = walls.every(g => Boolean(g.parent));
    w = applyEdit(w, { kind: 'setTerrain', col: 0, row: 0, terrain: 'stoneBank' }); a.applyHistoryState(a.createHistory(w), false);
    const wallIdsAfter = a.townBuilder.getHousesController().courtyardWallItems.map(g => g.uuid);
    w = createBaseWorld((c, r) => r === 10 && (c === 11 || c === 14) ? 'stoneBank' : 'water');
    for (const col of [12, 13]) w = applyEdit(w, { kind: 'placeStructure', col, row: 10, structure: { type: 'archBridge', facing: 'E', offsetZ: 0.25 } });
    a.applyHistoryState(a.createHistory(w), false);
    const bridges = a.scene.getObjectByName('jiangnan-bridges').children;
    const bridgeIds = bridges.map(g => g.uuid);
    w = applyEdit(w, { kind: 'setTerrain', col: 0, row: 0, terrain: 'stoneBank' }); a.applyHistoryState(a.createHistory(w), false);
    const bridgeIdsAfter = a.scene.getObjectByName('jiangnan-bridges').children.map(g => g.uuid);
    return { wallIds, attached, wallIdsAfter, bridgeIds, bridgeIdsAfter };
  });
  if (identities.wallIds.length !== 2 || !identities.attached || JSON.stringify(identities.wallIdsAfter) !== JSON.stringify(identities.wallIds)) reviewRegressions.push({ name: 'distinct walls in one cell', identities });
  if (identities.bridgeIds.length !== 2 || JSON.stringify(identities.bridgeIdsAfter) !== JSON.stringify(identities.bridgeIds)) reviewRegressions.push({ name: 'offset bridges with shared covered cells', identities });
  const islet = await page.evaluate(async () => {
    const a = globalThis.__STEP13__, { createBaseWorld } = await import('/src/world/grid.ts');
    a.applyHistoryState(a.createHistory(createBaseWorld((c, r) => c >= 12 && c <= 16 && r >= 12 && r <= 16 ? 'islet' : 'water')), false);
    const island = a.scene.getObjectByName('pagoda-islet');
    const body = island.children.find(o => Array.isArray(o.material));
    const canvas = body.material[1].map.image;
    const color = [...canvas.getContext('2d').getImageData(canvas.width / 2, canvas.height / 2, 1, 1).data];
    const solidCopingCap = island.children.some(o => o.geometry?.type === 'CylinderGeometry' && o.geometry.parameters.height === 0.16 && !o.geometry.parameters.openEnded);
    return { color, solidCopingCap };
  });
  if (islet.color[1] - islet.color[0] <= 8 || islet.solidCopingCap) reviewRegressions.push({ name: 'grass islet cap and perimeter-only coping', islet });
  await writeFile(`${out}/review-regressions.json`, JSON.stringify({ gpuRemoval, identities, islet, reviewRegressions }, null, 2));
  assert.deepEqual(reviewRegressions, [], 'review regressions');

  // A small manually edited court shows all surface layers clearly, using existing styles only.
  await ready('?town=default&cam=overview');
  await page.evaluate(async () => {
    const a = globalThis.__STEP13__, { applyEdit } = await import('/src/world/grid.ts');
    let w = a.getWorld();
    for (let r = 14; r <= 20; r++) for (let c = 4; c <= 10; c++) w = applyEdit(w, { kind: 'setTerrain', col: c, row: r, terrain: 'stoneBank' });
    for (const [col, row, type] of [[6, 17, 'house'], [5, 16, 'willow'], [8, 18, 'peach']]) w = applyEdit(w, { kind: 'placeStructure', col, row, structure: { type, facing: 'E' } });
    a.applyHistoryState(a.createHistory(w), false);
    globalThis.__JIANGNAN_DEBUG__.setCameraView([-86, 33, 38], [-53, 1.4, 0], 46);
  });
  await page.waitForTimeout(800);
  await page.screenshot({ path: `${out}/ground-layers-close.png` });
  await page.evaluate(async () => {
    const a = globalThis.__STEP13__, { applyEdit } = await import('/src/world/grid.ts');
    let w = a.getWorld();
    for (let r = 27; r <= 31; r++) for (let c = 27; c <= 31; c++) w = applyEdit(w, { kind: 'setTerrain', col: c, row: r, terrain: 'stoneBank' });
    w = applyEdit(w, { kind: 'placeStructure', col: 30, row: 30, structure: { type: 'house', facing: 'S' } });
    w = applyEdit(w, { kind: 'placeStructure', col: 31, row: 28, structure: { type: 'willow', facing: 'E' } });
    a.applyHistoryState(a.createHistory(w), false);
    globalThis.__JIANGNAN_DEBUG__.setCameraView([112, 30, 111], [81, 1.4, 73], 44);
  });
  await page.waitForTimeout(800);
  await page.screenshot({ path: `${out}/edge-close.png` });

  await ready('?town=empty&build=1');
  const resources = await page.evaluate(async () => {
    const a = globalThis.__STEP13__, d = globalThis.__JIANGNAN_DEBUG__;
    const snapshots = [];
    d.setBuildTool({ brush: 'house', facing: 'E' });
    for (let i = 0; i < 16; i++) {
      if (!d.applyCell(12, 19)) throw new Error('resource-cycle placement must apply');
      await new Promise(resolve => globalThis.requestAnimationFrame(resolve));
      if (!d.applyCell(12, 19, true)) throw new Error('resource-cycle demolition must apply');
      await new Promise(resolve => globalThis.requestAnimationFrame(resolve));
      snapshots.push({ geometries: a.renderer.info.memory.geometries, textures: a.renderer.info.memory.textures, ...a.townBuilder.getBatchStats() });
    }
    return snapshots;
  });
  assert.ok(resources.at(-1).geometries <= resources[2].geometries + 4);
  assert.ok(resources.at(-1).textures <= resources[2].textures + 2);
  assert.equal(resources.at(-1).instances, resources[2].instances);

  // Dense mixed-use town: 614 occupied land cells (59.96%), using current houses/walls/plants.
  await ready('?town=empty&build=1');
  const denseSetup = await page.evaluate(async () => {
    const a = globalThis.__STEP13__, { createBaseWorld } = await import('/src/world/grid.ts');
    let land = 0;
    const base = createBaseWorld((c, r) => c % 8 < 6 && r >= 3 && r <= 28 && land++ < 614 ? 'stoneBank' : 'water');
    const kinds = ['house', 'willow', 'house', 'peach', 'courtyardWall'];
    const w = { ...base, cells: base.cells.map(c => c.terrain === 'water' ? c : { ...c, structure: { type: kinds[(c.col + c.row * 3) % kinds.length], facing: 'E' } }) };
    const start = performance.now(); a.applyHistoryState(a.createHistory(w), false);
    return { occupied: w.cells.filter(c => c.structure.type !== 'none').length, buildMs: performance.now() - start };
  });
  assert.equal(denseSetup.occupied, 614);
  await page.waitForTimeout(1800);
  const dense = await metrics();
  await page.screenshot({ path: `${out}/dense60-overview.png` });
  assert.ok(dense.rendering.drawCalls < 3851 * 1.6, `dense draw calls ${dense.rendering.drawCalls} should remain on the Step 12 default scale`);
  const editing = await page.evaluate(async () => {
    const a = globalThis.__STEP13__, { applyEdit } = await import('/src/world/grid.ts');
    const times = [], shores = [], reuse = [];
    for (let i = 0; i < 16; i++) {
      const start = performance.now();
      const w = applyEdit(a.getWorld(), { kind: 'setTerrain', col: 6, row: 10 + (i % 8), terrain: i < 8 ? 'stoneBank' : 'water' });
      a.applyHistoryState(a.createHistory(w), false);
      times.push(performance.now() - start); shores.push(a.townBuilder.getShoreStats().lastUpdateMs); reuse.push(a.townBuilder.getBatchStats());
      await new Promise(resolve => globalThis.requestAnimationFrame(resolve));
    }
    const undo = [];
    const debug = globalThis.__JIANGNAN_DEBUG__;
    debug.setBuildTool({ brush: 'terrain', terrainVariant: 'stoneBank' });
    for (let i = 0; i < 6; i++) {
      if (!debug.applyCell(6, 4 + i)) throw new Error('dense undo test must create an edit');
      const start = performance.now();
      if (!debug.undo() || a.getWorld().cells[(4 + i) * 32 + 6].terrain !== 'water') throw new Error('dense undo must restore water');
      if (!debug.redo() || a.getWorld().cells[(4 + i) * 32 + 6].terrain !== 'stoneBank') throw new Error('dense redo must restore land');
      undo.push(performance.now() - start);
      await new Promise(resolve => globalThis.requestAnimationFrame(resolve));
    }
    const frames = [];
    let prev = performance.now();
    for (let i = 0; i < 45; i++) { await new Promise(resolve => globalThis.requestAnimationFrame(resolve)); const now = performance.now(); frames.push(now - prev); prev = now; }
    return { times, shores, reuse, undo, frames };
  });
  await writeFile(`${out}/checks.json`, JSON.stringify({ overview, gpuRemoval, bridge, incremental, night, focus, migration, persistence, identities, islet, resources, denseSetup, dense, editing, errors }, null, 2));
  console.log(JSON.stringify({ overview, gpuRemoval, bridge, incremental, night, focus, migration, persistence, identities, islet, resources, denseSetup, dense, editing, errors }, null, 2));
  assert.deepEqual(errors, [], 'no runtime/shader errors');
} finally { await browser?.close(); await server.close(); }
