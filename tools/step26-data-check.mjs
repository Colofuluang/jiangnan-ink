import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { createServer } from 'vite';

// 1. Static architecture & persistence-guard checks
const festivalSrc = await readFile(
  path.resolve(process.cwd(), 'src/style/festival.ts'),
  'utf8',
);
assert.ok(
  !/\bdocument\./.test(festivalSrc) &&
    !/\bwindow\./.test(festivalSrc) &&
    !/from ['"]three['"]/.test(festivalSrc),
  'src/style/festival.ts must remain pure data (zero DOM/Three dependencies)',
);



const postcardSrc = await readFile(
  path.resolve(process.cwd(), 'src/ui/postcardModal.ts'),
  'utf8',
);
assert.ok(
  postcardSrc.includes("XUAN_PAPER_BG = '#f4efe6'") &&
    !/backdrop-filter\s*:/i.test(postcardSrc) &&
    postcardSrc.includes('formatPostcardMoodTag'),
  'postcardModal.ts must keep explicit #f4efe6 Xuan-paper bg, zero backdrop-filter, and link season/festival colophon',
);

const particlesSrc = await readFile(
  path.resolve(process.cwd(), 'src/life/seasonalParticles.ts'),
  'utf8',
);
assert.ok(
  particlesSrc.includes('new THREE.InstancedMesh') &&
    particlesSrc.includes('dispose') &&
    particlesSrc.includes('setFocusState'),
  'seasonalParticles.ts must use InstancedMesh batching, focus compatibility, and full dispose()',
);

const server = await createServer({
  root: process.cwd(),
  logLevel: 'silent',
  server: { middlewareMode: true },
  appType: 'custom',
});

try {
  const { isWorldPersistAllowed } = await server.ssrLoadModule('/src/world/storage.ts');
  for (const query of ['?festival=invalid', '?festival=', '?festival=winter']) {
    assert.equal(isWorldPersistAllowed(query, ''), false, 'debug parameter presence blocks migration and later writes');
  }

  const {
    FESTIVAL_CALENDAR_2025_2035,
    FESTIVAL_META,
    parseFestivalParam,
    hasFestivalDebugParam,
    detectFestivalByDate,
    resolveActiveFestival,
    formatPostcardMoodTag,
  } = await server.ssrLoadModule('/src/style/festival.ts');
  const { isSceneryPersistAllowed } = await server.ssrLoadModule(
    '/src/scenery/progression.ts',
  );

  // 2. Deterministic 2025-2035 calendar coverage
  for (let year = 2025; year <= 2035; year += 1) {
    assert.ok(
      FESTIVAL_CALENDAR_2025_2035[year],
      `FESTIVAL_CALENDAR_2025_2035 must include year ${year}`,
    );
  }

  // Exact festival dates & window edges
  assert.equal(detectFestivalByDate(new Date(2025, 1, 12)), 'lantern');
  assert.equal(detectFestivalByDate(new Date(2025, 4, 31)), 'dragonboat');
  assert.equal(detectFestivalByDate(new Date(2025, 9, 6)), 'midautumn');
  assert.equal(detectFestivalByDate(new Date(2026, 2, 3)), 'lantern');
  assert.equal(detectFestivalByDate(new Date(2026, 5, 19)), 'dragonboat');
  assert.equal(detectFestivalByDate(new Date(2026, 8, 25)), 'midautumn');
  assert.equal(detectFestivalByDate(new Date(2026, 11, 8)), 'none');
  assert.equal(detectFestivalByDate(new Date(2024, 5, 10)), 'none');
  assert.equal(detectFestivalByDate(new Date(2036, 5, 10)), 'none');

  // 3. ?festival= parsing & override precedence (including 'none' disabling today's festival)
  assert.equal(parseFestivalParam('lantern'), 'lantern');
  assert.equal(parseFestivalParam('dragonboat'), 'dragonboat');
  assert.equal(parseFestivalParam('midautumn'), 'midautumn');
  assert.equal(parseFestivalParam('none'), 'none');
  assert.equal(parseFestivalParam('MIDAUTUMN'), 'midautumn');
  for (const invalid of [null, '', '   ', 'spring', '<script>', '123']) {
    assert.equal(parseFestivalParam(invalid), null);
  }

  assert.equal(hasFestivalDebugParam(null), false);
  assert.equal(hasFestivalDebugParam(''), false);
  assert.equal(hasFestivalDebugParam('   '), false);
  assert.equal(hasFestivalDebugParam('none'), true);
  assert.equal(hasFestivalDebugParam('lantern'), true);
  assert.equal(hasFestivalDebugParam('invalid'), true);

  const midAutumn2026 = new Date(2026, 8, 25);
  assert.equal(resolveActiveFestival(null, midAutumn2026), 'midautumn');
  assert.equal(resolveActiveFestival('none', midAutumn2026), 'none');
  assert.equal(resolveActiveFestival('lantern', midAutumn2026), 'lantern');
  assert.equal(resolveActiveFestival('invalid', midAutumn2026), 'midautumn');

  // 4. Dual-save zero-write isolation for ?festival=
  assert.equal(isSceneryPersistAllowed(true, null, null, null, null), true);
  assert.equal(isSceneryPersistAllowed(true, null, null, null, ''), true);
  for (const f of ['lantern', 'dragonboat', 'midautumn', 'none', 'invalid']) {
    assert.equal(
      isSceneryPersistAllowed(true, null, null, null, f),
      false,
      `?festival=${f} must block scenery localStorage writes`,
    );
  }

  // 5. Postcard colophon mood tag formatting across season & festival combinations
  assert.equal(FESTIVAL_META.lantern.label, '元宵灯会');
  assert.equal(FESTIVAL_META.dragonboat.label, '端午竞渡');
  assert.equal(FESTIVAL_META.midautumn.label, '中秋望月');

  assert.equal(formatPostcardMoodTag('day', 'clear', 'spring', 'none'), '春 · 白日晴和');
  assert.equal(formatPostcardMoodTag('dusk', 'rain', 'autumn', 'none'), '秋 · 暮色烟雨');
  assert.equal(formatPostcardMoodTag('day', 'clear', 'winter', 'none'), '冬 · 白日飞雪');
  assert.equal(formatPostcardMoodTag('night', 'clear', 'winter', 'none'), '冬 · 夜色飞雪');
  assert.equal(formatPostcardMoodTag('night', 'clear', 'spring', 'lantern'), '元宵 · 春夜');
  assert.equal(formatPostcardMoodTag('day', 'clear', 'summer', 'dragonboat'), '端午 · 夏昼');
  assert.equal(formatPostcardMoodTag('night', 'clear', 'autumn', 'midautumn'), '中秋 · 秋夜');
  assert.equal(formatPostcardMoodTag('night', 'rain', 'winter', 'lantern'), '元宵 · 冬夜雨');

  console.log('Step 26 data check passed (calendar 2025-2035, ?festival= isolation, postcard colophon).');
} finally {
  await server.close();
}
