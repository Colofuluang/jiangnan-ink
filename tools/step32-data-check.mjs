import assert from 'node:assert/strict';
import { createServer } from 'vite';
import {readFileSync} from 'node:fs';
const server = await createServer({logLevel:'silent', server:{middlewareMode:true}, appType:'custom'});
let checks = 0;
const check = (name, test) => { test(); checks++; console.log('PASS', name); };
try {
  const {isWorldPersistAllowed, loadSavedWorld} = await server.ssrLoadModule('/src/world/storage.ts');
  for (const value of ['0', '1', '', 'invalid']) {
    check(`outline=${value} is an isolated session`, () => assert.equal(isWorldPersistAllowed(`?outline=${value}`, ''), false));
  }
  check('normal sessions retain persistence', () => assert.equal(isWorldPersistAllowed('', ''), true));
  let writes = 0;
  const oldWorld = readFileSync('tools/fixtures/v2-default.json', 'utf8');
  const storage = {getItem: key => key === 'jiangnan-ink:world:v2' ? oldWorld : null, setItem: () => { writes++; }, removeItem: () => { writes++; }};
  globalThis.window = {localStorage: storage};
  const loaded = loadSavedWorld(false);
  assert.equal(loaded.world.cols, 40);
  assert.equal(loaded.source, 'storage');
  delete globalThis.window;
  check('isolated initial load performs no storage writes', () => assert.equal(writes, 0));
  const {outlineScale} = await server.ssrLoadModule('/src/scene/inkOutline.ts');
  check('wide world smoothly reduces width and opacity', () => {
    const near = outlineScale(0.02), far = outlineScale(0.5);
    assert.ok(near.width > far.width && near.opacity > far.opacity);
    assert.ok(far.width > 0 && far.opacity > 0);
    assert.ok(Math.abs(outlineScale(0.1001).opacity - outlineScale(0.1).opacity) < 0.001);
  });
  console.log(`Step 32: ${checks} data checks passed`);
} finally { await server.close(); }
