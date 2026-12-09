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

/**
 * Emissive mask aligned with createWoodLatticeWindowTexture:
 * only the paper panes glow warm amber at dusk/night while timber bars stay dark.
 */
export function createWoodLatticeEmissiveTexture(
  panels = 4,
): THREE.CanvasTexture {
  const width = 512;
  const height = 256;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Failed to acquire 2D canvas context for lattice emissive texture');
  }

  ctx.fillStyle = '#000000';
  ctx.fillRect(0, 0, width, height);

  const pad = 10;
  const panelW = (width - pad * 2) / panels;
  const panelH = height - pad * 2;

  for (let p = 0; p < panels; p += 1) {
    const px = pad + p * panelW;
    const py = pad;
    const skirtH = panelH * 0.22;
    const latticeTop = py + 5;
    const latticeH = panelH - skirtH - 6;
    const latticeLeft = px + 5;
    const latticeW = panelW - 10;

    // Warm indoor lamp glow gradient on Xuan-paper window panes
    const glowGrad = ctx.createRadialGradient(
      latticeLeft + latticeW * 0.5,
      latticeTop + latticeH * 0.65,
      8,
      latticeLeft + latticeW * 0.5,
      latticeTop + latticeH * 0.5,
      Math.max(latticeW, latticeH) * 0.85,
    );
    glowGrad.addColorStop(0, '#fff0cf');
    glowGrad.addColorStop(0.65, '#ead6ac');
    glowGrad.addColorStop(1, '#b5a17d');
    ctx.fillStyle = glowGrad;
    ctx.fillRect(latticeLeft, latticeTop, latticeW, latticeH);

    // Mask out dark wooden lattice bars in black so mullions remain crisp silhouettes
    ctx.strokeStyle = '#000000';
    ctx.lineWidth = 4.2;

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

    ctx.lineWidth = 3.2;
    ctx.strokeRect(
      latticeLeft + latticeW * 0.22,
      latticeTop + latticeH * 0.22,
      latticeW * 0.56,
      latticeH * 0.56,
    );

    ctx.lineWidth = 6;
    ctx.strokeRect(px + 2.5, py + 2.5, panelW - 5, panelH - 5);
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  texture.needsUpdate = true;
  return texture;
}

/**
 * Procedural alpha-masked drooping Jiangnan weeping willow frond (垂柳柳丝贴图).
 */
export function createWillowFrondTexture(): THREE.CanvasTexture {
  const width = 128;
  const height = 512;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Failed to acquire 2D canvas context for willow frond texture');
  }

  ctx.clearRect(0, 0, width, height);
  const rng = createRng(912041);

  const strands = [
    { x: width * 0.23, len: height * 0.88, sway: -6 },
    { x: width * 0.5, len: height * 0.97, sway: 4 },
    { x: width * 0.77, len: height * 0.85, sway: -3 },
  ];

  const leafTones = ['#6b8869', '#7d9a77', '#5c785c', '#8ea883', '#74906f'];

  for (const strand of strands) {
    ctx.strokeStyle = 'rgba(84, 102, 74, 0.88)';
    ctx.lineWidth = 1.9;
    ctx.beginPath();
    ctx.moveTo(strand.x, 4);
    ctx.quadraticCurveTo(
      strand.x + strand.sway,
      strand.len * 0.52,
      strand.x + strand.sway * 0.4,
      strand.len,
    );
    ctx.stroke();

    const leafPairs = 28;
    for (let i = 1; i <= leafPairs; i += 1) {
      const t = i / (leafPairs + 1);
      const y = 8 + t * (strand.len - 12);
      const curveX =
        strand.x +
        strand.sway * 2 * t * (1 - t) +
        strand.sway * 0.4 * t * t;

      const sizeScale = 0.65 + 0.45 * Math.sin(t * Math.PI);
      const leafLen = (15 + rng() * 8) * sizeScale;
      const leafW = (3.0 + rng() * 1.1) * sizeScale;

      for (const side of [-1, 1] as const) {
        if (rng() < 0.12) {
          continue;
        }
        const angle = side * (0.28 + rng() * 0.26) + Math.PI * 0.5;
        ctx.save();
        ctx.translate(curveX, y);
        ctx.rotate(angle - Math.PI * 0.5);
        ctx.fillStyle =
          leafTones[Math.floor(rng() * leafTones.length)] ?? '#74906f';
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.quadraticCurveTo(side * leafW, leafLen * 0.45, 0, leafLen);
        ctx.quadraticCurveTo(-side * leafW * 0.7, leafLen * 0.45, 0, 0);
        ctx.fill();
        ctx.restore();
      }
    }
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  texture.needsUpdate = true;
  return texture;
}

