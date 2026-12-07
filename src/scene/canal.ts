import * as THREE from 'three';
import { INK_PALETTE, TimePreset } from '../style/palette';
import {
  createBluestoneFlagstoneTexture,
  createCanalWaterTexture,
  createStoneMasonryTexture,
} from '../style/textures';
import { attachInkEdges, createMatteMaterial } from './inkHelper';
import { STAGE_LAYOUT } from './layout';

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

  // Flanking full-height stone cheek walls grounded to riverbed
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
  preset: TimePreset,
): THREE.Group {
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
    color: preset.waterColor,
    map: waterTex,
    roughness: 0.8,
    metalness: 0.04,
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
  reflection.position.set(0, waterY + 0.015, STAGE_LAYOUT.bridgeZ);
  group.add(reflection);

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

  // 2. Both banks: embankments, coping stones, flagstone promenades & Step 2 house plots
  const bankHeight = bankTopY - riverBedY;
  const bankLen = bankZMax - bankZMin;
  const bankCenterZ = (bankZMin + bankZMax) * 0.5;
  const plotDepth = 16.5;
  const totalBankWidth = promenadeWidth + plotDepth;

  for (const side of [-1, 1] as const) {
    // Dressed bluestone embankment wall (青石驳岸)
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

    // Overhanging bluestone coping stones along the quay edge (压顶条石)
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

    // Far-lake end coping bar framing the bank edge facing the distant water islet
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

    // Riverside bluestone flagstone promenade (青石板拼缝步道)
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

    // Subtle bluestone divider curb between promenade and reserved house terrace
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

    // Reserved wide bluestone house plot (Step 2 粉墙黛瓦民居地块)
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

  // 3. Distant river islet reserved for Step 2's octagonal pagoda (远岸水洲地块)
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

  // Stone coping rim around the islet plateau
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

  // Subtle central octagonal foundation pad indicating Step 2 pagoda plinth zone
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

  scene.add(group);
  return group;
}
