/* global window, document, KeyboardEvent, CompositionEvent */
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { chromium } from 'playwright';
import { preview, createServer } from 'vite';
const OUT_DIR = path.resolve('.context/step28-shots');
const PORT = 4198;
const BASE_URL = `http://127.0.0.1:${PORT}`;
const SYSTEM_CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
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

const server = await preview({ preview: { port: PORT, host: '127.0.0.1', strictPort: true } });
const ssr = await createServer({ logLevel: 'silent', server: { middlewareMode: true }, appType: 'custom' });
let browser;
const report = { checks: [], shots: {}, errors: [], writes: [], metrics: {} };
const check = (name, fn) => { fn(); report.checks.push(name); console.log(`PASS ${name}`); };
await mkdir(OUT_DIR, { recursive: true });
try {
  const { createBaseWorld } = await ssr.ssrLoadModule('/src/world/grid.ts');
  const { SCENERY_CATALOG } = await ssr.ssrLoadModule('/src/scenery/catalog.ts');
  const ownWorld = createBaseWorld(() => 'stoneBank');
  const ownWorldText = JSON.stringify(ownWorld);
  const sceneryText = JSON.stringify({ version: 1, found: { [SCENERY_CATALOG[0].id]: { at: '2026-01-01T00:00:00.000Z', anchor: [10,10] } }, hints: [] });
  browser = await launchBrowser();
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, permissions: ['clipboard-read', 'clipboard-write'] });
  let tracking = false;
  await context.exposeBinding('__step28Write', (_source, key, operation) => { if (tracking) report.writes.push({ key, operation }); });
  await context.addInitScript(() => {
    for (const operation of ['setItem','removeItem','clear']) {
      const original = window.Storage.prototype[operation];
      window.Storage.prototype[operation] = function(...args) {
        if (this === window.localStorage) void window.__step28Write(args[0] ?? '*', operation);
        return original.apply(this, args);
      };
    }
  });
  const page = await context.newPage();
  context.on('page', p => p.on('pageerror', e => report.errors.push(String(e))));
  page.on('pageerror', e => report.errors.push(String(e)));
  const ready = async p => { await p.waitForFunction(() => window.__JIANGNAN_READY__ === true, { timeout: 30000 }); await p.waitForTimeout(900); };
  const go = async (p, url) => { await p.goto(url); await ready(p); };
  const shot = async (name, p=page) => { await p.screenshot({ path: path.join(OUT_DIR,name), fullPage: true }); report.shots[name] = p.url().split('#')[0]; };
  const stores = p => p.evaluate(() => ({ world: window.localStorage.getItem('jiangnan-ink:world:v2'), scenery: window.localStorage.getItem('jiangnan-ink:scenery') }));
  const assertOwn = async p => { const data = await stores(p); assert.equal(data.world, ownWorldText); assert.equal(data.scenery, sceneryText); };
  await go(page, BASE_URL + '/?town=default&season=winter&time=night&weather=rain&secret=must-not-leak');
  const sharedWorld = await page.evaluate(() => window.__JIANGNAN_DEBUG__.getWorldSnapshot());
  await page.locator('[data-action="share-scroll"]').click();
  const link = await page.evaluate(() => window.navigator.clipboard.readText());
  check('clipboard link strips all query/debug/private values', () => {
    assert.ok(link.startsWith(BASE_URL + '/#scroll=v1.')); assert.equal(new URL(link).search,'');
    assert.ok(!link.includes('must-not-leak')); assert.ok(new URL(link).hash.length <= 4096);
  });
  await page.locator('.ink-share-toast').filter({ hasText: '已复制' }).waitFor();
  report.metrics.hashLength = new URL(link).hash.length;
  await shot('share-copied-toast.png');
  // Seed a deliberately different, valid visitor town and a nonempty visitor album.
  await page.evaluate(([world,scenery]) => {
    window.localStorage.setItem('jiangnan-ink:world:v2',world);
    window.localStorage.setItem('jiangnan-ink:scenery',scenery);
  }, [ownWorldText,sceneryText]);
  tracking = true; report.writes=[];
  const visitor = await context.newPage();
  await go(visitor, link);
  const readonlyWorld=await visitor.evaluate(() => window.__JIANGNAN_DEBUG__.getWorldSnapshot());
  check('new-tab share preserves the same complete world', () => assert.deepEqual(readonlyWorld,sharedWorld));
  assert.equal(await visitor.evaluate(() => window.__JIANGNAN_DEBUG__.getSeason()),'winter');
  assert.equal(await visitor.locator('[data-action="toggle-build"]').isDisabled(),true);
  assert.equal(await visitor.evaluate(() => window.__JIANGNAN_DEBUG__.getSceneryStats().persistAllowed),false);
  await shot('share-readonly-view.png',visitor);
  await visitor.keyboard.press('KeyM'); await visitor.keyboard.press('Digit2');
  await visitor.evaluate(() => {
    const d=window.__JIANGNAN_DEBUG__; d.clearTown(); d.restoreDefaultTown(); d.generateTown('crossCanal','readonly');
    d.undo(); d.redo(); d.applyCell(10,10,true); d.paintStroke([{col:10,row:10}]);
  });
  await visitor.waitForTimeout(500);
  check('keyboard + mutation entry points cannot change shared world/history or write storage',()=>assert.deepEqual(report.writes,[]));
  assert.deepEqual(await visitor.evaluate(() => window.__JIANGNAN_DEBUG__.getWorldSnapshot()),sharedWorld);
  assert.equal(await visitor.evaluate(() => window.__JIANGNAN_DEBUG__.getBuildState().historyDepth),0);
  await assertOwn(visitor);
  await visitor.locator('[data-action="clone-scroll"]').click();
  await shot('share-clone-confirm.png',visitor);
  await visitor.locator('[data-action="cancel-clone-scroll"]').click();
  await assertOwn(visitor);
  check('opening/cancelling inline clone confirmation writes nothing',()=>assert.deepEqual(report.writes,[]));
  await visitor.locator('[data-action="clone-scroll"]').click();
  // Composition and repeat cannot dismiss or activate a destructive confirmation.
  await visitor.evaluate(() => window.dispatchEvent(new KeyboardEvent('keydown',{code:'Escape',isComposing:true,bubbles:true})));
  assert.equal(await visitor.locator('.ink-share-confirm').isVisible(),true);
  await visitor.evaluate(() => {
    window.dispatchEvent(new CompositionEvent('compositionstart'));
    window.dispatchEvent(new KeyboardEvent('keydown',{code:'Escape',bubbles:true}));
  });
  assert.equal(await visitor.locator('.ink-share-confirm').isVisible(),true,'IME compositionstart must protect confirmation even without isComposing flag');
  await visitor.evaluate(() => window.dispatchEvent(new CompositionEvent('compositionend')));
  await visitor.keyboard.press('Escape');
  assert.equal(await visitor.locator('.ink-share-confirm').isVisible(),false);
  check('Escape cancels confirmation without mutation',()=>assert.deepEqual(report.writes,[]));
  await visitor.reload(); await ready(visitor); await assertOwn(visitor);
  check('read-only refresh preserves both visitor saves byte-for-byte',()=>assert.deepEqual(report.writes,[]));

  await visitor.setViewportSize({width:390,height:844}); await visitor.reload(); await ready(visitor);
  const layout = await visitor.evaluate(() => {
    const selectors=['.ink-share-panel','.ink-focus-bar','.ink-inscription-toggle','.ink-control-bar'];
    const boxes=selectors.map(selector => { const r=document.querySelector(selector).getBoundingClientRect();return {selector,x:r.x,y:r.y,width:r.width,height:r.height}; });
    return {width:window.innerWidth,scroll:document.documentElement.scrollWidth,boxes};
  });
  check('390x844 readonly strip/focus/poem/bottom fit with no overlap or horizontal overflow',()=>{
    assert.equal(layout.width,390);assert.equal(layout.scroll,390);
    for(const b of layout.boxes){assert.ok(b.x>=0&&b.x+b.width<=390.1);assert.ok(b.y>=0&&b.y+b.height<=844);}
    for(let i=0;i<layout.boxes.length;i++)for(let j=i+1;j<layout.boxes.length;j++){
      const a=layout.boxes[i],b=layout.boxes[j];
      assert.ok(a.x+a.width<=b.x || b.x+b.width<=a.x || a.y+a.height<=b.y || b.y+b.height<=a.y,JSON.stringify([a,b]));
    }
  });
  report.metrics.mobileLayout=layout;
  await shot('share-mobile-390x844.png',visitor);
  await visitor.locator('[data-action="return-scroll"]').click(); await ready(visitor);
  check('return clears hash/query and restores visitor town without writing',()=>{assert.equal(new URL(visitor.url()).hash,'');assert.equal(new URL(visitor.url()).search,'');assert.deepEqual(report.writes,[]);});
  assert.equal(await visitor.evaluate(() => JSON.stringify(window.__JIANGNAN_DEBUG__.getWorldSnapshot())),ownWorldText);
  await assertOwn(visitor); assert.equal(await visitor.locator('[data-action="toggle-build"]').isEnabled(),true);
  await go(visitor,link);
  await visitor.locator('[data-action="clone-scroll"]').click();
  await visitor.locator('[data-action="confirm-clone-scroll"]').click(); await ready(visitor);
  const cloned=await stores(visitor);
  report.metrics.cloneWrites=[...report.writes];
  check('confirmed clone only writes world:v2, preserves existing scenery and clears hash',()=>{
    assert.deepEqual(JSON.parse(cloned.world),sharedWorld);assert.equal(cloned.scenery,sceneryText);
    assert.deepEqual(report.writes,[{key:'jiangnan-ink:world:v2',operation:'setItem'}]);assert.equal(new URL(visitor.url()).hash,'');
  });
  assert.equal(await visitor.locator('[data-action="toggle-build"]').isEnabled(),true);
  await visitor.locator('[data-action="toggle-build"]').click();
  assert.equal(await visitor.evaluate(() => window.__JIANGNAN_DEBUG__.getBuildState().buildMode),true);
  check('clone restores usable editable build mode',()=>assert.equal(cloned.scenery,sceneryText));

  // Clipboard API refusal still uses the real browser's selection-based copy.
  tracking=false;
  await page.evaluate(async () => {
    window.__step28Clipboard = window.navigator.clipboard;
    await window.__step28Clipboard.writeText('clipboard sentinel');
    Object.defineProperty(window.navigator,'clipboard',{configurable:true,value:{writeText:()=>Promise.reject(new Error('denied'))}});
  });
  await page.locator('[data-action="share-scroll"]').click();
  await page.locator('.ink-share-toast').filter({hasText:'已复制'}).waitFor();
  const selectionCopy=await page.evaluate(()=>window.__step28Clipboard.readText());
  check('clipboard API refusal falls back to a real selection-based copy',()=>assert.equal(selectionCopy,link));
  // Refusal of both automatic paths retains the complete selectable clean URL.
  await page.evaluate(() => {
    Object.defineProperty(window.navigator,'clipboard',{configurable:true,value:{writeText:()=>Promise.reject(new Error('denied'))}});
    document.execCommand=()=>false;
  });
  await page.locator('[data-action="share-scroll"]').click();
  await page.locator('.ink-share-link').waitFor({state:'visible'});
  const manualLink=await page.locator('.ink-share-link').inputValue();
  check('clipboard denial provides selectable manual-copy URL',()=>assert.equal(manualLink,link));
  assert.match(await page.locator('.ink-share-toast').textContent(),/手动复制/);

  // Storage write failure leaves the readonly session and both original saves intact.
  const failure=await context.newPage();await go(failure,link);
  await failure.evaluate(() => { window.localStorage.setItem('jiangnan-ink:world:v2',JSON.stringify(window.__JIANGNAN_DEBUG__.getWorldSnapshot())); });
  const beforeFailure=await stores(failure);
  await failure.evaluate(() => { window.Storage.prototype.setItem=function(){throw new Error('quota');}; });
  await failure.locator('[data-action="clone-scroll"]').click();await failure.locator('[data-action="confirm-clone-scroll"]').click();
  const afterFailure=await stores(failure);assert.equal(new URL(failure.url()).hash,new URL(link).hash);
  assert.match(await failure.locator('.ink-share-toast').textContent(),/未能保存/);
  check('quota failure keeps readonly hash, original world and scenery',()=>assert.deepEqual(afterFailure,beforeFailure));
  await failure.close();

  // Restore visitor sentinels for all hostile links; no share attempt may write them.
  await page.evaluate(([w,s])=>{window.localStorage.setItem('jiangnan-ink:world:v2',w);window.localStorage.setItem('jiangnan-ink:scenery',s);},[ownWorldText,sceneryText]);
  tracking=true; report.writes=[];
  const attacks=['#scroll=v1.%3Cimg%20src=x%20onerror=alert(1)%3E','#scroll=v1.'+'A'.repeat(4086),'#scroll=v9.AAAA'];
  for(const attack of attacks){
    await go(visitor,BASE_URL+'/'+attack);await assertOwn(visitor);
    assert.equal(await visitor.locator('[data-action="toggle-build"]').isDisabled(),true);
    assert.equal(await visitor.locator('[data-action="clone-scroll"]').isDisabled(),true);
    assert.match(await visitor.locator('.ink-share-toast').textContent(),/未能展开/);
    assert.equal(await visitor.locator('.ink-share-toast img, .ink-share-toast script').count(),0);
    check(`hostile share safely falls back with zero writes (${attack.length} chars)`,()=>assert.deepEqual(report.writes,[]));
    if(attack===attacks[0]) {await visitor.setViewportSize({width:1440,height:900});await visitor.waitForTimeout(300);await shot('share-invalid-fallback.png',visitor);}
  }
  // Shared atmosphere/world take precedence even over malformed debug query parameters.
  await go(visitor,BASE_URL+'/?build=1&town=empty&scenery=all&season=autumn&sceneryDebug=%'+new URL(link).hash);
  const queryWorld=await visitor.evaluate(()=>window.__JIANGNAN_DEBUG__.getWorldSnapshot());
  check('share ignores hostile debug queries and retains the encoded world',()=>assert.deepEqual(queryWorld,sharedWorld));
  assert.equal(await visitor.evaluate(()=>window.__JIANGNAN_DEBUG__.getSeason()),'winter');
  await assertOwn(visitor);assert.deepEqual(report.writes,[]);
  // Same-document hash insertion must also enter readonly mode.
  await go(visitor,BASE_URL+'/');tracking=true;report.writes=[];
  await visitor.evaluate(hash=>{window.location.hash=hash;},new URL(link).hash);await ready(visitor);
  assert.equal(await visitor.locator('[data-action="toggle-build"]').isDisabled(),true);
  check('hashchange enters isolated readonly share in an already-open tab',()=>assert.deepEqual(report.writes,[]));
  check('production browser emits zero page errors',()=>assert.deepEqual(report.errors,[]));
  report.metrics.pageErrors=report.errors.length;
  await writeFile(path.join(OUT_DIR,'metrics.json'),JSON.stringify(report,null,2));
  console.log(`Step 28 browser: ${report.checks.length} checks, 5 screenshots`);
} finally {
  if(browser)await browser.close();await ssr.close();await new Promise(resolve=>server.httpServer.close(resolve));
}
