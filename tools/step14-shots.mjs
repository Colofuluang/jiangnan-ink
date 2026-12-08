import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { createServer } from 'vite';

const SHOTS = [
  { name: 'showcase-houses-overview.png', camera: [[65, 58, 76], [-2, 1, -10], 42] },
  { name: 'house-variants-close.png', panels: [
    { label: '单层临水小屋 · 三叠马头墙', camera: [[-12, 11, -10], [-24, 3, -30], 44] },
    { label: '两层挑楼 · 出挑木廊', camera: [[12, 12, -22], [0, 3, -42], 44] },
    { label: '前店后宅 · 错落双坡', camera: [[36, 13, -16], [24, 3, -36], 44] },
  ] },
  { name: 'teahouse-stage-close.png', panels: [
    { label: '茶楼酒肆 · 木阳台 / 酒旗 / 红灯笼', camera: [[-5, 10, 20], [-18, 3.2, 0], 43] },
    { label: '临水戏台 · 歇山飞檐 / 朱柱 / 青石台基', camera: [[20, 10, 18], [9, 3.2, 0], 43] },
  ] },
  { name: 'pavilion-waterside-close.png', panels: [
    { label: '四角亭 · 四坡攒尖 / 宝顶 / 石凳', camera: [[-6, 9, 1], [-15, 2.7, -12], 43] },
    { label: '六角亭 · 六坡攒尖 / 通透柱间', camera: [[31, 10, -4], [21, 2.7, -18], 43] },
    { label: '水榭长廊 · 卷棚 / 美人靠 / 6m 齐平端面', camera: [[-26, 8, 24], [-37.2, 2.5, 12], 43] },
  ] },
  { name: 'showcase-night.png', time: 'night', camera: [[57, 45, 64], [-1, 2, -11], 42] },
];

async function contactSheet(page, files, labels, destination) {
  const urls = await Promise.all(files.map(async file => `data:image/png;base64,${(await readFile(file)).toString('base64')}`));
  const encoded = await page.evaluate(async ({ urls, labels }) => {
    const images = await Promise.all(urls.map(src => new Promise((resolve, reject) => {
      const img = new globalThis.Image(); img.onload = () => resolve(img); img.onerror = reject; img.src = src;
    })));
    const canvas = globalThis.document.createElement('canvas'); canvas.width = images.length * 960; canvas.height = 660;
    const ctx = canvas.getContext('2d'); ctx.fillStyle = '#f4efe6'; ctx.fillRect(0, 0, canvas.width, canvas.height);
    images.forEach((img, i) => {
      ctx.fillStyle = '#262321'; ctx.font = '24px Songti SC, serif'; ctx.fillText(labels[i], i * 960 + 20, 38);
      ctx.drawImage(img, i * 960, 60, 960, 600);
    });
    return canvas.toDataURL('image/png').split(',')[1];
  }, { urls, labels });
  await writeFile(destination, Buffer.from(encoded, 'base64'));
}

export async function runStep14Shots({ launchBrowser, waitForSceneReady, waitFrames, stitchComparison }) {
  const out = path.resolve('.context/step14-shots');
  const baseline = path.resolve('.context/step14/step9-baseline');
  await mkdir(`${out}/before`, { recursive: true }); await mkdir(`${out}/details`, { recursive: true }); await mkdir(baseline, { recursive: true });
  const archive = execFileSync('git', ['archive', '2544455'], { maxBuffer: 64 * 1024 * 1024 });
  execFileSync('tar', ['-x', '-C', baseline], { input: archive });
  const servers = [];
  let browser;
  try {
    for (const [root, port] of [[process.cwd(), 4180], [baseline, 4181]]) {
      const server = await createServer({ root, logLevel: 'warn', server: { host: 'localhost', port, strictPort: true } });
      await server.listen(); servers.push(server);
    }
    browser = await launchBrowser();
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
    await context.addInitScript(() => {
      const raf = globalThis.requestAnimationFrame.bind(globalThis), start = performance.now();
      globalThis.requestAnimationFrame = fn => raf(() => fn(start));
    });
    const page = await context.newPage(), errors = [], measurements = [];
    page.on('pageerror', e => errors.push(e.message));
    page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
    for (const shot of SHOTS) {
      await page.goto(`http://localhost:4180/?town=showcase&time=${shot.time ?? 'day'}&weather=clear`);
      await waitForSceneReady(page);
      if (shot.panels) {
        const files = [];
        for (const [index, panel] of shot.panels.entries()) {
          await page.evaluate(camera => globalThis.__JIANGNAN_DEBUG__.setCameraView(...camera), panel.camera);
          await waitFrames(page, 8);
          const file = `${out}/details/${shot.name.replace('.png', '')}-${index + 1}.png`;
          await page.screenshot({ path: file }); files.push(file);
        }
        await contactSheet(page, files, shot.panels.map(p => p.label), `${out}/${shot.name}`);
      } else {
        await page.evaluate(camera => globalThis.__JIANGNAN_DEBUG__.setCameraView(...camera), shot.camera);
      }
      await waitFrames(page, 8);
      assert.equal(await page.evaluate(() => globalThis.__JIANGNAN_DEBUG__.getTownStats().source), 'url-showcase');
      if (!shot.panels) await page.screenshot({ path: `${out}/${shot.name}` });
      const stats = await page.evaluate(() => ({ town: globalThis.__JIANGNAN_DEBUG__.getTownStats(), rendering: globalThis.__JIANGNAN_DEBUG__.getRenderingStats() }));
      measurements.push({ name: shot.name, ...stats });
      console.log(`Captured ${shot.name}: ${stats.rendering.drawCalls} calls / ${stats.rendering.haloCount} halos`);
    }
    // New models have no Step 9 counterpart; compare the unchanged default town at its exact bridge camera.
    for (const time of ['day', 'night']) {
      const name = `default-regression-${time}.png`;
      for (const before of [false, true]) {
        await page.goto(`http://localhost:${before ? 4181 : 4180}/?town=default&cam=bridge&time=${time}&weather=clear`);
        await waitForSceneReady(page); await waitFrames(page, 8);
        await page.screenshot({ path: `${out}/${before ? 'before/' : ''}${name}` });
      }
      await stitchComparison(page, `${out}/before/${name}`, `${out}/${name}`, `${out}/compare-${name}`, `Default town / ${time} / original bridge camera`);
    }
    await writeFile(`${out}/capture.json`, JSON.stringify({ viewport: [1440, 900], baseline: '2544455', shots: SHOTS, measurements, errors }, null, 2));
    assert.deepEqual(errors, [], 'no runtime or WebGL shader errors');
    await context.close();
  } finally {
    await browser?.close();
    for (const server of servers) await server.close();
  }
}
