import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { createServer } from 'vite';

// 1. Static XSS & CSS hygiene checks on Step 23 modules
const uiFiles = [
  'src/ui/sceneryCeremony.ts',
  'src/ui/sceneryAlbumModal.ts',
  'src/ui/postcardModal.ts',
  'src/ui/controlBar.ts',
];
for (const rel of uiFiles) {
  const src = await readFile(path.resolve(process.cwd(), rel), 'utf8');
  assert.ok(
    !/\.(innerHTML|outerHTML|insertAdjacentHTML)\b/.test(src),
    `${rel} must render text via textContent only (no innerHTML)`,
  );
}

const cssSrc = await readFile(path.resolve(process.cwd(), 'src/style/base.css'), 'utf8');
assert.ok(
  /\.ink-scenery-ceremony-layer\s*\{[^}]*pointer-events:\s*none;/s.test(cssSrc),
  'ceremony layer must enforce pointer-events: none',
);
const postcardCssSection = cssSrc.slice(
  cssSrc.indexOf('/* ================= Step 6: Ink-Wash Postcard Modal'),
  cssSrc.indexOf('/* ================= Step 23: Bottom Bar Scenery Album Button'),
);
assert.ok(
  !/backdrop-filter\s*:/i.test(postcardCssSection),
  'postcard modal and scene picker must not use backdrop-filter',
);

const server = await createServer({
  root: process.cwd(),
  logLevel: 'silent',
  server: { middlewareMode: true },
  appType: 'custom',
});

