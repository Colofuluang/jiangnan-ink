import * as THREE from 'three';
import { createMatteMaterial } from '../scene/inkHelper';
import { INK_PALETTE, TimeOfDay } from '../style/palette';
import { createSoftGlowTexture } from '../style/step3Textures';

export interface DragonBoatHandle {
  group: THREE.Group;
  setTimeOfDay: (timeOfDay: TimeOfDay) => void;
  update: (elapsed: number) => void;
  dispose: () => void;
}

/**
 * 100% original Jiangnan painted dragon boat (江南彩绘龙舟).
 * - Local orientation: bow (dragon head) at -Z, stern (dragon tail) at +Z, waterline at y = 0.
 * - Dimensions: ~6.4m long, ~0.96m beam, ~1.55m max height.
 * - Restrained low-saturation traditional mineral pigments (朱砂/石青/石绿/赭金), never neon.
 * - Never added to townBuilder.rootGroup, so static heightmap bakes remain untouched.
 */
export function createDragonBoat(
  initialTime: TimeOfDay = 'day',
): DragonBoatHandle {
  const group = new THREE.Group();
  group.name = 'jiangnan-dragon-boat';

  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];
  const textures: THREE.Texture[] = [];

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geometries.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    materials.push(m);
    return m;
  };

  const hullWoodMat = trackMat(
    createMatteMaterial({ color: '#3b2822', roughness: 0.9, side: THREE.DoubleSide }),
  );
  const deckMat = trackMat(createMatteMaterial({ color: '#6e5642', roughness: 0.92 }));
  const cinnabarMat = trackMat(
    createMatteMaterial({ color: INK_PALETTE.mineralCinnabar, roughness: 0.84 }),
  );
  const azuriteMat = trackMat(
    createMatteMaterial({ color: INK_PALETTE.mineralAzurite, roughness: 0.86 }),
  );
  const malachiteMat = trackMat(
    createMatteMaterial({ color: INK_PALETTE.mineralMalachite, roughness: 0.86 }),
  );
  const ochreGoldMat = trackMat(
    createMatteMaterial({ color: '#b58b4c', roughness: 0.78 }),
  );
  const drumSkinMat = trackMat(
    createMatteMaterial({ color: '#e6dcc8', roughness: 0.88 }),
  );
  const inkEyeMat = trackMat(
    createMatteMaterial({ color: '#201e1c', roughness: 0.7 }),
  );
  const lanternMat = trackMat(
    createMatteMaterial({
      color: '#d97848',
      emissive: '#f6b35e',
      emissiveIntensity: 0.15,
      roughness: 0.65,
    }),
  );

  // 1. Sleek tapered dragon-boat hull
  const hullSections: Array<{ z: number; halfW: number; bottomY: number; gunwaleY: number }> = [
    { z: -2.85, halfW: 0.08, bottomY: 0.16, gunwaleY: 0.44 },
    { z: -2.15, halfW: 0.32, bottomY: -0.06, gunwaleY: 0.36 },
    { z: -1.1, halfW: 0.46, bottomY: -0.12, gunwaleY: 0.34 },
    { z: 0.0, halfW: 0.48, bottomY: -0.13, gunwaleY: 0.34 },
    { z: 1.15, halfW: 0.44, bottomY: -0.11, gunwaleY: 0.34 },
    { z: 2.15, halfW: 0.28, bottomY: -0.05, gunwaleY: 0.38 },
    { z: 2.8, halfW: 0.08, bottomY: 0.18, gunwaleY: 0.46 },
  ];

  const hullPositions: number[] = [];
  const hullIndices: number[] = [];
  for (let i = 0; i < hullSections.length; i += 1) {
    const s = hullSections[i]!;
    const bW = s.halfW * 0.62;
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
  const hullGeo = trackGeo(new THREE.BufferGeometry());
  hullGeo.setAttribute('position', new THREE.Float32BufferAttribute(hullPositions, 3));
  hullGeo.setIndex(hullIndices);
  hullGeo.computeVertexNormals();
  group.add(new THREE.Mesh(hullGeo, hullWoodMat));

  // Inner plank deck
  const deck = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.72, 0.06, 4.4)), deckMat);
  deck.position.set(0, 0.2, 0);
  group.add(deck);

  // Mineral-pigment side stripes along both gunwales (朱砂/石青/石绿/赭金)
  const gunwaleTrimGeo = trackGeo(new THREE.BoxGeometry(0.055, 0.075, 4.25));
  const scaleBandGeo = trackGeo(new THREE.BoxGeometry(0.045, 0.09, 3.8));
  for (const side of [-1, 1] as const) {
    const cinnabarTrim = new THREE.Mesh(gunwaleTrimGeo, cinnabarMat);
    cinnabarTrim.position.set(side * 0.47, 0.34, 0);
    group.add(cinnabarTrim);

    const azuriteBand = new THREE.Mesh(scaleBandGeo, azuriteMat);
    azuriteBand.position.set(side * 0.455, 0.25, 0);
    group.add(azuriteBand);

    // Restrained ochre-gold & malachite scale accents along midship
    const accentGeo = trackGeo(new THREE.BoxGeometry(0.05, 0.065, 0.22));
    for (let i = 0; i < 6; i += 1) {
      const zPos = -1.5 + i * 0.6;
      const accent = new THREE.Mesh(
        accentGeo,
        i % 2 === 0 ? ochreGoldMat : malachiteMat,
      );
      accent.position.set(side * 0.465, 0.25, zPos);
      group.add(accent);
    }
  }

  // 2. Sculpted Chinese Dragon Head at Bow (-Z)
  const headGroup = new THREE.Group();
  headGroup.position.set(0, 0.42, -2.78);

  // Curved S-neck
  const neckCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0.0, 0.14),
    new THREE.Vector3(0, 0.34, -0.14),
    new THREE.Vector3(0, 0.66, -0.06),
    new THREE.Vector3(0, 0.84, -0.26),
  ]);
  const neckMesh = new THREE.Mesh(
    trackGeo(new THREE.TubeGeometry(neckCurve, 14, 0.125, 8, false)),
    cinnabarMat,
  );
  headGroup.add(neckMesh);

  // Dorsal ochre mane ridge along neck
  const maneGeo = trackGeo(new THREE.BoxGeometry(0.06, 0.12, 0.12));
  for (let i = 0; i < 4; i += 1) {
    const mane = new THREE.Mesh(maneGeo, i % 2 === 0 ? ochreGoldMat : malachiteMat);
    mane.position.set(0, 0.24 + i * 0.16, 0.02 - i * 0.04);
    mane.rotation.x = -0.35;
    headGroup.add(mane);
  }

  // Dragon snout & brow
  const cranium = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.26, 0.22, 0.34)),
    cinnabarMat,
  );
  cranium.position.set(0, 0.86, -0.34);
  headGroup.add(cranium);

  const upperSnout = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.2, 0.12, 0.32)),
    ochreGoldMat,
  );
  upperSnout.position.set(0, 0.87, -0.58);
  headGroup.add(upperSnout);

  const lowerJaw = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.17, 0.07, 0.26)),
    cinnabarMat,
  );
  lowerJaw.position.set(0, 0.75, -0.52);
  lowerJaw.rotation.x = 0.22;
  headGroup.add(lowerJaw);

  // Small gilded antlers / horns & dark eyes
  const hornGeo = trackGeo(new THREE.CylinderGeometry(0.015, 0.032, 0.26, 6));
  const eyeGeo = trackGeo(new THREE.SphereGeometry(0.032, 6, 6));
  for (const side of [-1, 1] as const) {
    const horn = new THREE.Mesh(hornGeo, ochreGoldMat);
    horn.position.set(side * 0.1, 1.04, -0.26);
    horn.rotation.z = -side * 0.36;
    horn.rotation.x = 0.32;
    headGroup.add(horn);

    const eye = new THREE.Mesh(eyeGeo, inkEyeMat);
    eye.position.set(side * 0.135, 0.91, -0.4);
    headGroup.add(eye);
  }
  group.add(headGroup);

  // 3. Upturned Dragon Tail at Stern (+Z)
  const tailCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0.44, 2.72),
    new THREE.Vector3(0, 0.76, 3.02),
    new THREE.Vector3(0, 1.16, 3.22),
    new THREE.Vector3(0, 1.38, 3.12),
  ]);
  const tailMesh = new THREE.Mesh(
    trackGeo(new THREE.TubeGeometry(tailCurve, 12, 0.085, 7, false)),
    cinnabarMat,
  );
  group.add(tailMesh);

  const tailFin = new THREE.Mesh(
    trackGeo(new THREE.ConeGeometry(0.14, 0.34, 4)),
    ochreGoldMat,
  );
  tailFin.position.set(0, 1.44, 3.12);
  tailFin.rotation.x = -0.35;
  group.add(tailFin);

  // 4. Midship Drum (龙舟鼓) & Wooden Thwarts
  const drumStand = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.46, 0.28, 0.32)),
    hullWoodMat,
  );
  drumStand.position.set(0, 0.34, -1.65);
  group.add(drumStand);

  const drumBody = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.19, 0.19, 0.28, 12)),
    cinnabarMat,
  );
  drumBody.position.set(0, 0.56, -1.65);
  group.add(drumBody);

  const drumTop = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.175, 0.175, 0.025, 12)),
    drumSkinMat,
  );
  drumTop.position.set(0, 0.705, -1.65);
  group.add(drumTop);

  // Wooden rower benches (thwarts)
  const thwartGeo = trackGeo(new THREE.BoxGeometry(0.76, 0.05, 0.16));
  const paddleShaftGeo = trackGeo(new THREE.CylinderGeometry(0.014, 0.016, 0.85, 5));
  const paddleBladeGeo = trackGeo(new THREE.BoxGeometry(0.09, 0.26, 0.02));
  const paddlePivots: Array<{ pivot: THREE.Group; side: -1 | 1; index: number }> = [];

  for (let i = 0; i < 6; i += 1) {
    const zRow = -1.05 + i * 0.58;
    const thwart = new THREE.Mesh(thwartGeo, deckMat);
    thwart.position.set(0, 0.31, zRow);
    group.add(thwart);

    for (const side of [-1, 1] as const) {
      const pivot = new THREE.Group();
      pivot.position.set(side * 0.44, 0.34, zRow);

      const shaft = new THREE.Mesh(paddleShaftGeo, ochreGoldMat);
      shaft.position.set(side * 0.22, -0.26, 0);
      shaft.rotation.z = side * 0.55;
      pivot.add(shaft);

      const blade = new THREE.Mesh(paddleBladeGeo, cinnabarMat);
      blade.position.set(side * 0.42, -0.56, 0);
      blade.rotation.z = side * 0.55;
      pivot.add(blade);

      group.add(pivot);
      paddlePivots.push({ pivot, side, index: i });
    }
  }

  // 5. Stern Pennant Flag (龙旗) & Bow Mini Lantern (for dusk/night)
  const flagPole = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.015, 0.02, 1.05, 6)),
    hullWoodMat,
  );
  flagPole.position.set(0, 0.82, 2.38);
  flagPole.rotation.x = 0.14;
  group.add(flagPole);

  const pennantShape = new THREE.Shape();
  pennantShape.moveTo(0, 0);
  pennantShape.lineTo(0, -0.34);
  pennantShape.lineTo(0.46, -0.16);
  pennantShape.closePath();
  const pennantGeo = trackGeo(new THREE.ShapeGeometry(pennantShape));
  const pennantMat = trackMat(
    createMatteMaterial({
      color: INK_PALETTE.mineralCinnabar,
      roughness: 0.85,
      side: THREE.DoubleSide,
    }),
  );
  const pennant = new THREE.Mesh(pennantGeo, pennantMat);
  pennant.position.set(0, 1.32, 2.45);
  pennant.rotation.y = -Math.PI / 2;
  group.add(pennant);

  const bowLantern = new THREE.Mesh(
    trackGeo(new THREE.SphereGeometry(0.07, 8, 8)),
    lanternMat,
  );
  bowLantern.position.set(0, 0.62, -2.5);
  group.add(bowLantern);

  const glowTex = createSoftGlowTexture();
  textures.push(glowTex);
  const waterGlowMat = trackMat(
    new THREE.MeshBasicMaterial({
      map: glowTex,
      color: '#f5b868',
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
  );
  const waterGlow = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(1.4, 1.4)), waterGlowMat);
  waterGlow.rotation.x = -Math.PI / 2;
  waterGlow.position.set(0, 0.02, -2.35);
  group.add(waterGlow);

  const setTimeOfDay = (timeOfDay: TimeOfDay): void => {
    if (timeOfDay === 'day') {
      lanternMat.emissiveIntensity = 0.08;
      waterGlowMat.opacity = 0;
    } else if (timeOfDay === 'dusk') {
      lanternMat.emissiveIntensity = 0.62;
      waterGlowMat.opacity = 0.22;
    } else {
      lanternMat.emissiveIntensity = 1.15;
      waterGlowMat.opacity = 0.42;
    }
  };

  const update = (elapsed: number): void => {
    // Synchronized rhythmic rowing stroke
    const stroke = Math.sin(elapsed * 3.1);
    const dip = Math.cos(elapsed * 3.1);
    for (const p of paddlePivots) {
      const wave = Math.sin(elapsed * 3.1 - p.index * 0.16);
      p.pivot.rotation.x = wave * 0.38;
      p.pivot.rotation.z = p.side * (0.08 + dip * 0.12);
    }
    pennant.rotation.y = -Math.PI / 2 + stroke * 0.1;
  };

  const dispose = (): void => {
    for (const g of geometries) {
      g.dispose();
    }
    for (const m of materials) {
      m.dispose();
    }
    for (const t of textures) {
      t.dispose();
    }
    group.removeFromParent();
  };

  setTimeOfDay(initialTime);

  return {
    group,
    setTimeOfDay,
    update,
    dispose,
  };
}
