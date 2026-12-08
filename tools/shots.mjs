import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import process from 'node:process';
import { chromium } from 'playwright';
import { createServer } from 'vite';

const ROOT_DIR = process.cwd();
const OUTPUT_DIR = path.join(ROOT_DIR, '.context', 'step9-shots');
const PORT = 4180;
const BASE_URL = `http://localhost:${PORT}`;
const STORAGE_KEY = 'jiangnan-ink:world:v1';

async function launchBrowser() {
  const angle = process.platform === 'darwin' ? 'metal' : 'swiftshader';
  const primaryArgs = [
    '--ignore-gpu-blocklist',
    '--enable-gpu',
    `--use-angle=${angle}`,
    '--enable-unsafe-swiftshader',
  ];
  try {
    return await chromium.launch({
      headless: true,
      args: primaryArgs,
    });
  } catch (err) {
    console.warn(
      'Standard Chromium launch failed, retrying with single-process SwiftShader WebGL fallback:',
      err instanceof Error ? err.message : String(err),
    );
    return await chromium.launch({
      headless: true,
      args: [
        '--single-process',
        '--use-gl=angle',
        '--use-angle=swiftshader-webgl',
        '--enable-unsafe-swiftshader',
        '--ignore-gpu-blocklist',
      ],
    });
  }
}

async function waitForSceneReady(page) {
  await page.waitForFunction(() => globalThis.__JIANGNAN_READY__ === true, {
    timeout: 15000,
  });
  await page.evaluate(
    () =>
      new Promise((resolve) =>
        globalThis.requestAnimationFrame(() =>
          globalThis.requestAnimationFrame(resolve),
        ),
      ),
  );
}

async function waitFrames(page, count = 4) {
  await page.evaluate(
    (n) =>
      new Promise((resolve) => {
        let left = n;
        const step = () => {
          left -= 1;
          if (left <= 0) {
            resolve();
          } else {
            globalThis.requestAnimationFrame(step);
          }
        };
        globalThis.requestAnimationFrame(step);
      }),
    count,
  );
}

