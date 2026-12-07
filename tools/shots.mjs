import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import process from 'node:process';
import { chromium } from 'playwright';
import { createServer } from 'vite';

const ROOT_DIR = process.cwd();
const OUTPUT_DIR = path.join(ROOT_DIR, '.context', 'step4-shots');
const PORT = 4177;
const BASE_URL = `http://localhost:${PORT}`;

const SHOTS = [
  {
    name: 'focus-early-tranquil.png',
    query: '?cam=bridge&time=day&weather=clear&focusProgress=0.15',
  },
  {
    name: 'focus-mid-growth.png',
    query: '?cam=bridge&time=day&weather=clear&focusProgress=0.55',
  },
  {
    name: 'focus-mid-overview.png',
    query: '?cam=overview&time=day&weather=clear&focusProgress=0.55',
  },
  {
    name: 'focus-complete-overlay.png',
    query: '?cam=bridge&time=dusk&weather=rain&focusProgress=1',
  },
  {
    name: 'free-roam-day.png',
    query: '?cam=bridge&time=day&weather=clear',
  },
];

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

    const page = await browser.newPage({
      viewport: { width: 1440, height: 900 },
      deviceScaleFactor: 1,
    });

    const pageErrors = [];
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

    for (const shot of SHOTS) {
      const url = `${BASE_URL}/${shot.query}`;
      await page.goto(url, { waitUntil: 'domcontentloaded' });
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
      const outPath = path.join(OUTPUT_DIR, shot.name);
      await page.screenshot({ path: outPath });
      console.log(`Captured ${outPath}`);
    }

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
