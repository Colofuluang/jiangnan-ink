import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createServer } from 'vite';

// 1. Static source audits (zero innerHTML XSS, pure chronicle, lazy import boundary)
const rootDir = process.cwd();
const chronicleSrc = fs.readFileSync(
  path.join(rootDir, 'src/autonomy/chronicle.ts'),
  'utf8',
);
assert.equal(/\b(window|document|HTMLElement)\b/.test(chronicleSrc), false, 'chronicle.ts must have zero DOM references');
assert.equal(/from\s+['"]three['"]/.test(chronicleSrc), false, 'chronicle.ts must have zero Three.js imports');

const chronicleUiSrc = fs.readFileSync(
  path.join(rootDir, 'src/ui/autonomyChronicle.ts'),
  'utf8',
);
assert.equal(/innerHTML|outerHTML|insertAdjacentHTML/.test(chronicleUiSrc), false, 'autonomyChronicle.ts must strictly use textContent (no innerHTML)');

const mainSrc = fs.readFileSync(path.join(rootDir, 'src/main.ts'), 'utf8');
assert.equal(
  /^import\s+(?!type\b).*['"]\.\/life\/autonomyRuntime['"]/m.test(mainSrc),
  false,
  'main.ts must not statically import ./life/autonomyRuntime',
);
assert.equal(
  /^import\s+(?!type\b).*['"]\.\/ui\/autonomyChronicle['"]/m.test(mainSrc),
  false,
  'main.ts must not statically import ./ui/autonomyChronicle',
);
assert.equal(
  /^import\s+(?!type\b).*['"]\.\/audio\/autonomyAudio['"]/m.test(mainSrc),
  false,
  'main.ts must not statically import ./audio/autonomyAudio',
);

const server = await createServer({
  root: rootDir,
  logLevel: 'silent',
  server: { middlewareMode: true },
  appType: 'custom',
});

try {
  const {
    AUTONOMY_CHRONICLE_CAP,
    buildChronicleHistory,
    createChronicleEntryFromDecision,
    createOriginChronicleEntry,
    prependChronicleEntry,
  } = await server.ssrLoadModule('/src/autonomy/chronicle.ts');
  const {
    AUTONOMY_STORAGE_KEY,
    WATERWAY_ARCHETYPES,
    createAutonomyState,
    loadAutonomyState,
    runAutonomySteps,
    saveAutonomyState,
  } = await server.ssrLoadModule('/src/autonomy/index.ts');
  const {
    WORLD_STORAGE_KEY,
    isWorldPersistAllowed,
    loadSavedWorld,
    saveWorld,
  } = await server.ssrLoadModule('/src/world/storage.ts');
  const { createDefaultTown } = await server.ssrLoadModule('/src/world/blueprints.ts');
  const { createAutonomyAudio } = await server.ssrLoadModule('/src/audio/autonomyAudio.ts');

  // 2. Zero-write persistence guards including ?autonomyFast=1
  assert.equal(isWorldPersistAllowed('?autonomyFast=1', ''), false);
  assert.equal(isWorldPersistAllowed('?mode=autonomy&autonomyFast=1', ''), false);
  assert.equal(isWorldPersistAllowed('?mode=autonomy', ''), false);
  assert.equal(isWorldPersistAllowed('', ''), true);

  // 3. Chronicle generation for all 4 waterways & build/renovate/retireToGarden decisions
  for (const w of WATERWAY_ARCHETYPES) {
    const st = createAutonomyState({ seed: 37001, waterway: w.id });
    const origin = createOriginChronicleEntry(st);
    assert.equal(origin.kind, 'origin');
    assert.equal(origin.tag, '水脉');
    assert.ok(origin.text.includes(w.label), `origin text should mention ${w.label}`);
    assert.ok(origin.col >= 0 && origin.col < 40 && origin.row >= 0 && origin.row < 40);
  }

  const base = createAutonomyState({ seed: 37077, waterway: 'windingCanal', personalityPreset: 'marketOpera' });
  const evolved = runAutonomySteps(base, 140);
  const hist = buildChronicleHistory(evolved.finalState);
  assert.ok(hist.length > 1 && hist.length <= AUTONOMY_CHRONICLE_CAP);
  assert.equal(hist[hist.length - 1].kind, 'origin');

  // Verify renovate & retireToGarden tags
  const sampleRenovate = createChronicleEntryFromDecision(
    {
      step: 88,
      artisan: 'carpenter',
      kind: 'renovate',
      col: 18,
      row: 19,
      structure: { type: 'teahouse', facing: 'S' },
      previousType: 'house',
      score: 2.5,
      reason: '旧屋翻新茶楼',
    },
    37077,
  );
  assert.equal(sampleRenovate.tag, '翻新');
  assert.ok(sampleRenovate.text.includes('临水茶楼'));

  const sampleRetire = createChronicleEntryFromDecision(
    {
      step: 99,
      artisan: 'gardener',
      kind: 'retireToGarden',
      col: 20,
      row: 21,
      structure: { type: 'bamboo' },
      previousType: 'house',
      score: 2.1,
      reason: '退屋还园',
    },
    37077,
  );
  assert.equal(sampleRetire.tag, '辟园');
  assert.ok(sampleRetire.text.includes('翠竹'));

  // Deduplication & cap
  const prep1 = prependChronicleEntry(hist, sampleRenovate, 5);
  assert.equal(prep1.length, 5);
  assert.equal(prep1[0].id, sampleRenovate.id);
  const prepDup = prependChronicleEntry(prep1, sampleRenovate, 5);
  assert.equal(prepDup, prep1, 'duplicate leading entry must be ignored');

  // 4. Dual-scroll storage physical isolation
  const mem = new Map();
  const storage = {
    getItem: (k) => (mem.has(k) ? mem.get(k) : null),
    setItem: (k, v) => {
      mem.set(k, String(v));
    },
    removeItem: (k) => {
      mem.delete(k);
    },
  };
  const freeWorld = createDefaultTown();
  const prevWindow = globalThis.window;
  globalThis.window = { localStorage: storage };
  try {
    assert.equal(saveWorld(freeWorld), true);
    const freeBefore = mem.get(WORLD_STORAGE_KEY);
    assert.equal(saveAutonomyState(evolved.finalState, storage), true);
    assert.equal(mem.get(WORLD_STORAGE_KEY), freeBefore, 'saving autonomy must never touch world:v3');

    // Corrupt autonomy save -> recovers safely without touching world:v3
    mem.set(AUTONOMY_STORAGE_KEY, '{"bad": true');
    const recovered = loadAutonomyState(storage, 12345);
    assert.equal(recovered.recoveredFromError, true);
    assert.equal(mem.get(WORLD_STORAGE_KEY), freeBefore, 'autonomy recovery must never touch world:v3');
    const freeReloaded = loadSavedWorld(false);
    assert.equal(freeReloaded.source, 'storage');
  } finally {
    if (prevWindow === undefined) {
      delete globalThis.window;
    } else {
      globalThis.window = prevWindow;
    }
  }

  // 5. Autonomy audio safe lifecycle in headless Node
  const audio = createAutonomyAudio(true);
  assert.equal(audio.isEnabled(), true);
  audio.setEnabled(false);
  assert.equal(audio.isEnabled(), false);
  audio.playWorkTap('carpenter');
  audio.playUnveil('stonemason');
  audio.dispose();
  audio.dispose(); // idempotent

  console.log('Step 37 data & isolation checks passed.');
} finally {
  await server.close();
}