/**
 * Procedural alpha-masked pale-pink Jiangnan peach blossom sprig (淡粉桃花枝贴图).
 */
export function createPeachBlossomTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Failed to acquire 2D canvas context for peach blossom texture');
  }

  ctx.clearRect(0, 0, size, size);
  const rng = createRng(618307);

  ctx.strokeStyle = '#4c3b34';
  ctx.lineWidth = 3.2;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(size * 0.5, size * 0.96);
  ctx.quadraticCurveTo(size * 0.46, size * 0.56, size * 0.3, size * 0.18);
  ctx.moveTo(size * 0.48, size * 0.66);
  ctx.quadraticCurveTo(size * 0.64, size * 0.48, size * 0.82, size * 0.28);
  ctx.moveTo(size * 0.44, size * 0.48);
  ctx.quadraticCurveTo(size * 0.24, size * 0.42, size * 0.14, size * 0.34);
  ctx.stroke();

  ctx.fillStyle = '#7e9776';
  const leafSpots: Array<[number, number, number]> = [
    [0.36, 0.28, -0.5],
    [0.68, 0.36, 0.6],
    [0.24, 0.42, -0.9],
    [0.54, 0.56, 0.4],
  ];
  for (const [lx, ly, rot] of leafSpots) {
    ctx.save();
    ctx.translate(size * lx, size * ly);
    ctx.rotate(rot);
    ctx.beginPath();
    ctx.ellipse(0, -10, 4.5, 11, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  const blossomCenters: Array<[number, number, number]> = [
    [0.32, 0.22, 17],
    [0.44, 0.32, 19],
    [0.22, 0.36, 15],
    [0.58, 0.44, 18],
    [0.74, 0.31, 16],
    [0.82, 0.26, 14],
    [0.48, 0.6, 16],
    [0.34, 0.52, 15],
    [0.64, 0.56, 14],
    [0.28, 0.28, 13],
    [0.54, 0.28, 14],
  ];

  const petalPalette = ['#f2d2d7', '#eabbc3', '#f6dfe2', '#e4aeb8'];

  for (const [bx, by, rad] of blossomCenters) {
    const cx = size * bx;
    const cy = size * by;
    const baseRot = rng() * Math.PI * 2;
    for (let p = 0; p < 5; p += 1) {
      const a = baseRot + (p / 5) * Math.PI * 2;
      const px = cx + Math.cos(a) * rad * 0.54;
      const py = cy + Math.sin(a) * rad * 0.54;
      ctx.fillStyle =
        petalPalette[Math.floor(rng() * petalPalette.length)] ?? '#f2d2d7';
      ctx.beginPath();
      ctx.ellipse(px, py, rad * 0.46, rad * 0.34, a, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = '#c47b83';
    ctx.beginPath();
    ctx.arc(cx, cy, rad * 0.16, 0, Math.PI * 2);
    ctx.fill();
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  texture.needsUpdate = true;
  return texture;
}

/**
 * Soft radial warm glow texture for night water reflections & river lantern halos.
 */
export function createSoftGlowTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Failed to acquire 2D canvas context for soft glow texture');
  }

  const half = size * 0.5;
  const grad = ctx.createRadialGradient(half, half, 2, half, half, half);
  grad.addColorStop(0.0, 'rgba(255, 224, 162, 0.92)');
  grad.addColorStop(0.32, 'rgba(244, 186, 108, 0.46)');
  grad.addColorStop(0.68, 'rgba(222, 140, 76, 0.14)');
  grad.addColorStop(1.0, 'rgba(222, 140, 76, 0.0)');

  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.needsUpdate = true;
  return texture;
}
