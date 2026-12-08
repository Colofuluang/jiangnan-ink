import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { createServer } from 'vite';

const SHOTS = [
  { name: 'showcase-full-overview.png', time: 'day', camera: [[74, 62, 82], [6, 2, -6], 42] },
  { name: 'bridges-close.png', time: 'day', camera: [[54, 14.5, 29], [39, 1.8, 0], 42] },
  { name: 'paifang-dock-close.png', time: 'day', camera: [[7.5, 8.2, 20.5], [-3.0, 2.2, 3.2], 42] },
  { name: 'garden-close.png', time: 'day', camera: [[6, 8.8, 49.5], [-10.5, 2.2, 31.5], 42] },
  { name: 'garden-night.png', time: 'night', camera: [[9, 10.5, 52], [-9.5, 2.2, 30.5], 42] },
];

export async function runStep15Shots({ launchBrowser, waitForSceneReady, waitFrames, stitchComparison }) {
  const out = path.resolve('.context/step15-shots');
  const baseline = path.resolve('.context/step15/step9-baseline');
  await mkdir(`${out}/before`, { recursive: true });
  await mkdir(baseline, { recursive: true });
  const archive = execFileSync('git', ['archive', '2544455'], { maxBuffer: 64 * 1024 * 1024 });
  execFileSync('tar', ['-x', '-C', baseline], { input: archive });

  const servers = [];
  let browser;
  try {
    for (const [root, port] of [[process.cwd(), 4180], [baseline, 4181]]) {
      const server = await createServer({ root, logLevel: 'warn', server: { host: 'localhost', port, strictPort: true } });
      await server.listen();
      servers.push(server);
    }
    browser = await launchBrowser();
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
    await context.addInitScript(() => {
      const raf = globalThis.requestAnimationFrame.bind(globalThis);
      const start = performance.now();
      globalThis.requestAnimationFrame = (fn) => raf(() => fn(start));
    });
    const page = await context.newPage();
    const errors = [];
    const measurements = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });

    for (const shot of SHOTS) {
      await page.goto(`http://localhost:4180/?town=showcase&time=${shot.time}&weather=clear`);
      await waitForSceneReady(page);
      await page.evaluate((cam) => globalThis.__JIANGNAN_DEBUG__.setCameraView(...cam), shot.camera);
      await waitFrames(page, 8);
      assert.equal(await page.evaluate(() => globalThis.__JIANGNAN_DEBUG__.getTownStats().source), 'url-showcase');
      await page.screenshot({ path: `${out}/${shot.name}` });
      const stats = await page.evaluate(() => ({
        town: globalThis.__JIANGNAN_DEBUG__.getTownStats(),
        rendering: globalThis.__JIANGNAN_DEBUG__.getRenderingStats(),
      }));
      measurements.push({ name: shot.name, time: shot.time, ...stats });
      console.log(`Captured ${shot.name}: ${stats.rendering.drawCalls} calls / ${stats.rendering.haloCount} halos / ${stats.rendering.geometries} geos / ${stats.rendering.textures} tex`);
    }

    // Verify day halo = 0, night halo > 0, and tranquil focus state halo = 0
    const dayOverview = measurements.find((m) => m.name === 'showcase-full-overview.png');
    const nightGarden = measurements.find((m) => m.name === 'garden-night.png');
    assert.equal(dayOverview.rendering.haloCount, 0, 'daytime showcase must have 0 visible halos');
    assert.ok(nightGarden.rendering.haloCount > 0, 'nighttime showcase must have visible halos');

    await page.goto('http://localhost:4180/?town=showcase&time=night&weather=clear&focusProgress=0.05');
    await waitForSceneReady(page);
    await waitFrames(page, 8);
    const tranquilHalos = await page.evaluate(() => globalThis.__JIANGNAN_DEBUG__.getRenderingStats().haloCount);
    assert.equal(tranquilHalos, 0, 'tranquil focus state must hide all stone lantern & house halos');
    console.log(`Focus tranquil check: ${tranquilHalos} halos (expected 0)`);

    // Default town regression comparison vs Step 9
    for (const time of ['day', 'night']) {
      const name = `default-regression-${time}.png`;
      for (const before of [false, true]) {
        await page.goto(`http://localhost:${before ? 4181 : 4180}/?town=default&cam=bridge&time=${time}&weather=clear`);
        await waitForSceneReady(page);
        await waitFrames(page, 8);
        await page.screenshot({ path: `${out}/${before ? 'before/' : ''}${name}` });
      }
      await stitchComparison(
        page,
        `${out}/before/${name}`,
        `${out}/${name}`,
        `${out}/compare-${name}`,
        `Default town / ${time} / original bridge camera`,
      );
    }

    // Measure live FPS on the full 21-style showcase in a non-frozen context
    const fpsContext = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
    const fpsPage = await fpsContext.newPage();
    await fpsPage.goto('http://localhost:4180/?town=showcase&time=day&weather=clear');
    await waitForSceneReady(fpsPage);
    await fpsPage.evaluate((cam) => globalThis.__JIANGNAN_DEBUG__.setCameraView(...cam), SHOTS[0].camera);
    const fpsSample = await fpsPage.evaluate(async () => {
      const deltas = [];
      await new Promise((resolve) => {
        let prev = performance.now();
        let count = 0;
        const tick = (now) => {
          if (count > 5) deltas.push(now - prev);
          prev = now;
          count += 1;
          if (deltas.length >= 36) resolve();
          else globalThis.requestAnimationFrame(tick);
        };
        globalThis.requestAnimationFrame(tick);
      });
      deltas.sort((a, b) => a - b);
      const medianMs = deltas[Math.floor(deltas.length / 2)];
      return { medianFrameMs: Number(medianMs.toFixed(2)), approxFps: Number((1000 / medianMs).toFixed(1)) };
    });
    console.log(`Showcase FPS sample: ${fpsSample.approxFps} fps (median ${fpsSample.medianFrameMs} ms)`);
    await fpsContext.close();

    await writeFile(
      `${out}/capture.json`,
      JSON.stringify({ viewport: [1440, 900], baseline: '2544455', shots: SHOTS, tranquilHalos, fpsSample, measurements, errors }, null, 2),
    );
    assert.deepEqual(errors, [], 'no runtime or WebGL shader errors');
    await context.close();
  } finally {
    await browser?.close();
    for (const server of servers) await server.close();
  }
}
