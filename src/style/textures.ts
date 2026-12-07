import * as THREE from 'three';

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
