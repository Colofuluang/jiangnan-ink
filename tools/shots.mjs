import { runStep14Shots } from './step14-shots.mjs';
import { runStep15Shots } from './step15-shots.mjs';
import { runStep16Shots } from './step16-shots.mjs';
import { runStep17Shots } from './step17-shots.mjs';
import { existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import process from 'node:process';
import { chromium } from 'playwright';
import { createServer } from 'vite';

const ROOT_DIR = process.cwd();
const OUTPUT_DIR = path.join(ROOT_DIR, '.context', 'step13-shots');
const BEFORE_DIR = path.join(OUTPUT_DIR, 'before');
const PORT = 4180;
const BASE_URL = `http://localhost:${PORT}`;
const SYSTEM_CHROME =
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';

const SHOTS = [
  { name: 'world32-overview-day.png', label: '32 x 32 world / same projection', query: '?town=default&cam=overview&time=day&weather=clear', orthographic: true },
  { name: 'ground-layers-close.png', label: 'Moss / flagstone / masonry shore', query: '?town=default&cam=bridge&time=day&weather=clear', fixture: 'court', camera: [[-70, 32, 55], [-35, 1.4, 18], 46] },
  { name: 'v1-migration.png', label: 'v1 centered in the larger lake / same projection', query: '?cam=overview&time=day&weather=clear', orthographic: true, migration: true },
  { name: 'edge-close.png', label: 'Expanded south-east edge (outside the v1 buildable map)', query: '?town=default&cam=bridge&time=day&weather=clear', fixture: 'edge', camera: [[112, 30, 111], [81, 1.4, 73], 44] },
  { name: 'bridge-day.png', label: 'Original bridge perspective regression', query: '?town=default&cam=bridge&time=day&weather=clear' },
];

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

async function waitFrames(page, count = 4) {
  await page.evaluate(
    (n) =>
      new Promise((resolve) => {
        let left = n;
        const step = () => {
          left -= 1;
          if (left <= 0) {
            resolve();
          } else {
            globalThis.requestAnimationFrame(step);
          }
        };
        globalThis.requestAnimationFrame(step);
      }),
    count,
  );
}

async function stitchComparison(page, beforePath, afterPath, outPath, title) {
  const [beforeBuf, afterBuf] = await Promise.all([
    readFile(beforePath),
    readFile(afterPath),
  ]);
  const beforeDataUrl = `data:image/png;base64,${beforeBuf.toString('base64')}`;
  const afterDataUrl = `data:image/png;base64,${afterBuf.toString('base64')}`;

  const mergedBase64 = await page.evaluate(
    async ({ leftSrc, rightSrc, heading }) => {
      const loadImg = (src) =>
        new Promise((resolve, reject) => {
          const img = new globalThis.Image();
          img.onload = () => resolve(img);
          img.onerror = reject;
          img.src = src;
        });

      const [leftImg, rightImg] = await Promise.all([
        loadImg(leftSrc),
        loadImg(rightSrc),
      ]);
      const headerH = 56;
      const gap = 16;
      const pad = 16;
      const w = leftImg.width + rightImg.width + gap + pad * 2;
      const h = Math.max(leftImg.height, rightImg.height) + headerH + pad * 2;

      const canvas = globalThis.document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        throw new Error('Missing 2D canvas context');
      }

      ctx.fillStyle = '#f4efe6';
      ctx.fillRect(0, 0, w, h);

      ctx.fillStyle = '#262321';
      ctx.font = '600 20px system-ui, -apple-system, sans-serif';
      ctx.fillText(`Step 9 (Before · PBR) — ${heading}`, pad + 8, pad + 32);
      ctx.fillText(
        `Current (After · Jiangnan Ink) — ${heading}`,
        pad + leftImg.width + gap + 8,
        pad + 32,
      );

      ctx.drawImage(leftImg, pad, pad + headerH);
      ctx.drawImage(rightImg, pad + leftImg.width + gap, pad + headerH);

      ctx.strokeStyle = 'rgba(38, 35, 33, 0.24)';
      ctx.lineWidth = 2;
      ctx.strokeRect(pad, pad + headerH, leftImg.width, leftImg.height);
      ctx.strokeRect(
        pad + leftImg.width + gap,
        pad + headerH,
        rightImg.width,
        rightImg.height,
      );

      return canvas.toDataURL('image/png').replace(/^data:image\/png;base64,/, '');
    },
    { leftSrc: beforeDataUrl, rightSrc: afterDataUrl, heading: title },
  );

  await writeFile(outPath, Buffer.from(mergedBase64, 'base64'));
}

