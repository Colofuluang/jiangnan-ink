import * as THREE from 'three';
import { attachInkEdges, createMatteMaterial } from '../scene/inkHelper';
import { STAGE_LAYOUT } from '../scene/layout';
import { INK_PALETTE, TimeOfDay } from '../style/palette';
import { createWoodLatticeEmissiveTexture } from '../style/step3Textures';
import {
  createRoofTileTexture,
  createWhiteWallTexture,
  createWoodLatticeWindowTexture,
} from '../style/textures';

export interface PagodaController {
  group: THREE.Group;
  setTimeOfDay: (timeOfDay: TimeOfDay) => void;
  setFocusGlowBoost: (boost: number) => void;
}

export interface PagodaMaterials {
  stoneLightMat: THREE.MeshStandardMaterial;
  stoneMidMat: THREE.MeshStandardMaterial;
  stoneDarkMat: THREE.MeshStandardMaterial;
  wallMat: THREE.MeshStandardMaterial;
  darkWoodMat: THREE.MeshStandardMaterial;
  bracketWoodMat: THREE.MeshStandardMaterial;
  windowMat: THREE.MeshStandardMaterial;
  ridgeWhiteMat: THREE.MeshStandardMaterial;
  slateMat: THREE.MeshStandardMaterial;
  goldMat: THREE.MeshStandardMaterial;
  baseTileTex: THREE.CanvasTexture;
}

export function createPagodaMaterials(): PagodaMaterials {
  const baseTileTex = createRoofTileTexture(1, 1);
  return {
    stoneLightMat: createMatteMaterial({
      color: '#a3aaab',
      roughness: 0.92,
    }),
    stoneMidMat: createMatteMaterial({
      color: INK_PALETTE.bluestoneMid,
      roughness: 0.94,
    }),
    stoneDarkMat: createMatteMaterial({
      color: INK_PALETTE.bluestoneDark,
      roughness: 0.95,
    }),
    wallMat: createMatteMaterial({
      color: '#f2ece1',
      map: createWhiteWallTexture(2, 1),
      roughness: 0.95,
    }),
    darkWoodMat: createMatteMaterial({
      color: '#342721',
      roughness: 0.88,
    }),
    bracketWoodMat: createMatteMaterial({
      color: '#4b382e',
      roughness: 0.88,
    }),
    windowMat: new THREE.MeshStandardMaterial({
      map: createWoodLatticeWindowTexture(2),
      emissive: new THREE.Color('#f2ba6e'),
      emissiveMap: createWoodLatticeEmissiveTexture(2),
      emissiveIntensity: 0,
      roughness: 0.86,
      metalness: 0,
    }),
    ridgeWhiteMat: createMatteMaterial({
      color: '#e3dfd6',
      roughness: 0.9,
    }),
    slateMat: createMatteMaterial({
      color: '#3a434a',
      roughness: 0.88,
    }),
    goldMat: new THREE.MeshStandardMaterial({
      color: '#caa356',
      roughness: 0.38,
      metalness: 0.68,
    }),
    baseTileTex,
  };
}

/**
 * Builds a carved bluestone octagonal Sumeru pedestal (青石须弥座基台)
 * with lower plinth, recessed waist, upper lotus flare, balustrade, and 4 stone stairs.
 */
