import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { mkdir } from 'node:fs/promises';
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

const outDir = path.resolve(process.cwd(), '.context/step20-shots');
await mkdir(outDir, { recursive: true });

const server = await createServer({
  root: process.cwd(),
  logLevel: 'silent',
  server: { host: '127.0.0.1', port: 4189, strictPort: false },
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

  // 1. Lineup close-up: ?town=showcase&people=static&time=day (must not write localStorage)
  await page.goto(`${baseUrl}/?town=showcase&people=static&time=day`, { waitUntil: 'domcontentloaded' });
  await waitForSceneReady(page);
  const showcaseCheck = await page.evaluate(() => ({
    storageLen: globalThis.localStorage.length,
    people: globalThis.__JIANGNAN_DEBUG__?.getPeopleStats() ?? null,
    render: globalThis.__JIANGNAN_DEBUG__?.getRenderingStats() ?? null,
  }));
  assert.equal(showcaseCheck.storageLen, 0, '?town=showcase&people=static must not write localStorage');
  assert.ok(showcaseCheck.people && showcaseCheck.people.residentCount >= 7);
  await page.evaluate(() => {
    // Lineup is at (col 15, row 16) -> x=-3.0, z=-6.8; paifang is at row 17 (z=0.0).
    // Camera at z=-1.4 sits cleanly between lineup and paifang for an unobstructed 6+1 close-up.
    globalThis.__JIANGNAN_DEBUG__?.setCameraView([-3.0, 2.55, -1.3], [-3.0, 2.22, -6.8], 46);
  });
  await waitFrames(page, 4);
  await page.screenshot({ path: path.join(outDir, 'people-lineup-close.png') });

  // 2. Default town with static people (day): street, arch bridge, waterside stairs, teahouse & boatman
  await page.goto(`${baseUrl}/?town=default&people=static&cam=bridge&time=day`, { waitUntil: 'domcontentloaded' });
  await waitForSceneReady(page);
  const townDayCheck = await page.evaluate(() => ({
    storageLen: globalThis.localStorage.length,
    people: globalThis.__JIANGNAN_DEBUG__?.getPeopleStats() ?? null,
    render: globalThis.__JIANGNAN_DEBUG__?.getRenderingStats() ?? null,
  }));
  assert.equal(townDayCheck.storageLen, 0, '?people=static must not write localStorage');
  assert.equal(townDayCheck.render?.staticBakes, 1, 'static people must not trigger extra heightmap bakes');
  await page.evaluate(() => {
    // Unobstructed canal golden-axis vantage showing bridge, both banks, stairs, teahouse, houses & awning boat
    globalThis.__JIANGNAN_DEBUG__?.setCameraView([0.6, 8.2, 23.0], [0.2, 2.3, -2.5], 40);
  });
  await waitFrames(page, 4);
  await page.screenshot({ path: path.join(outDir, 'people-in-town-day.png') });

  // 3. Night whole-page grade with static people & warm handheld lanterns
  await page.goto(`${baseUrl}/?town=default&people=static&cam=bridge&time=night&lanterns=6`, {
    waitUntil: 'domcontentloaded',
  });
  await waitForSceneReady(page);
  await page.evaluate(() => {
    globalThis.__JIANGNAN_DEBUG__?.setCameraView([0.6, 8.2, 23.0], [0.2, 2.3, -2.5], 40);
  });
  await waitFrames(page, 4);
  await page.screenshot({ path: path.join(outDir, 'people-night.png') });

  // 4. Exact 0 vs 120 residents draw-call & staticBakes benchmark (default overview)
  await page.goto(`${baseUrl}/?town=default&cam=overview&time=day`, { waitUntil: 'domcontentloaded' });
  await waitForSceneReady(page);
  await waitFrames(page, 4);
  const bench0 = await page.evaluate(() => ({
    people: globalThis.__JIANGNAN_DEBUG__?.getPeopleStats() ?? null,
    render: globalThis.__JIANGNAN_DEBUG__?.getRenderingStats() ?? null,
  }));
  assert.equal(bench0.people, null, 'default mode without ?people=static must have zero people');

  const stats120 = await page.evaluate(() => globalThis.__JIANGNAN_DEBUG__?.setStaticPeopleCount(120) ?? null);
  await waitFrames(page, 4);
  const bench120 = await page.evaluate(() => ({
    people: globalThis.__JIANGNAN_DEBUG__?.getPeopleStats() ?? null,
    render: globalThis.__JIANGNAN_DEBUG__?.getRenderingStats() ?? null,
  }));

  assert.ok(stats120 && stats120.residentCount === 120, 'benchmark must render 120 residents');
  assert.equal(
    bench120.render?.staticBakes,
    bench0.render?.staticBakes,
    'adding 120 residents must not trigger heightmap rebaking',
  );
  const drawCallDelta = (bench120.render?.drawCalls ?? 0) - (bench0.render?.drawCalls ?? 0);
  assert.ok(
    drawCallDelta >= 0 && drawCallDelta <= 22,
    `120 residents draw call delta must stay <= 22, got ${drawCallDelta}`,
  );
  assert.equal(consoleErrors.length, 0, `unexpected browser errors: ${consoleErrors.join(' | ')}`);

  console.log(
    JSON.stringify(
      {
        status: 'OK',
        outDir,
        showcaseLineupCount: showcaseCheck.people.residentCount,
        townDayStaticCount: townDayCheck.people.residentCount,
        benchmark: {
          callsWithoutPeople: bench0.render.drawCalls,
          callsWith120People: bench120.render.drawCalls,
          drawCallDelta,
          activePeopleBatches: bench120.people.activeBatches,
          totalPeopleBatches: bench120.people.totalBatches,
          staticBakesWithoutPeople: bench0.render.staticBakes,
          staticBakesWith120People: bench120.render.staticBakes,
        },
      },
      null,
      2,
    ),
  );
} finally {
  await browser.close();
  await server.close();
}
