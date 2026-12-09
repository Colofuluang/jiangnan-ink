import * as THREE from 'three';
import { createMatteMaterial } from '../scene/inkHelper';
import { STAGE_LAYOUT } from '../scene/layout';
import { INK_PALETTE } from '../style/palette';
import { CELL_SIZE } from '../world/grid';
import type { ResolvedJiangnanBuilding } from '../world/resolver';
import {
  buildJiangnanHouse, buildTimberBalcony, createEaveLantern,
  resolveHouseVariantView, type SharedHouseMaterials, type HouseAnchorCoord,
} from './houses';

type Point = readonly [number, number, number];

function box(root: THREE.Group, size: Point, at: Point, mat: THREE.Material, name = ''): THREE.Mesh {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(...size), mat);
  mesh.name = name; mesh.position.set(...at);
  mesh.castShadow = mesh.receiveShadow = true; root.add(mesh); return mesh;
}

function curve(root: THREE.Group, points: Point[], radius: number, mat: THREE.Material): void {
  const path = new THREE.CatmullRomCurve3(points.map(p => new THREE.Vector3(...p)));
  const mesh = new THREE.Mesh(new THREE.TubeGeometry(path, Math.max(12, points.length * 5), radius, 6, false), mat);
  mesh.castShadow = mesh.receiveShadow = true; root.add(mesh);
}

/** Physical UVs keep the small grey tiles equally sized on every roof form. */
function patch(root: THREE.Group, name: string, at: (u: number, v: number) => Point,
  width: number, depth: number, material: THREE.Material, underside: THREE.Material, nu = 24, nv = 20): THREE.Mesh {
  const positions: number[] = [], uv: number[] = [], indices: number[] = [];
  for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
    positions.push(...at(i / nu, j / nv)); uv.push(i / nu * width / 3.2, j / nv * depth / 2.5);
  }
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
    const a = j * (nu + 1) + i, b = a + 1, c = a + nu + 1, d = c + 1;
    indices.push(a, c, b, b, c, d);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  for (let i = 0; i < indices.length; i += 3) {
    const a = indices[i]! * 3, b = indices[i + 1]! * 3, c = indices[i + 2]! * 3;
    const normalY = (positions[b + 2]! - positions[a + 2]!) * (positions[c]! - positions[a]!) - (positions[b]! - positions[a]!) * (positions[c + 2]! - positions[a + 2]!);
    if (normalY < 0) [indices[i + 1], indices[i + 2]] = [indices[i + 2]!, indices[i + 1]!];
  }
  geo.setIndex(indices); geo.computeVertexNormals();
  const mesh = new THREE.Mesh(geo, material); mesh.name = name;
  mesh.castShadow = mesh.receiveShadow = true; root.add(mesh);
  const undersideGeo = geo.clone().translate(0, -0.11, 0);
  const reverse = [...indices];
  for (let i = 0; i < reverse.length; i += 3) [reverse[i + 1], reverse[i + 2]] = [reverse[i + 2]!, reverse[i + 1]!];
  undersideGeo.setIndex(reverse); undersideGeo.computeVertexNormals();
  const soffit = new THREE.Mesh(undersideGeo, underside); soffit.name = `${name}-soffit`;
  soffit.castShadow = soffit.receiveShadow = true; root.add(soffit);
  return mesh;
}

function tileMaterial(mats: ReturnType<typeof resolveHouseVariantView>): THREE.MeshStandardMaterial {
  return createMatteMaterial({ map: mats.baseTileTex, color: mats.slopeTint, roughness: 0.91, side: THREE.DoubleSide, seasonalRole: 'roof' });
}

/** 卷棚: smooth round crown, open flush ends, no hard main ridge. */
function barrelRoof(
  root: THREE.Group,
  mats: ReturnType<typeof resolveHouseVariantView>,
  connectLeft = false,
  connectRight = false,
): void {
  const half = CELL_SIZE / 2, depth = 3.6;
  const roofY = (z: number): number => 3.38 + 0.92 * Math.cos(z / (depth / 2) * Math.PI / 2);
  patch(root, 'barrel-vault-roof', (u, v) => {
    const z = (v - 0.5) * depth;
    return [(u - 0.5) * CELL_SIZE, roofY(z), z];
  }, CELL_SIZE, depth, tileMaterial(mats), mats.darkWoodMat);
  const endXs: number[] = [];
  if (!connectLeft) endXs.push(-half + 0.065);
  if (!connectRight) endXs.push(half - 0.065);
  for (const x of endXs) {
    curve(root, Array.from({ length: 17 }, (_, i) => {
      const z = -depth / 2 + depth * i / 16; return [x, roofY(z) + 0.045, z] as Point;
    }), 0.055, mats.slateCapMat);
  }
  for (const z of [-depth / 2, depth / 2]) box(root, [CELL_SIZE, 0.14, 0.13], [0, 3.29, z], mats.darkWoodMat);
}

