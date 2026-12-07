import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import process from 'node:process';
import { chromium } from 'playwright';
import { createServer } from 'vite';

const ROOT_DIR = process.cwd();
const OUTPUT_DIR = path.join(ROOT_DIR, '.context', 'step6-shots');
const PORT = 4177;
const BASE_URL = `http://localhost:${PORT}`;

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

async function waitForPostcardReady(page) {
  await page.waitForSelector('.ink-postcard-overlay:not([hidden])');
  await page.waitForFunction(() => {
    const img = globalThis.document.querySelector('.ink-postcard-preview');
    const btn = globalThis.document.querySelector('.ink-postcard-download');
    return (
      img instanceof globalThis.HTMLImageElement &&
      img.complete &&
      img.naturalWidth === 1600 &&
      img.naturalHeight === 1000 &&
      btn instanceof globalThis.HTMLButtonElement &&
      !btn.disabled
    );
  });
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
      acceptDownloads: true,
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

    // 1. Desktop (1440x900): Day postcard modal preview + actual downloaded Day PNG
    await page.goto(`${BASE_URL}/?cam=bridge&time=day&weather=clear`, {
      waitUntil: 'domcontentloaded',
    });
    await waitForSceneReady(page);

    await page.click('.ink-btn-postcard');
    await waitForPostcardReady(page);

    const modalShotPath = path.join(OUTPUT_DIR, 'postcard-modal-day.png');
    await page.screenshot({ path: modalShotPath });
    console.log(`Captured ${modalShotPath}`);

    const [dayDownload] = await Promise.all([
      page.waitForEvent('download'),
      page.click('.ink-postcard-download'),
    ]);
    const dayExportPath = path.join(OUTPUT_DIR, 'postcard-export-day.png');
    await dayDownload.saveAs(dayExportPath);
    console.log(`Saved exported postcard ${dayExportPath}`);

    // Verify Escape closes modal cleanly
    await page.keyboard.press('Escape');
    await page.waitForSelector('.ink-postcard-overlay[hidden]', {
      state: 'attached',
    });

    // 2. Desktop (1440x900): Night poem scene + actual downloaded Night PNG
    const nightPoem = encodeURIComponent('姑苏城外寒山寺，夜半钟声到客船');
    await page.goto(`${BASE_URL}/?cam=bridge&poem=${nightPoem}`, {
      waitUntil: 'domcontentloaded',
    });
    await waitForSceneReady(page);

    await page.click('.ink-btn-postcard');
    await waitForPostcardReady(page);

    const [nightDownload] = await Promise.all([
      page.waitForEvent('download'),
      page.click('.ink-postcard-download'),
    ]);
    const nightExportPath = path.join(OUTPUT_DIR, 'postcard-export-night.png');
    await nightDownload.saveAs(nightExportPath);
    console.log(`Saved exported postcard ${nightExportPath}`);

    // 3. Mobile narrow viewport (390x844): Verify no overlap, no horizontal overflow, inscription collapsed by default
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`${BASE_URL}/?cam=bridge&time=day&weather=clear`, {
      waitUntil: 'domcontentloaded',
    });
    await waitForSceneReady(page);

    const layoutCheck = await page.evaluate(() => {
      const vw = globalThis.window.innerWidth;
      const vh = globalThis.window.innerHeight;
      const doc = globalThis.document;
      const focusEl = doc.querySelector('.ink-focus-bar');
      const controlEl = doc.querySelector('.ink-control-bar');
      const inscriptionEl = doc.querySelector('.ink-inscription');
      const inscriptionBody = doc.querySelector('.ink-inscription-body');

      const focusRect = focusEl?.getBoundingClientRect();
      const controlRect = controlEl?.getBoundingClientRect();
      const inscRect = inscriptionEl?.getBoundingClientRect();

      const hasHorizontalOverflow =
        doc.documentElement.scrollWidth > vw + 1 ||
        (focusRect ? focusRect.right > vw + 1 || focusRect.left < -1 : true) ||
        (controlRect
          ? controlRect.right > vw + 1 || controlRect.left < -1
          : true);

      const topBottomOverlap =
        focusRect && controlRect ? focusRect.bottom >= controlRect.top : true;
      const focusInscOverlap =
        focusRect && inscRect ? focusRect.bottom > inscRect.top : true;
      const inscriptionCollapsed =
        inscriptionBody instanceof globalThis.HTMLElement
          ? inscriptionBody.hidden
          : false;

      return {
        vw,
        vh,
        hasHorizontalOverflow,
        topBottomOverlap,
        focusInscOverlap,
        inscriptionCollapsed,
        focusBottom: focusRect?.bottom ?? -1,
        inscTop: inscRect?.top ?? -1,
        controlTop: controlRect?.top ?? -1,
      };
    });

    console.log('Mobile 390x844 layout check:', JSON.stringify(layoutCheck));

    if (
      layoutCheck.hasHorizontalOverflow ||
      layoutCheck.topBottomOverlap ||
      layoutCheck.focusInscOverlap ||
      !layoutCheck.inscriptionCollapsed
    ) {
      throw new Error(
        `Mobile 390x844 layout check failed: ${JSON.stringify(layoutCheck)}`,
      );
    }

    const mobileShotPath = path.join(OUTPUT_DIR, 'mobile-390x844-day.png');
    await page.screenshot({ path: mobileShotPath });
    console.log(`Captured ${mobileShotPath}`);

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
