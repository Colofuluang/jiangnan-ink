import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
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
  await page.waitForFunction(() => globalThis.__JIANGNAN_READY__ === true, { timeout: 15000 });
  await page.evaluate(
    () => new Promise((r) => globalThis.requestAnimationFrame(() => globalThis.requestAnimationFrame(r))),
  );
}

async function waitFrames(page, n = 6) {
  await page.evaluate(
    (count) =>
      new Promise((resolve) => {
        let left = count;
        const step = () => {
          left -= 1;
          if (left <= 0) resolve();
          else globalThis.requestAnimationFrame(step);
        };
        globalThis.requestAnimationFrame(step);
      }),
    n,
  );
}

async function stitchComparison(page, beforePath, afterPath, outPath, title) {
  const [beforeBuf, afterBuf] = await Promise.all([
    readFile(beforePath),
    readFile(afterPath),
  ]);
  const beforeUrl = `data:image/png;base64,${beforeBuf.toString('base64')}`;
  const afterUrl = `data:image/png;base64,${afterBuf.toString('base64')}`;

  const mergedBase64 = await page.evaluate(
    async ({ leftSrc, rightSrc, heading }) => {
      const loadImg = (src) =>
        new Promise((resolve, reject) => {
          const img = new globalThis.Image();
          img.onload = () => resolve(img);
          img.onerror = reject;
          img.src = src;
        });
      const [leftImg, rightImg] = await Promise.all([loadImg(leftSrc), loadImg(rightSrc)]);
      const gap = 16;
      const headerH = 44;
      const w = leftImg.width + rightImg.width + gap;
      const h = Math.max(leftImg.height, rightImg.height) + headerH;
      const canvas = globalThis.document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#f4efe6';
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = '#262321';
      ctx.font = 'bold 20px sans-serif';
      ctx.textBaseline = 'middle';
      ctx.fillText(`v3.0 (before)  vs  Step 18 (after) — ${heading}`, 16, headerH / 2);
      ctx.drawImage(leftImg, 0, headerH);
      ctx.drawImage(rightImg, leftImg.width + gap, headerH);
      return canvas.toDataURL('image/png').split(',')[1];
    },
    { leftSrc: beforeUrl, rightSrc: afterUrl, heading: title },
  );
  await writeFile(outPath, Buffer.from(mergedBase64, 'base64'));
}

