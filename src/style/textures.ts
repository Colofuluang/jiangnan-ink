import * as THREE from 'three';

/** Low-chroma mugwort/moss pigment with low-frequency washes and sparse wildflower/moss dots (Step 19). */
export function createMossTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 512;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#74835a';
  ctx.fillRect(0, 0, 512, 512);
  const rng = createRng(13013);

  // Seamless toroidal draw helper so tile edges never show seams
  const drawWrappedCircle = (
    cx: number,
    cy: number,
    radius: number,
    innerColor: string,
    outerColor: string,
  ): void => {
    for (const ox of [-512, 0, 512]) {
      for (const oy of [-512, 0, 512]) {
        const x = cx + ox;
        const y = cy + oy;
        if (x + radius < 0 || x - radius > 512 || y + radius < 0 || y - radius > 512) {
          continue;
        }
        const wash = ctx.createRadialGradient(x, y, 0, x, y, radius);
        wash.addColorStop(0, innerColor);
        wash.addColorStop(1, outerColor);
        ctx.fillStyle = wash;
        ctx.fillRect(x - radius, y - radius, radius * 2, radius * 2);
      }
    }
  };

  // 1. Low-frequency mottled earth/moss/sunlit-sage washes (eliminates flat-painted look)
  for (let i = 0; i < 42; i++) {
    const x = rng() * 512;
    const y = rng() * 512;
    const radius = 44 + rng() * 88;
    const pick = i % 3;
    const inner =
      pick === 0
        ? 'rgba(79, 104, 86, 0.16)' // deeper damp moss
        : pick === 1
          ? 'rgba(214, 212, 178, 0.16)' // warm sunlit grass patch
          : 'rgba(130, 140, 112, 0.14)'; // muted mugwort earth
    drawWrappedCircle(x, y, radius, inner, 'rgba(158, 174, 148, 0)');
  }

  // 2. Medium-scale soft moss clumps
  for (let i = 0; i < 70; i++) {
    const x = rng() * 512;
    const y = rng() * 512;
    const radius = 12 + rng() * 26;
    const inner =
      i % 2 === 0 ? 'rgba(69, 94, 74, 0.15)' : 'rgba(196, 204, 172, 0.13)';
    drawWrappedCircle(x, y, radius, inner, 'rgba(158, 174, 148, 0)');
  }

  // 3. Sparse delicate moss flecks & tiny low-saturation wildflowers (pale cream & soft ochre)
  for (let i = 0; i < 95; i++) {
    const x = rng() * 512;
    const y = rng() * 512;
    const r = 1.4 + rng() * 2.2;
    ctx.fillStyle =
      i % 4 === 0
        ? 'rgba(72, 96, 76, 0.34)'
        : 'rgba(84, 110, 86, 0.24)';
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  for (let i = 0; i < 28; i++) {
    const x = rng() * 512;
    const y = rng() * 512;
    const r = 1.6 + rng() * 1.6;
    ctx.fillStyle =
      i % 3 === 0
        ? 'rgba(232, 212, 162, 0.52)' // soft warm buttercup/ochre blossom dot
        : 'rgba(244, 239, 224, 0.54)'; // tiny Xuan-white wildflower dot
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.anisotropy = 4;
  texture.needsUpdate = true;
  return texture;
}

/**
 * Procedural Jiangnan crushed-gravel & earth garden footpath texture (碎石小径, Step 19).
 */
export function createGravelPathTexture(
  repeatX = 1,
  repeatY = 1,
): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const rng = createRng(190421);

  // Soft weathered stone-gravel earth base (blends gently with moss & bluestone)
  ctx.fillStyle = '#b4b1a4';
  ctx.fillRect(0, 0, size, size);

  // Soft moisture & worn-path washes
  for (let i = 0; i < 36; i += 1) {
    const cx = rng() * size;
    const cy = rng() * size;
    const rad = 28 + rng() * 64;
    const wash = ctx.createRadialGradient(cx, cy, 2, cx, cy, rad);
    wash.addColorStop(
      0,
      i % 2 === 0 ? 'rgba(118, 122, 114, 0.16)' : 'rgba(214, 212, 198, 0.16)',
    );
    wash.addColorStop(1, 'rgba(180, 177, 164, 0)');
    ctx.fillStyle = wash;
    ctx.beginPath();
    ctx.arc(cx, cy, rad, 0, Math.PI * 2);
    ctx.fill();
  }

  // Fine rounded river-pebble & gravel speckles
  const pebbleTones = ['#949894', '#a7a69c', '#828889', '#c2bfb2', '#7c8284', '#9e9d93'];
  for (let i = 0; i < 520; i += 1) {
    const x = rng() * size;
    const y = rng() * size;
    const rx = 2.4 + rng() * 5.2;
    const ry = 1.8 + rng() * 3.8;
    const rot = rng() * Math.PI;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rot);
    ctx.fillStyle = pebbleTones[Math.floor(rng() * pebbleTones.length)] ?? '#9a9890';
    ctx.beginPath();
    ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(52, 49, 47, 0.16)';
    ctx.lineWidth = 0.8;
    ctx.stroke();
    ctx.restore();
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(repeatX, repeatY);
  texture.anisotropy = 4;
  texture.needsUpdate = true;
  return texture;
}

function createRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function addPaperGrain(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  rng: () => number,
  specks: number,
  alphaScale: number,
): void {
  for (let i = 0; i < specks; i += 1) {
    const x = rng() * width;
    const y = rng() * height;
    const size = 1 + rng() * 2.4;
    const dark = rng() > 0.45;
    ctx.fillStyle = dark
      ? `rgba(38, 35, 33, ${(0.03 + rng() * 0.05) * alphaScale})`
      : `rgba(244, 239, 230, ${(0.03 + rng() * 0.05) * alphaScale})`;
    ctx.fillRect(x, y, size, size);
  }
}

/**
 * Procedural Jiangnan bluestone flagstone paving texture (青石板拼缝).
 */
export function createBluestoneFlagstoneTexture(
  repeatX = 2,
  repeatY = 14,
): THREE.CanvasTexture {
  const size = 1024;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Failed to acquire 2D canvas context for flagstone texture');
  }

  const rng = createRng(104729);

  // Mortar base in muted Huizhou ink-slate
  ctx.fillStyle = '#474c4e';
  ctx.fillRect(0, 0, size, size);

  const stoneTones = [
    '#9aa2a4',
    '#91999c',
    '#889195',
    '#a1a7a7',
    '#818a8f',
    '#959c9c',
  ];

  const rows = 8;
  const rowHeight = size / rows;
  const seam = 5;

  for (let r = 0; r < rows; r += 1) {
    const y = r * rowHeight;
    const cols = r % 2 === 0 ? 4 : 5;
    const offset = r % 2 === 0 ? 0 : size / cols / 2;

    for (let c = -1; c <= cols; c += 1) {
      const baseWidth = size / cols;
      const jitter = (rng() - 0.5) * 18;
      const x = c * baseWidth + offset + jitter;
      const w = baseWidth - seam;
      const h = rowHeight - seam;

      const tone = stoneTones[Math.floor(rng() * stoneTones.length)] ?? '#91999c';
      ctx.fillStyle = tone;
      ctx.fillRect(x + seam * 0.5, y + seam * 0.5, w, h);

      // Subtle wash variation inside each bluestone slab
      const grad = ctx.createLinearGradient(x, y, x + w, y + h);
      grad.addColorStop(0, 'rgba(244, 239, 230, 0.08)');
      grad.addColorStop(0.55, 'rgba(244, 239, 230, 0)');
      grad.addColorStop(1, 'rgba(38, 35, 33, 0.09)');
      ctx.fillStyle = grad;
      ctx.fillRect(x + seam * 0.5, y + seam * 0.5, w, h);

      // Subtle ink chisel edge highlight & inner shadow
      ctx.strokeStyle = 'rgba(38, 35, 33, 0.24)';
      ctx.lineWidth = 1.6;
      ctx.strokeRect(x + seam * 0.5 + 1, y + seam * 0.5 + 1, w - 2, h - 2);
    }
  }

  // Soft mossy ink-damp streaks for water-town authenticity
  for (let i = 0; i < 24; i += 1) {
    const cx = rng() * size;
    const cy = rng() * size;
    const rad = 28 + rng() * 68;
    const blotch = ctx.createRadialGradient(cx, cy, 4, cx, cy, rad);
    blotch.addColorStop(0, 'rgba(72, 84, 80, 0.08)');
    blotch.addColorStop(1, 'rgba(72, 84, 80, 0)');
    ctx.fillStyle = blotch;
    ctx.beginPath();
    ctx.arc(cx, cy, rad, 0, Math.PI * 2);
    ctx.fill();
  }

  addPaperGrain(ctx, size, size, rng, 5500, 1.0);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(repeatX, repeatY);
  texture.anisotropy = 8;
  texture.needsUpdate = true;
  return texture;
}

