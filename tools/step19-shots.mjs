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
      ctx.fillText(`Step 18 (before)  vs  Step 19 (after) — ${heading}`, 16, headerH / 2);
      ctx.drawImage(leftImg, 0, headerH);
      ctx.drawImage(rightImg, leftImg.width + gap, headerH);
      return canvas.toDataURL('image/png').split(',')[1];
    },
    { leftSrc: beforeUrl, rightSrc: afterUrl, heading: title },
  );
  await writeFile(outPath, Buffer.from(mergedBase64, 'base64'));
}

export const STEP19_SHOTS = [
  {
    name: 'stone-lantern-close-day.png',
    label: '中式石灯白日近景',
    url: '/?town=showcase&time=day&weather=clear',
    camera: [[1.2, 3.3, 35.6], [-3.0, 1.9, 30.0], 34],
  },
  {
    name: 'stone-lantern-night.png',
    label: '中式石灯夜景暖光晕',
    url: '/?town=showcase&time=night&weather=clear',
    camera: [[1.2, 3.3, 35.6], [-3.0, 1.9, 30.0], 34],
  },
  {
    name: 'taihu-rock-close.png',
    label: '太湖石瘦皱漏透近景',
    url: '/?town=showcase&time=day&weather=clear',
    camera: [[-7.0, 3.1, 38.8], [-9.0, 2.05, 30.0], 36],
  },
  {
    name: 'ground-street-close.png',
    label: '地表去停车场窄石板带与草地近景',
    url: '/?town=default&cam=bridge&time=day&weather=clear',
    camera: [[-48.5, 15.5, 15.5], [-40.0, 1.0, -3.0], 40],
  },
  {
    name: 'props-close.png',
    label: '街巷庭院生活小物近景',
    url: '/?town=default&cam=bridge&time=day&weather=clear',
    camera: [[-46.5, 8.2, 11.5], [-42.5, 1.1, 1.0], 38],
  },
  {
    name: 'accent-colors-close.png',
    label: '戏台牌坊茶楼矿物色点睛',
    url: '/?town=showcase&time=day&weather=clear',
    camera: [[-3.5, 10.6, 26.8], [-5.0, 2.8, 0.0], 44],
  },
  {
    name: 'default-overview-day.png',
    label: '默认画卷白日总览',
    url: '/?town=default&cam=overview&time=day&weather=clear',
    camera: null,
  },
];

export async function runStep19Shots({ beforeOnly = false } = {}) {
  const out = path.resolve('.context/step19-shots');
  const beforeDir = path.join(out, 'before');
  const targetDir = beforeOnly ? beforeDir : out;
  await mkdir(targetDir, { recursive: true });
  await mkdir(beforeDir, { recursive: true });

  const server = await createServer({
    root: process.cwd(),
    logLevel: 'warn',
    server: { host: 'localhost', port: 4183, strictPort: true },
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
    await context.addInitScript(() => {
      const raf = globalThis.requestAnimationFrame.bind(globalThis);
      const start = performance.now();
      globalThis.requestAnimationFrame = (fn) => raf(() => fn(start));
    });
    const page = await context.newPage();
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => {
      if (m.type() === 'error') errors.push(m.text());
    });

    for (const shot of STEP19_SHOTS) {
      await page.goto(`http://localhost:4183${shot.url}`);
      await waitForSceneReady(page);
      if (shot.camera) {
        await page.evaluate((cam) => globalThis.__JIANGNAN_DEBUG__.setCameraView(...cam), shot.camera);
      }
      await waitFrames(page, 8);
      await page.screenshot({ path: path.join(targetDir, shot.name) });
      const stats = await page.evaluate(() => ({
        town: globalThis.__JIANGNAN_DEBUG__.getTownStats(),
        rendering: globalThis.__JIANGNAN_DEBUG__.getRenderingStats(),
      }));
      metrics[shot.name] = stats;
      console.log(
        `[${beforeOnly ? 'BEFORE' : 'AFTER'}] ${shot.name}: drawCalls=${stats.rendering.drawCalls}, staticBakes=${stats.rendering.staticBakes}, halos=${stats.rendering.haloCount}, batches=${stats.town.batches}, instances=${stats.town.instances}`,
      );
    }

    if (!beforeOnly) {
      // Verify tranquil focus state has 0 floating halos (including stone lanterns & props hidden)
      await page.goto('http://localhost:4183/?town=showcase&time=night&weather=clear&focusProgress=0.05');
      await waitForSceneReady(page);
      await waitFrames(page, 8);
      const tranquilShowcaseHalos = await page.evaluate(
        () => globalThis.__JIANGNAN_DEBUG__.getRenderingStats().haloCount,
      );
      assert.equal(tranquilShowcaseHalos, 0, 'tranquil focus showcase must have 0 floating halos');

      await page.goto('http://localhost:4183/?town=default&time=night&weather=clear&focusProgress=0.05');
      await waitForSceneReady(page);
      await waitFrames(page, 8);
      const tranquilDefaultHalos = await page.evaluate(
        () => globalThis.__JIANGNAN_DEBUG__.getRenderingStats().haloCount,
      );
      assert.equal(tranquilDefaultHalos, 0, 'tranquil focus default town must have 0 floating halos');
      metrics.tranquilHalos = { showcase: tranquilShowcaseHalos, default: tranquilDefaultHalos };
      console.log(`Tranquil focus halo check: showcase=${tranquilShowcaseHalos}, default=${tranquilDefaultHalos}`);

      // Also verify dusk accent colors & painted boat bridge view (no visual regression)
      await page.goto('http://localhost:4183/?town=default&cam=bridge&time=day&weather=clear');
      await waitForSceneReady(page);
      await waitFrames(page, 8);
      await page.screenshot({ path: path.join(out, 'default-bridge-day.png') });
      metrics['default-bridge-day.png'] = await page.evaluate(() => ({
        town: globalThis.__JIANGNAN_DEBUG__.getTownStats(),
        rendering: globalThis.__JIANGNAN_DEBUG__.getRenderingStats(),
      }));

      // Stitch before/after side-by-side comparisons for all 7 shots
      for (const shot of STEP19_SHOTS) {
        const bPath = path.join(beforeDir, shot.name);
        const aPath = path.join(out, shot.name);
        if (existsSync(bPath) && existsSync(aPath)) {
          await stitchComparison(
            page,
            bPath,
            aPath,
            path.join(out, `compare-${shot.name}`),
            shot.label,
          );
          console.log(`Stitched compare-${shot.name}`);
        }
      }
    }

    assert.deepEqual(errors, [], `unexpected runtime/console errors: ${errors.join('; ')}`);
    await writeFile(
      path.join(out, beforeOnly ? 'metrics-before.json' : 'metrics-after.json'),
      JSON.stringify(metrics, null, 2),
    );
    console.log(`Step 19 ${beforeOnly ? 'before baseline' : 'after & comparison'} capture complete!`);
  } finally {
    if (browser) await browser.close();
    await server.close();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const beforeOnly = process.argv.includes('--before');
  await runStep19Shots({ beforeOnly });
}
