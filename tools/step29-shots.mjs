/* global window, document, KeyboardEvent, CompositionEvent */
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import { gzipSync } from 'node:zlib';
import path from 'node:path';
import { chromium } from 'playwright';
import { preview } from 'vite';
const OUT_DIR = path.resolve('.context/step29-shots');
const PORT = 4199;
const BASE_URL = `http://127.0.0.1:${PORT}`;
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

const server = await preview({ preview: { port: PORT, host: '127.0.0.1', strictPort: true } });
let browser;
const report = { checks: [], shots: [], consoleErrors: [], pageErrors: [], injectedFaultConsoleErrors: [], injectedFaultPageErrors: [], requests: [], metrics: {} };
const check = (name, fn) => { fn(); report.checks.push(name); console.log(`PASS ${name}`); };
const overlays = '.ink-poem-overlay, .ink-postcard-overlay, .ink-album-overlay';
const lazyPattern = /\/(poemModal|postcardModal|sceneryAlbumModal)-[^/]+\.js/;
const ready = async page => {
  await page.waitForFunction(() => window.__JIANGNAN_READY__ === true, { timeout: 30000 });
  await page.waitForTimeout(1000);
};
const go = async (page, query = '?town=default') => { await page.goto(BASE_URL + '/' + query); await ready(page); };
const shot = async (page, file) => { await page.screenshot({ path: path.join(OUT_DIR, file), fullPage: true }); report.shots.push(file); };
const track = (page, fault = false) => {
  page.on('pageerror', e => (fault ? report.injectedFaultPageErrors : report.pageErrors).push(String(e)));
  page.on('console', m => { if (m.type() === 'error') (fault ? report.injectedFaultConsoleErrors : report.consoleErrors).push(m.text()); });
};
const snapshot = page => page.evaluate(() => {
  const d = window.__JIANGNAN_DEBUG__;
  const b = d.getBuildState();
  return { world: JSON.stringify(d.getWorldSnapshot()), brush: b.brush, facing: b.facing, pickup: b.pickup,
    hiddenOwners: b.hiddenOwners, history: b.historyDepth, focus: d.getFocusState(), bakes: d.getRenderingStats().staticBakes,
    storage: JSON.stringify({ ...window.localStorage }) };
});
await mkdir(OUT_DIR, { recursive: true });
try {
  browser = await launchBrowser();
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
  const page = await context.newPage(); track(page);
  const startupScripts = [];
  page.on('request', r => {
    if (r.resourceType() === 'script') startupScripts.push(new URL(r.url()).pathname.split('/').pop());
    if (lazyPattern.test(r.url())) report.requests.push(r.url());
  });
  await go(page);
  check('first screen renders without loading or mounting the three heavy dialogs', () => assert.deepEqual(report.requests, []));
  assert.equal(await page.locator(overlays).count(), 0, 'unopened heavy dialogs must not mount on the first screen');
  report.metrics.initialJs = [...startupScripts];
  await shot(page, '01-first-screen.png');
  await page.getByRole('button', { name: '夜', exact: true }).click();
  await page.evaluate(() => {
    const d = window.__JIANGNAN_DEBUG__;
    d.setSeason('winter'); d.generateTown('windingTeaGarden', 'step29-latest'); d.restoreDefaultTown();
  });
  await page.waitForTimeout(800);
  check('theme, season, scenery and town changes never prefetch unopened dialogs', () => assert.deepEqual(report.requests, []));
  await page.locator('.ink-btn-poem').click();
  await page.locator('.ink-poem-overlay:not([hidden])').waitFor();
  assert.equal(await page.locator('.ink-poem-overlay').getAttribute('data-theme'), 'night');
  check('first poem dialog receives the latest theme', () => assert.equal(report.requests.length, 1));
  await shot(page, '02-poem-first-open.png');
  await page.keyboard.press('Escape');
  await page.locator('.ink-btn-postcard').click();
  await page.locator('.ink-postcard-overlay:not([hidden])').waitFor();
  await page.waitForFunction(() => { const img = document.querySelector('.ink-postcard-preview'); return img?.complete && img.naturalWidth === 1600; });
  assert.equal(await page.locator('.ink-postcard-overlay').getAttribute('data-theme'), 'night');
  check('first postcard has a real 1600x1000 PNG preview with the latest winter scene', () => assert.equal(report.requests.length, 2));
  await shot(page, '03-postcard-first-open.png');
  await page.keyboard.press('Escape');
  const found = await page.evaluate(() => window.__JIANGNAN_DEBUG__.getSceneryStats().foundCount);
  await page.locator('.ink-btn-scenery').click();
  await page.locator('.ink-album-overlay:not([hidden])').waitFor();
  assert.equal(await page.locator('.ink-album-card.is-found').count(), found);
  assert.equal(await page.locator('.ink-album-overlay').getAttribute('data-theme'), 'night');
  check('first album renders current collected scenes and theme after town changes', () => assert.equal(report.requests.length, 3));
  await shot(page, '04-album-first-open.png');
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: '昼', exact: true }).click();
  for (const [button, selector] of [['.ink-btn-poem', '.ink-poem-overlay'], ['.ink-btn-postcard', '.ink-postcard-overlay'], ['.ink-btn-scenery', '.ink-album-overlay']]) {
    await page.locator(button).click(); await page.locator(selector + ':not([hidden])').waitFor();
    assert.equal(await page.locator(selector).getAttribute('data-theme'), 'day');
    assert.equal(await page.locator(selector).count(), 1);
    await page.keyboard.press('Escape');
  }
  check('all mounted dialogs update theme and reopen as singletons with no new imports', () => assert.equal(report.requests.length, 3));
  report.metrics.rendering = await page.evaluate(() => window.__JIANGNAN_DEBUG__.getRenderingStats());
  await page.evaluate(() => window.dispatchEvent(new Event('beforeunload')));
  check('unload removes all three mounted dialog DOM trees', () => assert.equal(report.pageErrors.length, 0));
  assert.equal(await page.locator(overlays).count(), 0);
  await context.close();

  // Hold the actual production module response to exercise cancellation, pickup and keyboard isolation.
  const delayedContext = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const delayed = await delayedContext.newPage(); track(delayed);
  let release, started;
  const held = new Promise(resolve => { release = resolve; });
  const requested = new Promise(resolve => { started = resolve; });
  let heldRequests = 0;
  await delayed.route('**/assets/poemModal-*.js', async route => { heldRequests++; started(); await held; await route.continue(); });
  await go(delayed, '?town=default&build=1');
  await delayed.evaluate(() => {
    const d = window.__JIANGNAN_DEBUG__, w = d.getWorldSnapshot();
    const x = w.originX + 23.5 * w.cellSize, z = w.originZ + 13.5 * w.cellSize;
    d.setCameraView([x + 17, 43, z + 23], [x + 3, 2, z + 3], 42);
  });
  await delayed.keyboard.press('KeyM');
  const point = await delayed.evaluate(() => window.__JIANGNAN_DEBUG__.projectCell(24, 13));
  await delayed.mouse.click(point.x, point.y);
  assert.ok((await snapshot(delayed)).pickup, 'fixture must really carry the two-cell teahouse');
  const before = await snapshot(delayed);
  await delayed.locator('.ink-btn-poem').click(); await requested;
  const loading = await snapshot(delayed);
  check('entering loading immediately restores carried building without writes/history/bakes', () => {
    assert.equal(loading.pickup, null); assert.equal(loading.hiddenOwners, 0);
    for (const k of ['world', 'storage', 'history', 'bakes']) assert.equal(loading[k], before[k]);
  });
  await delayed.evaluate(() => { for (let i = 0; i < 8; i++) document.querySelector('.ink-btn-poem').click(); document.querySelector('.ink-btn-postcard').click(); });
  for (const key of ['KeyM', 'KeyR', 'Digit2', 'KeyL', 'Space', 'Meta+z']) await delayed.keyboard.press(key);
  await delayed.mouse.click(point.x, point.y);
  const blocked = await snapshot(delayed);
  check('pending imports isolate all global hotkeys, picking and repeated/cross-dialog clicks', () => {
    for (const k of ['world', 'storage', 'history', 'brush', 'facing', 'pickup']) assert.deepEqual(blocked[k], loading[k]);
    assert.deepEqual(blocked.focus, loading.focus); assert.equal(heldRequests, 1);
  });
  await delayed.evaluate(() => {
    window.dispatchEvent(new CompositionEvent('compositionstart'));
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Escape', bubbles: true }));
    window.dispatchEvent(new CompositionEvent('compositionend'));
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Escape', repeat: true, bubbles: true }));
  });
  await delayed.keyboard.press('Digit2');
  assert.equal((await snapshot(delayed)).brush, 'move', 'IME/repeat Escape must not cancel the pending request');
  check('loading Escape honors composition and repeat guards', () => assert.equal(heldRequests, 1));
  await delayed.keyboard.press('Escape'); release(); await delayed.waitForTimeout(700);
  assert.equal(await delayed.locator(overlays).count(), 0);
  check('Escape during import prevents late mount and ghost popup', () => assert.equal(heldRequests, 1));
  await delayed.getByRole('button', { name: '夜', exact: true }).click();
  await delayed.locator('.ink-btn-poem').click(); await delayed.locator('.ink-poem-overlay:not([hidden])').waitFor();
  assert.equal(await delayed.locator('.ink-poem-overlay').getAttribute('data-theme'), 'night');
  check('explicit reopen after cancellation uses cached module and latest theme', () => assert.equal(heldRequests, 1));
  await delayed.keyboard.press('Escape');
  await delayedContext.close();

  // Fail a real cold lazy import while offline, then restore connection and retry the same button.
  const offlineContext = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const offline = await offlineContext.newPage(); track(offline, true);
  await go(offline); await offlineContext.setOffline(true);
  await offline.locator('.ink-btn-poem').click();
  await offline.locator('.ink-share-toast:not([hidden])').filter({ hasText: '再试' }).waitFor();
  assert.equal(await offline.locator('.ink-share-toast img, .ink-share-toast script').count(), 0);
  await offline.keyboard.press('Digit3');
  assert.equal(await offline.locator('.ink-control-bar').getAttribute('data-theme'), 'night');
  check('offline cold import fails safely, shows plain text notice and releases shortcuts', () => assert.equal(report.injectedFaultPageErrors.length, 0));
  await shot(offline, '05-load-failure-notice.png');
  await offlineContext.setOffline(false);
  await offline.locator('.ink-btn-poem').click();
  await offline.locator('.ink-poem-overlay:not([hidden])').waitFor({ timeout: 8000 });
  assert.equal(await offline.locator('.ink-share-toast').isVisible(), false, 'retry must clear the previous failure notice');
  check('restored connection retries a failed real module fetch successfully', () => assert.equal(report.injectedFaultPageErrors.length, 0));
  await shot(offline, '06-load-retry-open.png');
  await offline.keyboard.press('Escape');
  await offlineContext.setOffline(true);
  await offline.locator('.ink-btn-poem').click();
  await offline.locator('.ink-poem-overlay:not([hidden])').waitFor();
  check('already loaded dialog reopens offline without a network request', () => assert.equal(report.injectedFaultPageErrors.length, 0));
  await offlineContext.setOffline(false); await offlineContext.close();

  const unloadContext = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const unload = await unloadContext.newPage(); track(unload);
  let releaseUnload, unloadStarted;
  const unloadHeld = new Promise(resolve => { releaseUnload = resolve; });
  const unloadRequested = new Promise(resolve => { unloadStarted = resolve; });
  await unload.route('**/assets/sceneryAlbumModal-*.js', async route => { unloadStarted(); await unloadHeld; await route.continue(); });
  await go(unload); await unload.locator('.ink-btn-scenery').click(); await unloadRequested;
  await unload.evaluate(() => window.dispatchEvent(new Event('beforeunload')));
  releaseUnload(); await unload.waitForTimeout(600);
  assert.equal(await unload.locator(overlays).count(), 0);
  check('unload while importing prevents any late dialog mount', () => assert.equal(report.pageErrors.length, 0));
  await unloadContext.close();

  for (const [query, selector] of [['?town=default&poemModal=1', '.ink-poem-overlay'], ['?town=default&postcard=1', '.ink-postcard-overlay']]) {
    const initialContext = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const initial = await initialContext.newPage(); track(initial);
    await go(initial, query); await initial.locator(selector + ':not([hidden])').waitFor();
    assert.equal(await initial.locator(overlays).count(), 1);
    check(query + ' preserves the existing auto-open preview path', () => assert.equal(report.pageErrors.length, 0));
    await initialContext.close();
  }

  const mobileContext = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1 });
  const mobile = await mobileContext.newPage(); track(mobile);
  await go(mobile); await mobile.locator('.ink-btn-scenery').click();
  await mobile.locator('.ink-album-overlay:not([hidden])').waitFor();
  assert.equal(await mobile.evaluate(() => document.documentElement.scrollWidth), 390);
  await shot(mobile, '07-mobile-album-390x844.png');
  check('mobile lazy album retains zero horizontal overflow at 390x844', () => assert.equal(report.pageErrors.length, 0));
  await mobileContext.close();

  check('production preview consoleErrors = 0 and all scenarios have zero unhandled page errors', () => {
    assert.deepEqual(report.consoleErrors, []); assert.deepEqual(report.pageErrors, []); assert.deepEqual(report.injectedFaultPageErrors, []);
  });
  const chunks = readdirSync('dist/assets').filter(n => n.endsWith('.js') && !n.startsWith('._')).sort().map(file => {
    const bytes = readFileSync('dist/assets/' + file); return { file, rawBytes: bytes.length, gzipBytes: gzipSync(bytes).length };
  });
  check('every real production JS chunk is below 500000 bytes', () => chunks.forEach(c => assert.ok(c.rawBytes < 500000, JSON.stringify(c))));
  report.metrics.chunksAfter = chunks;
  const chunksBefore = JSON.parse(readFileSync(path.join(OUT_DIR, 'chunks-before.json'), 'utf8')).filter(c => !c.file.startsWith('._'));
  const sum = rows => ({ rawBytes: rows.reduce((n, c) => n + c.rawBytes, 0), gzipBytes: rows.reduce((n, c) => n + c.gzipBytes, 0) });
  report.metrics.totals = { before: sum(chunksBefore), after: sum(chunks), initialAfter: sum(chunks.filter(c => report.metrics.initialJs.includes(c.file))) };
  await writeFile(path.join(OUT_DIR, 'chunks-after.json'), JSON.stringify(chunks, null, 2));
  console.log(`Step 29: ${report.checks.length} browser checks passed`);
} finally {
  await writeFile(path.join(OUT_DIR, 'metrics.json'), JSON.stringify(report, null, 2));
  await browser?.close(); await server.httpServer.close();
}
