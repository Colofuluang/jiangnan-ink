/* global window, document, CompositionEvent, KeyboardEvent */
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { chromium } from 'playwright';
import { preview } from 'vite';
const OUT_DIR = path.resolve('.context/step27-shots');
const PORT = 4197;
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
let browser;
const report = { checks: [], shots: {}, errors: [] };
const check = (name, fn) => { fn(); report.checks.push(name); console.log(`PASS ${name}`); };
await mkdir(OUT_DIR, { recursive: true });
try {
  browser = await launchBrowser();
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
  await context.addInitScript(() => {
    window.__step27Writes = [];
    const original = Storage.prototype.setItem;
    Storage.prototype.setItem = function(key, value) {
      window.__step27Writes.push(key);
      return original.call(this, key, value);
    };
  });
  const page = await context.newPage();
  page.on('pageerror', e => report.errors.push(String(e)));
  await page.goto(`${BASE_URL}/?build=1`);
  await page.waitForFunction(() => window.__JIANGNAN_READY__ === true);
  await page.waitForTimeout(900);
  const snapshot = () => page.evaluate(() => {
    const d=window.__JIANGNAN_DEBUG__;
    return { build: d.getBuildState(), bakes: d.getRenderingStats().staticBakes,
      world: JSON.stringify(d.getWorldSnapshot()), writes: [...window.__step27Writes],
      residents:d.getResidentSimStats(), scenery:d.getSceneryStats().hits,
      town:d.getTownStats(), bubbleVisible:!!document.querySelector('.ink-resident-bubble:not([hidden])') };
  });
  const cellPoint = (col,row) => page.evaluate(([c,r]) => window.__JIANGNAN_DEBUG__.projectCell(c,r),[col,row]);
  const clickCell = async(col,row,button='left') => {
    const p=await cellPoint(col,row); assert.ok(p.x>0&&p.x<1440&&p.y>65&&p.y<750, JSON.stringify(p));
    await page.mouse.click(p.x,p.y,{button});
  };
  const hoverCell = async(col,row) => { const p=await cellPoint(col,row); await page.mouse.move(p.x,p.y); };
  const frameTea = () => page.evaluate(() => {
    const w=window.__JIANGNAN_DEBUG__.getWorldSnapshot();
    const x=w.originX+23.5*w.cellSize,z=w.originZ+13.5*w.cellSize;
    window.__JIANGNAN_DEBUG__.setCameraView([x+17,43,z+23],[x+3,2,z+3],42);
  });
  await frameTea(); await page.waitForTimeout(300);
  await page.keyboard.press('KeyM');
  const baseline = await snapshot();
  check('M selects move without Digit1-5/R/L conflicts',()=>assert.equal(baseline.build.brush,'move'));
  const noEffects = async(name) => {
    await page.waitForTimeout(650); const s=await snapshot();
    check(name,()=>{
      assert.equal(s.world,baseline.world); assert.equal(s.bakes,baseline.bakes);
      assert.deepEqual(s.writes,baseline.writes); assert.equal(s.build.historyDepth,baseline.build.historyDepth);
      assert.equal(s.build.pickup,null); assert.equal(s.build.hiddenOwners,0); assert.equal(s.build.buildMode,true);
    });
  };
  await clickCell(24,13); await page.waitForTimeout(750);
  const carried=await snapshot();
  check('real implicit secondary-cell click picks tea anchor, hides owner and performs zero bakes/writes',()=>{
    assert.deepEqual(carried.build.pickup.anchor,{col:23,row:13}); assert.equal(carried.build.hiddenOwners,1);
    assert.equal(carried.world,baseline.world); assert.equal(carried.bakes,baseline.bakes);
    assert.deepEqual(carried.writes,baseline.writes); assert.equal(carried.bubbleVisible,false);
  });
  await page.keyboard.press('Escape'); await noEffects('Escape cancels only pickup and keeps build mode');
  await clickCell(24,13); await page.mouse.click(35,500,{button:'right'});
  await noEffects('right click outside the map cancels without demolition');
  await clickCell(24,13); await clickCell(24,13);
  await noEffects('return to original cell and facing is a zero-effect cancellation');
  await clickCell(24,13); for(let i=0;i<4;i++)await page.keyboard.press('KeyR'); await clickCell(24,13);
  await noEffects('four in-place rotations return to identical original data without committing');
  await clickCell(24,13); await page.keyboard.press('Digit2');
  await noEffects('tool switching restores the carried building'); await page.keyboard.press('KeyM');

  // IME, input focus, key repeat all leave the carried rotation and selection untouched.
  await clickCell(24,13);
  await page.evaluate(()=>{
    window.dispatchEvent(new CompositionEvent('compositionstart'));
    window.dispatchEvent(new KeyboardEvent('keydown',{code:'KeyR',bubbles:true}));
    window.dispatchEvent(new KeyboardEvent('keydown',{code:'Digit2',bubbles:true}));
    window.dispatchEvent(new CompositionEvent('compositionend'));
    window.dispatchEvent(new KeyboardEvent('keydown',{code:'KeyR',repeat:true,bubbles:true}));
    window.dispatchEvent(new KeyboardEvent('keydown',{code:'Digit2',repeat:true,bubbles:true}));
    const input=document.createElement('input'); input.id='step27-input';document.body.append(input);input.focus();
  });
  await page.keyboard.press('KeyR');await page.keyboard.press('Digit2');await page.keyboard.press('Escape');
  const guarded=await snapshot();
  check('IME, repeat and editable fields cannot rotate, switch tool or cancel',()=>{
    assert.equal(guarded.build.pickup.turns,0); assert.equal(guarded.build.brush,'move');
  });
  await page.evaluate(()=>document.getElementById('step27-input').remove());
  await page.keyboard.press('Escape'); await noEffects('protected input test leaves no side effects');

  for (const modal of ['.ink-btn-poem','.ink-btn-postcard','.ink-btn-scenery']) {
    await clickCell(24,13); await page.locator(modal).click();
    const s=await snapshot(); check(`${modal} auto-restores pickup`,()=>{
      assert.equal(s.build.pickup,null); assert.equal(s.build.hiddenOwners,0); assert.equal(s.world,baseline.world);
    });
    const brush=s.build.brush; await page.keyboard.press('KeyM');await page.keyboard.press('KeyR');await page.keyboard.press('Digit2');
    const afterKeys=await snapshot();
    check(`${modal} blocks builder shortcuts`,()=>{assert.equal(afterKeys.build.brush,brush);assert.equal(afterKeys.build.pickup,null);assert.equal(afterKeys.world,baseline.world);});
    if(modal==='.ink-btn-poem') await page.locator('.ink-poem-close').click();
    else if(modal==='.ink-btn-postcard') await page.locator('.ink-postcard-close').click();
    else await page.evaluate(()=>window.__JIANGNAN_DEBUG__.closeSceneryAlbum());
    await noEffects(`${modal} close keeps saved world unchanged`);
  }
  await clickCell(24,13);await page.locator('[data-action="restore-default"]').click();
  await noEffects('whole-world confirmation opening cancels pickup before confirmation');
  await page.locator('[data-action="confirm-cancel"]').click();
  await clickCell(24,13);await page.locator('[data-action="toggle-build"]').click();
  const exited=await snapshot();
  check('leaving build mode restores pickup',()=>{assert.equal(exited.build.pickup,null);assert.equal(exited.build.hiddenOwners,0);assert.equal(exited.build.buildMode,false);assert.equal(exited.world,baseline.world);});
  await page.locator('[data-action="toggle-build"]').click();await frameTea();await page.waitForTimeout(300);

  // Four fixed-camera production captures, using real canvas clicks and physical key codes.
  await clickCell(24,13);await page.keyboard.press('KeyR');await hoverCell(25,13);await page.waitForTimeout(700);
  let s=await snapshot();check('rotated tea preview is valid over its cleared original footprint',()=>{
    assert.equal(s.build.hovered.valid,true);assert.equal(s.build.pickup.turns,1);assert.equal(s.bakes,baseline.bakes);
  });
  await page.screenshot({path:path.join(OUT_DIR,'move-pickup-ghost-valid.png')});
  report.shots['move-pickup-ghost-valid.png']={staticBakes:s.bakes,build:s.build};
  await hoverCell(26,14);await page.waitForTimeout(100);
  s=await snapshot();check('occupied destination is cinnabar invalid and cannot commit',()=>assert.equal(s.build.hovered.valid,false));
  await clickCell(26,14);
  assert.equal((await snapshot()).world,baseline.world);
  await page.screenshot({path:path.join(OUT_DIR,'move-pickup-ghost-invalid.png')});
  report.shots['move-pickup-ghost-invalid.png']={staticBakes:s.bakes,build:s.build};
  await hoverCell(25,13);await clickCell(25,13);await page.waitForTimeout(1300);
  const placed=await snapshot();check('pickup-to-place is one history entry, one bake and one world save',()=>{
    assert.equal(placed.bakes-baseline.bakes,1);assert.equal(placed.build.historyDepth-baseline.build.historyDepth,1);
    assert.equal(placed.build.pickup,null);assert.equal(placed.build.hiddenOwners,0);
    assert.equal(placed.writes.filter(k=>k==='jiangnan-ink:world:v2').length-baseline.writes.filter(k=>k==='jiangnan-ink:world:v2').length,1);
    const world=JSON.parse(placed.world),tea=world.cells.find(c=>c.col===24&&c.row===13);
    assert.equal(tea.structure.type,'teahouse');assert.equal(tea.structure.facing,'W');
    assert.equal(world.cells.find(c=>c.col===23&&c.row===13).structure.type,'none');
    assert.ok(placed.residents.walkNodeCount>0);
  });
  await page.screenshot({path:path.join(OUT_DIR,'move-placed-and-rotated.png')});
  report.shots['move-placed-and-rotated.png']={staticBakes:placed.bakes,build:placed.build,residents:placed.residents};
  await page.keyboard.press(process.platform==='darwin'?'Meta+KeyZ':'Control+KeyZ');await page.waitForTimeout(1300);
  const undone=await snapshot();check('one real keyboard undo restores exact original world',()=>{
    assert.equal(undone.world,baseline.world);assert.equal(undone.bakes-placed.bakes,1);assert.equal(undone.build.canRedo,true);
  });
  await page.screenshot({path:path.join(OUT_DIR,'move-undo-restored.png')});
  report.shots['move-undo-restored.png']={staticBakes:undone.bakes,build:undone.build};
  await page.keyboard.press(process.platform==='darwin'?'Meta+Shift+KeyZ':'Control+Shift+KeyZ');await page.waitForTimeout(1300);
  const redone=await snapshot();
  check('one real keyboard redo restores moved world',()=>assert.equal(redone.world,placed.world));
  await page.reload();await page.waitForFunction(()=>window.__JIANGNAN_READY__);await page.waitForTimeout(800);
  const reloaded=await snapshot();
  check('committed move persists across reload',()=>assert.deepEqual(JSON.parse(reloaded.world),JSON.parse(placed.world)));
  report.normalSession={initialBakes:baseline.bakes,placedBakes:placed.bakes,undoBakes:undone.bakes,
    placedWorldSaveDelta:placed.writes.filter(k=>k==='jiangnan-ink:world:v2').length-baseline.writes.filter(k=>k==='jiangnan-ink:world:v2').length};

  // Narrow-screen layout and move/rotate/undo controls remain reachable.
  const mobile=await browser.newContext({viewport:{width:390,height:844},deviceScaleFactor:1});
  const mp=await mobile.newPage();mp.on('pageerror',e=>report.errors.push(String(e)));
  await mp.goto(`${BASE_URL}/?town=default&build=1`);await mp.waitForFunction(()=>window.__JIANGNAN_READY__);await mp.waitForTimeout(800);
  await mp.locator('[data-brush="move"]').click();
  const layout=await mp.evaluate(()=>{
    const r=el=>{const b=el.getBoundingClientRect();return{x:b.x,y:b.y,width:b.width,height:b.height,right:b.right,bottom:b.bottom};};
    const toolbar=document.querySelector('.ink-build-toolbar'),bottom=document.querySelector('.ink-control-bar');
    return{scrollWidth:document.documentElement.scrollWidth,innerWidth:window.innerWidth,
      toolbar:r(toolbar),bottom:r(bottom),buttons:[...toolbar.querySelectorAll('button')].filter(b=>b.getBoundingClientRect().width>0).map(r)};
  });
  check('390x844 toolbar and bottom bar have zero overlap or horizontal overflow',()=>{
    assert.equal(layout.scrollWidth,390);assert.ok(layout.toolbar.bottom<=layout.bottom.y);
    for(const b of layout.buttons)assert.ok(b.x>=0&&b.right<=390);
    for(let i=0;i<layout.buttons.length;i++)for(let j=i+1;j<layout.buttons.length;j++){
      const a=layout.buttons[i],b=layout.buttons[j];
      assert.ok(Math.min(a.right,b.right)-Math.max(a.x,b.x)<=0.5||Math.min(a.bottom,b.bottom)-Math.max(a.y,b.y)<=0.5);
    }
  });
  report.mobile=layout;
  check('all browser scenarios have zero page errors',()=>assert.deepEqual(report.errors,[]));
  console.log(`Step 27 browser check: ${report.checks.length} checks passed, 4 screenshots captured.`);
} finally {
  await writeFile(path.join(OUT_DIR,'metrics.json'),JSON.stringify(report,null,2));
  await browser?.close(); await new Promise(resolve=>server.httpServer.close(resolve));
}