function beautyBench(root: THREE.Group, length: number, z: number, mats: SharedHouseMaterials): void {
  box(root, [length, 0.14, 0.42], [0, 0.93, z - 0.13], mats.darkWoodMat, 'beauty-bench-seat');
  box(root, [length, 0.12, 0.13], [0, 1.67, z + 0.15], mats.darkWoodMat);
  const count = Math.ceil(length / 0.45);
  for (let i = 0; i <= count; i++) {
    const back = box(root, [0.07, 0.78, 0.09], [-length / 2 + i * length / count, 1.29, z + 0.04], mats.woodTrimMat);
    back.rotation.x = 0.3;
  }
}

/** 歇山: four curved lower hip skirts, upper gable slopes, main/verge/hip ridges. */
function stageRoof(root: THREE.Group, mats: ReturnType<typeof resolveHouseVariantView>): void {
  const roof = new THREE.Group(); roof.name = 'hip-and-gable-roof'; root.add(roof);
  const tile = tileMaterial(mats);
  const upperX = 1.5, upperZ = 0.95, outerX = 3.25, outerZ = 2.65;
  const eave = 3.55, shoulder = 4.55, peak = 5.55;
  const edge = (a: Point, b: Point, u: number): Point => [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u, a[2] + (b[2] - a[2]) * u];
  const corners: Point[] = [[-outerX, eave + 0.34, outerZ], [outerX, eave + 0.34, outerZ], [outerX, eave + 0.34, -outerZ], [-outerX, eave + 0.34, -outerZ]];
  const inner: Point[] = [[-upperX, shoulder, upperZ], [upperX, shoulder, upperZ], [upperX, shoulder, -upperZ], [-upperX, shoulder, -upperZ]];
  for (let side = 0; side < 4; side++) {
    const next = (side + 1) % 4;
    patch(roof, 'hip-skirt', (u, v) => {
      const a = edge(inner[side]!, inner[next]!, u), b = edge(corners[side]!, corners[next]!, u);
      const y = shoulder + (eave - shoulder) * v + 0.28 * v ** 5 + 0.23 * (Math.abs(u - 0.5) * 2) ** 5 * v ** 3;
      return [a[0] + (b[0] - a[0]) * v, y, a[2] + (b[2] - a[2]) * v];
    }, side % 2 ? outerZ * 2 : outerX * 2, 2.6, tile, mats.darkWoodMat);
    curve(roof, [inner[side]!, [inner[side]![0] * 1.5, 4.0, inner[side]![2] * 1.6], corners[side]!], 0.065, mats.slateCapMat);
    const a = corners[side]!, b = corners[next]!;
    curve(roof, [a, [(a[0] + b[0]) / 2, eave + 0.28, (a[2] + b[2]) / 2], b], 0.07, mats.slateCapMat);
  }
  for (const sign of [-1, 1]) {
    patch(roof, 'upper-gable-slope', (u, v) => [(u - 0.5) * upperX * 2, peak - (peak - shoulder) * v, sign * upperZ * v], upperX * 2, 1.5, tile, mats.darkWoodMat);
    for (const sx of [-1, 1]) curve(roof, [[sx * upperX, peak + 0.04, 0], [sx * upperX, shoulder + 0.06, sign * upperZ]], 0.065, mats.ridgeWhiteMat);
  }
  // Triangular end gables are confined above the four broad hip slopes.
  for (const sign of [-1, 1]) {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute([sign * upperX, shoulder, -upperZ, sign * upperX, peak, 0, sign * upperX, shoulder, upperZ], 3));
    geometry.computeVertexNormals();
    const gable = new THREE.Mesh(geometry, createMatteMaterial({ color: '#ded7c9', side: THREE.DoubleSide }));
    roof.add(gable);
  }
  curve(roof, [[-upperX - 0.16, peak + 0.24, 0], [-upperX * 0.6, peak + 0.12, 0], [upperX * 0.6, peak + 0.12, 0], [upperX + 0.16, peak + 0.24, 0]], 0.11, mats.ridgeWhiteMat);
}