function createSumeruPedestal(mats: PagodaMaterials): {
  group: THREE.Group;
  topY: number;
} {
  const group = new THREE.Group();
  let curY = 0;

  // Lower plinth (下枋)
  const lowerH = 0.56;
  const lower = new THREE.Mesh(
    new THREE.CylinderGeometry(4.52, 4.72, lowerH, 8),
    mats.stoneMidMat,
  );
  lower.position.y = curY + lowerH * 0.5;
  lower.castShadow = true;
  lower.receiveShadow = true;
  attachInkEdges(lower, 20, 0.34);
  group.add(lower);
  curY += lowerH;

  // Recessed Sumeru waist (束腰)
  const waistH = 0.54;
  const waist = new THREE.Mesh(
    new THREE.CylinderGeometry(4.12, 4.18, waistH, 8),
    mats.stoneDarkMat,
  );
  waist.position.y = curY + waistH * 0.5;
  waist.castShadow = true;
  waist.receiveShadow = true;
  attachInkEdges(waist, 20, 0.34);
  group.add(waist);
  curY += waistH;

  // Upper lotus-petal flaring cornice (上枭 / 仰莲)
  const flareH = 0.36;
  const flare = new THREE.Mesh(
    new THREE.CylinderGeometry(4.56, 4.16, flareH, 8),
    mats.stoneLightMat,
  );
  flare.position.y = curY + flareH * 0.5;
  flare.castShadow = true;
  flare.receiveShadow = true;
  attachInkEdges(flare, 20, 0.36);
  group.add(flare);
  curY += flareH;

  // Octagonal stone terrace balustrade (围栏望柱)
  const railR = 4.28;
  for (let i = 0; i < 8; i += 1) {
    const a0 = (i / 8) * Math.PI * 2 + Math.PI / 8;
    const a1 = ((i + 1) / 8) * Math.PI * 2 + Math.PI / 8;

    const px = Math.cos(a0) * railR;
    const pz = Math.sin(a0) * railR;

    const post = new THREE.Mesh(
      new THREE.BoxGeometry(0.2, 0.68, 0.2),
      mats.stoneLightMat,
    );
    post.position.set(px, curY + 0.34, pz);
    post.castShadow = true;
    attachInkEdges(post, 24, 0.36);
    group.add(post);

    // Leave cardinal stair openings clear on the ±X faces (i === 3 and i === 7)
    if (i === 3 || i === 7) {
      continue;
    }

    const nx = Math.cos(a1) * railR;
    const nz = Math.sin(a1) * railR;
    const midX = (px + nx) * 0.5;
    const midZ = (pz + nz) * 0.5;
    const segLen = Math.hypot(nx - px, nz - pz) - 0.16;
    const segAngle = Math.atan2(nz - pz, nx - px);

    const rail = new THREE.Mesh(
      new THREE.BoxGeometry(segLen, 0.44, 0.12),
      mats.stoneMidMat,
    );
    rail.position.set(midX, curY + 0.24, midZ);
    rail.rotation.y = -segAngle;
    rail.castShadow = true;
    attachInkEdges(rail, 26, 0.32);
    group.add(rail);
  }

  // Two cardinal stone access stairs anchoring pedestal onto the islet pad
  for (const angle of [Math.PI * 0.5, -Math.PI * 0.5] as const) {
    const stairGroup = new THREE.Group();
    stairGroup.rotation.y = angle;
    for (let s = 0; s < 4; s += 1) {
      const sh = curY * ((4 - s) / 4);
      const step = new THREE.Mesh(
        new THREE.BoxGeometry(1.48, sh, 0.32),
        mats.stoneLightMat,
      );
      step.position.set(0, sh * 0.5, 4.35 + s * 0.3);
      step.castShadow = true;
      step.receiveShadow = true;
      attachInkEdges(step, 28, 0.32);
      stairGroup.add(step);
    }
    group.add(stairGroup);
  }

  return { group, topY: curY };
}

/**
 * Evaluates a point on a single octagonal flying-eave roof sector with concave Chinese curve
 * (举折) and graceful upturned corners (翘角飞檐).
 */
