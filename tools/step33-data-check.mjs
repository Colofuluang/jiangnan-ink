import assert from 'node:assert/strict';
import {createServer} from 'vite';
const server=await createServer({logLevel:'silent',server:{middlewareMode:true},appType:'custom'});
let checks=0;
const check=(name,test)=>{test();checks++;console.log('PASS',name);};
try {
 const {outlineScale}=await server.ssrLoadModule('/src/scene/inkOutline.ts');
 check('midrange keeps confident outer width and opacity',()=>{for(const mpp of [0.02,0.10,0.15]){const s=outlineScale(mpp);assert.ok(s.width>=1.1&&s.width<=1.5);assert.ok(s.opacity>=0.62&&s.opacity<=0.80);}});
 check('only full-platform far view anneals smoothly',()=>{const a=outlineScale(0.18),b=outlineScale(0.38),c=outlineScale(0.6);assert.ok(a.opacity>b.opacity&&b.opacity>=c.opacity&&c.opacity>0);assert.ok(Math.abs(outlineScale(0.3001).opacity-outlineScale(0.30).opacity)<0.002);});
 const p=await server.ssrLoadModule('/src/style/palette.ts');
 check('masonry palette never contains dark timber',()=>{assert.equal(p.WHITE_WALL_VARIANTS.length,8);for(const hex of p.WHITE_WALL_VARIANTS){const n=parseInt(hex.slice(1),16);assert.ok(((n>>16)&255)>100);}});
 check('all time/weather/focus window combinations are bounded',()=>{for(const time of ['day','dusk','night'])for(const weather of ['clear','rain'])for(const boost of [-1,0,0.5,1,5]){const v=p.windowGlowIntensity(time,weather,boost);assert.ok(Number.isFinite(v)&&v>=0&&v<=0.95);if(time==='day')assert.ok(v<=0.22);}});
 check('rain interiors warm gently; night remains brighter',()=>{assert.ok(p.windowGlowIntensity('day','rain',0)>p.windowGlowIntensity('day','clear',0));assert.ok(p.windowGlowIntensity('night','clear',0)>p.windowGlowIntensity('dusk','clear',1));});
 const {isWorldPersistAllowed}=await server.ssrLoadModule('/src/world/storage.ts');
 check('outline and weather/season diagnostics cannot persist',()=>{for(const q of ['?outline=0','?outline=1','?season=winter','?weather=rain'])assert.equal(isWorldPersistAllowed(q,''),false);});
 console.log(`Step 33: ${checks} data checks passed`);
} finally {await server.close();}
