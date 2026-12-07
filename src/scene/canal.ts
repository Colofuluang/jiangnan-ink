import * as THREE from 'three';
import { INK_PALETTE, TIME_PRESETS, TimeOfDay } from '../style/palette';
import { createSoftGlowTexture } from '../style/step3Textures';
import {
  createBluestoneFlagstoneTexture,
  createCanalWaterTexture,
  createStoneMasonryTexture,
} from '../style/textures';
import { attachInkEdges, createMatteMaterial } from './inkHelper';
import { STAGE_LAYOUT } from './layout';

export interface CanalController {
  group: THREE.Group;
  apply: (timeOfDay: TimeOfDay) => void;
  update: (dt: number, elapsed: number) => void;
}

function createWatersideStairs(
  side: -1 | 1,
  zCenter: number,
  stoneMat: THREE.Material,
  capMat: THREE.Material,
): THREE.Group {
  const group = new THREE.Group();
  const steps = 5;
  const stairWidth = 3.4;
  const stepDepth = 0.34;
  const startY = STAGE_LAYOUT.bankTopY - 0.14;
  const endY = STAGE_LAYOUT.waterY + 0.06;
  const bankEdgeX = side * STAGE_LAYOUT.canalHalfWidth;

  for (let i = 0; i < steps; i += 1) {
    const t = i / (steps - 1);
    const topY = startY + (endY - startY) * t;
    const height = topY - STAGE_LAYOUT.riverBedY;
    const mesh = new THREE.Mesh(
      new THREE.BoxGeometry(stepDepth, height, stairWidth),
      stoneMat,
    );
    mesh.position.set(
      bankEdgeX - side * (i + 0.5) * stepDepth,
      STAGE_LAYOUT.riverBedY + height * 0.5,
      zCenter,
    );
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    attachInkEdges(mesh, 35, 0.32);
    group.add(mesh);
  }

  const cheekHeight = STAGE_LAYOUT.bankTopY - STAGE_LAYOUT.riverBedY - 0.14;
  for (const dz of [-1, 1] as const) {
    const cheek = new THREE.Mesh(
      new THREE.BoxGeometry(steps * stepDepth + 0.16, cheekHeight, 0.24),
      capMat,
    );
    cheek.position.set(
      bankEdgeX - side * (steps * stepDepth * 0.5),
      STAGE_LAYOUT.riverBedY + cheekHeight * 0.5,
      zCenter + dz * (stairWidth * 0.5 + 0.12),
    );
    cheek.castShadow = true;
    cheek.receiveShadow = true;
    attachInkEdges(cheek, 30, 0.34);
    group.add(cheek);
  }

  return group;
}

