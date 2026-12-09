/* global window, document */
import assert from 'node:assert/strict';
import { mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';
import { preview } from 'vite';

const out = path.resolve('.context/step35-shots');
mkdirSync(out, { recursive: true });

const report = {
  checks: [],
  shots: [],
  errors: [],
  autonomyLoadedOnDefaultHome: false,
  autonomyLoadedOnPreview: false,
  metrics: {},
  chunks: [],
};

const check = (name, ok) => {
  assert.ok(ok, name);
  report.checks.push(name);
  console.log('PASS', name);
};

const server = await preview({ preview: { host: '127.0.0.1', port: 4197, strictPort: true } });
let browser;
try {
  browser = await chromium.launch({
    executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    headless: true,
    args: ['--ignore-gpu-blocklist', '--enable-gpu', '--use-angle=metal'],
  });
} catch {
  browser = await chromium.launch({
    headless: true,
    args: ['--single-process', '--use-gl=angle', '--use-angle=swiftshader'],
  });
}

const makeContext = async (viewport = { width: 1440, height: 900 }, dpr = 1) => {
  const context = await browser.newContext({ viewport, deviceScaleFactor: dpr });
  await context.addInitScript(() => {
    window.__STEP35_WRITES__ = [];
    for (const method of ['setItem', 'removeItem', 'clear']) {
      const original = Storage.prototype[method];
      Storage.prototype[method] = function (...args) {
        if (this === window.localStorage) {
          window.__STEP35_WRITES__.push({ method, key: args[0] });
        }
        return original.apply(this, args);
      };
    }
    const request = window.requestAnimationFrame.bind(window);
    window.performance.now = () => 1000;
    window.__STEP35_FRAME__ = 0;
    window.requestAnimationFrame = (cb) =>
      request(() => {
        window.__STEP35_FRAME__ = Math.min(120, window.__STEP35_FRAME__ + 1);
        cb(1000 + window.__STEP35_FRAME__ * 16.6666667);
      });
  });
  const page = await context.newPage();
  page.on('pageerror', (e) => report.errors.push(String(e)));
  page.on('console', (m) => {
    if (m.type() === 'error') report.errors.push(m.text());
  });
  return { context, page };
};

const go = async (page, query) => {
  await page.goto('http://127.0.0.1:4197/' + query);
  await page.waitForFunction(() => window.__JIANGNAN_READY__ === true);
};

const saveDataUrl = (url, file) =>
  writeFileSync(path.join(out, file), Buffer.from(url.split(',')[1], 'base64'));

const specs = [
  {
    file: '01-windingCanal-marketOpera-150.png',
    label: '曲水穿镇 × 市井茶戏（150 步 · 暮色）',
    query:
      '?mode=autonomy&autonomyPreviewSteps=150&waterway=windingCanal&personality=marketOpera&autonomySeed=suzhou-market-35&outline=1&time=dusk&season=spring&festival=none',
  },
  {
    file: '02-clearLakeIslet-secludedGarden-150.png',
    label: '澄湖孤洲 × 隐逸园林（150 步 · 晴昼）',
    query:
      '?mode=autonomy&autonomyPreviewSteps=150&waterway=clearLakeIslet&personality=secludedGarden&autonomySeed=xihu-garden-35&outline=1&time=day&season=spring&festival=none',
  },
  {
    file: '03-twinStreams-bridgeWaterway-150.png',
    label: '双溪汇湾 × 百桥水运（150 步 · 暮色）',
    query:
      '?mode=autonomy&autonomyPreviewSteps=150&waterway=twinStreams&personality=bridgeWaterway&autonomySeed=wuzhen-bridge-35&outline=1&time=dusk&season=spring&festival=none',
  },
];

try {
  // 1. Default homepage MUST NOT load the autonomy chunk
  {
    const { context, page } = await makeContext();
    const loadedUrls = [];
    page.on('response', (res) => {
      if (res.url().includes('/assets/') && res.url().endsWith('.js')) {
        loadedUrls.push(res.url());
      }
    });
    await go(page, '');
    report.autonomyLoadedOnDefaultHome = loadedUrls.some((u) => /autonomy-[^/]+\.js/.test(u));
    check('default homepage does NOT preload autonomy chunk', !report.autonomyLoadedOnDefaultHome);
    await context.close();
  }

  // 2. Seed 3-save sentinels and capture the 3 distinct 150-step snapshots + verify clamping & zero-write
  {
    const { context, page } = await makeContext();
    const previewUrls = [];
    page.on('response', (res) => {
      if (res.url().includes('/assets/') && res.url().endsWith('.js')) {
        previewUrls.push(res.url());
      }
    });

    // Seed sentinels on origin first
    await go(page, '?outline=1&cam=overview');
    const sentinels = await page.evaluate(() => ({
      'jiangnan-ink:world:v3': JSON.stringify(window.__JIANGNAN_DEBUG__.getWorldSnapshot()),
      'jiangnan-ink:scenery': JSON.stringify({ version: 1, gridSize: 40, found: {}, hints: [] }),
      'jiangnan-ink:autonomy:v1': '{"sentinel":"step35-autonomy-save-untouched"}',
    }));
    await page.evaluate((s) => {
      for (const [k, v] of Object.entries(s)) {
        window.localStorage.setItem(k, v);
      }
    }, sentinels);

    for (const spec of specs) {
      await go(page, spec.query);
      await page.waitForFunction(() => window.__STEP35_FRAME__ === 120);
      const shot = await page.evaluate(() => {
        const d = window.__JIANGNAN_DEBUG__;
        d.setOutlineEnabled(d.getOutlineStats().enabled);
        return {
          png: document.querySelector('canvas').toDataURL(),
          autonomy: d.getAutonomyPreviewStats(),
          town: d.getTownStats(),
          render: d.getRenderingStats(),
          outline: d.getOutlineStats(),
          writes: window.__STEP35_WRITES__,
          storage: { ...window.localStorage },
        };
      });
      saveDataUrl(shot.png, spec.file);
      report.shots.push(spec.file);
      report.metrics[spec.file] = {
        autonomy: shot.autonomy,
        town: shot.town,
        render: shot.render,
        outline: shot.outline,
        writesCount: shot.writes.length,
      };
      check(
        `${spec.file}: 150 steps evolved, staticBakes=1, zero writes, 3 saves preserved`,
        shot.autonomy !== null &&
          shot.autonomy.step === 150 &&
          shot.render.staticBakes === 1 &&
          shot.writes.length === 0 &&
          Object.entries(sentinels).every(([k, v]) => shot.storage[k] === v),
      );
    }

    // Clamp & whitelist check in live browser (?autonomyPreviewSteps=999999&waterway=bad&personality=hack)
    await go(page, '?mode=autonomy&autonomyPreviewSteps=999999&waterway=bad&personality=hack&autonomySeed=clamp-test');
    const clampState = await page.evaluate(() => ({
      autonomy: window.__JIANGNAN_DEBUG__.getAutonomyPreviewStats(),
      writes: window.__STEP35_WRITES__,
      storage: { ...window.localStorage },
    }));
    check(
      'clamped huge steps (999999 -> <=300) and invalid enums with zero writes and 3 saves preserved',
      clampState.autonomy !== null &&
        clampState.autonomy.step <= 300 &&
        clampState.writes.length === 0 &&
        Object.entries(sentinels).every(([k, v]) => clampState.storage[k] === v),
    );

    report.autonomyLoadedOnPreview = previewUrls.some((u) => /autonomy-[^/]+\.js/.test(u));
    check('autonomy chunk loads lazily on ?mode=autonomy', report.autonomyLoadedOnPreview);

    // Compose 3-up comparison strip for quick visual review
    const combined = await page.evaluate(
      async (items) => {
        const imgs = await Promise.all(
          items.map(
            (item) =>
              new Promise((resolve) => {
                const img = new window.Image();
                img.onload = () => resolve({ img, label: item.label });
                img.src = item.src;
              }),
          ),
        );
        const w = imgs[0].img.width;
        const h = imgs[0].img.height;
        const c = document.createElement('canvas');
        c.width = w * imgs.length;
        c.height = h + 48;
        const ctx = c.getContext('2d');
        ctx.fillStyle = '#f4efe6';
        ctx.fillRect(0, 0, c.width, c.height);
        ctx.fillStyle = '#2d3b40';
        ctx.font = '24px serif';
        imgs.forEach(({ img, label }, i) => {
          ctx.fillText(label, i * w + 24, 32);
          ctx.drawImage(img, i * w, 48);
        });
        return c.toDataURL();
      },
      specs.map((s) => ({
        label: s.label,
        src: 'data:image/png;base64,' + readFileSync(path.join(out, s.file)).toString('base64'),
      })),
    );
    saveDataUrl(combined, 'compare-three-autonomy-towns.png');

    await context.close();
  }

  report.chunks = readdirSync('dist/assets')
    .filter((f) => f.endsWith('.js') && !f.startsWith('._'))
    .map((file) => ({ file, bytes: statSync('dist/assets/' + file).size }))
    .sort((a, b) => b.bytes - a.bytes);

  check(
    'all JS chunks strictly below 500,000 B',
    report.chunks.every((c) => c.bytes < 500000),
  );
  check('zero browser console/page errors', report.errors.length === 0);

  writeFileSync(path.join(out, 'metrics.json'), JSON.stringify(report, null, 2));
  console.log(
    JSON.stringify(
      {
        checks: report.checks.length,
        autonomyLoadedOnDefaultHome: report.autonomyLoadedOnDefaultHome,
        autonomyLoadedOnPreview: report.autonomyLoadedOnPreview,
        chunks: report.chunks,
      },
      null,
      2,
    ),
  );
} finally {
  await browser.close();
  await new Promise((resolve) => server.httpServer.close(resolve));
}
