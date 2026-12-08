/* global document, window */
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import process from 'node:process';
import { chromium } from 'playwright';
import { preview } from 'vite';

const ROOT_DIR = process.cwd();
const OUT_DIR = path.join(ROOT_DIR, '.context', 'step24-shots');
const PORT = 4194;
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

// Run against production `dist/` via Vite preview server!
const previewServer = await preview({
  root: ROOT_DIR,
  preview: { port: PORT, strictPort: true, host: '127.0.0.1' },
});

const browser = await launchBrowser();

try {
  // ===== 1. Full Desktop E2E Closed-Loop on Production Preview (1440x900) =====
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    deviceScaleFactor: 1,
  });
  const page = await context.newPage();
  const pageErrors = [];
  page.on('pageerror', (err) => pageErrors.push(String(err)));

  await page.goto(`${BASE_URL}/?cam=overview&focusFast=1`, {
    waitUntil: 'domcontentloaded',
  });
  await waitForReady(page);

  const baselineRender = await page.evaluate(() => ({
    render: globalThis.__JIANGNAN_DEBUG__.getRenderingStats(),
    scenery: globalThis.__JIANGNAN_DEBUG__.getSceneryStats(),
  }));
  assert.equal(baselineRender.scenery.ceremony.active, null, 'initial load must not spam ceremony');
  assert.equal(baselineRender.scenery.persistAllowed, true, 'normal session allows persist');

  // Step A: Enter build mode -> One-click generate town ("另起一镇" - windingTeaGarden)
  await page.locator('.ink-control-bar .ink-btn', { hasText: '营造' }).click();
  await waitMs(page, 400);
  const genResult = await page.evaluate(() =>
    globalThis.__JIANGNAN_DEBUG__.generateTown('windingTeaGarden', 'step24-v4'),
  );
  await waitMs(page, 950);

  // Manually build 2 adjacent waterside peach trees on the generated town -> unlocks 「桃岸临波」!
  const manualBuildResult = await page.evaluate(() => {
    const dbg = globalThis.__JIANGNAN_DEBUG__;
    dbg.setBuildTool({ brush: 'foliage', foliageVariant: 'peach' });
    // Find two adjacent valid cells that form peach-blossom-bank (must touch water)
    const validCells = [];
    for (let row = 6; row < 26; row += 1) {
      for (let col = 6; col < 26; col += 1) {
        const snap = dbg.previewCell(col, row);
        if (snap && snap.valid) {
          validCells.push({ col, row });
        }
      }
    }
    const validSet = new Set(validCells.map((c) => `${c.col},${c.row}`));
    for (const c of validCells) {
      const neighbors = [
        { col: c.col + 1, row: c.row },
        { col: c.col, row: c.row + 1 },
        { col: c.col + 1, row: c.row + 1 },
      ];
      for (const n of neighbors) {
        if (!validSet.has(`${n.col},${n.row}`)) continue;
        const ok1 = dbg.applyCell(c.col, c.row);
        const ok2 = dbg.applyCell(n.col, n.row);
        if (ok1 && ok2) {
          const sc = dbg.getSceneryStats();
          if (sc.uniqueSceneIds.includes('peach-blossom-bank')) {
            return { built: true, anchor: [c.col, c.row], pair: [n.col, n.row] };
          }
          dbg.undo();
          dbg.undo();
        } else if (ok1) {
          dbg.undo();
        }
      }
    }
    return { built: false };
  });
  assert.equal(manualBuildResult.built, true, 'must manually build peach-blossom-bank on generated town');
  await waitMs(page, 700);

  const afterGenAndScene = await page.evaluate(() => ({
    scenery: globalThis.__JIANGNAN_DEBUG__.getSceneryStats(),
    residents: globalThis.__JIANGNAN_DEBUG__.getResidentSimStats(),
    render: globalThis.__JIANGNAN_DEBUG__.getRenderingStats(),
  }));
  assert.ok(
    afterGenAndScene.scenery.activeHotspotCount >= 1,
    `new scene must register >=1 gathering hotspot, got ${afterGenAndScene.scenery.activeHotspotCount}`,
  );
  assert.ok(
    afterGenAndScene.residents && afterGenAndScene.residents.gatheringResidentCount >= 1,
    `nearby same-component residents must gather at new scene, got ${afterGenAndScene.residents?.gatheringResidentCount}`,
  );
  assert.ok(
    afterGenAndScene.residents.gatheringResidentCount <= 12,
    'gathering residents must be bounded (no whole-town pileup)',
  );

  // Shot 1: One-click generated town + manually built 「桃岸临波」 scene unlock ceremony
  await page.screenshot({
    path: path.join(OUT_DIR, '01-generate-and-build-scene.png'),
  });

  // Exit build mode for clean resident gathering & focus loop
  await page.locator('.ink-control-bar .ink-btn', { hasText: '营造' }).click();
  await waitMs(page, 350);

  // Step B: Resident gathering closeup around the newly formed mainland scene
  // Restore default town (rich street network + bridge) & switch to rain to trigger a clean mainland scene
  await page.evaluate(() => {
    globalThis.__JIANGNAN_DEBUG__.restoreDefaultTown();
  });
  await waitMs(page, 600);
  // Switch back to clear then rain so a fresh mainland hotspot registers on default town
  await page.locator('.ink-control-bar .ink-btn', { hasText: '晴' }).click();
  await waitMs(page, 250);
  const beforeHotspotRender = await page.evaluate(() =>
    globalThis.__JIANGNAN_DEBUG__.getRenderingStats(),
  );
  await page.locator('.ink-control-bar .ink-btn', { hasText: '雨' }).click();
  await waitMs(page, 350);

  const gatheringStats = await page.evaluate(() => {
    const res = globalThis.__JIANGNAN_DEBUG__.stepResidents(7.5);
    const sc = globalThis.__JIANGNAN_DEBUG__.getSceneryStats();
    // Pick a mainland rain scene hit to frame closely
    const rainHit =
      sc.hits.find((h) => h.sceneId === 'rainy-waterside-stage') ??
      sc.hits.find((h) => h.sceneId === 'corridor-listening-rain') ??
      sc.hits[0];
    if (rainHit) {
      const col = rainHit.anchor[0];
      const row = rainHit.anchor[1];
      const wx = -96 + (col + 0.5) * 6;
      const wz = -96 + (row + 0.5) * 6;
      globalThis.__JIANGNAN_DEBUG__.setCameraView(
        [wx + 16, 13.5, wz + 18],
        [wx, 1.5, wz],
        38,
      );
    }
    const rd = globalThis.__JIANGNAN_DEBUG__.getRenderingStats();
    return { res, sc, rd };
  });
  await waitMs(page, 250);

  assert.equal(
    gatheringStats.rd.staticBakes,
    beforeHotspotRender.staticBakes,
    'hotspot gathering must trigger ZERO extra heightmap bakes',
  );
  assert.ok(
    gatheringStats.res && gatheringStats.res.gatheringResidentCount >= 1,
    'residents must actively gather around the new scene',
  );

  // Shot 2: Residents gathered near newly formed scene
  await page.screenshot({
    path: path.join(OUT_DIR, '02-residents-gathering.png'),
  });

  // Verify 35s hotspot automatic expiration AND 0 draw-call / 0 bake delta between active vs expired hotspot!
  const afterExpire = await page.evaluate(() => {
    const res = globalThis.__JIANGNAN_DEBUG__.stepResidents(36.0);
    const sc = globalThis.__JIANGNAN_DEBUG__.getSceneryStats();
    const rd = globalThis.__JIANGNAN_DEBUG__.getRenderingStats();
    return { res, sc, rd };
  });
  assert.equal(afterExpire.sc.activeHotspotCount, 0, 'hotspots must auto-expire after 35s');
  assert.equal(afterExpire.res?.externalHotspotCount, 0);
  assert.equal(afterExpire.res?.gatheringResidentCount, 0);
  assert.equal(
    afterExpire.res?.batchStats.activeBatches,
    gatheringStats.res?.batchStats.activeBatches,
    'active vs expired gathering hotspot must have ZERO extra resident draw-call batches',
  );
  assert.equal(
    afterExpire.rd.geometries,
    gatheringStats.rd.geometries,
    'active vs expired gathering hotspot must allocate ZERO extra geometries',
  );
  assert.equal(
    afterExpire.rd.staticBakes,
    gatheringStats.rd.staticBakes,
    'hotspot expiry must trigger ZERO extra heightmap bakes',
  );

  // Switch back to overview + day + clear for clean focus flow
  await page.locator('.ink-control-bar .ink-btn', { hasText: '俯瞰' }).click();
  await page.locator('.ink-control-bar .ink-btn', { hasText: '晴' }).click();
  await waitMs(page, 400);

  // Step C: Start ?focusFast=1 focus -> trigger new scene DURING focus (must defer!) -> complete focus -> reveal hint!
  await page.locator('.ink-focus-bar .ink-btn-primary').click();
  await waitMs(page, 800);

  // Trigger dusk DURING active focus -> unlocks 「孤洲夕塔」 (or revisit), MUST be deferred!
  await page.locator('.ink-control-bar .ink-btn', { hasText: '暮' }).click();
  await waitMs(page, 500);

  const duringFocusCheck = await page.evaluate(() => ({
    focus: globalThis.__JIANGNAN_DEBUG__.getFocusState(),
    scenery: globalThis.__JIANGNAN_DEBUG__.getSceneryStats(),
  }));
  assert.equal(duringFocusCheck.focus.active, true, 'focus must be active');
  assert.equal(
    duringFocusCheck.scenery.ceremony.active,
    null,
    'ceremony MUST NOT interrupt active focus',
  );
  assert.ok(
    duringFocusCheck.scenery.deferredCeremonyCount >= 1,
    `new scene during focus must be queued in deferredCeremonies, got ${duringFocusCheck.scenery.deferredCeremonyCount}`,
  );

  // Wait for 15s fast focus cycle to finish naturally
  await page.waitForFunction(
    () => globalThis.__JIANGNAN_DEBUG__.getFocusState().overlayOpen === true,
    { timeout: 22000 },
  );
  await waitMs(page, 500);

  const focusCompleteCheck = await page.evaluate(() => {
    const sc = globalThis.__JIANGNAN_DEBUG__.getSceneryStats();
    const hintBox = document.querySelector('.ink-focus-card-hint');
    const hintBadge = document.querySelector('.ink-focus-card-hint-badge')?.textContent ?? '';
    const hintText = document.querySelector('.ink-focus-card-hint-text')?.textContent ?? '';
    return {
      sc,
      hintVisible: hintBox ? !hintBox.hidden : false,
      hintBadge,
      hintText,
    };
  });
  assert.equal(focusCompleteCheck.hintVisible, true, 'completion overlay must show revealed hint box');
  assert.equal(focusCompleteCheck.hintBadge, '新得景谱线索');
  assert.ok(focusCompleteCheck.hintText.length >= 6, 'revealed hint text must be non-empty');
  assert.ok(focusCompleteCheck.sc.hints.length >= 1, 'hints array must have >=1 revealed sceneId');
  assert.equal(
    focusCompleteCheck.sc.ceremony.active,
    null,
    'deferred ceremony must still wait while completion overlay is open',
  );
  assert.ok(
    focusCompleteCheck.sc.deferredCeremonyCount >= 1,
    'deferred ceremony remains queued until user closes completion overlay',
  );

  // Shot 3: Focus completion overlay with newly revealed scenery hint poem
  await page.screenshot({
    path: path.join(OUT_DIR, '03-focus-complete-hint.png'),
  });

  // Dismiss completion overlay ("继续赏景") -> deferred ceremony MUST flush immediately!
  await page.locator('.ink-focus-card-actions .ink-btn-outline').click();
  await waitMs(page, 450);

  const afterDismissCheck = await page.evaluate(() => ({
    focus: globalThis.__JIANGNAN_DEBUG__.getFocusState(),
    scenery: globalThis.__JIANGNAN_DEBUG__.getSceneryStats(),
  }));
  assert.equal(afterDismissCheck.focus.overlayOpen, false);
  assert.equal(afterDismissCheck.scenery.deferredCeremonyCount, 0, 'deferred queue must flush on dismiss');
  assert.ok(
    afterDismissCheck.scenery.ceremony.active !== null,
    'deferred naming ceremony must play after closing completion overlay',
  );

  // Step D: Open 《景谱》 Album -> verify distinct "已得线索" vs "待寻"
  await page.locator('[data-action="open-scenery-album"]').click();
  await waitMs(page, 300);

  const albumCheck = await page.evaluate(() => {
    const hinted = document.querySelectorAll('.ink-album-card.is-hinted').length;
    const unhinted = document.querySelectorAll('.ink-album-card.is-unhinted').length;
    const found = document.querySelectorAll('.ink-album-card.is-found').length;
    const hintedBadge =
      document.querySelector('.ink-album-card.is-hinted .ink-album-card-badge')?.textContent ?? '';
    const unhintedText =
      document.querySelector('.ink-album-card.is-unhinted .ink-album-card-hint')?.textContent ?? '';
    return { hinted, unhinted, found, hintedBadge, unhintedText };
  });
  assert.ok(albumCheck.hinted >= 1, 'album must show >=1 revealed hint card');
  assert.ok(albumCheck.unhinted >= 1, 'album must show >=1 unrevealed placeholder card');
  assert.equal(albumCheck.hintedBadge, '已得线索');
  assert.ok(
    albumCheck.unhintedText.includes('燃一炷香'),
    'unrevealed card must show focus guidance instead of spoiling hint poem',
  );

  // Shot 4: Scenery Album clearly distinguishing found / revealed hint / unrevealed
  await page.screenshot({
    path: path.join(OUT_DIR, '04-album-revealed-hints.png'),
  });

  // Close album
  await page.keyboard.press('Escape');
  await waitMs(page, 180);

  // Step E: Export real 1600x1000 postcard with active scene title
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
        img.naturalHeight === 1000 &&
        status.includes('孤洲夕塔'),
    );
  });
  await waitMs(page, 200);

  // Extract the actual 1600x1000 PNG blob from the postcard preview & verify artwork variance
  const postcardPngBase64 = await page.evaluate(async () => {
    const img = document.querySelector('.ink-postcard-preview');
    if (!img) return null;
    const src = img.getAttribute('src');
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
  assert.ok(postcardPngBase64 && postcardPngBase64.length > 10000, 'exported 1600x1000 PNG must be valid');

  // Shot 5: Actual 1600x1000 Xuan-paper postcard PNG with scene title
  await writeFile(
    path.join(OUT_DIR, '05-postcard-with-scene-1600x1000.png'),
    Buffer.from(postcardPngBase64, 'base64'),
  );

  await page.keyboard.press('Escape');
  await waitMs(page, 150);

  // Verify dual-save persistence across reload without cross-pollution
  const beforeReloadStorage = await page.evaluate(() => ({
    world: globalThis.localStorage.getItem('jiangnan-ink:world:v2'),
    scenery: globalThis.localStorage.getItem('jiangnan-ink:scenery'),
  }));
  assert.ok(beforeReloadStorage.world !== null, 'world save present after town generation');
  assert.ok(beforeReloadStorage.scenery !== null, 'scenery save present after focus & unlocks');
  const parsedWorld = JSON.parse(beforeReloadStorage.world);
  const parsedScenery = JSON.parse(beforeReloadStorage.scenery);
  assert.equal(parsedWorld.version, 2, 'world save schema intact');
  assert.equal(parsedScenery.version, 1, 'scenery save schema intact');
  assert.ok(Array.isArray(parsedScenery.hints) && parsedScenery.hints.length >= 1, 'hints persisted');

  await page.reload({ waitUntil: 'domcontentloaded' });
  await waitForReady(page);
  const afterReloadScenery = await page.evaluate(() =>
    globalThis.__JIANGNAN_DEBUG__.getSceneryStats(),
  );
  assert.deepEqual(
    afterReloadScenery.hints,
    parsedScenery.hints,
    'revealed hints must persist across reload',
  );
  assert.equal(pageErrors.length, 0, `unexpected desktop page errors: ${pageErrors.join('; ')}`);
  await context.close();

  // ===== 2. Debug URL Parameter Zero-Write Check =====
  for (const debugQuery of ['?scenery=reset&focusFast=1', '?town=showcase']) {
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
    assert.equal(dbgState.persistAllowed, false, `${debugQuery} must block persist`);
    assert.equal(dbgState.storageLen, 0, `${debugQuery} must write zero localStorage keys`);
    await dbgCtx.close();
  }

  // ===== 3. Mobile 390x844 Production Preview Closed-Loop Verification =====
  const mobileCtx = await browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
  });
  const mobilePage = await mobileCtx.newPage();
  const mobileErrors = [];
  mobilePage.on('pageerror', (err) => mobileErrors.push(String(err)));

  await mobilePage.goto(`${BASE_URL}/?focusFast=1`, { waitUntil: 'domcontentloaded' });
  await waitForReady(mobilePage);

  // Pre-seed 1 revealed hint by running ?focusProgress=1? No, let's test mobile bar layout + open album after dusk unlock
  const mobileLayout = await mobilePage.evaluate(() => {
    const bar = document.querySelector('.ink-control-bar')?.getBoundingClientRect();
    const focus = document.querySelector('.ink-focus-bar')?.getBoundingClientRect();
    return {
      overflow: document.documentElement.scrollWidth > window.innerWidth,
      barLeft: bar?.left ?? -1,
      barRight: bar?.right ?? 9999,
      barTop: bar?.top ?? 0,
      focusBottom: focus?.bottom ?? 0,
    };
  });
  assert.equal(mobileLayout.overflow, false, '390x844 must have zero horizontal overflow');
  assert.ok(mobileLayout.barLeft >= 0 && mobileLayout.barRight <= 390, 'mobile bar inside 390px');
  assert.ok(mobileLayout.barTop > mobileLayout.focusBottom + 80, 'mobile focus & control bars do not overlap');

  // Run fast focus to completion on mobile to verify hint reveal + album on 390x844
  await mobilePage.locator('.ink-focus-bar .ink-btn-primary').click();
  await mobilePage.waitForFunction(
    () => globalThis.__JIANGNAN_DEBUG__.getFocusState().overlayOpen === true,
    { timeout: 22000 },
  );
  await waitMs(mobilePage, 300);
  await mobilePage.locator('.ink-focus-card-actions .ink-btn-outline').click();
  await waitMs(mobilePage, 260);
  await mobilePage.locator('[data-action="open-scenery-album"]').click();
  await waitMs(mobilePage, 280);

  const mobileAlbum = await mobilePage.evaluate(() => {
    const book = document.querySelector('.ink-album-book');
    const hinted = document.querySelectorAll('.ink-album-card.is-hinted').length;
    return {
      bookOverflow: book ? book.scrollWidth > book.clientWidth + 1 : true,
      hinted,
    };
  });
  assert.equal(mobileAlbum.bookOverflow, false, '390x844 album must have zero horizontal overflow');
  assert.ok(mobileAlbum.hinted >= 1, '390x844 album shows revealed hint after focus');
  assert.equal(mobileErrors.length, 0, `unexpected mobile errors: ${mobileErrors.join('; ')}`);

  // Shot 6: Mobile 390x844 closed-loop album with revealed hint
  await mobilePage.screenshot({
    path: path.join(OUT_DIR, '06-mobile-390x844-loop.png'),
  });
  await mobileCtx.close();

  console.log(
    `[step24-shots] PASS: 6 E2E shots captured on production preview (${genResult.label}), focus deferral + hint reveal + 35s hotspot gather/expire + 1600x1000 postcard + 390x844 mobile + zero-write debug isolation all verified.`,
  );
} finally {
  await browser.close();
  previewServer.httpServer.close();
}
