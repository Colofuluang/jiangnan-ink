import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import process from 'node:process';
import { chromium } from 'playwright';
import { createServer } from 'vite';

const ROOT_DIR = process.cwd();
const OUTPUT_DIR = path.join(ROOT_DIR, '.context', 'step7-shots');
const PORT = 4178;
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

    // 1. Default town (?town=default) - Bridge view (Day)
    await page.goto(
      `${BASE_URL}/?town=default&cam=bridge&time=day&weather=clear`,
      { waitUntil: 'domcontentloaded' },
    );
    await waitForSceneReady(page);
    const defaultStats = await page.evaluate(() =>
      globalThis.__JIANGNAN_DEBUG__?.getTownStats(),
    );
    console.log('Default town stats:', JSON.stringify(defaultStats));
    if (
      !defaultStats ||
      defaultStats.cols !== 18 ||
      defaultStats.rows !== 18 ||
      defaultStats.cellSize !== 6 ||
      defaultStats.houseCount !== 16 ||
      defaultStats.pagodaCount !== 1
    ) {
      throw new Error(
        `Unexpected default town stats: ${JSON.stringify(defaultStats)}`,
      );
    }
    const bridgeDayPath = path.join(OUTPUT_DIR, 'default-bridge-day.png');
    await page.screenshot({ path: bridgeDayPath });
    console.log(`Captured ${bridgeDayPath}`);

    // 2. Default town (?town=default) - Overview (Day)
    await page.goto(
      `${BASE_URL}/?town=default&cam=overview&time=day&weather=clear`,
      { waitUntil: 'domcontentloaded' },
    );
    await waitForSceneReady(page);
    const overviewDayPath = path.join(OUTPUT_DIR, 'default-overview-day.png');
    await page.screenshot({ path: overviewDayPath });
    console.log(`Captured ${overviewDayPath}`);

    // 3. Default town (?town=default) - Bridge view (Night + lanterns) to verify window glow & lanterns
    await page.goto(
      `${BASE_URL}/?town=default&cam=bridge&time=night&weather=clear&lanterns=6`,
      { waitUntil: 'domcontentloaded' },
    );
    await waitForSceneReady(page);
    const bridgeNightPath = path.join(OUTPUT_DIR, 'default-bridge-night.png');
    await page.screenshot({ path: bridgeNightPath });
    console.log(`Captured ${bridgeNightPath}`);

    // 4. Empty town (?town=empty) - Overview (Day)
    // Also verify ?town=empty does NOT overwrite an existing localStorage entry
    await page.evaluate((key) => {
      globalThis.localStorage.setItem(key, '{"sentinel":"untouched"}');
    }, STORAGE_KEY);

    await page.goto(
      `${BASE_URL}/?town=empty&cam=overview&time=day&weather=clear`,
      { waitUntil: 'domcontentloaded' },
    );
    await waitForSceneReady(page);
    const emptyStats = await page.evaluate(() =>
      globalThis.__JIANGNAN_DEBUG__?.getTownStats(),
    );
    const rawStorageAfterEmpty = await page.evaluate(
      (key) => globalThis.localStorage.getItem(key),
      STORAGE_KEY,
    );
    console.log('Empty town stats:', JSON.stringify(emptyStats));
    if (
      !emptyStats ||
      emptyStats.houseCount !== 0 ||
      emptyStats.wallCount !== 0 ||
      emptyStats.pagodaCount !== 0 ||
      emptyStats.willowCount !== 0 ||
      emptyStats.peachCount !== 0 ||
      emptyStats.lotusCount !== 0 ||
      emptyStats.source !== 'url-empty'
    ) {
      throw new Error(
        `Unexpected empty town stats: ${JSON.stringify(emptyStats)}`,
      );
    }
    if (rawStorageAfterEmpty !== '{"sentinel":"untouched"}') {
      throw new Error(
        `?town=empty unexpectedly mutated localStorage: ${rawStorageAfterEmpty}`,
      );
    }
    const emptyOverviewPath = path.join(OUTPUT_DIR, 'empty-overview-day.png');
    await page.screenshot({ path: emptyOverviewPath });
    console.log(`Captured ${emptyOverviewPath}`);

    // 5. Corrupt localStorage fallback verification (no ?town= param)
    await page.goto(`${BASE_URL}/?cam=bridge&time=day&weather=clear`, {
      waitUntil: 'domcontentloaded',
    });
    await waitForSceneReady(page);
    const recoveredStats = await page.evaluate(() =>
      globalThis.__JIANGNAN_DEBUG__?.getTownStats(),
    );
    console.log('Corrupt storage recovery stats:', JSON.stringify(recoveredStats));
    if (
      !recoveredStats ||
      !recoveredStats.recoveredFromError ||
      recoveredStats.source !== 'default' ||
      recoveredStats.houseCount !== 16
    ) {
      throw new Error(
        `Corrupt storage did not recover cleanly: ${JSON.stringify(recoveredStats)}`,
      );
    }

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
