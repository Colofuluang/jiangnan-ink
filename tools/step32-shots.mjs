/* global window, document, requestAnimationFrame, innerWidth */
import assert from 'node:assert/strict';
import {mkdirSync, writeFileSync, readFileSync, readdirSync, statSync} from 'node:fs';
import path from 'node:path';
import {chromium} from 'playwright';
import {preview, createServer} from 'vite';
const out = path.resolve('.context/step32-shots');
mkdirSync(out, {recursive:true});
const report = {checks:[], shots:[], consoleErrors:[], pageErrors:[], metrics:{}};
const check = (name, condition) => { assert.ok(condition, name); report.checks.push(name); console.log('PASS', name); };
const server = await preview({preview:{host:'127.0.0.1', port:4192, strictPort:true}});
const dev = await createServer({logLevel:'error', server:{host:'127.0.0.1',port:4193,strictPort:true}});
await dev.listen();
const browser = await chromium.launch({executablePath:'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',headless:true,args:['--ignore-gpu-blocklist','--enable-gpu',`--use-angle=${process.platform==='darwin'?'metal':'swiftshader'}`,'--enable-unsafe-swiftshader']});
const base = 'http://127.0.0.1:4192/';
const makePage = async (frozen=true, viewport={width:1440,height:900},dpr=1) => {
  const context = await browser.newContext({viewport,deviceScaleFactor:dpr});
  await context.addInitScript(freeze => {
    window.__STEP32_WRITES__=[];
    for(const method of ['setItem','removeItem','clear']){const original=Storage.prototype[method];Storage.prototype[method]=function(...args){if(this===localStorage)window.__STEP32_WRITES__.push({method,key:args[0]});return original.apply(this,args);};}
    if(freeze){const request=window.requestAnimationFrame.bind(window);window.performance.now=()=>1000;window.__STEP32_FRAME__=0;window.requestAnimationFrame=cb=>request(()=>{window.__STEP32_FRAME__=Math.min(150,window.__STEP32_FRAME__+1);cb(1000+window.__STEP32_FRAME__*16.6666667);});}
  },frozen);
  const page=await context.newPage();
  page.on('pageerror',e=>report.pageErrors.push(String(e)));
  page.on('console',m=>{if(m.type()==='error')report.consoleErrors.push(m.text());});
  return {page,context};
};
const go = async(page,query) => {await page.goto(base+query); await page.waitForFunction(()=>window.__JIANGNAN_READY__===true);};
const capture = (page, enabled) => page.evaluate(enabled=>{
  const d=window.__JIANGNAN_DEBUG__; d.setOutlineEnabled(enabled);
  return {png:document.querySelector('canvas').toDataURL(),stats:d.getOutlineStats(),render:d.getRenderingStats(),writes:window.__STEP32_WRITES__};
},enabled);
const pngFile=(url,file)=>writeFileSync(path.join(out,file),Buffer.from(url.split(',')[1],'base64'));
try {
  if (!process.argv.includes('--gpu-only')) {
  const {page,context}=await makePage();
  await go(page,'?outline=1&cam=overview');
  check('runtime outline switch is available',await page.evaluate(()=>typeof window.__JIANGNAN_DEBUG__.setOutlineEnabled==='function'));
  const legacyWorld=readFileSync('tools/fixtures/v2-default.json','utf8');
  const legacyAlbum=JSON.stringify({version:1,found:{'bridge-willow-stream':{at:'2026-12-08T10:00:00.000Z',anchor:[5,6]}},hints:[]});
  await page.evaluate(({world,album})=>{localStorage.clear();localStorage.setItem('jiangnan-ink:world:v2',world);localStorage.setItem('jiangnan-ink:scenery',album);}, {world:legacyWorld,album:legacyAlbum});
  for (const flag of [0,1]) {
    await go(page,`?outline=${flag}`);
    const isolated=await page.evaluate(()=>({writes:window.__STEP32_WRITES__,storage:{...localStorage},source:window.__JIANGNAN_DEBUG__.getTownStats().source,cols:window.__JIANGNAN_DEBUG__.getWorldSnapshot().cols}));
    check(`outline=${flag} alone blocks legacy world and album migration writes`,isolated.writes.length===0&&isolated.source==='storage'&&isolated.cols===40&&isolated.storage['jiangnan-ink:world:v2']===legacyWorld&&isolated.storage['jiangnan-ink:scenery']===legacyAlbum&&!isolated.storage['jiangnan-ink:world:v3']);
  }
  const oldShare=readFileSync('tools/fixtures/scroll-v1-default.txt','utf8').trim();
  await go(page,'?outline=0'+oldShare);
  check('outline query also works on read-only share links',await page.evaluate(()=>window.__JIANGNAN_DEBUG__.getOutlineStats().enabled===false)&&await page.evaluate(()=>window.__STEP32_WRITES__.length===0));
  await page.evaluate(()=>localStorage.clear());
  for (const spec of [
    {file:'compare-world40-overview.png',query:'cam=overview&time=day&season=spring',full:true},
    {file:'compare-bridge-close.png',query:'cam=bridge&time=day&season=spring'},
    {file:'compare-stage-pagoda-close.png',query:'cam=bridge&time=day&season=spring',camera:[[20,24,16],[29,8,-22],50]},
    {file:'compare-dusk.png',query:'cam=bridge&time=dusk&season=autumn&weather=rain'},
    {file:'compare-night-halos.png',query:'cam=bridge&time=night&season=summer&lanterns=6'},
    {file:'compare-winter-snow.png',query:'cam=bridge&time=day&season=winter'},
  ]) {
    // Separate loads exercise the URL flag itself, with identical frozen simulation/camera state.
    const images=[];
    for(const enabled of [false,true]) {
      await go(page,`?outline=${enabled?1:0}&festival=none&${spec.query}`);
      if(spec.full){const z=await page.evaluate(()=>window.__JIANGNAN_DEBUG__.getOrthoFramingState().zoom); await page.mouse.move(730,450);await page.mouse.wheel(0,Math.log(z)/0.0015); await page.waitForFunction(()=>window.__STEP32_FRAME__===150); // same fixed simulation time in both URL sessions
}
      if(spec.camera)await page.evaluate(([p,t,f])=>window.__JIANGNAN_DEBUG__.setCameraView(p,t,f),spec.camera);
      await page.waitForFunction(()=>window.__STEP32_FRAME__===150);
      const image=await capture(page,enabled); images.push(image);
      check(`${spec.file} outline=${enabled?1:0} has zero localStorage writes`,image.writes.length===0);
      check(`${spec.file} uses ${enabled?'one':'zero'} offscreen pass`,image.stats.offscreenPasses===(enabled?1:0));
      pngFile(image.png,`${spec.file.replace('compare-','').replace('.png','')}-${enabled?'on':'off'}.png`);
    }
    const combined=await page.evaluate(async({urls,label})=>{
      const imgs=await Promise.all(urls.map(src=>new Promise(resolve=>{const i=new window.Image();i.onload=()=>resolve(i);i.src=src;})));
      const canvas=document.createElement('canvas');canvas.width=imgs[0].width*2;canvas.height=imgs[0].height+50;
      const ctx=canvas.getContext('2d');ctx.fillStyle='#f4efe6';ctx.fillRect(0,0,canvas.width,canvas.height);
      ctx.fillStyle='#394b50';ctx.font='20px serif';ctx.fillText(`${label} · outline=0`,20,32);ctx.fillText(`${label} · outline=1`,imgs[0].width+20,32);
      ctx.drawImage(imgs[0],0,50);ctx.drawImage(imgs[1],imgs[0].width,50);
      const a=document.createElement('canvas');a.width=imgs[0].width;a.height=imgs[0].height;const ac=a.getContext('2d');ac.drawImage(imgs[0],0,0);const x=ac.getImageData(0,0,a.width,a.height).data;ac.clearRect(0,0,a.width,a.height);ac.drawImage(imgs[1],0,0);const y=ac.getImageData(0,0,a.width,a.height).data;
      let changed=0,totalDelta=0;for(let i=0;i<x.length;i+=4){const delta=Math.max(Math.abs(x[i]-y[i]),Math.abs(x[i+1]-y[i+1]),Math.abs(x[i+2]-y[i+2]));if(delta>0)changed++;totalDelta+=delta;}
      return {png:canvas.toDataURL(),changedPixels:changed,changedFraction:changed/(a.width*a.height),meanMaxChannelDelta:totalDelta/(a.width*a.height)};
    },{urls:images.map(i=>i.png),label:spec.file.replace('compare-','').replace('.png','')});
    pngFile(combined.png,spec.file);report.shots.push(spec.file);
    report.metrics[spec.file]={...combined,png:undefined,off:images[0].stats,on:images[1].stats};
    check(`${spec.file} draws visible outlines`,combined.changedPixels>100);
  }
  await go(page,'?outline=1&cam=overview&time=day&season=spring&festival=none');
  await page.evaluate(()=>window.__JIANGNAN_DEBUG__.openPostcardWithScene());
  const img=page.locator('.ink-postcard-preview');await img.waitFor();await page.waitForFunction(()=>{const i=document.querySelector('.ink-postcard-preview');return i?.complete&&i.naturalWidth===1600;});
  const postcard=await img.evaluate(async i=>{const blob=await (await window.fetch(i.src)).blob();const src=await new Promise(resolve=>{const reader=new window.FileReader();reader.onload=()=>resolve(reader.result);reader.readAsDataURL(blob);});return {src,width:i.naturalWidth,height:i.naturalHeight};});
  check('postcard is a real 1600 x 1000 PNG',postcard.width===1600&&postcard.height===1000);
  pngFile(postcard.src,'postcard-outlined-1600x1000.png');report.shots.push('postcard-outlined-1600x1000.png');
  await context.close();

  // Unfrozen requestAnimationFrame, same default world and camera for each switch state.
  for(const camera of ['bridge','overview']) {
    const {page,context}=await makePage(false);
    await go(page,`?outline=0&cam=${camera}&time=day&season=spring&festival=none`);
    const results=[];
    for(const enabled of [false,true]) {
      await capture(page,enabled);await page.waitForTimeout(600);
      const times=await page.evaluate(async()=>{const values=[];await new Promise(resolve=>{let last;const step=now=>{if(last!==undefined)values.push(now-last);last=now;if(values.length<180)requestAnimationFrame(step);else resolve();};requestAnimationFrame(step);});return values;});
      const shot=await capture(page,enabled);const sorted=[...times].sort((a,b)=>a-b);const mean=times.reduce((a,b)=>a+b)/times.length;
      results.push({enabled,samples:times.length,meanFrameMs:mean,medianFrameMs:sorted[90],p95FrameMs:sorted[171],fps:1000/mean,drawCalls:shot.stats.drawCalls,captureCalls:shot.stats.captureCalls,staticBakes:shot.render.staticBakes});
    }
    report.metrics[camera]=results;
    check(`${camera} runtime disable returns to zero offscreen work`,(await capture(page,false)).stats.offscreenPasses===0);
    await context.close();
  }
  const {page:mobile,context:mobileContext}=await makePage(true,{width:390,height:844},2);
  await go(mobile,'?outline=1&cam=overview&festival=none');
  const beforeResize=await capture(mobile,true);
  check('DPR2 capture uses physical pixels',beforeResize.stats.width===780&&beforeResize.stats.height===1688);
  await mobile.setViewportSize({width:844,height:390});const resized=await capture(mobile,true);
  check('resize rebuilds capture dimensions',resized.stats.width===1688&&resized.stats.height===780);
  check('mobile has no horizontal overflow',await mobile.evaluate(()=>document.documentElement.scrollWidth===innerWidth));
  const cdp=await mobileContext.newCDPSession(mobile);
  await cdp.send('Emulation.setDeviceMetricsOverride',{width:844,height:390,deviceScaleFactor:1,mobile:false});
  await mobile.waitForFunction(()=>window.__JIANGNAN_DEBUG__.getOutlineStats().width===844);
  check('DPR-only change rebuilds capture at DPR1',(await capture(mobile,true)).stats.height===390);
  await cdp.detach();await mobileContext.close();
  }
  // Small real-WebGL fixtures pin color, cutouts, instances and renderer restoration.
  const fixtureContext=await browser.newContext();const fixture=await fixtureContext.newPage();
  await fixture.route('**/outline-fixture',route=>route.fulfill({contentType:'text/html',body:'<!doctype html><canvas></canvas>'}));
  await fixture.goto('http://127.0.0.1:4193/outline-fixture');
  const transformed=await (await fetch('http://127.0.0.1:4193/src/scene/inkOutline.ts')).text();
  const threeUrl=transformed.match(/from ["']([^"']*three[^"']*)["']/)[1];
  const gpu=await fixture.evaluate(async threeUrl=>{
    const THREE=await import(threeUrl);const {createInkOutline}=await import('/src/scene/inkOutline.ts');
    const renderer=new THREE.WebGLRenderer({antialias:false});renderer.setSize(256,256);renderer.outputColorSpace=THREE.SRGBColorSpace;
    document.body.appendChild(renderer.domElement);const scene=new THREE.Scene();scene.background=new THREE.Color('#f4efe6');
    const pass=createInkOutline(renderer,false);const gl=renderer.getContext();
    const pixels=()=>{const data=new Uint8Array(256*256*4);gl.readPixels(0,0,256,256,gl.RGBA,gl.UNSIGNED_BYTE,data);return data;};
    const camera=new THREE.OrthographicCamera(-3,3,3,-3,0.1,100);camera.position.z=8;camera.lookAt(0,0,0);camera.updateMatrixWorld();
    const mat=new THREE.MeshBasicMaterial({color:'#b6c8bc'});const geo=new THREE.BoxGeometry(0.95,1.5,1);
    const instances=new THREE.InstancedMesh(geo,mat,2);const matrix=new THREE.Matrix4();
    matrix.compose(new THREE.Vector3(-1,0,0),new THREE.Quaternion().setFromEuler(new THREE.Euler(0.2,0.3,0)),new THREE.Vector3(1,1,1));instances.setMatrixAt(0,matrix);
    matrix.setPosition(1,0,0);instances.setMatrixAt(1,matrix);scene.add(instances);
    const occluder=new THREE.Mesh(geo,mat);occluder.position.set(0,2.4,0);occluder.userData.inkOutlineOccluder=true;scene.add(occluder);
    pass.render(scene,camera);const off=pixels();pass.setEnabled(true);pass.render(scene,camera);const on=pixels();
    let left=0,right=0;for(let y=70;y<185;y++)for(let x=25;x<230;x++){const i=(y*256+x)*4;if(off[i]!==on[i]||off[i+1]!==on[i+1]||off[i+2]!==on[i+2]){if(x<128)left++;else right++;}}
    const paperEqual=off.slice(0,4).every((v,i)=>v===on[i]);const faceIndex=(128*256+85)*4;
    const faceEqual=off.slice(faceIndex,faceIndex+4).every((v,i)=>v===on[faceIndex+i]);
    const ext=gl.getExtension('WEBGL_debug_renderer_info');const gpuName=ext?gl.getParameter(ext.UNMASKED_RENDERER_WEBGL):'unknown';
    // Cutout plane: the entire transparent rectangular margin must remain untouched.
    scene.remove(instances,occluder);const rgba=new Uint8Array(16*16*4);for(let y=0;y<16;y++)for(let x=0;x<16;x++){const i=(y*16+x)*4;rgba[i]=120;rgba[i+1]=170;rgba[i+2]=130;rgba[i+3]=Math.hypot(x-7.5,y-7.5)<4?255:0;}
    const tex=new THREE.DataTexture(rgba,16,16);tex.needsUpdate=true;const cutMat=new THREE.MeshBasicMaterial({map:tex,alphaTest:0.5,side:THREE.DoubleSide});
    const planeGeo=new THREE.PlaneGeometry(4,4);const cutout=new THREE.Mesh(planeGeo,cutMat);scene.add(cutout);
    pass.setEnabled(false);pass.render(scene,camera);const cutOff=pixels();pass.setEnabled(true);pass.render(scene,camera);const cutOn=pixels();
    let marginChanges=0,leafChanges=0;for(let y=45;y<211;y++)for(let x=45;x<211;x++){const i=(y*256+x)*4;const change=cutOff[i]!==cutOn[i]||cutOff[i+1]!==cutOn[i+1]||cutOff[i+2]!==cutOn[i+2];if(change){if(x<85||x>171||y<85||y>171)marginChanges++;else leafChanges++;}}
    // Explicit exemptions and legacy edges should produce zero capture geometry.
    cutout.userData.inkOutlineExclude=true;pass.render(scene,camera);const excludedCalls=pass.getStats().captureCalls;delete cutout.userData.inkOutlineExclude;
    const perspective=new THREE.PerspectiveCamera(40,1,0.1,100);perspective.position.z=8;perspective.lookAt(0,0,0);perspective.updateMatrixWorld();
    pass.setEnabled(false);pass.render(scene,perspective);const pOff=pixels();pass.setEnabled(true);pass.render(scene,perspective);const pOn=pixels();let perspectiveChanges=0;for(let i=0;i<pOff.length;i+=4)if(pOff[i]!==pOn[i])perspectiveChanges++;
    const legacy=new THREE.LineSegments(new THREE.EdgesGeometry(planeGeo),new THREE.LineBasicMaterial());legacy.userData.inkLegacyEdge=true;scene.add(legacy);
    renderer.setViewport(8,12,240,232);renderer.setScissor(9,13,238,230);renderer.setScissorTest(true);
    const saved= {viewport:renderer.getViewport(new THREE.Vector4()).toArray(),scissor:renderer.getScissor(new THREE.Vector4()).toArray(),scissorTest:renderer.getScissorTest(),target:renderer.getRenderTarget(),autoClear:renderer.autoClear,autoReset:renderer.info.autoReset,color:renderer.getClearColor(new THREE.Color()).getHex(),alpha:renderer.getClearAlpha()};
    cutout.onBeforeRender=()=>{if(cutout.material.uniforms?.uMask)throw new Error('capture fault');};let fault=false;try{pass.render(scene,camera);}catch(e){fault=e.message==='capture fault';}
    const restored=JSON.stringify(renderer.getViewport(new THREE.Vector4()).toArray())===JSON.stringify(saved.viewport)&&JSON.stringify(renderer.getScissor(new THREE.Vector4()).toArray())===JSON.stringify(saved.scissor)&&renderer.getScissorTest()===saved.scissorTest&&fault&&cutout.material===cutMat&&legacy.visible&&renderer.getRenderTarget()===saved.target&&renderer.autoClear===saved.autoClear&&renderer.info.autoReset===saved.autoReset&&renderer.getClearColor(new THREE.Color()).getHex()===saved.color&&renderer.getClearAlpha()===saved.alpha;
    cutout.onBeforeRender=()=>{};pass.setEnabled(false);pass.render(scene,camera);const disabled=pass.getStats();
    const beforeDispose=renderer.info.memory.textures;pass.dispose();renderer.render(new THREE.Scene(),camera);const afterDispose=renderer.info.memory.textures;
    const result={paper:Array.from(on.slice(0,4)),paperEqual,faceEqual,left,right,marginChanges,leafChanges,perspectiveChanges,excludedCalls,restored,disabled,beforeDispose,afterDispose,dispose:pass.getStats(),gpu:gpuName};
    geo.dispose();mat.dispose();planeGeo.dispose();cutMat.dispose();tex.dispose();legacy.geometry.dispose();legacy.material.dispose();renderer.dispose();return result;
  },threeUrl);
  report.metrics.gpuFixture=gpu;
  check('paper #f4efe6 remains byte-identical',gpu.paperEqual&&JSON.stringify(gpu.paper.slice(0,3))==='[244,239,230]');
  check('flat face colors remain byte-identical',gpu.faceEqual);
  check('shared-material occluder does not disable instance outlines',gpu.left>20&&gpu.right>20);
  check('alphaTest cutout has no rectangular outline',gpu.marginChanges===0&&gpu.leafChanges>20);
  check('perspective camera receives linearized depth outlines',gpu.perspectiveChanges>20);
  check('explicitly excluded meshes never enter capture',gpu.excludedCalls===0);
  check('capture exceptions restore renderer, materials and visibility',gpu.restored);
  check('disabled path does no offscreen passes',gpu.disabled.offscreenPasses===0&&gpu.disabled.captureCalls===0);
  check('dispose releases all capture textures and materials',gpu.dispose.disposed&&gpu.dispose.materialCount===0&&gpu.afterDispose<gpu.beforeDispose);
  await fixtureContext.close();
  report.metrics.chunks=readdirSync('dist/assets').filter(f=>f.endsWith('.js')&&!f.startsWith('._')).map(file=>({file,bytes:statSync('dist/assets/'+file).size}));
  check('all JS chunks below 500000 B',report.metrics.chunks.every(c=>c.bytes<500000));
  check('zero browser console errors',report.consoleErrors.length===0);
  check('zero browser page errors',report.pageErrors.length===0);
  console.log(JSON.stringify(report.metrics,null,2));
} finally {
  writeFileSync(path.join(out,'metrics.json'),JSON.stringify(report,null,2));
  await browser.close();await server.httpServer?.close();await dev.close();
}
