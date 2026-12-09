import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

interface Slot {
  source: THREE.Mesh;
  local: THREE.Matrix4;
  batch: Batch;
  index: number;
  last: Float64Array;
}

interface Batch {
  mesh: THREE.InstancedMesh;
  sourceMaterial: THREE.MeshStandardMaterial;
  used: Set<number>;
  free: number[];
  capacity: number;
  textures: THREE.Texture[];
}

/** Render repeated primitives globally while keeping their original growth/sway/halo nodes. */
export function createInstanceBatches(root: THREE.Group) {
  const batches = new Map<string, Batch>();
  const owners = new Map<THREE.Object3D, { slots: Slot[]; dynamic: boolean; last: Float64Array; visible: boolean }>();
  const geometries = new Map<string, THREE.BufferGeometry>();
  const normalized = new WeakMap<THREE.BufferGeometry, { key: string; local: THREE.Matrix4 } | null>();
  const hidden = new THREE.Matrix4().makeScale(0, 0, 0);
  const matrix = new THREE.Matrix4();
  const inverseRoot = new THREE.Matrix4();
  const white = new THREE.Color('white');

  const shape = (g: THREE.BufferGeometry): { key: string; local: THREE.Matrix4 } | null => {
    if (normalized.has(g)) return normalized.get(g)!;
    let unit: THREE.BufferGeometry;
    let key: string;
    const local = new THREE.Matrix4();
    if (g.userData.jiangnanGableSize) {
      const [x, y, z] = g.userData.jiangnanGableSize as [number, number, number];
      key = 'jiangnan-gable-prism';
      unit = g.clone().scale(1 / x, 1 / y, 1 / z);
      unit.computeVertexNormals();
      local.makeScale(x, y, z);
    } else if (g instanceof THREE.BoxGeometry || g instanceof THREE.PlaneGeometry) {
      g.computeBoundingBox();
      const size = g.boundingBox!.getSize(new THREE.Vector3());
      const center = g.boundingBox!.getCenter(new THREE.Vector3());
      const p = g.parameters;
      const box = g instanceof THREE.BoxGeometry;
      key = `${box ? 'box' : 'plane'}:${p.widthSegments}:${p.heightSegments}:${box ? g.parameters.depthSegments : 0}`;
      unit = box ? new THREE.BoxGeometry(1, 1, 1, p.widthSegments, p.heightSegments, g.parameters.depthSegments) : new THREE.PlaneGeometry(1, 1, p.widthSegments, p.heightSegments);
      local.makeScale(size.x, size.y, box ? size.z : 1).setPosition(center);
    } else if (g instanceof THREE.SphereGeometry) {
      const p = g.parameters;
      key = `sphere:${p.widthSegments}:${p.heightSegments}:${p.phiStart}:${p.phiLength}:${p.thetaStart}:${p.thetaLength}`;
      unit = new THREE.SphereGeometry(1, p.widthSegments, p.heightSegments, p.phiStart, p.phiLength, p.thetaStart, p.thetaLength);
      local.makeScale(p.radius, p.radius, p.radius);
    } else if (g instanceof THREE.CylinderGeometry && !(g instanceof THREE.ConeGeometry)) {
      const p = g.parameters;
      const radius = Math.max(p.radiusTop, p.radiusBottom);
      const top = p.radiusTop / radius, bottom = p.radiusBottom / radius;
      key = `cylinder:${top}:${bottom}:${p.radialSegments}:${p.heightSegments}:${p.openEnded}:${p.thetaStart}:${p.thetaLength}`;
      unit = new THREE.CylinderGeometry(top, bottom, 1, p.radialSegments, p.heightSegments, p.openEnded, p.thetaStart, p.thetaLength);
      local.makeScale(radius, p.height, radius);
    } else if (g instanceof THREE.ConeGeometry) {
      const p = g.parameters;
      key = `cone:${p.radialSegments}:${p.heightSegments}:${p.openEnded}:${p.thetaStart}:${p.thetaLength}`;
      unit = new THREE.ConeGeometry(1, 1, p.radialSegments, p.heightSegments, p.openEnded, p.thetaStart, p.thetaLength);
      local.makeScale(p.radius, p.height, p.radius);
    } else if (g instanceof THREE.CircleGeometry) {
      const p = g.parameters;
      key = `circle:${p.segments}:${p.thetaStart}:${p.thetaLength}`;
      unit = new THREE.CircleGeometry(1, p.segments, p.thetaStart, p.thetaLength);
      local.makeScale(p.radius, p.radius, 1);
    } else {
      normalized.set(g, null);
      return null;
    }
    if (geometries.has(key)) unit.dispose();
    else geometries.set(key, unit);
    const result = { key, local };
    normalized.set(g, result);
    return result;
  };

  const textureKey = (t: THREE.Texture | null): string => t ? `${t.source.uuid}:${t.repeat.toArray()}:${t.offset.toArray()}:${t.rotation}:${t.wrapS}:${t.wrapT}:${t.colorSpace}` : '-';
  const materialKey = (m: THREE.MeshStandardMaterial): string => [
    textureKey(m.map), textureKey(m.emissiveMap), m.emissive.getHex(), m.side,
    m.alphaTest, m.roughness, m.metalness, m.depthWrite, m.polygonOffset ? m.polygonOffsetFactor : 0, m.customProgramCacheKey(),
  ].join('|');

  const newMesh = (geometry: THREE.BufferGeometry, material: THREE.Material, capacity: number): THREE.InstancedMesh => {
    const mesh = new THREE.InstancedMesh(geometry, material, capacity);
    mesh.name = 'town-instance-batch';
    mesh.frustumCulled = false;
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.count = 0;
    root.add(mesh);
    return mesh;
  };

  const batchFor = (key: string, geometry: THREE.BufferGeometry, source: THREE.MeshStandardMaterial): Batch => {
    const existing = batches.get(key);
    if (existing) return existing;
    const material = source.clone();
    material.onBeforeCompile = source.onBeforeCompile;
    material.customProgramCacheKey = source.customProgramCacheKey;
    material.color.copy(white);
    const textures: THREE.Texture[] = [];
    for (const field of ['map', 'emissiveMap'] as const) {
      if (source[field]) {
        material[field] = source[field]!.clone();
        material[field]!.needsUpdate = true;
        textures.push(material[field]!);
      }
    }
    const batch = { mesh: newMesh(geometry, material, 16), sourceMaterial: source, used: new Set<number>(), free: [] as number[], capacity: 16, textures };
    batches.set(key, batch);
    return batch;
  };

  const add = (owner: THREE.Object3D, dynamic = false): void => {
    if (owners.has(owner)) return;
    // Curved branches are unique, so merge their static local geometry once per tree.
    const branches = new Map<THREE.Material, THREE.Mesh[]>();
    owner.updateWorldMatrix(true, true);
    const outlines = new Map<string, THREE.LineSegments<THREE.BufferGeometry, THREE.LineBasicMaterial>[]>();
    owner.traverse(obj => {
      if (obj instanceof THREE.Mesh && obj.geometry instanceof THREE.TubeGeometry && !Array.isArray(obj.material)) {
        const list = branches.get(obj.material) ?? [];
        list.push(obj); branches.set(obj.material, list);
      }
      if (obj instanceof THREE.LineSegments && obj.material instanceof THREE.LineBasicMaterial) {
        const m = obj.material;
        const key = `${m.color.getHex()}:${m.opacity}:${m.transparent}:${m.depthTest}:${m.depthWrite}:${obj.renderOrder}`;
        const list = outlines.get(key) ?? [];
        list.push(obj as THREE.LineSegments<THREE.BufferGeometry, THREE.LineBasicMaterial>); outlines.set(key, list);
      }
    });
    for (const lines of outlines.values()) {
      if (lines.length < 2) continue;
      const inverse = owner.matrixWorld.clone().invert();
      const local = lines.map(line => line.geometry.clone().applyMatrix4(new THREE.Matrix4().multiplyMatrices(inverse, line.matrixWorld)));
      const geometry = mergeGeometries(local);
      for (const g of local) g.dispose();
      if (!geometry) continue;
      const first = lines[0]!;
      const discarded = new Set<THREE.Material>();
      for (const line of lines) {
        line.removeFromParent(); line.geometry.dispose();
        if (line.material !== first.material) discarded.add(line.material);
      }
      for (const material of discarded) material.dispose();
      const line = new THREE.LineSegments(geometry, first.material);
      line.userData.inkLegacyEdge = lines.some(source => source.userData.inkLegacyEdge);
      line.renderOrder = first.renderOrder;
      owner.add(line);
    }
    for (const [material, meshes] of branches) {
      if (meshes.length < 2) continue;
      const inverse = owner.matrixWorld.clone().invert();
      const local = meshes.map(m => m.geometry.clone().applyMatrix4(new THREE.Matrix4().multiplyMatrices(inverse, m.matrixWorld)));
      const geometry = mergeGeometries(local);
      for (const g of local) g.dispose();
      if (!geometry) continue;
      for (const m of meshes) { m.removeFromParent(); m.geometry.dispose(); }
      const branch = new THREE.Mesh(geometry, material);
      branch.castShadow = branch.receiveShadow = true;
      owner.add(branch);
    }
    const slots: Slot[] = [];
    owner.traverse(obj => {
      if (!(obj instanceof THREE.Mesh) || obj instanceof THREE.InstancedMesh || obj.userData.instancedSource) return;
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      if (!mats.every(m => m instanceof THREE.MeshStandardMaterial && !m.transparent)) return;
      const canonical = shape(obj.geometry);
      if (!canonical) return;
      const unit = geometries.get(canonical.key)!;
      const parts = Array.isArray(obj.material) ? obj.geometry.groups : [{ start: 0, count: unit.index?.count ?? 0, materialIndex: 0 }];
      for (const part of parts) {
        const material = mats[part.materialIndex ?? 0] as THREE.MeshStandardMaterial;
        const geoKey = Array.isArray(obj.material) ? `${canonical.key}:${part.start}:${part.count}` : canonical.key;
        if (!geometries.has(geoKey)) {
          const subset = unit.clone();
          subset.setIndex(Array.from(unit.index!.array.slice(part.start, part.start + part.count)));
          subset.clearGroups();
          geometries.set(geoKey, subset);
        }
        const batch = batchFor(`${geoKey}|${materialKey(material)}`, geometries.get(geoKey)!, material);
        const index = batch.free.pop() ?? batch.mesh.count;
        if (index >= batch.capacity) {
          const previous = batch.mesh;
          batch.capacity *= 2;
          batch.mesh = newMesh(previous.geometry, previous.material as THREE.Material, batch.capacity);
          batch.mesh.instanceMatrix.array.set(previous.instanceMatrix.array);
          if (previous.instanceColor) {
            batch.mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(batch.capacity * 3).fill(1), 3);
            batch.mesh.instanceColor.array.set(previous.instanceColor.array);
          }
          batch.mesh.count = previous.count;
          previous.removeFromParent(); previous.dispose();
        }
        batch.mesh.count = Math.max(batch.mesh.count, index + 1);
        batch.mesh.setMatrixAt(index, hidden);
        batch.mesh.setColorAt(index, material.color);
        batch.mesh.instanceColor!.needsUpdate = true;
        batch.used.add(index);
        slots.push({ source: obj, local: canonical.local, batch, index, last: new Float64Array(16).fill(NaN) });
      }
      obj.userData.instancedSource = true;
      // Disable only this mesh's rendering, not its outline/halo children or growth parents.
      obj.layers.disable(0);
      // All moving parts use their retained parent pivots; primitive-local transforms are static.
      obj.updateMatrix(); obj.matrixAutoUpdate = false;
    });
    owners.set(owner, { slots, dynamic, last: new Float64Array(16).fill(NaN), visible: false });
  };

  const remove = (owner: THREE.Object3D): void => {
    for (const slot of owners.get(owner)?.slots ?? []) {
      const { batch, index } = slot;
      batch.mesh.setMatrixAt(index, hidden);
      batch.mesh.instanceMatrix.addUpdateRange(index * 16, 16);
      batch.mesh.instanceMatrix.needsUpdate = true;
      batch.used.delete(index);
      batch.free.push(index);
      while (batch.mesh.count > 0 && !batch.used.has(batch.mesh.count - 1)) batch.mesh.count--;
      if (batch.used.size === 0) {
        for (const [key, value] of batches) if (value === batch) { batches.delete(key); break; }
        batch.mesh.removeFromParent(); batch.mesh.dispose();
        (batch.mesh.material as THREE.Material).dispose();
        for (const t of batch.textures) t.dispose();
      }
    }
    owners.delete(owner);
  };

  const sync = (): void => {
    root.updateWorldMatrix(true, true);
    inverseRoot.copy(root.matrixWorld).invert();
    for (const [owner, state] of owners) {
      let ownerVisible = true;
      for (let p: THREE.Object3D | null = owner; p; p = p.parent) if (!p.visible) { ownerVisible = false; break; }
      let changed = ownerVisible !== state.visible;
      for (let i = 0; i < 16 && !changed; i++) changed = owner.matrixWorld.elements[i] !== state.last[i];
      if (!state.dynamic && !changed) continue;
      state.last.set(owner.matrixWorld.elements); state.visible = ownerVisible;
      for (const slot of state.slots) {
        let visible = ownerVisible;
        if (visible && state.dynamic) for (let p: THREE.Object3D | null = slot.source; p !== owner && p; p = p.parent) if (!p.visible) { visible = false; break; }
        matrix.copy(visible ? slot.source.matrixWorld : hidden);
        if (visible) matrix.premultiply(inverseRoot).multiply(slot.local);
        const values = matrix.elements;
        let different = false;
        for (let i = 0; i < 16 && !different; i++) different = values[i] !== slot.last[i];
        if (different) {
          slot.batch.mesh.setMatrixAt(slot.index, matrix);
          slot.batch.mesh.instanceMatrix.addUpdateRange(slot.index * 16, 16);
          slot.batch.mesh.instanceMatrix.needsUpdate = true;
          slot.last.set(values);
        }
      }
    }
    for (const batch of batches.values()) {
      (batch.mesh.material as THREE.MeshStandardMaterial).emissiveIntensity = batch.sourceMaterial.emissiveIntensity;
    }
  };

  const invalidate = (owner: THREE.Object3D): void => {
    const state = owners.get(owner);
    if (state) {
      state.last.fill(NaN);
    }
  };

  return {
    add, remove, sync, invalidate,
    getStats: () => ({ batches: batches.size, instances: [...batches.values()].reduce((n, b) => n + b.used.size, 0), owners: owners.size }),
    dispose: (): void => {
      for (const owner of owners.keys()) remove(owner);
      for (const geometry of geometries.values()) geometry.dispose();
      geometries.clear();
    },
  };
}
