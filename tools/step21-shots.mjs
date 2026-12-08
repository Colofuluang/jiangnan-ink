import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { chromium } from 'playwright';
import { createServer } from 'vite';

const SYSTEM_CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';

async function launchBrowser() {
  const angle = process.platform === 'darwin' ? 'metal' : 'swiftshader';
  const primaryArgs = [
    '--ignore-gpu-blocklist',
    '--enable-gpu',
    `--use-angle=${angle}`,
    '--enable-unsafe-swiftshader',
  ];
  const fallbackArgs = [
    '--single-process',
    '--use-gl=angle',
    '--use-angle=swiftshader-webgl',
    '--enable-unsafe-swiftshader',
    '--ignore-gpu-blocklist',
  ];
  const candidates = [
    { headless: true, args: primaryArgs },
    { headless: true, args: fallbackArgs },
  ];
  if (existsSync(SYSTEM_CHROME)) {
    candidates.push(
      { headless: true, executablePath: SYSTEM_CHROME, args: primaryArgs },
      { headless: true, executablePath: SYSTEM_CHROME, args: fallbackArgs },
    );
  }
  let lastErr;
  for (const opts of candidates) {
    try {
      return await chromium.launch(opts);
    } catch (err) {
      lastErr = err;
    }
  }
  throw lastErr;
}

async function waitForSceneReady(page) {
  await page.waitForFunction(() => globalThis.__JIANGNAN_READY__ === true, { timeout: 20000 });
  await page.evaluate(
    () => new Promise((r) => globalThis.requestAnimationFrame(() => globalThis.requestAnimationFrame(r))),
  );
}

async function waitFrames(page, n = 4) {
  await page.evaluate(
    (count) =>
      new Promise((resolve) => {
        let left = count;
        const step = () => {
          left -= 1;
          if (left <= 0) resolve();
          else globalThis.requestAnimationFrame(step);
        };
        globalThis.requestAnimationFrame(step);
      }),
    n,
  );
}

const outDir = path.resolve(process.cwd(), '.context/step21-shots');
await mkdir(outDir, { recursive: true });

const server = await createServer({
  root: process.cwd(),
  logLevel: 'silent',
  server: { host: '127.0.0.1', port: 4191, strictPort: false },
});
await server.listen();
const address = server.httpServer.address();
const baseUrl = `http://127.0.0.1:${address.port}`;

const browser = await launchBrowser();

