/* global window, document, WebGLRenderingContext, WebGL2RenderingContext, AudioNode, AudioDestinationNode */
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';
import { preview } from 'vite';

const out = path.resolve('.context/step41-shots');
mkdirSync(out, { recursive:true });
const valid = JSON.parse(readFileSync(path.join(out,'valid-saves.json'),'utf8'));
const journeysOnly=process.argv.includes('--journeys');
const report = { scope:journeysOnly?'journeys-only':'full', checks:[], shots:[], errors:[], requests:[], metrics:{}, urlMatrix:[], storage:[] };
const check = (name, ok, detail) => { assert.ok(ok, `${name}${detail ? ': '+JSON.stringify(detail) : ''}`); report.checks.push(name); console.log('PASS',name); };
const lazy = /\/(?:autonomyRuntime|scaffolding|postcardModal|poemModal|sceneryAlbumModal|sculpt)[^/]*\.(?:js|css)(?:$|\?)/;
const server = await preview({preview:{host:'127.0.0.1',port:4241,strictPort:true}});
let browser;
try { browser = await chromium.launch({executablePath:'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',headless:true,args:['--ignore-gpu-blocklist','--enable-gpu','--use-angle=metal']}); }
catch { browser = await chromium.launch({headless:true,args:['--single-process','--use-gl=angle','--use-angle=swiftshader']}); }
const base='http://127.0.0.1:4241/';
const make = async (values=valid, viewport={width:1440,height:1000}, initialHidden=false) => {
  const context=await browser.newContext({viewport,timezoneId:'Asia/Shanghai',deviceScaleFactor:1,permissions:['clipboard-read','clipboard-write'],acceptDownloads:true});
  await context.addInitScript(({values,initialHidden})=>{
    if(!sessionStorage.getItem('step41-seeded')) { for(const [k,v] of Object.entries(values))localStorage.setItem(k,v);sessionStorage.setItem('step41-seeded','1'); }
    const probe=window.__STEP41__={writes:[],rafs:0,cancels:0,callbacks:0,draws:0,pending:new Set(),contexts:[],offset:0,visibility:initialHidden?'hidden':'visible',apiCalls:0};
    Object.defineProperty(document,'visibilityState',{configurable:true,get:()=>probe.visibility});
    const wall=Date.now.bind(Date);Date.now=()=>wall()+probe.offset;
    for(const method of ['setItem','removeItem','clear']) { const original=Storage.prototype[method];Storage.prototype[method]=function(...args){if(this===localStorage)probe.writes.push({method,key:args[0]??'*'});return original.apply(this,args);}; }
    const request=window.requestAnimationFrame.bind(window),cancel=window.cancelAnimationFrame.bind(window);
    window.requestAnimationFrame=fn=>{probe.rafs++;let id;id=request(now=>{probe.pending.delete(id);probe.callbacks++;fn(now);});probe.pending.add(id);return id;};
    window.cancelAnimationFrame=id=>{probe.cancels++;probe.pending.delete(id);cancel(id);};
    for(const prototype of [WebGLRenderingContext.prototype,WebGL2RenderingContext.prototype])for(const method of ['drawArrays','drawElements','drawArraysInstanced','drawElementsInstanced']) {
      if(!Object.hasOwn(prototype,method))continue;const original=prototype[method];prototype[method]=function(...args){probe.draws++;return original.apply(this,args);};
    }
    const NativeAudio=window.AudioContext;
    window.AudioContext=new Proxy(NativeAudio,{construct(target,args){const ctx=Reflect.construct(target,args);probe.contexts.push(ctx);return ctx;}});
    const connect=AudioNode.prototype.connect;
    AudioNode.prototype.connect=function(destination,...args){
      if(destination instanceof AudioDestinationNode) { const analyser=this.context.createAnalyser();analyser.fftSize=256;connect.call(this,analyser);probe.contexts.find(c=>c===this.context).__step41Analyser=analyser; }
      return connect.call(this,destination,...args);
    };
  },{values,initialHidden});
  // Browser journey uses deterministic local responses; API protections are exercised by the in-process audit.
  await context.route('**/api/ai/**',async route=>{
    const chronicle=route.request().url().includes('chronicle');
    await route.fulfill({status:200,contentType:'application/json',body:JSON.stringify(chronicle?{headline:'一炷清香满城灯',chatter:'匠人循水营城，桥畔灯火映着归舟。',poemLines:['青瓦承微雨','孤灯照晚舟']}:{title:'烟雨江南',timeOfDay:'dusk',weather:'rain',lanterns:false,peachBlossom:0.6,mistDensity:0.4,poemLines:['小桥流水绕粉墙','青瓦垂柳入烟光'],seal:'一隅江南'})});
  });
  const page=await context.newPage();page.setDefaultTimeout(30000);
  page.on('pageerror',e=>{report.errors.push(String(e));console.error('PAGEERROR',String(e));});
  page.on('console',m=>{if(m.type()==='error')report.errors.push(m.text());});
  page.on('request',r=>report.requests.push(r.url()));
  return {page,context};
};
const ready=async page=>{await page.waitForFunction(()=>window.__JIANGNAN_READY__===true,null,{polling:100,timeout:30000});};
const go=async(page,query='')=>{await page.goto(base+query);await ready(page);await page.waitForTimeout(180);};
const shot=async(page,file,description)=>{await page.waitForTimeout(180);await page.screenshot({path:path.join(out,file)});report.shots.push({file,description});console.log('SHOT',file);};
const snapshot=page=>page.evaluate(()=>({visibility:document.visibilityState,rafs:window.__STEP41__.rafs,cancels:window.__STEP41__.cancels,callbacks:window.__STEP41__.callbacks,pending:window.__STEP41__.pending.size,draws:window.__STEP41__.draws,writes:window.__STEP41__.writes,values:{...localStorage},autonomy:window.__JIANGNAN_DEBUG__.getAutonomyState()}));
const setVisibility=(page,state)=>page.evaluate(state=>{window.__STEP41__.visibility=state;document.dispatchEvent(new Event('visibilitychange'));},state);
const assertUntouched=async(page,label,expected=valid)=>{const s=await snapshot(page);check(label,s.writes.length===0&&Object.entries(expected).every(([k,v])=>s.values[k]===v),s.writes);report.storage.push({label,writes:s.writes,intact:Object.keys(expected).every(k=>s.values[k]===expected[k])});};
const mobileLayout=async(page,label)=>{
  const metrics=await page.evaluate(()=>{
    const selectors=['.ink-focus-bar','.ink-control-bar','.ink-build-toolbar','.ink-sculpt-toolbar','.ink-chronicle','.ink-inscription-toggle','.ink-share-panel'];
    const boxes=selectors.flatMap(selector=>{const el=document.querySelector(selector);if(!el||!el.getClientRects().length)return[];const r=el.getBoundingClientRect();return[{selector,x:r.x,y:r.y,w:r.width,h:r.height}];});
    const overlaps=[];for(let i=0;i<boxes.length;i++)for(let j=i+1;j<boxes.length;j++){const a=boxes[i],b=boxes[j];if(Math.min(a.x+a.w,b.x+b.w)-Math.max(a.x,b.x)>1&&Math.min(a.y+a.h,b.y+b.h)-Math.max(a.y,b.y)>1)overlaps.push([a.selector,b.selector]);}
    return{width:window.innerWidth,scroll:document.documentElement.scrollWidth,boxes,overlaps};
  });
  report.metrics[label]=metrics;check(label,metrics.scroll===390&&metrics.overlaps.length===0&&metrics.boxes.every(b=>b.x>=-0.5&&b.x+b.w<=390.5&&b.y>=0&&b.y+b.h<=844.5),metrics);
};
try {
  report.metrics.chunks=readdirSync('dist/assets').filter(f=>f.endsWith('.js')&&!f.startsWith('._')).map(file=>({file,bytes:statSync('dist/assets/'+file).size}));
  check('all JS chunks strictly < 500000 B',report.metrics.chunks.every(c=>c.bytes<500000));
  if (!journeysOnly) {
  {
    const {page,context}=await make();const requests=[];page.on('request',r=>{if(lazy.test(r.url()))requests.push(r.url());});
    await go(page);await page.waitForTimeout(600);check('cold default homepage requests zero ALL lazy JS/CSS chunks',requests.length===0,requests);report.metrics.homeLazyRequests=requests;await context.close();
  }
  {
    const {page,context}=await make(valid,undefined,true);await go(page,'?mode=autonomy&focusFast=1');
    const a=await snapshot(page);await page.waitForTimeout(300);const b=await snapshot(page);
    check('initially hidden bootstrap has no frame subscription or GPU draw',a.rafs===0&&b.rafs===0&&b.draws===0,b);
    await setVisibility(page,'visible');await page.waitForTimeout(300);check('hidden bootstrap resumes rendering', (await snapshot(page)).draws>0);
    await page.getByRole('button',{name:'细雨声',exact:true}).click();await page.getByRole('button',{name:'摇橹声',exact:true}).click();
    await page.getByRole('button',{name:'燃香专注',exact:true}).click();await page.waitForTimeout(500);
    const audio=()=>page.evaluate(()=>window.__STEP41__.contexts.map(c=>{const samples=new Float32Array(256);c.__step41Analyser?.getFloatTimeDomainData(samples);return{state:c.state,time:c.currentTime,rms:Math.sqrt(samples.reduce((n,x)=>n+x*x,0)/samples.length)};}));
    const beforeAudio=await audio();await setVisibility(page,'hidden');const hiddenStart=await snapshot(page);
    // Explicit debug render requests and simulation advances must also respect the hidden boundary.
    await page.evaluate(()=>{window.__JIANGNAN_DEBUG__.setOutlineEnabled(true);window.__JIANGNAN_DEBUG__.advanceAutonomy(180,true);});
    await page.waitForTimeout(700);const hiddenEnd=await snapshot(page),duringAudio=await audio();
    check('hidden cancels pending rAF and produces zero callbacks schedules or GPU draws',hiddenStart.pending===0&&hiddenEnd.pending===0&&hiddenStart.rafs===hiddenEnd.rafs&&hiddenStart.callbacks===hiddenEnd.callbacks&&hiddenStart.draws===hiddenEnd.draws,{hiddenStart,hiddenEnd});
    check('hidden 180s requested simulation produces zero steps commits and no storage writes',hiddenStart.autonomy.step===hiddenEnd.autonomy.step&&hiddenStart.autonomy.commitCount===hiddenEnd.autonomy.commitCount&&hiddenEnd.writes.length===0);
    const isolated=[];
    for(const only of ['rain','water']) {
      const rain=page.getByRole('button',{name:'细雨声',exact:true}),water=page.getByRole('button',{name:'摇橹声',exact:true});
      if((await rain.getAttribute('aria-pressed'))!==String(only==='rain'))await rain.click();
      if((await water.getAttribute('aria-pressed'))!==String(only==='water'))await water.click();
      const start=await audio();await page.waitForTimeout(350);const end=await audio();
      check(`hidden ${only} alone has advancing clock and nonzero native samples`,end.some((a,i)=>a.state==='running'&&a.time>start[i].time+0.2&&a.rms>0),{start,end});isolated.push({only,start,end});
    }
    check('hidden mixed audio remains running',duringAudio.some((a,i)=>a.state==='running'&&a.time>beforeAudio[i].time+0.3&&a.rms>0),{beforeAudio,duringAudio});
    // Simulate a throttled hidden interval returning after the deadline; exact boundaries are tested in-process.
    await page.evaluate(()=>{window.__STEP41__.offset+=15000;});await setVisibility(page,'visible');
    await page.locator('.ink-focus-overlay:not([hidden])').waitFor();
    const first=await snapshot(page);await setVisibility(page,'visible');const duplicate=await snapshot(page);
    check('visible resume holds exactly one pending frame after duplicate visibility events',first.pending===1&&duplicate.pending===1,{first:first.pending,duplicate:duplicate.pending});
    check('focus reconciles hidden wall time into completed 00:00',await page.locator('.ink-focus-time').textContent()==='00:00');
    await shot(page,'S-01-hidden-focus-completed.png','后台休眠后回到画卷，燃香归零并显示本炷香风物结语');
    report.metrics.sleep={hiddenStart,hiddenEnd,beforeAudio,duringAudio,isolated,resumePending:duplicate.pending,visibilityDriver:'injected visibilityState + real visibilitychange; native rAF/WebGL/Audio remain live'};
    await assertUntouched(page,'focusFast hidden completion preserves all three saves');await context.close();
  }
  // Each parsed URL parameter stands alone, paired with focusFast, and in one full valid combination.
  {
    const matrix={town:'default',season:'winter',festival:'midautumn',scenery:'all',people:'static',scaffold:'static',sceneryDebug:'1',outline:'1',cam:'overview',time:'dusk',weather:'rain',focusProgress:'1',mode:'autonomy',autonomyPreviewSteps:'1',autonomySeed:'4101',autonomyFast:'1',waterway:'windingCanal',personality:'balanced',focusFast:'1',seed:'4101',build:'1',peopleCount:'7',lanterns:'6',poem:'春水碧于天',poemModal:'1',postcard:'1'};
    const {page,context}=await make();
    for(const [key,value] of Object.entries(matrix))for(const combined of [false,true]){
      const query=new URLSearchParams({[key]:value,...(combined?{focusFast:'1'}:{})});await go(page,'?'+query);await page.waitForTimeout(150);
      const s=await snapshot(page);check(`URL ${key} ${combined?'pair':'single'} zero storage writes`,s.writes.length===0&&Object.entries(valid).every(([k,v])=>s.values[k]===v),s.writes);
      report.urlMatrix.push({query:String(query),writes:s.writes,intact:Object.entries(valid).every(([k,v])=>s.values[k]===v)});
    }
    await go(page,'?'+new URLSearchParams(matrix));await assertUntouched(page,'full URL combination preserves three saves');await context.close();
  }
  }
  // A: free scroll seasons, festival, move, generation, sharing, clone, real download.
  const a=await make();await go(a.page,'?build=1&cam=overview');
  for(const season of ['spring','summer','autumn','winter']){
    await a.page.evaluate(season=>window.__JIANGNAN_DEBUG__.setSeason(season),season);
    await shot(a.page,`A-0${['spring','summer','autumn','winter'].indexOf(season)+1}-${season}.png`,`40×40 钢笔淡彩画卷 · ${season} 季相`);
  }
  for(const [i,festival] of ['lantern','dragonboat','midautumn'].entries()){
    await a.page.evaluate(f=>{window.__JIANGNAN_DEBUG__.setFestival(f);},festival);
    await a.page.getByRole('button',{name:festival==='dragonboat'?'昼':'夜',exact:true}).click();
    await shot(a.page,`A-0${i+5}-festival-${festival}.png`,`节庆 ${festival}：保持描边、纸纹与江南建筑层次`);
  }
  await a.page.evaluate(()=>{const d=window.__JIANGNAN_DEBUG__;d.setFestival('none');d.setSeason('spring');const w=d.getWorldSnapshot(),x=w.originX+27.5*6,z=w.originZ+17.5*6;d.setCameraView([x+17,43,z+23],[x+3,2,z+3],42);});
  await a.page.getByRole('button',{name:'暮',exact:true}).click();
  await a.page.keyboard.press('KeyM');
  const clickCell=async(c,r)=>{const p=await a.page.evaluate(([c,r])=>window.__JIANGNAN_DEBUG__.projectCell(c,r),[c,r]);await a.page.mouse.click(p.x,p.y);};
  const beforeMove=await a.page.evaluate(()=>window.__JIANGNAN_DEBUG__.getBuildState().historyDepth);
  await clickCell(27,17);await a.page.keyboard.press('KeyR');await clickCell(27,16);await a.page.waitForTimeout(700);
  check('A real mouse pickup rotate and drop commits one History entry',(await a.page.evaluate(()=>window.__JIANGNAN_DEBUG__.getBuildState().historyDepth))===beforeMove+1);
  await shot(a.page,'A-08-move-scene.png','实鼠拾起双格茶楼、旋转并平移落位，绘本近景成景');
  for(const [i,layout] of ['crossCanal','ringLakePagoda','windingTeaGarden'].entries()){
    await a.page.evaluate(layout=>window.__JIANGNAN_DEBUG__.generateTown(layout,'step41-town'),layout);await a.page.waitForTimeout(700);
    await shot(a.page,`A-${String(i+9).padStart(2,'0')}-generate-${layout}.png`,`另起一镇 · ${layout}，核验顺岸街坊、园林与古塔留白`);
  }
  await a.page.locator('[data-action="share-scroll"]').click();
  const link=await a.page.evaluate(()=>navigator.clipboard.readText());check('A copies clean v2 share URL',link.includes('#scroll=v2.')&&!new URL(link).search);
  await shot(a.page,'A-12-share-copied.png','分享画卷已复制，生成洁净 #scroll=v2 链接');
  const visitor=await make();await go(visitor.page,link.slice(base.length));await visitor.page.getByRole('button',{name:'俯瞰',exact:true}).click();await visitor.page.waitForTimeout(1200);await assertUntouched(visitor.page,'v2 independent visitor read-only preserves three valid saves');
  await shot(visitor.page,'A-13-readonly-v2.png','独立新会话只读展开 v2 画卷，营造禁用');
  await visitor.page.locator('[data-action="clone-scroll"]').click();await shot(visitor.page,'A-14-clone-confirm.png','宣纸内联二次确认，明确替换本地自由画卷并保留景谱');
  await visitor.page.locator('[data-action="confirm-clone-scroll"]').click();await ready(visitor.page);await visitor.page.waitForTimeout(350);
  const cloned=await snapshot(visitor.page);check('confirmed clone changes only free world and keeps album/autonomy bytes',cloned.values['jiangnan-ink:world:v3']!==valid['jiangnan-ink:world:v3']&&cloned.values['jiangnan-ink:scenery']===valid['jiangnan-ink:scenery']&&cloned.values['jiangnan-ink:autonomy:v1']===valid['jiangnan-ink:autonomy:v1']);
  report.metrics.clone={writes:cloned.writes,albumPreserved:true,autonomyPreserved:true};
  await visitor.page.getByRole('button',{name:'俯瞰',exact:true}).click();await visitor.page.waitForTimeout(1200);
  const sceneId=await visitor.page.evaluate(()=>window.__JIANGNAN_DEBUG__.getSceneryStats().hits[0]?.sceneId);
  check('A cloned town has a named scene for postcard',Boolean(sceneId));
  await visitor.page.evaluate(id=>window.__JIANGNAN_DEBUG__.openPostcardWithScene(id),sceneId);await visitor.page.locator('.ink-postcard-download').waitFor({state:'visible'});
  await visitor.page.waitForFunction(()=>!document.querySelector('.ink-postcard-download').disabled);
  await shot(visitor.page,'A-15-postcard-preview.png','复刻后生成含现景题名、季节落款与纸纹的明信片');
  const downloadPromise=visitor.page.waitForEvent('download');await visitor.page.locator('.ink-postcard-download').click();const download=await downloadPromise;
  const exportPath=path.join(out,'A-16-postcard-1600x1000.png');await download.saveAs(exportPath);
  const bytes=readFileSync(exportPath);check('real downloaded postcard PNG is 1600x1000',bytes.readUInt32BE(16)===1600&&bytes.readUInt32BE(20)===1000);report.metrics.postcard={file:path.basename(exportPath),width:1600,height:1000,sceneId,season:await visitor.page.evaluate(()=>window.__JIANGNAN_DEBUG__.getSeason()),suggestedFilename:download.suggestedFilename()};report.shots.push({file:path.basename(exportPath),description:'真实下载的 1600×1000 熟宣明信片 PNG 成品'});
  const legacy=await make();await go(legacy.page,readFileSync('tools/fixtures/scroll-v1-default.txt','utf8').trim());await assertUntouched(legacy.page,'legacy v1 visitor preserves all three valid saves');await shot(legacy.page,'A-17-readonly-v1.png','v1 老链接无损居中置入 40×40，并保持只读');await legacy.context.close();
  await a.context.close();await visitor.context.close();
  // B: one live runtime progresses through all five chapters. Test time advances only while visible.
  const b=await make();await go(b.page,'?mode=autonomy&autonomyFast=1&autonomySeed=39001&waterway=windingCanal&cam=overview&time=dusk&focusFast=1');
  for(let chapter=1;chapter<=5;chapter++){
    const state=await b.page.evaluate(target=>{const d=window.__JIANGNAN_DEBUG__;for(let i=0;i<400&&d.getAutonomyState().chapter<target;i++)d.advanceAutonomy(3,true);return d.getAutonomyState();},chapter);
    check(`B reaches chapter ${chapter} in same runtime`,state.chapter===chapter,state);report.metrics[`chapter${chapter}`]={chapter:state.chapter,step:state.step,commits:state.commitCount};
    await shot(b.page,`B-0${chapter}-chapter-${chapter}.png`,`自治同一水脉连续推进 · 第 ${chapter} 章 ${state.chapterLabel}`);
    if(chapter===3){
      await b.page.evaluate(()=>{const d=window.__JIANGNAN_DEBUG__;d.setAutonomySculptMode(true);const w=d.getActiveWorldSnapshot();const c=w.cells.find(c=>c.terrain==='stoneBank'&&c.structure.type==='none');window.__STEP41__.canalCell={col:c.col,row:c.row};d.paintAutonomySculpt([{col:c.col,row:c.row}],'water');d.setAutonomySculptMode(false);});
      await shot(b.page,'B-06-midway-player-canal.png','第三章中途亲手开河，治水差量已进入自治独立画卷');
    }
  }
  // Known open-water islet, same mature runtime: planner responds to newly sculpted land.
  const islet=await b.page.evaluate(()=>{const d=window.__JIANGNAN_DEBUG__;const count=()=>d.getActiveWorldSnapshot().cells.filter(c=>c.structure.type==='pagoda').length;const before=count();d.setAutonomySculptMode(true);d.paintAutonomySculpt([{col:5,row:18},{col:4,row:18},{col:6,row:18},{col:5,row:17},{col:5,row:19}],'islet');d.setAutonomySculptMode(false);d.advanceAutonomy(60,true);return{before,after:count()};});
  check('B artisans erect pagoda on player-sculpted islet',islet.after>islet.before,islet);report.metrics.playerIslet=islet;
  await shot(b.page,'B-07-player-islet-pagoda.png','玩家新塑孤洲后，匠人顺水势立起新古塔');
  await b.page.evaluate(()=>{const d=window.__JIANGNAN_DEBUG__;d.pickupAutonomyArtisan('carpenter');d.hoverAutonomyDrop(16,23);});await shot(b.page,'B-08-artisan-pickup.png','拎起木匠，青墨跟手虚影与落点引导');
  await b.page.evaluate(()=>{const d=window.__JIANGNAN_DEBUG__;d.dropAutonomyArtisan(16,23);d.placeAutonomyLure('garden',16,23);});await shot(b.page,'B-09-ground-lure.png','放下木匠并点地落园林引子，微干预已生效');
  await b.page.getByRole('button',{name:'燃香专注',exact:true}).click();await b.page.evaluate(()=>window.__JIANGNAN_DEBUG__.advanceAutonomy(3,true));await shot(b.page,'B-10-focus-inspiration.png','燃香点亮匠人灵感，已有自治古镇完整保留');
  await b.page.waitForFunction(()=>!document.querySelector('.ink-focus-overlay').hidden,{timeout:25000});await shot(b.page,'B-11-focus-completed.png','15 秒速测自然完成，结语汇总本炷香新成风物与景谱线索');await b.page.keyboard.press('Escape');
  await b.page.evaluate(()=>{const d=window.__JIANGNAN_DEBUG__;d.setAutonomyChronicleCollapsed(false);d.selectAutonomyChronicleEntry(0);});await b.page.waitForTimeout(1000);await shot(b.page,'B-12-chronicle-goto.png','水乡记事当前章节与高亮条目，镜头跳转对应街区');
  await b.page.evaluate(()=>window.__JIANGNAN_DEBUG__.openAutonomyConfirm('stamp'));await b.page.locator('[data-action="autonomy-confirm-ok"]').click();await b.page.waitForTimeout(900);
  check('B confirmed stamp switches to free scroll',await b.page.evaluate(()=>window.__JIANGNAN_DEBUG__.getScrollMode()==='free'));await shot(b.page,'B-13-stamp-free.png','自治古镇确认拓印至自由画卷，形成独立可编辑画卷');await assertUntouched(b.page,'debug B whole journey remains session-only');await b.context.close();
  // Normal editable session: sculpt writes only autonomy; switching back preserves free History and bytes.
  {
    const normal=await make();await go(normal.page);
    const before=await normal.page.evaluate(()=>({world:localStorage.getItem('jiangnan-ink:world:v3'),album:localStorage.getItem('jiangnan-ink:scenery'),history:window.__JIANGNAN_DEBUG__.getFreeHistorySerialized()}));
    await normal.page.evaluate(async()=>{window.__STEP41__.writes=[];const d=window.__JIANGNAN_DEBUG__;await d.setScrollMode('autonomy');d.setAutonomySculptMode(true);d.paintAutonomySculpt([{col:15,row:15},{col:16,row:15}],'water');d.undoAutonomySculpt();d.redoAutonomySculpt();d.setAutonomySculptMode(false);await d.setScrollMode('free');});
    const after=await normal.page.evaluate(()=>({world:localStorage.getItem('jiangnan-ink:world:v3'),album:localStorage.getItem('jiangnan-ink:scenery'),history:window.__JIANGNAN_DEBUG__.getFreeHistorySerialized(),writes:window.__STEP41__.writes}));
    check('normal sculpt undo redo writes autonomy only; free save album and History remain exact',after.writes.length>0&&after.writes.every(w=>w.key==='jiangnan-ink:autonomy:v1')&&after.world===before.world&&after.album===before.album&&after.history===before.history,after.writes);
    report.metrics.normalIsolation={writes:after.writes,worldPreserved:after.world===before.world,albumPreserved:after.album===before.album,historyPreserved:after.history===before.history};
    await normal.context.close();
  }
  // Explicit player canal -> new bridges/streets proof on an initially structure-free bank.
  const canal=await make();await go(canal.page,'?mode=autonomy&autonomyPreviewSteps=0&autonomySeed=40201&waterway=blankBank&personality=bridgeWaterway&autonomyFast=1&cam=overview&time=day');
  const canalResult=await canal.page.evaluate(()=>{const d=window.__JIANGNAN_DEBUG__;d.setAutonomySculptMode(true);const cells=[];for(let r=4;r<=35;r++)cells.push({col:20,row:r});for(let c=10;c<=30;c++)cells.push({col:c,row:19});d.paintAutonomySculpt(cells,'water');d.setAutonomySculptMode(false);for(let i=0;i<6;i++)d.advanceAutonomy(25,true);const w=d.getActiveWorldSnapshot();return{bridges:w.cells.filter(c=>['archBridge','flatBridge','zigzagBridge'].includes(c.structure.type)).length,houses:w.cells.filter(c=>c.structure.type==='house').length};});
  check('player-dug new canal yields bridges and waterfront streets',canalResult.bridges>=2&&canalResult.houses>=6,canalResult);report.metrics.playerCanal=canalResult;await shot(canal.page,'B-14-canal-bridges-streets.png','素岸手绘十字新河，石匠架桥、木匠沿新岸成街');await canal.context.close();
  for(const mode of ['free','autonomy']){
    const m=await make(valid,{width:390,height:844});await go(m.page,mode==='free'?'?build=1&cam=overview':'?mode=autonomy&autonomyPreviewSteps=160&cam=overview');
    if(mode==='autonomy')await m.page.keyboard.press('KeyB');await mobileLayout(m.page,`mobile ${mode} no overlap/overflow`);await shot(m.page,`M-0${mode==='free'?1:2}-${mode}-390x844.png`,`390×844 ${mode==='free'?'自由营造分组栏':'自治治水工具栏'}，控件无重叠无横向溢出`);await m.context.close();
  }
  check('zero console errors and page errors',report.errors.length===0,report.errors);
} finally {
  writeFileSync(path.join(out,journeysOnly?'journey-checks.json':'browser-checks.json'),JSON.stringify(report,null,2));
  await browser.close();await new Promise(resolve=>server.httpServer.close(resolve));
}
console.log('Step 41 production checks:',report.checks.length,'shots:',report.shots.length);