function evalOctagonEavePoint(
  a0: number,
  a1: number,
  u: number,
  t: number,
  innerR: number,
  outerR: number,
  heightDrop: number,
  cornerLift: number,
  cornerFlare: number,
): THREE.Vector3 {
  const x0 = Math.cos(a0);
  const z0 = Math.sin(a0);
  const x1 = Math.cos(a1);
  const z1 = Math.sin(a1);

  // Linear interpolation along the octagonal chord preserves crisp 8-sided plan
  const dirX = x0 + (x1 - x0) * u;
  const dirZ = z0 + (z1 - z0) * u;

  // Corner factor peaks at u=0 and u=1 (the 8 octagonal hip ribs)
  const edgeDist = Math.abs(u - 0.5) * 2; // 0 at mid-face, 1 at corners
  const cornerWeight = Math.pow(edgeDist, 2.3);

  // Radial flare near corners + outward extension
  const radialT = Math.pow(t, 1.0);
  const r =
    innerR + (outerR - innerR) * radialT + cornerFlare * cornerWeight * Math.pow(t, 2.2);

  // Concave roof profile: steeper near the core, flattening then curling up at the corners
  const curveDrop = heightDrop * (1 - Math.pow(1 - t, 1.65));
  const upturn = cornerLift * cornerWeight * Math.pow(t, 2.6);

  return new THREE.Vector3(dirX * r, -curveDrop + upturn, dirZ * r);
}

/**
 * Builds a wide overhanging octagonal flying-eave roof tier (宽大出挑翘角黛瓦飞檐)
 * with custom BufferGeometry, vertical tile UVs on all 8 slopes, dark timber soffit,
 * and 8 crisp light-grey upturned hip ridges (垂脊).
 */
function createOctagonalFlyingEave(
  innerR: number,
  outerR: number,
  heightDrop: number,
  cornerLift: number,
  cornerFlare: number,
  mats: PagodaMaterials,
  isSpireCap = false,
): THREE.Group {
  const group = new THREE.Group();
  const uSteps = 6;
  const tSteps = 6;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  const slopeLength = Math.hypot(outerR - innerR, heightDrop);
  const faceWidthAvg = 2 * ((innerR + outerR) * 0.5) * Math.sin(Math.PI / 8);

  let vertOffset = 0;

  for (let face = 0; face < 8; face += 1) {
    const a0 = (face / 8) * Math.PI * 2 + Math.PI / 8;
    const a1 = ((face + 1) / 8) * Math.PI * 2 + Math.PI / 8;

    for (let it = 0; it <= tSteps; it += 1) {
      const t = it / tSteps;
      for (let iu = 0; iu <= uSteps; iu += 1) {
        const u = iu / uSteps;
        const p = evalOctagonEavePoint(
          a0,
          a1,
          u,
          t,
          innerR,
          outerR,
          heightDrop,
          cornerLift,
          cornerFlare,
        );
        positions.push(p.x, p.y, p.z);
        // u runs horizontally along the octagonal eave face, v runs down the roof slope
        uvs.push(u, t);
      }
    }

    const rowStride = uSteps + 1;
    for (let it = 0; it < tSteps; it += 1) {
      for (let iu = 0; iu < uSteps; iu += 1) {
        const v00 = vertOffset + it * rowStride + iu;
        const v10 = v00 + 1;
        const v01 = v00 + rowStride;
        const v11 = v01 + 1;
        indices.push(v00, v10, v01);
        indices.push(v10, v11, v01);
      }
    }

    vertOffset += (tSteps + 1) * (uSteps + 1);
  }

  const roofGeo = new THREE.BufferGeometry();
  roofGeo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  roofGeo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  roofGeo.setIndex(indices);
  roofGeo.computeVertexNormals();

  const tileTex = mats.baseTileTex.clone();
  tileTex.repeat.set(
    Math.max(0.75, faceWidthAvg / 2.2),
    Math.max(0.65, slopeLength / 2.0),
  );
  tileTex.needsUpdate = true;

  const roofTopMat = createMatteMaterial({
    map: tileTex,
    roughness: 0.86,
    side: THREE.DoubleSide,
  });

  const roofMesh = new THREE.Mesh(roofGeo, roofTopMat);
  roofMesh.castShadow = true;
  roofMesh.receiveShadow = true;
  group.add(roofMesh);

  // Dark-timber soffit underside shell slightly below the tiled roof surface
  const soffitMesh = new THREE.Mesh(roofGeo, mats.darkWoodMat);
  soffitMesh.position.y = -0.09;
  soffitMesh.scale.set(0.992, 1, 0.992);
  soffitMesh.receiveShadow = true;
  group.add(soffitMesh);

  // 8 crisp light-grey/white upturned hip ridges (八角垂脊与翘角)
  for (let corner = 0; corner < 8; corner += 1) {
    const angle = (corner / 8) * Math.PI * 2 + Math.PI / 8;
    const pts: THREE.Vector3[] = [];
    for (let s = 0; s <= 8; s += 1) {
      const t = s / 8;
      const p = evalOctagonEavePoint(
        angle,
        angle + Math.PI / 4,
        0,
        t,
        innerR,
        outerR,
        heightDrop,
        cornerLift,
        cornerFlare,
      );
      p.y += 0.06;
      pts.push(p);
    }

    const ridgeCurve = new THREE.CatmullRomCurve3(pts);
    const ridgeTube = new THREE.Mesh(
      new THREE.TubeGeometry(ridgeCurve, 10, isSpireCap ? 0.06 : 0.055, 6, false),
      mats.ridgeWhiteMat,
    );
    ridgeTube.castShadow = true;
    group.add(ridgeTube);

    // Tiny dark-slate upturned corner ornament tip (翘角脊尖)
    const tipPos = pts[pts.length - 1];
    if (tipPos) {
      const tip = new THREE.Mesh(
        new THREE.ConeGeometry(0.065, 0.24, 5),
        mats.slateMat,
      );
      tip.position.set(tipPos.x * 1.015, tipPos.y + 0.1, tipPos.z * 1.015);
      tip.rotation.z = -Math.cos(angle) * 0.42;
      tip.rotation.x = Math.sin(angle) * 0.42;
      tip.castShadow = true;
      group.add(tip);
    }
  }

  return group;
}