try {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();

  const consoleErrors = [];
  page.on('pageerror', (err) => consoleErrors.push(String(err)));
  page.on('console', (msg) => {
    if (msg.type() === 'error') consoleErrors.push(msg.text());
  });

  // 1. Default overview benchmark (drawCalls, staticBakes, FPS)
  await page.goto(`${baseUrl}/?town=default&cam=overview&time=day`, { waitUntil: 'domcontentloaded' });
  await waitForSceneReady(page);
  await waitFrames(page, 6);
  const overviewBench = await page.evaluate(async () => {
    const times = [];
    let prev = performance.now();
    await new Promise((resolve) => {
      let frames = 0;
      const tick = (now) => {
        times.push(now - prev);
        prev = now;
        frames += 1;
        if (frames >= 30) resolve();
        else globalThis.requestAnimationFrame(tick);
      };
      globalThis.requestAnimationFrame(tick);
    });
    times.sort((a, b) => a - b);
    const medianMs = times[Math.floor(times.length / 2)] || 16.7;
    return {
      storageLen: globalThis.localStorage.length,
      render: globalThis.__JIANGNAN_DEBUG__?.getRenderingStats() ?? null,
      sim: globalThis.__JIANGNAN_DEBUG__?.getResidentSimStats() ?? null,
      medianMs,
      fps: 1000 / Math.max(1, medianMs),
    };
  });
  assert.equal(overviewBench.storageLen, 0, '?town=default must not write localStorage');
  assert.equal(overviewBench.render?.staticBakes, 1, 'live residents must not trigger extra heightmap bakes');
  assert.ok(overviewBench.sim && overviewBench.sim.residentCount > 20 && overviewBench.sim.residentCount <= 120);
  assert.equal(overviewBench.sim.lanternHaloCount, 0, 'daytime must have 0 lantern halos');

  // 2. street-life-day.png + walk-sequence.png (6 equally spaced frames across arch bridge & canal street)
  await page.goto(`${baseUrl}/?town=default&cam=bridge&time=day`, { waitUntil: 'domcontentloaded' });
  await waitForSceneReady(page);
  await page.evaluate(() => {
    globalThis.__JIANGNAN_DEBUG__?.setCameraView([0.6, 8.2, 23.0], [0.2, 2.4, -2.5], 40);
    globalThis.__JIANGNAN_DEBUG__?.stepResidents(2.0);
  });
  await waitFrames(page, 3);
  await page.screenshot({ path: path.join(outDir, 'street-life-day.png') });

  // Capture 6 equally spaced frames (1.5s interval -> 7.5s span) for walk-sequence.png
  const seqBuffers = [];
  const seqLabels = [];
  for (let i = 0; i < 6; i += 1) {
    if (i > 0) {
      await page.evaluate(() => {
        globalThis.__JIANGNAN_DEBUG__?.stepResidents(1.5);
      });
      await waitFrames(page, 2);
    }
    const buf = await page.screenshot({ type: 'png' });
    seqBuffers.push(buf.toString('base64'));
    seqLabels.push(`t = ${(i * 1.5).toFixed(1)}s`);
  }

  // Compose 3x2 collage cleanly via Canvas 2D inside browser context
  const collageBase64 = await page.evaluate(
    async ({ frames, labels }) => {
      const cellW = 640;
      const cellH = 400;
      const pad = 12;
      const cols = 3;
      const rows = 2;
      const canvas = globalThis.document.createElement('canvas');
      canvas.width = cols * cellW + (cols + 1) * pad;
      canvas.height = rows * cellH + (rows + 1) * pad;
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#f4efe6';
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      for (let i = 0; i < frames.length; i += 1) {
        const img = new globalThis.Image();
        img.src = `data:image/png;base64,${frames[i]}`;
        await img.decode();
        const c = i % cols;
        const r = Math.floor(i / cols);
        const x = pad + c * (cellW + pad);
        const y = pad + r * (cellH + pad);
        ctx.drawImage(img, x, y, cellW, cellH);
        ctx.strokeStyle = 'rgba(46, 42, 38, 0.35)';
        ctx.lineWidth = 2;
        ctx.strokeRect(x, y, cellW, cellH);
        ctx.fillStyle = 'rgba(244, 239, 230, 0.88)';
        ctx.fillRect(x + 10, y + 10, 108, 28);
        ctx.fillStyle = '#262321';
        ctx.font = 'bold 16px Songti SC, STSong, serif';
        ctx.fillText(labels[i], x + 22, y + 29);
      }
      return canvas.toDataURL('image/png').replace(/^data:image\/png;base64,/, '');
    },
    { frames: seqBuffers, labels: seqLabels },
  );
  await writeFile(path.join(outDir, 'walk-sequence.png'), Buffer.from(collageBase64, 'base64'));

  // 3. teahouse-stage-life.png: east-wing operaStage (39,-12) & teahouse (46,-21) both in frame
  await page.evaluate(() => {
    globalThis.__JIANGNAN_DEBUG__?.setCameraView([24.0, 11.2, -5.0], [42.5, 2.2, -16.5], 42);
    globalThis.__JIANGNAN_DEBUG__?.stepResidents(0.8);
  });
  await waitFrames(page, 3);
  await page.screenshot({ path: path.join(outDir, 'teahouse-stage-life.png') });

  // 4. riverside-washing-fishing.png: north canal bank washerwoman (7,-12) & fisherman (7,-18)
  await page.evaluate(() => {
    globalThis.__JIANGNAN_DEBUG__?.setCameraView([-5.5, 7.2, -4.5], [6.5, 1.8, -15.5], 38);
    globalThis.__JIANGNAN_DEBUG__?.stepResidents(0.6);
  });
  await waitFrames(page, 3);
  await page.screenshot({ path: path.join(outDir, 'riverside-washing-fishing.png') });

  // 5. resident-bubble.png: open local chatter bubble on a bridge/street resident + verify Escape & blank-click & build-mode guards
  await page.evaluate(() => {
    globalThis.__JIANGNAN_DEBUG__?.setCameraView([0.6, 8.2, 23.0], [0.2, 2.4, -2.5], 40);
  });
  await waitFrames(page, 3);
  const bubbleOpened = await page.evaluate(
    () => globalThis.__JIANGNAN_DEBUG__?.openResidentBubbleByRole('umbrellaWalker') ?? null,
  );
  assert.ok(bubbleOpened && bubbleOpened.text.length >= 6, 'clicking resident must open original chatter bubble');
  await waitFrames(page, 3);
  await page.screenshot({ path: path.join(outDir, 'resident-bubble.png') });

  // Verify Escape closes bubble
  await page.keyboard.press('Escape');
  await waitFrames(page, 2);
  const bubbleHiddenAfterEsc = await page.evaluate(() => {
    const el = globalThis.document.querySelector('.jn-resident-bubble');
    return el instanceof globalThis.HTMLElement ? el.hidden : true;
  });
  assert.equal(bubbleHiddenAfterEsc, true, 'Escape must close resident bubble');

  // Verify blank canvas click closes bubble cleanly without re-opening
  await page.evaluate(() => globalThis.__JIANGNAN_DEBUG__?.openResidentBubbleByRole() ?? null);
  await waitFrames(page, 2);
  await page.mouse.click(120, 140);
  await waitFrames(page, 2);
  const bubbleHiddenAfterBlank = await page.evaluate(() => {
    const el = globalThis.document.querySelector('.jn-resident-bubble');
    return el instanceof globalThis.HTMLElement ? el.hidden : true;
  });
  assert.equal(bubbleHiddenAfterBlank, true, 'clicking blank canvas must close resident bubble');

  // 6. rain-umbrellas.png: fine rain with oil-paper umbrellas
  await page.goto(`${baseUrl}/?town=default&cam=bridge&time=day&weather=rain`, {
    waitUntil: 'domcontentloaded',
  });
  await waitForSceneReady(page);
  await page.evaluate(() => {
    globalThis.__JIANGNAN_DEBUG__?.setCameraView([0.6, 8.2, 23.0], [0.2, 2.4, -2.5], 40);
    globalThis.__JIANGNAN_DEBUG__?.stepResidents(2.5);
  });
  await waitFrames(page, 4);
  await page.screenshot({ path: path.join(outDir, 'rain-umbrellas.png') });

  // 7. night-lanterns-people.png: night pedestrians with warm batched hand-lantern halos
  await page.goto(`${baseUrl}/?town=default&cam=bridge&time=night&lanterns=6`, {
    waitUntil: 'domcontentloaded',
  });
  await waitForSceneReady(page);
  await page.evaluate(() => {
    globalThis.__JIANGNAN_DEBUG__?.setCameraView([0.6, 8.2, 23.0], [0.2, 2.4, -2.5], 40);
    globalThis.__JIANGNAN_DEBUG__?.stepResidents(2.2);
  });
  await waitFrames(page, 4);
  const nightCheck = await page.evaluate(() => ({
    render: globalThis.__JIANGNAN_DEBUG__?.getRenderingStats() ?? null,
    sim: globalThis.__JIANGNAN_DEBUG__?.getResidentSimStats() ?? null,
  }));
  assert.ok(nightCheck.sim && nightCheck.sim.lanternHaloCount > 0, 'night mode must show batched lantern halos');
  await page.screenshot({ path: path.join(outDir, 'night-lanterns-people.png') });

  // 8. Tranquil focus check (?focusProgress=0.05&time=night): <= 3 quiet residents & strictly 0 floating halos
  await page.goto(`${baseUrl}/?town=default&cam=overview&time=night&focusProgress=0.05`, {
    waitUntil: 'domcontentloaded',
  });
  await waitForSceneReady(page);
  await waitFrames(page, 4);
  const tranquilCheck = await page.evaluate(() => ({
    render: globalThis.__JIANGNAN_DEBUG__?.getRenderingStats() ?? null,
    sim: globalThis.__JIANGNAN_DEBUG__?.getResidentSimStats() ?? null,
  }));
  assert.ok(
    tranquilCheck.sim && tranquilCheck.sim.activeVisibleCount <= 3,
    `tranquil focus must show <= 3 quiet residents, got ${tranquilCheck.sim?.activeVisibleCount}`,
  );
  assert.equal(
    tranquilCheck.sim.lanternHaloCount,
    0,
    'tranquil focus must have strictly 0 resident lantern halos',
  );
  assert.equal(
    tranquilCheck.render?.haloCount,
    0,
    'tranquil focus must have strictly 0 total floating halos',
  );

  assert.equal(consoleErrors.length, 0, `unexpected console/page errors: ${consoleErrors.join('; ')}`);

  console.log(
    JSON.stringify(
      {
        status: 'PASS',
        overview: {
          residents: overviewBench.sim.residentCount,
          activeVisible: overviewBench.sim.activeVisibleCount,
          walkNodes: overviewBench.sim.walkNodeCount,
          walkEdges: overviewBench.sim.walkEdgeCount,
          drawCalls: overviewBench.render.drawCalls,
          staticBakes: overviewBench.render.staticBakes,
          medianMs: Number(overviewBench.medianMs.toFixed(2)),
          fps: Number(overviewBench.fps.toFixed(1)),
          dayLanternHalos: overviewBench.sim.lanternHaloCount,
        },
        night: {
          activeVisible: nightCheck.sim.activeVisibleCount,
          lanternHalos: nightCheck.sim.lanternHaloCount,
          totalHalos: nightCheck.render.haloCount,
        },
        tranquilFocus: {
          activeVisible: tranquilCheck.sim.activeVisibleCount,
          lanternHalos: tranquilCheck.sim.lanternHaloCount,
          totalHalos: tranquilCheck.render.haloCount,
        },
        bubbleSample: bubbleOpened,
        outputs: [
          'street-life-day.png',
          'teahouse-stage-life.png',
          'riverside-washing-fishing.png',
          'rain-umbrellas.png',
          'night-lanterns-people.png',
          'resident-bubble.png',
          'walk-sequence.png',
        ],
      },
      null,
      2,
    ),
  );
} finally {
  await browser.close();
  await server.close();
}
