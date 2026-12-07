import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import process from 'node:process';
import { chromium } from 'playwright';
import { createServer } from 'vite';

const ROOT_DIR = process.cwd();
const OUTPUT_DIR = path.join(ROOT_DIR, '.context', 'step8-shots');
const PORT = 4179;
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

    // Clear storage first to start from clean default town
    await page.goto(`${BASE_URL}/?build=1&time=day&weather=clear`, {
      waitUntil: 'domcontentloaded',
    });
    await page.evaluate((key) => globalThis.localStorage.removeItem(key), STORAGE_KEY);
    await page.reload({ waitUntil: 'domcontentloaded' });
    await waitForSceneReady(page);

    const initialStats = await page.evaluate(() =>
      globalThis.__JIANGNAN_DEBUG__?.getTownStats(),
    );
    const initialBuild = await page.evaluate(() =>
      globalThis.__JIANGNAN_DEBUG__?.getBuildState(),
    );
    console.log('Initial Step 8 stats:', JSON.stringify(initialStats));
    console.log('Initial Step 8 build state:', JSON.stringify(initialBuild));

    if (!initialBuild?.buildMode || initialBuild.canUndo || initialBuild.canRedo) {
      throw new Error(
        `Unexpected initial build state: ${JSON.stringify(initialBuild)}`,
      );
    }

    // 1. Build mode entry (?build=1) - Micro-overhead view + ink grid + 5-brush toolbar
    const buildModeDayPath = path.join(OUTPUT_DIR, 'build-mode-day.png');
    await page.screenshot({ path: buildModeDayPath });
    console.log(`Captured ${buildModeDayPath}`);

    // 2. Valid celadon-ink ghost preview (造屋 hovering empty east stoneBank cell col=10, row=12)
    const validHover = await page.evaluate(() => {
      globalThis.__JIANGNAN_DEBUG__?.setBuildTool({
        brush: 'house',
        facing: 'W',
      });
      return globalThis.__JIANGNAN_DEBUG__?.previewCell(10, 12);
    });
    if (!validHover || !validHover.valid) {
      throw new Error(`Expected valid hover at (10,12), got ${JSON.stringify(validHover)}`);
    }
    await waitFrames(page, 4);
    const ghostValidPath = path.join(OUTPUT_DIR, 'build-ghost-valid.png');
    await page.screenshot({ path: ghostValidPath });
    console.log(`Captured ${ghostValidPath}`);

    // 3. Invalid pale-cinnabar ghost preview + reason tooltip (造屋 hovering canal water cell col=8, row=12)
    const invalidHover = await page.evaluate(() =>
      globalThis.__JIANGNAN_DEBUG__?.previewCell(8, 12),
    );
    if (!invalidHover || invalidHover.valid || !invalidHover.reason) {
      throw new Error(
        `Expected invalid hover with reason at (8,12), got ${JSON.stringify(invalidHover)}`,
      );
    }
    await waitFrames(page, 4);
    const ghostInvalidPath = path.join(OUTPUT_DIR, 'build-ghost-invalid.png');
    await page.screenshot({ path: ghostInvalidPath });
    console.log(`Captured ${ghostInvalidPath}`);

    // 4. Modal-open guard check: opening 以诗造景 hides preview & blocks build hotkeys
    await page.click('.ink-btn-poem');
    await waitFrames(page, 3);
    await page.keyboard.press('Digit2');
    const buildDuringModal = await page.evaluate(() =>
      globalThis.__JIANGNAN_DEBUG__?.getBuildState(),
    );
    if (!buildDuringModal || buildDuringModal.brush !== 'house' || buildDuringModal.hovered !== null) {
      throw new Error(
        `Modal guard failed: ${JSON.stringify(buildDuringModal)}`,
      );
    }
    await page.keyboard.press('Escape');
    await waitFrames(page, 3);

    // 5. Place new house, bridge, peach tree, and lotus pond
    const placementResults = await page.evaluate(() => {
      const dbg = globalThis.__JIANGNAN_DEBUG__;
      if (!dbg) return null;

      // Place house at (10, 12) facing W
      dbg.setBuildTool({ brush: 'house', facing: 'W' });
      const placedHouse = dbg.applyCell(10, 12);

      // Place bridge at (8, 14) facing E (adjacent to west stoneBank 7,14)
      dbg.setBuildTool({ brush: 'bridge', facing: 'E' });
      const placedBridge = dbg.applyCell(8, 14);

      // Place peach tree at (10, 13)
      dbg.setBuildTool({ brush: 'foliage', foliageVariant: 'peach' });
      const placedPeach = dbg.applyCell(10, 13);

      // Place lotus pond at (9, 11)
      dbg.setBuildTool({ brush: 'foliage', foliageVariant: 'lotus' });
      const placedLotus = dbg.applyCell(9, 11);

      return { placedHouse, placedBridge, placedPeach, placedLotus };
    });
    console.log('Placement results:', JSON.stringify(placementResults));
    if (
      !placementResults?.placedHouse ||
      !placementResults.placedBridge ||
      !placementResults.placedPeach ||
      !placementResults.placedLotus
    ) {
      throw new Error(
        `One or more placements failed: ${JSON.stringify(placementResults)}`,
      );
    }

    // Wait 480ms so the elastic pop-in animation finishes cleanly
    await page.waitForTimeout(480);
    await waitFrames(page, 4);

    const afterPlaceStats = await page.evaluate(() =>
      globalThis.__JIANGNAN_DEBUG__?.getTownStats(),
    );
    console.log('Stats after placement:', JSON.stringify(afterPlaceStats));
    if (
      !initialStats ||
      !afterPlaceStats ||
      afterPlaceStats.houseCount !== initialStats.houseCount + 1 ||
      afterPlaceStats.bridgeCount !== initialStats.bridgeCount + 1 ||
      afterPlaceStats.peachCount !== initialStats.peachCount + 1 ||
      afterPlaceStats.lotusCount !== initialStats.lotusCount + 1
    ) {
      throw new Error(
        `Placement counts mismatch: before=${JSON.stringify(initialStats)} after=${JSON.stringify(afterPlaceStats)}`,
      );
    }

    // Capture finished placed result (with foliage sub-row visible!)
    const placedResultPath = path.join(OUTPUT_DIR, 'build-placed-result.png');
    await page.screenshot({ path: placedResultPath });
    console.log(`Captured ${placedResultPath}`);

    // 6. Verify Undo & Redo
    const undoOk = await page.evaluate(() => globalThis.__JIANGNAN_DEBUG__?.undo());
    const afterUndoStats = await page.evaluate(() =>
      globalThis.__JIANGNAN_DEBUG__?.getTownStats(),
    );
    const afterUndoState = await page.evaluate(() =>
      globalThis.__JIANGNAN_DEBUG__?.getBuildState(),
    );
    if (
      !undoOk ||
      !afterUndoStats ||
      afterUndoStats.lotusCount !== initialStats.lotusCount ||
      !afterUndoState?.canRedo
    ) {
      throw new Error(
        `Undo verification failed: stats=${JSON.stringify(afterUndoStats)} state=${JSON.stringify(afterUndoState)}`,
      );
    }

    const redoOk = await page.evaluate(() => globalThis.__JIANGNAN_DEBUG__?.redo());
    const afterRedoStats = await page.evaluate(() =>
      globalThis.__JIANGNAN_DEBUG__?.getTownStats(),
    );
    if (
      !redoOk ||
      !afterRedoStats ||
      afterRedoStats.lotusCount !== initialStats.lotusCount + 1
    ) {
      throw new Error(
        `Redo verification failed: stats=${JSON.stringify(afterRedoStats)}`,
      );
    }

    // 7. Verify localStorage persistence across reload + Night build-mode theme
    await page.goto(`${BASE_URL}/?build=1&time=night&weather=clear`, {
      waitUntil: 'domcontentloaded',
    });
    await waitForSceneReady(page);
    const persistedStats = await page.evaluate(() =>
      globalThis.__JIANGNAN_DEBUG__?.getTownStats(),
    );
    console.log('Persisted stats after reload:', JSON.stringify(persistedStats));
    if (
      !persistedStats ||
      persistedStats.source !== 'storage' ||
      persistedStats.houseCount !== initialStats.houseCount + 1 ||
      persistedStats.bridgeCount !== initialStats.bridgeCount + 1 ||
      persistedStats.peachCount !== initialStats.peachCount + 1 ||
      persistedStats.lotusCount !== initialStats.lotusCount + 1
    ) {
      throw new Error(
        `localStorage persistence failed: ${JSON.stringify(persistedStats)}`,
      );
    }

    const buildNightPath = path.join(OUTPUT_DIR, 'build-mode-night.png');
    await page.screenshot({ path: buildNightPath });
    console.log(`Captured ${buildNightPath}`);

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
