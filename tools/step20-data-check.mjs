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
    MAX_RESIDENT_COUNT,
    RESIDENT_METRICS,
    RESIDENT_PART_NAMES,
    RESIDENT_ROLE_META,
    RESIDENT_ROLES,
    buildShowcaseStaticPeople,
    buildStressStaticPeople,
    buildTownStaticPeople,
    createPeopleBatchRenderer,
    getArchBridgeDeckY,
    parsePeopleCountParam,
    parsePeopleParam,
  } = await server.ssrLoadModule('/src/models/people.ts');
  const { createDefaultTown, createShowcaseTown } = await server.ssrLoadModule(
    '/src/world/blueprints.ts',
  );
  const { resolveJiangnanTown } = await server.ssrLoadModule(
    '/src/world/resolver.ts',
  );

  // 1. 6+1 Jiangnan resident roles & Q-version proportions
  assert.equal(RESIDENT_ROLES.length, 7, 'must define exactly 6 onshore + 1 boatman = 7 roles');
  const onshoreRoles = RESIDENT_ROLES.filter((r) => !RESIDENT_ROLE_META[r].isBoatRole);
  const boatRoles = RESIDENT_ROLES.filter((r) => RESIDENT_ROLE_META[r].isBoatRole);
  assert.equal(onshoreRoles.length, 6, 'must have 6 onshore resident roles');
  assert.equal(boatRoles.length, 1, 'must have 1 boatman/boatwoman role');
  assert.ok(
    RESIDENT_METRICS.nominalHeight >= 1.5 && RESIDENT_METRICS.nominalHeight <= 1.7,
    `nominalHeight must be ~1.6m, got ${RESIDENT_METRICS.nominalHeight}`,
  );
  const headRatio = RESIDENT_METRICS.headDiameter / RESIDENT_METRICS.nominalHeight;
  assert.ok(
    headRatio >= 0.27 && headRatio <= 0.36,
    `Q-version head-to-body ratio must be ~1:3, got ${headRatio.toFixed(3)}`,
  );

  // 2. URL debug param parsing (?people=static) — never touches localStorage
  assert.equal(parsePeopleParam('static'), 'static');
  assert.equal(parsePeopleParam(null), null);
  assert.equal(parsePeopleParam('walk'), null);
  assert.equal(parsePeopleCountParam('120'), 120);
  assert.equal(parsePeopleCountParam('999'), MAX_RESIDENT_COUNT);
  assert.equal(parsePeopleCountParam(null), null);

  // 3. InstancedMesh part splitting & #ffffff base color rule for instanceColor
  const renderer = createPeopleBatchRenderer(MAX_RESIDENT_COUNT, 'day');
  assert.equal(renderer.maxCount, 120);
  assert.equal(
    renderer.rootGroup.children.length,
    RESIDENT_PART_NAMES.length,
    'each logical part must have its own InstancedMesh batch',
  );
  for (const child of renderer.rootGroup.children) {
    assert.ok(child instanceof THREE.InstancedMesh, `${child.name} must be an InstancedMesh`);
    if (child.name !== 'people-batch-contactShadow') {
      const mat = child.material;
      assert.ok(mat instanceof THREE.MeshStandardMaterial, `${child.name} must use stylized MeshStandardMaterial`);
      assert.equal(
        mat.color.getHexString(),
        'ffffff',
        `${child.name} base color must be #ffffff to avoid darkening instanceColor`,
      );
      assert.equal(mat.vertexColors, true, `${child.name} must enable vertexColors`);
    }
  }

  // 4. Showcase static lineup includes all 7 roles
  const showcaseWorld = createShowcaseTown();
  const showcasePeople = buildShowcaseStaticPeople(showcaseWorld);
  const showcaseRoles = new Set(showcasePeople.map((p) => p.role));
  assert.equal(showcaseRoles.size, 7, 'showcase static lineup must include all 7 roles');
  renderer.setResidents(showcasePeople);
  const showcaseStats = renderer.getStats();
  assert.equal(showcaseStats.residentCount, showcasePeople.length);
  assert.ok(showcaseStats.activeBatches <= 20, `activeBatches must stay <= 20, got ${showcaseStats.activeBatches}`);

  // 5. Step 21 pose update interface (per-resident limbs, props toggle, hide/show)
  renderer.updatePose(0, {
    x: 1.5,
    y: 1.45,
    z: -2.0,
    yaw: 0.75,
    bobY: 0.04,
    leftArmSwing: 0.4,
    rightArmSwing: -0.4,
    leftLegSwing: -0.35,
    rightLegSwing: 0.35,
    props: { umbrella: true, lantern: true },
  });
  const lanternBatch = renderer.rootGroup.children.find(
    (c) => c.name === 'people-batch-handLantern',
  );
  assert.ok(lanternBatch instanceof THREE.InstancedMesh);
  assert.equal(lanternBatch.count, 1, 'toggling lantern prop on 1 resident must emit 1 lantern instance');

  const headBatch = renderer.rootGroup.children.find((c) => c.name === 'people-batch-head');
  assert.ok(headBatch instanceof THREE.InstancedMesh);
  const visibleBeforeHide = headBatch.count;
  renderer.updatePose(0, { visible: false });
  assert.equal(headBatch.count, visibleBeforeHide - 1, 'setting visible: false must hide resident from batches');
  renderer.updatePose(0, { visible: true });
  assert.equal(headBatch.count, visibleBeforeHide, 'restoring visible: true must restore resident');

  // 6. Default town static placements & bridge deck height check
  const defaultWorld = createDefaultTown();
  const resolvedDefault = resolveJiangnanTown(defaultWorld);
  const townPeople = buildTownStaticPeople(defaultWorld, resolvedDefault, 'day');
  assert.ok(townPeople.length >= 14, `expected rich static town population, got ${townPeople.length}`);
  const townRoles = new Set(townPeople.map((p) => p.role));
  assert.equal(townRoles.size, 7, 'default town static placement must showcase all 7 roles');
  assert.ok(
    getArchBridgeDeckY(0, 2) > 4.0 && getArchBridgeDeckY(10.2, 2) <= 1.36,
    'arch bridge deck height helper must match bridge crown & abutment',
  );

  // 7. 120-resident stress batching cap (also clamps > 120 cleanly)
  const stress120 = buildStressStaticPeople(defaultWorld, resolvedDefault, 120, 'day');
  assert.equal(stress120.length, 120, 'stress placement must generate exactly 120 residents');
  const overCap = [...stress120, ...showcasePeople];
  renderer.setResidents(overCap);
  const stressStats = renderer.getStats();
  assert.equal(stressStats.residentCount, 120, 'batch renderer must clamp residentCount to 120');
  assert.ok(
    stressStats.activeBatches <= 20,
    `120 residents must stay within <= 20 InstancedMesh batches, got ${stressStats.activeBatches}`,
  );
  assert.equal(headBatch.count, 120, 'head InstancedMesh must hold all 120 instances in 1 batch');

  // 8. Night timeOfDay toggle & clean dispose()
  renderer.setTimeOfDay('night');
  assert.ok(
    lanternBatch.material instanceof THREE.MeshStandardMaterial &&
      lanternBatch.material.emissiveIntensity > 1.0,
    'night mode must boost handLantern emissiveIntensity',
  );
  renderer.dispose();
  assert.equal(renderer.rootGroup.children.length, 0, 'dispose() must remove all batch meshes');
  assert.equal(renderer.getStats().residentCount, 0, 'dispose() must clear resident state');

  console.log(
    `step20-data-check: ALL PASS (roles=${RESIDENT_ROLES.length}, parts=${RESIDENT_PART_NAMES.length}, townStatic=${townPeople.length}, stress120Batches=${stressStats.activeBatches}/${stressStats.totalBatches})`,
  );
} finally {
  await server.close();
}
