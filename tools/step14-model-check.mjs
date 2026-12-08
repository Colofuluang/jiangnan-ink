import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { createServer } from 'vite';
const server = await createServer({ server: { host: 'localhost', port: 4193, strictPort: true }, logLevel: 'error' });
await server.listen();
let browser;
try {
  browser = await chromium.launch({ headless: true, executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', args: ['--use-angle=metal', '--ignore-gpu-blocklist'] });
  const page = await browser.newPage();
  await page.goto('http://localhost:4193/?town=empty');
  const result = await page.evaluate(async () => {
    const THREE = await import('/node_modules/three/build/three.module.js');
    const { buildJiangnanHouse, createSharedHouseMaterials } = await import('/src/models/houses.ts');
    const { createShowcaseTown } = await import('/src/world/blueprints.ts');
    const { resolveJiangnanTown } = await import('/src/world/resolver.ts');
    const resolved = resolveJiangnanTown(createShowcaseTown());
    const mats = createSharedHouseMaterials();
    const houses = resolved.houses.map(h => buildJiangnanHouse(h.spec, mats, h.cells[0]));
    const balcony = houses.find(h => h.userData.houseVariant === 'balcony2F');
    if (!balcony?.getObjectByName('projecting-timber-balcony')) return { error: 'two-story house needs a projecting timber balcony' };
    const { buildJiangnanBuilding } = await import('/src/models/jiangnanBuildings.ts');
    const buildings = resolved.buildings.map(b => buildJiangnanBuilding(b, mats, { col: b.col - 7, row: b.row - 7 }));
    const corridor = buildings.find(b => b.name === 'watersideCorridor');
    corridor.position.set(0, 0, 0); corridor.rotation.set(0, 0, 0); corridor.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(corridor);
    const roof = corridor.getObjectByName('barrel-vault-roof').geometry;
    const pos = roof.attributes.position;
    let minY = Infinity, maxY = -Infinity;
    for (let i = 0; i < pos.count; i++) { minY = Math.min(minY, pos.getY(i)); maxY = Math.max(maxY, pos.getY(i)); }
    const supportGaps = [];
    for (const building of buildings.filter(b => b.name === 'pavilion' || b.name === 'watersideCorridor' || b.name === 'operaStage')) {
      building.position.set(0, 0, 0); building.rotation.set(0, 0, 0); building.updateMatrixWorld(true);
      const roofs = []; building.traverse(o => { if (o.name === 'pyramidal-tile-roof' || o.name === 'barrel-vault-roof' || o.name === 'hip-skirt') roofs.push(o); });
      building.traverse(o => {
        if (o.name !== 'pavilion-column' && o.name !== 'corridor-column' && o.name !== 'stage-column') return;
        const bounds = new THREE.Box3().setFromObject(o), center = bounds.getCenter(new THREE.Vector3());
        const ray = new THREE.Raycaster(new THREE.Vector3(center.x, 10, center.z), new THREE.Vector3(0, -1, 0));
        const hit = ray.intersectObjects(roofs, false)[0];
        supportGaps.push(hit ? hit.point.y - bounds.max.y : 99);
      });
    }
    const island = buildJiangnanBuilding({ ...resolved.buildings.find(b => b.structure.type === 'pavilion'), x: 0, z: 0, y: 1.6, isletFoundation: true }, mats, { col: 0, row: 0 });
    island.updateMatrixWorld(true);
    const foundation = island.getObjectByName('islet-local-foundation');
    const foundationBounds = foundation ? new THREE.Box3().setFromObject(foundation) : null;
    const stage = buildings.find(b => b.name === 'operaStage');
    const stageRoofs = []; stage.traverse(o => { if (o.name === 'hip-skirt' || o.name === 'upper-gable-slope') stageRoofs.push(o); });
    let redRoofIntrusions = 0; const intrusions = [];
    for (const o of stage.children.filter(o => o.isMesh && o.material === mats.lacquerRedMat)) {
      const bounds = new THREE.Box3().setFromObject(o);
      for (const x of [bounds.min.x, bounds.max.x]) for (const z of [bounds.min.z, bounds.max.z]) {
        const hit = new THREE.Raycaster(new THREE.Vector3(x, 10, z), new THREE.Vector3(0, -1, 0)).intersectObjects(stageRoofs, false)[0];
        if (hit && bounds.max.y > hit.point.y + 0.02) { redRoofIntrusions++; intrusions.push({ size: bounds.getSize(new THREE.Vector3()).toArray(), x, z, top: bounds.max.y, roof: hit.point.y }); }
      }
    }
    let badRoofNormals = 0, soffits = 0;
    for (const building of buildings) building.traverse(o => {
      if (o.name.endsWith('-soffit')) { soffits++; const n = o.geometry.attributes.normal; for (let i = 0; i < n.count; i++) if (n.getY(i) > 0.01) badRoofNormals++; }
    });
    return {
      supportGaps, badRoofNormals, soffits, redRoofIntrusions, intrusions, foundationBottom: foundationBounds?.min.y, foundationTop: foundationBounds?.max.y,
      corridorLength: box.max.x - box.min.x,
      corridorMinX: box.min.x, corridorMaxX: box.max.x,
      vaultRise: maxY - minY,
      buildings: buildings.map(b => ({ name: b.name, columns: b.children.filter(c => c.name === 'pavilion-column').length, roof: !!b.getObjectByName('pyramidal-tile-roof'), hip: !!b.getObjectByName('hip-and-gable-roof') })),
      houseStyles: houses.map(h => h.userData.houseVariant),
      shopVolumes: houses.find(h => h.userData.houseVariant === 'shopResidence')?.children.filter(c => c.name === 'shop-volume' || c.name === 'residence-volume').length,
    };
  });
  console.log(JSON.stringify(result));
  assert.equal(result.error, undefined, result.error);
  assert.ok(result.supportGaps.length >= 18);
  assert.equal(result.redRoofIntrusions, 0, 'red timber must not puncture the tiled roof');
  assert.equal(result.badRoofNormals, 0); assert.ok(result.soffits >= 10);
  assert.ok(Math.abs(result.foundationBottom + 1.7) < 1e-6 && Math.abs(result.foundationTop - 1.6) < 1e-6);
  assert.ok(result.supportGaps.every(gap => gap < 0.15 && gap > -0.2), `roof/column gap: ${result.supportGaps}`);
  assert.ok(Math.abs(result.corridorLength - 6) < 1e-6, 'corridor full geometry must end at exactly six metres');
  assert.ok(Math.abs(result.corridorMinX + 3) < 1e-6 && Math.abs(result.corridorMaxX - 3) < 1e-6);
  assert.ok(result.vaultRise > 0.7, 'curved barrel vault needs a visible rise');
  assert.ok(result.buildings.some(b => b.name === 'operaStage' && b.hip));
  assert.deepEqual(result.buildings.filter(b => b.name === 'pavilion').map(b => b.columns).sort(), [4, 6]);
  assert.ok(result.buildings.filter(b => b.name === 'pavilion').every(b => b.roof));
  assert.equal(result.shopVolumes, 2, 'front shop and higher rear residence are separate roof volumes');
  console.log('Step 14 model checks passed:', JSON.stringify(result));
} finally { await browser?.close(); await server.close(); }
