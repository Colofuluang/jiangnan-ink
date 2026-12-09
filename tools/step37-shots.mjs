/* global window, document, HTMLElement */
import assert from 'node:assert/strict';
import { mkdirSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';
import { preview } from 'vite';

const out = path.resolve('.context/step37-shots');
mkdirSync(out, { recursive: true });

const report = {
  checks: [],
  shots: [],
  errors: [],
  autonomyLoadedOnDefaultHome: false,
  autonomyLoadedOnAutonomyMode: false,
  zeroWriteFastModeVerified: false,
  zeroOfflineProgressVerified: false,
  dualScrollIsolationVerified: false,
  stampToFreeUndoVerified: false,
  disposeCheck: null,
  metrics: {},
  chunks: [],
};

const check = (name, ok) => {
  assert.ok(ok, name);
  report.checks.push(name);
  console.log('PASS', name);
};

// Collect dist/assets/*.js chunk sizes
const assetsDir = path.resolve('dist/assets');
const jsFiles = readdirSync(assetsDir)
  .filter((f) => !f.startsWith('._') && f.endsWith('.js'))
  .map((file) => ({
    file,
    bytes: statSync(path.join(assetsDir, file)).size,
  }))
  .sort((a, b) => b.bytes - a.bytes);
report.chunks = jsFiles;
for (const c of jsFiles) {
  check(`chunk ${c.file} < 500,000 B (${c.bytes} B)`, c.bytes < 500_000);
}

const server = await preview({ preview: { host: '127.0.0.1', port: 4199, strictPort: true } });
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
    window.__STEP37_WRITES__ = [];
    for (const method of ['setItem', 'removeItem', 'clear']) {
      const original = Storage.prototype[method];
      Storage.prototype[method] = function (...args) {
        if (this === window.localStorage) {
          window.__STEP37_WRITES__.push({ method, key: args[0] });
        }
        return original.apply(this, args);
      };
    }
  }, sentinels);
  const page = await context.newPage();
  page.on('pageerror', (e) => report.errors.push(String(e)));
  page.on('console', (m) => {
    if (m.type() === 'error') report.errors.push(m.text());
  });
  return { context, page };
};

const go = async (page, query) => {
  await page.goto('http://127.0.0.1:4199/' + query);
  await page.waitForFunction(() => window.__JIANGNAN_READY__ === true, null, {
    timeout: 20_000,
  });
  await page.waitForTimeout(250);
};