async function main() {
  if (process.argv.includes('--step33')) return import('./step33-shots.mjs');
  if (process.argv.includes('--step34')) return import('./step34-shots.mjs');
  if (process.argv.includes('--step32')) return import('./step32-shots.mjs');
  if (process.argv.includes('--step14')) {
    return runStep14Shots({ launchBrowser, waitForSceneReady, waitFrames, stitchComparison });
  }
  if (process.argv.includes('--step15')) {
    return runStep15Shots({ launchBrowser, waitForSceneReady, waitFrames, stitchComparison });
  }
  if (process.argv.includes('--step16')) {
    return runStep16Shots({ launchBrowser, waitForSceneReady, waitFrames });
  }
  if (!process.argv.includes('--step13') && !process.argv.includes('--prepare-baseline')) {
    return runStep17Shots({ launchBrowser, waitForSceneReady, waitFrames });
  }
  await mkdir(OUTPUT_DIR, { recursive: true });
  await mkdir(BEFORE_DIR, { recursive: true });
  const baselineRoot = path.join(ROOT_DIR, '.context/step13/step9-baseline');
  // Recreate from the accepted commit so a clean checkout needs no ignored local artifacts.
  await mkdir(baselineRoot, { recursive: true });
  const archive = execFileSync('git', ['archive', '2544455'], { cwd: ROOT_DIR, maxBuffer: 64 * 1024 * 1024 });
  execFileSync('tar', ['-x', '-C', baselineRoot], { input: archive });
  if (process.argv.includes('--prepare-baseline')) { console.log(`Prepared Step 9 baseline: ${baselineRoot}`); return; }
  const servers = [];
  let browser;
  try {
    for (const [root, port] of [[ROOT_DIR, PORT], [baselineRoot, PORT + 1]]) {
      const server = await createServer({ root, logLevel: 'warn', server: { host: 'localhost', port, strictPort: true } });
      await server.listen();
      servers.push(server);
    }
    browser = await launchBrowser();
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
    // Freeze simulation elapsed time at 0 for both versions; rAF still drives render/ready.
    await context.addInitScript(() => {
      const request = globalThis.requestAnimationFrame.bind(globalThis);
      const start = performance.now();
      globalThis.requestAnimationFrame = callback => request(() => callback(start));
    });
    const errors = [];
    const page = await context.newPage();
    page.on('pageerror', e => errors.push(e.message));
    page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
    const measurements = [];
    await page.route('**/src/main.ts', async route => {
      const response = await route.fetch();
      const body = (await response.text()).replace('container.appendChild(renderer.domElement);', `container.appendChild(renderer.domElement);
        const renderForCheck = renderer.render.bind(renderer);
        renderer.render = (s, c) => {
          if (s === scene && globalThis.__STEP13_MATCH_CAMERA__) {
            const spec = globalThis.__STEP13_MATCH_CAMERA__;
            const matched = new THREE.OrthographicCamera(...spec.frustum);
            matched.position.fromArray(spec.position); matched.quaternion.fromArray(spec.quaternion);
            matched.zoom = spec.zoom; matched.updateProjectionMatrix(); matched.updateMatrixWorld();
            c = matched;
          }
          renderForCheck(s, c);
          if (s === scene) globalThis.__STEP13_METRICS__ = { calls: renderer.info.render.calls, type: c.type, position: c.position.toArray(), quaternion: c.quaternion.toArray(), zoom: c.zoom, frustum: [c.left,c.right,c.top,c.bottom,c.near,c.far] };
        };`);
      await route.fulfill({ response, body: body.replace('window.__JIANGNAN_READY__ = true;', 'globalThis.__STEP13_SHOTS__ = { getWorld: () => worldHistory.present, setWorld: w => { worldHistory = createHistory(w); townBuilder.rebuild(w); } }; window.__JIANGNAN_READY__ = true;') });
    });
    for (const shot of SHOTS) {
      let matchCamera;
      for (const baseline of [false, true]) {
        const base = baseline ? `http://localhost:${PORT + 1}` : BASE_URL;
        await page.goto(`${base}/${shot.query}`, { waitUntil: 'domcontentloaded' });
        await waitForSceneReady(page);
        if (shot.migration && !baseline) {
          await page.goto(`http://localhost:${PORT + 1}/?town=default&cam=bridge`);
          await waitForSceneReady(page);
          const v1 = await page.evaluate(() => globalThis.__STEP13_SHOTS__.getWorld());
          await page.goto(`${BASE_URL}/?town=default&cam=overview`);
          await waitForSceneReady(page);
          await page.evaluate(v1 => { globalThis.localStorage.clear(); globalThis.localStorage.setItem('jiangnan-ink:world:v1', JSON.stringify(v1)); }, v1);
          await page.goto(`${BASE_URL}/${shot.query}`);
          await waitForSceneReady(page);
          assert.equal(await page.evaluate(() => globalThis.__JIANGNAN_DEBUG__.getTownStats().source), 'storage');
        }
        if (shot.fixture) await page.evaluate(async ({ fixture, baseline }) => {
          const { applyEdit } = await import('/src/world/grid.ts');
          const state = globalThis.__STEP13_SHOTS__;
          let w = state.getWorld();
          const offset = w.cols === 18 ? 0 : 7;
          if (fixture === 'court') {
            for (let r = 11; r <= 17; r++) for (let c = 1; c <= 5; c++) w = applyEdit(w, { kind: 'setTerrain', col: c + offset, row: r + offset, terrain: 'stoneBank' });
            for (const [c, r, type] of [[2, 13, 'house'], [2, 15, 'willow'], [3, 16, 'peach']]) w = applyEdit(w, { kind: 'placeStructure', col: c + offset, row: r + offset, structure: { type, facing: 'E' } });
          } else if (!baseline) {
            for (let r = 27; r <= 31; r++) for (let c = 27; c <= 31; c++) w = applyEdit(w, { kind: 'setTerrain', col: c, row: r, terrain: 'stoneBank' });
            w = applyEdit(w, { kind: 'placeStructure', col: 30, row: 30, structure: { type: 'house', facing: 'S' } });
            w = applyEdit(w, { kind: 'placeStructure', col: 31, row: 28, structure: { type: 'willow', facing: 'E' } });
          }
          state.setWorld(w);
        }, { fixture: shot.fixture, baseline });
        if (shot.camera) await page.evaluate(([pos, target, fov]) => globalThis.__JIANGNAN_DEBUG__.setCameraView(pos, target, fov), shot.camera);
        if (baseline && shot.orthographic) await page.evaluate(spec => { globalThis.__STEP13_MATCH_CAMERA__ = spec; }, matchCamera);
        if (shot.ghost) {
          const hover = await page.evaluate(([col, row]) => globalThis.__JIANGNAN_DEBUG__.previewCell(col, row), shot.ghost);
          assert.equal(hover?.valid, true, 'show a valid blue-ink build ghost');
        }
        await waitFrames(page, 8);
        const measurement = await page.evaluate(() => globalThis.__STEP13_METRICS__);
        if (!baseline) matchCamera = measurement;
        measurements.push({ shot: shot.name, version: baseline ? 'Step 9' : 'Step 13', ...measurement });
        if (!baseline) {
          const stats = await page.evaluate(() => globalThis.__JIANGNAN_DEBUG__.getTownStats());
          if (!shot.fixture) assert.equal(stats.houseCount, 16);
          if (!shot.fixture) assert.equal(stats.wallCount, 10);
          assert.equal(stats.bridgeCount, 1);
          assert.equal(stats.pagodaCount, 1);
          console.log(shot.name, JSON.stringify(await page.evaluate(() => globalThis.__JIANGNAN_DEBUG__.getRenderingStats())));
        }
        const out = path.join(baseline ? BEFORE_DIR : OUTPUT_DIR, shot.name);
        await page.screenshot({ path: out });
        console.log(`Captured ${out}`);
      }
      await stitchComparison(page, path.join(BEFORE_DIR, shot.name), path.join(OUTPUT_DIR, shot.name), path.join(OUTPUT_DIR, `compare-${shot.name}`), shot.label);
    }
    await writeFile(path.join(OUTPUT_DIR, 'capture.json'), JSON.stringify({ baseline: '2544455 (Step 9)', viewport: [1440, 900], deviceScaleFactor: 1, simulationTime: 0, comparisonNote: 'Step 9 uses accepted source 2544455; orthographic views use render-only camera injection to match Step 13 projection exactly. Bridge retains its original perspective in both versions. Counts include each final main-scene render only, excluding grounding passes.', measurements, shots: SHOTS, errors }, null, 2));
    assert.deepEqual(errors, [], 'no runtime / WebGL shader errors');
    await context.close();
  } finally {
    await browser?.close();
    for (const server of servers) await server.close();
  }
}
main().catch(err => { console.error(err); process.exit(1); });