/**
 * Procedural dressed bluestone masonry for embankments and arch bridge spandrels (青石条砌筑).
 */
export function createStoneMasonryTexture(
  repeatX = 12,
  repeatY = 1,
  withWaterline = true,
): THREE.CanvasTexture {
  const width = 512;
  const height = 512;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Failed to acquire 2D canvas context for masonry texture');
  }

  const rng = createRng(229317);

  ctx.fillStyle = '#404649';
  ctx.fillRect(0, 0, width, height);

  const tones = ['#858e92', '#7a8388', '#8d9598', '#737c81', '#818a8f'];
  const courses = 6;
  const courseH = height / courses;
  const mortar = 4;

  for (let r = 0; r < courses; r += 1) {
    const y = r * courseH;
    const blocks = 4;
    const blockW = width / blocks;
    const shift = r % 2 === 0 ? 0 : blockW * 0.5;

    for (let c = -1; c <= blocks; c += 1) {
      const x = c * blockW + shift;
      ctx.fillStyle = tones[Math.floor(rng() * tones.length)] ?? '#7f888c';
      ctx.fillRect(x + mortar * 0.5, y + mortar * 0.5, blockW - mortar, courseH - mortar);

      // Subtle vertical stone shading
      const grad = ctx.createLinearGradient(x, y, x, y + courseH);
      grad.addColorStop(0, 'rgba(244, 239, 230, 0.08)');
      grad.addColorStop(1, 'rgba(38, 35, 33, 0.12)');
      ctx.fillStyle = grad;
      ctx.fillRect(x + mortar * 0.5, y + mortar * 0.5, blockW - mortar, courseH - mortar);
    }
  }

  if (withWaterline) {
    // Subtle damp ink moss weathering near the bottom waterline
    const waterGrad = ctx.createLinearGradient(0, height * 0.55, 0, height);
    waterGrad.addColorStop(0, 'rgba(46, 58, 56, 0)');
    waterGrad.addColorStop(0.55, 'rgba(46, 58, 56, 0.24)');
    waterGrad.addColorStop(1, 'rgba(34, 44, 43, 0.48)');
    ctx.fillStyle = waterGrad;
    ctx.fillRect(0, height * 0.55, width, height * 0.45);
  }

  addPaperGrain(ctx, width, height, rng, 2800, 0.9);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(repeatX, repeatY);
  texture.anisotropy = 8;
  texture.needsUpdate = true;
  return texture;
}

/**
 * Soft ink-wash ripple texture for the misty celadon canal (烟波青碧河道).
 */
export function createCanalWaterTexture(): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Failed to acquire 2D canvas context for canal water texture');
  }

  const rng = createRng(88103);

  ctx.fillStyle = '#8ea7a2';
  ctx.fillRect(0, 0, size, size);

  // Soft ink-wash tonal currents
  for (let i = 0; i < 40; i += 1) {
    const x = rng() * size;
    const y = rng() * size;
    const rx = 50 + rng() * 140;
    const ry = 8 + rng() * 24;
    ctx.fillStyle =
      rng() > 0.5
        ? 'rgba(244, 239, 230, 0.07)'
        : 'rgba(64, 92, 90, 0.08)';
    ctx.beginPath();
    ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // Delicate horizontal ripple brushstrokes
  for (let i = 0; i < 160; i += 1) {
    const x = rng() * size;
    const y = rng() * size;
    const len = 18 + rng() * 58;
    ctx.strokeStyle =
      rng() > 0.45
        ? 'rgba(244, 239, 230, 0.12)'
        : 'rgba(56, 82, 80, 0.1)';
    ctx.lineWidth = 1 + rng() * 1.4;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.quadraticCurveTo(x + len * 0.5, y + (rng() - 0.5) * 3, x + len, y);
    ctx.stroke();
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(3, 18);
  texture.needsUpdate = true;
  return texture;
}

/**
 * Vertical sky dome gradient texture in Xuan paper tones.
 */
export function createSkyGradientTexture(
  topColor: string,
  midColor: string,
  horizonColor: string,
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 32;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Failed to acquire 2D canvas context for sky texture');
  }

  const grad = ctx.createLinearGradient(0, 0, 0, 512);
  grad.addColorStop(0.0, topColor);
  grad.addColorStop(0.36, midColor);
  grad.addColorStop(0.54, horizonColor);
  grad.addColorStop(1.0, horizonColor);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 32, 512);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.needsUpdate = true;
  return texture;
}