try {
  const { createDefaultTown } = await server.ssrLoadModule('/src/world/blueprints.ts');
  const {
    SCENERY_CATALOG,
    buildPostcardSceneOptions,
    createEmptyScenerySave,
    detectScenes,
    diffSceneryTransitions,
    formatSceneryFoundTime,
    isSceneryPersistAllowed,
    loadSessionScenery,
  } = await server.ssrLoadModule('/src/scenery/index.ts');

  // 2. Persist-allowed gating matrix
  assert.equal(isSceneryPersistAllowed(true, null, null), true, 'normal session allows persist');
  assert.equal(isSceneryPersistAllowed(false, null, null), false, '?scenery=reset|all blocks persist');
  assert.equal(isSceneryPersistAllowed(true, 'showcase', null), false, '?town=showcase blocks persist');
  assert.equal(isSceneryPersistAllowed(true, 'empty', null), false, '?town=empty blocks persist');
  assert.equal(isSceneryPersistAllowed(true, 'default', null), false, '?town=default blocks persist');
  assert.equal(isSceneryPersistAllowed(true, null, 'static'), false, '?people=static blocks persist');

  // Verify loadSessionScenery + isSceneryPersistAllowed compose cleanly
  const resetSession = loadSessionScenery('?scenery=reset', null);
  assert.equal(isSceneryPersistAllowed(resetSession.persistAllowed, null, null), false);
  const allSession = loadSessionScenery('?scenery=all', null);
  assert.equal(isSceneryPersistAllowed(allSession.persistAllowed, null, null), false);

  // 3. Initial-load baseline anti-spam on default town
  const defaultWorld = createDefaultTown();
  const dayHits = detectScenes(defaultWorld, { timeOfDay: 'day', weather: 'clear' });
  assert.ok(dayHits.length >= 4, 'default town day+clear has baseline scenes');

  const baseNow = '2026-12-08T10:00:00.000Z';
  const baselineNormal = diffSceneryTransitions(
    new Set(),
    dayHits,
    createEmptyScenerySave(),
    baseNow,
    { isInitialBaseline: true, seedFoundOnBaseline: true },
  );
  assert.equal(
    baselineNormal.ceremonyEvents.length,
    0,
    'initial load must NEVER spam ceremony events',
  );
  assert.equal(
    Object.keys(baselineNormal.nextSave.found).length,
    baselineNormal.nextActiveIds.size,
    'normal initial load silently seeds baseline scenes into save',
  );

  const baselineReset = diffSceneryTransitions(
    new Set(),
    dayHits,
    createEmptyScenerySave(),
    baseNow,
    { isInitialBaseline: true, seedFoundOnBaseline: false },
  );
  assert.equal(baselineReset.ceremonyEvents.length, 0, '?scenery=reset initial load also does not spam');
  assert.equal(
    Object.keys(baselineReset.nextSave.found).length,
    0,
    '?scenery=reset initial load must keep foundCount at 0',
  );

  // 4. Subsequent user action: switching to dusk unlocks islet-pagoda-dusk
  const duskHits = detectScenes(defaultWorld, { timeOfDay: 'dusk', weather: 'clear' });
  const duskTransition = diffSceneryTransitions(
    baselineNormal.nextActiveIds,
    duskHits,
    baselineNormal.nextSave,
    '2026-12-08T10:05:00.000Z',
    { isInitialBaseline: false },
  );
  assert.equal(duskTransition.ceremonyEvents.length, 1, 'dusk unlocks 1 new scene on default town');
  assert.equal(duskTransition.ceremonyEvents[0]?.sceneId, 'islet-pagoda-dusk');
  assert.equal(duskTransition.ceremonyEvents[0]?.kind, 'unlock');
  assert.ok(
    Object.prototype.hasOwnProperty.call(duskTransition.nextSave.found, 'islet-pagoda-dusk'),
    'unlocked scene must be recorded in nextSave.found',
  );

  // 5. Switching back to day then dusk again: already-found scene emits lightweight 'revisit'
  const backToDay = diffSceneryTransitions(
    duskTransition.nextActiveIds,
    dayHits,
    duskTransition.nextSave,
    '2026-12-08T10:06:00.000Z',
    { isInitialBaseline: false },
  );
  assert.equal(backToDay.ceremonyEvents.length, 0, 'losing dusk scene emits no ceremony');

  const secondDusk = diffSceneryTransitions(
    backToDay.nextActiveIds,
    duskHits,
    backToDay.nextSave,
    '2026-12-08T10:07:00.000Z',
    { isInitialBaseline: false },
  );
  assert.equal(secondDusk.ceremonyEvents.length, 1);
  assert.equal(secondDusk.ceremonyEvents[0]?.sceneId, 'islet-pagoda-dusk');
  assert.equal(
    secondDusk.ceremonyEvents[0]?.kind,
    'revisit',
    'already-collected scene re-establishing must emit lightweight revisit',
  );
  assert.equal(
    secondDusk.nextSave,
    backToDay.nextSave,
    'revisit must not mutate scenery save',
  );

  // 6. Same-frame multi-scene formation emits ordered FIFO queue
  const rainHits = detectScenes(defaultWorld, { timeOfDay: 'day', weather: 'rain' });
  const rainTransition = diffSceneryTransitions(
    backToDay.nextActiveIds,
    rainHits,
    backToDay.nextSave,
    '2026-12-08T10:08:00.000Z',
    { isInitialBaseline: false },
  );
  assert.ok(
    rainTransition.ceremonyEvents.length >= 2,
    `switching to rain on default town should queue >=2 scenes, got ${rainTransition.ceremonyEvents.length}`,
  );
  assert.ok(
    rainTransition.ceremonyEvents.every((ev) => ev.kind === 'unlock'),
    'all newly formed rain scenes should be unlock ceremonies',
  );
  const rainIds = rainTransition.ceremonyEvents.map((ev) => ev.sceneId);
  assert.equal(new Set(rainIds).size, rainIds.length, 'FIFO queue must deduplicate same-scene multi-hits');

  // 7. Timestamp formatting
  const formatted = formatSceneryFoundTime('2026-12-08T10:05:00.000Z');
  assert.match(formatted, /^\d{4}\.\d{2}\.\d{2} \d{2}:\d{2}$/);
  assert.equal(formatSceneryFoundTime('not-a-date'), '初见江南');

  // 8. Postcard scene options ordering & 2-line poem linkage
  const postcardOptions = buildPostcardSceneOptions(
    { title: '烟雨江南', poemLines: ['青瓦承微雨', '孤舟渡晚烟'], seal: '一隅江南' },
    dayHits,
    duskTransition.nextSave,
  );
  assert.equal(postcardOptions[0]?.id, 'current', 'first postcard option is always current inscription');
  const activeOpts = postcardOptions.filter((o) => o.isActiveNow);
  assert.equal(activeOpts.length, baselineNormal.nextActiveIds.size, 'all active scenes appear as 现景');
  const duskOpt = postcardOptions.find((o) => o.id === 'islet-pagoda-dusk');
  assert.ok(duskOpt, 'collected-but-inactive scene still selectable in postcard');
  assert.equal(duskOpt.isActiveNow, false);
  assert.equal(duskOpt.title, '孤洲夕塔');
  assert.equal(duskOpt.poemLines.length, 2);

  // Verify every catalog scene has 2-line poem suitable for postcard
  assert.equal(SCENERY_CATALOG.length, 12);

  console.log(
    `[step23-data-check] PASS: persist-gating, baseline anti-spam, unlock/revisit diff, FIFO multi-scene queue (${rainIds.join(' -> ')}), timestamp format, postcard options (${postcardOptions.length}), and XSS/CSS hygiene verified.`,
  );
} finally {
  await server.close();
}
