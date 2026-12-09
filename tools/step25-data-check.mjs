import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { createServer } from 'vite';

const HEX_COLOR_RE = /^#[0-9a-f]{6}$/i;

function hexToRgb(hex) {
  const n = Number.parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function rgbSaturation(hex) {
  const [r, g, b] = hexToRgb(hex).map((v) => v / 255);
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  return max === 0 ? 0 : (max - min) / max;
}

// 1. Static architecture & shader-isolation checks
const inkHelperSrc = await readFile(
  path.resolve(process.cwd(), 'src/scene/inkHelper.ts'),
  'utf8',
);
assert.ok(
  inkHelperSrc.includes('STYLIZED_SHADER_CACHE_KEY}:${seasonalRole}') ||
    inkHelperSrc.includes('customProgramCacheKey'),
  'inkHelper.ts must encode seasonalRole into customProgramCacheKey()',
);
assert.ok(
  inkHelperSrc.includes("seasonalRole !== 'none'"),
  'inkHelper.ts must isolate seasonal uniforms from unannotated (none) materials',
);

for (const roofFile of [
  'src/models/houses.ts',
  'src/models/jiangnanBuildings.ts',
  'src/models/pagoda.ts',
  'src/models/bridgesAndGarden.ts',
]) {
  const src = await readFile(path.resolve(process.cwd(), roofFile), 'utf8');
  assert.ok(
    src.includes("seasonalRole: 'roof'"),
    `${roofFile} must tag roof tile/cap materials with seasonalRole: 'roof'`,
  );
}



const server = await createServer({
  root: process.cwd(),
  logLevel: 'silent',
  server: { middlewareMode: true },
  appType: 'custom',
});

try {
  const { isWorldPersistAllowed } = await server.ssrLoadModule('/src/world/storage.ts');
  for (const query of ['?season=invalid', '?season=', '?season=winter']) {
    assert.equal(isWorldPersistAllowed(query, ''), false, 'debug parameter presence blocks migration and later writes');
  }

  const {
    SEASONS,
    SEASON_PRESETS,
    TIME_PRESETS,
    composeSeasonalGrade,
    parseSeason,
    hasSeasonDebugParam,
  } = await server.ssrLoadModule('/src/style/palette.ts');
  const { isSceneryPersistAllowed } = await server.ssrLoadModule(
    '/src/scenery/progression.ts',
  );

  // 2. Season URL param parsing & invalid fallback
  assert.deepEqual(SEASONS, ['spring', 'summer', 'autumn', 'winter']);
  assert.equal(parseSeason('spring'), 'spring');
  assert.equal(parseSeason('summer'), 'summer');
  assert.equal(parseSeason('autumn'), 'autumn');
  assert.equal(parseSeason('winter'), 'winter');
  for (const invalid of [
    null,
    '',
    '   ',
    'SPRING',
    'fall',
    'monsoon',
    '<script>',
    '123',
  ]) {
    assert.equal(
      parseSeason(invalid),
      'spring',
      `invalid season "${String(invalid)}" must fall back to spring`,
    );
  }

  assert.equal(hasSeasonDebugParam(null), false);
  assert.equal(hasSeasonDebugParam(''), false);
  assert.equal(hasSeasonDebugParam('   '), false);
  assert.equal(hasSeasonDebugParam('spring'), true);
  assert.equal(hasSeasonDebugParam('winter'), true);
  assert.equal(hasSeasonDebugParam('invalid'), true);

  // 3. Zero-write isolation for ?season=
  assert.equal(isSceneryPersistAllowed(true, null, null, null), true);
  assert.equal(isSceneryPersistAllowed(true, null, null, ''), true);
  for (const s of ['spring', 'summer', 'autumn', 'winter', 'invalid']) {
    assert.equal(
      isSceneryPersistAllowed(true, null, null, s),
      false,
      `?season=${s} must block scenery localStorage writes`,
    );
  }

  // 4. Spring strict identity (zero regression vs Step 24)
  const sp = SEASON_PRESETS.spring;
  assert.deepEqual(sp.gradeBias.tintMul, [1, 1, 1]);
  assert.deepEqual(sp.gradeBias.shadeMul, [1, 1, 1]);
  assert.deepEqual(sp.gradeBias.liftAdd, [0, 0, 0]);
  assert.equal(sp.gradeBias.contrastMul, 1);
  assert.equal(sp.gradeBias.saturationMul, 1);
  assert.deepEqual(sp.gradeBias.coolShadowMul, [1, 1, 1]);
  assert.deepEqual(sp.paperTint, [1, 1, 1]);
  assert.deepEqual(sp.fogTint, [1, 1, 1]);
  assert.deepEqual(sp.waterTint, [1, 1, 1]);
  assert.equal(sp.material.grassMix, 0);
  assert.equal(sp.material.willowMix, 0);
  assert.equal(sp.material.peachMix, 0);
  assert.equal(sp.material.bambooMix, 0);
  assert.equal(sp.material.lotusPadMix, 0);
  assert.equal(sp.material.roofSnow, 0);
  assert.deepEqual(sp.material.lotusFlowerTint, [1, 1, 1]);
  assert.equal(sp.morphology.peachClusterScale, 1);
  assert.equal(sp.morphology.willowCurtainScaleX, 1);
  assert.equal(sp.morphology.willowCurtainScaleY, 1);
  assert.equal(sp.morphology.lotusPadScale, 1);
  assert.equal(sp.morphology.lotusFlowerScale, 1);

  for (const time of ['day', 'dusk', 'night']) {
    const base = TIME_PRESETS[time].grade;
    const composedClear = composeSeasonalGrade(time, 'spring', 'clear');
    assert.deepEqual(composedClear.coolShadow, [...base.coolShadow]);
    assert.deepEqual(composedClear.tint, [...base.tint]);
    assert.deepEqual(composedClear.shade, [...base.shade]);
    assert.deepEqual(composedClear.lift, [...base.lift]);
    assert.equal(composedClear.contrast, base.contrast);
    assert.equal(composedClear.saturation, base.saturation);
    assert.equal(composedClear.hemiBlend, base.hemiBlend);
  }

  // 5. All four seasons preset validity & restrained Chinese painting aesthetics
  for (const season of SEASONS) {
    const preset = SEASON_PRESETS[season];
    assert.equal(preset.id, season);
    assert.ok(preset.label.length > 0);
    for (const hex of [
      preset.material.grassTarget,
      preset.material.grassAltTarget,
      preset.material.willowTarget,
      preset.material.peachTarget,
      preset.material.peachAltTarget,
      preset.material.bambooTarget,
      preset.material.lotusPadTarget,
    ]) {
      assert.match(hex, HEX_COLOR_RE, `${season} color ${hex} must be valid #rrggbb`);
    }
    for (const mixVal of [
      preset.material.grassMix,
      preset.material.willowMix,
      preset.material.peachMix,
      preset.material.bambooMix,
      preset.material.lotusPadMix,
      preset.material.roofSnow,
    ]) {
      assert.ok(
        Number.isFinite(mixVal) && mixVal >= 0 && mixVal <= 1,
        `${season} mix value out of [0,1]: ${mixVal}`,
      );
    }
    if (season === 'winter') {
      assert.ok(
        preset.material.roofSnow >= 0.35 && preset.material.roofSnow <= 0.75,
        'winter roofSnow must stay light so tile ribs remain legible',
      );
    } else {
      assert.equal(preset.material.roofSnow, 0, `${season} must have zero roof snow`);
    }

    // Whole-page composed grade bounds across all timeOfDay x weather
    for (const time of ['day', 'dusk', 'night']) {
      for (const weather of ['clear', 'rain']) {
        const g = composeSeasonalGrade(time, season, weather);
        for (const v of [
          ...g.tint,
          ...g.shade,
          ...g.lift,
          ...g.coolShadow,
          g.contrast,
          g.saturation,
          g.hemiBlend,
        ]) {
          assert.ok(
            Number.isFinite(v) && v >= 0 && v <= 1.5,
            `composed grade out of range for ${season}/${time}/${weather}: ${v}`,
          );
        }
      }
    }
  }

  // Autumn maple/ochre saturation guardrail (no neon red/orange)
  assert.ok(
    rgbSaturation(SEASON_PRESETS.autumn.material.peachTarget) <= 0.65,
    'autumn maple pigment must remain restrained low-saturation Chinese painting hue',
  );
  assert.ok(
    rgbSaturation(SEASON_PRESETS.autumn.material.peachAltTarget) <= 0.65,
    'autumn ochre-gold pigment must remain restrained low-saturation Chinese painting hue',
  );
  // Summer lotus blooms >= spring; autumn/winter lotus flowers hidden
  assert.ok(
    SEASON_PRESETS.summer.morphology.lotusFlowerScale >
      SEASON_PRESETS.spring.morphology.lotusFlowerScale,
  );
  assert.equal(SEASON_PRESETS.autumn.morphology.lotusFlowerScale, 0);
  assert.equal(SEASON_PRESETS.winter.morphology.lotusFlowerScale, 0);
  assert.ok(SEASON_PRESETS.winter.morphology.lotusPadScale < 0.6);

  console.log('Step 25 data & seasonal grade checks passed.');
} finally {
  await server.close();
}
