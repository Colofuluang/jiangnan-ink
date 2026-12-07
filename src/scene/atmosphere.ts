import * as THREE from 'three';
import { TimePreset } from '../style/palette';
import { createMountainWashTexture, createSkyGradientTexture } from '../style/textures';

interface MountainBandSpec {
  radius: number;
  baseY: number;
  minHeight: number;
  maxHeight: number;
  seedOffset: number;
  color: string;
  opacity: number;
}

function buildMountainRibbon(
  spec: MountainBandSpec,
  fogColor: string,
): THREE.Mesh {
  const segments = 128;
  const arcStart = -Math.PI * 0.82;
  const arcEnd = Math.PI * 0.82;

  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i <= segments; i += 1) {
    const t = i / segments;
    const angle = arcStart + (arcEnd - arcStart) * t;
    // Centered on -Z horizon
    const x = Math.sin(angle) * spec.radius;
    const z = -Math.cos(angle) * spec.radius;

    // Gentle shan-shui multi-harmonic ridge silhouette
    const p = t * Math.PI * 2 + spec.seedOffset;
    const ridgeNoise =
      0.5 +
      0.24 * Math.sin(p * 2.1 + 0.6) +
      0.16 * Math.sin(p * 4.3 + 1.9) +
      0.1 * Math.cos(p * 7.1 + 0.4);

    // Taper smoothly toward the outer flanks
    const flankFade = Math.sin(t * Math.PI);
    const height =
      spec.minHeight +
      (spec.maxHeight - spec.minHeight) *
        Math.max(0.08, ridgeNoise) *
        (0.45 + 0.55 * flankFade);

    // Bottom vertex (v = 0 -> bottom of canvas -> mistColor)
    positions.push(x, spec.baseY, z);
    uvs.push(t, 0);

    // Top ridge vertex (v = 1 -> top of canvas -> crestColor)
    positions.push(x, spec.baseY + height, z);
    uvs.push(t, 1);

    if (i < segments) {
      const a = i * 2;
      const b = a + 1;
      const c = a + 2;
      const d = a + 3;
      indices.push(a, c, b, b, c, d);
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();

  const texture = createMountainWashTexture(spec.color, fogColor);
  const material = new THREE.MeshBasicMaterial({
    map: texture,
    transparent: true,
    opacity: spec.opacity,
    side: THREE.DoubleSide,
    fog: true,
    depthWrite: false,
  });

  const mesh = new THREE.Mesh(geometry, material);
  mesh.renderOrder = -1;
  return mesh;
}

export function createAtmosphere(
  scene: THREE.Scene,
  preset: TimePreset,
): THREE.Group {
  scene.background = new THREE.Color(preset.fogColor);
  scene.fog = new THREE.FogExp2(preset.fogColor, preset.fogDensity);

  const group = new THREE.Group();
  group.name = 'atmosphere';

  // Xuan-paper vertical gradient sky dome
  const skyGeo = new THREE.SphereGeometry(210, 32, 24);
  const skyTex = createSkyGradientTexture(
    preset.skyTop,
    preset.skyMid,
    preset.skyHorizon,
  );
  const skyMat = new THREE.MeshBasicMaterial({
    map: skyTex,
    side: THREE.BackSide,
    fog: false,
    depthWrite: false,
  });
  const skyDome = new THREE.Mesh(skyGeo, skyMat);
  skyDome.renderOrder = -2;
  group.add(skyDome);

  // 3 layered distant ink-wash mountain silhouettes melting into FogExp2
  const [nearColor, midColor, farColor] = preset.mountainLayers;
  const bands: MountainBandSpec[] = [
    {
      radius: 138,
      baseY: -3,
      minHeight: 16,
      maxHeight: 42,
      seedOffset: 0.4,
      color: farColor,
      opacity: 0.72,
    },
    {
      radius: 112,
      baseY: -2.5,
      minHeight: 11,
      maxHeight: 30,
      seedOffset: 2.35,
      color: midColor,
      opacity: 0.82,
    },
    {
      radius: 88,
      baseY: -2,
      minHeight: 7,
      maxHeight: 20,
      seedOffset: 4.15,
      color: nearColor,
      opacity: 0.88,
    },
  ];

  for (const band of bands) {
    group.add(buildMountainRibbon(band, preset.fogColor));
  }

  scene.add(group);
  return group;
}
