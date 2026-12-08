import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { chromium } from 'playwright';
import { createServer } from 'vite';

const output = '.context/step12-shots';
await mkdir(output, { recursive: true });
const server = await createServer({ logLevel: 'warn', server: { host: 'localhost', port: 4184, strictPort: true } });
await server.listen();
let browser;
try {
  browser = await chromium.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true, args: ['--ignore-gpu-blocklist', '--use-angle=metal', '--enable-gpu'] });
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  // Access runtime objects in this test only; no additional production debug interface.
  await page.route('**/src/main.ts', async route => {
    const response = await route.fetch();
    const body = (await response.text()).replace('window.__JIANGNAN_READY__ = true;', `
      globalThis.__STEP12__ = { scene, renderer, cameraRig, controls, getWorld: () => worldHistory.present };
      window.__JIANGNAN_READY__ = true;`);
    await route.fulfill({ response, body });
  });
  const ready = async query => {
    await page.goto(`http://localhost:4184/${query}`);
    await page.waitForFunction(() => globalThis.__JIANGNAN_READY__);
    await page.waitForTimeout(450);
  };
  const metrics = () => page.evaluate(() => {
    const { scene, cameraRig, controls } = globalThis.__STEP12__;
    const camera = cameraRig.camera;
    const paper = scene.getObjectByName('diorama-paper');
    const shadow = scene.getObjectByName('diorama-soft-shadow');
    let terrainEdges = 0;
    scene.getObjectByName('jiangnan-terrain-cells').traverse(o => { if (o.geometry?.type === 'EdgesGeometry') terrainEdges++; });
    return {
      orthographic: camera.isOrthographicCamera === true, distance: camera.position.distanceTo(controls.target),
      pitch: 90 - controls.getPolarAngle() * 180 / Math.PI, zoom: camera.zoom,
      frustum: [camera.left, camera.right, camera.top, camera.bottom],
      fogDensity: scene.fog.density,
      paper: paper.material.uniforms.uPaper.value.getHexString(),
      excluded: paper.userData.groundingExclude && shadow.userData.groundingExclude,
      terrainEdges, target: controls.target.toArray(),
      staticBakes: globalThis.__JIANGNAN_DEBUG__.getRenderingStats().staticBakes,
    };
  });
  const pointAtCell = (col, row) => page.evaluate(async ([c, r]) => {
    const { cameraRig, getWorld } = globalThis.__STEP12__;
    const { STAGE_LAYOUT } = await import('/src/scene/layout.ts');
    const w = getWorld();
    const v = cameraRig.camera.position.clone().set(w.originX + (c + 0.5) * w.cellSize, STAGE_LAYOUT.houseTerraceY + 0.06, w.originZ + (r + 0.5) * w.cellSize).project(cameraRig.camera);
    return { x: (v.x + 1) * globalThis.innerWidth / 2, y: (1 - v.y) * globalThis.innerHeight / 2 };
  }, [col, row]);
  const structureAt = (col, row) => page.evaluate(([c, r]) => {
    const world = globalThis.__STEP12__.getWorld();
    return world.cells[r * world.cols + c].structure.type;
  }, [col, row]);

  await ready('?town=default&cam=overview');
  const overview = await metrics();
  assert.equal(overview.orthographic, true, 'overview uses orthographic camera');
  assert.ok(Math.abs(overview.pitch - 35) < 0.01);
  assert.ok(overview.distance > 100 && overview.distance < 180);
  assert.ok(overview.fogDensity * overview.distance < 0.1, 'whole diorama must remain clear');
  assert.equal(overview.paper, 'f4efe6');
  assert.equal(overview.excluded, true);
  assert.equal(overview.terrainEdges, 0);
  await page.getByRole('button', { name: '暮', exact: true }).click();
  const dusk = await metrics();
  assert.equal(dusk.paper, 'e9d5c1');
  await page.screenshot({ path: `${output}/diorama-dusk.png` });
  await page.getByRole('button', { name: '夜', exact: true }).click();
  const night = await metrics();
  assert.equal(night.paper, '182b40');
  assert.equal(night.staticBakes, overview.staticBakes, 'time and paper changes must not rebake grounding');

  // Real click/hover ray picking, rather than the deterministic debug apply helper.
  await ready('?town=empty&build=1');
  const before = await metrics();
  const point = await pointAtCell(5, 12);
  await page.mouse.move(point.x, point.y);
  const hovered = await page.evaluate(() => globalThis.__JIANGNAN_DEBUG__.getBuildState().hovered);
  assert.deepEqual(hovered, { col: 5, row: 12, valid: true, reason: null });
  await page.mouse.click(point.x, point.y);
  assert.equal(await structureAt(5, 12), 'house');
  await page.waitForTimeout(900);
  const afterPlace = await metrics();
  assert.equal(afterPlace.staticBakes, before.staticBakes + 1, 'one bake after settled placement');
  await page.mouse.click(point.x, point.y, { button: 'right' });
  assert.equal(await structureAt(5, 12), 'none');
  await page.waitForTimeout(900);
  const afterRemove = await metrics();
  assert.equal(afterRemove.staticBakes, afterPlace.staticBakes + 1);
  await page.evaluate(() => globalThis.__JIANGNAN_DEBUG__.undo());
  assert.equal(await structureAt(5, 12), 'house');
  await page.evaluate(() => globalThis.__JIANGNAN_DEBUG__.redo());
  assert.equal(await structureAt(5, 12), 'none');
  // Invalid terrain remains a red ghost, and a click cannot create a house.
  const invalidPoint = await pointAtCell(2, 10);
  await page.mouse.move(invalidPoint.x, invalidPoint.y);
  assert.equal(await page.evaluate(() => globalThis.__JIANGNAN_DEBUG__.getBuildState().hovered.valid), false);
  await page.mouse.click(invalidPoint.x, invalidPoint.y);
  assert.equal(await structureAt(2, 10), 'none');

  await page.mouse.move(point.x, point.y);
  await page.mouse.wheel(0, -420);
  await page.waitForTimeout(50);
  const zoomEarly = (await metrics()).zoom;
  await page.waitForTimeout(600);
  const zoomLate = (await metrics()).zoom;
  assert.ok(zoomEarly > 1 && zoomLate > zoomEarly && zoomLate < 2, 'wheel zoom eases multiplicatively');
  // Reproject after zoom: hit the same world cell with a different screen coordinate.
  const zoomedPoint = await pointAtCell(5, 12);
  await page.mouse.move(zoomedPoint.x, zoomedPoint.y);
  assert.equal(await page.evaluate(() => globalThis.__JIANGNAN_DEBUG__.getBuildState().hovered.col), 5);
  const zoomBakeCount = (await metrics()).staticBakes;
  await page.waitForTimeout(300);
  assert.equal((await metrics()).staticBakes, zoomBakeCount);

  const resizeResults = [];
  for (const viewport of [{ width: 900, height: 600 }, { width: 390, height: 844 }]) {
    await page.setViewportSize(viewport);
    await page.waitForFunction(() => {
      const c = globalThis.__STEP12__.cameraRig.camera;
      return Math.abs((c.right - c.left) / (c.top - c.bottom) - globalThis.innerWidth / globalThis.innerHeight) < 1e-8;
    });
    const m = await metrics();
    const ratio = (m.frustum[1] - m.frustum[0]) / (m.frustum[2] - m.frustum[3]);
    assert.ok(Math.abs(ratio - viewport.width / viewport.height) < 1e-8);
    assert.ok(await page.evaluate(() => globalThis.document.documentElement.scrollWidth <= globalThis.innerWidth));
    const p = await pointAtCell(5, 12);
    await page.mouse.move(p.x, p.y);
    const h = await page.evaluate(() => globalThis.__JIANGNAN_DEBUG__.getBuildState().hovered);
    assert.equal(h.col, 5); assert.equal(h.row, 12);
    resizeResults.push({ viewport, frustum: m.frustum, picked: h });
  }
  await page.screenshot({ path: `${output}/mobile-build.png` });
  await page.setViewportSize({ width: 1440, height: 900 });

  // Exercise the actual camera rig's boundary and pitch constraints under a very large pan.
  const clamps = await page.evaluate(async () => {
    const { cameraRig: rig, controls } = globalThis.__STEP12__;
    const { WORLD_FOOTPRINT: b } = await import('/src/scene/layout.ts');
    const { CELL_SIZE: cell } = await import('/src/world/grid.ts');
    const target = controls.target.clone();
    const offset = rig.camera.position.clone().sub(target);
    controls.target.set(b.maxX + cell * 30, 2, b.minZ - cell * 30);
    rig.camera.position.copy(controls.target).add(offset);
    rig.update(1 / 60);
    const bounded = controls.target.toArray();
    const pitch = [];
    for (const y of [10000, -10000]) {
      rig.camera.position.copy(controls.target).add(offset.clone().set(0.1, y, 0.1));
      rig.update(1 / 60);
      pitch.push(90 - controls.getPolarAngle() * 180 / Math.PI);
    }
    rig.setPreset('build', 0);
    return { bounded, expected: [b.maxX + cell * 3, 2, b.minZ - cell * 3], pitch };
  });
  assert.ok(clamps.bounded.every((v, i) => Math.abs(v - clamps.expected[i]) < 1e-8));
  assert.ok(clamps.pitch.every(p => p >= 10 - 1e-6 && p <= 85 + 1e-6));

  const postcards = [];
  for (const query of ['?town=default&cam=overview&time=day', '?town=default&cam=bridge&time=day', '?town=default&cam=overview&time=night']) {
    await ready(query);
    await page.getByRole('button', { name: '明信片', exact: true }).click();
    await page.waitForFunction(() => globalThis.document.querySelector('.ink-postcard-preview')?.complete && globalThis.document.querySelector('.ink-postcard-preview')?.naturalWidth === 1600);
    const image = await page.locator('img[alt="一隅江南水墨明信片预览"]').evaluate(img => {
      const c = globalThis.document.createElement('canvas'); c.width = img.naturalWidth; c.height = img.naturalHeight;
      const ctx = c.getContext('2d'); ctx.drawImage(img, 0, 0);
      return { width: img.naturalWidth, height: img.naturalHeight, center: Array.from(ctx.getImageData(600, 500, 1, 1).data), src: c.toDataURL().split(',')[1] };
    });
    assert.equal(image.width, 1600); assert.equal(image.height, 1000);
    assert.ok(image.center.some((v, i) => i < 3 && v > 25 && v < 240), 'artwork is populated, neither black nor white');
    assert.equal(await page.evaluate(() => globalThis.__STEP12__.scene.getObjectByName('jiangnan-build-ghost').visible), false);
    const label = query.includes('night') ? 'ortho-night' : query.includes('overview') ? 'ortho-day' : 'perspective-day';
    await writeFile(`${output}/postcard-${label}.png`, Buffer.from(image.src, 'base64'));
    const downloadEvent = page.waitForEvent('download');
    await page.getByRole('button', { name: '下载高清 PNG' }).click();
    const download = await downloadEvent;
    assert.match(download.suggestedFilename(), /\.png$/);
    postcards.push({ projection: label, size: [image.width, image.height], center: image.center, filename: download.suggestedFilename() });
    await page.keyboard.press('Escape');
  }
  await ready('?town=default&cam=bridge');
  await page.getByRole('button', { name: '营造', exact: true }).click();
  await page.waitForTimeout(1200);
  assert.equal((await metrics()).orthographic, true);
  await page.getByRole('button', { name: '营造', exact: true }).click();
  await page.waitForTimeout(1200);
  const roam = await metrics();
  assert.equal(roam.orthographic, false);
  assert.ok(roam.fogDensity > overview.fogDensity * 5);
  const aspect = await page.evaluate(() => globalThis.__STEP12__.cameraRig.camera.aspect);
  assert.equal(aspect, 1440 / 900);
  assert.deepEqual(errors, [], 'no runtime / shader errors');
  const report = { overview, dusk, night, before, point, hovered, afterPlace, afterRemove, zoomEarly, zoomLate, resizeResults, clamps, postcards, roam, errors };
  await writeFile(`${output}/interaction-checks.json`, JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report, null, 2));
} finally { await browser?.close(); await server.close(); }
