export type ShoreEdge = readonly [number, number, number, number];

/** Separable squared Euclidean distance transform, O(pixels + rasterized shoreline). */
export function buildShoreDistances(
  edges: readonly ShoreEdge[],
  bounds: { minX: number; minZ: number; width: number; depth: number },
  size: number,
): { distances: Float32Array; segmentChecks: number } {
  const count = size * size;
  const field = new Float64Array(count).fill(1e20);
  const labels = new Int32Array(count).fill(-1);
  const sx = bounds.width / size, sz = bounds.depth / size;
  let segmentChecks = 0;
  const squared = (x: number, z: number, edge: ShoreEdge): number => {
    const [ax, az, bx, bz] = edge;
    const ex = bx - ax, ez = bz - az;
    const t = Math.max(0, Math.min(1, ((x - ax) * ex + (z - az) * ez) / (ex * ex + ez * ez)));
    const dx = x - ax - t * ex, dz = z - az - t * ez;
    segmentChecks++;
    return dx * dx + dz * dz;
  };
  // Boundary seeds retain their segment ID, including the actual 16-sided islet waterline.
  for (let e = 0; e < edges.length; e++) {
    const edge = edges[e]!;
    const x0 = Math.max(0, Math.floor((Math.min(edge[0], edge[2]) - bounds.minX) / sx - 1));
    const x1 = Math.min(size - 1, Math.ceil((Math.max(edge[0], edge[2]) - bounds.minX) / sx));
    const y0 = Math.max(0, Math.floor((Math.min(edge[1], edge[3]) - bounds.minZ) / sz - 1));
    const y1 = Math.min(size - 1, Math.ceil((Math.max(edge[1], edge[3]) - bounds.minZ) / sz));
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const d = squared(bounds.minX + (x + 0.5) * sx, bounds.minZ + (y + 0.5) * sz, edge);
      const i = y * size + x;
      if (d < field[i]!) { field[i] = d; labels[i] = e; }
    }
  }
  const f = new Float64Array(size), d = new Float64Array(size);
  const ids = new Int32Array(size), outputIds = new Int32Array(size);
  const sites = new Int32Array(size), breaks = new Float64Array(size + 1);
  const transform = (step: number): void => {
    let k = 0;
    sites[0] = 0; breaks[0] = -Infinity; breaks[1] = Infinity;
    for (let q = 1; q < size; q++) {
      let v = sites[k]!;
      let intersection = (f[q]! - f[v]! + step * step * (q * q - v * v)) / (2 * step * step * (q - v));
      while (intersection <= breaks[k]!) {
        k--; v = sites[k]!;
        intersection = (f[q]! - f[v]! + step * step * (q * q - v * v)) / (2 * step * step * (q - v));
      }
      k++; sites[k] = q; breaks[k] = intersection; breaks[k + 1] = Infinity;
    }
    k = 0;
    for (let q = 0; q < size; q++) {
      while (breaks[k + 1]! < q) k++;
      const v = sites[k]!;
      d[q] = (q - v) * (q - v) * step * step + f[v]!;
      outputIds[q] = ids[v]!;
    }
  };
  for (let x = 0; x < size; x++) {
    for (let y = 0; y < size; y++) { f[y] = field[y * size + x]!; ids[y] = labels[y * size + x]!; }
    transform(sz);
    for (let y = 0; y < size; y++) { field[y * size + x] = d[y]!; labels[y * size + x] = outputIds[y]!; }
  }
  const nearest = new Int32Array(count);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) { f[x] = field[y * size + x]!; ids[x] = labels[y * size + x]!; }
    transform(sx);
    for (let x = 0; x < size; x++) nearest[y * size + x] = outputIds[x]!;
  }
  const distances = new Float32Array(count);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const i = y * size + x, e = nearest[i]!;
    // Project onto the original segment to remove pixel stair-steps at subpixel waterlines.
    distances[i] = e < 0 ? Infinity : Math.sqrt(squared(bounds.minX + (x + 0.5) * sx, bounds.minZ + (y + 0.5) * sz, edges[e]!));
  }
  return { distances, segmentChecks };
}