/**
 * Vertical ink-wash fade texture for distant shan-shui mountain silhouettes.
 */
export function createMountainWashTexture(
  crestColor: string,
  mistColor: string,
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 16;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Failed to acquire 2D canvas context for mountain wash texture');
  }

  const grad = ctx.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0.0, crestColor);
  grad.addColorStop(0.42, crestColor);
  grad.addColorStop(0.82, mistColor);
  grad.addColorStop(1.0, mistColor);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 16, 256);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.needsUpdate = true;
  return texture;
}

/**
 * Procedural Jiangnan small blue-grey roof tiles (小青瓦瓦垄贴图).
 * Tile ribs run vertically along V (down the roof slope) and overlap courses run along U (ridge).
 */
export function createRoofTileTexture(
  repeatX = 1,
  repeatY = 1,
): THREE.CanvasTexture {
  const size = 1024;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Failed to acquire 2D canvas context for roof tile texture');
  }

  const rng = createRng(314159);

  // Base slate-ink wash
  ctx.fillStyle = '#47525a';
  ctx.fillRect(0, 0, size, size);

  const fluteCount = 24;
  const fluteW = size / fluteCount;
  const courseCount = 16;
  const courseH = size / courseCount;

  // 1. Vertical curved pantile flutes (瓦垄) running strictly top-to-bottom
  for (let i = 0; i < fluteCount; i += 1) {
    const x0 = i * fluteW;
    const toneShift = Math.round((rng() - 0.5) * 10);

    const fluteGrad = ctx.createLinearGradient(x0, 0, x0 + fluteW, 0);
    fluteGrad.addColorStop(
      0.0,
      `rgb(${40 + toneShift}, ${46 + toneShift}, ${52 + toneShift})`,
    );
    fluteGrad.addColorStop(
      0.16,
      `rgb(${68 + toneShift}, ${77 + toneShift}, ${84 + toneShift})`,
    );
    fluteGrad.addColorStop(
      0.42,
      `rgb(${98 + toneShift}, ${108 + toneShift}, ${116 + toneShift})`,
    );
    fluteGrad.addColorStop(
      0.66,
      `rgb(${78 + toneShift}, ${87 + toneShift}, ${95 + toneShift})`,
    );
    fluteGrad.addColorStop(
      0.88,
      `rgb(${52 + toneShift}, ${59 + toneShift}, ${66 + toneShift})`,
    );
    fluteGrad.addColorStop(
      1.0,
      `rgb(${34 + toneShift}, ${39 + toneShift}, ${44 + toneShift})`,
    );

    ctx.fillStyle = fluteGrad;
    ctx.fillRect(x0, 0, fluteW + 0.5, size);

    // Crisp ink groove separating adjacent vertical tile rows
    ctx.fillStyle = 'rgba(26, 28, 30, 0.58)';
    ctx.fillRect(x0, 0, 2.2, size);

    // Subtle cool-ash highlight along each tile crest
    ctx.fillStyle = 'rgba(218, 224, 226, 0.14)';
    ctx.fillRect(x0 + fluteW * 0.36, 0, fluteW * 0.14, size);
  }

  // 2. Horizontal overlapping tile courses (瓦片搭接横缝)
  for (let r = 0; r < courseCount; r += 1) {
    const y0 = r * courseH;

    // Slight per-course tonal wash so rows feel hand-laid
    ctx.fillStyle =
      r % 2 === 0
        ? 'rgba(244, 239, 230, 0.035)'
        : 'rgba(28, 32, 36, 0.045)';
    ctx.fillRect(0, y0, size, courseH);

    for (let i = 0; i < fluteCount; i += 1) {
      const x0 = i * fluteW;
      const stagger = (i % 2) * 3;
      const lipY = y0 + stagger;

      // Cast shadow beneath each overlapping tile lip
      ctx.strokeStyle = 'rgba(22, 24, 27, 0.52)';
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.moveTo(x0 + 1, lipY);
      ctx.quadraticCurveTo(x0 + fluteW * 0.5, lipY + 5.5, x0 + fluteW - 1, lipY);
      ctx.stroke();

      // Delicate pale chalk lip highlight above the seam
      ctx.strokeStyle = 'rgba(225, 230, 230, 0.18)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(x0 + 2, lipY - 2);
      ctx.quadraticCurveTo(
        x0 + fluteW * 0.5,
        lipY + 3.2,
        x0 + fluteW - 2,
        lipY - 2,
      );
      ctx.stroke();
    }
  }

  // 3. Gentle rain-wash ink patina & paper grain
  for (let i = 0; i < 18; i += 1) {
    const cx = rng() * size;
    const cy = rng() * size;
    const rad = 36 + rng() * 90;
    const blotch = ctx.createRadialGradient(cx, cy, 4, cx, cy, rad);
    blotch.addColorStop(0, 'rgba(34, 42, 44, 0.12)');
    blotch.addColorStop(1, 'rgba(34, 42, 44, 0)');
    ctx.fillStyle = blotch;
    ctx.beginPath();
    ctx.arc(cx, cy, rad, 0, Math.PI * 2);
    ctx.fill();
  }

  addPaperGrain(ctx, size, size, rng, 4200, 0.75);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(repeatX, repeatY);
  texture.anisotropy = 8;
  texture.needsUpdate = true;
  return texture;
}

