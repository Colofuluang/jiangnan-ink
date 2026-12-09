import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createServer } from 'vite';

const server = await createServer({
  root: process.cwd(),
  logLevel: 'silent',
  server: { middlewareMode: true },
  appType: 'custom',
});

try {
  const {
    SCAFFOLD_PART_NAMES,
    SCAFFOLD_SCALES,
    SCAFFOLD_STAGES,
    buildShowcaseStaticScaffolds,
    buildTownStaticScaffolds,
    createScaffoldBatchRenderer,
    parseScaffoldParam,
  } = await server.ssrLoadModule('/src/models/scaffolding.ts');
  const {
    ARTISAN_PERSON_ROLES,
    ARTISAN_ROLE_META,
    MAX_RESIDENT_COUNT,
    buildShowcaseStaticArtisans,
    buildShowcaseStaticPeople,
    buildSiteContextArtisans,
    computeArtisanActionPose,
    createPeopleBatchRenderer,
  } = await server.ssrLoadModule('/src/models/people.ts');
  const { createDefaultTown, createShowcaseTown } = await server.ssrLoadModule(
    '/src/world/blueprints.ts',
  );
  const { getCell, getStructureFootprint } = await server.ssrLoadModule(
    '/src/world/grid.ts',
  );
  const { isWorldPersistAllowed } = await server.ssrLoadModule(
    '/src/world/storage.ts',
  );
  const { isSceneryPersistAllowed } = await server.ssrLoadModule(
    '/src/scenery/progression.ts',
  );

  // 1. URL param parsing & zero-write persistence guards
  assert.equal(parseScaffoldParam('static'), 'static');
  assert.equal(parseScaffoldParam(null), null);
  assert.equal(parseScaffoldParam('live'), null);
  assert.equal(isWorldPersistAllowed('?scaffold=static', ''), false);
  assert.equal(isWorldPersistAllowed('?town=showcase&scaffold=static', ''), false);
  assert.equal(isWorldPersistAllowed('', ''), true);
  assert.equal(isSceneryPersistAllowed(true, null, null, null, null, 'static'), false);
  assert.equal(isSceneryPersistAllowed(true, null, null, null, null, null), true);

  // 2. Scaffolding 3 scales x 3 stages & InstancedMesh batching invariants
  assert.deepEqual([...SCAFFOLD_SCALES], ['single', 'double', 'tower']);
  assert.deepEqual([...SCAFFOLD_STAGES], ['stake', 'frame', 'unveil']);
  assert.equal(SCAFFOLD_PART_NAMES.length, 5);

  const showcaseWorld = createShowcaseTown();
  const scaffoldCtrl = createScaffoldBatchRenderer();
  assert.equal(scaffoldCtrl.rootGroup.children.length, SCAFFOLD_PART_NAMES.length);
  for (const child of scaffoldCtrl.rootGroup.children) {
    assert.ok(child instanceof THREE.InstancedMesh, `${child.name} must be an InstancedMesh`);
    assert.equal(child.count, 0, `${child.name} must start with 0 instances`);
    assert.equal(child.visible, false, `${child.name} must start hidden`);
    const mat = child.material;
    assert.ok(mat instanceof THREE.MeshStandardMaterial, `${child.name} must use stylized MeshStandardMaterial`);
    assert.equal(mat.color.getHexString(), 'ffffff', `${child.name} base color must be #ffffff`);
    assert.equal(mat.transparent, false, `${child.name} must be opaque solid for clean pen outlines`);
  }

  const showcaseSites = buildShowcaseStaticScaffolds(showcaseWorld);
  assert.equal(showcaseSites.length, 9, 'showcase gallery must include all 3 scales x 3 stages');
  const pairSet = new Set(showcaseSites.map((s) => `${s.scale}:${s.stage}`));
  assert.equal(pairSet.size, 9, 'all 9 scale:stage combinations must be unique');

  scaffoldCtrl.setSites(showcaseWorld, showcaseSites);
  const stats = scaffoldCtrl.getStats();
  assert.equal(stats.siteCount, 9);
  assert.equal(stats.activeBatches, 5, 'all 5 scaffold batches must be active in full showcase');
  assert.ok(stats.instanceCounts.firPoles > 20, 'must emit fir poles');
  assert.ok(stats.instanceCounts.bambooBars > 40, 'must emit bamboo ledgers & braces');
  assert.ok(stats.instanceCounts.timberBeams > 20, 'must emit interior timber frame beams');
  assert.ok(stats.instanceCounts.hempCloth >= 6, 'must emit opaque hemp half-screens');
  assert.ok(stats.instanceCounts.ropeBindings > 20, 'must emit hemp ropes & lashings');
  assert.deepEqual(stats.scaleCounts, { single: 3, double: 3, tower: 3 });
  assert.deepEqual(stats.stageCounts, { stake: 3, frame: 3, unveil: 3 });

  // 3. Town static scaffolds: stake/frame never overlap occupied footprints
  const defaultWorld = createDefaultTown();
  const townSites = buildTownStaticScaffolds(defaultWorld);
  assert.ok(townSites.length >= 4, 'town static scaffolds should place multiple contextual sites');
  const occupied = new Set();
  for (const cell of defaultWorld.cells) {
    if (cell.structure.type === 'none') continue;
    for (const fp of getStructureFootprint(cell.col, cell.row, cell.structure)) {
      occupied.add(`${fp.col},${fp.row}`);
    }
  }
  for (const site of townSites) {
    const cell = getCell(defaultWorld, site.col, site.row);
    assert.ok(cell !== null, `site ${site.id} must be in bounds`);
    if (site.stage === 'stake' || site.stage === 'frame') {
      assert.equal(cell.terrain, 'stoneBank', `${site.id} must sit on open stoneBank`);
      assert.equal(occupied.has(`${site.col},${site.row}`), false, `${site.id} must not overlap existing structures`);
    }
  }

  // 4. clear() and dispose() clean lifecycle
  scaffoldCtrl.clear();
  const cleared = scaffoldCtrl.getStats();
  assert.equal(cleared.siteCount, 0);
  assert.equal(cleared.activeBatches, 0);
  for (const child of scaffoldCtrl.rootGroup.children) {
    assert.equal(child.count, 0);
    assert.equal(child.visible, false);
  }
  scaffoldCtrl.dispose();
  assert.equal(scaffoldCtrl.getStats().disposed, true);
  assert.equal(scaffoldCtrl.rootGroup.children.length, 0);
  // Idempotent after dispose
  scaffoldCtrl.setSites(showcaseWorld, showcaseSites);
  scaffoldCtrl.dispose();
  assert.equal(scaffoldCtrl.rootGroup.children.length, 0);

  // 5. Four artisan roles, tools, survey/build poses & 0-draw-call overhead without artisans
  assert.deepEqual([...ARTISAN_PERSON_ROLES], ['carpenter', 'stonemason', 'gardener', 'boatman']);
  for (const role of ARTISAN_PERSON_ROLES) {
    assert.ok(ARTISAN_ROLE_META[role], `missing meta for artisan ${role}`);
  }

  const surveyPose = computeArtisanActionPose('carpenter', 'survey', 0.1);
  const buildPoseA = computeArtisanActionPose('carpenter', 'build', 0.25);
  const buildPoseB = computeArtisanActionPose('carpenter', 'build', 0.75);
  assert.notEqual(surveyPose.rightArmSwing, buildPoseA.rightArmSwing, 'survey and build poses must differ');
  assert.ok(buildPoseA.rightArmSwing < buildPoseB.rightArmSwing - 0.5, 'build actionPhase must modulate arm swing');

  const peopleCtrl = createPeopleBatchRenderer(MAX_RESIDENT_COUNT, 'day');
  const artisanToolNames = [
    'people-batch-carpenterSquare',
    'people-batch-carpenterInkPot',
    'people-batch-masonHammer',
    'people-batch-masonChisel',
    'people-batch-gardenHoe',
    'people-batch-gardenBasket',
  ];

  // Classic residents only -> 0 instances / hidden for all 6 new artisan tool batches
  peopleCtrl.setResidents(buildShowcaseStaticPeople(showcaseWorld));
  for (const batchName of artisanToolNames) {
    const batch = peopleCtrl.rootGroup.children.find((c) => c.name === batchName);
    assert.ok(batch instanceof THREE.InstancedMesh, `missing ${batchName}`);
    assert.equal(batch.count, 0, `${batchName} must have 0 count when no artisans are present`);
    assert.equal(batch.visible, false, `${batchName} must be hidden when no artisans are present`);
  }

  // Artisan lineup -> all 4 roles x 2 poses (survey + build), all 6 artisan tool batches active
  const artisans = buildShowcaseStaticArtisans(showcaseWorld);
  assert.equal(artisans.length, 8, 'showcase artisan lineup must have 4 roles x 2 poses = 8 figures');
  const contextArtisans = buildSiteContextArtisans(showcaseWorld, showcaseSites, 'day');
  assert.equal(contextArtisans.length, showcaseSites.length);
  peopleCtrl.setResidents(artisans);
  for (const batchName of artisanToolNames) {
    const batch = peopleCtrl.rootGroup.children.find((c) => c.name === batchName);
    assert.ok(batch instanceof THREE.InstancedMesh);
    assert.equal(batch.count, 2, `${batchName} must emit 2 instances (survey + build) in lineup`);
    assert.equal(batch.visible, true);
  }
  const oarBatch = peopleCtrl.rootGroup.children.find((c) => c.name === 'people-batch-boatOar');
  assert.ok(oarBatch instanceof THREE.InstancedMesh);
  assert.equal(oarBatch.count, 2, 'boatman pair must emit 2 boatOar instances');
  peopleCtrl.dispose();

  console.log('step36-data-check: ALL PASSED (scaffolding 3x3 batches, 4 artisans survey/build, zero-overhead default, dispose & zero-write guards)');
} finally {
  await server.close();
}