export async function runStep18Shots() {
  const out = path.resolve('.context/step18-shots');
  const beforeDir = path.join(out, 'before');
  await mkdir(out, { recursive: true });

  const server = await createServer({
    root: process.cwd(),
    logLevel: 'warn',
    server: { host: 'localhost', port: 4182, strictPort: true },
  });
  await server.listen();

  let browser;
  const errors = [];
  const metrics = {};

  try {
    browser = await launchBrowser();
    const context = await browser.newContext({
      viewport: { width: 1440, height: 900 },
      deviceScaleFactor: 1,
    });
    const page = await context.newPage();
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => {
      if (m.type() === 'error') errors.push(m.text());
    });

    // 1. default-overview-day.png
    await page.goto('http://localhost:4182/?town=default&cam=overview&time=day&weather=clear');
    await waitForSceneReady(page);
    await waitFrames(page, 6);
    metrics.defaultOverview = await page.evaluate(() => ({
      town: globalThis.__JIANGNAN_DEBUG__.getTownStats(),
      rendering: globalThis.__JIANGNAN_DEBUG__.getRenderingStats(),
      ortho: globalThis.__JIANGNAN_DEBUG__.getOrthoFramingState(),
    }));
    await page.screenshot({ path: path.join(out, 'default-overview-day.png') });
    console.log('Captured default-overview-day.png', JSON.stringify({
      drawCalls: metrics.defaultOverview.rendering.drawCalls,
      staticBakes: metrics.defaultOverview.rendering.staticBakes,
      zoom: Number(metrics.defaultOverview.ortho.zoom.toFixed(3)),
      shortOcc: Number((metrics.defaultOverview.ortho.framing?.shortSideOccupancy ?? 0).toFixed(3)),
    }));

    // 2. default-build-mode.png + verify ordinary placement does NOT reframe & new-town eases smoothly
    await page.goto('http://localhost:4182/?town=default&build=1&time=day&weather=clear');
    await waitForSceneReady(page);
    await waitFrames(page, 6);
    metrics.defaultBuild = await page.evaluate(() => ({
      rendering: globalThis.__JIANGNAN_DEBUG__.getRenderingStats(),
      ortho: globalThis.__JIANGNAN_DEBUG__.getOrthoFramingState(),
    }));
    await page.screenshot({ path: path.join(out, 'default-build-mode.png') });
    console.log('Captured default-build-mode.png');

    // Verify single-cell placement does NOT trigger auto-reframe
    const beforePlace = await page.evaluate(() => globalThis.__JIANGNAN_DEBUG__.getOrthoFramingState());
    await page.evaluate(() => {
      globalThis.__JIANGNAN_DEBUG__.setBuildTool({ brush: 'foliage', foliageVariant: 'lotus' });
      globalThis.__JIANGNAN_DEBUG__.applyCell(14, 9);
    });
    await waitFrames(page, 4);
    const afterPlace = await page.evaluate(() => globalThis.__JIANGNAN_DEBUG__.getOrthoFramingState());
    assert.equal(afterPlace.isTransitioning, false, 'ordinary placement must NOT start camera transition');
    assert.ok(
      Math.abs(afterPlace.zoom - beforePlace.zoom) < 1e-4,
      'ordinary placement must NOT jump ortho zoom',
    );

    // Verify new-town triggers smooth ease transition (position + zoom), and wheel interrupts immediately
    await page.click('button[data-action="new-town"]');
    await waitFrames(page, 2);
    const duringEase = await page.evaluate(() => globalThis.__JIANGNAN_DEBUG__.getOrthoFramingState());
    assert.equal(duringEase.isTransitioning, true, 'new-town must start smooth ease transition');
    await page.mouse.move(720, 450);
    await page.mouse.wheel(0, 120);
    await waitFrames(page, 2);
    const afterInterrupt = await page.evaluate(() => globalThis.__JIANGNAN_DEBUG__.getOrthoFramingState());
    assert.equal(afterInterrupt.isTransitioning, false, 'wheel input must interrupt camera transition immediately');
    assert.ok(afterInterrupt.minZoom <= 0.55, 'minZoom must allow zooming out to full 32x32 platform');

    // 3. default-bridge-day.png (sightline regression check: arch bridge + distant pagoda)
    await page.goto('http://localhost:4182/?town=default&cam=bridge&time=day&weather=clear');
    await waitForSceneReady(page);
    await waitFrames(page, 6);
    await page.screenshot({ path: path.join(out, 'default-bridge-day.png') });
    console.log('Captured default-bridge-day.png (bridge sightline check)');

    // 4-6. Three generated layouts
    const genCases = [
      ['gen-cross-canal.png', 'crossCanal', 'genCrossCanal'],
      ['gen-ring-lake.png', 'ringLakePagoda', 'genRingLake'],
      ['gen-tea-garden.png', 'windingTeaGarden', 'genTeaGarden'],
    ];
    for (const [file, townKey, metricKey] of genCases) {
      await page.goto(`http://localhost:4182/?town=${townKey}&cam=overview&time=day&weather=clear`);
      await waitForSceneReady(page);
      await waitFrames(page, 6);
      metrics[metricKey] = await page.evaluate(() => ({
        town: globalThis.__JIANGNAN_DEBUG__.getTownStats(),
        rendering: globalThis.__JIANGNAN_DEBUG__.getRenderingStats(),
        ortho: globalThis.__JIANGNAN_DEBUG__.getOrthoFramingState(),
      }));
      await page.screenshot({ path: path.join(out, file) });
      console.log(`Captured ${file}`, JSON.stringify({
        drawCalls: metrics[metricKey].rendering.drawCalls,
        staticBakes: metrics[metricKey].rendering.staticBakes,
        zoom: Number(metrics[metricKey].ortho.zoom.toFixed(3)),
        shortOcc: Number((metrics[metricKey].ortho.framing?.shortSideOccupancy ?? 0).toFixed(3)),
      }));
    }

    // 7. zigzag-bridge-close.png (exact same 3-cell setup & camera as v3.0 baseline -> 5-bend continuous zigzag!)
    await page.goto('http://localhost:4182/?town=empty&cam=bridge&time=day&weather=clear');
    await waitForSceneReady(page);
    await page.evaluate(() => {
      const dbg = globalThis.__JIANGNAN_DEBUG__;
      dbg.setBuildTool({ brush: 'terrain', terrainVariant: 'water' });
      for (let r = 14; r <= 18; r += 1) {
        dbg.applyCell(14, r);
      }
      dbg.setBuildTool({ brush: 'bridge', bridgeVariant: 'zigzagBridge', facing: 'E' });
      dbg.applyCell(14, 16);
      dbg.applyCell(15, 16);
      dbg.applyCell(16, 16);
      dbg.setBuildTool({ brush: 'foliage', foliageVariant: 'lotus' });
      dbg.applyCell(14, 15);
      dbg.applyCell(16, 17);
      dbg.setCameraView([-17, 13.5, 10], [-3, 0.8, -6], 36);
    });
    await waitFrames(page, 8);
    await page.screenshot({ path: path.join(out, 'zigzag-bridge-close.png') });
    console.log('Captured zigzag-bridge-close.png');

    // 8. mobile-390x844.png
    const mobileCtx = await browser.newContext({
      viewport: { width: 390, height: 844 },
      deviceScaleFactor: 2,
      isMobile: true,
      hasTouch: true,
    });
    const mPage = await mobileCtx.newPage();
    mPage.on('pageerror', (e) => errors.push(e.message));
    await mPage.goto('http://localhost:4182/?town=default&cam=overview&time=day&weather=clear');
    await waitForSceneReady(mPage);
    await waitFrames(mPage, 6);
    metrics.mobile390 = await mPage.evaluate(() => ({
      ortho: globalThis.__JIANGNAN_DEBUG__.getOrthoFramingState(),
      overflowX: globalThis.document.documentElement.scrollWidth > globalThis.window.innerWidth,
    }));
    assert.equal(metrics.mobile390.overflowX, false, 'mobile 390x844 must have zero horizontal overflow');
    await mPage.screenshot({ path: path.join(out, 'mobile-390x844.png') });
    console.log('Captured mobile-390x844.png', JSON.stringify({
      zoom: Number(metrics.mobile390.ortho.zoom.toFixed(3)),
      shortOcc: Number((metrics.mobile390.ortho.framing?.shortSideOccupancy ?? 0).toFixed(3)),
    }));
    await mobileCtx.close();

    // 9. Stitch all 7 side-by-side v3.0 vs Step 18 comparison images
    const compareList = [
      ['default-overview-day.png', '默认画卷俯瞰'],
      ['default-build-mode.png', '默认画卷营造模式'],
      ['mobile-390x844.png', '390×844 竖屏自适应构图'],
      ['gen-cross-canal.png', '双河十字水镇'],
      ['gen-ring-lake.png', '环湖孤洲古塔'],
      ['gen-tea-garden.png', '曲水茶街园林'],
      ['zigzag-bridge-close.png', '三格连续五折曲桥近景'],
    ];
    for (const [file, label] of compareList) {
      const bPath = path.join(beforeDir, file);
      const aPath = path.join(out, file);
      if (existsSync(bPath) && existsSync(aPath)) {
        await stitchComparison(
          page,
          bPath,
          aPath,
          path.join(out, `compare-${file}`),
          label,
        );
        console.log(`Stitched compare-${file}`);
      }
    }

    assert.deepEqual(errors, [], `unexpected runtime/console errors: ${errors.join('; ')}`);
    await writeFile(path.join(out, 'metrics.json'), JSON.stringify(metrics, null, 2));
    console.log('Step 18 shots & comparisons complete! Zero runtime errors.');
  } finally {
    if (browser) await browser.close();
    await server.close();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await runStep18Shots();
}