/**
 * Procedural Jiangnan lime-whitewashed plaster wall texture (粉墙肌理).
 */
export function createWhiteWallTexture(
  repeatX = 1,
  repeatY = 1,
  brick = false,
): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Failed to acquire 2D canvas context for white wall texture');
  }

  const rng = createRng(409611);

  ctx.fillStyle = '#f2ede3';
  ctx.fillRect(0, 0, size, size);

  // Subtle lime plaster tonal washes
  for (let i = 0; i < 36; i += 1) {
    const x = rng() * size;
    const y = rng() * size;
    const rad = 40 + rng() * 110;
    const wash = ctx.createRadialGradient(x, y, 5, x, y, rad);
    const warm = rng() > 0.45;
    wash.addColorStop(
      0,
      warm ? 'rgba(232, 224, 208, 0.22)' : 'rgba(182, 184, 178, 0.12)',
    );
    wash.addColorStop(1, 'rgba(242, 237, 227, 0)');
    ctx.fillStyle = wash;
    ctx.beginPath();
    ctx.arc(x, y, rad, 0, Math.PI * 2);
    ctx.fill();
  }

  // Subtle damp ink-mist weathering near the bottom skirt
  const baseGrad = ctx.createLinearGradient(0, size * 0.72, 0, size);
  baseGrad.addColorStop(0, 'rgba(92, 96, 94, 0)');
  baseGrad.addColorStop(1, 'rgba(92, 96, 94, 0.14)');
  ctx.fillStyle = baseGrad;
  ctx.fillRect(0, size * 0.72, size, size * 0.28);

  if (brick) {
    ctx.strokeStyle = 'rgba(78, 91, 92, 0.22)';
    ctx.lineWidth = 2;
    for (let row = 0; row < 16; row++) {
      const y = row * 32;
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(size, y); ctx.stroke();
      for (let x = (row % 2) * 48; x <= size; x += 96) {
        ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x, y + 32); ctx.stroke();
      }
    }
  }
  addPaperGrain(ctx, size, size, rng, 3000, 0.65);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(repeatX, repeatY);
  texture.anisotropy = 4;
  texture.needsUpdate = true;
  return texture;
}

/**
 * Procedural Jiangnan dark-timber lattice long window texture (二层深木格栅长窗).
 */
