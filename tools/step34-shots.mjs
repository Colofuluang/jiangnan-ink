/* global window, document, requestAnimationFrame */
import assert from 'node:assert/strict';
import {mkdirSync,writeFileSync,readFileSync,readdirSync,statSync,existsSync} from 'node:fs';
import path from 'node:path';
import {chromium} from 'playwright';
import {preview} from 'vite';

const before=process.argv.includes('--before');
const phase=before?'before':'after';
const out=path.resolve('.context/step34-shots');
mkdirSync(path.join(out,phase),{recursive:true});
if(before)assert.ok(!existsSync(path.join(out,'before-metrics.json')),'baseline already archived');
const report={phase,checks:[],shots:[],errors:[],metrics:{}};
const check=(name,ok)=>{assert.ok(ok,name);report.checks.push(name);console.log('PASS',name);};
const server=await preview({preview:{host:'127.0.0.1',port:4196,strictPort:true}});
const browser=await chromium.launch({executablePath:'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',headless:true,args:['--ignore-gpu-blocklist','--enable-gpu','--use-angle=metal']});
const makePage=async(frozen=true,viewport={width:1440,height:900},dpr=1)=>{
 const context=await browser.newContext({viewport,deviceScaleFactor:dpr});
 await context.addInitScript(freeze=>{
  window.__STEP34_WRITES__=[];
  for(const method of ['setItem','removeItem','clear']){const original=Storage.prototype[method];Storage.prototype[method]=function(...args){if(this===localStorage)window.__STEP34_WRITES__.push({method,key:args[0]});return original.apply(this,args);};}
  if(freeze){const request=window.requestAnimationFrame.bind(window);window.performance.now=()=>1000;window.__STEP34_FRAME__=0;window.requestAnimationFrame=cb=>request(()=>{window.__STEP34_FRAME__=Math.min(150,window.__STEP34_FRAME__+1);cb(1000+window.__STEP34_FRAME__*16.6666667);});}
 },frozen);
 const page=await context.newPage();page.on('pageerror',e=>report.errors.push(String(e)));page.on('console',m=>{if(m.type()==='error')report.errors.push(m.text());});
 return {page,context};
};
const go=async(page,query)=>{await page.goto('http://127.0.0.1:4196/'+query);await page.waitForFunction(()=>window.__JIANGNAN_READY__===true);};
const capture=page=>page.evaluate(()=>{const d=window.__JIANGNAN_DEBUG__;d.setOutlineEnabled(d.getOutlineStats().enabled);return {png:document.querySelector('canvas').toDataURL(),outline:d.getOutlineStats(),render:d.getRenderingStats(),scenery:d.getSceneryStats().uniqueSceneIds,framing:d.getOrthoFramingState(),writes:window.__STEP34_WRITES__};});
const save=(url,file)=>writeFileSync(path.join(out,file),Buffer.from(url.split(',')[1],'base64'));
const specs=[
 {file:'compare-town-peninsula-day.png',query:'cam=overview&time=day&season=spring'},
 {file:'storybook-dusk-chimney-smoke.png',query:'cam=overview&time=dusk&season=spring'},
 {file:'architecture-gable-no-blindwall-close.png',query:'cam=house-close&time=day&season=spring',view:[[18,14,27],[-12,3,8],40]},
 {file:'cloud-foliage-hedges-close.png',query:'cam=house-close&time=day&season=spring',view:[[-27,15,15],[-21,2,-3],45]},
 {file:'bridge-axis-day.png',query:'cam=bridge&time=day&season=spring'},
 {file:'winter-foliage.png',query:'cam=overview&time=day&season=winter'},
 {file:'full-platform.png',query:'cam=overview&time=day&season=spring',full:true},
 ...['crossCanal','ringLakePagoda','windingTeaGarden'].map(id=>({file:`generator-${id}.png`,query:`town=${id}&cam=overview&time=dusk&season=spring&seed=jiangnan-v3`})),
];
try{
 const {page,context}=await makePage();
 for(const spec of specs){
  await go(page,`?outline=1&festival=none&${spec.query}`);
  if(!before&&spec.file==='cloud-foliage-hedges-close.png'){
   const hash=JSON.parse(readFileSync(path.join(out,'data-checks.json'),'utf8')).hashes.garden;
   await go(page,hash);
   await page.evaluate(()=>window.__JIANGNAN_DEBUG__.setCameraView([-33,10,8],[-18,2,-10],45));
  }else if(spec.view)await page.evaluate(view=>window.__JIANGNAN_DEBUG__.setCameraView(...view),spec.view);
  if(spec.full){const z=await page.evaluate(()=>window.__JIANGNAN_DEBUG__.getOrthoFramingState().zoom);await page.mouse.move(730,450);await page.mouse.wheel(0,Math.log(z)/0.0015);}
  await page.waitForFunction(()=>window.__STEP34_FRAME__===150);
  const shot=await capture(page);save(shot.png,`${phase}/${spec.file}`);report.shots.push(spec.file);report.metrics[spec.file]={...shot,png:undefined};
  check(`${spec.file} zero writes, staticBakes=1`,shot.writes.length===0&&shot.render.staticBakes===1);
 }
 await context.close();
 const {page:mobile,context:mobileContext}=await makePage(true,{width:390,height:844},2);
 await go(mobile,'?outline=1&cam=overview&time=dusk&season=spring&festival=none');await mobile.waitForFunction(()=>window.__STEP34_FRAME__===150);
 await mobile.screenshot({path:path.join(out,phase,'mobile-390x844-storybook.png')});
 const mobileShot=await capture(mobile);report.metrics.mobile={...mobileShot,png:undefined};
 check('mobile no overflow and zero writes',await mobile.evaluate(()=>document.documentElement.scrollWidth===390&&window.__STEP34_WRITES__.length===0));
 if(!before){await go(mobile,'?outline=1&cam=bridge&time=day&season=spring&festival=none');await mobile.waitForFunction(()=>window.__STEP34_FRAME__===150);await mobile.screenshot({path:path.join(out,'mobile-bridge-axis.png')});}
 await mobileContext.close();
 for(const cam of ['bridge','overview']){
  const {page,context}=await makePage(false);await go(page,`?outline=1&cam=${cam}&time=day&season=spring&festival=none`);
  await page.waitForTimeout(750);
  const intervals=await page.evaluate(async()=>{const samples=[];await new Promise(resolve=>{let last;const next=now=>{if(last!==undefined)samples.push(now-last);last=now;if(samples.length<180)requestAnimationFrame(next);else resolve();};requestAnimationFrame(next);});return samples;});
  const shot=await capture(page);const sorted=[...intervals].sort((a,b)=>a-b);const mean=intervals.reduce((a,b)=>a+b)/intervals.length;
  report.metrics[cam]={fps:1000/mean,meanFrameMs:mean,p95FrameMs:sorted[171],drawCalls:shot.outline.drawCalls,captureCalls:shot.outline.captureCalls,staticBakes:shot.render.staticBakes,intervals};
  check(`${cam} live sample staticBakes=1`,shot.render.staticBakes===1);await context.close();
 }
 report.chunks=readdirSync('dist/assets').filter(f=>f.endsWith('.js')&&!f.startsWith('._')).map(file=>({file,bytes:statSync('dist/assets/'+file).size}));
 check('all chunks strictly below 500000 B',report.chunks.every(c=>c.bytes<500000));
 check('no browser errors',report.errors.length===0);
 if(!before){
  const {page,context}=await makePage();await go(page,'?outline=1&cam=overview');
  for(const spec of specs.slice(0,4)){
   const label=spec.file;const a=readFileSync(path.join(out,'before',label));const b=readFileSync(path.join(out,'after',label));
   if(label==='cloud-foliage-hedges-close.png'){writeFileSync(path.join(out,label),b);continue;}
   const combined=await page.evaluate(async({a,b,label})=>{const imgs=await Promise.all([a,b].map(src=>new Promise(resolve=>{const i=new window.Image();i.onload=()=>resolve(i);i.src=src;})));const c=document.createElement('canvas');c.width=imgs[0].width*2;c.height=imgs[0].height+46;const x=c.getContext('2d');x.fillStyle='#f4efe6';x.fillRect(0,0,c.width,c.height);x.fillStyle='#394b50';x.font='18px serif';x.fillText('Step 33 · d8f8a63 · '+label,20,30);x.fillText('Step 34 · '+label,imgs[0].width+20,30);x.drawImage(imgs[0],0,46);x.drawImage(imgs[1],imgs[0].width,46);return c.toDataURL();},{a:'data:image/png;base64,'+a.toString('base64'),b:'data:image/png;base64,'+b.toString('base64'),label});
   if(label==='compare-town-peninsula-day.png')save(combined,label);
   else {save(combined,'compare-'+label);writeFileSync(path.join(out,label),b);}
  }
  const layouts=specs.filter(s=>s.file.startsWith('generator-'));
  const combined=await page.evaluate(async urls=>{const imgs=await Promise.all(urls.map(src=>new Promise(resolve=>{const i=new window.Image();i.onload=()=>resolve(i);i.src=src;})));const c=document.createElement('canvas');c.width=1440*3;c.height=946;const x=c.getContext('2d');x.fillStyle='#f4efe6';x.fillRect(0,0,c.width,c.height);imgs.forEach((i,n)=>{x.fillStyle='#394b50';x.font='22px serif';x.fillText(['双河十字水镇','环湖孤洲古塔','曲水茶街园林'][n],n*1440+24,30);x.drawImage(i,n*1440,46);});return c.toDataURL();},layouts.map(s=>'data:image/png;base64,'+readFileSync(path.join(out,'after',s.file)).toString('base64')));save(combined,'generators-three-layouts.png');
  writeFileSync(path.join(out,'mobile-390x844-storybook.png'),readFileSync(path.join(out,'after/mobile-390x844-storybook.png')));
  const sentinels=await page.evaluate(()=>({'jiangnan-ink:world:v3':JSON.stringify(window.__JIANGNAN_DEBUG__.getWorldSnapshot()),'jiangnan-ink:scenery':JSON.stringify({version:1,gridSize:40,found:{},hints:[]}),'jiangnan-ink:autonomy:v1':'step34-autonomy-untouched'}));
  await page.evaluate(s=>{for(const[k,v]of Object.entries(s))localStorage.setItem(k,v);},sentinels);
  const hashes=JSON.parse(readFileSync(path.join(out,'data-checks.json'),'utf8')).hashes;
  const oldHash=readFileSync('tools/fixtures/scroll-v1-default.txt','utf8').trim();
  for(const query of ['?outline=0','?outline=1','?cam=overview','?time=dusk','?weather=rain','?season=winter','?focusProgress=0.05','?town=default','?town=crossCanal',hashes.default,oldHash,'#scroll=v2.bad']){
   await go(page,query);
   const state=await page.evaluate(()=>({writes:window.__STEP34_WRITES__,storage:{...localStorage}}));
   check(`${query.startsWith('#')?query===oldHash?'legacy readonly share':query===hashes.default?'v2 readonly share':'invalid share':query} preserves three saves with zero storage API writes`,state.writes.length===0&&Object.entries(sentinels).every(([k,v])=>state.storage[k]===v));
  }
  await context.close();
 }
 writeFileSync(path.join(out,`${phase}-metrics.json`),JSON.stringify(report,null,2));
 console.log(JSON.stringify({phase,checks:report.checks.length,bridge:report.metrics.bridge,overview:report.metrics.overview,chunks:report.chunks},(k,v)=>k==='intervals'?undefined:v,2));
}finally{await browser.close();await new Promise(r=>server.httpServer.close(r));}
