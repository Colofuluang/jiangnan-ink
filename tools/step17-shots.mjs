import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { createServer } from 'vite';

/** Reads PNG IHDR width & height without external dependencies. */
function readPngDimensions(buf) {
  assert.equal(buf.subarray(0, 8).toString('hex'), '89504e470d0a1a0a', 'valid PNG signature');
  return {
    width: buf.readUInt32BE(16),
    height: buf.readUInt32BE(20),
  };
}

export async function runStep17Shots({ launchBrowser, waitForSceneReady, waitFrames }) {
  const out = path.resolve('.context/step17-shots');
  await mkdir(out, { recursive: true });

  const server = await createServer({
    root: process.cwd(),
    logLevel: 'warn',
    server: { host: 'localhost', port: 4180, strictPort: true },
  });
  await server.listen();

  let browser;
  try {
    browser = await launchBrowser();
    const context = await browser.newContext({
      viewport: { width: 1440, height: 900 },
      deviceScaleFactor: 1,
      acceptDownloads: true,
    });
    await context.addInitScript(() => {
      const raf = globalThis.requestAnimationFrame.bind(globalThis);
      let simNow = performance.now();
      globalThis.__STEP17_ADVANCE__ = (ms) => {
        simNow += ms;
      };
      globalThis.requestAnimationFrame = (fn) => raf(() => fn(simNow));
    });
    const page = await context.newPage();
    const errors = [];
    const metrics = {};
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => {
      if (m.type() === 'error') errors.push(m.text());
    });

    // 1. Multi-layout 「另起一镇」 rotation + 1 grounding bake + Undo/Redo + inline confirm restore/clear
    await page.goto('http://localhost:4180/?town=default&build=1&time=day&weather=clear');
    await waitForSceneReady(page);
    await waitFrames(page, 6);
    const defaultHouseCount = await page.evaluate(() => globalThis.__JIANGNAN_DEBUG__.getTownStats().houseCount);
    const bakes0 = await page.evaluate(() => globalThis.__JIANGNAN_DEBUG__.getRenderingStats().staticBakes);

    // Click 「另起一镇」 -> Layout 1: 双河十字水镇
    await page.click('button[data-action="new-town"]');
    for (let i = 0; i < 6; i += 1) {
      await page.evaluate(() => globalThis.__STEP17_ADVANCE__(40));
      await waitFrames(page, 1);
    }
    const bakes1 = await page.evaluate(() => globalThis.__JIANGNAN_DEBUG__.getRenderingStats().staticBakes);
    assert.equal(bakes1 - bakes0, 1, '另起一镇 must trigger exactly 1 grounding bake');
    metrics.crossCanal = await page.evaluate(() => ({
      town: globalThis.__JIANGNAN_DEBUG__.getTownStats(),
      rendering: globalThis.__JIANGNAN_DEBUG__.getRenderingStats(),
    }));
    assert.ok(metrics.crossCanal.town.awningRouteCount >= 1 && metrics.crossCanal.town.hasPaintedBoatRoute);
    await page.screenshot({ path: `${out}/gen-cross-canal-day.png` });
    console.log('Captured gen-cross-canal-day.png');

    // Click 「另起一镇」 again -> Layout 2: 环湖孤洲古塔
    await page.click('button[data-action="new-town"]');
    for (let i = 0; i < 6; i += 1) {
      await page.evaluate(() => globalThis.__STEP17_ADVANCE__(40));
      await waitFrames(page, 1);
    }
    metrics.ringLakePagoda = await page.evaluate(() => ({
      town: globalThis.__JIANGNAN_DEBUG__.getTownStats(),
      rendering: globalThis.__JIANGNAN_DEBUG__.getRenderingStats(),
    }));
    assert.ok(metrics.ringLakePagoda.town.awningRouteCount >= 1 && metrics.ringLakePagoda.town.hasPaintedBoatRoute);
    await page.screenshot({ path: `${out}/gen-ring-lake-pagoda-day.png` });
    console.log('Captured gen-ring-lake-pagoda-day.png');

    // Click 「另起一镇」 third time -> Layout 3: 曲水茶街园林 + manual tweak (place pavilionHexagon)
    await page.click('button[data-action="new-town"]');
    for (let i = 0; i < 6; i += 1) {
      await page.evaluate(() => globalThis.__STEP17_ADVANCE__(40));
      await waitFrames(page, 1);
    }
    metrics.windingTeaGarden = await page.evaluate(() => ({
      town: globalThis.__JIANGNAN_DEBUG__.getTownStats(),
      rendering: globalThis.__JIANGNAN_DEBUG__.getRenderingStats(),
    }));
    assert.ok(metrics.windingTeaGarden.town.awningRouteCount >= 1 && metrics.windingTeaGarden.town.hasPaintedBoatRoute);
    await page.screenshot({ path: `${out}/gen-winding-tea-garden-day.png` });
    console.log('Captured gen-winding-tea-garden-day.png');

    // Test inline confirmation for 「清空」 and undo restoring previous town
    await page.click('button[data-action="clear-town"]');
    await waitFrames(page, 2);
    const confirmVisible = await page.locator('.ink-build-confirm').isVisible();
    assert.equal(confirmVisible, true, 'clear-town must show inline confirmation');
    await page.click('button[data-action="confirm-ok"]');
    for (let i = 0; i < 6; i += 1) {
      await page.evaluate(() => globalThis.__STEP17_ADVANCE__(40));
      await waitFrames(page, 1);
    }
    const emptyHouses = await page.evaluate(() => globalThis.__JIANGNAN_DEBUG__.getTownStats().houseCount);
    assert.equal(emptyHouses, 0, 'confirmed clear-town must empty all houses');

    // Undo clear -> Undo winding -> Undo ringLake -> Undo crossCanal -> back to default
    for (let i = 0; i < 4; i += 1) {
      const ok = await page.evaluate(() => globalThis.__JIANGNAN_DEBUG__.undo());
      assert.equal(ok, true, `undo step ${i + 1} must succeed`);
    }
    for (let i = 0; i < 6; i += 1) {
      await page.evaluate(() => globalThis.__STEP17_ADVANCE__(40));
      await waitFrames(page, 1);
    }
    const restoredHouses = await page.evaluate(() => globalThis.__JIANGNAN_DEBUG__.getTownStats().houseCount);
    assert.equal(restoredHouses, defaultHouseCount, '4 undos must restore default town cleanly');

    // 2. All 21 styles under tranquil focus state (?town=showcase&focusProgress=0.05&time=night): ZERO floating halos!
    await page.goto('http://localhost:4180/?town=showcase&cam=overview&time=night&weather=clear&focusProgress=0.05');
    await waitForSceneReady(page);
    await waitFrames(page, 8);
    metrics.focusTranquil = await page.evaluate(() => globalThis.__JIANGNAN_DEBUG__.getRenderingStats());
    assert.equal(
      metrics.focusTranquil.haloCount,
      0,
      `tranquil focus (0.05) across all 21 styles must have 0 visible halos, got ${metrics.focusTranquil.haloCount}`,
    );
    await page.screenshot({ path: `${out}/focus-tranquil-005.png` });
    console.log('Captured focus-tranquil-005.png (haloCount=0 verified across all 21 styles)');

    // 3. Focus growth awakening on generated crossCanal town at dusk (?town=crossCanal&focusProgress=1&time=dusk)
    await page.goto('http://localhost:4180/?town=crossCanal&cam=overview&time=dusk&weather=clear&focusProgress=1');
    await waitForSceneReady(page);
    await waitFrames(page, 8);
    // Dismiss completion modal to showcase the full awakened dusk town + 6 lanterns + chronicle inscription
    const continueBtn = page.locator('.ink-focus-overlay button', { hasText: '继续赏景' });
    if (await continueBtn.isVisible()) {
      await continueBtn.click();
      await waitFrames(page, 4);
    }
    metrics.focusAwakened = await page.evaluate(() => ({
      town: globalThis.__JIANGNAN_DEBUG__.getTownStats(),
      rendering: globalThis.__JIANGNAN_DEBUG__.getRenderingStats(),
    }));
    assert.ok(metrics.focusAwakened.rendering.haloCount > 0, 'awakened dusk focus town must illuminate halos');
    await page.screenshot({ path: `${out}/focus-awakened-dusk.png` });
    console.log('Captured focus-awakened-dusk.png', JSON.stringify(metrics.focusAwakened.rendering));

    // 4. Poem-to-scene grade linkage on v3.0 style
    await page.goto('http://localhost:4180/?town=crossCanal&cam=overview&time=day&weather=clear');
    await waitForSceneReady(page);
    await page.click('.ink-btn-poem');
    await page.fill('.ink-poem-textarea', '春水碧于天，画船听雨眠');
    await page.click('.ink-poem-actions .ink-btn-primary');
    await page.waitForTimeout(550);
    for (let i = 0; i < 14; i += 1) {
      await page.evaluate(() => globalThis.__STEP17_ADVANCE__(80));
      await waitFrames(page, 1);
    }
    const inscriptionTitle = await page.locator('.ink-inscription-title').textContent();
    assert.ok((inscriptionTitle ?? '').trim().length > 0, 'poem-to-scene must update inscription title');
    await page.screenshot({ path: `${out}/poem-to-scene-dusk-rain.png` });
    console.log('Captured poem-to-scene-dusk-rain.png');

    // 5. Real 1600x1000 Postcard export — Orthographic overview (day)
    await page.goto('http://localhost:4180/?town=ringLakePagoda&cam=overview&time=day&weather=clear');
    await waitForSceneReady(page);
    await waitFrames(page, 8);
    await page.click('.ink-btn-postcard');
    await page.waitForSelector('.ink-postcard-overlay:not([hidden])');
    const [dlOrtho] = await Promise.all([
      page.waitForEvent('download'),
      page.click('.ink-postcard-download'),
    ]);
    const orthoPath = `${out}/postcard-ortho-day.png`;
    await dlOrtho.saveAs(orthoPath);
    const orthoDims = readPngDimensions(await readFile(orthoPath));
    assert.deepEqual(orthoDims, { width: 1600, height: 1000 });
    console.log('Captured postcard-ortho-day.png (1600x1000 verified)');

    // 6. Real 1600x1000 Postcard export — Perspective bridge view (night + lanterns)
    await page.goto('http://localhost:4180/?town=default&cam=bridge&time=night&weather=clear&lanterns=6');
    await waitForSceneReady(page);
    await waitFrames(page, 8);
    await page.click('.ink-btn-postcard');
    await page.waitForSelector('.ink-postcard-overlay:not([hidden])');
    const [dlBridge] = await Promise.all([
      page.waitForEvent('download'),
      page.click('.ink-postcard-download'),
    ]);
    const bridgePath = `${out}/postcard-bridge-night.png`;
    await dlBridge.saveAs(bridgePath);
    const bridgeDims = readPngDimensions(await readFile(bridgePath));
    assert.deepEqual(bridgeDims, { width: 1600, height: 1000 });
    console.log('Captured postcard-bridge-night.png (1600x1000 verified)');

    // 7. Mobile 390x844 narrow-screen build mode + inline confirmation zero overlap / zero overflow
    const mobileCtx = await browser.newContext({
      viewport: { width: 390, height: 844 },
      deviceScaleFactor: 2,
    });
    await mobileCtx.addInitScript(() => {
      const raf = globalThis.requestAnimationFrame.bind(globalThis);
      const start = performance.now();
      globalThis.requestAnimationFrame = (fn) => raf(() => fn(start));
    });
    const mPage = await mobileCtx.newPage();
    mPage.on('pageerror', (e) => errors.push(`mobile: ${e.message}`));
    await mPage.goto('http://localhost:4180/?town=crossCanal&build=1&time=day&weather=clear');
    await waitForSceneReady(mPage);
    await mPage.click('button[data-action="clear-town"]');
    await waitFrames(mPage, 6);
    const mobileLayout = await mPage.evaluate(() => {
      const doc = globalThis.document.documentElement;
      const focus = globalThis.document.querySelector('.ink-focus-bar')?.getBoundingClientRect();
      const build = globalThis.document.querySelector('.ink-build-toolbar')?.getBoundingClientRect();
      const ctrl = globalThis.document.querySelector('.ink-control-bar')?.getBoundingClientRect();
      const confirm = globalThis.document.querySelector('.ink-build-confirm')?.getBoundingClientRect();
      return {
        overflowX: doc.scrollWidth > doc.clientWidth,
        scrollWidth: doc.scrollWidth,
        clientWidth: doc.clientWidth,
        focusBottom: focus?.bottom ?? 0,
        buildTop: build?.top ?? 0,
        buildBottom: build?.bottom ?? 0,
        ctrlTop: ctrl?.top ?? 0,
        confirmWidth: confirm?.width ?? 0,
        confirmLeft: confirm?.left ?? 0,
        confirmRight: confirm?.right ?? 0,
      };
    });
    assert.equal(mobileLayout.overflowX, false, `mobile must have zero horizontal overflow: ${JSON.stringify(mobileLayout)}`);
    assert.ok(mobileLayout.buildTop > mobileLayout.focusBottom, `toolbar must not overlap focus bar: ${JSON.stringify(mobileLayout)}`);
    assert.ok(mobileLayout.buildBottom <= mobileLayout.ctrlTop + 2, `toolbar must not overlap control bar: ${JSON.stringify(mobileLayout)}`);
    assert.ok(mobileLayout.confirmLeft >= 0 && mobileLayout.confirmRight <= 390, `confirm banner must stay inside 390px viewport: ${JSON.stringify(mobileLayout)}`);
    await mPage.screenshot({ path: `${out}/mobile-390x844-confirm.png` });
    console.log('Captured mobile-390x844-confirm.png', JSON.stringify(mobileLayout));
    await mobileCtx.close();

    metrics.mobileLayout = mobileLayout;
    await writeFile(`${out}/metrics.json`, JSON.stringify({ metrics, errors }, null, 2));
    assert.deepEqual(errors, [], `expected zero runtime errors, got: ${errors.join('; ')}`);
    await context.close();
  } finally {
    await browser?.close();
    await server.close();
  }
}