async function main() {
  await mkdir(OUTPUT_DIR, { recursive: true });

  const server = await createServer({
    root: ROOT_DIR,
    logLevel: 'warn',
    server: {
      host: 'localhost',
      port: PORT,
      strictPort: true,
    },
  });
  await server.listen();

  let browser;
  try {
    browser = await launchBrowser();

    const pageErrors = [];
    const context = await browser.newContext({
      viewport: { width: 1440, height: 900 },
      deviceScaleFactor: 1,
    });
    const page = await context.newPage();

    page.on('pageerror', (err) => {
      console.error('[pageerror]', err.message);
      pageErrors.push(err.message);
    });
    page.on('console', (msg) => {
      if (msg.type() === 'error' || msg.type() === 'warning') {
        console.warn(`[console.${msg.type()}]`, msg.text());
      }
      if (msg.type() === 'error') {
        pageErrors.push(msg.text());
      }
    });

    // =========================================================================
    // Shot 1: Default water town regression check (bridge view, day)
    // =========================================================================
    await page.goto(`${BASE_URL}/?town=default&cam=bridge&time=day&weather=clear`, {
      waitUntil: 'domcontentloaded',
    });
    await waitForSceneReady(page);

    const defaultStats = await page.evaluate(() =>
      globalThis.__JIANGNAN_DEBUG__?.getTownStats(),
    );
    console.log('Default town stats:', JSON.stringify(defaultStats));
    if (
      !defaultStats ||
      defaultStats.houseCount !== 16 ||
      defaultStats.wallCount !== 10 ||
      defaultStats.bridgeCount !== 1 ||
      defaultStats.pagodaCount !== 1 ||
      defaultStats.awningRouteCount !== 2 ||
      !defaultStats.hasPaintedBoatRoute
    ) {
      throw new Error(
        `Default town regression mismatch: ${JSON.stringify(defaultStats)}`,
      );
    }

    const regressionPath = path.join(OUTPUT_DIR, 'default-regression-day.png');
    await page.screenshot({ path: regressionPath });
    console.log(`Captured ${regressionPath}`);

    // =========================================================================
    // Shot 2: Merged 3-cell longhouse close-up (single ridge, end horse-head walls, auto corner wall)
    // =========================================================================
    await page.goto(`${BASE_URL}/?town=empty&build=1&time=day&weather=clear`, {
      waitUntil: 'domcontentloaded',
    });
    await waitForSceneReady(page);

    const mergeResult = await page.evaluate(() => {
      const dbg = globalThis.__JIANGNAN_DEBUG__;
      if (!dbg) return null;
      // Place 3 adjacent same-facing houses on east bank terrace (col 11, rows 9..11) facing W
      dbg.setBuildTool({ brush: 'house', facing: 'W' });
      const ok1 = dbg.applyCell(11, 9);
      const ok2 = dbg.applyCell(11, 10);
      const ok3 = dbg.applyCell(11, 11);
      // Place a waterside willow nearby for Jiangnan framing
      dbg.setBuildTool({ brush: 'foliage', foliageVariant: 'willow', facing: 'W' });
      dbg.applyCell(10, 12);
      return { ok1, ok2, ok3, stats: dbg.getTownStats() };
    });
    console.log('Longhouse merge result:', JSON.stringify(mergeResult));
    if (
      !mergeResult?.ok1 ||
      !mergeResult.ok2 ||
      !mergeResult.ok3 ||
      mergeResult.stats.houseCount !== 1 ||
      mergeResult.stats.mergedLonghouseCount !== 1
    ) {
      throw new Error(
        `Longhouse merge verification failed: ${JSON.stringify(mergeResult)}`,
      );
    }

    await page.waitForTimeout(480);
    await page.evaluate(() => {
      // Frame the 3-cell merged longhouse cleanly from across the canal
      globalThis.__JIANGNAN_DEBUG__?.setCameraView([-5.5, 8.8, 12.5], [14.5, 3.6, 0.0], 42);
    });
    await waitFrames(page, 4);

    const longhousePath = path.join(OUTPUT_DIR, 'longhouse-merge-closeup.png');
    await page.screenshot({ path: longhousePath });
    console.log(`Captured ${longhousePath}`);

    // =========================================================================
    // Shot 3: Isolated islet + house brush -> auto 7-story octagonal pagoda
    //         + second house on same islet blocked by canApply + storage reload check
    // =========================================================================
    await page.goto(`${BASE_URL}/?build=1&time=day&weather=clear`, {
      waitUntil: 'domcontentloaded',
    });
    await page.evaluate((key) => globalThis.localStorage.removeItem(key), STORAGE_KEY);
    await page.goto(`${BASE_URL}/?town=empty&build=1&time=day&weather=clear`, {
      waitUntil: 'domcontentloaded',
    });
    await waitForSceneReady(page);

    // Also test real persistence (non-?town URL) for house-on-islet storage reload
    await page.goto(`${BASE_URL}/?build=1&time=day&weather=clear`, {
      waitUntil: 'domcontentloaded',
    });
    await waitForSceneReady(page);

    const isletResult = await page.evaluate(() => {
      const dbg = globalThis.__JIANGNAN_DEBUG__;
      if (!dbg) return null;

      // Sculpt a new isolated 2-cell river islet in the north-west open water (col 5..6, row 2)
      dbg.setBuildTool({ brush: 'terrain', terrainVariant: 'islet' });
      const iso1 = dbg.applyCell(5, 2);
      const iso2 = dbg.applyCell(6, 2);

      // Hover with 'house' brush: should be valid and auto-show pagoda silhouette
      dbg.setBuildTool({ brush: 'house', facing: 'S' });
      const firstHover = dbg.previewCell(5, 2);
      const placedPagoda = dbg.applyCell(5, 2);

      // Hover second cell on the SAME connected islet: must be blocked with cinnabar warning
      const secondHover = dbg.previewCell(6, 2);
      const blockedSecond = dbg.applyCell(6, 2);

      return {
        iso1,
        iso2,
        firstHover,
        placedPagoda,
        secondHover,
        blockedSecond,
        stats: dbg.getTownStats(),
      };
    });
    console.log('Islet auto-pagoda result:', JSON.stringify(isletResult));
    if (
      !isletResult?.iso1 ||
      !isletResult.iso2 ||
      !isletResult.firstHover?.valid ||
      !isletResult.placedPagoda ||
      isletResult.secondHover?.valid !== false ||
      isletResult.secondHover?.reason !== '同座水洲仅宜立一座主塔' ||
      isletResult.blockedSecond !== false ||
      isletResult.stats.pagodaCount !== 2 ||
      isletResult.stats.pagodaFromHouseCount !== 1
    ) {
      throw new Error(
        `Islet auto-pagoda verification failed: ${JSON.stringify(isletResult)}`,
      );
    }

    // Verify localStorage reload preserves the house-on-islet pagoda cleanly with zero schema error
    await page.reload({ waitUntil: 'domcontentloaded' });
    await waitForSceneReady(page);
    const reloadedStats = await page.evaluate(() =>
      globalThis.__JIANGNAN_DEBUG__?.getTownStats(),
    );
    console.log('Reloaded islet-pagoda stats:', JSON.stringify(reloadedStats));
    if (
      !reloadedStats ||
      reloadedStats.source !== 'storage' ||
      reloadedStats.recoveredFromError ||
      reloadedStats.pagodaCount !== 2 ||
      reloadedStats.pagodaFromHouseCount !== 1
    ) {
      throw new Error(
        `Storage reload failed for house-on-islet: ${JSON.stringify(reloadedStats)}`,
      );
    }

    await page.evaluate(() => {
      // Frame the newly sculpted NW islet and its full 7-story octagonal pagoda + golden spire
      // (cell 5,2 is at x = -21, z = -48)
      globalThis.__JIANGNAN_DEBUG__?.setCameraView([-1.0, 17.0, -14.0], [-21.0, 10.5, -48.0], 46);
    });
    await waitFrames(page, 4);

    const isletPath = path.join(OUTPUT_DIR, 'islet-auto-pagoda.png');
    await page.screenshot({ path: isletPath });
    console.log(`Captured ${isletPath}`);

    // =========================================================================
    // Shot 4: Custom dug east branch canal + centered 1-cell NS arch bridge
    //         + centered 2-cell EW arch bridge + dynamic watercraft route overview
    // =========================================================================
    await page.evaluate((key) => globalThis.localStorage.removeItem(key), STORAGE_KEY);
    await page.goto(`${BASE_URL}/?town=empty&build=1&time=day&weather=clear`, {
      waitUntil: 'domcontentloaded',
    });
    await waitForSceneReady(page);

    const branchResult = await page.evaluate(() => {
      const dbg = globalThis.__JIANGNAN_DEBUG__;
      if (!dbg) return null;

      // Dig a 1-cell-wide east branch canal across east bank: cols 10..13 at row 12
      dbg.setBuildTool({ brush: 'terrain', terrainVariant: 'water' });
      dbg.applyCell(10, 12);
      dbg.applyCell(11, 12);
      dbg.applyCell(12, 12);
      dbg.applyCell(13, 12);

      // Place a 2-cell EW bridge on main canal at (8, 10) -> auto-centers across cols 8..9!
      dbg.setBuildTool({ brush: 'bridge', facing: 'E' });
      const mainBridge = dbg.applyCell(8, 10);

      // Place a 1-cell NS bridge across the newly dug east branch at (11, 12) -> auto-rotates N-S & centers!
      dbg.setBuildTool({ brush: 'bridge', facing: 'E' });
      const branchBridge = dbg.applyCell(11, 12);

      // Add a merged 2-cell longhouse overlooking the branch canal (cols 10..11, row 10 facing S)
      dbg.setBuildTool({ brush: 'house', facing: 'S' });
      dbg.applyCell(10, 10);
      dbg.applyCell(11, 10);

      // Add a merged 2-cell longhouse on the west bank (col 6, rows 11..12 facing E)
      dbg.setBuildTool({ brush: 'house', facing: 'E' });
      dbg.applyCell(6, 11);
      dbg.applyCell(6, 12);

      // Add a couple of willows
      dbg.setBuildTool({ brush: 'foliage', foliageVariant: 'willow', facing: 'W' });
      dbg.applyCell(10, 13);
      dbg.applyCell(7, 13);

      return {
        mainBridge,
        branchBridge,
        stats: dbg.getTownStats(),
      };
    });
    console.log('Branch canal & bridge result:', JSON.stringify(branchResult));
    if (
      !branchResult?.mainBridge ||
      !branchResult.branchBridge ||
      branchResult.stats.bridgeCount !== 2 ||
      branchResult.stats.awningRouteCount < 2 ||
      branchResult.stats.mergedLonghouseCount !== 2 ||
      branchResult.stats.stairCount < 2
    ) {
      throw new Error(
        `Branch canal verification failed: ${JSON.stringify(branchResult)}`,
      );
    }

    await page.waitForTimeout(480);
    await page.evaluate(() => {
      // Overhead view showing main canal, centered 2-cell bridge, east dug branch,
      // centered 1-cell N-S bridge, auto stairs, merged longhouses, and dynamic boats!
      globalThis.__JIANGNAN_DEBUG__?.setCameraView([24.0, 34.0, 38.0], [6.0, 1.0, 6.0], 46);
    });
    await waitFrames(page, 6);

    const branchPath = path.join(OUTPUT_DIR, 'branch-canal-bridge-boats.png');
    await page.screenshot({ path: branchPath });
    console.log(`Captured ${branchPath}`);

    await context.close();

    if (pageErrors.length > 0) {
      throw new Error(
        `Console/page errors during screenshot capture:\n${pageErrors.join('\n')}`,
      );
    }
  } finally {
    if (browser) {
      await browser.close();
    }
    await server.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
