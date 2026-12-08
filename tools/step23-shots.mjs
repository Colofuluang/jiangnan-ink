/* global document, window */
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import process from 'node:process';
import { chromium } from 'playwright';
import { createServer } from 'vite';

const ROOT_DIR = process.cwd();
const OUT_DIR = path.join(ROOT_DIR, '.context', 'step23-shots');
const PORT = 4193;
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
          globalThis.requestAnimationFrame(resolve),
        ),
      ),
  );
}

async function waitMs(page, ms) {
  await page.waitForTimeout(ms);
}

await mkdir(OUT_DIR, { recursive: true });

const server = await createServer({
  root: ROOT_DIR,
  logLevel: 'silent',
  server: { port: PORT, strictPort: true },
});
await server.listen();

const browser = await launchBrowser();

try {
  // ===== 1. Full desktop end-to-end persistence & ceremony flow (1440x900) =====
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    deviceScaleFactor: 1,
  });
  const page = await context.newPage();
  const pageErrors = [];
  page.on('pageerror', (err) => pageErrors.push(String(err)));

  await page.goto(`${BASE_URL}/?cam=overview`, { waitUntil: 'domcontentloaded' });
  await waitForReady(page);

  const initialStats = await page.evaluate(() => ({
    scenery: globalThis.__JIANGNAN_DEBUG__.getSceneryStats(),
    worldKey: globalThis.localStorage.getItem('jiangnan-ink:world'),
    sceneryKey: globalThis.localStorage.getItem('jiangnan-ink:scenery'),
    barBox: document.querySelector('.ink-control-bar')?.getBoundingClientRect().toJSON(),
  }));

  assert.equal(initialStats.scenery.ceremony.active, null, 'initial open must not spam ceremony');
  assert.equal(initialStats.scenery.foundCount, 4, 'default town silently seeds 4 daytime scenes');
  assert.equal(initialStats.scenery.persistAllowed, true, 'normal session allows scenery persist');
  assert.ok(initialStats.sceneryKey !== null, 'jiangnan-ink:scenery persisted on normal session');
  assert.equal(initialStats.worldKey, null, 'scenery save must NOT pollute jiangnan-ink:world');
  assert.ok(
    initialStats.barBox && initialStats.barBox.left >= 0 && initialStats.barBox.right <= 1440,
    'desktop control bar fits cleanly within viewport',
  );

  // Trigger new scene unlock: click "暮" (dusk) to unlock 「孤洲夕塔」
  await page.locator('.ink-control-bar .ink-btn', { hasText: '暮' }).click();
  await waitMs(page, 780);

  const ceremonyCheck = await page.evaluate(() => {
    const stats = globalThis.__JIANGNAN_DEBUG__.getSceneryStats();
    const plaque = document.querySelector('.ink-scenery-plaque');
    const seal = document.querySelector('.ink-scenery-plaque-seal');
    return {
      active: stats.ceremony.active,
      foundCount: stats.foundCount,
      plaqueVisible: plaque ? !plaque.hidden && plaque.classList.contains('is-visible') : false,
      sealVisible: seal ? !seal.hidden : false,
      plaqueText: plaque?.textContent ?? '',
    };
  });
  assert.equal(ceremonyCheck.active?.sceneId, 'islet-pagoda-dusk', 'dusk unlocks islet-pagoda-dusk');
  assert.equal(ceremonyCheck.active?.kind, 'unlock');
  assert.equal(ceremonyCheck.foundCount, 5);
  assert.equal(ceremonyCheck.plaqueVisible, true, 'ceremony plaque must be visible');
  assert.equal(ceremonyCheck.sealVisible, true, 'cinnabar seal must be visible on unlock');

  await page.screenshot({ path: path.join(OUT_DIR, 'scene-unlock-ceremony.png') });

  // Open Scenery Album via bottom bar "景谱" button
  await page.locator('[data-action="open-scenery-album"]').click();
  await waitMs(page, 260);

  const albumDesktopCheck = await page.evaluate(() => {
    const leftRect = document.querySelector('.ink-album-page-left')?.getBoundingClientRect();
    const rightRect = document.querySelector('.ink-album-page-right')?.getBoundingClientRect();
    const foundCards = document.querySelectorAll('.ink-album-card.is-found').length;
    const unfoundCards = document.querySelectorAll('.ink-album-card.is-unfound').length;
    return {
      albumOpen: globalThis.__JIANGNAN_DEBUG__.getSceneryStats().albumOpen,
      sideBySide: Boolean(leftRect && rightRect && rightRect.left > leftRect.right - 2),
      foundCards,
      unfoundCards,
    };
  });
  assert.equal(albumDesktopCheck.albumOpen, true);
  assert.equal(albumDesktopCheck.sideBySide, true, 'desktop album must render as 2-page spread');
  assert.equal(albumDesktopCheck.foundCards, 5);
  assert.equal(albumDesktopCheck.unfoundCards, 7);

  await page.screenshot({ path: path.join(OUT_DIR, 'scenery-album-desktop.png') });

  // Click "前往" on 「孤洲夕塔」 -> closes album and eases ortho camera onto pagoda islet
  await page.locator('[data-scene-goto="islet-pagoda-dusk"]').click();
  await page.waitForFunction(
    () => globalThis.__JIANGNAN_DEBUG__.getSceneryStats().ceremony.active === null,
    { timeout: 6000 },
  );
  await waitMs(page, 400);

  const gotoCheck = await page.evaluate(() => ({
    albumOpen: globalThis.__JIANGNAN_DEBUG__.getSceneryStats().albumOpen,
    ortho: globalThis.__JIANGNAN_DEBUG__.getOrthoFramingState(),
  }));
  assert.equal(gotoCheck.albumOpen, false, 'clicking 前往 must close album');
  assert.ok(gotoCheck.ortho.zoom > 2.2, `expected zoomed-in ortho focus (>2.2), got ${gotoCheck.ortho.zoom}`);

  await page.screenshot({ path: path.join(OUT_DIR, 'scenery-goto-camera.png') });

  // Open Postcard modal & select 「孤洲夕塔」
  await page.locator('.ink-btn-postcard').click();
  await page.waitForSelector('#ink-postcard-scene-select', { state: 'visible' });
  await page.selectOption('#ink-postcard-scene-select', 'islet-pagoda-dusk');
  await page.waitForFunction(() => {
    const img = document.querySelector('.ink-postcard-preview');
    const status = document.querySelector('.ink-postcard-status')?.textContent ?? '';
    return Boolean(
      img &&
        img.getAttribute('src')?.startsWith('blob:') &&
        img.complete &&
        img.naturalWidth === 1600 &&
        status.includes('孤洲夕塔'),
    );
  });
  await waitMs(page, 180);

  // Guard against blank WebGL drawing buffer on scene-option switch
  const artworkVariance = await page.evaluate(() => {
    const img = document.querySelector('.ink-postcard-preview');
    if (!img) return 0;
    const c = document.createElement('canvas');
    c.width = 160;
    c.height = 100;
    const ctx = c.getContext('2d');
    if (!ctx) return 0;
    ctx.drawImage(img, 0, 0, 160, 100);
    const data = ctx.getImageData(12, 12, 95, 76).data;
    let minLuma = 255;
    let maxLuma = 0;
    for (let i = 0; i < data.length; i += 4) {
      const luma = data[i] * 0.299 + data[i + 1] * 0.587 + data[i + 2] * 0.114;
      if (luma < minLuma) minLuma = luma;
      if (luma > maxLuma) maxLuma = luma;
    }
    return maxLuma - minLuma;
  });
  assert.ok(
    artworkVariance > 40,
    `postcard artwork panel must contain rendered 3D scene (luma spread=${artworkVariance})`,
  );

  await page.screenshot({ path: path.join(OUT_DIR, 'postcard-with-scene-title.png') });

  // Verify Escape closes postcard modal
  await page.keyboard.press('Escape');
  await waitMs(page, 120);
  const postcardClosed = await page.evaluate(
    () => document.querySelector('.ink-postcard-overlay')?.hidden === true,
  );
  assert.equal(postcardClosed, true, 'Escape must close postcard modal');

  // Reload page & confirm persistence without polluting world save
  await page.reload({ waitUntil: 'domcontentloaded' });
  await waitForReady(page);
  const afterReload = await page.evaluate(() => ({
    scenery: globalThis.__JIANGNAN_DEBUG__.getSceneryStats(),
    worldKey: globalThis.localStorage.getItem('jiangnan-ink:world'),
  }));
  assert.equal(afterReload.scenery.foundCount, 5, 'foundCount=5 must persist after reload');
  assert.ok(
    afterReload.scenery.foundIds.includes('islet-pagoda-dusk'),
    'islet-pagoda-dusk must persist after reload',
  );
  assert.equal(afterReload.scenery.ceremony.active, null, 'reload must not replay ceremony');
  assert.equal(afterReload.worldKey, null, 'reload must still leave jiangnan-ink:world untouched');
  assert.equal(pageErrors.length, 0, `unexpected page errors: ${pageErrors.join('; ')}`);
  await context.close();

  // ===== 2. Debug session zero-write isolation (?scenery=reset & ?town=showcase) =====
  for (const debugQuery of ['?scenery=reset', '?town=showcase']) {
    const dbgCtx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const dbgPage = await dbgCtx.newPage();
    await dbgPage.goto(`${BASE_URL}/${debugQuery}`, { waitUntil: 'domcontentloaded' });
    await waitForReady(dbgPage);
    await dbgPage.locator('.ink-control-bar .ink-btn', { hasText: '暮' }).click();
    await waitMs(dbgPage, 250);
    const dbgState = await dbgPage.evaluate(() => ({
      persistAllowed: globalThis.__JIANGNAN_DEBUG__.getSceneryStats().persistAllowed,
      storageLen: globalThis.localStorage.length,
    }));
    assert.equal(dbgState.persistAllowed, false, `${debugQuery} must disallow persist`);
    assert.equal(dbgState.storageLen, 0, `${debugQuery} must write zero keys to localStorage`);
    await dbgCtx.close();
  }

  // ===== 3. Mobile 390x844 layout & single-page album =====
  const mobileCtx = await browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
  });
  const mobilePage = await mobileCtx.newPage();
  await mobilePage.goto(`${BASE_URL}/`, { waitUntil: 'domcontentloaded' });
  await waitForReady(mobilePage);

  // Unlock dusk so mobile album also shows a rich mix of found + unfound
  await mobilePage.locator('.ink-control-bar .ink-btn', { hasText: '暮' }).click();
  await waitMs(mobilePage, 250);

  const mobileBarCheck = await mobilePage.evaluate(() => {
    const bar = document.querySelector('.ink-control-bar');
    const focus = document.querySelector('.ink-focus-bar');
    const barRect = bar?.getBoundingClientRect();
    const focusRect = focus?.getBoundingClientRect();
    return {
      docOverflow: document.documentElement.scrollWidth > window.innerWidth,
      barLeft: barRect?.left ?? -1,
      barRight: barRect?.right ?? 9999,
      barTop: barRect?.top ?? 0,
      focusBottom: focusRect?.bottom ?? 0,
    };
  });
  assert.equal(mobileBarCheck.docOverflow, false, '390x844 must have zero horizontal overflow');
  assert.ok(mobileBarCheck.barLeft >= 0 && mobileBarCheck.barRight <= 390, 'mobile control bar fits inside 390px');
  assert.ok(mobileBarCheck.barTop > mobileBarCheck.focusBottom + 100, 'mobile bars do not overlap');

  await mobilePage.locator('[data-action="open-scenery-album"]').click();
  await waitMs(mobilePage, 260);

  const mobileAlbumCheck = await mobilePage.evaluate(() => {
    const leftRect = document.querySelector('.ink-album-page-left')?.getBoundingClientRect();
    const rightRect = document.querySelector('.ink-album-page-right')?.getBoundingClientRect();
    const book = document.querySelector('.ink-album-book');
    return {
      stacked: Boolean(leftRect && rightRect && rightRect.top >= leftRect.bottom - 2),
      bookOverflow: book ? book.scrollWidth > book.clientWidth + 1 : true,
    };
  });
  assert.equal(mobileAlbumCheck.stacked, true, '390x844 album must stack into single-column scroll');
  assert.equal(mobileAlbumCheck.bookOverflow, false, '390x844 album must have zero horizontal overflow');

  await mobilePage.screenshot({ path: path.join(OUT_DIR, 'scenery-album-mobile-390x844.png') });
  await mobileCtx.close();

  console.log('[step23-shots] ALL 5 SHOTS + E2E PERSISTENCE & ISOLATION VERIFIED');
} finally {
  await browser.close();
  await server.close();
}
