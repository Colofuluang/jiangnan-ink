/* global window, document, Image */
import assert from 'node:assert/strict';
import { mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';
import { preview } from 'vite';

const out = path.resolve('.context/step39-shots');
mkdirSync(out, { recursive: true });
const report = { checks: [], shots: [], errors: [], chunks: [], stages: {}, zeroWrites: true, homepageAutonomyRequests: [] };
const check = (name, ok) => { assert.ok(ok, name); report.checks.push(name); console.log('PASS', name); };
report.chunks = readdirSync('dist/assets').filter(f => !f.startsWith('._') && f.endsWith('.js')).map(file => ({ file, bytes: statSync(`dist/assets/${file}`).size }));
check('every JS chunk is strictly below 500,000 B', report.chunks.every(c => c.bytes < 500000));
const server = await preview({ preview: { host: '127.0.0.1', port: 4199, strictPort: true } });
let browser;
try {
  browser = await chromium.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true, args: ['--ignore-gpu-blocklist', '--enable-gpu', '--use-angle=metal'] });
} catch {
  browser = await chromium.launch({ headless: true, args: ['--single-process', '--use-gl=angle', '--use-angle=swiftshader'] });
}
const sentinels = {
  'jiangnan-ink:world:v3': '{"sentinel":"step39-free-keep"}',
  'jiangnan-ink:scenery': '{"sentinel":"step39-scenery-keep"}',
  'jiangnan-ink:autonomy:v1': '{"sentinel":"step39-autonomy-keep"}',
};
const makePage = async (viewport = { width: 1440, height: 1000 }, initialStorage = sentinels) => {
  const context = await browser.newContext({ viewport, deviceScaleFactor: 1 });
  await context.addInitScript(values => {
    if (!window.sessionStorage.getItem('step39-seeded')) {
      for (const [key, value] of Object.entries(values)) localStorage.setItem(key, value);
      window.sessionStorage.setItem('step39-seeded', '1');
    }
    window.__STEP39_WRITES__ = [];
    for (const method of ['setItem', 'removeItem', 'clear']) {
      const original = Storage.prototype[method];
      Storage.prototype[method] = function (...args) {
        if (this === localStorage) window.__STEP39_WRITES__.push({ method, key: args[0] });
        return original.apply(this, args);
      };
    }
  }, initialStorage);
  const page = await context.newPage();
  page.on('pageerror', e => report.errors.push(String(e)));
  page.on('console', m => { if (m.type() === 'error') report.errors.push(m.text()); });
  return { page, context };
};
const go = async (page, query) => {
  await page.goto(`http://127.0.0.1:4199/${query}`);
  await page.waitForFunction(() => window.__JIANGNAN_READY__ === true);
  await page.waitForTimeout(350);
};
const audit = async page => {
  const result = await page.evaluate(() => ({ writes: window.__STEP39_WRITES__, storage: { ...localStorage } }));
  check('session has zero storage mutations and preserves all three saves byte for byte', result.writes.length === 0 && Object.entries(sentinels).every(([k, v]) => result.storage[k] === v));
};
const capture = async (page, file) => {
  await page.screenshot({ path: path.join(out, file) });
  report.shots.push(file);
  return 'data:image/png;base64,' + (await page.screenshot()).toString('base64');
};
const montage = async (page, panels, labels, file, columns) => {
  const url = await page.evaluate(async ({ panels, labels, columns }) => {
    const images = await Promise.all(panels.map(src => new Promise(resolve => { const img = new Image(); img.onload = () => resolve(img); img.src = src; })));
    const width = 1000, height = Math.round(images[0].height / images[0].width * width), header = 46;
    const canvas = document.createElement('canvas');
    canvas.width = columns * width; canvas.height = Math.ceil(images.length / columns) * (height + header);
    const ctx = canvas.getContext('2d'); ctx.fillStyle = '#f4efe6'; ctx.fillRect(0, 0, canvas.width, canvas.height);
    images.forEach((img, i) => { const x = i % columns * width, y = Math.floor(i / columns) * (height + header); ctx.fillStyle = '#394b50'; ctx.font = '22px serif'; ctx.fillText(labels[i], x + 20, y + 31); ctx.drawImage(img, x, y + header, width, height); });
    return canvas.toDataURL();
  }, { panels, labels, columns });
  writeFileSync(path.join(out, file), Buffer.from(url.split(',')[1], 'base64'));
  report.shots.push(file);
};
try {
  const { page: home, context: homeContext } = await makePage();
  home.on('request', req => { if (/\/assets\/(?:autonomy|scaffolding)/.test(req.url())) report.homepageAutonomyRequests.push(req.url()); });
  await go(home, '?cam=overview&time=day&outline=1');
  check('default homepage downloads zero autonomy or scaffolding chunks', report.homepageAutonomyRequests.length === 0);
  await audit(home);
  await homeContext.close();

  const { page, context } = await makePage();
  const stages = [
    [25, 1, 'stage1-ferry-bridge-25.png'], [55, 2, 'stage2-waterside-cottages-55.png'],
    [95, 3, 'stage3-bridgehead-market-95.png'], [125, 4, 'stage4-backyard-gardens-125.png'],
    [160, 5, 'stage5-pagoda-ancient-town-160.png'],
  ];
  for (const [steps, chapter, file] of stages) {
    await go(page, `?mode=autonomy&autonomyPreviewSteps=${steps}&autonomySeed=39001&waterway=windingCanal&personality=balanced&cam=overview&time=dusk&outline=1&season=spring&festival=none`);
    const snap = await page.evaluate(() => window.__JIANGNAN_DEBUG__.getAutonomyState());
    check(`${file} is frozen at the exact step and chapter`, snap.step === steps && snap.chapter === chapter && !snap.persistAllowed);
    check(`${file} visibly labels the chapter with safe text`, await page.locator('.ink-chronicle-title').textContent() === `水乡记事 · ${snap.chapterLabel}`);
    report.stages[file] = snap;
    await capture(page, file);
    await audit(page);
  }
  const panels = [];
  for (const waterway of ['windingCanal', 'twinStreams', 'clearLakeIslet', 'canalNetwork']) {
    await go(page, `?mode=autonomy&autonomyPreviewSteps=160&autonomySeed=39001&waterway=${waterway}&personality=balanced&cam=overview&time=day&outline=1&season=spring&festival=none`);
    panels.push('data:image/png;base64,' + (await page.screenshot()).toString('base64'));
    await audit(page);
  }
  await montage(page, panels, ['曲水穿镇 · 160', '双溪汇湾 · 160', '澄湖孤洲 · 160', '水网港汊 · 160'], 'compare-four-archetypes-160.png', 2);
  const generated = [];
  for (const town of ['crossCanal', 'ringLakePagoda', 'windingTeaGarden']) {
    await go(page, `?town=${town}&seed=jiangnan-v3&cam=overview&time=dusk&outline=1&season=spring&festival=none`);
    generated.push('data:image/png;base64,' + (await page.screenshot()).toString('base64'));
    await audit(page);
  }
  await montage(page, generated, ['双河十字水镇', '环湖孤洲古塔', '曲水茶街园林'], 'free-generator-ancient-flavor.png', 3);
  await context.close();
  const { page: mobile, context: mobileContext } = await makePage({ width: 390, height: 844 });
  await go(mobile, '?mode=autonomy&autonomyPreviewSteps=160&autonomySeed=39001&cam=overview');
  await mobile.evaluate(() => window.__JIANGNAN_DEBUG__.setAutonomyChronicleCollapsed(false));
  check('mobile expanded chapter panel has no horizontal overflow', await mobile.evaluate(() => document.documentElement.scrollWidth === window.innerWidth));
  await audit(mobile);
  await mobileContext.close();
  // Normal (non-preview) idle chapter transitions persist only the autonomy save, then survive reload.
  const fixture = JSON.parse(readFileSync(path.join(out, 'runtime-fixture.json'), 'utf8'));
  const normalSaves = { ...sentinels,
    'jiangnan-ink:world:v3': JSON.stringify(fixture.world),
    'jiangnan-ink:scenery': JSON.stringify({ version: 1, gridSize: 40, found: {}, hints: [] }),
    'jiangnan-ink:autonomy:v1': JSON.stringify(fixture),
  };
  const { page: normal, context: normalContext } = await makePage(undefined, normalSaves);
  await go(normal, '');
  await normal.evaluate(async () => { await window.__JIANGNAN_DEBUG__.setScrollMode('autonomy'); window.__JIANGNAN_DEBUG__.advanceAutonomy(200, true); });
  const idleSave = await normal.evaluate(() => ({ state: window.__JIANGNAN_DEBUG__.getAutonomyState(), saved: JSON.parse(localStorage.getItem('jiangnan-ink:autonomy:v1')), values: { ...localStorage }, writes: window.__STEP39_WRITES__ }));
  check('normal idle chapter progression is persisted without a construction commit', idleSave.state.chapter === 5 && idleSave.saved.chapter === 5 && idleSave.state.commitCount === 0);
  check('normal progression only writes autonomy, never free world or scenery', idleSave.writes.length > 0 && idleSave.writes.every(w => w.key === 'jiangnan-ink:autonomy:v1') && ['jiangnan-ink:world:v3', 'jiangnan-ink:scenery'].every(k => idleSave.values[k] === normalSaves[k]));
  await normal.reload();
  await normal.waitForFunction(() => window.__JIANGNAN_READY__ === true);
  await normal.evaluate(() => window.__JIANGNAN_DEBUG__.setScrollMode('autonomy'));
  check('idle chapter remains chapter five after reloading the normal saved town', (await normal.evaluate(() => window.__JIANGNAN_DEBUG__.getAutonomyState())).chapter === 5);
  await normalContext.close();
  check('all seven prescribed pictures were produced', report.shots.length === 7);
  check('no browser errors', report.errors.length === 0);
} finally {
  writeFileSync(path.join(out, 'browser-checks.json'), JSON.stringify(report, null, 2));
  await browser.close();
  await new Promise(resolve => server.httpServer.close(resolve));
}
