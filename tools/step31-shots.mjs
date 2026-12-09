/* global window, document, requestAnimationFrame, innerWidth */
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync, statSync, writeFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { gzipSync } from 'node:zlib';
import { chromium } from 'playwright';
import { preview, createServer } from 'vite';
const OUT_DIR = path.resolve('.context/step31-shots');
const BASE_URL = 'http://127.0.0.1:4191';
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
const ssr = await createServer({ logLevel:'silent', server:{middlewareMode:true},appType:'custom' });
const {createDefaultTown} = await ssr.ssrLoadModule('/src/world/blueprints.ts');
const {createBaseWorld} = await ssr.ssrLoadModule('/src/world/grid.ts');
const {encodeShareHash} = await ssr.ssrLoadModule('/src/world/share.ts');
const defaultWorld=createDefaultTown();
const edgeBase=createBaseWorld((c,r)=>c>=34 && r>=33?'stoneBank':'water');
const edge={...edgeBase,cells:edgeBase.cells.map(c=>({...c,structure:c.col===38&&c.row===37?{type:'house',facing:'S',houseVariant:'balcony2F'}:c.col===39&&c.row===35?{type:'willow'}:c.col===36&&c.row===38?{type:'stoneLantern'}:{type:'none'}}))};
// Exactly 960 occupied cells (60%); three bank columns per five, including repeated models and clear water lanes.
const denseBase=createBaseWorld(c=>c%5<3?'stoneBank':'water');
const dense={...denseBase,cells:denseBase.cells.map(c=>({...c,structure:c.terrain==='water'?{type:'none'}:{type:['house','house','willow','bamboo','pavilion','stoneLantern'][(c.col+c.row)%6],facing:'S',...( (c.col+c.row)%6<2?{houseVariant:'cottage1F'}:{})}}))};
assert.equal(dense.cells.filter(c=>c.structure.type!=='none').length,960);
const {validateWorldPayload}=await ssr.ssrLoadModule('/src/world/storage.ts');assert.ok(validateWorldPayload(dense));assert.ok(validateWorldPayload(edge));
const v1=JSON.parse(readFileSync('tools/fixtures/v1-default.json','utf8'));
const v2=JSON.parse(readFileSync('tools/fixtures/v2-default.json','utf8'));
const oldHash=readFileSync('tools/fixtures/scroll-v1-default.txt','utf8').trim();
const newHash=encodeShareHash(defaultWorld,{timeOfDay:'night',weather:'rain',season:'winter'}).hash;
let classicLand=0;
const classicBase=createBaseWorld((c,r)=>c%8<6&&r>=2&&r<38&&classicLand++<960?'stoneBank':'water');
const classicKinds=['house','willow','house','peach','courtyardWall'];
const classicDense={...classicBase,cells:classicBase.cells.map(c=>c.terrain==='water'?c:{...c,structure:{type:classicKinds[(c.col+c.row*3)%classicKinds.length],facing:'E'}})};
assert.equal(classicDense.cells.filter(c=>c.structure.type!=='none').length,960);assert.ok(validateWorldPayload(classicDense));
await ssr.close();
const server=await preview({preview:{port:4191,host:'127.0.0.1',strictPort:true}});
let browser;
const report={checks:[],shots:[],consoleErrors:[],pageErrors:[],metrics:{}};
const check=(name,condition)=>{assert.ok(condition,name);report.checks.push(name);console.log('PASS',name);};
const keys=['jiangnan-ink:world:v1','jiangnan-ink:world:v2','jiangnan-ink:world:v3','jiangnan-ink:scenery','jiangnan-ink:autonomy:v1'];
const a={version:1,found:{'bridge-willow-stream':{at:'2026-12-08T10:00:00.000Z',anchor:[20,20]}},hints:['peach-blossom-bank']};
const oldEntries={ [keys[0]]:JSON.stringify(v1),[keys[1]]:JSON.stringify(v2),[keys[3]]:JSON.stringify(a),[keys[4]]:'autonomy-step31-sentinel'};
mkdirSync(OUT_DIR,{recursive:true});
const makePage=async(entries={},viewport={width:1440,height:900})=>{
  const context=await browser.newContext({viewport,deviceScaleFactor:1});
  await context.addInitScript(entries=>{
    if(!sessionStorage.getItem('step31-seeded')){for(const [k,v] of Object.entries(entries))localStorage.setItem(k,v);sessionStorage.setItem('step31-seeded','yes');}
    window.__STEP31_WRITES__=[];const set=Storage.prototype.setItem;
    Storage.prototype.setItem=function(k,v){if(this===localStorage)window.__STEP31_WRITES__.push(k);return set.call(this,k,v);};
  },entries);
  const page=await context.newPage();
  page.on('pageerror',e=>report.pageErrors.push(String(e)));
  page.on('console',m=>{if(m.type()==='error')report.consoleErrors.push(m.text());});
  return {page,context};
};
const go=async(page,suffix)=>{await page.goto(BASE_URL+'/'+suffix);await page.waitForFunction(()=>window.__JIANGNAN_READY__===true,{timeout:60000});await page.waitForTimeout(1200);};
const snap=page=>page.evaluate(()=>({world:window.__JIANGNAN_DEBUG__.getWorldSnapshot(),render:window.__JIANGNAN_DEBUG__.getRenderingStats(),framing:window.__JIANGNAN_DEBUG__.getOrthoFramingState(),album:window.__JIANGNAN_DEBUG__.getSceneryStats(),storage:{...localStorage},writes:window.__STEP31_WRITES__}));
const shot=async(page,file)=>{await page.screenshot({path:path.join(OUT_DIR,file),fullPage:true});report.shots.push(file);};
try {
  browser=await launchBrowser();
  {
    const {page,context}=await makePage();await go(page,'?town=default&cam=overview');
    const z=await page.evaluate(()=>window.__JIANGNAN_DEBUG__.getOrthoFramingState().zoom);
    await page.mouse.move(730,450);await page.mouse.wheel(0,Math.log(z/1.0)/0.0015);await page.waitForTimeout(1500);
    const s=await snap(page);check('world40 full platform overview, 1600 cells and no debug storage writes',s.world.cells.length===1600&&s.writes.length===0);
    report.metrics.overview={render:s.render,framing:s.framing};await shot(page,'world40-overview-day.png');
    await page.mouse.wheel(0,6000);await page.waitForTimeout(1400);const zoom=await page.evaluate(()=>window.__JIANGNAN_DEBUG__.getOrthoFramingState());
    check('minZoom permits zooming out beyond the full 40x40 platform',Math.abs(zoom.zoom-zoom.minZoom)<0.01&&zoom.minZoom<=0.55);
    await context.close();
  }
  {
    const {page,context}=await makePage({[keys[2]]:JSON.stringify(edge)});await go(page,'?season=spring');
    await page.evaluate(()=>window.__JIANGNAN_DEBUG__.setCameraView([117,30,110],[105,1.4,96],58));await page.waitForTimeout(1000);
    const s=await snap(page);check('edge grounding extends beyond 40x40 boundary and bakes once',s.render.bounds.minX===-132&&s.render.bounds.width===264&&s.render.staticBakes===1&&s.render.heightMax>1);
    report.metrics.edge=s.render;await shot(page,'world40-edge-grounding-close.png');await context.close();
  }
  {
    const {page,context}=await makePage(oldEntries);await go(page,'?cam=overview');const s=await snap(page);
    const migrated=JSON.parse(s.storage[keys[2]]),album=JSON.parse(s.storage[keys[3]]);
    check('actual v2 load migrates to v3 preserving v1/v2 backup bytes and autonomy',migrated.version===3&&s.storage[keys[0]]===oldEntries[keys[0]]&&s.storage[keys[1]]===oldEntries[keys[1]]&&s.storage[keys[4]]===oldEntries[keys[4]]);
    check('album anchor moves +4 with grid marker',album.gridSize===40&&JSON.stringify(album.found['bridge-willow-stream'].anchor)==='[24,24]');
    await shot(page,'v2-to-v3-migration.png');await page.reload();await page.waitForFunction(()=>window.__JIANGNAN_READY__);await page.waitForTimeout(900);const again=await snap(page);
    check('real refresh performs no second anchor offset or world migration write',JSON.stringify(JSON.parse(again.storage[keys[3]]).found['bridge-willow-stream'].anchor)==='[24,24]'&&!again.writes.includes(keys[2]));
    report.metrics.migration={firstWrites:s.writes,refreshWrites:again.writes};await context.close();
  }
  for(const suffix of ['?town=invalid&build=1','?season=winter&build=1','?festival=none&build=1','?scenery=reset&build=1','?scenery=invalid&build=1',oldHash,newHash,'#scroll=v2.invalid!']){
    const {page,context}=await makePage(oldEntries);await go(page,suffix);let s=await snap(page);
    if(!suffix.startsWith('#')){await page.evaluate(()=>{const d=window.__JIANGNAN_DEBUG__;d.setBuildTool({brush:'terrain',terrainVariant:'stoneBank'});if(!d.applyCell(0,0))throw Error('Debug edit must succeed');});await page.waitForTimeout(400);s=await snap(page);}
    if(suffix.startsWith('#')) check('readonly edit is rejected',await page.evaluate(()=>!window.__JIANGNAN_DEBUG__.applyCell(0,0)));
    check(`zero startup/interaction writes and exact all-key preservation: ${suffix.slice(0,40)}`,s.writes.length===0&&Object.entries(oldEntries).every(([k,v])=>s.storage[k]===v)&&!(keys[2] in s.storage));
    if(suffix===oldHash){check('v1 share embeds old content +4 in 40x40 read-only view',s.world.cols===40&&s.world.cells[0].terrain==='water'&&!s.album.persistAllowed);await page.getByRole('button',{name:'俯瞰',exact:true}).click();await page.waitForTimeout(1400);await shot(page,'share-v1-compat-in-40.png');}
    await context.close();
  }
  for(const version of [1,2]) {
    const sourceAlbum={...a,found:{'bridge-willow-stream':{...a.found['bridge-willow-stream'],anchor:[5,6]}}};
    const entries={[keys[version-1]]:JSON.stringify(version===1?v1:v2),[keys[3]]:JSON.stringify(sourceAlbum),[keys[4]]:'clone-autonomy-sentinel'};
    const {page,context}=await makePage(entries);await go(page,oldHash);
    await page.getByRole('button',{name:'复刻到我的画卷',exact:true}).click();await page.getByRole('button',{name:'确认复刻',exact:true}).click();
    await page.waitForURL(BASE_URL+'/');await page.waitForFunction(()=>window.__JIANGNAN_READY__===true);await page.waitForTimeout(900);
    const s=await snap(page);const album=JSON.parse(s.storage[keys[3]]);const offset=version===1?11:4;
    check(`confirmed clone retains v${version} album records with correct coordinate migration`,JSON.stringify(album.found['bridge-willow-stream'].anchor)===JSON.stringify([5+offset,6+offset])&&album.gridSize===40&&s.storage[keys[version-1]]===entries[keys[version-1]]&&s.storage[keys[4]]==='clone-autonomy-sentinel');
    await page.reload();await page.waitForFunction(()=>window.__JIANGNAN_READY__===true);await page.waitForTimeout(500);const again=await snap(page);check(`clone v${version} refresh remains idempotent`,JSON.stringify(JSON.parse(again.storage[keys[3]]).found['bridge-willow-stream'].anchor)===JSON.stringify([5+offset,6+offset]));await context.close();
  }
  {
    const {page,context}=await makePage({}, {width:390,height:844});await go(page,'?town=default&cam=overview');
    const layout=await page.evaluate(()=>{const d=window.__JIANGNAN_DEBUG__;const b=document.querySelector('.ink-controls')?.getBoundingClientRect();return {width:innerWidth,scrollWidth:document.documentElement.scrollWidth,framing:d.getOrthoFramingState(),controls:b?{top:b.top,bottom:b.bottom}:null};});
    check('390x844 layout has no horizontal overflow and retains content-aware framing',layout.width===390&&layout.scrollWidth===390&&layout.framing.framing.shortSideOccupancy>=0.6&&layout.framing.framing.shortSideOccupancy<=0.75);
    report.metrics.mobile=layout;await shot(page,'mobile-390x844-world40.png');await context.close();
  }
  for(const [metricName,denseWorld] of [['dense60',classicDense],['dense60GardenHeavy',dense]]) {
    const {page,context}=await makePage({[keys[2]]:JSON.stringify(denseWorld)});await go(page,'?season=spring&cam=overview');
    await page.waitForTimeout(1500);
    const frames=await page.evaluate(async()=>{const times=[];await new Promise(resolve=>{let last;const tick=now=>{if(last!==undefined)times.push(now-last);last=now;if(times.length<240)requestAnimationFrame(tick);else resolve();};requestAnimationFrame(tick);});return times;});
    const s=await snap(page);const gpu=await page.evaluate(()=>{const gl=document.querySelector('canvas').getContext('webgl2');const ext=gl?.getExtension('WEBGL_debug_renderer_info');return ext?gl.getParameter(ext.UNMASKED_RENDERER_WEBGL):'unavailable';});const sorted=[...frames].sort((a,b)=>a-b);report.metrics[metricName]={mix:metricName==='dense60'?'Step13 comparable house/willow/house/peach/wall':'additional house/house/willow/bamboo/pavilion/stone-lantern stress',occupiedCells:960,totalCells:1600,density:0.6,viewport:'1440x900 DPR1',gpu,samples:frames.length,meanFrameMs:frames.reduce((a,b)=>a+b)/frames.length,medianFrameMs:sorted[Math.floor(sorted.length/2)],p95FrameMs:sorted[Math.floor(sorted.length*.95)],fps:1000/(frames.reduce((a,b)=>a+b)/frames.length),render:s.render,framing:s.framing,detectMs:s.album.detectMs};
    check('60% scene detection below 5ms',s.album.detectMs<5);
    check('60% stress stays at one static bake during camera/render frames and zero writes',s.render.staticBakes===1&&s.writes.length===0);console.log('DENSE',JSON.stringify({metricName,...report.metrics[metricName]}));
    await context.close();
  }
  report.metrics.chunks=readdirSync('dist/assets').filter(f=>f.endsWith('.js')&&!f.startsWith('._')).map(file=>({file,bytes:statSync('dist/assets/'+file).size,gzipBytes:gzipSync(readFileSync('dist/assets/'+file)).length}));
  check('every production JS chunk strictly below 500000 bytes',report.metrics.chunks.every(c=>c.bytes<500000));
  check('production browser pageErrors and consoleErrors zero',report.pageErrors.length===0&&report.consoleErrors.length===0);
  console.log(`Step 31 production: ${report.checks.length} checks, ${report.shots.length} shots`);
} finally {
  writeFileSync(path.join(OUT_DIR,'metrics.json'),JSON.stringify(report,null,2));
  await browser?.close();await new Promise(resolve=>server.httpServer.close(resolve));
}