export function createWoodLatticeWindowTexture(
  panels = 4,
): THREE.CanvasTexture {
  const width = 512;
  const height = 256;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Failed to acquire 2D canvas context for lattice window texture');
  }

  const rng = createRng(552109);

  // Dark Huizhou wood outer frame
  ctx.fillStyle = '#332822';
  ctx.fillRect(0, 0, width, height);

  const pad = 10;
  const panelW = (width - pad * 2) / panels;
  const panelH = height - pad * 2;

  for (let p = 0; p < panels; p += 1) {
    const px = pad + p * panelW;
    const py = pad;

    // Warm translucent Xuan-paper backing with subtle interior shadow gradient
    const paperGrad = ctx.createLinearGradient(px, py, px, py + panelH);
    paperGrad.addColorStop(0, '#c9bfa9');
    paperGrad.addColorStop(0.55, '#dcd2be');
    paperGrad.addColorStop(1, '#bcae96');
    ctx.fillStyle = paperGrad;
    ctx.fillRect(px + 5, py + 5, panelW - 10, panelH - 10);

    // Lower solid wooden wainscot skirt (裙板)
    const skirtH = panelH * 0.22;
    ctx.fillStyle = '#3c2f28';
    ctx.fillRect(px + 4, py + panelH - skirtH, panelW - 8, skirtH - 4);

    // Traditional fine square-grid lattice bars (格心)
    const latticeTop = py + 5;
    const latticeH = panelH - skirtH - 6;
    const latticeLeft = px + 5;
    const latticeW = panelW - 10;

    ctx.strokeStyle = '#382b24';
    ctx.lineWidth = 3.2;

    const vCols = 3;
    for (let c = 1; c < vCols; c += 1) {
      const lx = latticeLeft + (c / vCols) * latticeW;
      ctx.beginPath();
      ctx.moveTo(lx, latticeTop);
      ctx.lineTo(lx, latticeTop + latticeH);
      ctx.stroke();
    }

    const hRows = 5;
    for (let r = 1; r < hRows; r += 1) {
      const ly = latticeTop + (r / hRows) * latticeH;
      ctx.beginPath();
      ctx.moveTo(latticeLeft, ly);
      ctx.lineTo(latticeLeft + latticeW, ly);
      ctx.stroke();
    }

    // Center accent frame motif in the middle cell
    ctx.strokeStyle = '#2c221d';
    ctx.lineWidth = 2.4;
    ctx.strokeRect(
      latticeLeft + latticeW * 0.22,
      latticeTop + latticeH * 0.22,
      latticeW * 0.56,
      latticeH * 0.56,
    );

    // Panel stile border
    ctx.strokeStyle = '#281f1a';
    ctx.lineWidth = 5;
    ctx.strokeRect(px + 2.5, py + 2.5, panelW - 5, panelH - 5);
  }

  addPaperGrain(ctx, width, height, rng, 900, 0.5);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  texture.needsUpdate = true;
  return texture;
}

/**
 * Procedural Jiangnan dark-timber plank doors (底层深木排门).
 */
export function createWoodDoorTexture(): THREE.CanvasTexture {
  const width = 512;
  const height = 512;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Failed to acquire 2D canvas context for wood door texture');
  }

  const rng = createRng(778123);

  ctx.fillStyle = '#2d231d';
  ctx.fillRect(0, 0, width, height);

  const leaves = 6;
  const leafW = width / leaves;

  for (let i = 0; i < leaves; i += 1) {
    const x = i * leafW;
    const tone = 48 + Math.round((rng() - 0.5) * 10);
    ctx.fillStyle = `rgb(${tone + 10}, ${tone}, ${tone - 6})`;
    ctx.fillRect(x + 3, 10, leafW - 6, height - 20);

    // Upper transom lattice strip
    const transomH = height * 0.22;
    ctx.fillStyle = '#bfb49f';
    ctx.fillRect(x + 10, 22, leafW - 20, transomH);
    ctx.strokeStyle = '#2b211c';
    ctx.lineWidth = 3;
    ctx.strokeRect(x + 10, 22, leafW - 20, transomH);
    ctx.beginPath();
    ctx.moveTo(x + leafW * 0.5, 22);
    ctx.lineTo(x + leafW * 0.5, 22 + transomH);
    ctx.moveTo(x + 10, 22 + transomH * 0.5);
    ctx.lineTo(x + leafW - 10, 22 + transomH * 0.5);
    ctx.stroke();

    // Recessed lower plank frame
    ctx.strokeStyle = '#231b17';
    ctx.lineWidth = 3.5;
    ctx.strokeRect(x + 10, 22 + transomH + 18, leafW - 20, height - transomH - 64);

    // Subtle aged-brass pull ring on center leaves
    if (i === 2 || i === 3) {
      ctx.strokeStyle = '#9c8353';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(x + leafW * 0.5, height * 0.56, 7, 0, Math.PI * 2);
      ctx.stroke();
    }
  }

  // Horizontal rail bars
  ctx.fillStyle = '#241c18';
  ctx.fillRect(0, 0, width, 12);
  ctx.fillRect(0, height - 14, width, 14);
  ctx.fillRect(0, height * 0.28, width, 10);

  addPaperGrain(ctx, width, height, rng, 1400, 0.55);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  texture.needsUpdate = true;
  return texture;
}
