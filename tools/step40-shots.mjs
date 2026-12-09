/* global window, document, KeyboardEvent */
import assert from 'node:assert/strict';
import { mkdirSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';
import { preview } from 'vite';

const out = path.resolve('.context/step40-shots');
mkdirSync(out, { recursive: true });

const report = {
  checks: [],
  shots: [],
  errors: [],
  chunks: [],
  homepageAutonomyRequests: [],
  disposeAudit: null,
  metrics: {},
};

const check = (name, ok, detail = '') => {
  assert.ok(ok, detail ? `${name}: ${detail}` : name);
  report.checks.push(name);
  console.log('PASS', name);
};

// 1. Bundle size audit (all JS chunks strictly < 500,000 B)
report.chunks = readdirSync('dist/assets')
  .filter((f) => !f.startsWith('._') && f.endsWith('.js'))
  .map((file) => ({ file, bytes: statSync(`dist/assets/${file}`).size }))
  .sort((a, b) => b.bytes - a.bytes);
check(
  'every JS chunk is strictly below 500,000 B',
  report.chunks.length > 0 && report.chunks.every((c) => c.bytes < 500000),
  JSON.stringify(report.chunks),
);

const server = await preview({ preview: { host: '127.0.0.1', port: 4200, strictPort: true } });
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

const sentinels = {
  'jiangnan-ink:world:v3': '{"sentinel":"step40-free-keep"}',
  'jiangnan-ink:scenery': '{"sentinel":"step40-scenery-keep"}',
  'jiangnan-ink:autonomy:v1': '{"sentinel":"step40-autonomy-keep"}',
};

const makePage = async (viewport = { width: 1440, height: 1000 }, initialStorage = sentinels) => {
  const context = await browser.newContext({ viewport, deviceScaleFactor: 1 });
  await context.addInitScript((values) => {
    if (!window.sessionStorage.getItem('step40-seeded')) {
      for (const [key, value] of Object.entries(values)) localStorage.setItem(key, value);
      window.sessionStorage.setItem('step40-seeded', '1');
    }
    window.__STEP40_WRITES__ = [];
    for (const method of ['setItem', 'removeItem', 'clear']) {
      const original = Storage.prototype[method];
      Storage.prototype[method] = function (...args) {
        if (this === localStorage) window.__STEP40_WRITES__.push({ method, key: args[0] });
        return original.apply(this, args);
      };
    }
  }, initialStorage);
  const page = await context.newPage();
  page.on('pageerror', (e) => report.errors.push(String(e)));
  page.on('console', (m) => {
    if (m.type() === 'error') report.errors.push(m.text());
  });
  return { page, context };
};

const go = async (page, query) => {
  await page.goto(`http://127.0.0.1:4200/${query}`);
  await page.waitForFunction(() => window.__JIANGNAN_READY__ === true);
  await page.waitForTimeout(320);
};

const auditZeroWrites = async (page, label) => {
  const result = await page.evaluate(() => ({
    writes: window.__STEP40_WRITES__,
    storage: { ...localStorage },
  }));
  check(
    `${label}: zero storage writes and all three saves preserved byte-for-byte`,
    result.writes.length === 0 &&
      Object.entries(sentinels).every(([k, v]) => result.storage[k] === v),
    JSON.stringify(result.writes),
  );
};

const capture = async (page, file) => {
  await page.waitForTimeout(220);
  await page.screenshot({ path: path.join(out, file) });
  report.shots.push(file);
  console.log('SHOT', file);
};

try {
  // 2. Default homepage zero-download gate
  const { page: home, context: homeCtx } = await makePage();
  home.on('request', (req) => {
    if (/\/assets\/(?:autonomy|scaffolding|sculpt)/.test(req.url())) {
      report.homepageAutonomyRequests.push(req.url());
    }
  });
  await go(home, '?cam=overview&time=day&outline=1');
  check(
    'default homepage downloads zero autonomy, scaffolding, or sculpt chunks',
    report.homepageAutonomyRequests.length === 0,
    JSON.stringify(report.homepageAutonomyRequests),
  );
  await auditZeroWrites(home, 'default homepage');
  await homeCtx.close();

  // 3. Shot 1: water-sculpt-toolbar-drag.png + OrbitControls lock/restore + single bake + IME & modal mutex
  {
    const { page, context } = await makePage();
    await go(
      page,
      '?mode=autonomy&autonomyPreviewSteps=95&autonomySeed=40101&waterway=windingCanal&personality=balanced&autonomyFast=1&cam=overview&time=day&outline=1&season=spring&festival=none',
    );
    // Enter water-sculpting via KeyB
    await page.keyboard.press('KeyB');
    await page.waitForTimeout(150);
    const snap1 = await page.evaluate(() => window.__JIANGNAN_DEBUG__.getAutonomyState());
    check('KeyB activates water-sculpt mode in autonomy', snap1.sculptMode === true);
    check(
      'bottom control bar build slot shows 治水 and is active',
      (await page.locator('[data-action="toggle-build"]').textContent()) === '治水' &&
        (await page.locator('[data-action="toggle-build"]').getAttribute('aria-pressed')) === 'true',
    );
    check('sculpt toolbar is visible', await page.locator('.ink-sculpt-toolbar').isVisible());

    // Hover a cell with a house/building -> verify cinnabar eviction tint
    const occupiedCell = await page.evaluate(() => {
      const w = window.__JIANGNAN_DEBUG__.getActiveWorldSnapshot();
      const found = w.cells.find((c) => c.terrain === 'stoneBank' && c.structure.type !== 'none');
      return found ? { col: found.col, row: found.row } : { col: 15, row: 15 };
    });
    const hoverEvict = await page.evaluate(
      ({ col, row }) => window.__JIANGNAN_DEBUG__.hoverAutonomySculpt(col, row),
      occupiedCell,
    );
    const snapHover = await page.evaluate(() => window.__JIANGNAN_DEBUG__.getAutonomyState());
    check(
      'hovering an occupied bank cell with 开河 switches follow ghost to cinnabar tint',
      hoverEvict?.willEvict === true && snapHover.sculptVisual.ghostTint === 'cinnabar',
    );

    // Begin an active drag stroke -> verify OrbitControls rotate/pan locked while wheel zoom stays enabled!
    const bakesBeforeDrag = await page.evaluate(() => window.__JIANGNAN_DEBUG__.getRenderingStats().staticBakes);
    const dragCells = [
      { col: occupiedCell.col, row: occupiedCell.row },
      { col: occupiedCell.col + 1, row: occupiedCell.row },
      { col: occupiedCell.col + 2, row: occupiedCell.row },
      { col: occupiedCell.col + 3, row: occupiedCell.row },
    ];
    await page.evaluate((cells) => window.__JIANGNAN_DEBUG__.beginAutonomySculptDrag(cells, 'water'), dragCells);
    const midDrag = await page.evaluate(() => ({
      orbit: window.__JIANGNAN_DEBUG__.getOrbitControlsState(),
      bakes: window.__JIANGNAN_DEBUG__.getRenderingStats().staticBakes,
      snap: window.__JIANGNAN_DEBUG__.getAutonomyState(),
    }));
    check(
      'during sculpt drag, OrbitControls rotate/pan are locked while wheel zoom stays enabled and zero heightmap bakes occur',
      midDrag.orbit.enabled === true &&
        midDrag.orbit.enableRotate === false &&
        midDrag.orbit.enablePan === false &&
        midDrag.orbit.enableZoom === true &&
        midDrag.bakes === bakesBeforeDrag &&
        midDrag.snap.sculptVisual.dragging === true,
    );
    await capture(page, 'water-sculpt-toolbar-drag.png');

    // Open poem modal during active drag -> must cancel drag and restore OrbitControls!
    await page.locator('.ink-btn-poem').click();
    await page.waitForTimeout(350);
    const afterModal = await page.evaluate(() => ({
      orbit: window.__JIANGNAN_DEBUG__.getOrbitControlsState(),
      snap: window.__JIANGNAN_DEBUG__.getAutonomyState(),
    }));
    check(
      'opening modal cancels uncommitted sculpt drag and restores OrbitControls',
      afterModal.snap.sculptVisual.dragging === false &&
        afterModal.orbit.enableRotate === true &&
        afterModal.orbit.enablePan === true,
    );
    // Close modal via Escape
    await page.keyboard.press('Escape');
    await page.waitForTimeout(220);

    // IME guard: KeyB during compositionstart must NOT exit sculpt mode
    const imeBlocked = await page.evaluate(() => {
      window.dispatchEvent(new Event('compositionstart'));
      window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyB', bubbles: true }));
      const stillOn = window.__JIANGNAN_DEBUG__.getAutonomyState().sculptMode;
      window.dispatchEvent(new Event('compositionend'));
      return stillOn;
    });
    check('IME composition blocks KeyB shortcut cleanly', imeBlocked === true);

    // Single heightmap bake per committed stroke
    const bakesBeforeCommit = await page.evaluate(() => window.__JIANGNAN_DEBUG__.getRenderingStats().staticBakes);
    await page.evaluate((cells) => window.__JIANGNAN_DEBUG__.paintAutonomySculpt(cells, 'water'), dragCells);
    await page.waitForTimeout(250);
    const bakesAfterCommit = await page.evaluate(() => window.__JIANGNAN_DEBUG__.getRenderingStats().staticBakes);
    check(
      'committed sculpt stroke triggers at most one heightmap bake',
      bakesAfterCommit - bakesBeforeCommit === 1,
      `before=${bakesBeforeCommit}, after=${bakesAfterCommit}`,
    );

    // Verify dispose lifecycle leaks zero geometries/textures
    const disposeAudit = await page.evaluate(() => window.__JIANGNAN_DEBUG__.verifyAutonomyDispose());
    report.disposeAudit = disposeAudit;
    check(
      'autonomy + sculpt runtime dispose leaks zero GPU geometries and textures',
      disposeAudit.disposed === true &&
        disposeAudit.geometriesAfter <= disposeAudit.geometriesBefore &&
        disposeAudit.texturesAfter <= disposeAudit.texturesBefore,
      JSON.stringify(disposeAudit),
    );
    await auditZeroWrites(page, 'shot 1 session');
    await context.close();
  }

  // 4. Shot 2: canal-dug-artisans-bridge-street.png
  {
    const { page, context } = await makePage();
    await go(
      page,
      '?mode=autonomy&autonomyPreviewSteps=0&autonomySeed=40201&waterway=blankBank&personality=bridgeWaterway&autonomyFast=1&cam=overview&time=day&outline=1&season=spring&festival=none',
    );
    // Dig a clear 1-cell winding canal right through the bank
    await page.evaluate(() => {
      window.__JIANGNAN_DEBUG__.setAutonomySculptMode(true);
      const canal = [];
      for (let r = 4; r <= 35; r += 1) canal.push({ col: 20, row: r });
      for (let c = 10; c <= 30; c += 1) canal.push({ col: c, row: 19 });
      window.__JIANGNAN_DEBUG__.paintAutonomySculpt(canal, 'water');
      window.__JIANGNAN_DEBUG__.setAutonomySculptMode(false);
      // Let artisans bridge the dug canals & line the banks with houses/streets
      for (let i = 0; i < 6; i += 1) {
        window.__JIANGNAN_DEBUG__.advanceAutonomy(25, true);
      }
    });
    const stats = await page.evaluate(() => {
      const w = window.__JIANGNAN_DEBUG__.getActiveWorldSnapshot();
      const bridges = w.cells.filter((c) =>
        ['archBridge', 'flatBridge', 'zigzagBridge'].includes(c.structure.type),
      ).length;
      const houses = w.cells.filter((c) => c.structure.type === 'house').length;
      return { bridges, houses, snap: window.__JIANGNAN_DEBUG__.getAutonomyState() };
    });
    report.metrics.canalDug = { bridges: stats.bridges, houses: stats.houses, step: stats.snap.step };
    check(
      'artisans bridge player-dug canal and build waterfront streets',
      stats.bridges >= 2 && stats.houses >= 6,
      JSON.stringify(report.metrics.canalDug),
    );
    await capture(page, 'canal-dug-artisans-bridge-street.png');
    await auditZeroWrites(page, 'shot 2 session');
    await context.close();
  }

  // 5. Shot 3: player-islet-pagoda-built.png
  {
    const { page, context } = await makePage();
    await go(
      page,
      '?mode=autonomy&autonomyPreviewSteps=175&autonomySeed=40002&waterway=windingCanal&personality=balanced&autonomyFast=1&cam=overview&time=dusk&outline=1&season=spring&festival=none',
    );
    const beforePagodas = await page.evaluate(
      () =>
        window.__JIANGNAN_DEBUG__
          .getActiveWorldSnapshot()
          .cells.filter((c) => c.structure.type === 'pagoda').length,
    );
    // Sculpt a new 5-cell cross islet in open water and let artisans erect a second pagoda!
    await page.evaluate(() => {
      window.__JIANGNAN_DEBUG__.setAutonomySculptMode(true);
      window.__JIANGNAN_DEBUG__.paintAutonomySculpt(
        [
          { col: 5, row: 18 },
          { col: 4, row: 18 },
          { col: 6, row: 18 },
          { col: 5, row: 17 },
          { col: 5, row: 19 },
        ],
        'islet',
      );
      window.__JIANGNAN_DEBUG__.setAutonomySculptMode(false);
      window.__JIANGNAN_DEBUG__.advanceAutonomy(30, true);
    });
    const afterPagodas = await page.evaluate(
      () =>
        window.__JIANGNAN_DEBUG__
          .getActiveWorldSnapshot()
          .cells.filter((c) => c.structure.type === 'pagoda').length,
    );
    report.metrics.isletPagoda = { beforePagodas, afterPagodas };
    check(
      'settled chapter-5 town erects a new pagoda on player-sculpted islet',
      beforePagodas === 1 && afterPagodas === 2,
      JSON.stringify(report.metrics.isletPagoda),
    );
    await capture(page, 'player-islet-pagoda-built.png');
    await auditZeroWrites(page, 'shot 3 session');
    await context.close();
  }

  // 6. Shot 4: blank-custom-waterway-town.png
  {
    const { page, context } = await makePage();
    await go(
      page,
      '?mode=autonomy&autonomyPreviewSteps=0&autonomySeed=40401&waterway=windingCanal&autonomyFast=1&cam=overview&time=day&outline=1&season=spring&festival=none',
    );
    // Trigger 自绘水系 -> 净水开局 via UI confirm flow
    await page.evaluate(() => window.__JIANGNAN_DEBUG__.setAutonomyChronicleCollapsed(false));
    await page.locator('[data-action="autonomy-custom-waterway"]').click();
    await page.locator('[data-action="autonomy-confirm-blank-water"]').click();
    await page.waitForTimeout(180);

    const blankSnap = await page.evaluate(() => window.__JIANGNAN_DEBUG__.getAutonomyState());
    check(
      'blankWater starts with zero land, hides artisans, and activates stoneBank sculpt brush',
      blankSnap.waterway === 'blankWater' &&
        blankSnap.hasLand === false &&
        blankSnap.sculptMode === true &&
        blankSnap.sculptBrush === 'stoneBank',
    );

    // Sculpt twin banks + central canal + outer islet, then let artisans arrive & build!
    await page.evaluate(() => {
      const banks = [];
      for (let r = 12; r <= 27; r += 1) {
        for (let c = 11; c <= 28; c += 1) {
          if (c !== 19 && c !== 20 && r !== 20) banks.push({ col: c, row: r });
        }
      }
      window.__JIANGNAN_DEBUG__.paintAutonomySculpt(banks, 'stoneBank');
      window.__JIANGNAN_DEBUG__.paintAutonomySculpt(
        [
          { col: 20, row: 7 },
          { col: 19, row: 7 },
          { col: 21, row: 7 },
          { col: 20, row: 6 },
          { col: 20, row: 8 },
        ],
        'islet',
      );
      window.__JIANGNAN_DEBUG__.setAutonomySculptMode(false);
      for (let i = 0; i < 6; i += 1) {
        window.__JIANGNAN_DEBUG__.advanceAutonomy(25, true);
      }
    });
    const grownSnap = await page.evaluate(() => ({
      snap: window.__JIANGNAN_DEBUG__.getAutonomyState(),
      builtCount: window.__JIANGNAN_DEBUG__
        .getActiveWorldSnapshot()
        .cells.filter((c) => c.structure.type !== 'none').length,
    }));
    report.metrics.blankCustomTown = {
      hasLand: grownSnap.snap.hasLand,
      step: grownSnap.snap.step,
      builtCount: grownSnap.builtCount,
    };
    check(
      'artisans enter blankWater after player sculpts banks and grow a living town',
      grownSnap.snap.hasLand === true && grownSnap.builtCount >= 10,
      JSON.stringify(report.metrics.blankCustomTown),
    );
    await capture(page, 'blank-custom-waterway-town.png');
    await auditZeroWrites(page, 'shot 4 session');
    await context.close();
  }

  // 7. Shot 5: sculpt-undo-and-dual-scroll-safe.png (normal non-debug session: ONLY autonomy:v1 written; world:v3 & free History byte-identical!)
  {
    const normalInitial = {
      'jiangnan-ink:scenery': JSON.stringify({ version: 1, gridSize: 40, found: {}, hints: [] }),
    };
    const { page, context } = await makePage(undefined, normalInitial);
    await go(page, '');
    // Make a free-scroll edit so free History has past depth > 0 and world:v3 is saved
    await page.evaluate(() => {
      window.__JIANGNAN_DEBUG__.setBuildTool({ brush: 'foliage', foliageVariant: 'willow' });
      const w = window.__JIANGNAN_DEBUG__.getWorldSnapshot();
      const emptyBank = w.cells.find((c) => c.terrain === 'stoneBank' && c.structure.type === 'none');
      if (emptyBank) window.__JIANGNAN_DEBUG__.applyCell(emptyBank.col, emptyBank.row);
    });
    const freeBaseline = await page.evaluate(() => {
      window.__STEP40_WRITES__ = [];
      return {
        freeHistory: window.__JIANGNAN_DEBUG__.getFreeHistorySerialized(),
        worldV3: localStorage.getItem('jiangnan-ink:world:v3'),
        scenery: localStorage.getItem('jiangnan-ink:scenery'),
      };
    });

    // Switch to autonomy scroll, sculpt, undo, redo, undo
    await page.evaluate(async () => {
      await window.__JIANGNAN_DEBUG__.setScrollMode('autonomy');
      window.__JIANGNAN_DEBUG__.setAutonomySculptMode(true);
      window.__JIANGNAN_DEBUG__.paintAutonomySculpt(
        [
          { col: 15, row: 15 },
          { col: 16, row: 15 },
          { col: 17, row: 15 },
        ],
        'water',
      );
      window.__JIANGNAN_DEBUG__.undoAutonomySculpt();
      window.__JIANGNAN_DEBUG__.redoAutonomySculpt();
      window.__JIANGNAN_DEBUG__.undoAutonomySculpt();
    });

    const autonomyAudit = await page.evaluate(() => ({
      writes: window.__STEP40_WRITES__,
      worldV3: localStorage.getItem('jiangnan-ink:world:v3'),
      scenery: localStorage.getItem('jiangnan-ink:scenery'),
      autonomy: localStorage.getItem('jiangnan-ink:autonomy:v1'),
      snap: window.__JIANGNAN_DEBUG__.getAutonomyState(),
    }));
    check(
      'normal autonomy sculpt + undo/redo writes ONLY jiangnan-ink:autonomy:v1, never world:v3 or scenery',
      autonomyAudit.writes.length > 0 &&
        autonomyAudit.writes.every((w) => w.key === 'jiangnan-ink:autonomy:v1') &&
        autonomyAudit.worldV3 === freeBaseline.worldV3 &&
        autonomyAudit.scenery === freeBaseline.scenery &&
        Boolean(autonomyAudit.autonomy),
      JSON.stringify(autonomyAudit.writes),
    );

    await capture(page, 'sculpt-undo-and-dual-scroll-safe.png');

    // Switch back to free scroll -> world:v3 and free History must be byte-for-byte identical!
    await page.evaluate(async () => {
      await window.__JIANGNAN_DEBUG__.setScrollMode('free');
    });
    const afterReturn = await page.evaluate(() => ({
      mode: window.__JIANGNAN_DEBUG__.getScrollMode(),
      freeHistory: window.__JIANGNAN_DEBUG__.getFreeHistorySerialized(),
      worldV3: localStorage.getItem('jiangnan-ink:world:v3'),
      scenery: localStorage.getItem('jiangnan-ink:scenery'),
    }));
    check(
      'switching back to free scroll preserves world:v3 and free History byte-for-byte',
      afterReturn.mode === 'free' &&
        afterReturn.freeHistory === freeBaseline.freeHistory &&
        afterReturn.worldV3 === freeBaseline.worldV3 &&
        afterReturn.scenery === freeBaseline.scenery,
    );
    await context.close();
  }

  // 8. Shot 6: mobile-390x844-water-sculpt.png
  {
    const { page, context } = await makePage({ width: 390, height: 844 });
    await go(
      page,
      '?mode=autonomy&autonomyPreviewSteps=120&autonomySeed=40601&waterway=windingCanal&cam=overview&time=day&outline=1&season=spring&festival=none',
    );
    await page.evaluate(() => {
      window.__JIANGNAN_DEBUG__.setAutonomySculptMode(true);
      window.__JIANGNAN_DEBUG__.hoverAutonomySculpt(18, 18);
    });
    const layoutAudit = await page.evaluate(() => {
      const overflow = document.documentElement.scrollWidth > window.innerWidth;
      const toolbarRect = document.querySelector('.ink-sculpt-toolbar')?.getBoundingClientRect();
      const controlRect = document.querySelector('.ink-control-bar')?.getBoundingClientRect();
      const chronicleRect = document.querySelector('.ink-chronicle')?.getBoundingClientRect();
      const overlaps = (a, b) =>
        Boolean(
          a &&
            b &&
            a.width > 0 &&
            b.width > 0 &&
            a.left < b.right &&
            a.right > b.left &&
            a.top < b.bottom &&
            a.bottom > b.top,
        );
      return {
        overflow,
        toolbarVsControl: overlaps(toolbarRect, controlRect),
        toolbarVsChronicle: overlaps(toolbarRect, chronicleRect),
        toolbarWithinViewport: Boolean(
          toolbarRect && toolbarRect.left >= 0 && toolbarRect.right <= window.innerWidth + 1,
        ),
      };
    });
    report.metrics.mobileLayout = layoutAudit;
    check(
      '390x844 mobile water-sculpt UI has zero overflow and zero overlap',
      !layoutAudit.overflow &&
        !layoutAudit.toolbarVsControl &&
        !layoutAudit.toolbarVsChronicle &&
        layoutAudit.toolbarWithinViewport,
      JSON.stringify(layoutAudit),
    );
    await capture(page, 'mobile-390x844-water-sculpt.png');
    await auditZeroWrites(page, 'mobile session');
    await context.close();
  }

  check('all six prescribed screenshots were produced', report.shots.length === 6);
  check('zero browser console or page errors', report.errors.length === 0, JSON.stringify(report.errors));
} finally {
  writeFileSync(path.join(out, 'browser-checks.json'), JSON.stringify(report, null, 2));
  await browser.close();
  await new Promise((resolve) => server.httpServer.close(resolve));
}