export function createCanalStage(
  scene: THREE.Scene,
  initialTime: TimeOfDay,
): CanalController {
  const group = new THREE.Group();
  group.name = 'canal-stage';

  const {
    waterY,
    riverBedY,
    canalHalfWidth,
    bankTopY,
    promenadeWidth,
    houseTerraceY,
    bankZMin,
    bankZMax,
    pagodaIslet,
  } = STAGE_LAYOUT;

  // 1. Riverbed & misty celadon canal water extending into the far lake
  const bedMat = createMatteMaterial({
    color: INK_PALETTE.canalBed,
    roughness: 0.98,
  });
  const riverBed = new THREE.Mesh(new THREE.PlaneGeometry(260, 260), bedMat);
  riverBed.rotation.x = -Math.PI / 2;
  riverBed.position.y = riverBedY;
  group.add(riverBed);

  const waterTex = createCanalWaterTexture();
  const waterMat = createMatteMaterial({
    color: TIME_PRESETS[initialTime].waterColor,
    map: waterTex,
    roughness: 0.78,
    metalness: 0.06,
    transparent: true,
    opacity: 0.9,
  });
  const waterMesh = new THREE.Mesh(new THREE.PlaneGeometry(260, 260), waterMat);
  waterMesh.rotation.x = -Math.PI / 2;
  waterMesh.position.y = waterY;
  waterMesh.receiveShadow = true;
  group.add(waterMesh);

  // Subtle ink-wash shadow reflection beneath the single-arch bridge
  const reflectionGeo = new THREE.PlaneGeometry(11.4, 5.2);
  const reflectionMat = new THREE.MeshBasicMaterial({
    color: '#465d5b',
    transparent: true,
    opacity: 0.24,
    depthWrite: false,
  });
  const reflection = new THREE.Mesh(reflectionGeo, reflectionMat);
  reflection.rotation.x = -Math.PI / 2;
  reflection.position.set(0, waterY + 0.014, STAGE_LAYOUT.bridgeZ);
  group.add(reflection);

  // Soft warm night/dusk water reflection ribbons along the canal banks
  const glowTex = createSoftGlowTexture();
  const bankGlowMat = new THREE.MeshBasicMaterial({
    map: glowTex,
    color: '#f2b86d',
    transparent: true,
    opacity: 0,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const bankReflectionSpots: Array<{
    mesh: THREE.Mesh;
    phase: number;
    baseScaleX: number;
  }> = [];

  const reflectionCoords: Array<[number, number, number, number]> = [
    [-4.3, -27.5, 2.8, 7.6],
    [-4.3, -15.2, 2.9, 8.2],
    [-4.3, 13.6, 2.9, 8.4],
    [-4.4, 24.8, 2.6, 6.8],
    [4.3, -27.2, 2.8, 7.6],
    [4.3, -14.8, 2.9, 8.2],
    [4.3, 30.2, 2.7, 7.4],
  ];

  const glowGeo = new THREE.PlaneGeometry(1, 1);
  for (let i = 0; i < reflectionCoords.length; i += 1) {
    const spot = reflectionCoords[i];
    if (!spot) {
      continue;
    }
    const [rx, rz, sx, sz] = spot;
    const mesh = new THREE.Mesh(glowGeo, bankGlowMat);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(rx, waterY + 0.016, rz);
    mesh.scale.set(sx, sz, 1);
    group.add(mesh);
    bankReflectionSpots.push({ mesh, phase: i * 1.15, baseScaleX: sx });
  }

  // Shared procedural stone materials
  const embankmentWallTex = createStoneMasonryTexture(16, 1, true);
  const embankmentWallMat = createMatteMaterial({
    map: embankmentWallTex,
    roughness: 0.94,
  });

  const copingMat = createMatteMaterial({
    color: '#9aa2a4',
    roughness: 0.92,
  });

  const promenadeTex = createBluestoneFlagstoneTexture(2, 16);
  const promenadeMat = createMatteMaterial({
    map: promenadeTex,
    roughness: 0.93,
  });

  const housePlotTex = createBluestoneFlagstoneTexture(5, 14);
  const housePlotMat = createMatteMaterial({
    color: '#e8e5dd',
    map: housePlotTex,
    roughness: 0.95,
  });

  // 2. Both banks: embankments, coping stones, flagstone promenades & house plots
  const bankHeight = bankTopY - riverBedY;
  const bankLen = bankZMax - bankZMin;
  const bankCenterZ = (bankZMin + bankZMax) * 0.5;
  const plotDepth = 16.5;
  const totalBankWidth = promenadeWidth + plotDepth;

  for (const side of [-1, 1] as const) {
    const wallWidth = 0.7;
    const wall = new THREE.Mesh(
      new THREE.BoxGeometry(wallWidth, bankHeight, bankLen),
      embankmentWallMat,
    );
    wall.position.set(
      side * (canalHalfWidth + wallWidth * 0.5),
      riverBedY + bankHeight * 0.5,
      bankCenterZ,
    );
    wall.castShadow = true;
    wall.receiveShadow = true;
    attachInkEdges(wall, 32, 0.34);
    group.add(wall);

    const coping = new THREE.Mesh(
      new THREE.BoxGeometry(0.62, 0.16, bankLen + 0.12),
      copingMat,
    );
    coping.position.set(
      side * (canalHalfWidth + 0.18),
      bankTopY - 0.05,
      bankCenterZ,
    );
    coping.castShadow = true;
    coping.receiveShadow = true;
    attachInkEdges(coping, 30, 0.36);
    group.add(coping);

    const endCoping = new THREE.Mesh(
      new THREE.BoxGeometry(totalBankWidth + 0.2, 0.18, 0.58),
      copingMat,
    );
    endCoping.position.set(
      side * (canalHalfWidth + totalBankWidth * 0.5),
      houseTerraceY - 0.04,
      bankZMin - 0.12,
    );
    endCoping.castShadow = true;
    endCoping.receiveShadow = true;
    attachInkEdges(endCoping, 30, 0.34);
    group.add(endCoping);

    const promMesh = new THREE.Mesh(
      new THREE.BoxGeometry(promenadeWidth, bankHeight, bankLen),
      promenadeMat,
    );
    promMesh.position.set(
      side * (canalHalfWidth + promenadeWidth * 0.5),
      riverBedY + bankHeight * 0.5 - 0.01,
      bankCenterZ,
    );
    promMesh.receiveShadow = true;
    group.add(promMesh);

    const curbX = side * (canalHalfWidth + promenadeWidth);
    const curb = new THREE.Mesh(
      new THREE.BoxGeometry(0.28, 0.12, bankLen),
      copingMat,
    );
    curb.position.set(curbX, houseTerraceY - 0.04, bankCenterZ);
    curb.castShadow = true;
    curb.receiveShadow = true;
    attachInkEdges(curb, 35, 0.28);
    group.add(curb);

    const plotHeight = houseTerraceY - riverBedY;
    const plotMesh = new THREE.Mesh(
      new THREE.BoxGeometry(plotDepth, plotHeight, bankLen),
      housePlotMat,
    );
    plotMesh.position.set(
      side * (canalHalfWidth + promenadeWidth + plotDepth * 0.5),
      riverBedY + plotHeight * 0.5,
      bankCenterZ,
    );
    plotMesh.receiveShadow = true;
    attachInkEdges(plotMesh, 35, 0.24);
    group.add(plotMesh);
  }

  // Waterside stone steps (临水石阶 / 河埠头)
  group.add(createWatersideStairs(-1, 10.5, embankmentWallMat, copingMat));
  group.add(createWatersideStairs(1, -12.0, embankmentWallMat, copingMat));

  // 3. Distant river islet for the octagonal pagoda (远岸水洲地块)
  const isletGroup = new THREE.Group();
  isletGroup.name = 'pagoda-islet';
  isletGroup.position.set(pagodaIslet.x, 0, pagodaIslet.z);

  const isletHeight = pagodaIslet.topY - riverBedY;
  const isletWallTex = createStoneMasonryTexture(8, 1, true);
  const isletWallMat = createMatteMaterial({
    map: isletWallTex,
    roughness: 0.94,
  });
  const isletTopTex = createBluestoneFlagstoneTexture(3, 3);
  const isletTopMat = createMatteMaterial({
    color: '#e5e3dc',
    map: isletTopTex,
    roughness: 0.94,
  });

  const isletBody = new THREE.Mesh(
    new THREE.CylinderGeometry(
      pagodaIslet.radius,
      pagodaIslet.radius + 0.5,
      isletHeight,
      16,
    ),
    [isletWallMat, isletTopMat, bedMat],
  );
  isletBody.position.y = riverBedY + isletHeight * 0.5;
  isletBody.castShadow = true;
  isletBody.receiveShadow = true;
  attachInkEdges(isletBody, 28, 0.3);
  isletGroup.add(isletBody);

  const isletRim = new THREE.Mesh(
    new THREE.CylinderGeometry(
      pagodaIslet.radius + 0.24,
      pagodaIslet.radius + 0.24,
      0.16,
      16,
    ),
    copingMat,
  );
  isletRim.position.y = pagodaIslet.topY - 0.06;
  isletRim.castShadow = true;
  isletRim.receiveShadow = true;
  attachInkEdges(isletRim, 28, 0.34);
  isletGroup.add(isletRim);

  const padMesh = new THREE.Mesh(
    new THREE.CylinderGeometry(4.8, 5.1, 0.22, 8),
    copingMat,
  );
  padMesh.position.y = pagodaIslet.topY + 0.11;
  padMesh.castShadow = true;
  padMesh.receiveShadow = true;
  attachInkEdges(padMesh, 22, 0.34);
  isletGroup.add(padMesh);

  group.add(isletGroup);

  const apply = (timeOfDay: TimeOfDay): void => {
    const preset = TIME_PRESETS[timeOfDay];
    waterMat.color.set(preset.waterColor);
    waterMat.roughness = timeOfDay === 'night' ? 0.56 : 0.78;
    waterMat.metalness = timeOfDay === 'night' ? 0.16 : 0.06;

    if (timeOfDay === 'day') {
      bankGlowMat.opacity = 0;
      reflectionMat.color.set('#465d5b');
      reflectionMat.opacity = 0.24;
    } else if (timeOfDay === 'dusk') {
      bankGlowMat.opacity = 0.2;
      reflectionMat.color.set('#37494c');
      reflectionMat.opacity = 0.3;
    } else {
      bankGlowMat.opacity = 0.42;
      reflectionMat.color.set('#1a272f');
      reflectionMat.opacity = 0.42;
    }
  };

  const update = (dt: number, elapsed: number): void => {
    waterTex.offset.y -= dt * 0.016;
    if (bankGlowMat.opacity > 0.005) {
      for (const spot of bankReflectionSpots) {
        spot.mesh.scale.x =
          spot.baseScaleX * (0.94 + 0.08 * Math.sin(elapsed * 1.4 + spot.phase));
      }
    }
  };

  apply(initialTime);
  scene.add(group);
  return { group, apply, update };
}
