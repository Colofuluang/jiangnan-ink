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

const outDir = path.resolve(process.cwd(), '.context/step22-shots');
await mkdir(outDir, { recursive: true });

const server = await createServer({
  root: process.cwd(),
  logLevel: 'silent',
  server: { host: '127.0.0.1', port: 4192, strictPort: false },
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

  // 1. Default URL without sceneryDebug: zero overlay DOM, zero localStorage writes
  await page.goto(`${baseUrl}/?town=default&cam=overview&time=day`, { waitUntil: 'domcontentloaded' });
  await waitForSceneReady(page);
  const defaultCheck = await page.evaluate(() => ({
    overlayCount: globalThis.document.querySelectorAll('[data-scenery-debug-overlay]').length,
    storageLen: globalThis.localStorage.length,
    scenery: globalThis.__JIANGNAN_DEBUG__?.getSceneryStats() ?? null,
  }));
  assert.equal(defaultCheck.overlayCount, 0, 'default page without ?sceneryDebug=1 must render 0 debug overlays');
  assert.equal(defaultCheck.storageLen, 0, 'default page must not write localStorage');
  assert.equal(defaultCheck.scenery?.debugOverlayActive, false);
  assert.ok(
    defaultCheck.scenery && defaultCheck.scenery.uniqueSceneIds.length >= 3 && defaultCheck.scenery.uniqueSceneIds.length <= 5,
    'default town day+clear must detect 3~5 unique scenes',
  );

  // 2. ?scenery=all and ?scenery=reset session-only checks (zero localStorage writes)
  await page.goto(`${baseUrl}/?town=default&cam=overview&time=day&scenery=all`, { waitUntil: 'domcontentloaded' });
  await waitForSceneReady(page);
  const allCheck = await page.evaluate(() => ({
    storageLen: globalThis.localStorage.length,
    scenery: globalThis.__JIANGNAN_DEBUG__?.getSceneryStats() ?? null,
  }));
  assert.equal(allCheck.storageLen, 0, '?scenery=all must never write to localStorage');
  assert.equal(allCheck.scenery?.source, 'url-all');
  assert.equal(allCheck.scenery?.foundCount, 12);
  assert.equal(allCheck.scenery?.persistAllowed, false);

  await page.goto(`${baseUrl}/?town=default&cam=overview&time=day&scenery=reset`, { waitUntil: 'domcontentloaded' });
  await waitForSceneReady(page);
  const resetCheck = await page.evaluate(() => ({
    storageLen: globalThis.localStorage.length,
    scenery: globalThis.__JIANGNAN_DEBUG__?.getSceneryStats() ?? null,
  }));
  assert.equal(resetCheck.storageLen, 0, '?scenery=reset must never write to localStorage');
  assert.equal(resetCheck.scenery?.source, 'url-reset');
  assert.equal(resetCheck.scenery?.foundCount, 0);
  assert.equal(resetCheck.scenery?.persistAllowed, false);

  // 3. Capture ?sceneryDebug=1 overlay on default town overview
  await page.goto(`${baseUrl}/?town=default&cam=overview&time=day&sceneryDebug=1`, {
    waitUntil: 'domcontentloaded',
  });
  await waitForSceneReady(page);
  const debugCheck = await page.evaluate(() => {
    const root = globalThis.document.querySelector('[data-scenery-debug-overlay]');
    const markers = globalThis.document.querySelectorAll('.jn-scenery-debug-marker');
    return {
      overlayCount: root ? 1 : 0,
      pointerEvents: root ? globalThis.getComputedStyle(root).pointerEvents : null,
      markerCount: markers.length,
      storageLen: globalThis.localStorage.length,
      scenery: globalThis.__JIANGNAN_DEBUG__?.getSceneryStats() ?? null,
    };
  });
  assert.equal(debugCheck.overlayCount, 1, 'sceneryDebug=1 must mount debug overlay');
  assert.equal(debugCheck.pointerEvents, 'none', 'debug overlay must be pointer-events: none');
  assert.ok(debugCheck.markerCount >= 4, `expected >= 4 projected anchor markers, got ${debugCheck.markerCount}`);
  assert.equal(debugCheck.storageLen, 0, '?sceneryDebug=1 must not write localStorage');

  const shotPath = path.join(outDir, 'scenery-debug-overlay.png');
  await page.screenshot({ path: shotPath, type: 'png' });

  assert.equal(consoleErrors.length, 0, `unexpected console/page errors: ${consoleErrors.join('; ')}`);

  console.log(
    `step22-shots OK | shot=${shotPath} hits=${debugCheck.scenery.hits.length} unique=${debugCheck.scenery.uniqueSceneIds.length} (${debugCheck.scenery.uniqueSceneIds.join(',')}) markers=${debugCheck.markerCount} detectMs=${debugCheck.scenery.detectMs.toFixed(3)}ms`,
  );
} finally {
  await browser.close();
  await server.close();
}
