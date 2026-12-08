/* global window */
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import process from 'node:process';
import { chromium } from 'playwright';
import { preview } from 'vite';

const ROOT_DIR = process.cwd();
const OUT_DIR = path.join(ROOT_DIR, '.context', 'step25-shots');
const PORT = 4195;
const BASE_URL = `http://localhost:${PORT}`;
const SYSTEM_CHROME =
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';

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

async function waitForReady(page) {
  await page.waitForFunction(() => globalThis.__JIANGNAN_READY__ === true, {
    timeout: 20000,
  });
  await page.evaluate(
    () =>
      new Promise((resolve) =>
        globalThis.requestAnimationFrame(() =>
          globalThis.requestAnimationFrame(() =>
            globalThis.requestAnimationFrame(resolve),
          ),
        ),
      ),
  );
}

const SHOTS = [
  {
    file: 'season-spring-overview.png',
    query: '?cam=overview&season=spring',
    expectedSeason: 'spring',
  },
  {
    file: 'season-summer-overview.png',
    query: '?cam=overview&season=summer',
    expectedSeason: 'summer',
  },
  {
    file: 'season-autumn-overview.png',
    query: '?cam=overview&season=autumn',
    expectedSeason: 'autumn',
  },
  {
    file: 'season-winter-overview.png',
    query: '?cam=overview&season=winter',
    expectedSeason: 'winter',
  },
  {
    file: 'season-autumn-bridge.png',
    query: '?cam=bridge&season=autumn',
    expectedSeason: 'autumn',
  },
  {
    file: 'season-winter-bridge-night.png',
    query: '?cam=bridge&time=night&season=winter',
    expectedSeason: 'winter',
  },
];

await mkdir(OUT_DIR, { recursive: true });

const previewServer = await preview({
  root: ROOT_DIR,
  preview: { port: PORT, strictPort: true, host: '127.0.0.1' },
});

const browser = await launchBrowser();

try {
  const report = {};
  for (const shot of SHOTS) {
    const context = await browser.newContext({
      viewport: { width: 1440, height: 900 },
      deviceScaleFactor: 1,
    });
    const page = await context.newPage();
    const pageErrors = [];
    page.on('pageerror', (err) => pageErrors.push(String(err)));

    await page.goto(`${BASE_URL}/${shot.query}`, {
      waitUntil: 'domcontentloaded',
    });
    await waitForReady(page);
    await page.waitForTimeout(350);

    const metrics = await page.evaluate(() => ({
      season: globalThis.__JIANGNAN_DEBUG__.getSeason(),
      render: globalThis.__JIANGNAN_DEBUG__.getRenderingStats(),
      sceneryPersistAllowed:
        globalThis.__JIANGNAN_DEBUG__.getSceneryStats().persistAllowed,
      localStorageLength: window.localStorage.length,
    }));

    assert.equal(pageErrors.length, 0, `${shot.file} pageErrors: ${pageErrors.join('; ')}`);
    assert.equal(metrics.season, shot.expectedSeason, `${shot.file} season mismatch`);
    assert.equal(metrics.sceneryPersistAllowed, false, `${shot.file} must block scenery persist`);
    assert.equal(metrics.localStorageLength, 0, `${shot.file} must not write localStorage`);
    assert.equal(metrics.render.staticBakes, 1, `${shot.file} must keep staticBakes === 1`);

    await page.screenshot({ path: path.join(OUT_DIR, shot.file) });
    report[shot.file] = {
      season: metrics.season,
      drawCalls: metrics.render.drawCalls,
      staticBakes: metrics.render.staticBakes,
      geometries: metrics.render.geometries,
      textures: metrics.render.textures,
      haloCount: metrics.render.haloCount,
      localStorageLength: metrics.localStorageLength,
    };

    await context.close();
  }

  // Also verify in-session season switching causes 0 extra staticBakes
  const switchCtx = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    deviceScaleFactor: 1,
  });
  const switchPage = await switchCtx.newPage();
  await switchPage.goto(`${BASE_URL}/?cam=overview&season=spring`, {
    waitUntil: 'domcontentloaded',
  });
  await waitForReady(switchPage);
  const switchStats = await switchPage.evaluate(() => {
    const out = {};
    for (const s of ['spring', 'summer', 'autumn', 'winter']) {
      globalThis.__JIANGNAN_DEBUG__.setSeason(s);
      const r = globalThis.__JIANGNAN_DEBUG__.getRenderingStats();
      out[s] = { drawCalls: r.drawCalls, staticBakes: r.staticBakes };
    }
    return {
      out,
      localStorageLength: window.localStorage.length,
    };
  });
  for (const s of ['spring', 'summer', 'autumn', 'winter']) {
    assert.equal(
      switchStats.out[s].staticBakes,
      1,
      `in-session switch to ${s} must not trigger extra staticBakes`,
    );
  }
  assert.equal(switchStats.localStorageLength, 0, 'in-session season switch must not write localStorage');
  await switchCtx.close();

  await writeFile(
    path.join(OUT_DIR, 'metrics.json'),
    JSON.stringify({ shots: report, inSessionSwitch: switchStats.out }, null, 2),
    'utf8',
  );
  console.log('Step 25 shots & metrics:', JSON.stringify({ shots: report, inSessionSwitch: switchStats.out }, null, 2));
} finally {
  await browser.close();
  previewServer.httpServer.close();
}
