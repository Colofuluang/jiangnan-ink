import * as THREE from 'three';
import { createSoftGlowTexture } from '../style/step3Textures';

/** Small depth-tested billboards follow their emitting meshes through rebuild/growth. */
export function createLightHalos() {
  const texture = createSoftGlowTexture();
  const materials = new Map<THREE.MeshStandardMaterial, THREE.SpriteMaterial>();
  const sprites: THREE.Sprite[] = [];
  let warmBoost = 0;
  const baseHaloColor = new THREE.Color('#ffc27a');
  const festiveHaloColor = new THREE.Color('#ff9d52');
  const activeHaloColor = new THREE.Color('#ffc27a');
  const attach = (root: THREE.Object3D, sources: THREE.MeshStandardMaterial[]): void => {
    const emitters: THREE.Mesh[] = [];
    root.traverse(obj => {
      if (obj instanceof THREE.Mesh && sources.includes(obj.material as THREE.MeshStandardMaterial)) emitters.push(obj);
    });
    for (const mesh of emitters) {
      const source = mesh.material as THREE.MeshStandardMaterial;
      let material = materials.get(source);
      if (!material) {
        material = new THREE.SpriteMaterial({ map: texture, color: '#ffc27a', blending: THREE.AdditiveBlending, depthTest: true, depthWrite: false, opacity: 0, toneMapped: false });
        materials.set(source, material);
      }
      mesh.geometry.computeBoundingBox();
      const box = mesh.geometry.boundingBox!;
      const size = box.getSize(new THREE.Vector3());
      const sprite = new THREE.Sprite(material);
      sprite.name = 'warm-light-halo';
      sprite.userData.inkOutlineExclude = true;
      // Window boxes face local +Z; round lanterns need glow beyond their body silhouette.
      sprite.position.set(0, 0, size.z < 0.2 ? box.max.z + 0.055 : 0);
      sprite.scale.set(Math.max(0.8, size.x * 1.65), Math.max(0.8, size.y * 1.8), 1);
      mesh.add(sprite);
      sprites.push(sprite);
    }
  };
  return {
    attach,
    detach: (root: THREE.Object3D): void => {
      const removed = new Set<THREE.Object3D>();
      root.traverse(obj => removed.add(obj));
      for (let i = sprites.length - 1; i >= 0; i--) {
        if (removed.has(sprites[i]!)) { sprites[i]!.removeFromParent(); sprites.splice(i, 1); }
      }
    },
    setWarmBoost: (boost: number): void => {
      warmBoost = Math.max(0, Math.min(1, boost));
      activeHaloColor.copy(baseHaloColor).lerp(festiveHaloColor, warmBoost);
      for (const material of materials.values()) {
        material.color.copy(activeHaloColor);
      }
    },
    update: (): void => {
      const opacityMul = 0.18 + warmBoost * 0.08;
      const opacityCap = 0.30 + warmBoost * 0.14;
      for (const [source, material] of materials) {
        material.color.copy(activeHaloColor);
        material.opacity = source.emissiveIntensity < 0.1 ? 0 : Math.min(opacityCap, source.emissiveIntensity * opacityMul);
      }
      for (const sprite of sprites) sprite.visible = (sprite.material as THREE.SpriteMaterial).opacity > 0.01;
    },
    count: (): number => sprites.filter(s => {
      for (let p: THREE.Object3D | null = s; p; p = p.parent) if (!p.visible) return false;
      return true;
    }).length,
    clear: (): void => {
      for (const sprite of sprites) sprite.removeFromParent();
      sprites.length = 0;
      for (const material of materials.values()) material.dispose();
      materials.clear();
    },
    dispose: (): void => { texture.dispose(); },
  };
}
