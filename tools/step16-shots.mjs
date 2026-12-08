import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { createServer } from 'vite';

export async function runStep16Shots({ launchBrowser, waitForSceneReady, waitFrames }) {
  const out = path.resolve('.context/step16-shots');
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
    });
    await context.addInitScript(() => {
      const raf = globalThis.requestAnimationFrame.bind(globalThis);
      let simNow = performance.now();
      globalThis.__STEP16_ADVANCE__ = (ms) => {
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

    // 1. Default 32x32 grand scroll — daylight ortho overview
    await page.goto('http://localhost:4180/?town=default&cam=overview&time=day&weather=clear');
    await waitForSceneReady(page);
    await waitFrames(page, 8);
    await page.screenshot({ path: `${out}/default-scroll-day.png` });
    metrics.defaultDay = await page.evaluate(() => ({
      town: globalThis.__JIANGNAN_DEBUG__.getTownStats(),
      rendering: globalThis.__JIANGNAN_DEBUG__.getRenderingStats(),
    }));
    console.log('Captured default-scroll-day.png', JSON.stringify(metrics.defaultDay.rendering));

    // 1b. Bridge perspective golden axis check
    await page.goto('http://localhost:4180/?town=default&cam=bridge&time=day&weather=clear');
    await waitForSceneReady(page);
    await waitFrames(page, 8);
    await page.screenshot({ path: `${out}/default-scroll-bridge-day.png` });
    console.log('Captured default-scroll-bridge-day.png');

    // 2. Default 32x32 grand scroll — night ortho overview
    await page.goto('http://localhost:4180/?town=default&cam=overview&time=night&weather=clear&lanterns=6');
    await waitForSceneReady(page);
    await waitFrames(page, 8);
    await page.screenshot({ path: `${out}/default-scroll-night.png` });
    metrics.defaultNight = await page.evaluate(() => globalThis.__JIANGNAN_DEBUG__.getRenderingStats());
    assert.ok(metrics.defaultNight.haloCount > 0, 'night grand scroll must have visible halos');
    console.log('Captured default-scroll-night.png', JSON.stringify(metrics.defaultNight));

    // 3. Expanded grouped toolbar + 2-cell teahouse ghost preview
    await page.goto('http://localhost:4180/?town=default&build=1&time=day&weather=clear');
    await waitForSceneReady(page);
    await page.evaluate(() => {
      globalThis.__JIANGNAN_DEBUG__.setBuildTool({
        brush: 'house',
        houseVariant: 'teahouse',
        facing: 'S',
      });
      globalThis.__JIANGNAN_DEBUG__.previewCell(19, 11);
    });
    await waitFrames(page, 8);
    const teahouseHover = await page.evaluate(() => globalThis.__JIANGNAN_DEBUG__.getBuildState().hovered);
    assert.equal(teahouseHover?.valid, true, '2-cell teahouse ghost preview must be valid on open east bank');
    await page.screenshot({ path: `${out}/toolbar-expanded.png` });
    console.log('Captured toolbar-expanded.png');

    // 4. Context linkage live build test: drag-paint 3 watersideCorridors (1 undo + 1 bake!) + zigzagBridge + flatBridge + paifang + dock
    await page.goto('http://localhost:4180/?town=empty&build=1&time=day&weather=clear');
    await waitForSceneReady(page);
    await waitFrames(page, 6);
    const bakesBefore = await page.evaluate(() => globalThis.__JIANGNAN_DEBUG__.getRenderingStats().staticBakes);

    // Drag-paint 3 adjacent watersideCorridors along west waterfront col 14, rows 15..17
    const strokePainted = await page.evaluate(() => {
      globalThis.__JIANGNAN_DEBUG__.setBuildTool({
        brush: 'house',
        houseVariant: 'watersideCorridor',
        facing: 'E',
      });
      return globalThis.__JIANGNAN_DEBUG__.paintStroke([
        { col: 14, row: 15 },
        { col: 14, row: 16 },
        { col: 14, row: 17 },
      ]);
    });
    // Advance virtual clock past 0.34s pop animation so grounding settles and bakes once
    for (let i = 0; i < 12; i += 1) {
      await page.evaluate(() => globalThis.__STEP16_ADVANCE__(45));
      await waitFrames(page, 1);
    }
    const bakesAfterStroke = await page.evaluate(() => globalThis.__JIANGNAN_DEBUG__.getRenderingStats().staticBakes);
    assert.equal(strokePainted, 3, 'drag-paint stroke should place all 3 corridors');
    assert.equal(bakesAfterStroke - bakesBefore, 1, 'entire drag-paint stroke must trigger exactly 1 grounding bake');

    // Verify single-step undo reverts all 3 corridors at once, then redo restores all 3
    const undoOk = await page.evaluate(() => globalThis.__JIANGNAN_DEBUG__.undo());
    assert.equal(undoOk, true);
    const canUndoAgain = await page.evaluate(() => globalThis.__JIANGNAN_DEBUG__.getBuildState().canUndo);
    assert.equal(canUndoAgain, false, 'single undo must revert the entire 3-cell stroke');
    await page.evaluate(() => globalThis.__JIANGNAN_DEBUG__.redo());

    // Place zigzagBridge, flatBridge, paifang, dock across canal / bridgeheads
    await page.evaluate(() => {
      globalThis.__JIANGNAN_DEBUG__.setBuildTool({ brush: 'bridge', bridgeVariant: 'zigzagBridge', facing: 'E' });
      globalThis.__JIANGNAN_DEBUG__.applyCell(15, 16);
      globalThis.__JIANGNAN_DEBUG__.applyCell(16, 16);
      globalThis.__JIANGNAN_DEBUG__.setBuildTool({ brush: 'bridge', bridgeVariant: 'flatBridge', facing: 'E' });
      globalThis.__JIANGNAN_DEBUG__.applyCell(15, 18);
      globalThis.__JIANGNAN_DEBUG__.applyCell(16, 18);
      globalThis.__JIANGNAN_DEBUG__.setBuildTool({ brush: 'bridge', bridgeVariant: 'paifang', facing: 'S' });
      globalThis.__JIANGNAN_DEBUG__.applyCell(17, 16);
      globalThis.__JIANGNAN_DEBUG__.setBuildTool({ brush: 'bridge', bridgeVariant: 'dock', facing: 'S' });
      globalThis.__JIANGNAN_DEBUG__.applyCell(15, 14);
      globalThis.__JIANGNAN_DEBUG__.setCameraView([24, 15.5, 22], [1.5, 1.5, -2.5], 40);
    });
    for (let i = 0; i < 12; i += 1) {
      await page.evaluate(() => globalThis.__STEP16_ADVANCE__(45));
      await waitFrames(page, 1);
    }
    await waitFrames(page, 4);
    await page.screenshot({ path: `${out}/context-corridor-bridge-dock.png` });
    console.log('Captured context-corridor-bridge-dock.png (1-step undo & 1-bake stroke verified)');

    // 5. Mobile 390x844 narrow screen check with 屋宇 capsules expanded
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
    await mPage.goto('http://localhost:4180/?town=default&build=1&time=day&weather=clear');
    await waitForSceneReady(mPage);
    await mPage.evaluate(() => {
      globalThis.__JIANGNAN_DEBUG__.setBuildTool({ brush: 'house', houseVariant: 'teahouse' });
    });
    await waitFrames(mPage, 8);

    const mobileAudit = await mPage.evaluate(() => {
      const doc = globalThis.document;
      const win = globalThis.window;
      const docOverflow = doc.documentElement.scrollWidth > win.innerWidth;
      const focusRect = doc.querySelector('.ink-focus-bar')?.getBoundingClientRect();
      const buildRect = doc.querySelector('.ink-build-toolbar')?.getBoundingClientRect();
      const subEl = doc.querySelector('.ink-build-subrow');
      const subRect = subEl?.getBoundingClientRect();
      const ctrlRect = doc.querySelector('.ink-control-bar')?.getBoundingClientRect();
      const overlaps = (a, b) =>
        Boolean(a && b && !(a.right <= b.left || a.left >= b.right || a.bottom <= b.top || a.top >= b.bottom));
      return {
        innerWidth: win.innerWidth,
        scrollWidth: doc.documentElement.scrollWidth,
        docOverflow,
        subScrollable: Boolean(subEl && subEl.scrollWidth > subEl.clientWidth),
        subFitsViewport: Boolean(subRect && subRect.left >= 0 && subRect.right <= win.innerWidth + 0.5),
        buildOverlapsControl: overlaps(buildRect, ctrlRect),
        buildOverlapsFocus: overlaps(buildRect, focusRect),
      };
    });
    console.log('Mobile 390x844 audit:', JSON.stringify(mobileAudit));
    assert.equal(mobileAudit.docOverflow, false, 'mobile page must have zero horizontal overflow');
    assert.equal(mobileAudit.subFitsViewport, true, 'secondary capsule bar must fit within viewport');
    assert.equal(mobileAudit.subScrollable, true, 'house capsule bar must scroll smoothly on 390px');
    assert.equal(mobileAudit.buildOverlapsControl, false, 'build toolbar must not overlap bottom control bar');
    assert.equal(mobileAudit.buildOverlapsFocus, false, 'build toolbar must not overlap top focus bar');

    await mPage.screenshot({ path: `${out}/mobile-390x844.png` });
    console.log('Captured mobile-390x844.png');

    await writeFile(
      `${out}/capture.json`,
      JSON.stringify({ metrics, mobileAudit, errors }, null, 2),
    );
    assert.deepEqual(errors, [], 'zero console/page errors');
    await mobileCtx.close();
    await context.close();
  } finally {
    await browser?.close();
    await server.close();
  }
}
