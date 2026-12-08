import assert from 'node:assert/strict';
import { test } from 'node:test';
import { build } from 'esbuild';
import { mkdir, writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import * as THREE from 'three';

await mkdir('.context/step13-tests', { recursive: true });
let createInstanceBatches;
try {
  const result = await build({ entryPoints: ['src/world/instanceBatches.ts'], bundle: true, platform: 'node', format: 'esm', write: false, external: ['three'] });
  const file = resolve('.context/step13-tests/instances.mjs');
  await writeFile(file, result.outputFiles[0].text);
  ({ createInstanceBatches } = await import(pathToFileURL(file).href));
} catch { /* Absence is asserted below as a missing implementation. */ }

test('batching preserves color and transforms across focus hiding, growth, removal and capacity growth', () => {
  assert.equal(typeof createInstanceBatches, 'function', 'instance batching implementation must exist');
  const root = new THREE.Group(); const batches = createInstanceBatches(root);
  const sources = [];
  for (let i = 0; i < 40; i++) {
    const g = new THREE.Group(); g.position.set(i * 2 - 85, 1.4, 70);
    const m = new THREE.Mesh(new THREE.BoxGeometry(2, 3, 4), new THREE.MeshStandardMaterial({ color: i % 2 ? '#89a18b' : '#a2b59b' }));
    m.position.y = 1.5; g.add(m); root.add(g); sources.push(g);
    batches.add(g);
  }
  batches.sync();
  const meshes = () => root.children.filter(o => o.isInstancedMesh);
  assert.equal(meshes().length, 1, 'color differences use instanceColor, not extra draw calls');
  assert.equal(meshes()[0].count, 40);
  assert.ok(meshes()[0].instanceColor);
  assert.equal(meshes()[0].frustumCulled, false);
  const matrix = new THREE.Matrix4(); meshes()[0].getMatrixAt(0, matrix);
  assert.equal(matrix.elements[12], -85); assert.ok(Math.abs(matrix.elements[13] - 2.9) < 1e-6); assert.equal(matrix.elements[14], 70);
  sources[0].visible = false; batches.sync(); meshes()[0].getMatrixAt(0, matrix);
  assert.equal(matrix.elements[0], 0); assert.equal(matrix.elements[5], 0);
  sources[0].visible = true; sources[0].scale.set(1, 0.5, 1); batches.sync(); meshes()[0].getMatrixAt(0, matrix);
  assert.equal(matrix.elements[5], 1.5); assert.ok(Math.abs(matrix.elements[13] - 2.15) < 1e-6, 'growth stays grounded');
  const material = meshes()[0].material; let disposed = 0;
  material.addEventListener('dispose', () => disposed++);
  for (const source of sources) { batches.remove(source); source.removeFromParent(); }
  assert.equal(meshes().length, 0); assert.equal(disposed, 1, 'empty batches release GPU material and instance buffers');
  batches.dispose();
  for (const source of sources) source.traverse(o => { o.geometry?.dispose(); o.material?.dispose(); });
});

test('translated willow planes and multi-material boxes retain their geometry and material groups', () => {
  assert.equal(typeof createInstanceBatches, 'function');
  const root = new THREE.Group(); const batches = createInstanceBatches(root);
  const plant = new THREE.Group(); root.add(plant);
  const frond = new THREE.Mesh(new THREE.PlaneGeometry(0.68, 2.55).translate(0, -1.275, 0), new THREE.MeshStandardMaterial());
  plant.add(frond); batches.add(plant); batches.sync();
  const batch = root.children.find(o => o.isInstancedMesh); const m = new THREE.Matrix4(); batch.getMatrixAt(0, m);
  const top = new THREE.Vector3(0, 0.5, 0).applyMatrix4(m); const bottom = new THREE.Vector3(0, -0.5, 0).applyMatrix4(m);
  assert.ok(Math.abs(top.y) < 1e-7); assert.ok(Math.abs(bottom.y + 2.55) < 1e-7);
  const box = new THREE.Group(); box.add(new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), Array.from({ length: 6 }, (_, i) => new THREE.MeshStandardMaterial({ color: i * 1000 })))); root.add(box);
  batches.add(box); batches.sync();
  assert.ok(root.children.filter(o => o.isInstancedMesh).length > 1);
  batches.dispose();
});

test('same-style ridge outlines combine without losing local transforms or growth ownership', () => {
  assert.equal(typeof createInstanceBatches, 'function');
  const root = new THREE.Group(); const batches = createInstanceBatches(root);
  const house = new THREE.Group(); root.add(house);
  for (const x of [-2, 2]) {
    const piece = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial());
    piece.position.set(x, 4, 0);
    const line = new THREE.LineSegments(new THREE.EdgesGeometry(piece.geometry), new THREE.LineBasicMaterial({ color: '#262321', transparent: true, opacity: 0.18 }));
    line.renderOrder = 2; piece.add(line); house.add(piece);
  }
  batches.add(house); batches.sync();
  const outlines = []; house.traverse(o => { if (o.isLineSegments) outlines.push(o); });
  assert.equal(outlines.length, 1, 'one draw call per outline style within a growing house');
  assert.equal(outlines[0].parent, house);
  outlines[0].geometry.computeBoundingBox();
  assert.equal(outlines[0].geometry.boundingBox.min.x, -2.5);
  assert.equal(outlines[0].geometry.boundingBox.max.x, 2.5);
  assert.equal(outlines[0].geometry.boundingBox.min.y, 3.5);
  assert.equal(outlines[0].geometry.attributes.position.count, 48);
  batches.dispose();
});

test('deleting an interior slot uploads its hidden matrix alongside a moving survivor', () => {
  const root = new THREE.Group(), batches = createInstanceBatches(root);
  const objects = [];
  for (const x of [-2, 2]) {
    const group = new THREE.Group(); group.position.x = x;
    group.add(new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial()));
    root.add(group); batches.add(group, true); objects.push(group);
  }
  batches.sync();
  const batch = root.children.find(o => o.isInstancedMesh);
  const uploaded = batch.instanceMatrix.array.slice();
  batch.instanceMatrix.clearUpdateRanges(); // The renderer consumed the previous frame.
  batches.remove(objects[0]); objects[0].removeFromParent();
  objects[1].scale.y = 0.7; batches.sync();
  for (const { start, count } of batch.instanceMatrix.updateRanges) uploaded.set(batch.instanceMatrix.array.slice(start, start + count), start);
  assert.equal(uploaded[0], 0, 'removed geometry must disappear in the uploaded GPU buffer');
  assert.equal(uploaded[5], 0);
  batches.dispose();
});