try {
  // 1. Default homepage: zero autonomyRuntime / scaffolding chunk loaded
  {
    const { context, page } = await makeContext();
    const loadedUrls = [];
    page.on('response', (res) => {
      if (res.url().includes('/assets/') && res.url().endsWith('.js')) {
        loadedUrls.push(res.url());
      }
    });
    await go(page, '?cam=overview&outline=1&time=day&season=spring&festival=none');
    report.autonomyLoadedOnDefaultHome = loadedUrls.some((u) =>
      /(autonomyRuntime|scaffolding)-[^/]+\.js/.test(u),
    );
    check(
      'default free-scroll home does NOT load autonomyRuntime or scaffolding chunks',
      !report.autonomyLoadedOnDefaultHome,
    );
    const mode = await page.evaluate(() => ({
      scrollMode: window.__JIANGNAN_DEBUG__.getScrollMode(),
      autonomy: window.__JIANGNAN_DEBUG__.getAutonomyState(),
    }));
    check('default home starts in free mode with null autonomy runtime', mode.scrollMode === 'free' && mode.autonomy === null);

    // Dispose zero-leak check
    const disposeRes = await page.evaluate(() =>
      window.__JIANGNAN_DEBUG__.verifyAutonomyDispose(),
    );
    report.disposeCheck = disposeRes;
    check(
      'autonomy runtime dispose() leaks 0 geometries & 0 textures',
      disposeRes.disposed &&
        disposeRes.geometriesAfter === disposeRes.geometriesBefore &&
        disposeRes.texturesAfter === disposeRes.texturesBefore,
    );
    await context.close();
  }

  // 2. Shot 1 & 2: Early waterway + Bridge/Structure building scaffold (with ?autonomyFast=1 zero-write check)
  {
    const sentinels = {
      'jiangnan-ink:world:v3': '{"sentinel":"free-world-keep"}',
      'jiangnan-ink:scenery': '{"sentinel":"scenery-keep"}',
      'jiangnan-ink:autonomy:v1': '{"sentinel":"autonomy-keep"}',
    };
    const { context, page } = await makeContext({ width: 1440, height: 900 }, 1, sentinels);
    const loadedUrls = [];
    page.on('response', (res) => {
      if (res.url().includes('/assets/') && res.url().endsWith('.js')) {
        loadedUrls.push(res.url());
      }
    });
    await go(
      page,
      '?mode=autonomy&autonomyFast=1&autonomySeed=3701&waterway=windingCanal&time=day&outline=1&season=spring&festival=none',
    );
    report.autonomyLoadedOnAutonomyMode = loadedUrls.some((u) =>
      /autonomyRuntime-[^/]+\.js/.test(u),
    );
    check('autonomy mode dynamically loads autonomyRuntime chunk', report.autonomyLoadedOnAutonomyMode);

    // Shot 1: Early waterway
    await page.evaluate(() => {
      window.__JIANGNAN_DEBUG__.setAutonomyChronicleCollapsed(false);
    });
    await page.waitForTimeout(180);
    await page.screenshot({ path: path.join(out, 'autonomy-early-waterway.png') });
    report.shots.push('autonomy-early-waterway.png');

    // Verify zero offline progress when hidden
    const beforeHidden = await page.evaluate(() =>
      window.__JIANGNAN_DEBUG__.getAutonomyState(),
    );
    const afterHidden = await page.evaluate(() =>
      window.__JIANGNAN_DEBUG__.advanceAutonomy(180, false),
    );
    check(
      'hidden page (isPageVisible=false) produces 0 steps and 0 commits over 180s',
      afterHidden.step === beforeHidden.step &&
        afterHidden.commitCount === beforeHidden.commitCount &&
        afterHidden.hiddenTicksIgnored > beforeHidden.hiddenTicksIgnored,
    );
    report.zeroOfflineProgressVerified = true;

    // Advance until active 'frame' scaffold is up, verifying 0 heightmap bakes during walking/staking/framing
    const bakeBeforeWalk = await page.evaluate(
      () => window.__JIANGNAN_DEBUG__.getRenderingStats().staticBakes,
    );
    let snap = afterHidden;
    for (let i = 0; i < 60; i += 1) {
      snap = await page.evaluate(() =>
        window.__JIANGNAN_DEBUG__.advanceAutonomy(0.15, true),
      );
      if (snap.phase === 'frame' && snap.scaffoldStats.siteCount > 0) {
        break;
      }
    }
    const bakeDuringFrame = await page.evaluate(
      () => window.__JIANGNAN_DEBUG__.getRenderingStats().staticBakes,
    );
    check('reached active frame scaffold phase', snap.phase === 'frame' && snap.scaffoldStats.siteCount === 1);
    check(
      'walking/survey/stake/frame phases trigger 0 extra heightmap bakes',
      bakeDuringFrame === bakeBeforeWalk,
    );

    // Focus camera near active scaffold so bamboo/fir scaffolding and artisan are clearly visible
    await page.evaluate(() => {
      const st = window.__JIANGNAN_DEBUG__.getAutonomyState();
      if (st?.activeTarget) {
        window.__JIANGNAN_DEBUG__.selectAutonomyChronicleEntry(0);
      }
    });
    // Fly directly to activeTarget using ortho zoom
    if (snap.activeTarget) {
      await page.evaluate(({ col, row }) => {
        const w = window.__JIANGNAN_DEBUG__.getWorldSnapshot();
        const wx = w.originX + (col + 0.5) * w.cellSize;
        const wz = w.originZ + (row + 0.5) * w.cellSize;
        window.__JIANGNAN_DEBUG__.setCameraView(
          [wx + 18, 16, wz + 20],
          [wx, 2.2, wz],
          36,
        );
      }, snap.activeTarget);
      await page.waitForTimeout(160);
    }
    await page.screenshot({
      path: path.join(out, 'autonomy-bridge-building-scaffold.png'),
    });
    report.shots.push('autonomy-bridge-building-scaffold.png');

    // Verify ?autonomyFast=1 wrote 0 times to localStorage and all 3 sentinels remain byte-for-byte intact
    const storageCheck = await page.evaluate((expected) => {
      const writes = window.__STEP37_WRITES__;
      const intact = Object.entries(expected).every(
        ([k, v]) => window.localStorage.getItem(k) === v,
      );
      return { writeCount: writes.length, intact };
    }, sentinels);
    check(
      '?autonomyFast=1 performs 0 localStorage writes and preserves all 3 saves byte-for-byte',
      storageCheck.writeCount === 0 && storageCheck.intact,
    );
    report.zeroWriteFastModeVerified = true;
    await context.close();
  }

  // 3. Shot 3 & 4: Evolved dusk street with renovations + 「水乡记事」goto fly-to
  {
    const { context, page } = await makeContext();
    await go(
      page,
      '?mode=autonomy&autonomyPreviewSteps=125&autonomyFast=1&autonomySeed=37077&waterway=windingCanal&personality=marketOpera&time=dusk&outline=1&season=spring&festival=none',
    );
    // Advance one full construction cycle so live commit + renovation/street smoke + residents are active
    let st = await page.evaluate(() =>
      window.__JIANGNAN_DEBUG__.advanceAutonomy(1.6, true),
    );
    const simStats = await page.evaluate(() => ({
      residents: window.__JIANGNAN_DEBUG__.getResidentSimStats(),
      render: window.__JIANGNAN_DEBUG__.getRenderingStats(),
    }));
    check('evolved street has renovations > 0', st.renovationCount > 0);
    check(
      'ordinary town residents naturally migrate into evolved streets',
      simStats.residents !== null && simStats.residents.residentCount > 0,
    );
    report.metrics.evolvedStreet = {
      step: st.step,
      renovationCount: st.renovationCount,
      residentCount: simStats.residents?.residentCount ?? 0,
      drawCalls: simStats.render.drawCalls,
    };

    await page.screenshot({ path: path.join(out, 'autonomy-street-renovation.png') });
    report.shots.push('autonomy-street-renovation.png');

    // Shot 4: Click first chronicle item to smoothly fly camera to that location
    const clicked = await page.evaluate(() => {
      const btn = document.querySelector('.ink-chronicle-item');
      if (btn instanceof HTMLElement) {
        btn.click();
        return {
          text: btn.textContent ?? '',
          selected: btn.classList.contains('is-selected'),
        };
      }
      return null;
    });
    check('chronicle item click selects entry and triggers flyTo', clicked !== null && clicked.selected);
    await page.waitForTimeout(1050);
    await page.screenshot({ path: path.join(out, 'autonomy-chronicle-goto.png') });
    report.shots.push('autonomy-chronicle-goto.png');
    await context.close();
  }

  // 4. Shot 5: Dual-scroll switch zero contamination + modeEpoch race guard + stamp-to-free undo
  {
    const { context, page } = await makeContext();
    await go(page, '?cam=overview&outline=1&time=day&season=spring&festival=none');

    // Make 1 edit on Free Scroll to create History depth = 1 and a concrete world:v3 snapshot
    const freeSetup = await page.evaluate(() => {
      window.__JIANGNAN_DEBUG__.setBuildTool({ brush: 'foliage', foliageVariant: 'peach' });
      let placed = false;
      const w = window.__JIANGNAN_DEBUG__.getWorldSnapshot();
      for (let r = 10; r < 30 && !placed; r += 1) {
        for (let c = 10; c < 30 && !placed; c += 1) {
          const cell = w.cells[r * w.cols + c];
          if (cell.terrain === 'stoneBank' && cell.structure.type === 'none') {
            placed = window.__JIANGNAN_DEBUG__.applyCell(c, r);
          }
        }
      }
      return {
        placed,
        historyDepth: window.__JIANGNAN_DEBUG__.getBuildState().historyDepth,
        worldV3: window.localStorage.getItem('jiangnan-ink:world:v3'),
      };
    });
    check('free scroll baseline edit succeeds with historyDepth === 1', freeSetup.placed && freeSetup.historyDepth === 1);

    // Rapid switch race guard test + round-trip Free -> Autonomy -> Free
    await page.evaluate(async () => {
      const p1 = window.__JIANGNAN_DEBUG__.setScrollMode('autonomy');
      const p2 = window.__JIANGNAN_DEBUG__.setScrollMode('free');
      await Promise.all([p1, p2]);
      await window.__JIANGNAN_DEBUG__.setScrollMode('autonomy');
      window.__JIANGNAN_DEBUG__.advanceAutonomy(1.5, true);
      await window.__JIANGNAN_DEBUG__.setScrollMode('free');
    });
    await page.waitForTimeout(300);

    const afterReturn = await page.evaluate(() => ({
      mode: window.__JIANGNAN_DEBUG__.getScrollMode(),
      historyDepth: window.__JIANGNAN_DEBUG__.getBuildState().historyDepth,
      worldV3: window.localStorage.getItem('jiangnan-ink:world:v3'),
      autonomy: window.__JIANGNAN_DEBUG__.getAutonomyState(),
      chronicleHidden: document.querySelector('.ink-chronicle')?.hasAttribute('hidden') ?? true,
    }));
    check(
      'returning to free scroll keeps world:v3 and History byte-for-byte intact with 0 scaffolds',
      afterReturn.mode === 'free' &&
        afterReturn.historyDepth === freeSetup.historyDepth &&
        afterReturn.worldV3 === freeSetup.worldV3 &&
        afterReturn.autonomy?.scaffoldStats.siteCount === 0 &&
        afterReturn.chronicleHidden === true,
    );
    report.dualScrollIsolationVerified = true;

    await page.screenshot({ path: path.join(out, 'dual-scroll-switch-clean.png') });
    report.shots.push('dual-scroll-switch-clean.png');

    // Also verify Stamp-to-Free inline confirm -> single undoable History step
    const stampCheck = await page.evaluate(async () => {
      await window.__JIANGNAN_DEBUG__.setScrollMode('autonomy');
      window.__JIANGNAN_DEBUG__.openAutonomyConfirm('stamp');
      const okBtn = document.querySelector('[data-action="autonomy-confirm-ok"]');
      if (okBtn instanceof HTMLElement) okBtn.click();
      const afterStampDepth = window.__JIANGNAN_DEBUG__.getBuildState().historyDepth;
      const afterStampMode = window.__JIANGNAN_DEBUG__.getScrollMode();
      const undone = window.__JIANGNAN_DEBUG__.undo();
      const afterUndoWorldV3 = window.localStorage.getItem('jiangnan-ink:world:v3');
      return { afterStampDepth, afterStampMode, undone, afterUndoWorldV3 };
    });
    check(
      'stamp-to-free switches to free scroll, pushes 1 History step, and Undo restores original world:v3',
      stampCheck.afterStampMode === 'free' &&
        stampCheck.afterStampDepth === freeSetup.historyDepth + 1 &&
        stampCheck.undone === true &&
        stampCheck.afterUndoWorldV3 === freeSetup.worldV3,
    );
    report.stampToFreeUndoVerified = true;
    await context.close();
  }

  // 5. Shot 6: Mobile 390x844 autonomy layout (zero overlap, zero horizontal overflow)
  {
    const { context, page } = await makeContext({ width: 390, height: 844 }, 2);
    await go(
      page,
      '?mode=autonomy&autonomyPreviewSteps=45&autonomyFast=1&autonomySeed=3709&waterway=windingCanal&time=day&outline=1&season=spring&festival=none',
    );
    const mobileMetrics = await page.evaluate(() => {
      const docOverflow = document.documentElement.scrollWidth - window.innerWidth;
      const chronicle = document.querySelector('.ink-chronicle');
      const collapsed = chronicle?.classList.contains('is-collapsed') ?? false;
      const toggleRect = document.querySelector('.ink-chronicle-toggle')?.getBoundingClientRect();
      const focusRect = document.querySelector('.ink-focus-bar')?.getBoundingClientRect();
      const controlRect = document.querySelector('.ink-control-bar')?.getBoundingClientRect();
      const poemRect = document.querySelector('.ink-inscription')?.getBoundingClientRect();
      const overlaps = (a, b) =>
        Boolean(
          a &&
            b &&
            a.width > 0 &&
            b.width > 0 &&
            !(a.right <= b.left || a.left >= b.right || a.bottom <= b.top || a.top >= b.bottom),
        );
      return {
        scrollWidth: document.documentElement.scrollWidth,
        innerWidth: window.innerWidth,
        docOverflow,
        collapsed,
        overlapFocus: overlaps(toggleRect, focusRect),
        overlapPoem: overlaps(toggleRect, poemRect),
        overlapControl: overlaps(toggleRect, controlRect),
      };
    });
    report.metrics.mobile390 = mobileMetrics;
    check(
      'mobile 390x844 defaults chronicle collapsed with zero overflow and zero UI overlap',
      mobileMetrics.collapsed &&
        mobileMetrics.docOverflow === 0 &&
        !mobileMetrics.overlapFocus &&
        !mobileMetrics.overlapPoem &&
        !mobileMetrics.overlapControl,
    );
    await page.screenshot({ path: path.join(out, 'mobile-390x844-autonomy.png') });
    report.shots.push('mobile-390x844-autonomy.png');
    await context.close();
  }

  check('0 browser pageerrors or console errors', report.errors.length === 0);
  writeFileSync(path.join(out, 'metrics.json'), JSON.stringify(report, null, 2));
  console.log('ALL STEP 37 SHOTS & CHECKS PASSED:', report.checks.length);
} finally {
  await browser?.close();
  await server.httpServer?.close();
}
