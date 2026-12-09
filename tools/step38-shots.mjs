/* global window, document, HTMLElement */
import assert from 'node:assert/strict';
import { mkdirSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';
import { preview } from 'vite';

const out = path.resolve('.context/step38-shots');
mkdirSync(out, { recursive: true });

const report = {
  checks: [],
  shots: [],
  errors: [],
  autonomyLoadedOnDefaultHome: false,
  autonomyLoadedOnAutonomyMode: false,
  orphanScaffoldGuardVerified: false,
  zeroExtraBakesOnIntervention: false,
  midFocusSwitchReconciled: false,
  zeroWriteVerified: false,
  zeroOfflineVerified: false,
  mobileZeroOverflowVerified: false,
  disposeCheck: null,
  chunks: [],
  metrics: {},
};

const check = (name, ok) => {
  assert.ok(ok, name);
  report.checks.push(name);
  console.log('PASS', name);
};

// 1. Verify all built JS chunks < 500,000 B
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
    window.__STEP38_WRITES__ = [];
    for (const method of ['setItem', 'removeItem', 'clear']) {
      const original = Storage.prototype[method];
      Storage.prototype[method] = function (...args) {
        if (this === window.localStorage) {
          window.__STEP38_WRITES__.push({ method, key: args[0] });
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
  await page.goto('http://127.0.0.1:4198/' + query);
  await page.waitForFunction(() => window.__JIANGNAN_READY__ === true, null, {
    timeout: 20_000,
  });
  await page.waitForTimeout(240);
};

try {
  // 1. Default homepage: zero autonomy chunk loaded + dispose() zero geometry/texture leaks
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

    const disposeRes = await page.evaluate(() =>
      window.__JIANGNAN_DEBUG__.verifyAutonomyDispose(),
    );
    report.disposeCheck = disposeRes;
    check(
      'autonomy runtime + interaction dispose() leaks 0 geometries & 0 textures',
      disposeRes.disposed &&
        disposeRes.geometriesAfter === disposeRes.geometriesBefore &&
        disposeRes.texturesAfter === disposeRes.texturesBefore,
    );
    await context.close();
  }

  // 2. Shots 1 & 2: Artisan pickup/drop (with orphan scaffold guard + water snap + 0 bakes) & Ground lure
  {
    const sentinels = {
      'jiangnan-ink:world:v3': '{"sentinel":"free-world-keep-38"}',
      'jiangnan-ink:scenery': '{"sentinel":"scenery-keep-38"}',
      'jiangnan-ink:autonomy:v1': '{"sentinel":"autonomy-keep-38"}',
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
      '?mode=autonomy&autonomyFast=1&autonomyPreviewSteps=65&autonomySeed=3801&waterway=windingCanal&time=day&outline=1&season=spring&festival=none',
    );
    report.autonomyLoadedOnAutonomyMode = loadedUrls.some((u) =>
      /autonomyRuntime-[^/]+\.js/.test(u),
    );
    check('autonomy mode dynamically loads autonomyRuntime chunk', report.autonomyLoadedOnAutonomyMode);

    await page.evaluate(() => {
      window.__JIANGNAN_DEBUG__.setAutonomyChronicleCollapsed(false);
    });

    // Verify hidden page produces 0 steps/commits
    const beforeHidden = await page.evaluate(() =>
      window.__JIANGNAN_DEBUG__.getAutonomyState(),
    );
    const afterHidden = await page.evaluate(() =>
      window.__JIANGNAN_DEBUG__.advanceAutonomy(120, false),
    );
    check(
      'hidden page produces 0 steps and 0 commits over 120s',
      afterHidden.step === beforeHidden.step &&
        afterHidden.commitCount === beforeHidden.commitCount &&
        afterHidden.hiddenTicksIgnored > beforeHidden.hiddenTicksIgnored,
    );
    report.zeroOfflineVerified = true;

    // Advance until an artisan is mid-frame building with active scaffold
    let snap = afterHidden;
    for (let i = 0; i < 60; i += 1) {
      snap = await page.evaluate(() => window.__JIANGNAN_DEBUG__.advanceAutonomy(0.15, true));
      if (snap.phase === 'frame' && snap.scaffoldStats.siteCount > 0 && snap.activeArtisan) {
        break;
      }
    }
    check(
      'reached active frame scaffold before pickup test',
      snap.phase === 'frame' && snap.scaffoldStats.siteCount === 1 && snap.activeArtisan !== null,
    );

    const bakesBeforeIntervention = await page.evaluate(
      () => window.__JIANGNAN_DEBUG__.getRenderingStats().staticBakes,
    );

    // Pick up the active building artisan -> must clear orphan scaffold immediately!
    const pickedRole = snap.activeArtisan;
    const afterPickup = await page.evaluate((role) => {
      window.__JIANGNAN_DEBUG__.pickupAutonomyArtisan(role);
      return window.__JIANGNAN_DEBUG__.getAutonomyState();
    }, pickedRole);
    check(
      'picking up active builder clears transient scaffold (0 orphan scaffolds)',
      afterPickup.carryingArtisan === pickedRole &&
        afterPickup.scaffoldStats.siteCount === 0 &&
        afterPickup.phase === 'idle',
    );
    report.orphanScaffoldGuardVerified = true;

    // Escape cancels pickup cleanly
    await page.keyboard.press('Escape');
    await page.waitForTimeout(100);
    const afterEsc = await page.evaluate(() => window.__JIANGNAN_DEBUG__.getAutonomyState());
    check('Escape cancels artisan pickup cleanly', afterEsc.carryingArtisan === null);

    // Pick up carpenter, test water snap-to-shore, hover clear central EMPTY bank for Shot 1
    const shot1Info = await page.evaluate(() => {
      window.__JIANGNAN_DEBUG__.pickupAutonomyArtisan('carpenter');
      // Hover a corner water cell to verify snap-to-shore
      const waterSnap = window.__JIANGNAN_DEBUG__.hoverAutonomyDrop(2, 2);
      // Pick an open waterfront lawn cell near (16, 23) so the pickup ghost & lure ring are completely unobstructed!
      const centerHover = window.__JIANGNAN_DEBUG__.hoverAutonomyDrop(16, 23);
      return {
        waterSnap,
        centerHover,
        state: window.__JIANGNAN_DEBUG__.getAutonomyState(),
      };
    });
    check('hovering water/edge gracefully snaps to shore', shot1Info.waterSnap.snappedToShore === true);
    check('pickup ghost active on hover', shot1Info.state.carryingArtisan === 'carpenter');

    // Frame close-up around the hovered ghost cell & capture Shot 1: artisan-pickup-drop.png
    await page.evaluate(({ col, row }) => {
      window.__JIANGNAN_DEBUG__.hoverAutonomyDrop(col, row);
      const wx = (col - 19.5) * 6;
      const wz = (row - 19.5) * 6 - 9;
      window.__JIANGNAN_DEBUG__.setCameraView([wx + 30, 26, wz + 30], [wx, 1.0, wz], 36);
    }, { col: shot1Info.centerHover.col, row: shot1Info.centerHover.row });
    await page.waitForTimeout(160);
    await page.screenshot({ path: path.join(out, 'artisan-pickup-drop.png') });
    report.shots.push('artisan-pickup-drop.png');

    // Drop the artisan and verify ripple + dropFocus + 0 extra staticBakes
    const afterDrop = await page.evaluate(({ col, row }) => {
      const dropped = window.__JIANGNAN_DEBUG__.dropAutonomyArtisan(col, row);
      return {
        dropped,
        state: window.__JIANGNAN_DEBUG__.getAutonomyState(),
        bakes: window.__JIANGNAN_DEBUG__.getRenderingStats().staticBakes,
      };
    }, { col: shot1Info.centerHover.col, row: shot1Info.centerHover.row });
    check(
      'dropping artisan sets dropFocus, activates water-ink ripple, and triggers 0 extra heightmap bakes',
      afterDrop.state.carryingArtisan === null &&
        afterDrop.state.dropFocus !== null &&
        afterDrop.state.interactionVisual.rippleActive === true &&
        afterDrop.bakes === bakesBeforeIntervention,
    );

    // Shot 2: Ground lure placed (zero extra staticBakes)
    const afterLure = await page.evaluate(({ col, row }) => {
      const placed = window.__JIANGNAN_DEBUG__.placeAutonomyLure('garden', col, row);
      window.__JIANGNAN_DEBUG__.advanceAutonomy(0.05, true);
      return {
        placed,
        state: window.__JIANGNAN_DEBUG__.getAutonomyState(),
        bakes: window.__JIANGNAN_DEBUG__.getRenderingStats().staticBakes,
      };
    }, { col: shot1Info.centerHover.col, row: shot1Info.centerHover.row });
    check(
      'placing ground lure shows ground ink mark with 0 extra heightmap bakes',
      afterLure.state.activeLure !== null &&
        afterLure.state.activeLure.kind === 'garden' &&
        afterLure.state.interactionVisual.lureVisible === true &&
        afterLure.bakes === bakesBeforeIntervention,
    );
    report.zeroExtraBakesOnIntervention = true;

    await page.waitForTimeout(180);
    await page.screenshot({ path: path.join(out, 'ground-lure-placed.png') });
    report.shots.push('ground-lure-placed.png');

    // Verify Escape clears lure cleanly
    await page.keyboard.press('Escape');
    await page.waitForTimeout(100);
    const afterLureEsc = await page.evaluate(() => window.__JIANGNAN_DEBUG__.getAutonomyState());
    check('Escape clears active ground lure cleanly', afterLureEsc.activeLure === null);

    // Verify 0 localStorage writes during fast/preview autonomy session
    const writeState = await page.evaluate(() => ({
      writes: window.__STEP38_WRITES__,
      free: window.localStorage.getItem('jiangnan-ink:world:v3'),
      scenery: window.localStorage.getItem('jiangnan-ink:scenery'),
      autonomy: window.localStorage.getItem('jiangnan-ink:autonomy:v1'),
    }));
    check(
      'zero localStorage writes & all 3 sentinels preserved',
      writeState.writes.length === 0 &&
        writeState.free === sentinels['jiangnan-ink:world:v3'] &&
        writeState.scenery === sentinels['jiangnan-ink:scenery'] &&
        writeState.autonomy === sentinels['jiangnan-ink:autonomy:v1'],
    );
    report.zeroWriteVerified = true;
    await context.close();
  }

  // 3. Shots 3 & 4: Focus inspiration active + Mid-focus switch reconciliation + Completion summary card
  {
    const { context, page } = await makeContext({ width: 1440, height: 900 }, 1);
    await go(
      page,
      '?mode=autonomy&autonomyFast=1&autonomyPreviewSteps=85&autonomySeed=3802&waterway=windingCanal&focusFast=1&time=dusk&outline=1&season=spring&festival=none',
    );
    await page.evaluate(() => {
      window.__JIANGNAN_DEBUG__.setAutonomyChronicleCollapsed(false);
    });

    const housesBeforeFocus = await page.evaluate(
      () => window.__JIANGNAN_DEBUG__.getTownStats().houseCount,
    );
    const freeWorldBefore = await page.evaluate(() =>
      JSON.stringify(window.__JIANGNAN_DEBUG__.getWorldSnapshot()),
    );
    const freeHistoryBefore = await page.evaluate(
      () => window.__JIANGNAN_DEBUG__.getBuildState().historyDepth,
    );

    // Start "一炷香" focus timer in Autonomy mode
    await page.locator('button:has-text("燃香专注")').click();
    await page.waitForTimeout(300);

    // Advance autonomy simulation a bit while inspired so structures are built during focus
    const inspiredSnap = await page.evaluate(() => {
      window.__JIANGNAN_DEBUG__.advanceAutonomy(6.5, true);
      return {
        autonomy: window.__JIANGNAN_DEBUG__.getAutonomyState(),
        town: window.__JIANGNAN_DEBUG__.getTownStats(),
        stageText: document.querySelector('.ink-focus-stage')?.textContent ?? '',
      };
    });
    check(
      'autonomy focus mode activates inspiration without hiding existing town',
      inspiredSnap.autonomy.inspirationActive === true &&
        inspiredSnap.autonomy.interactionVisual.inspirationGlowVisible === true &&
        inspiredSnap.town.houseCount >= housesBeforeFocus &&
        inspiredSnap.stageText.includes('灵感') || inspiredSnap.stageText.includes('烟波'),
    );
    check(
      'inspired focus session commits new structures recorded for summary',
      inspiredSnap.autonomy.focusSessionDecisionCount >= 1,
    );

    // Shot 3: focus-inspiration-active.png
    await page.waitForTimeout(180);
    await page.screenshot({ path: path.join(out, 'focus-inspiration-active.png') });
    report.shots.push('focus-inspiration-active.png');

    // Mid-focus dual-scroll reconciliation test: switch autonomy -> free -> autonomy
    const midSwitch = await page.evaluate(async () => {
      await window.__JIANGNAN_DEBUG__.setScrollMode('free');
      const freeModeState = {
        mode: window.__JIANGNAN_DEBUG__.getScrollMode(),
        autonomy: window.__JIANGNAN_DEBUG__.getAutonomyState(),
        historyDepth: window.__JIANGNAN_DEBUG__.getBuildState().historyDepth,
        freeWorld: JSON.stringify(window.__JIANGNAN_DEBUG__.getWorldSnapshot()),
      };
      await window.__JIANGNAN_DEBUG__.setScrollMode('autonomy');
      const backToAutonomy = {
        mode: window.__JIANGNAN_DEBUG__.getScrollMode(),
        autonomy: window.__JIANGNAN_DEBUG__.getAutonomyState(),
      };
      return { freeModeState, backToAutonomy };
    });
    check(
      'mid-focus switch to free cleanly deactivates autonomy & leaves free world/History untouched, and switching back restores inspiration',
      midSwitch.freeModeState.mode === 'free' &&
        midSwitch.freeModeState.autonomy.active === false &&
        midSwitch.freeModeState.autonomy.inspirationActive === false &&
        midSwitch.freeModeState.historyDepth === freeHistoryBefore &&
        midSwitch.freeModeState.freeWorld === freeWorldBefore &&
        midSwitch.backToAutonomy.mode === 'autonomy' &&
        midSwitch.backToAutonomy.autonomy.inspirationActive === true,
    );
    report.midFocusSwitchReconciled = true;

    // Wait for ?focusFast=1 (15s) to complete and show completion overlay
    await page.waitForFunction(
      () => window.__JIANGNAN_DEBUG__.getFocusState().overlayOpen === true,
      null,
      { timeout: 22_000 },
    );
    await page.waitForTimeout(450);

    const summaryDom = await page.evaluate(() => {
      const box = document.querySelector('.ink-focus-card-autonomy');
      return {
        visible: box instanceof HTMLElement && !box.hidden,
        badge: document.querySelector('.ink-focus-card-autonomy-badge')?.textContent ?? '',
        headline: document.querySelector('.ink-focus-card-autonomy-headline')?.textContent ?? '',
        detail: document.querySelector('.ink-focus-card-autonomy-detail')?.textContent ?? '',
      };
    });
    check(
      'focus completion overlay displays pure-text 「本炷香间 · 水乡新成风物」 summary',
      summaryDom.visible &&
        summaryDom.badge === '本炷香间 · 水乡新成风物' &&
        summaryDom.detail.length > 4,
    );
    report.metrics.focusSummary = summaryDom;

    // Shot 4: focus-complete-autonomy-summary.png
    await page.screenshot({ path: path.join(out, 'focus-complete-autonomy-summary.png') });
    report.shots.push('focus-complete-autonomy-summary.png');

    await context.close();
  }

  // 4. Mobile 390x844 overflow check with expanded 「水乡记事」(including lure buttons)
  {
    const { context, page } = await makeContext({ width: 390, height: 844 }, 2);
    await go(
      page,
      '?mode=autonomy&autonomyFast=1&autonomyPreviewSteps=35&autonomySeed=3803&waterway=windingCanal&time=day&outline=1&season=spring&festival=none',
    );
    await page.evaluate(() => {
      window.__JIANGNAN_DEBUG__.setAutonomyChronicleCollapsed(false);
    });
    await page.waitForTimeout(200);
    const mobileMetrics = await page.evaluate(() => {
      const card = document.querySelector('.ink-chronicle-card');
      const rect = card ? card.getBoundingClientRect() : null;
      return {
        scrollWidth: document.documentElement.scrollWidth,
        innerWidth: window.innerWidth,
        cardRight: rect ? Math.round(rect.right) : 0,
        lureButtonCount: document.querySelectorAll('.ink-chronicle-lure-btn').length,
      };
    });
    check(
      'mobile 390x844 expanded chronicle with lure row has zero horizontal overflow',
      mobileMetrics.scrollWidth <= mobileMetrics.innerWidth &&
        mobileMetrics.cardRight <= mobileMetrics.innerWidth &&
        mobileMetrics.lureButtonCount === 3,
    );
    report.mobileZeroOverflowVerified = true;
    report.metrics.mobile = mobileMetrics;
    await context.close();
  }

  check('zero console/page errors across all Step 38 scenarios', report.errors.length === 0);
} finally {
  await browser.close();
  server.httpServer.close();
  writeFileSync(path.join(out, 'metrics.json'), JSON.stringify(report, null, 2));
}

console.log('ALL STEP 38 SHOTS & CHECKS PASSED:', report.checks.length);
