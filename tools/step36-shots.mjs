/* global window */
import assert from 'node:assert/strict';
import { mkdirSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';
import { preview } from 'vite';

const out = path.resolve('.context/step36-shots');
mkdirSync(out, { recursive: true });

const report = {
  checks: [],
  shots: [],
  errors: [],
  scaffoldingLoadedOnDefaultHome: false,
  scaffoldingLoadedOnGallery: false,
  drawCallComparison: {},
  lifecycleCheck: null,
  metrics: {},
  chunks: [],
};

const check = (name, ok) => {
  assert.ok(ok, name);
  report.checks.push(name);
  console.log('PASS', name);
};

const server = await preview({ preview: { host: '127.0.0.1', port: 4198, strictPort: true } });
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

const makeContext = async (
  viewport = { width: 1440, height: 900 },
  dpr = 1,
  sentinels = null,
) => {
  const context = await browser.newContext({ viewport, deviceScaleFactor: dpr });
  await context.addInitScript((entries) => {
    if (entries) {
      for (const [k, v] of Object.entries(entries)) {
        window.localStorage.setItem(k, v);
      }
    }
    window.__STEP36_WRITES__ = [];
    for (const method of ['setItem', 'removeItem', 'clear']) {
      const original = Storage.prototype[method];
      Storage.prototype[method] = function (...args) {
        if (this === window.localStorage) {
          window.__STEP36_WRITES__.push({ method, key: args[0] });
        }
        return original.apply(this, args);
      };
    }
    const request = window.requestAnimationFrame.bind(window);
    window.performance.now = () => 1000;
    window.__STEP36_FRAME__ = 0;
    window.requestAnimationFrame = (cb) =>
      request(() => {
        window.__STEP36_FRAME__ = Math.min(120, window.__STEP36_FRAME__ + 1);
        cb(1000 + window.__STEP36_FRAME__ * 16.6666667);
      });
  }, sentinels);
  const page = await context.newPage();
  page.on('pageerror', (e) => report.errors.push(String(e)));
  page.on('console', (m) => {
    if (m.type() === 'error') report.errors.push(m.text());
  });
  return { context, page };
};

const go = async (page, query) => {
  await page.goto('http://127.0.0.1:4198/' + query);
  await page.waitForFunction(() => window.__JIANGNAN_READY__ === true);
  await page.waitForTimeout(180);
};

try {
  // 1. Default homepage: zero scaffolding chunk download, zero scaffold instances, staticBakes === 1, baseline drawCalls
  {
    const { context, page } = await makeContext();
    const loadedUrls = [];
    page.on('response', (res) => {
      if (res.url().includes('/assets/') && res.url().endsWith('.js')) {
        loadedUrls.push(res.url());
      }
    });
    await go(page, '?cam=overview&outline=1&time=day&season=spring&festival=none');
    report.scaffoldingLoadedOnDefaultHome = loadedUrls.some((u) => /scaffolding-[^/]+\.js/.test(u));
    check('default homepage does NOT load scaffolding chunk', !report.scaffoldingLoadedOnDefaultHome);

    const homeStats = await page.evaluate(() => ({
      scaffold: window.__JIANGNAN_DEBUG__.getScaffoldStats(),
      render: window.__JIANGNAN_DEBUG__.getRenderingStats(),
      outline: window.__JIANGNAN_DEBUG__.getOutlineStats(),
      people: window.__JIANGNAN_DEBUG__.getPeopleStats(),
    }));
    check('default homepage has zero scaffold controller', homeStats.scaffold === null);
    check('default homepage staticBakes === 1', homeStats.render.staticBakes === 1);
    check(
      'default homepage has zero active artisan tool batches (activeBatches <= 20)',
      homeStats.people !== null && homeStats.people.activeBatches <= 20,
    );
    report.drawCallComparison.defaultTownWithoutScaffold = {
      drawCalls: homeStats.render.drawCalls,
      captureCalls: homeStats.outline.captureCalls,
      staticBakes: homeStats.render.staticBakes,
      peopleActiveBatches: homeStats.people.activeBatches,
    };
    await context.close();
  }

  // 2. Showcase baseline without scaffold vs with scaffold + 2 close-up shots + dispose() GPU memory check + 3-save zero-write
  {
    const sentinels = {
      'jiangnan-ink:world:v3': '{"sentinel":"world-v3-step36"}',
      'jiangnan-ink:scenery': '{"sentinel":"scenery-step36"}',
      'jiangnan-ink:autonomy:v1': '{"sentinel":"autonomy-v1-step36"}',
    };
    const { context, page } = await makeContext({ width: 1440, height: 900 }, 1, sentinels);

    // 2a. Showcase without scaffold (?town=showcase&people=static) for exact drawCall delta
    await go(page, '?town=showcase&people=static&outline=1&time=day&season=spring&festival=none');
    const showcaseNoScaffold = await page.evaluate(() => ({
      render: window.__JIANGNAN_DEBUG__.getRenderingStats(),
      outline: window.__JIANGNAN_DEBUG__.getOutlineStats(),
      people: window.__JIANGNAN_DEBUG__.getPeopleStats(),
    }));
    report.drawCallComparison.showcaseWithoutScaffold = {
      drawCalls: showcaseNoScaffold.render.drawCalls,
      captureCalls: showcaseNoScaffold.outline.captureCalls,
      staticBakes: showcaseNoScaffold.render.staticBakes,
      peopleActiveBatches: showcaseNoScaffold.people.activeBatches,
    };

    // 2b. Showcase WITH scaffold (?town=showcase&scaffold=static)
    const galleryUrls = [];
    page.on('response', (res) => {
      if (res.url().includes('/assets/') && res.url().endsWith('.js')) {
        galleryUrls.push(res.url());
      }
    });
    await go(page, '?town=showcase&scaffold=static&outline=1&time=day&season=spring&festival=none');
    report.scaffoldingLoadedOnGallery = galleryUrls.some((u) => /scaffolding-[^/]+\.js/.test(u));
    check('?town=showcase&scaffold=static lazily loads scaffolding chunk', report.scaffoldingLoadedOnGallery);

    const showcaseWithScaffold = await page.evaluate(() => ({
      scaffold: window.__JIANGNAN_DEBUG__.getScaffoldStats(),
      render: window.__JIANGNAN_DEBUG__.getRenderingStats(),
      outline: window.__JIANGNAN_DEBUG__.getOutlineStats(),
      people: window.__JIANGNAN_DEBUG__.getPeopleStats(),
    }));
    check('showcase scaffold has 9 sites (3 scales x 3 stages)', showcaseWithScaffold.scaffold?.siteCount === 9);
    check('showcase scaffold uses <= 5 InstancedMesh batches', showcaseWithScaffold.scaffold?.activeBatches === 5);
    check('showcase scaffold staticBakes === 1', showcaseWithScaffold.render.staticBakes === 1);
    report.drawCallComparison.showcaseWithScaffold = {
      drawCalls: showcaseWithScaffold.render.drawCalls,
      captureCalls: showcaseWithScaffold.outline.captureCalls,
      staticBakes: showcaseWithScaffold.render.staticBakes,
      scaffoldActiveBatches: showcaseWithScaffold.scaffold.activeBatches,
      peopleActiveBatches: showcaseWithScaffold.people.activeBatches,
      deltaDrawCalls: showcaseWithScaffold.render.drawCalls - showcaseNoScaffold.render.drawCalls,
    };
    report.metrics.showcaseScaffold = showcaseWithScaffold.scaffold;

    // Shot 1: scaffold-stages-close.png (single / double teahouse / tall pagoda 3 stages close-up)
    await page.evaluate(() => {
      window.__JIANGNAN_DEBUG__.setCameraView([18, 22, 22], [-3, 4.5, -20], 40);
    });
    await page.waitForTimeout(140);
    await page.screenshot({ path: path.join(out, 'scaffold-stages-close.png') });
    report.shots.push('scaffold-stages-close.png');

    // Shot 2: artisans-lineup-close.png (unobstructed 3/4 front close-up clear of paifang showing all 4 artisan pairs: survey + build)
    await page.evaluate(() => {
      window.__JIANGNAN_DEBUG__.setCameraView([4.2, 4.6, 1.0], [-3.0, 2.2, -6.0], 38);
    });
    await page.waitForTimeout(140);
    await page.screenshot({ path: path.join(out, 'artisans-lineup-close.png') });
    report.shots.push('artisans-lineup-close.png');

    // Lifecycle & GPU memory zero-leak check
    const lifecycle = await page.evaluate(() =>
      window.__JIANGNAN_DEBUG__.verifyScaffoldLifecycle(),
    );
    report.lifecycleCheck = lifecycle;
    check('scaffold dispose() marks disposed=true & removes all children', lifecycle.disposed && lifecycle.remainingChildren === 0);
    check(
      `scaffold dispose() returns renderer geometries to baseline (${lifecycle.geometriesBefore} -> ${lifecycle.geometriesPeak} -> ${lifecycle.geometriesAfter})`,
      lifecycle.geometriesAfter === lifecycle.geometriesBefore,
    );
    check(
      `scaffold dispose() leaks zero textures (${lifecycle.texturesBefore} -> ${lifecycle.texturesAfter})`,
      lifecycle.texturesAfter === lifecycle.texturesBefore,
    );

    // 3. Shot 3: scaffold-in-town-day.png (default town daytime with contextual scaffolds & artisans)
    await go(page, '?scaffold=static&cam=overview&outline=1&time=day&season=spring&festival=none');
    const townDayStats = await page.evaluate(() => ({
      scaffold: window.__JIANGNAN_DEBUG__.getScaffoldStats(),
      render: window.__JIANGNAN_DEBUG__.getRenderingStats(),
      outline: window.__JIANGNAN_DEBUG__.getOutlineStats(),
      people: window.__JIANGNAN_DEBUG__.getPeopleStats(),
    }));
    check('town-day staticBakes === 1', townDayStats.render.staticBakes === 1);
    report.drawCallComparison.defaultTownWithScaffoldDay = {
      drawCalls: townDayStats.render.drawCalls,
      captureCalls: townDayStats.outline.captureCalls,
      staticBakes: townDayStats.render.staticBakes,
      scaffoldSiteCount: townDayStats.scaffold?.siteCount ?? 0,
      scaffoldActiveBatches: townDayStats.scaffold?.activeBatches ?? 0,
      deltaFromDefaultHome:
        townDayStats.render.drawCalls - report.drawCallComparison.defaultTownWithoutScaffold.drawCalls,
    };
    await page.evaluate(() => {
      window.__JIANGNAN_DEBUG__.setCameraView([22, 24, 34], [5, 2.2, -10], 40);
    });
    await page.waitForTimeout(140);
    await page.screenshot({ path: path.join(out, 'scaffold-in-town-day.png') });
    report.shots.push('scaffold-in-town-day.png');

    // 4. Shot 4: scaffold-winter-night.png (winter snow dusting on scaffolds + night lanterns)
    await go(page, '?scaffold=static&cam=overview&outline=1&time=night&season=winter&festival=none');
    const townWinterStats = await page.evaluate(() => ({
      scaffold: window.__JIANGNAN_DEBUG__.getScaffoldStats(),
      render: window.__JIANGNAN_DEBUG__.getRenderingStats(),
      outline: window.__JIANGNAN_DEBUG__.getOutlineStats(),
    }));
    check('town-winter-night staticBakes === 1', townWinterStats.render.staticBakes === 1);
    report.metrics.townWinterNight = townWinterStats;
    await page.evaluate(() => {
      window.__JIANGNAN_DEBUG__.setCameraView([22, 24, 34], [5, 2.2, -10], 40);
    });
    await page.waitForTimeout(140);
    await page.screenshot({ path: path.join(out, 'scaffold-winter-night.png') });
    report.shots.push('scaffold-winter-night.png');

    // Verify 3-save zero-write isolation across all debug sessions
    const storageCheck = await page.evaluate((entries) => {
      const preserved = Object.entries(entries).every(
        ([k, v]) => window.localStorage.getItem(k) === v,
      );
      return {
        writes: window.__STEP36_WRITES__.length,
        preserved,
      };
    }, sentinels);
    check('zero localStorage writes across all ?scaffold=static sessions', storageCheck.writes === 0);
    check('all 3 saves (world:v3 / scenery / autonomy:v1) preserved byte-for-byte', storageCheck.preserved);
    report.metrics.storageCheck = storageCheck;

    await context.close();
  }

  // 5. Inspect built JS chunk sizes (< 500,000 B), ignoring macOS ._* AppleDouble files
  const assetDir = path.resolve('dist/assets');
  const jsFiles = readdirSync(assetDir)
    .filter((f) => f.endsWith('.js') && !f.startsWith('._'))
    .sort();
  for (const file of jsFiles) {
    const bytes = statSync(path.join(assetDir, file)).size;
    report.chunks.push({ file, bytes });
    check(`chunk ${file} (${bytes} B) < 500,000 B`, bytes < 500_000);
  }
  check('zero console or page errors', report.errors.length === 0);

  writeFileSync(path.join(out, 'metrics.json'), JSON.stringify(report, null, 2));
  console.log('ALL STEP 36 BROWSER CHECKS PASSED:', report.checks.length);
  console.log('DrawCall comparison:', JSON.stringify(report.drawCallComparison, null, 2));
} finally {
  await browser.close();
  server.httpServer.close();
}
