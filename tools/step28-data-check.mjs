import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { createServer } from 'vite';
assert.ok(existsSync('src/world/share.ts'), 'Step 28 requires bounded pure share codec');
const server = await createServer({ logLevel: 'silent', server: { middlewareMode: true }, appType: 'custom' });
let passed = 0;
try {
  const { encodeShareHash, decodeShareHash } = await server.ssrLoadModule('/src/world/share.ts');
  const { createDefaultTown, createShowcaseTown } = await server.ssrLoadModule('/src/world/blueprints.ts');
  const { createBaseWorld } = await server.ssrLoadModule('/src/world/grid.ts');
  const check = (name, fn) => { fn(); passed++; console.log(`PASS ${name}`); };
  const ambience = { timeOfDay: 'night', weather: 'rain', season: 'winter' };
  for (const [name, world] of [['default', createDefaultTown()], ['showcase', createShowcaseTown()], ['empty', createBaseWorld(() => 'water')]]) {
    check(`${name}: lossless grid, optional fields and ambience, clean bounded URL-safe hash`, () => {
      const encoded = encodeShareHash(world, ambience); assert.equal(encoded.ok, true, JSON.stringify(encoded));
      assert.match(encoded.hash, /^#scroll=v1\.[A-Za-z0-9_-]+$/); assert.ok(encoded.hash.length <= 4096);
      const decoded = decodeShareHash(encoded.hash); assert.equal(decoded.ok, true, JSON.stringify(decoded));
      assert.deepEqual(decoded.world, world); assert.deepEqual(decoded.ambience, ambience);
      console.log(`  ${name} hash characters: ${encoded.hash.length}`);
    });
  }
  // Independently constructed binary fixtures: time/weather/season, palette count,
  // terrain/type/field mask, run count, then count + palette index (big endian u16).
  const hash = bytes => '#scroll=v1.' + Buffer.from(bytes).toString('base64url');
  const valid = [0,0,0,0,1,0,0,0,0,1,4,0,0,0];
  check('independent 1024-water fixture accepted', () => assert.equal(decodeShareHash(hash(valid)).world.cells.length, 1024));
  const bad = (name, input, code) => check(name, () => { const r=decodeShareHash(input); assert.equal(r.ok,false); assert.equal(r.error,code); });
  bad('total hash 4097 rejected before base64 decode', '#scroll=v1.'+'A'.repeat(4086), 'HASH_TOO_LONG');
  for (const s of ['=','a+b','a/b','a b','a%20','a\n','a','AB']) bad(`noncanonical base64url ${JSON.stringify(s)}`, '#scroll=v1.'+s, 'INVALID_BASE64URL');
  bad('unsupported version', '#scroll=v9.AAAA', 'INVALID_PREFIX');
  bad('truncated binary', hash([0,0]), 'TRUNCATED');
  bad('unknown atmosphere enum', hash([9,...valid.slice(1)]), 'INVALID_SCHEMA');
  bad('unknown structure style', hash([...valid.slice(0,6),99,...valid.slice(7)]), 'INVALID_SCHEMA');
  bad('unknown field mask', hash([...valid.slice(0,7),128,...valid.slice(8)]), 'INVALID_SCHEMA');
  bad('structure on incompatible water', hash([...valid.slice(0,6),1,...valid.slice(7)]), 'INCOMPATIBLE_TERRAIN');
  bad('RLE bomb rejected before expansion', hash([...valid.slice(0,10),255,255,0,0]), 'RLE_LIMIT');
  bad('RLE underflow rejected', hash([...valid.slice(0,10),3,255,0,0]), 'RLE_LIMIT');
  bad('zero RLE count rejected', hash([...valid.slice(0,10),0,0,0,0]), 'RLE_LIMIT');
  bad('dictionary index out of range', hash([...valid.slice(0,12),0,1]), 'INVALID_SCHEMA');
  bad('trailing binary injection rejected', hash([...valid,60,115,99,114,105,112,116,62]), 'TRAILING_DATA');
  for (const offset of [NaN, Infinity, -Infinity, 3.01, -3.01]) {
    const b=Buffer.alloc(8); b.writeDoubleBE(offset);
    bad(`offset ${offset} rejected`,hash([...valid.slice(0,7),32,...b,...valid.slice(8)]),'INVALID_SCHEMA');
  }
  check('signed fractional offsets and all optional fields survive exactly', () => {
    const base=createBaseWorld(()=> 'stoneBank');
    const cells=[...base.cells]; cells[330]={...cells[330],structure:{type:'house',facing:'W',houseVariant:'shopResidence',pavilionVariant:'hexagon',wallWindow:'octagon',spanCells:2,offsetX:-0.123456789,offsetZ:3}};
    const world={...base,cells}; const e=encodeShareHash(world,ambience); assert.equal(e.ok,true); assert.deepEqual(decodeShareHash(e.hash).world,world);
  });
  for (const key of ['apiKey','__proto__','constructor']) check(`encoder rejects unknown ${key} field`, () => {
    const world=JSON.parse(JSON.stringify(createBaseWorld(()=> 'water'))); Object.defineProperty(world.cells[0].structure,key,{value:'secret',enumerable:true});
    assert.deepEqual(encodeShareHash(world,ambience),{ok:false,error:'INVALID_SCHEMA'});
  });
  check('encoder rejects nonfinite offset without throwing',()=>{
    const base=createBaseWorld(()=> 'stoneBank');const cells=[...base.cells];cells[0]={...cells[0],structure:{type:'house',offsetX:NaN}};
    assert.equal(encodeShareHash({...base,cells},ambience).error,'INVALID_SCHEMA');
  });
  check('malicious JSON injection is never interpreted as world or markup',()=>assert.equal(decodeShareHash('#scroll=v1.'+Buffer.from('{"__proto__":{"polluted":true},"html":"<img src=x onerror=alert(1)>"}').toString('base64url')).ok,false));
  check('random and non-string untrusted inputs never throw',()=>{
    for(const input of [null,undefined,{},[],123,...Array.from({length:250},(_,i)=>hash(Array.from({length:i%48},(_,j)=>(i*31+j*73)%256)))]) assert.doesNotThrow(()=>decodeShareHash(input));
  });
  bad('later RLE segment cannot exceed cumulative 1024', hash([...valid.slice(0,8),0,2,4,0,0,0,0,1,0,0]), 'RLE_LIMIT');
  bad('run table count is bounded before traversal',hash([...valid.slice(0,8),4,1]),'RLE_LIMIT');
  bad('palette allocation count is bounded before traversal',hash([0,0,0,4,1]),'INVALID_SCHEMA');
  bad('unknown optional facing enum',hash([...valid.slice(0,7),1,99,...valid.slice(8)]),'INVALID_SCHEMA');
  bad('multicell tea footprint may not cross the map boundary',hash([0,0,0,0,2,1,0,0,1,2,1,2,0,2,3,255,0,0,0,1,0,1]),'INCOMPATIBLE_TERRAIN');
  check('unknown root/cell/ambience fields and mismatched grid coordinates rejected',()=>{
    const w=createBaseWorld(()=> 'water');
    assert.equal(encodeShareHash({...w,apiKey:'secret'},ambience).error,'INVALID_SCHEMA');
    assert.equal(encodeShareHash(w,{...ambience,token:'secret'}).error,'INVALID_SCHEMA');
    const cells=[...w.cells];cells[0]={...cells[0],html:'<script>'};
    assert.equal(encodeShareHash({...w,cells},ambience).error,'INVALID_SCHEMA');
    cells[0]={...w.cells[0],col:32};assert.equal(encodeShareHash({...w,cells},ambience).error,'INVALID_SCHEMA');
  });
  check('high entropy town fails length cap without emitting oversized hash',()=>{
    const base=createBaseWorld(()=> 'stoneBank');
    const cells=base.cells.map((cell,i)=>({...cell,structure:{type:'house',offsetX:i/1024}}));
    assert.deepEqual(encodeShareHash({...base,cells},ambience),{ok:false,error:'HASH_TOO_LONG'});
  });
  check('signed zero offsets remain lossless between adjacent dictionary entries',()=>{
    const base=createBaseWorld(()=> 'stoneBank');const cells=[...base.cells];
    cells[0]={...cells[0],structure:{type:'house',offsetX:0}};cells[1]={...cells[1],structure:{type:'house',offsetX:-0}};
    const result=decodeShareHash(encodeShareHash({...base,cells},ambience).hash);
    assert.equal(Object.is(result.world.cells[1].structure.offsetX,-0),true);
  });
  console.log(`Step 28: ${passed} security/data checks passed`);
} finally { await server.close(); }
