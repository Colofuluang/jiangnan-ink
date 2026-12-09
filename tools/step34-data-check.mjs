import assert from 'node:assert/strict';
import {createServer} from 'vite';
import {mkdirSync,writeFileSync} from 'node:fs';
const server=await createServer({logLevel:'silent',server:{middlewareMode:true},appType:'custom'});
const report={checks:[],failures:[],worlds:{},hashes:{}};
const check=(name,fn)=>{try{fn();report.checks.push(name);console.log('PASS',name);}catch(e){report.failures.push({name,message:e.message});console.error('FAIL',name,e.message);}};
try{
 const grid=await server.ssrLoadModule('/src/world/grid.ts');
 const {createDefaultTown,createEmptyTown}=await server.ssrLoadModule('/src/world/blueprints.ts');
 const {generateJiangnanTown}=await server.ssrLoadModule('/src/world/generator.ts');
 const {resolveJiangnanTown}=await server.ssrLoadModule('/src/world/resolver.ts');
 const {validateWorldPayload}=await server.ssrLoadModule('/src/world/storage.ts');
 const {encodeShareHash,decodeShareHash}=await server.ssrLoadModule('/src/world/share.ts');
 const {detectScenes}=await server.ssrLoadModule('/src/scenery/detect.ts');
 const ambience={timeOfDay:'day',weather:'clear',season:'spring'};
 let garden=createEmptyTown();
 for(const[col,row,type]of [[17,19,'willow'],[17,22,'peach'],[16,22,'courtyardWall']])garden=grid.applyEdit(garden,{kind:'placeStructure',col,row,structure:{type,facing:'S'}});
 const gardenShare=encodeShareHash(garden,ambience);assert.equal(gardenShare.ok,true);report.hashes.garden=gardenShare.hash;
 const THREE=await import('three');
 const {createChimneySmoke}=await server.ssrLoadModule('/src/life/chimneySmoke.ts');
 check('smoke follows rotated/moved vents, disappears with its owner and releases all resources',()=>{
  const scene=new THREE.Scene(),house=new THREE.Group(),vent=new THREE.Object3D();vent.name='chimney-smoke-emitter';house.add(vent);scene.add(house);
  const smoke=createChimneySmoke(scene);smoke.setEmitters(house);smoke.update(2);
  assert.equal(smoke.getStats().emitters,1);assert.equal(smoke.getStats().particles,6);assert.equal(smoke.mesh.userData.inkOutlineExclude,true);assert.equal(smoke.mesh.userData.groundingExclude,true);
  const a=new THREE.Matrix4(),b=new THREE.Matrix4();smoke.mesh.getMatrixAt(0,a);house.position.x=12;smoke.update(2);smoke.mesh.getMatrixAt(0,b);assert.ok(Math.abs(b.elements[12]-a.elements[12]-12)<1e-4);
  house.visible=false;smoke.update(2);assert.equal(smoke.getStats().batches,0);house.visible=true;smoke.update(2);assert.equal(smoke.getStats().batches,1);
  smoke.setEmitters(new THREE.Group());assert.equal(smoke.getStats().particles,0);
  let released=0;for(const resource of [smoke.mesh.geometry,smoke.mesh.material,smoke.mesh])resource.addEventListener('dispose',()=>released++);
  smoke.dispose();smoke.dispose();assert.equal(released,3);assert.equal(smoke.getStats().disposed,true);assert.equal(smoke.getStats().emitters,0);assert.equal(smoke.mesh.parent,null);
 });
 const {createInstanceBatches}=await server.ssrLoadModule('/src/world/instanceBatches.ts');
 check('repeated gable prisms batch instead of multiplying per longhouse section',()=>{
  const root=new THREE.Group(),owner=new THREE.Group();root.add(owner);const mat=new THREE.MeshStandardMaterial();
  for(let i=0;i<4;i++){
   const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute([0,0,0,1,0,0,0,1,0],3));g.computeVertexNormals();g.userData.jiangnanGableSize=[1,1,1];
   const m=new THREE.Mesh(g,mat);m.position.x=i;owner.add(m);
  }
  const batches=createInstanceBatches(root);batches.add(owner);batches.sync();assert.equal(batches.getStats().instances,4);assert.equal(batches.getStats().batches,1);batches.dispose();mat.dispose();
 });
 check('four-cell longhouse retains ownership but exposes four render sections',()=>{
  let w=grid.createBaseWorld(()=> 'stoneBank');for(let col=12;col<16;col++)w=grid.applyEdit(w,{kind:'placeStructure',col,row:12,structure:{type:'house',facing:'S',houseVariant:'balcony2F'}});
  const h=resolveJiangnanTown(w).houses[0];assert.equal(h.mergedCount,4);assert.equal(h.cells.length,4);assert.equal(h.spec.sectionCount,4);
 });
 const worlds=[['default',createDefaultTown()],...['crossCanal','ringLakePagoda','windingTeaGarden'].map(id=>[id,generateJiangnanTown(id,'jiangnan-v3').world])];
 for(const [name,world] of worlds){
  const encoded=encodeShareHash(world,ambience);const r=resolveJiangnanTown(world);
  if(encoded.ok)report.hashes[name]=encoded.hash;
  const hits=new Set();for(const timeOfDay of ['day','dusk','night'])for(const weather of ['clear','rain'])for(const h of detectScenes(world,{timeOfDay,weather}))hits.add(h.sceneId);
  let singleCellWaterPassages=0;const c=(x,z)=>world.cells[z*40+x];
  for(let z=7;z<32;z++)for(let x=7;x<32;x++)if(c(x,z).terrain==='water'&&((c(x-1,z).terrain==='stoneBank'&&c(x+1,z).terrain==='stoneBank')||(c(x,z-1).terrain==='stoneBank'&&c(x,z+1).terrain==='stoneBank')))singleCellWaterPassages++;
  const remaining=new Set(world.cells.filter(c=>c.terrain==='stoneBank').map(c=>c.row*40+c.col));const components=[];
  while(remaining.size){const first=remaining.values().next().value;remaining.delete(first);const queue=[first];for(let i=0;i<queue.length;i++){const n=queue[i];for(const p of [n-40,n+40,...(n%40>0?[n-1]:[]),...(n%40<39?[n+1]:[])])if(remaining.delete(p))queue.push(p);}components.push(queue.length);}
  components.sort((a,b)=>b-a);
  report.worlds[name]={hashChars:encoded.ok?encoded.hash.length:encoded.error,sceneIds:[...hits],singleCellWaterPassages,landComponents:components,structures:world.cells.filter(c=>c.structure.type!=='none').length};
  check(`${name} schema, compact share and scene detection`,()=>{assert.ok(validateWorldPayload(world));assert.equal(encoded.ok,true);assert.ok(encoded.hash.length<4096);assert.equal(decodeShareHash(encoded.hash).ok,true);assert.ok(hits.size>=4);});
  check(`${name} winding narrow-water passages and coherent peninsula banks`,()=>{assert.ok(singleCellWaterPassages>=4,`${singleCellWaterPassages} single-cell passages`);assert.ok(components.length<=2,`${components.length} disconnected stone-bank islands`);});
  check(`${name} bridges, deep-water dock and warm shore lanterns`,()=>{assert.ok(r.bridges.length);assert.ok(r.bridgeGarden.some(p=>p.kind==='dock'&&p.dockLength>8),'outer harbour needs a long timber pier');assert.ok(world.cells.filter(c=>c.structure.type==='stoneLantern').length>=10);});
 }
 check('default bridge, hero residence and seven-tier pagoda golden axis preserved',()=>{const r=resolveJiangnanTown(worlds[0][1]);assert.ok(r.bridges.some(b=>b.x===0&&b.z===0));assert.ok(r.pagodas.some(p=>p.x===11&&p.z===-54));assert.ok(r.houses.some(h=>Math.abs(h.spec.x+14.5)<1e-8&&Math.abs(h.spec.z-13.6)<1e-8));});
 mkdirSync('.context/step34-shots',{recursive:true});writeFileSync('.context/step34-shots/data-checks.json',JSON.stringify(report,null,2));
 console.log(JSON.stringify(report.worlds,null,2));assert.equal(report.failures.length,0,JSON.stringify(report.failures));
}finally{await server.close();}