function pavilion(root: THREE.Group, sides: 4 | 6, mats: ReturnType<typeof resolveHouseVariantView>): void {
  const radius = sides === 4 ? 3.45 : 3.25, columnRadius = sides === 4 ? 2.12 : 2.05;
  const rotation = sides === 4 ? Math.PI / 4 : Math.PI / 6;
  const base = new THREE.Mesh(new THREE.CylinderGeometry(2.85, 3.0, 0.32, sides), mats.plinthMat);
  base.rotation.y = rotation; base.position.y = 0.14; base.receiveShadow = true; root.add(base);
  const tile = tileMaterial(mats);
  const ratio = columnRadius / radius;
  const columnTop = 5.0 - 1.95 * ratio ** 0.72 + 0.68 * ratio ** 6 - 0.08;
  for (let i = 0; i < sides; i++) {
    const a = rotation + i / sides * Math.PI * 2, b = rotation + (i + 1) / sides * Math.PI * 2;
    const px = Math.cos(a) * columnRadius, pz = Math.sin(a) * columnRadius;
    const column = new THREE.Mesh(new THREE.CylinderGeometry(0.105, 0.13, columnTop - 0.31, 10), mats.darkWoodMat);
    column.name = 'pavilion-column'; column.position.set(px, (columnTop + 0.31) / 2, pz); column.castShadow = true; root.add(column);
    const foot = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.25, 0.28, 8), mats.plinthMat);
    foot.position.set(px, 0.45, pz); root.add(foot);
    const at = (u: number, v: number): Point => {
      const x = (Math.cos(a) * (1 - u) + Math.cos(b) * u) * radius;
      const z = (Math.sin(a) * (1 - u) + Math.sin(b) * u) * radius;
      const corner = (Math.abs(u - 0.5) * 2) ** 4;
      return [x * v, 5.0 - 1.95 * v ** 0.72 + (0.38 + 0.30 * corner) * v ** 6, z * v];
    };
    patch(root, 'pyramidal-tile-roof', at, 2 * radius * Math.sin(Math.PI / sides), 3.8, tile, mats.darkWoodMat);
    curve(root, [at(0, 0.02), at(0, 0.35), at(0, 0.7), at(0, 1)].map(([x,y,z]) => [x,y + 0.06,z]), 0.055, mats.slateCapMat);
    curve(root, [at(0, 1), at(0.5, 1), at(1, 1)], 0.06, mats.slateCapMat);
    const nx = Math.cos(b) * columnRadius, nz = Math.sin(b) * columnRadius;
    const beam = box(root, [Math.hypot(nx - px, nz - pz) + 0.25, 0.22, 0.18], [(px + nx) / 2, columnTop - 0.12, (pz + nz) / 2], mats.darkWoodMat);
    beam.rotation.y = -Math.atan2(nz - pz, nx - px);
    // Leave the canal-facing opening free; low stone seats keep the other bays transparent.
    if (i !== 0 && i !== sides - 1) {
      const bench = box(root, [Math.hypot(nx - px, nz - pz) - 0.35, 0.17, 0.4], [(px + nx) / 2, 0.89, (pz + nz) / 2], mats.plinthMat);
      bench.rotation.y = beam.rotation.y;
      for (const t of [0.25, 0.75]) box(root, [0.3, 0.45, 0.32], [px + (nx - px) * t, 0.58, pz + (nz - pz) * t], mats.plinthMat);
    }
  }
  const knob = new THREE.Mesh(new THREE.SphereGeometry(0.17, 12, 10), mats.slateCapMat);
  knob.position.y = 5.23; root.add(knob);
  const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.10, 0.24, 0.22, sides), mats.slateCapMat);
  cap.position.y = 5.08; root.add(cap);
  box(root, [2 * columnRadius * Math.cos(Math.PI / sides), 0.22, 0.16], [0, columnTop - 0.12, 0], mats.darkWoodMat, 'pavilion-crossbeam');
  suspendedLantern(root, 0, 2.65, 0, columnTop - 0.23, mats);
}