/**
 * Builds the tall, slender golden-bronze Buddhist finial (金色相轮宝葫芦塔刹).
 */
function createGoldenFinial(mats: PagodaMaterials): THREE.Group {
  const finial = new THREE.Group();
  let y = 0;

  // Octagonal upturned lotus finial base (覆钵刹座)
  const base = new THREE.Mesh(
    new THREE.CylinderGeometry(0.42, 0.62, 0.42, 8),
    mats.goldMat,
  );
  base.position.y = y + 0.21;
  base.castShadow = true;
  finial.add(base);
  y += 0.42;

  // Slender central golden spire mast (刹杆)
  const mastH = 3.95;
  const mast = new THREE.Mesh(
    new THREE.CylinderGeometry(0.045, 0.11, mastH, 10),
    mats.goldMat,
  );
  mast.position.y = y + mastH * 0.5;
  mast.castShadow = true;
  finial.add(mast);

  // 7 stacked diminishing golden rings (七重相轮)
  const ringCount = 7;
  for (let i = 0; i < ringCount; i += 1) {
    const t = i / (ringCount - 1);
    const ringR = 0.34 - t * 0.16;
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(ringR, 0.045, 8, 16),
      mats.goldMat,
    );
    ring.rotation.x = Math.PI / 2;
    ring.position.y = y + 0.35 + i * 0.31;
    ring.castShadow = true;
    finial.add(ring);
  }

  // Upper decorative canopy disc (宝盖)
  const canopy = new THREE.Mesh(
    new THREE.ConeGeometry(0.32, 0.22, 8),
    mats.goldMat,
  );
  canopy.position.y = y + 2.68;
  finial.add(canopy);

  // Double-gourd golden treasure pearl (宝葫芦顶珠)
  const lowerBulb = new THREE.Mesh(
    new THREE.SphereGeometry(0.2, 12, 10),
    mats.goldMat,
  );
  lowerBulb.scale.set(1.0, 1.15, 1.0);
  lowerBulb.position.y = y + 3.04;
  finial.add(lowerBulb);

  const upperBulb = new THREE.Mesh(
    new THREE.SphereGeometry(0.14, 12, 10),
    mats.goldMat,
  );
  upperBulb.scale.set(1.0, 1.25, 1.0);
  upperBulb.position.y = y + 3.38;
  finial.add(upperBulb);

  const needle = new THREE.Mesh(
    new THREE.ConeGeometry(0.055, 0.62, 8),
    mats.goldMat,
  );
  needle.position.y = y + 3.82;
  finial.add(needle);

  return finial;
}

