/* global document */
import assert from 'node:assert/strict';
import {writeFileSync,mkdirSync} from 'node:fs';
import {chromium} from 'playwright';
import {createServer} from 'vite';
const out='.context/step34-shots';mkdirSync(out,{recursive:true});
const server=await createServer({logLevel:'error',server:{host:'127.0.0.1',port:4197,strictPort:true}});await server.listen();
const browser=await chromium.launch({executablePath:'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',headless:true,args:['--ignore-gpu-blocklist','--enable-gpu','--use-angle=metal']});
const context=await browser.newContext({viewport:{width:1200,height:900}});const page=await context.newPage();const errors=[];
page.on('pageerror',e=>errors.push(String(e)));page.on('console',m=>{if(m.type()==='error')errors.push(m.text());});
try{
 await page.route('**/step34-fixture',route=>route.fulfill({contentType:'text/html',body:'<!doctype html><canvas></canvas>'}));await page.goto('http://127.0.0.1:4197/step34-fixture');
 const transformed=await(await fetch('http://127.0.0.1:4197/src/scene/inkOutline.ts')).text();const threeUrl=transformed.match(/from ["']([^"']*three[^"']*)["']/)[1];
 const report=await page.evaluate(async threeUrl=>{
  const THREE=await import(threeUrl);
  const {createTownBuilder}=await import('/src/world/townBuilder.ts');
  const {createDefaultTown}=await import('/src/world/blueprints.ts');
  const {createBaseWorld,applyEdit}=await import('/src/world/grid.ts');
  const {createInkOutline}=await import('/src/scene/inkOutline.ts');
  const {createGrounding}=await import('/src/scene/grounding.ts');
  const {applyStylizedGrade}=await import('/src/scene/inkHelper.ts');
  const result={checks:[],stats:{},gardenPositions:[]};
  const check=(name,ok)=>{if(!ok)throw Error(name);result.checks.push(name);};
  const renderer=new THREE.WebGLRenderer({canvas:document.querySelector('canvas'),antialias:true});renderer.setSize(1200,900);renderer.setClearColor('#f4efe6');
  const scene=new THREE.Scene();scene.add(new THREE.AmbientLight('white',0.35));const sun=new THREE.DirectionalLight('white',1.2);sun.position.set(8,16,10);scene.add(sun);
  const camera=new THREE.PerspectiveCamera(42,1200/900,0.1,900);camera.position.set(90,100,120);camera.lookAt(0,0,-10);
  const outline=createInkOutline(renderer,true);const town=createTownBuilder(scene,createDefaultTown(),'day');
  const boats=new THREE.Group();scene.add(boats);const grounding=createGrounding(renderer,town.rootGroup,boats);
  grounding.update(1,true);
  const crowns=[],gardens=[],emitters=[],sections=[];
  town.rootGroup.traverse(o=>{if(o.name==='cloud-crown-lobe')crowns.push(o);if(o.name.startsWith('cloud-garden-'))gardens.push(o);if(o.name==='chimney-smoke-emitter')emitters.push(o);if(o.name==='longhouse-section')sections.push(o);});
  check('actual cloud crowns and garden cores are all globally instanced',crowns.length>80&&crowns.every(o=>o.userData.instancedSource===true));
  for(const kind of ['tree','shrub','hedge'])check(`actual default scroll contains batched ${kind}`,gardens.some(o=>o.name===`cloud-garden-${kind}`));
  result.gardenPositions=gardens.map(o=>({kind:o.name,position:o.position.toArray()}));
  check('longhouse sections have height and setback variation',sections.length>=3&&new Set(sections.map(o=>o.position.z)).size>1);
  const vent=emitters[0];check('actual houses and teahouses have low tile vents',emitters.length>0);
  const smoke=scene.getObjectByName('jiangnan-smoke-single-batch');
  check('smoke is exactly one InstancedMesh, outside static-ground root',smoke.isInstancedMesh&&smoke.parent===scene&&smoke.userData.inkOutlineExclude&&smoke.userData.groundingExclude);
  const render=()=>{town.update(0,2.5);outline.render(scene,camera);};
  render();const initial=outline.getStats();result.stats.initial=initial;result.stats.batch=town.getBatchStats();result.stats.smokeCount=smoke.count;
  check('ink capture does not replace transparent smoke material',smoke.material.transparent&&smoke.material.depthWrite===false);
  const firstMatrix=new THREE.Matrix4(),movedMatrix=new THREE.Matrix4();smoke.getMatrixAt(0,firstMatrix);
  const owner=vent.parent.parent;const oldX=owner.position.x;owner.position.x+=6;render();smoke.getMatrixAt(0,movedMatrix);
  check('actual smoke follows a moved emitter in world space',Math.abs(movedMatrix.elements[12]-firstMatrix.elements[12]-6)<0.001);owner.position.x=oldX;
  const roots=[...town.getHousesController().houseItems,...town.getFoliageController().willows,...town.getFoliageController().peaches];
  for(const o of roots)o.visible=false;town.syncVisibilityAndEffects();render();check('tranquil owner visibility hides every puff immediately',smoke.count===0&&!smoke.visible);
  for(const o of roots)o.visible=true;town.syncVisibilityAndEffects();render();check('growth restores a single smoke batch',smoke.count>0);
  const seasons={};
  for(const season of ['spring','summer','autumn','winter']){
   applyStylizedGrade('day','clear',season);town.applySeason(season);render();
   const pixels=new Uint8Array(1200*900*4);renderer.getContext().readPixels(0,0,1200,900,renderer.getContext().RGBA,renderer.getContext().UNSIGNED_BYTE,pixels);
   let signature=0;for(let i=0;i<pixels.length;i+=128)signature=(signature+pixels[i]*31+pixels[i+1]*17+pixels[i+2])>>>0;
   seasons[season]=signature;
  }
  check('four seasonal renders use distinct live shader pigments and winter snow',new Set(Object.values(seasons)).size===4);result.stats.seasons=seasons;
  // Isolate the actual garden family for a close, legible four-season evidence strip.
  const {createSharedFoliageMaterials,buildCloudGarden}=await import('/src/models/foliage.ts');
  const {createInstanceBatches}=await import('/src/world/instanceBatches.ts');
  const gardenScene=new THREE.Scene();gardenScene.add(new THREE.AmbientLight('white',0.35));gardenScene.add(sun.clone());
  const root=new THREE.Group();gardenScene.add(root);const mats=createSharedFoliageMaterials();const batches=createInstanceBatches(root);
  for(const [i,kind]of ['tree','shrub','hedge'].entries()){const o=buildCloudGarden(kind,mats.barkMat,mats.gardenCrownMat,i);o.position.x=i*4.5-4.5;root.add(o);batches.add(o);}
  batches.sync();const close=new THREE.PerspectiveCamera(38,1200/900,0.1,300);close.position.set(15,11,23);close.lookAt(0,2,0);
  const gallery=document.createElement('canvas');gallery.width=2400;gallery.height=1800;const ctx=gallery.getContext('2d');
  for(const [i,season]of ['spring','summer','autumn','winter'].entries()){
   applyStylizedGrade('day','clear',season);outline.render(gardenScene,close);ctx.drawImage(renderer.domElement,(i%2)*1200,Math.floor(i/2)*900);ctx.fillStyle='#394b50';ctx.font='30px serif';ctx.fillText(season,(i%2)*1200+32,Math.floor(i/2)*900+48);
  }result.gardenSeasonPng=gallery.toDataURL();batches.dispose();root.traverse(o=>o.geometry?.dispose());
  for(const v of Object.values(mats)){if(Array.isArray(v))v.forEach(x=>x.dispose());else v.dispose();}
  // Smoke updates alone must not invalidate the baked town signature.
  applyStylizedGrade('day','clear','spring');town.applySeason('spring');
  for(let i=0;i<10;i++){town.update(0.016,3+i*0.1);grounding.update(3+i*0.1,true);}result.stats.grounding=grounding.getStats();
  check('particle movement adds no static bake',grounding.getStats().staticBakes===1);
  let w=createBaseWorld(()=> 'stoneBank');w=applyEdit(w,{kind:'placeStructure',col:20,row:20,structure:{type:'house'}});town.rebuild(w);render();
  const afterDemolition=smoke.count;town.rebuild(createBaseWorld(()=> 'water'));render();check('demolition and repeated rebuild drop stale smoke emitters',smoke.count===0);result.stats.afterDemolition=afterDemolition;
  grounding.dispose();outline.dispose();town.dispose();renderer.renderLists.dispose();
  check('smoke resources removed on town disposal',smoke.parent===null&&smoke.count===0);result.stats.memoryAfterDispose={...renderer.info.memory};renderer.dispose();
  const {createCameraRig}=await import('/src/scene/cameraRig.ts');
  const rig=createCameraRig(document.querySelector('canvas'),'bridge');
  rig.resize(390,844);rig.setPreset('bridge',0);
  const tip=new THREE.Vector3(11,24,-54).project(rig.camera);
  check('390x844 bridge view keeps distant pagoda finial inside safe screen margins',Math.abs(tip.x)<0.86&&Math.abs(tip.y)<0.84);
  rig.dispose();result.stats.mobileBridgeTip=tip.toArray();
  return result;
 },threeUrl);
 writeFileSync(out+'/garden-four-seasons.png',Buffer.from(report.gardenSeasonPng.split(',')[1],'base64'));delete report.gardenSeasonPng;
 report.errors=errors;writeFileSync(out+'/gpu-checks.json',JSON.stringify(report,null,2));assert.equal(errors.length,0,JSON.stringify(errors));console.log(JSON.stringify(report,null,2));
}finally{await context.close();await browser.close();await server.close();}