function suspendedLantern(root: THREE.Group, x: number, y: number, z: number, ceiling: number, mats: SharedHouseMaterials): void {
  root.add(createEaveLantern(x, y, z, mats));
  const bottom = y + 0.29;
  if (ceiling > bottom) box(root, [0.018, ceiling - bottom, 0.018], [x, (bottom + ceiling) / 2, z], mats.darkWoodMat, 'lantern-suspension');
}

function wineBanner(root: THREE.Group, mats: SharedHouseMaterials): void {
  const canvas = document.createElement('canvas'); canvas.width = 256; canvas.height = 640;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#ece2cc'; ctx.fillRect(0, 0, 256, 640);
  // Restrained mineral pigment framing: ochre outer hem + azurite inner rule + cinnabar seal
  ctx.fillStyle = INK_PALETTE.mineralCinnabar;
  ctx.fillRect(0, 0, 256, 36);
  ctx.fillRect(0, 604, 256, 36);
  ctx.strokeStyle = INK_PALETTE.mineralOchre; ctx.lineWidth = 12; ctx.strokeRect(12, 42, 232, 556);
  ctx.strokeStyle = INK_PALETTE.mineralAzurite; ctx.lineWidth = 4; ctx.strokeRect(24, 54, 208, 532);
  ctx.fillStyle = '#3d2d25'; ctx.textAlign = 'center'; ctx.font = 'bold 132px Songti SC, serif';
  ctx.fillText('茶', 128, 212); ctx.fillText('酒', 128, 412);
  ctx.fillStyle = INK_PALETTE.mineralAzurite;
  ctx.font = 'bold 42px Songti SC, serif'; ctx.fillText('江 南', 128, 540);
  // Tiny cinnabar seal stamp
  ctx.fillStyle = INK_PALETTE.mineralCinnabar;
  ctx.fillRect(192, 496, 26, 26);
  const tex = new THREE.CanvasTexture(canvas); tex.colorSpace = THREE.SRGBColorSpace;
  const material = createMatteMaterial({ map: tex, side: THREE.DoubleSide, roughness: 1 });
  const ochreMat = createMatteMaterial({ color: INK_PALETTE.mineralOchre, roughness: 0.9 });
  box(root, [0.1, 0.1, 1.25], [3.20, 4.55, 2.85], mats.darkWoodMat);
  box(root, [0.74, 0.08, 0.08], [3.20, 4.49, 3.32], ochreMat, 'wine-banner-rod');
  box(root, [0.65, 1.65, 0.025], [3.20, 3.65, 3.32], material, 'vertical-wine-banner');
}

