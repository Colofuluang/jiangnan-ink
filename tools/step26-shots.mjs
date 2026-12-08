/* global window, document */
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import process from 'node:process';
import { chromium } from 'playwright';
import { preview } from 'vite';

const ROOT_DIR = process.cwd();
const OUT_DIR = path.join(ROOT_DIR, '.context', 'step26-shots');
const PORT = 4196;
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

await mkdir(OUT_DIR, { recursive: true });

const previewServer = await preview({
  root: ROOT_DIR,
  preview: { port: PORT, strictPort: true, host: '127.0.0.1' },
});

const browser = await launchBrowser();

try {
  const report = {};

  // Helper for standard 1440x900 shots
  const captureDesktopShot = async (file, query, verifyFn) => {
    const context = await browser.newContext({
      viewport: { width: 1440, height: 900 },
      deviceScaleFactor: 1,
    });
    const page = await context.newPage();
    const pageErrors = [];
    page.on('pageerror', (err) => pageErrors.push(String(err)));

    await page.goto(`${BASE_URL}/${query}`, { waitUntil: 'domcontentloaded' });
    await waitForReady(page);
    await page.waitForTimeout(550);

    const metrics = await page.evaluate(() => ({
      season: globalThis.__JIANGNAN_DEBUG__.getSeason(),
      festival: globalThis.__JIANGNAN_DEBUG__.getFestival(),
      particles: globalThis.__JIANGNAN_DEBUG__.getSeasonalParticlesStats(),
      festivalStats: globalThis.__JIANGNAN_DEBUG__.getFestivalStats(),
      render: globalThis.__JIANGNAN_DEBUG__.getRenderingStats(),
      sceneryPersistAllowed:
        globalThis.__JIANGNAN_DEBUG__.getSceneryStats().persistAllowed,
      localStorageLength: window.localStorage.length,
    }));

    assert.equal(pageErrors.length, 0, `${file} pageErrors: ${pageErrors.join('; ')}`);
    assert.equal(metrics.render.staticBakes, 1, `${file} must keep staticBakes === 1`);
    assert.equal(metrics.sceneryPersistAllowed, false, `${file} must block scenery persist`);
    assert.equal(metrics.localStorageLength, 0, `${file} must not write localStorage`);

    if (verifyFn) {
      await verifyFn(page, metrics);
    }

    await page.screenshot({ path: path.join(OUT_DIR, file) });
    report[file] = {
      season: metrics.season,
      festival: metrics.festival,
      particles: metrics.particles,
      festivalStats: metrics.festivalStats,
      drawCalls: metrics.render.drawCalls,
      staticBakes: metrics.render.staticBakes,
      haloCount: metrics.render.haloCount,
      localStorageLength: metrics.localStorageLength,
    };

    await context.close();
  };

  // 1. Autumn falling leaves
  await captureDesktopShot(
    'autumn-leaves-fall.png',
    '?cam=bridge&season=autumn&festival=none',
    (_page, m) => {
      assert.equal(m.season, 'autumn');
      assert.equal(m.festival, 'none');
      assert.equal(m.particles.activeKind, 'leaves');
      assert.equal(m.particles.visible, true);
    },
  );

  // 2. Winter falling snow
  await captureDesktopShot(
    'winter-snow-fall.png',
    '?cam=bridge&season=winter&festival=none',
    (_page, m) => {
      assert.equal(m.season, 'winter');
      assert.equal(m.festival, 'none');
      assert.equal(m.particles.activeKind, 'snow');
      assert.equal(m.particles.visible, true);
    },
  );

  // 3. Lantern Festival night
  await captureDesktopShot(
    'festival-lantern-night.png',
    '?cam=bridge&time=night&festival=lantern',
    (_page, m) => {
      assert.equal(m.festival, 'lantern');
      assert.equal(m.festivalStats.lanternWarmBoost, true);
      assert.equal(m.festivalStats.moonVisible, false);
      assert.equal(m.festivalStats.dragonBoatVisible, false);
    },
  );

  // 4. Dragon Boat Festival day (framed over open south canal showing dragon boat, painted boat & arch bridge)
  await captureDesktopShot(
    'festival-dragonboat-day.png',
    '?cam=bridge&season=summer&festival=dragonboat',
    async (page, m) => {
      assert.equal(m.season, 'summer');
      assert.equal(m.festival, 'dragonboat');
      assert.equal(m.festivalStats.dragonBoatVisible, true);
      assert.equal(m.festivalStats.moonVisible, false);
      await page.evaluate(() => {
        globalThis.__JIANGNAN_DEBUG__.setCameraView(
          [-3.4, 5.4, 27.6],
          [-1.1, 1.0, 15.2],
          38,
        );
      });
      await page.waitForTimeout(220);
    },
  );

  // 5. Mid-Autumn Festival night (moon + reflection)
  await captureDesktopShot(
    'festival-midautumn-night.png',
    '?cam=bridge&time=night&season=autumn&festival=midautumn',
    (_page, m) => {
      assert.equal(m.festival, 'midautumn');
      assert.equal(m.festivalStats.moonVisible, true);
      assert.equal(m.festivalStats.moonReflectionVisible, true);
    },
  );

  // Extra runtime guards:
  // (a) Mid-Autumn moon MUST be hidden during daytime
  // (b) Tranquil focus state (?focusProgress=0.05) MUST hide seasonal particles & dragon boat
  // (c) Empty / no-open-water town MUST gracefully hide dragon boat
  {
    const guardCtx = await browser.newContext({
      viewport: { width: 1280, height: 720 },
      deviceScaleFactor: 1,
    });
    const guardPage = await guardCtx.newPage();

    await guardPage.goto(`${BASE_URL}/?cam=bridge&time=day&festival=midautumn`, {
      waitUntil: 'domcontentloaded',
    });
    await waitForReady(guardPage);
    const dayMoon = await guardPage.evaluate(() =>
      globalThis.__JIANGNAN_DEBUG__.getFestivalStats(),
    );
    assert.equal(dayMoon.moonVisible, false, 'Mid-Autumn moon must be hidden in daytime');
    assert.equal(dayMoon.moonReflectionVisible, false, 'Mid-Autumn moon reflection must be hidden in daytime');

    await guardPage.goto(`${BASE_URL}/?cam=bridge&season=winter&festival=dragonboat&focusProgress=0.05`, {
      waitUntil: 'domcontentloaded',
    });
    await waitForReady(guardPage);
    const tranquilStats = await guardPage.evaluate(() => ({
      particles: globalThis.__JIANGNAN_DEBUG__.getSeasonalParticlesStats(),
      festival: globalThis.__JIANGNAN_DEBUG__.getFestivalStats(),
      render: globalThis.__JIANGNAN_DEBUG__.getRenderingStats(),
    }));
    assert.equal(tranquilStats.particles.visible, false, 'Winter snow must hide in tranquil focus state');
    assert.equal(tranquilStats.festival.dragonBoatVisible, false, 'Dragon boat must hide in tranquil focus state');
    assert.equal(tranquilStats.render.staticBakes, 1, 'Focus tranquil state must keep staticBakes === 1');

    await guardPage.goto(`${BASE_URL}/?town=empty&festival=dragonboat`, {
      waitUntil: 'domcontentloaded',
    });
    await waitForReady(guardPage);
    // Fill the central canal with land so no wide bridge-free open water remains
    const narrowTownDragon = await guardPage.evaluate(() => {
      globalThis.__JIANGNAN_DEBUG__.setBuildTool({
        brush: 'terrain',
        terrainVariant: 'stoneBank',
      });
      const fillCells = [];
      for (let r = 0; r < 32; r += 1) {
        for (let c = 14; c <= 17; c += 1) {
          fillCells.push({ col: c, row: r });
        }
      }
      globalThis.__JIANGNAN_DEBUG__.paintStroke(fillCells);
      return {
        hasPaintedBoatRoute: globalThis.__JIANGNAN_DEBUG__.getTownStats().hasPaintedBoatRoute,
        festival: globalThis.__JIANGNAN_DEBUG__.getFestivalStats(),
        localStorageLength: window.localStorage.length,
      };
    });
    assert.equal(narrowTownDragon.hasPaintedBoatRoute, false, 'filled-canal custom town should have no wide open water');
    assert.equal(narrowTownDragon.festival.dragonBoatVisible, false, 'custom town with no open canal corridor must gracefully hide dragon boat');
    assert.equal(narrowTownDragon.localStorageLength, 0, 'custom town + ?festival= must not write localStorage');

    await guardCtx.close();
  }

  // 6. Mobile 390x844 with bottom season switcher (zero overlap, zero horizontal overflow)
  {
    const mobileCtx = await browser.newContext({
      viewport: { width: 390, height: 844 },
      deviceScaleFactor: 2,
    });
    const mobilePage = await mobileCtx.newPage();
    const mobileErrors = [];
    mobilePage.on('pageerror', (err) => mobileErrors.push(String(err)));

    await mobilePage.goto(`${BASE_URL}/?cam=overview&season=autumn&festival=none`, {
      waitUntil: 'domcontentloaded',
    });
    await waitForReady(mobilePage);
    await mobilePage.waitForTimeout(350);

    // Click '冬' in the bottom control bar to verify real UI interaction
    await mobilePage.locator('.ink-btn-season[data-season="winter"]').click();
    await mobilePage.waitForTimeout(350);

    const mobileCheck = await mobilePage.evaluate(() => {
      const bar = document.querySelector('.ink-control-bar');
      const focusBar = document.querySelector('.ink-focus-bar');
      const barRect = bar ? bar.getBoundingClientRect() : null;
      const focusRect = focusBar ? focusBar.getBoundingClientRect() : null;
      return {
        season: globalThis.__JIANGNAN_DEBUG__.getSeason(),
        particles: globalThis.__JIANGNAN_DEBUG__.getSeasonalParticlesStats(),
        render: globalThis.__JIANGNAN_DEBUG__.getRenderingStats(),
        localStorageLength: window.localStorage.length,
        overflowX: document.documentElement.scrollWidth > window.innerWidth,
        scrollWidth: document.documentElement.scrollWidth,
        innerWidth: window.innerWidth,
        barRect: barRect
          ? {
              left: barRect.left,
              right: barRect.right,
              top: barRect.top,
              bottom: barRect.bottom,
              height: barRect.height,
            }
          : null,
        focusBottom: focusRect ? focusRect.bottom : 0,
      };
    });

    assert.equal(mobileErrors.length, 0, `mobile pageErrors: ${mobileErrors.join('; ')}`);
    assert.equal(mobileCheck.season, 'winter', 'clicking 冬 button must switch to winter');
    assert.equal(mobileCheck.particles.activeKind, 'snow', 'switching to winter must activate snow particles');
    assert.equal(mobileCheck.overflowX, false, '390x844 must have zero horizontal overflow');
    assert.ok(mobileCheck.barRect && mobileCheck.barRect.left >= 0 && mobileCheck.barRect.right <= 390.5, 'bottom control bar must fit within 390px');
    assert.ok(mobileCheck.barRect.top > mobileCheck.focusBottom + 200, 'control bar must leave ample clear canvas below focus bar');
    assert.equal(mobileCheck.render.staticBakes, 1, 'UI season switch must keep staticBakes === 1');
    assert.equal(mobileCheck.localStorageLength, 0, 'mobile debug session must not write localStorage');

    await mobilePage.screenshot({
      path: path.join(OUT_DIR, 'mobile-390x844-season.png'),
    });
    report['mobile-390x844-season.png'] = mobileCheck;
    await mobileCtx.close();
  }

  // 7. Exported 1600x1000 winter snow postcard PNG
  {
    const postCtx = await browser.newContext({
      viewport: { width: 1440, height: 900 },
      deviceScaleFactor: 1,
    });
    const postPage = await postCtx.newPage();
    const postErrors = [];
    postPage.on('pageerror', (err) => postErrors.push(String(err)));

    await postPage.goto(`${BASE_URL}/?cam=bridge&season=winter&festival=none`, {
      waitUntil: 'domcontentloaded',
    });
    await waitForReady(postPage);
    await postPage.waitForTimeout(450);

    await postPage.locator('.ink-btn-postcard').click();
    await postPage.waitForFunction(() => {
      const img = document.querySelector('.ink-postcard-preview');
      return Boolean(
        img &&
          img.getAttribute('src')?.startsWith('blob:') &&
          img.complete &&
          img.naturalWidth === 1600 &&
          img.naturalHeight === 1000,
      );
    });

    const pngBase64 = await postPage.evaluate(async () => {
      const img = document.querySelector('.ink-postcard-preview');
      const src = img?.getAttribute('src');
      if (!src) return null;
      const resp = await globalThis.fetch(src);
      const buf = await resp.arrayBuffer();
      const bytes = new Uint8Array(buf);
      let bin = '';
      for (let i = 0; i < bytes.length; i += 1) {
        bin += String.fromCharCode(bytes[i]);
      }
      return globalThis.btoa(bin);
    });
    assert.ok(pngBase64 && pngBase64.length > 10000, 'exported 1600x1000 winter postcard PNG must be valid');
    assert.equal(postErrors.length, 0, `postcard pageErrors: ${postErrors.join('; ')}`);

    await writeFile(
      path.join(OUT_DIR, 'postcard-winter-snow.png'),
      Buffer.from(pngBase64, 'base64'),
    );

    const postMetrics = await postPage.evaluate(() => ({
      season: globalThis.__JIANGNAN_DEBUG__.getSeason(),
      festival: globalThis.__JIANGNAN_DEBUG__.getFestival(),
      render: globalThis.__JIANGNAN_DEBUG__.getRenderingStats(),
      localStorageLength: window.localStorage.length,
    }));
    assert.equal(postMetrics.render.staticBakes, 1);
    assert.equal(postMetrics.localStorageLength, 0);
    report['postcard-winter-snow.png'] = postMetrics;
    await postCtx.close();
  }

  await writeFile(
    path.join(OUT_DIR, 'metrics.json'),
    JSON.stringify(report, null, 2),
    'utf8',
  );
  console.log('Step 26 shots & metrics:', JSON.stringify(report, null, 2));
} finally {
  await browser.close();
  previewServer.httpServer.close();
}