export function buildOctagonalPagodaGroup(
  mats: PagodaMaterials,
): THREE.Group {
  const pagoda = new THREE.Group();
  pagoda.name = 'distant-octagonal-pagoda';

  // 1. Carved bluestone octagonal Sumeru pedestal (青石须弥座基台)
  const pedestal = createSumeruPedestal(mats);
  pagoda.add(pedestal.group);

  let curY = pedestal.topY;

  // 2. 7 tapering octagonal stories with wide overhanging upturned eaves
  const tierSpecs = [
    { bodyR: 3.18, storyH: 2.75, eaveR: 5.15, drop: 1.08, lift: 0.48, flare: 0.36 },
    { bodyR: 2.86, storyH: 2.42, eaveR: 4.72, drop: 0.98, lift: 0.46, flare: 0.34 },
    { bodyR: 2.56, storyH: 2.18, eaveR: 4.30, drop: 0.90, lift: 0.44, flare: 0.32 },
    { bodyR: 2.28, storyH: 1.98, eaveR: 3.90, drop: 0.84, lift: 0.42, flare: 0.30 },
    { bodyR: 2.02, storyH: 1.80, eaveR: 3.52, drop: 0.78, lift: 0.40, flare: 0.28 },
    { bodyR: 1.78, storyH: 1.64, eaveR: 3.18, drop: 0.72, lift: 0.38, flare: 0.26 },
    { bodyR: 1.56, storyH: 1.50, eaveR: 2.86, drop: 0.68, lift: 0.36, flare: 0.24 },
  ];

  for (let idx = 0; idx < tierSpecs.length; idx += 1) {
    const spec = tierSpecs[idx];
    if (!spec) {
      continue;
    }

    const tierGroup = new THREE.Group();
    tierGroup.position.y = curY;

    // Whitewashed octagonal pagoda core wall
    const core = new THREE.Mesh(
      new THREE.CylinderGeometry(spec.bodyR * 0.97, spec.bodyR, spec.storyH, 8),
      mats.wallMat,
    );
    core.rotation.y = Math.PI / 8;
    core.position.y = spec.storyH * 0.5;
    core.castShadow = true;
    core.receiveShadow = true;
    attachInkEdges(core, 22, 0.24);
    tierGroup.add(core);

    // 8 dark-timber corner columns (倚柱)
    for (let c = 0; c < 8; c += 1) {
      const a = (c / 8) * Math.PI * 2 + Math.PI / 8;
      const col = new THREE.Mesh(
        new THREE.CylinderGeometry(0.085, 0.095, spec.storyH, 6),
        mats.darkWoodMat,
      );
      col.position.set(
        Math.cos(a) * (spec.bodyR * 0.985),
        spec.storyH * 0.5,
        Math.sin(a) * (spec.bodyR * 0.985),
      );
      tierGroup.add(col);
    }

    // 8 face doorways / lattice niches (券门与花窗)
    const apothem = spec.bodyR * Math.cos(Math.PI / 8);
    const faceW = 2 * spec.bodyR * Math.sin(Math.PI / 8);
    for (let f = 0; f < 8; f += 1) {
      const midA = (f / 8) * Math.PI * 2 + Math.PI / 4;
      const isDoor = f % 2 === 0;
      const openW = faceW * (isDoor ? 0.36 : 0.32);
      const openH = spec.storyH * (isDoor ? 0.58 : 0.44);

      const frame = new THREE.Mesh(
        new THREE.BoxGeometry(openW + 0.12, openH + 0.1, 0.1),
        mats.darkWoodMat,
      );
      const centerY = isDoor ? openH * 0.5 + 0.06 : spec.storyH * 0.48;
      frame.position.set(
        Math.cos(midA) * (apothem + 0.02),
        centerY,
        Math.sin(midA) * (apothem + 0.02),
      );
      frame.rotation.y = -midA + Math.PI / 2;
      tierGroup.add(frame);

      const inset = new THREE.Mesh(
        new THREE.BoxGeometry(openW, openH, 0.06),
        isDoor ? mats.bracketWoodMat : mats.windowMat,
      );
      inset.position.set(
        Math.cos(midA) * (apothem + 0.05),
        centerY,
        Math.sin(midA) * (apothem + 0.05),
      );
      inset.rotation.y = -midA + Math.PI / 2;
      tierGroup.add(inset);
    }

    // Dark-timber dougong bracket frieze (斗拱层) supporting the wide eaves
    const dougong = new THREE.Mesh(
      new THREE.CylinderGeometry(
        spec.bodyR * 1.12,
        spec.bodyR * 0.99,
        0.28,
        8,
      ),
      mats.bracketWoodMat,
    );
    dougong.rotation.y = Math.PI / 8;
    dougong.position.y = spec.storyH - 0.14;
    tierGroup.add(dougong);

    // Wide overhanging upturned octagonal flying eaves (宽大出挑翘角黛瓦飞檐)
    if (idx < tierSpecs.length - 1) {
      const eave = createOctagonalFlyingEave(
        spec.bodyR * 0.94,
        spec.eaveR,
        spec.drop,
        spec.lift,
        spec.flare,
        mats,
        false,
      );
      eave.position.y = spec.storyH + 0.14;
      tierGroup.add(eave);
    } else {
      // Topmost 7th tier: taller octagonal pyramidal spire roof (八角攒尖顶)
      const spireRoof = createOctagonalFlyingEave(
        0.18,
        spec.eaveR + 0.15,
        2.38,
        0.44,
        0.3,
        mats,
        true,
      );
      spireRoof.position.y = spec.storyH + 1.85;
      tierGroup.add(spireRoof);
    }

    pagoda.add(tierGroup);
    curY += spec.storyH;
  }

  // 3. Tall slender golden Buddhist finial (金色相轮宝葫芦塔刹)
  const finial = createGoldenFinial(mats);
  finial.position.y = curY + 1.82;
  pagoda.add(finial);

  return pagoda;
}