export function buildJiangnanBuilding(spec: ResolvedJiangnanBuilding, shared: SharedHouseMaterials, anchor: HouseAnchorCoord): THREE.Group {
  const root = new THREE.Group(); root.name = spec.structure.type;
  const mats = resolveHouseVariantView(shared, anchor);
  switch (spec.structure.type) {
    case 'teahouse': {
      const house = buildJiangnanHouse({ bank: 'west', x: 0, z: 0, rotY: 0, span: 8.2, depth: 4.2, eaveY: 5.1, roofRise: 1.65, stories: 2, horseHead: true, lanternCount: 0, hasCanopy: false, smokeVent: (anchor.col + anchor.row) % 3 === 0 }, shared, anchor);
      house.position.set(0, 0, 0); root.add(house);
      root.add(buildTimberBalcony(8.0, 2.1, 2.85, mats));
      for (const x of [-2.9, -1, 1, 2.9]) root.add(createEaveLantern(x, 4.53, 2.60, mats));
      wineBanner(root, mats);
      break;
    }
    case 'operaStage': {
      const cinnabarMat = createMatteMaterial({ color: INK_PALETTE.mineralCinnabar, roughness: 0.88 });
      const azuriteMat = createMatteMaterial({ color: INK_PALETTE.mineralAzurite, roughness: 0.9 });
      const malachiteMat = createMatteMaterial({ color: INK_PALETTE.mineralMalachite, roughness: 0.9 });
      const ochreMat = createMatteMaterial({ color: INK_PALETTE.mineralOchre, roughness: 0.9 });

      box(root, [5.7, 0.55, 4.75], [0, 0.24, 0], mats.plinthMat, 'bluestone-stage-base');
      box(root, [5.55, 0.16, 4.6], [0, 0.59, 0], ochreMat, 'stage-ochre-deck');
      box(root, [5.4, 2.75, 0.18], [0, 2.02, -1.95], cinnabarMat);
      box(root, [3.8, 2.35, 0.07], [0, 2.0, -1.83], mats.darkWoodMat);
      box(root, [1.4, 1.85, 0.08], [0, 2.12, -1.77], mats.windowMat, 'stage-lattice-window');
      for (const x of [-2.4, 2.4]) for (const z of [-1.7, 1.7]) {
        const column = new THREE.Mesh(new THREE.CylinderGeometry(0.135, 0.17, 3.32, 12), cinnabarMat);
        column.name = 'stage-column'; column.position.set(x, 2.31, z); column.castShadow = true; root.add(column);
        box(root, [0.43, 0.23, 0.43], [x, 0.76, z], mats.plinthMat);
      }
      for (const sign of [-1, 1]) {
        const rail = new THREE.Group(); beautyBench(rail, 3.5, 0, mats);
        rail.rotation.y = Math.PI / 2; rail.position.set(sign * 2.53, 0, 0); root.add(rail);
      }
      for (const z of [-1.7, 1.7]) box(root, [5.0, 0.23, 0.23], [0, 3.89, z], cinnabarMat);
      // Restrained azurite (石青) & malachite (石绿) painted lintel accents (额枋彩画) under front eave
      box(root, [2.1, 0.24, 0.28], [0, 3.63, 1.7], azuriteMat, 'stage-azurite-lintel');
      for (const sx of [-1.55, 1.55] as const) {
        box(root, [0.92, 0.2, 0.26], [sx, 3.63, 1.7], malachiteMat, 'stage-malachite-lintel');
      }
      box(root, [1.94, 0.06, 0.3], [0, 3.51, 1.7], ochreMat, 'stage-ochre-trim');
      stageRoof(root, mats);
      for (const x of [-2.4, 2.4]) suspendedLantern(root, x, 3.25, 1.72, 3.775, mats);
      break;
    }
    case 'watersideCorridor': {
      const connectLeft = Boolean(spec.corridorJoin?.connectLeft);
      const connectRight = Boolean(spec.corridorJoin?.connectRight);
      box(root, [CELL_SIZE, 0.28, 3.0], [0, 0.12, 0], mats.woodTrimMat);
      // Supports reach the water bed; deduplicate shared joint columns when corridors connect.
      const postXs: number[] = [];
      if (!connectLeft) postXs.push(-2.82);
      postXs.push(connectRight ? 2.94 : 2.82);
      for (const x of postXs) for (const z of [-1.23, 1.23]) {
        box(root, [0.18, spec.y + 1.7, 0.18], [x, -(spec.y + 1.7) / 2 + 0.16, z], mats.darkWoodMat);
        box(root, [0.16, 3.45, 0.16], [x, 2.02, z], mats.darkWoodMat, 'corridor-column');
      }
      beautyBench(root, connectLeft || connectRight ? CELL_SIZE : CELL_SIZE - 0.08, 1.3, mats);
      for (const z of [-1.32, 1.32]) box(root, [CELL_SIZE, 0.18, 0.2], [0, 3.56, z], mats.darkWoodMat);
      barrelRoof(root, mats, connectLeft, connectRight);
      const lanternXs = connectLeft || connectRight ? [0] : [-2.3, 2.3];
      for (const x of lanternXs) suspendedLantern(root, x, 2.83, 1.32, 3.47, mats);
      break;
    }
    case 'pavilion':
      pavilion(root, spec.structure.pavilionVariant === 'hexagon' ? 6 : 4, mats);
      break;
  }
  if (spec.isletFoundation) {
    const height = spec.y - STAGE_LAYOUT.riverBedY;
    const width = spec.structure.type === 'teahouse' ? 8.5 : CELL_SIZE;
    box(root, [width, height, CELL_SIZE], [0, -height / 2, 0], mats.plinthMat, 'islet-local-foundation');
  }
  root.position.set(spec.x, spec.y, spec.z); root.rotation.y = spec.rotY;
  return root;
}
