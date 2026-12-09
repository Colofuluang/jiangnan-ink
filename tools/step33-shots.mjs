/* global window, document, requestAnimationFrame */
import assert from 'node:assert/strict';
import {mkdirSync, writeFileSync, readFileSync, readdirSync, statSync, existsSync} from 'node:fs';
import path from 'node:path';
import {chromium} from 'playwright';
import {preview,createServer} from 'vite';
const phase=process.argv.includes('--before')?'before':'after';
const out=path.resolve('.context/step33-shots');mkdirSync(path.join(out,phase),{recursive:true});
if(phase==='before')assert.ok(!existsSync(path.join(out,'before-metrics.json')),'the archived Step 32 baseline must not be overwritten');
const report={phase,checks:[],shots:[],consoleErrors:[],pageErrors:[],metrics:{}};
const check=(name,ok)=>{assert.ok(ok,name);report.checks.push(name);console.log('PASS',name);};
const server=await preview({preview:{host:'127.0.0.1',port:4194,strictPort:true}});
const browser=await chromium.launch({executablePath:'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',headless:true,args:['--ignore-gpu-blocklist','--enable-gpu',`--use-angle=${process.platform==='darwin'?'metal':'swiftshader'}`,'--enable-unsafe-swiftshader']});
const makePage=async(frozen=true,viewport={width:1440,height:900},dpr=1)=>{
 const context=await browser.newContext({viewport,deviceScaleFactor:dpr});
 await context.addInitScript(freeze=>{
  window.__STEP33_WRITES__=[];
  for(const method of ['setItem','removeItem','clear']){const original=Storage.prototype[method];Storage.prototype[method]=function(...args){if(this===localStorage)window.__STEP33_WRITES__.push({method,key:args[0]});return original.apply(this,args);};}
  if(freeze){const request=window.requestAnimationFrame.bind(window);window.performance.now=()=>1000;window.__STEP33_FRAME__=0;window.requestAnimationFrame=cb=>request(()=>{window.__STEP33_FRAME__=Math.min(150,window.__STEP33_FRAME__+1);cb(1000+window.__STEP33_FRAME__*16.6666667);});}
 },frozen);
 const page=await context.newPage();page.on('pageerror',e=>report.pageErrors.push(String(e)));page.on('console',m=>{if(m.type()==='error')report.consoleErrors.push(m.text());});return {page,context};
};
const go=async(page,query)=>{await page.goto('http://127.0.0.1:4194/'+query);await page.waitForFunction(()=>window.__JIANGNAN_READY__===true);};
const capture=page=>page.evaluate(()=>{const d=window.__JIANGNAN_DEBUG__;d.setOutlineEnabled(d.getOutlineStats().enabled);return {png:document.querySelector('canvas').toDataURL(),outline:d.getOutlineStats(),render:d.getRenderingStats(),writes:window.__STEP33_WRITES__,framing:d.getOrthoFramingState()};});
const save=(url,file)=>writeFileSync(path.join(out,file),Buffer.from(url.split(',')[1],'base64'));
const specs=[
 {file:'compare-ortho-town-day.png',query:'cam=overview&time=day&season=spring'},
 {file:'compare-ortho-town-dusk.png',query:'cam=overview&time=dusk&season=spring'},
 {file:'compare-ortho-town-rain.png',query:'cam=overview&time=day&season=summer&weather=rain'},
 {file:'compare-bridge-close.png',query:'cam=bridge&time=day&season=spring'},
 {file:'compare-night-lanterns.png',query:'cam=bridge&time=night&season=summer&lanterns=6'},
 {file:'compare-world40-far-anneal.png',query:'cam=overview&time=day&season=spring',full:true},
 {file:'supplement-winter-day.png',query:'cam=overview&time=day&season=winter'},
 {file:'supplement-winter-night.png',query:'cam=bridge&time=night&season=winter&lanterns=6'},
 {file:'supplement-focus-dusk.png',query:'cam=overview&time=dusk&season=spring&focusProgress=1'},
 {file:'supplement-showcase-materials.png',query:'town=showcase&cam=overview&time=day&season=spring'},
];
try{
 if(!process.argv.includes('--checks-only')){
 const {page,context}=await makePage();
 for(const spec of specs){
  await go(page,`?outline=1&festival=none&${spec.query}`);
  if(spec.full){const z=await page.evaluate(()=>window.__JIANGNAN_DEBUG__.getOrthoFramingState().zoom);await page.mouse.move(730,450);await page.mouse.wheel(0,Math.log(z)/0.0015);}
  await page.waitForFunction(()=>window.__STEP33_FRAME__===150);
  const shot=await capture(page);check(`${spec.file} has zero storage writes`,shot.writes.length===0);check(`${spec.file} has one offscreen pass`,shot.outline.offscreenPasses===1);
  save(shot.png,`${phase}/${spec.file}`);report.shots.push(spec.file);report.metrics[spec.file]={...shot,png:undefined};
  if(phase==='after'){
   const before=readFileSync(path.join(out,'before',spec.file));
   const combined=await page.evaluate(async({a,b,label})=>{
    const imgs=await Promise.all([a,b].map(src=>new Promise(resolve=>{const i=new window.Image();i.onload=()=>resolve(i);i.src=src;})));
    const c=document.createElement('canvas');c.width=imgs[0].width*2;c.height=imgs[0].height+52;const x=c.getContext('2d');x.fillStyle='#f4efe6';x.fillRect(0,0,c.width,c.height);x.fillStyle='#394b50';x.font='20px serif';x.fillText('Step 32 · ed814e1 · '+label,20,33);x.fillText('Step 33 · '+label,imgs[0].width+20,33);x.drawImage(imgs[0],0,52);x.drawImage(imgs[1],imgs[0].width,52);return c.toDataURL();
   },{a:'data:image/png;base64,'+before.toString('base64'),b:shot.png,label:spec.file.replace('compare-','').replace('.png','')});save(combined,spec.file);
  }
 }
 if(phase==='after')for(const extra of [
  {file:'supplement-dusk-warm-windows.png',query:'cam=bridge&time=dusk&season=spring&focusProgress=1'},
  {file:'supplement-rain-warm-windows.png',query:'cam=bridge&time=day&season=summer&weather=rain'},
  {file:'supplement-night-focus-glow.png',query:'cam=bridge&time=night&season=winter&focusProgress=1&lanterns=6'},
  {file:'supplement-focus-tranquil.png',query:'cam=bridge&time=night&season=spring&focusProgress=0.05'},
 ]){
  await go(page,`?outline=1&festival=none&${extra.query}`);await page.waitForFunction(()=>window.__STEP33_FRAME__===150);
  const shot=await capture(page);save(shot.png,extra.file);report.shots.push(extra.file);report.metrics[extra.file]={...shot,png:undefined};
  check(`${extra.file} has zero writes`,shot.writes.length===0);
  if(extra.file.includes('tranquil'))check('focus tranquil state has no floating halos',shot.render.haloCount===0);
 }
 await go(page,'?outline=1&cam=overview&time=dusk&season=spring&festival=none');await page.waitForFunction(()=>window.__STEP33_FRAME__===150);
 await page.evaluate(()=>window.__JIANGNAN_DEBUG__.openPostcardWithScene());const image=page.locator('.ink-postcard-preview');await image.waitFor();await page.waitForFunction(()=>{const i=document.querySelector('.ink-postcard-preview');return i?.complete&&i.naturalWidth===1600;});
 const postcard=await image.evaluate(async i=>{const b=await(await window.fetch(i.src)).blob();return await new Promise(resolve=>{const r=new window.FileReader();r.onload=()=>resolve(r.result);r.readAsDataURL(b);});});save(postcard,`${phase}/postcard-dusk-1600x1000.png`);
 const postcardPaper=await image.evaluate(i=>{const c=document.createElement('canvas');c.width=1600;c.height=1000;const x=c.getContext('2d');x.drawImage(i,0,0);return Array.from(x.getImageData(8,8,1,1).data);});
 check('postcard export keeps exact Xuan paper margin',JSON.stringify(postcardPaper)==='[244,239,230,255]');report.metrics.postcard={width:1600,height:1000,paper:postcardPaper};
 await context.close();
 if(phase==='after'){
  const {page:mobile,context:mobileContext}=await makePage(true,{width:390,height:844},2);
  await go(mobile,'?outline=1&cam=overview&time=dusk&season=spring&festival=none');await mobile.waitForFunction(()=>window.__STEP33_FRAME__===150);
  const shot=await capture(mobile);save(shot.png,'supplement-mobile-390x844.png');report.shots.push('supplement-mobile-390x844.png');report.metrics.mobile={...shot,png:undefined};
  check('mobile has no horizontal overflow',await mobile.evaluate(()=>document.documentElement.scrollWidth===window.innerWidth));
  check('mobile capture uses DPR2 and never writes',shot.outline.width===780&&shot.outline.height===1688&&shot.writes.length===0);
  await mobileContext.close();
 }
 for(const camera of ['bridge','overview']){
  const {page,context}=await makePage(false);await go(page,`?outline=1&cam=${camera}&time=day&season=spring&festival=none`);const results=[];
  for(const enabled of [true,false]){
   await page.evaluate(e=>window.__JIANGNAN_DEBUG__.setOutlineEnabled(e),enabled);await page.waitForTimeout(700);
   const times=await page.evaluate(async()=>{const values=[];await new Promise(resolve=>{let last;const step=now=>{if(last!==undefined)values.push(now-last);last=now;if(values.length<180)requestAnimationFrame(step);else resolve();};requestAnimationFrame(step);});return values;});
   const shot=await capture(page);const sorted=[...times].sort((a,b)=>a-b);const mean=times.reduce((a,b)=>a+b)/times.length;
   results.push({enabled,samples:times.length,meanFrameMs:mean,medianFrameMs:sorted[90],p95FrameMs:sorted[171],fps:1000/mean,drawCalls:shot.outline.drawCalls,captureCalls:shot.outline.captureCalls,offscreenPasses:shot.outline.offscreenPasses,staticBakes:shot.render.staticBakes,intervals:times});
   check(`${camera} enabled=${enabled} correct offscreen count`,shot.outline.offscreenPasses===(enabled?1:0));
  }report.metrics[camera]=results;await context.close();
 }
 }
 if(phase==='after'){
 const {page,context}=await makePage();
 await go(page,'?outline=1&cam=overview&festival=none');
 const originalWorld=await page.evaluate(()=>JSON.stringify(window.__JIANGNAN_DEBUG__.getWorldSnapshot()));
 const sentinels={'jiangnan-ink:world:v3':originalWorld,'jiangnan-ink:scenery':JSON.stringify({version:1,found:{},hints:[],gridSize:40}),'jiangnan-ink:autonomy:v1':'step33-autonomy-sentinel'};
 await page.evaluate(s=>{for(const [k,v] of Object.entries(s))localStorage.setItem(k,v);},sentinels);
 for(const query of ['?outline=0','?outline=1','?weather=rain','?time=dusk','?cam=overview','?focusProgress=1']){
  await go(page,query);const state=await page.evaluate(()=>({writes:window.__STEP33_WRITES__,storage:{...localStorage}}));check(`${query} preserves three saves and never writes`,state.writes.length===0&&Object.entries(sentinels).every(([k,v])=>state.storage[k]===v));
 }
 const share=readFileSync('tools/fixtures/scroll-v1-default.txt','utf8').trim();await go(page,'?outline=0'+share);
 check('legacy read-only sharing preserves three saves',await page.evaluate(s=>window.__STEP33_WRITES__.length===0&&Object.entries(s).every(([k,v])=>localStorage.getItem(k)===v),sentinels));
 await go(page,'?outline=0&cam=overview&festival=none');await page.waitForFunction(()=>window.__STEP33_FRAME__===150);const direct=await capture(page);
 check('outline=0 has zero capture and offscreen passes',direct.outline.offscreenPasses===0&&direct.outline.captureCalls===0);
 const runtime=await page.evaluate(()=>{
  const d=window.__JIANGNAN_DEBUG__,canvas=document.querySelector('canvas');
  d.setOutlineEnabled(false);const before=canvas.toDataURL();
  d.setOutlineEnabled(true);d.setOutlineEnabled(false);
  return {same:before===canvas.toDataURL(),stats:d.getOutlineStats()};
 });
 check('runtime disable returns to the identical direct image',runtime.same&&runtime.stats.offscreenPasses===0&&runtime.stats.captureCalls===0);
 await context.close();
 const dev=await createServer({logLevel:'error',server:{host:'127.0.0.1',port:4195,strictPort:true}});await dev.listen();
 const fixtureContext=await browser.newContext();const fixture=await fixtureContext.newPage();fixture.on('pageerror',e=>report.pageErrors.push(String(e)));fixture.on('console',m=>{if(m.type()==='error')report.consoleErrors.push(m.text());});
 try{
 await fixture.route('**/step33-fixture',r=>r.fulfill({contentType:'text/html',body:'<!doctype html><canvas></canvas>'}));await fixture.goto('http://127.0.0.1:4195/step33-fixture');
 const transformed=await(await fetch('http://127.0.0.1:4195/src/scene/inkOutline.ts')).text();const threeUrl=transformed.match(/from ["']([^"']*three[^"']*)["']/)[1];
 const gpu=await fixture.evaluate(async threeUrl=>{
  const THREE=await import(threeUrl);const {createInkOutline}=await import('/src/scene/inkOutline.ts');
  const {createSharedHouseMaterials,buildJiangnanHouse,buildCourtyardWall,resolveHouseVariantView}=await import('/src/models/houses.ts');
  const {applyStylizedGrade}=await import('/src/scene/inkHelper.ts');const {windowGlowIntensity}=await import('/src/style/palette.ts');
  const renderer=new THREE.WebGLRenderer({antialias:false});renderer.setSize(256,256);renderer.outputColorSpace=THREE.SRGBColorSpace;
  const scene=new THREE.Scene();scene.background=new THREE.Color('#f4efe6');const camera=new THREE.OrthographicCamera(-3,3,3,-3,.1,100);camera.position.z=8;camera.lookAt(0,0,0);camera.updateMatrixWorld();
  const pass=createInkOutline(renderer,false);const gl=renderer.getContext();const pixels=()=>{const a=new Uint8Array(256*256*4);gl.readPixels(0,0,256,256,gl.RGBA,gl.UNSIGNED_BYTE,a);return a;};
  const draw=enabled=>{pass.setEnabled(enabled);pass.render(scene,camera);return pixels();};
  const geo=new THREE.PlaneGeometry(4,4),mat=new THREE.MeshBasicMaterial({color:'#90aaa0',side:THREE.DoubleSide});const plane=new THREE.Mesh(geo,mat);scene.add(plane);
  const off=draw(false),on=draw(true);let maxMicro=0,meanMicro=0,changed=0;const values=[];
  for(let y=65;y<190;y++)for(let x=65;x<190;x++){const i=(y*256+x)*4;for(let c=0;c<3;c++){const d=on[i+c]-off[i+c];maxMicro=Math.max(maxMicro,Math.abs(d));meanMicro+=d;values.push(d);}if(on[i]!==off[i])changed++;}
  meanMicro/=values.length;
  const backgroundEqual=off.slice(0,4).every((v,i)=>v===on[i]);const alphaPreserved=on.every((v,i)=>i%4!==3||v===255);
  const again=draw(true);const fixed=on.every((v,i)=>v===again[i]);camera.position.x=.5;camera.lookAt(0,0,0);camera.updateMatrixWorld();const orbit=draw(true);let anchored=0;
  for(let y=85;y<170;y++)for(let x=85;x<170;x++){const i=(y*256+x)*4;if(on[i]!==orbit[i]||on[i+1]!==orbit[i+1])anchored++;}
  camera.position.x=0;camera.lookAt(0,0,0);camera.updateMatrixWorld();
  mat.color.set('#f4efe6');plane.userData.inkOutlineOccluder=true;const paperOff=draw(false),paperOn=draw(true);let paperDelta=0,paperMean=0,paperChanges=0;
  for(let y=65;y<190;y++)for(let x=65;x<190;x++){const i=(y*256+x)*4;let changed=false;for(let c=0;c<3;c++){const d=paperOn[i+c]-paperOff[i+c];paperDelta=Math.max(paperDelta,Math.abs(d));paperMean+=d;if(d)changed=true;}if(changed)paperChanges++;}paperMean/=125*125*3;
  delete plane.userData.inkOutlineOccluder;mat.color.set('#90aaa0');
  plane.rotation.y=1.35;const grazingOff=draw(false),grazingOn=draw(true);let grazingDelta=0;
  for(let y=85;y<170;y++)for(let x=123;x<133;x++){const i=(y*256+x)*4;for(let c=0;c<3;c++)grazingDelta=Math.max(grazingDelta,Math.abs(grazingOn[i+c]-grazingOff[i+c]));}
  plane.rotation.y=0;
  // A deep slab owns the bank line; the occluding water behind it gets only micro-relief.
  scene.remove(plane);const water=new THREE.Mesh(new THREE.PlaneGeometry(6,6),new THREE.MeshBasicMaterial({color:'#356963'}));water.material.userData.inkOutlineOccluder=true;scene.add(water);
  const slab=new THREE.Mesh(new THREE.PlaneGeometry(2,4),new THREE.MeshBasicMaterial({color:'#9ba2a4'}));slab.position.set(-1,0,.5);scene.add(slab);const bankOff=draw(false),bankOn=draw(true);let waterDelta=0,bankDelta=0;
  for(let y=80;y<175;y++)for(let x=122;x<135;x++){const i=(y*256+x)*4;const delta=Math.max(...[0,1,2].map(c=>Math.abs(bankOn[i+c]-bankOff[i+c])));if(x>=128)waterDelta=Math.max(waterDelta,delta);else bankDelta=Math.max(bankDelta,delta);}
  scene.remove(water,slab);
  const slopeBack=new THREE.Mesh(new THREE.PlaneGeometry(6,6),new THREE.MeshBasicMaterial({color:'#356963'}));slopeBack.material.userData.inkOutlineOccluder=true;slopeBack.rotation.y=1.0;slopeBack.position.z=-.45;
  const slopeFront=new THREE.Mesh(new THREE.PlaneGeometry(2,3),new THREE.MeshBasicMaterial({color:'#9ba2a4'}));slopeFront.rotation.y=1.0;slopeFront.position.x=-.2;scene.add(slopeBack,slopeFront);
  const slopeDpr=[];
  for(const ratio of [1,2]){
   renderer.setPixelRatio(ratio);renderer.setSize(256,256);const size=256*ratio;
   const devicePixels=()=>{const a=new Uint8Array(size*size*4);gl.readPixels(0,0,size,size,gl.RGBA,gl.UNSIGNED_BYTE,a);return a;};
   pass.setEnabled(false);pass.render(scene,camera);const a=devicePixels();pass.setEnabled(true);pass.render(scene,camera);const b=devicePixels();let max=0;
   for(let y=100*ratio;y<140*ratio;y++)for(let x=135*ratio;x<148*ratio;x++){const i=(y*size+x)*4;for(let c=0;c<3;c++)max=Math.max(max,a[i+c]-b[i+c]);}slopeDpr.push(max);
  }
  renderer.setPixelRatio(1);renderer.setSize(256,256);scene.remove(slopeBack,slopeFront);scene.add(plane);
  // Real alpha-clipped thin blades: transparent margins stay empty and leaf ink stays soft.
  const rgba=new Uint8Array(32*32*4);for(let y=0;y<32;y++)for(let x=0;x<32;x++){const i=(y*32+x)*4;rgba[i]=rgba[i+1]=rgba[i+2]=255;rgba[i+3]=(Math.abs(x-16)<2&&y>4&&y<28)?255:0;}
  const tex=new THREE.DataTexture(rgba,32,32);tex.needsUpdate=true;const cutMat=new THREE.MeshBasicMaterial({map:tex,color:'#769562',alphaTest:.32,side:THREE.DoubleSide});plane.material=cutMat;
  const cutOff=draw(false),cutOn=draw(true);let cutoutDelta=0,marginChanges=0;
  for(let y=55;y<200;y++)for(let x=55;x<200;x++){const i=(y*256+x)*4;const d=Math.max(...[0,1,2].map(c=>Math.abs(cutOff[i+c]-cutOn[i+c])));if(x<115||x>145)marginChanges+=d>0?1:0;else cutoutDelta=Math.max(cutoutDelta,d);}
  // Capture failures restore the caller's state and original materials.
  renderer.setViewport(8,12,240,232);renderer.setScissor(9,13,238,230);renderer.setScissorTest(true);const saved={vp:renderer.getViewport(new THREE.Vector4()).toArray(),sc:renderer.getScissor(new THREE.Vector4()).toArray(),target:renderer.getRenderTarget(),autoClear:renderer.autoClear,color:renderer.getClearColor(new THREE.Color()).getHex()};
  plane.onBeforeRender=()=>{if(plane.material.uniforms?.uMask)throw new Error('step33-capture-fault');};let threw=false;try{draw(true);}catch(e){threw=e.message==='step33-capture-fault';}plane.onBeforeRender=()=>{};
  const restored=threw&&plane.material===cutMat&&renderer.getRenderTarget()===saved.target&&renderer.autoClear===saved.autoClear&&renderer.getClearColor(new THREE.Color()).getHex()===saved.color&&JSON.stringify(renderer.getViewport(new THREE.Vector4()).toArray())===JSON.stringify(saved.vp)&&JSON.stringify(renderer.getScissor(new THREE.Vector4()).toArray())===JSON.stringify(saved.sc)&&renderer.getScissorTest();
  renderer.setScissorTest(false);renderer.setViewport(0,0,256,256);scene.remove(plane);
  const shared=createSharedHouseMaterials();const materialResults=[];let timberBodies=0,masonryViolations=0;
  for(let col=0;col<24;col++){
   const anchor={col,row:12},m=resolveHouseVariantView(shared,anchor);const spec={x:0,z:0,bank:'west',rotY:0,span:6,depth:4,eaveY:4,roofRise:1.4,stories:2,horseHead:true,lanternCount:0,hasCanopy:false};const h=buildJiangnanHouse(spec,shared,anchor);
   for(const mesh of h.children){if(mesh instanceof THREE.Mesh&&mesh.geometry instanceof THREE.BoxGeometry&&mesh.geometry.parameters.width===6&&mesh.geometry.parameters.height===3.58){if(mesh.material===m.doorMat)timberBodies++;}}
   // Horse-head tiers are the thin X-facing masonry boxes; their material cannot be timber.
   h.traverse(o=>{if(o instanceof THREE.Mesh&&o.geometry instanceof THREE.BoxGeometry&&o.geometry.parameters.width===.28&&!shared.wallVariants.includes(o.material))masonryViolations++;});
   const wall=buildCourtyardWall({x:0,z:0,length:6,height:2,rotY:0,windowStyle:'none'},shared,anchor);
   wall.traverse(o=>{if(o instanceof THREE.Mesh&&o.geometry instanceof THREE.BoxGeometry&&o.geometry.parameters.depth===.26&&!shared.wallVariants.includes(o.material))masonryViolations++;});
   materialResults.push({col,masonry:m.wallMat.color.getHexString()});
  }
  // Daylight angle is evaluated in world space; focus emission stays below a white clip.
  const windowMat=shared.windowMat;windowMat.side=THREE.DoubleSide;const box=new THREE.Mesh(new THREE.BoxGeometry(3,3,.1),windowMat);scene.add(box);const windows=[];
  for(const time of ['day','dusk','night'])for(const weather of ['clear','rain'])for(const focus of [0,1]){
   applyStylizedGrade(time,weather,'spring');windowMat.emissiveIntensity=windowGlowIntensity(time,weather,focus);box.rotation.y=0;camera.position.set(0,0,8);camera.lookAt(0,0,0);camera.updateMatrixWorld();pass.setEnabled(false);pass.render(scene,camera);const a=pixels();let max=0,white=0;for(let y=80;y<175;y++)for(let x=80;x<175;x++){const i=(y*256+x)*4;max=Math.max(max,a[i],a[i+1],a[i+2]);if(a[i]>=250&&a[i+1]>=250&&a[i+2]>=250)white++;}windows.push({time,weather,focus,max,white});
  }
  renderer.setPixelRatio(2);renderer.setSize(256,256);pass.setEnabled(true);pass.render(scene,camera);const dpr=pass.getStats();renderer.setPixelRatio(1);pass.render(scene,camera);const dpr1=pass.getStats();
  const beforeDispose=renderer.info.memory.textures;pass.dispose();renderer.render(new THREE.Scene(),camera);const afterDispose=renderer.info.memory.textures;
  const ext=gl.getExtension('WEBGL_debug_renderer_info');const result={paperDelta,paperMean,paperChanges,slopeDpr,grazingDelta,maxMicro,meanMicro,changed,backgroundEqual,alphaPreserved,fixed,anchored,waterDelta,bankDelta,cutoutDelta,marginChanges,restored,timberBodies,masonryViolations,materialResults,windows,dpr,dpr1,beforeDispose,afterDispose,dispose:pass.getStats(),gpu:ext?gl.getParameter(ext.UNMASKED_RENDERER_WEBGL):'unknown'};renderer.dispose();return result;
 },threeUrl);
 report.metrics.gpu=gpu;
 check('micro-relief is visible but bounded and zero-mean',gpu.changed>1000&&gpu.maxMicro<=3&&Math.abs(gpu.meanMicro)<.15);
 check('clear paper background and alpha are unchanged',gpu.backgroundEqual&&gpu.alphaPreserved);
 check('paper is deterministic and screen-anchored through camera rotation',gpu.fixed&&gpu.anchored===0);
 check('Xuan surface has balanced one-byte fibre while clear margins stay clean',gpu.paperChanges>100&&gpu.paperDelta<=1&&Math.abs(gpu.paperMean)<.15);
 check('grazing planes stay unfilled away from their silhouette',gpu.grazingDelta<=3);
 check('bank ink stays on the stone side above foam',gpu.bankDelta>40&&gpu.waterDelta<=3);
 check('sloped bank line retains strength at DPR2',gpu.slopeDpr[0]>40&&gpu.slopeDpr[1]>=gpu.slopeDpr[0]*.75);
 check('thin alpha-clipped blades have no black rectangle or heavy ink',gpu.marginChanges===0&&gpu.cutoutDelta<35);
 check('capture fault restores all caller state',gpu.restored);
 check('timber bodies exist but gables/courtyard stay masonry',gpu.timberBodies>0&&gpu.masonryViolations===0);
 check('focus windows never clip to white in day/dusk/night',gpu.windows.every(w=>w.white===0&&w.max<250));
 check('DPR2 and DPR-only resize are correct',gpu.dpr.width===512&&gpu.dpr1.width===256);
 check('dispose releases capture targets and materials',gpu.dispose.disposed&&gpu.dispose.materialCount===0&&gpu.afterDispose<gpu.beforeDispose);
 }finally{await fixtureContext.close();await dev.close();}
 }

 report.metrics.chunks=readdirSync('dist/assets').filter(f=>f.endsWith('.js')&&!f.startsWith('._')).map(file=>({file,bytes:statSync('dist/assets/'+file).size}));
 check('all JS chunks < 500000 B',report.metrics.chunks.every(x=>x.bytes<500000));check('zero console errors',report.consoleErrors.length===0);check('zero page errors',report.pageErrors.length===0);
}finally{writeFileSync(path.join(out,process.argv.includes('--checks-only')?'checks-metrics.json':`${phase}-metrics.json`),JSON.stringify(report,null,2));await browser.close();await server.httpServer?.close();}
