import * as THREE from 'three';
import { createMatteMaterial } from '../scene/inkHelper';
import { INK_PALETTE, TimeOfDay } from '../style/palette';
import {
  createSoftGlowTexture,
  createWoodLatticeEmissiveTexture,
} from '../style/step3Textures';
import {
  createRoofTileTexture,
  createWoodLatticeWindowTexture,
} from '../style/textures';

export interface AwningBoatHandle {
  group: THREE.Group;
  oarPivot: THREE.Group;
  setTimeOfDay: (timeOfDay: TimeOfDay) => void;
  setFocusGlowBoost: (boost: number) => void;
}

export interface PaintedBoatHandle {
  group: THREE.Group;
  oarPivot: THREE.Group;
  setTimeOfDay: (timeOfDay: TimeOfDay) => void;
  setFocusGlowBoost: (boost: number) => void;
}

/**
 * Creates a guaranteed-symmetric ∩-shaped arched canopy/roof shell spanning
 * X ∈ [-halfWidth, +halfWidth], Z ∈ [-length/2, +length/2], rising from y=0 at eaves to y=rise at crown.
 * U runs along length (Z), V runs down the arch slope so tile flutes align down the roof.
 */
function createArchedRoofGeometry(
  halfWidth: number,
  rise: number,
  length: number,
  arcSegments = 16,
): THREE.BufferGeometry {
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const halfLen = length * 0.5;

  for (let i = 0; i <= arcSegments; i += 1) {
    const t = i / arcSegments; // 0 (left eave) -> 0.5 (crown) -> 1 (right eave)
    const angle = -Math.PI * 0.5 + t * Math.PI; // -PI/2 -> 0 -> +PI/2
    const x = Math.sin(angle) * halfWidth;
    const y = Math.cos(angle) * rise;
    // v = 0 at crown, 1 at eaves so tile courses flow down both sides from the ridge
    const v = Math.abs(t - 0.5) * 2;

    positions.push(x, y, -halfLen);
    uvs.push(0, v);

    positions.push(x, y, halfLen);
    uvs.push(1, v);

    if (i < arcSegments) {
      const a = i * 2;
      const b = a + 1;
      const c = a + 2;
      const d = a + 3;
      indices.push(a, b, c, b, d, c);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Creates a thin curved hoop rib matching createArchedRoofGeometry.
 */
function createArchHoopMesh(
  halfWidth: number,
  rise: number,
  tubeRadius: number,
  material: THREE.Material,
): THREE.Mesh {
  const pts: THREE.Vector3[] = [];
  const steps = 14;
  for (let i = 0; i <= steps; i += 1) {
    const t = i / steps;
    const angle = -Math.PI * 0.5 + t * Math.PI;
    pts.push(
      new THREE.Vector3(Math.sin(angle) * halfWidth, Math.cos(angle) * rise, 0),
    );
  }
  const curve = new THREE.CatmullRomCurve3(pts);
  return new THREE.Mesh(
    new THREE.TubeGeometry(curve, 16, tubeRadius, 6, false),
    material,
  );
}

/**
 * Builds a low-profile Jiangnan black-bamboo awning boat (乌篷船).
 * Local orientation: bow at -Z, stern at +Z, waterline at y = 0.
 * Max height is ~1.22m above water so it clears the stone arch bridge (3.3m+ headroom) effortlessly.
 */
export function createAwningBoat(
  initialTime: TimeOfDay = 'day',
): AwningBoatHandle {
  const boat = new THREE.Group();
  boat.name = 'wupeng-awning-boat';

  const hullWoodMat = createMatteMaterial({ color: '#3b2d25', roughness: 0.9 });
  const deckWoodMat = createMatteMaterial({ color: '#6b5442', roughness: 0.92 });
  const bambooDarkMat = createMatteMaterial({
    color: '#2c2e30',
    roughness: 0.92,
    side: THREE.DoubleSide,
  });
  const bambooRibMat = createMatteMaterial({ color: '#4d4136', roughness: 0.88 });
  const lanternMat = createMatteMaterial({
    color: '#d87a4a',
    emissive: '#f7b55e',
    emissiveIntensity: 0.1,
    roughness: 0.65,
  });

  // 1. Curved low wooden hull
  const hullSections: Array<{ z: number; halfW: number; bottomY: number; gunwaleY: number }> = [
    { z: -2.25, halfW: 0.1, bottomY: 0.14, gunwaleY: 0.44 },
    { z: -1.55, halfW: 0.44, bottomY: -0.08, gunwaleY: 0.36 },
    { z: -0.55, halfW: 0.62, bottomY: -0.14, gunwaleY: 0.34 },
    { z: 0.65, halfW: 0.6, bottomY: -0.14, gunwaleY: 0.34 },
    { z: 1.55, halfW: 0.42, bottomY: -0.06, gunwaleY: 0.38 },
    { z: 2.15, halfW: 0.14, bottomY: 0.12, gunwaleY: 0.44 },
  ];

  const hullPositions: number[] = [];
  const hullIndices: number[] = [];

  for (let i = 0; i < hullSections.length; i += 1) {
    const s = hullSections[i];
    if (!s) {
      continue;
    }
    const bW = s.halfW * 0.68;
    hullPositions.push(
      -s.halfW, s.gunwaleY, s.z,
      -bW, s.bottomY, s.z,
      bW, s.bottomY, s.z,
      s.halfW, s.gunwaleY, s.z,
    );
    if (i < hullSections.length - 1) {
      const base = i * 4;
      const next = (i + 1) * 4;
      for (let q = 0; q < 3; q += 1) {
        const a = base + q;
        const b = base + q + 1;
        const c = next + q;
        const d = next + q + 1;
        hullIndices.push(a, c, b, b, c, d);
      }
    }
  }

  const hullGeo = new THREE.BufferGeometry();
  hullGeo.setAttribute('position', new THREE.Float32BufferAttribute(hullPositions, 3));
  hullGeo.setIndex(hullIndices);
  hullGeo.computeVertexNormals();

  const hullMatDouble = hullWoodMat.clone();
  hullMatDouble.side = THREE.DoubleSide;
  const hullMesh = new THREE.Mesh(hullGeo, hullMatDouble);
  hullMesh.castShadow = true;
  hullMesh.receiveShadow = true;
  boat.add(hullMesh);

  // Wooden plank deck
  const deck = new THREE.Mesh(new THREE.BoxGeometry(0.94, 0.08, 3.15), deckWoodMat);
  deck.position.set(0, 0.24, 0);
  deck.receiveShadow = true;
  boat.add(deck);

  // 2. Proper ∩-shaped arched black-bamboo awning (弧形黑竹篷)
  const awningHalfW = 0.62;
  const awningRise = 0.84;
  const awningLen = 1.92;
  const awningBaseY = 0.34;

  const awning = new THREE.Mesh(
    createArchedRoofGeometry(awningHalfW, awningRise, awningLen, 16),
    bambooDarkMat,
  );
  awning.position.set(0, awningBaseY, 0.08);
  awning.castShadow = true;
  awning.receiveShadow = true;
  boat.add(awning);

  // Bamboo hoop ribs arching symmetrically over the top
  for (const rz of [-0.84, -0.26, 0.32, 0.9] as const) {
    const hoop = createArchHoopMesh(
      awningHalfW + 0.015,
      awningRise + 0.015,
      0.022,
      bambooRibMat,
    );
    hoop.position.set(0, awningBaseY, rz);
    boat.add(hoop);
  }

  // Small bow lantern on a slender curved pole
  const pole = new THREE.Mesh(
    new THREE.CylinderGeometry(0.014, 0.018, 0.64, 6),
    hullWoodMat,
  );
  pole.position.set(0.16, 0.62, -1.72);
  pole.rotation.x = -0.2;
  boat.add(pole);

  const bowLantern = new THREE.Mesh(
    new THREE.SphereGeometry(0.085, 10, 8),
    lanternMat,
  );
  bowLantern.scale.set(0.95, 1.25, 0.95);
  bowLantern.position.set(0.16, 0.86, -1.8);
  boat.add(bowLantern);

  // Soft water glow halo under bow lantern at night
  const glowMat = new THREE.MeshBasicMaterial({
    map: createSoftGlowTexture(),
    color: '#f7b864',
    transparent: true,
    opacity: 0,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const glowPlane = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 1.5), glowMat);
  glowPlane.rotation.x = -Math.PI / 2;
  glowPlane.position.set(0.1, 0.022, -1.7);
  boat.add(glowPlane);

  // Animated stern sculling oar (摇橹) anchored cleanly on stern gunwale
  const oarPivot = new THREE.Group();
  oarPivot.position.set(0.28, 0.42, 1.65);
  const oarShaft = new THREE.Mesh(
    new THREE.CylinderGeometry(0.02, 0.025, 2.0, 6),
    deckWoodMat,
  );
  oarShaft.position.set(0, -0.22, 0.56);
  oarShaft.rotation.x = Math.PI * 0.38;
  oarPivot.add(oarShaft);
  boat.add(oarPivot);

  let currentTime: TimeOfDay = initialTime;
  let glowBoost = 0;

  const applyGlow = (): void => {
    const baseLantern =
      currentTime === 'day' ? 0.08 : currentTime === 'dusk' ? 0.68 : 1.25;
    const baseGlow =
      currentTime === 'day' ? 0 : currentTime === 'dusk' ? 0.24 : 0.48;
    lanternMat.emissiveIntensity = baseLantern + glowBoost * 0.72;
    glowMat.opacity = Math.min(0.65, baseGlow + glowBoost * 0.28);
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
  return { group: boat, oarPivot, setTimeOfDay, setFocusGlowBoost };
}

/**
 * Builds the hero Qing-style Yangzhou painted pleasure boat (扬州画舫游船):
 * upturned dark-wood hull + front flying-eave pavilion + middle lattice cabin +
 * stern rolled-shed pavilion + warm hanging lanterns.
 * Local orientation: bow at -Z, stern at +Z, waterline at y = 0.
 * Cruises strictly on the open canal south of the bridge (never crosses under the arch).
 */
export function createYangzhouPaintedBoat(
  initialTime: TimeOfDay = 'day',
): PaintedBoatHandle {
  const boat = new THREE.Group();
  boat.name = 'yangzhou-painted-boat';

  const darkWoodMat = createMatteMaterial({ color: '#3b2921', roughness: 0.88 });
  const lacquerRedMat = createMatteMaterial({ color: INK_PALETTE.mineralCinnabar, roughness: 0.84 });
  const azuriteRailMat = createMatteMaterial({ color: INK_PALETTE.mineralAzurite, roughness: 0.88 });
  const malachiteRailMat = createMatteMaterial({ color: INK_PALETTE.mineralMalachite, roughness: 0.88 });
  const ochreTrimMat = createMatteMaterial({ color: INK_PALETTE.mineralOchre, roughness: 0.88 });
  const deckWoodMat = createMatteMaterial({ color: '#785e47', roughness: 0.9 });
  const trimGoldMat = createMatteMaterial({
    color: '#cfa456',
    emissive: '#b88e40',
    emissiveIntensity: 0.06,
    roughness: 0.56,
  });
  const whitePlasterMat = createMatteMaterial({ color: '#efe9dc', roughness: 0.94 });
  const ridgeWhiteMat = createMatteMaterial({ color: '#e3ded4', roughness: 0.9 });
  const slateMat = createMatteMaterial({ color: '#3b444b', roughness: 0.88 });

  const roofTileTex = createRoofTileTexture(1.3, 0.85);
  const roofTileMat = createMatteMaterial({
    map: roofTileTex,
    roughness: 0.86,
    side: THREE.DoubleSide,
  });

  const cabinWindowMat = createMatteMaterial({
    map: createWoodLatticeWindowTexture(3),
    emissive: '#f7c374',
    emissiveMap: createWoodLatticeEmissiveTexture(3),
    emissiveIntensity: 0,
    roughness: 0.84,
  });

  const lanternMat = createMatteMaterial({
    color: '#c84232',
    emissive: '#f27a44',
    emissiveIntensity: 0.08,
    roughness: 0.65,
  });

  // 1. Ornate upturned dark-timber hull (翘头深木船身, length ~8.1m, beam ~2.24m)
  const hullSections: Array<{ z: number; halfW: number; bottomY: number; gunwaleY: number }> = [
    { z: -4.1, halfW: 0.24, bottomY: 0.42, gunwaleY: 0.82 },
    { z: -3.2, halfW: 0.86, bottomY: -0.05, gunwaleY: 0.62 },
    { z: -1.8, halfW: 1.12, bottomY: -0.22, gunwaleY: 0.56 },
    { z: 1.8, halfW: 1.12, bottomY: -0.22, gunwaleY: 0.56 },
    { z: 3.2, halfW: 0.88, bottomY: -0.04, gunwaleY: 0.64 },
    { z: 3.95, halfW: 0.34, bottomY: 0.36, gunwaleY: 0.84 },
  ];

  const hullPositions: number[] = [];
  const hullIndices: number[] = [];
  for (let i = 0; i < hullSections.length; i += 1) {
    const s = hullSections[i];
    if (!s) {
      continue;
    }
    const bW = s.halfW * 0.72;
    hullPositions.push(
      -s.halfW, s.gunwaleY, s.z,
      -bW, s.bottomY, s.z,
      bW, s.bottomY, s.z,
      s.halfW, s.gunwaleY, s.z,
    );
    if (i < hullSections.length - 1) {
      const base = i * 4;
      const next = (i + 1) * 4;
      for (let q = 0; q < 3; q += 1) {
        const a = base + q;
        const b = base + q + 1;
        const c = next + q;
        const d = next + q + 1;
        hullIndices.push(a, c, b, b, c, d);
      }
    }
  }

  const hullGeo = new THREE.BufferGeometry();
  hullGeo.setAttribute('position', new THREE.Float32BufferAttribute(hullPositions, 3));
  hullGeo.setIndex(hullIndices);
  hullGeo.computeVertexNormals();

  const hullMatDouble = darkWoodMat.clone();
  hullMatDouble.side = THREE.DoubleSide;
  const hullMesh = new THREE.Mesh(hullGeo, hullMatDouble);
  hullMesh.castShadow = true;
  hullMesh.receiveShadow = true;
  boat.add(hullMesh);

  // Flush ochre gunwale trim strips hugging only the straight midship section
  for (const side of [-1, 1] as const) {
    const trim = new THREE.Mesh(
      new THREE.BoxGeometry(0.055, 0.08, 3.6),
      ochreTrimMat,
    );
    trim.position.set(side * 1.12, 0.56, 0.0);
    boat.add(trim);
  }

  // Main timber deck planking
  const mainDeck = new THREE.Mesh(
    new THREE.BoxGeometry(2.04, 0.1, 6.3),
    deckWoodMat,
  );
  mainDeck.position.set(0, 0.48, -0.05);
  mainDeck.receiveShadow = true;
  boat.add(mainDeck);

  // Upturned bow prow apron (翘头船艏板)
  const prowPlate = new THREE.Mesh(
    new THREE.BoxGeometry(0.64, 0.1, 1.05),
    lacquerRedMat,
  );
  prowPlate.position.set(0, 0.66, -3.5);
  prowPlate.rotation.x = 0.34;
  prowPlate.castShadow = true;
  boat.add(prowPlate);

  // 2. Front Flying-Eave Pavilion (前部飞檐小亭: z ∈ [-2.85, -1.15])
  const pavGroup = new THREE.Group();
  const pavCenterZ = -2.0;
  const pavHalfW = 0.86;
  const pavHalfL = 0.82;
  const pavDeckY = 0.53;
  const pavEaveY = 2.02;

  for (const sx of [-1, 1] as const) {
    for (const sz of [-1, 1] as const) {
      const col = new THREE.Mesh(
        new THREE.CylinderGeometry(0.055, 0.06, pavEaveY - pavDeckY, 8),
        lacquerRedMat,
      );
      col.position.set(
        sx * pavHalfW,
        pavDeckY + (pavEaveY - pavDeckY) * 0.5,
        pavCenterZ + sz * pavHalfL,
      );
      col.castShadow = true;
      pavGroup.add(col);
    }
  }

  // Carved balustrade rails on sides of front pavilion with restrained azurite & malachite accents
  for (const sx of [-1, 1] as const) {
    const rail = new THREE.Mesh(
      new THREE.BoxGeometry(0.06, 0.38, pavHalfL * 2 - 0.12),
      azuriteRailMat,
    );
    rail.name = 'painted-boat-azurite-rail';
    rail.position.set(sx * pavHalfW, pavDeckY + 0.22, pavCenterZ);
    pavGroup.add(rail);

    const railCap = new THREE.Mesh(
      new THREE.BoxGeometry(0.09, 0.06, pavHalfL * 2 - 0.06),
      ochreTrimMat,
    );
    railCap.position.set(sx * pavHalfW, pavDeckY + 0.43, pavCenterZ);
    pavGroup.add(railCap);

    const railInset = new THREE.Mesh(
      new THREE.BoxGeometry(0.075, 0.14, pavHalfL * 1.15),
      malachiteRailMat,
    );
    railInset.name = 'painted-boat-malachite-panel';
    railInset.position.set(sx * pavHalfW, pavDeckY + 0.22, pavCenterZ);
    pavGroup.add(railInset);
  }

  // Front pavilion upturned pyramidal-hipped tiled roof (四角翘角飞檐顶)
  const pavRoof = new THREE.Mesh(
    new THREE.ConeGeometry(1.68, 0.86, 4),
    roofTileMat,
  );
  pavRoof.rotation.y = Math.PI / 4;
  pavRoof.scale.set(1.06, 1.0, 1.08);
  pavRoof.position.set(0, pavEaveY + 0.38, pavCenterZ);
  pavRoof.castShadow = true;
  pavRoof.receiveShadow = true;
  pavGroup.add(pavRoof);

  for (const sx of [-1, 1] as const) {
    for (const sz of [-1, 1] as const) {
      const tip = new THREE.Mesh(
        new THREE.BoxGeometry(0.22, 0.06, 0.22),
        slateMat,
      );
      tip.position.set(
        sx * 1.18,
        pavEaveY + 0.04,
        pavCenterZ + sz * 1.2,
      );
      tip.rotation.z = sx * 0.26;
      tip.rotation.x = -sz * 0.26;
      pavGroup.add(tip);
    }
  }

  const pavFinial = new THREE.Mesh(
    new THREE.SphereGeometry(0.095, 10, 8),
    trimGoldMat,
  );
  pavFinial.position.set(0, pavEaveY + 0.85, pavCenterZ);
  pavGroup.add(pavFinial);

  boat.add(pavGroup);

  // 3. Middle Lattice Cabin (中段花格船舱: z ∈ [-1.15, +1.55])
  const cabCenterZ = 0.2;
  const cabLen = 2.7;
  const cabW = 1.92;
  const cabH = 1.48;

  const wainscot = new THREE.Mesh(
    new THREE.BoxGeometry(cabW, 0.44, cabLen),
    whitePlasterMat,
  );
  wainscot.position.set(0, pavDeckY + 0.22, cabCenterZ);
  wainscot.castShadow = true;
  wainscot.receiveShadow = true;
  boat.add(wainscot);

  for (const sx of [-1, 1] as const) {
    const winSide = new THREE.Mesh(
      new THREE.BoxGeometry(0.08, 0.96, cabLen - 0.14),
      cabinWindowMat,
    );
    winSide.position.set(sx * (cabW * 0.5 - 0.03), pavDeckY + 0.94, cabCenterZ);
    boat.add(winSide);

    const beam = new THREE.Mesh(
      new THREE.BoxGeometry(0.12, 0.12, cabLen + 0.08),
      darkWoodMat,
    );
    beam.position.set(sx * (cabW * 0.5), pavDeckY + cabH, cabCenterZ);
    boat.add(beam);
  }

  for (const sz of [-1, 1] as const) {
    const bulkhead = new THREE.Mesh(
      new THREE.BoxGeometry(cabW - 0.06, cabH, 0.1),
      darkWoodMat,
    );
    bulkhead.position.set(0, pavDeckY + cabH * 0.5, cabCenterZ + sz * (cabLen * 0.5));
    boat.add(bulkhead);
  }

  // Proper ∩-shaped arched tiled cabin roof (中舱青瓦卷棚顶)
  const cabRoofBaseY = pavDeckY + cabH - 0.02;
  const cabRoofRise = 0.56;
  const cabRoof = new THREE.Mesh(
    createArchedRoofGeometry(cabW * 0.6, cabRoofRise, cabLen + 0.26, 16),
    roofTileMat,
  );
  cabRoof.position.set(0, cabRoofBaseY, cabCenterZ);
  cabRoof.castShadow = true;
  cabRoof.receiveShadow = true;
  boat.add(cabRoof);

  // Subtle dark-timber eave fascia boards framing the arched roof ends
  for (const sz of [-1, 1] as const) {
    const archTrim = createArchHoopMesh(
      cabW * 0.6 + 0.01,
      cabRoofRise + 0.01,
      0.035,
      slateMat,
    );
    archTrim.position.set(0, cabRoofBaseY, cabCenterZ + sz * (cabLen * 0.5 + 0.13));
    boat.add(archTrim);
  }

  const cabRidge = new THREE.Mesh(
    new THREE.BoxGeometry(0.14, 0.08, cabLen + 0.3),
    ridgeWhiteMat,
  );
  cabRidge.position.set(0, cabRoofBaseY + cabRoofRise + 0.03, cabCenterZ);
  boat.add(cabRidge);

  // 4. Stern Rolled-Shed Pavilion / Upper Loft (尾部卷棚阁楼: z ∈ [+1.55, +3.12])
  const sternCenterZ = 2.34;
  const sternLen = 1.56;
  const sternW = 1.72;
  const sternH = 1.78;

  const sternBase = new THREE.Mesh(
    new THREE.BoxGeometry(sternW, 0.54, sternLen),
    darkWoodMat,
  );
  sternBase.position.set(0, pavDeckY + 0.27, sternCenterZ);
  sternBase.castShadow = true;
  boat.add(sternBase);

  for (const sx of [-1, 1] as const) {
    const sternWin = new THREE.Mesh(
      new THREE.BoxGeometry(0.08, 1.06, sternLen - 0.16),
      cabinWindowMat,
    );
    sternWin.position.set(sx * (sternW * 0.5 - 0.02), pavDeckY + 1.09, sternCenterZ);
    boat.add(sternWin);

    const sternBeam = new THREE.Mesh(
      new THREE.BoxGeometry(0.12, 0.12, sternLen + 0.08),
      darkWoodMat,
    );
    sternBeam.position.set(sx * (sternW * 0.5), pavDeckY + sternH - 0.08, sternCenterZ);
    boat.add(sternBeam);
  }
  const sternRearWin = new THREE.Mesh(
    new THREE.BoxGeometry(sternW - 0.18, 1.0, 0.08),
    cabinWindowMat,
  );
  sternRearWin.position.set(0, pavDeckY + 1.09, sternCenterZ + sternLen * 0.5 - 0.03);
  boat.add(sternRearWin);

  // Proper ∩-shaped rolled-shed curved tiled roof (尾部卷棚顶, peak ~2.96m)
  const sternRoofBaseY = pavDeckY + sternH - 0.08;
  const sternRoofRise = 0.62;
  const sternRoof = new THREE.Mesh(
    createArchedRoofGeometry(sternW * 0.66, sternRoofRise, sternLen + 0.44, 16),
    roofTileMat,
  );
  sternRoof.position.set(0, sternRoofBaseY, sternCenterZ);
  sternRoof.castShadow = true;
  sternRoof.receiveShadow = true;
  boat.add(sternRoof);

  for (const sz of [-1, 1] as const) {
    const sternTrim = createArchHoopMesh(
      sternW * 0.66 + 0.01,
      sternRoofRise + 0.01,
      0.038,
      slateMat,
    );
    sternTrim.position.set(
      0,
      sternRoofBaseY,
      sternCenterZ + sz * (sternLen * 0.5 + 0.22),
    );
    boat.add(sternTrim);
  }

  const sternRidge = new THREE.Mesh(
    new THREE.BoxGeometry(0.14, 0.08, sternLen + 0.48),
    ridgeWhiteMat,
  );
  sternRidge.position.set(0, sternRoofBaseY + sternRoofRise + 0.03, sternCenterZ);
  boat.add(sternRidge);

  // 5. Four warm crimson-amber lanterns hung directly from front & stern pavilion eaves
  const lanternCoords: Array<[number, number, number]> = [
    [-0.96, pavEaveY - 0.22, pavCenterZ - 0.82],
    [0.96, pavEaveY - 0.22, pavCenterZ - 0.82],
    [-0.94, sternRoofBaseY - 0.22, sternCenterZ + sternLen * 0.5 + 0.06],
    [0.94, sternRoofBaseY - 0.22, sternCenterZ + sternLen * 0.5 + 0.06],
  ];
  for (const [lx, ly, lz] of lanternCoords) {
    const cord = new THREE.Mesh(
      new THREE.CylinderGeometry(0.01, 0.01, 0.2, 6),
      darkWoodMat,
    );
    cord.position.set(lx, ly + 0.16, lz);
    boat.add(cord);

    const orb = new THREE.Mesh(
      new THREE.SphereGeometry(0.115, 10, 8),
      lanternMat,
    );
    orb.scale.set(1.0, 1.28, 1.0);
    orb.position.set(lx, ly, lz);
    boat.add(orb);

    const cap = new THREE.Mesh(
      new THREE.CylinderGeometry(0.055, 0.055, 0.03, 8),
      trimGoldMat,
    );
    cap.position.set(lx, ly + 0.125, lz);
    boat.add(cap);
  }

  // Warm interior point light + soft water reflection halo beneath the painted boat
  const boatLight = new THREE.PointLight('#f5b864', 0, 13, 1.7);
  boatLight.position.set(0, 1.55, 0.0);
  boat.add(boatLight);

  const reflectionMat = new THREE.MeshBasicMaterial({
    map: createSoftGlowTexture(),
    color: '#f5b864',
    transparent: true,
    opacity: 0,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const reflectionPlane = new THREE.Mesh(
    new THREE.PlaneGeometry(4.6, 9.4),
    reflectionMat,
  );
  reflectionPlane.rotation.x = -Math.PI / 2;
  reflectionPlane.position.set(0, 0.02, 0.0);
  boat.add(reflectionPlane);

  // Stern steering scull (船尾长橹) anchored cleanly on stern rail
  const oarPivot = new THREE.Group();
  oarPivot.position.set(0.36, 0.72, 3.45);
  const oarShaft = new THREE.Mesh(
    new THREE.CylinderGeometry(0.026, 0.034, 2.35, 6),
    deckWoodMat,
  );
  oarShaft.position.set(0, -0.3, 0.62);
  oarShaft.rotation.x = Math.PI * 0.36;
  oarPivot.add(oarShaft);
  boat.add(oarPivot);

  let currentTime: TimeOfDay = initialTime;
  let glowBoost = 0;

  const applyGlow = (): void => {
    const baseWin =
      currentTime === 'day' ? 0 : currentTime === 'dusk' ? 0.55 : 1.1;
    const baseLantern =
      currentTime === 'day' ? 0.08 : currentTime === 'dusk' ? 0.68 : 1.22;
    const baseLight =
      currentTime === 'day' ? 0 : currentTime === 'dusk' ? 0.9 : 2.4;
    const baseReflect =
      currentTime === 'day' ? 0 : currentTime === 'dusk' ? 0.25 : 0.52;

    cabinWindowMat.emissiveIntensity = baseWin + glowBoost * 0.65;
    lanternMat.emissiveIntensity = baseLantern + glowBoost * 0.72;
    boatLight.intensity = baseLight + glowBoost * 1.1;
    reflectionMat.opacity = Math.min(0.68, baseReflect + glowBoost * 0.28);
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
  return { group: boat, oarPivot, setTimeOfDay, setFocusGlowBoost };
}