export function createOctagonalPagoda(
  scene: THREE.Scene,
  initialTime: TimeOfDay = 'day',
): PagodaController {
  const mats = createPagodaMaterials();
  const pagoda = buildOctagonalPagodaGroup(mats);
  const { pagodaIslet } = STAGE_LAYOUT;
  // Snap cleanly onto the octagonal stone foundation pad created in canal.ts (topY + 0.22)
  const baseY = pagodaIslet.topY + 0.22;
  pagoda.position.set(pagodaIslet.x, baseY, pagodaIslet.z);

  let currentTime: TimeOfDay = initialTime;
  let glowBoost = 0;

  const applyGlow = (): void => {
    const base =
      currentTime === 'day' ? 0 : currentTime === 'dusk' ? 0.35 : 0.72;
    mats.windowMat.emissiveIntensity = base + glowBoost * 0.55;
  };

  const setTimeOfDay = (timeOfDay: TimeOfDay): void => {
    currentTime = timeOfDay;
    applyGlow();
  };

  const setFocusGlowBoost = (boost: number): void => {
    glowBoost = Math.max(0, Math.min(1, boost));
    applyGlow();
  };

  setTimeOfDay(initialTime);
  scene.add(pagoda);
  return { group: pagoda, setTimeOfDay, setFocusGlowBoost };
}
