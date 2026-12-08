import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { createServer } from 'vite';
import { mkdir, writeFile } from 'node:fs/promises';

const server = await createServer({ server: { host: 'localhost', port: 4182, strictPort: true }, logLevel: 'warn' });
await server.listen();
let browser;
try {
  browser = await chromium.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true, args: ['--ignore-gpu-blocklist', '--use-angle=metal', '--enable-gpu'] });
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto('http://localhost:4182/?town=default&cam=overview&time=day&build=1');
  await page.waitForFunction(() => globalThis.__JIANGNAN_READY__);
  await page.waitForTimeout(700);
  const initial = await page.evaluate(() => globalThis.__JIANGNAN_DEBUG__.getRenderingStats?.());
  assert.deepEqual(errors, [], 'initial shader compilation must succeed');
  assert.ok(initial, 'Step 11 rendering metrics must exist');
  assert.equal(initial.shadowMapEnabled, false);
  assert.equal(initial.staticBakes, 1, 'one initial height capture');
  assert.deepEqual(initial.bounds, { minX: -60, minZ: -69, width: 120, depth: 120 });
  assert.ok(initial.heightMax > 20 && initial.heightMax < 100, 'height map contains the pagoda in world metres');
  assert.ok(initial.enclosureMax > 1 && initial.horizonMax > 1, 'derived channels contain geometry');
  assert.equal(initial.waterOpaque, true);
  assert.equal(initial.haloCount, 0, 'halos are hidden in daylight');
  await page.evaluate(() => globalThis.__JIANGNAN_DEBUG__.setCameraView([-24, 20, 31], [-3, 2, -8], 39));
  await page.waitForTimeout(650);
  const orbit = await page.evaluate(() => globalThis.__JIANGNAN_DEBUG__.getRenderingStats());
  assert.equal(orbit.staticBakes, initial.staticBakes, 'orbit must not rebake world-space grounding');
  const placed = await page.evaluate(() => {
    const d = globalThis.__JIANGNAN_DEBUG__;
    d.setBuildTool({ brush: 'foliage', foliageVariant: 'willow' });
    for (let row = 2; row < 16; row++) for (let col = 2; col < 16; col++) {
      if (d.previewCell(col, row)?.valid && d.applyCell(col, row)) return { col, row };
    }
    return null;
  });
  assert.ok(placed, 'place a tree on a valid terrain cell');
  await page.waitForTimeout(1100);
  const edited = await page.evaluate(() => globalThis.__JIANGNAN_DEBUG__.getRenderingStats());
  assert.equal(edited.staticBakes, initial.staticBakes + 1, 'one settled height capture per edit');
  await page.evaluate(() => globalThis.__JIANGNAN_DEBUG__.undo());
  await page.waitForTimeout(850);
  assert.equal(await page.evaluate(() => globalThis.__JIANGNAN_DEBUG__.getRenderingStats().staticBakes), edited.staticBakes + 1);
  await page.evaluate(() => globalThis.__JIANGNAN_DEBUG__.redo());
  await page.waitForTimeout(850);
  assert.equal(await page.evaluate(() => globalThis.__JIANGNAN_DEBUG__.getRenderingStats().staticBakes), edited.staticBakes + 2);
  await page.getByRole('button', { name: '夜', exact: true }).click();
  await page.waitForTimeout(600);
  const night = await page.evaluate(() => globalThis.__JIANGNAN_DEBUG__.getRenderingStats());
  assert.ok(night.haloCount > 20, 'warm window/lantern/pagoda sprites visible at night');
  const frameTimes = await page.evaluate(() => new Promise(resolve => {
    const frames = []; let prev = performance.now();
    const step = now => { frames.push(now - prev); prev = now; if (frames.length === 90) resolve(frames.slice(10)); else globalThis.requestAnimationFrame(step); };
    globalThis.requestAnimationFrame(step);
  }));
  const sorted = frameTimes.toSorted((a, b) => a - b);
  const report = { initial, orbit, placed, edited, night, medianFrameMs: sorted[40], p95FrameMs: sorted[76], errors };
  assert.deepEqual(errors, [], 'no runtime or shader errors');
  await mkdir('.context/step11-shots', { recursive: true });
  await writeFile('.context/step11-shots/checks.json', JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report, null, 2));
} finally {
  await browser?.close();
  await server.close();
}
