import {
  CELL_SIZE, GRID_SIZE, V2_GRID_SIZE, V2_GRID_OFFSET, WORLD_SCHEMA_VERSION,
  createBaseWorld, getStructureFootprint, isStructureCompatibleWithTerrain,
  type CellStructure, type JiangnanCell, type JiangnanWorld,
} from './grid';
import type { Season, TimeOfDay, WeatherType } from '../style/palette';

const PREFIX = '#scroll=v2.';
const V1_PREFIX = '#scroll=v1.';
export const MAX_SHARE_HASH_LENGTH = 4096;
const MAX_BYTES = Math.floor((MAX_SHARE_HASH_LENGTH - PREFIX.length) * 3 / 4);
const TERRAINS = ['water', 'stoneBank', 'islet'] as const;
const STRUCTURES = ['none', 'house', 'teahouse', 'operaStage', 'watersideCorridor', 'pavilion', 'courtyardWall', 'archBridge', 'zigzagBridge', 'flatBridge', 'paifang', 'dock', 'pagoda', 'willow', 'peach', 'lotus', 'bamboo', 'taihuRock', 'stoneLantern'] as const;
const TIMES = ['day', 'dusk', 'night'] as const;
const WEATHERS = ['clear', 'rain'] as const;
const SEASONS = ['spring', 'summer', 'autumn', 'winter'] as const;
const FIELDS = ['facing', 'houseVariant', 'pavilionVariant', 'wallWindow', 'spanCells', 'offsetX', 'offsetZ'] as const;
const ENUMS = [['N', 'E', 'S', 'W'], ['front2F', 'teahouse1F', 'back2F', 'cottage1F', 'balcony2F', 'shopResidence'], ['square', 'hexagon'], ['octagon', 'circle', 'none'], [1, 2]] as const;
export interface ShareAmbience { timeOfDay: TimeOfDay; weather: WeatherType; season: Season }
export type ShareError = 'HASH_TOO_LONG' | 'INVALID_PREFIX' | 'INVALID_BASE64URL' | 'TRUNCATED' | 'INVALID_SCHEMA' | 'INCOMPATIBLE_TERRAIN' | 'RLE_LIMIT' | 'TRAILING_DATA';
type Failure = { ok: false; error: ShareError };
export type DecodeShareResult = { ok: true; world: JiangnanWorld; ambience: ShareAmbience } | Failure;
const fail = (error: ShareError): Failure => ({ ok: false, error });
function reject(error: ShareError): never { throw new Error(error); }
function caught(error: unknown): Failure {
  return fail(error instanceof Error && ['HASH_TOO_LONG','INVALID_PREFIX','INVALID_BASE64URL','TRUNCATED','INVALID_SCHEMA','INCOMPATIBLE_TERRAIN','RLE_LIMIT','TRAILING_DATA'].includes(error.message) ? error.message as ShareError : 'INVALID_SCHEMA');
}
function keys(value: unknown, allowed: readonly string[]): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value) &&
    (Object.getPrototypeOf(value) === Object.prototype || Object.getPrototypeOf(value) === null) &&
    Reflect.ownKeys(value).every(key => typeof key === 'string' && allowed.includes(key));
}
function validStructure(raw: unknown): raw is CellStructure {
  if (!keys(raw, ['type', ...FIELDS]) || !STRUCTURES.includes(raw.type as typeof STRUCTURES[number])) return false;
  return FIELDS.every((key, i) => {
    if (!Object.hasOwn(raw, key)) return true;
    const value = raw[key];
    return i < 5 ? (ENUMS[i] as readonly unknown[]).includes(value) :
      typeof value === 'number' && Number.isFinite(value) && Math.abs(value) <= CELL_SIZE / 2;
  });
}
function validateWorld(world: unknown, size = GRID_SIZE, version = WORLD_SCHEMA_VERSION as number): asserts world is JiangnanWorld {
  if (!keys(world, ['version','cols','rows','cellSize','originX','originZ','cells']) || world.version !== version || world.cols !== size || world.rows !== size || world.cellSize !== CELL_SIZE || world.originX !== -size * CELL_SIZE / 2 || world.originZ !== -size * CELL_SIZE / 2 - CELL_SIZE * 1.5 || !Array.isArray(world.cells) || world.cells.length !== size * size) reject('INVALID_SCHEMA');
  const cells = world.cells as JiangnanCell[];
  for (let i = 0; i < cells.length; i++) {
    const cell = cells[i];
    if (!keys(cell, ['col','row','terrain','structure']) || cell.col !== i % size || cell.row !== Math.floor(i / size) || !TERRAINS.includes(cell.terrain) || !validStructure(cell.structure)) reject('INVALID_SCHEMA');
    if (!isStructureCompatibleWithTerrain(cell.structure.type, cell.terrain)) reject('INCOMPATIBLE_TERRAIN');
  }
  const reserved = new Set<number>();
  for (const cell of cells) {
    if (cell.structure.type !== 'teahouse') continue;
    for (const p of getStructureFootprint(cell.col, cell.row, cell.structure)) {
      if (p.col < 0 || p.col >= size || p.row < 0 || p.row >= size) reject('INCOMPATIBLE_TERRAIN');
      const index = p.row * size + p.col, target = cells[index];
      if (!target || !isStructureCompatibleWithTerrain('teahouse', target.terrain) || reserved.has(index) || (target !== cell && target.structure.type !== 'none')) reject('INCOMPATIBLE_TERRAIN');
      reserved.add(index);
    }
  }
}
function base64url(bytes: readonly number[]): string {
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/** v2 binary (v1 remains decode-only): atmosphere (3 bytes), palette (u16 count; terrain/type/mask + fields),
 * then RLE (u16 count; u16 length + u16 palette index). No user strings or executable data. */
export function encodeShareHash(world: JiangnanWorld, ambience: ShareAmbience): { ok: true; hash: string } | Failure {
  try {
    validateWorld(world);
    // Normalize before dictionary deduplication, then revalidate quantized multi-cell footprints.
    world = { ...world, cells: world.cells.map(cell => ({ ...cell, structure: {
      ...cell.structure,
      ...(cell.structure.offsetX !== undefined ? { offsetX: Math.round(cell.structure.offsetX * 1000) / 1000 || 0 } : {}),
      ...(cell.structure.offsetZ !== undefined ? { offsetZ: Math.round(cell.structure.offsetZ * 1000) / 1000 || 0 } : {}),
    } })) };
    validateWorld(world);
    if (!keys(ambience, ['timeOfDay','weather','season'])) reject('INVALID_SCHEMA');
    const atmosphere = [TIMES.indexOf(ambience.timeOfDay), WEATHERS.indexOf(ambience.weather), SEASONS.indexOf(ambience.season)];
    if (atmosphere.some(i => i < 0)) reject('INVALID_SCHEMA');
    const bytes = [...atmosphere];
    const u16 = (n: number): void => { bytes.push(n >>> 8, n & 255); };
    const palette: JiangnanCell[] = [], lookup = new Map<string, number>(), runs: Array<[number, number]> = [];
    for (const cell of world.cells) {
      const key = JSON.stringify([cell.terrain, cell.structure.type, ...FIELDS.map(k => Object.hasOwn(cell.structure, k) ? [Object.is(cell.structure[k], -0) ? '-0' : cell.structure[k]] : [])]);
      let index = lookup.get(key);
      if (index === undefined) { index = palette.length; palette.push(cell); lookup.set(key, index); }
      const last = runs[runs.length - 1];
      if (last?.[1] === index) last[0]++; else runs.push([1, index]);
    }
    u16(palette.length);
    for (const { terrain, structure } of palette) {
      const mask = FIELDS.reduce((n, k, i) => n | (Object.hasOwn(structure, k) ? 1 << i : 0), 0);
      bytes.push(TERRAINS.indexOf(terrain), STRUCTURES.indexOf(structure.type), mask);
      FIELDS.forEach((key, i) => {
        if (!(mask & (1 << i))) return;
        if (i < 5) bytes.push((ENUMS[i] as readonly unknown[]).indexOf(structure[key]));
        else {
          u16(Math.round((structure[key] as number) * 1000) & 0xffff);
        }
      });
      if (bytes.length > MAX_BYTES) reject('HASH_TOO_LONG');
    }
    u16(runs.length);
    for (const [count, index] of runs) { u16(count); u16(index); if (bytes.length > MAX_BYTES) reject('HASH_TOO_LONG'); }
    const hash = PREFIX + base64url(bytes);
    return hash.length <= MAX_SHARE_HASH_LENGTH ? { ok: true, hash } : fail('HASH_TOO_LONG');
  } catch (error) { return caught(error); }
}

export function decodeShareHash(hash: string): DecodeShareResult {
  try {
    if (typeof hash !== 'string') return fail('INVALID_PREFIX');
    if (hash.length > MAX_SHARE_HASH_LENGTH) return fail('HASH_TOO_LONG');
    const legacy = hash.startsWith(V1_PREFIX);
    if (!legacy && !hash.startsWith(PREFIX)) return fail('INVALID_PREFIX');
    const size = legacy ? V2_GRID_SIZE : GRID_SIZE;
    const cellCount = size * size;
    const payload = hash.slice(legacy ? V1_PREFIX.length : PREFIX.length);
    if (!/^[A-Za-z0-9_-]+$/.test(payload) || payload.length % 4 === 1) return fail('INVALID_BASE64URL');
    const raw = atob(payload.replace(/-/g, '+').replace(/_/g, '/'));
    const bytes = Array.from(raw, c => c.charCodeAt(0));
    if (base64url(bytes) !== payload) return fail('INVALID_BASE64URL');
    if (bytes.length > MAX_BYTES) return fail('HASH_TOO_LONG');
    let cursor = 0;
    const byte = (): number => { const value = bytes[cursor++]; if (value === undefined) reject('TRUNCATED'); return value; };
    const u16 = (): number => byte() * 256 + byte();
    const timeOfDay = TIMES[byte()], weather = WEATHERS[byte()], season = SEASONS[byte()];
    if (!timeOfDay || !weather || !season) reject('INVALID_SCHEMA');
    const paletteCount = u16();
    if (paletteCount < 1 || paletteCount > cellCount) reject('INVALID_SCHEMA');
    const palette: Array<Pick<JiangnanCell, 'terrain' | 'structure'>> = [];
    for (let i = 0; i < paletteCount; i++) {
      const terrain = TERRAINS[byte()], type = STRUCTURES[byte()], mask = byte();
      if (!terrain || !type || mask > 127) reject('INVALID_SCHEMA');
      const structure: Record<string, unknown> = { type };
      FIELDS.forEach((key, field) => {
        if (!(mask & (1 << field))) return;
        if (field < 5) structure[key] = ENUMS[field]?.[byte()];
        else if (legacy) {
          const data = new DataView(new ArrayBuffer(8)); for (let j = 0; j < 8; j++) data.setUint8(j, byte());
          structure[key] = data.getFloat64(0);
        } else {
          const n = u16();
          structure[key] = (n >= 0x8000 ? n - 0x10000 : n) / 1000;
        }
      });
      if (!validStructure(structure)) reject('INVALID_SCHEMA');
      if (!isStructureCompatibleWithTerrain(structure.type, terrain)) reject('INCOMPATIBLE_TERRAIN');
      palette.push({ terrain, structure: Object.freeze(structure) });
    }
    const runCount = u16();
    if (runCount < 1 || runCount > cellCount) reject('RLE_LIMIT');
    const cells: JiangnanCell[] = [];
    for (let run = 0; run < runCount; run++) {
      const count = u16(), index = u16();
      // Check each segment BEFORE allocation/expansion; the protocol-specific source grid is the hard allocation budget.
      if (count < 1 || cells.length + count > cellCount) reject('RLE_LIMIT');
      const entry = palette[index]; if (!entry) reject('INVALID_SCHEMA');
      for (let n = 0; n < count; n++) {
        const i = cells.length;
        cells.push(Object.freeze({ col: i % size, row: Math.floor(i / size), ...entry }));
      }
    }
    if (cells.length !== cellCount) reject('RLE_LIMIT');
    if (cursor !== bytes.length) reject('TRAILING_DATA');
    const source = { version: legacy ? 2 : WORLD_SCHEMA_VERSION, cols: size, rows: size, cellSize: CELL_SIZE,
      originX: -size * CELL_SIZE / 2, originZ: -size * CELL_SIZE / 2 - CELL_SIZE * 1.5, cells };
    // Validate old boundary footprints before embedding: the new water ring must not repair a bad v1.
    validateWorld(source, size, source.version);
    const base = createBaseWorld(() => 'water');
    const centered = legacy ? [...base.cells] : cells;
    if (legacy) for (const cell of cells) {
      const col = cell.col + V2_GRID_OFFSET, row = cell.row + V2_GRID_OFFSET;
      centered[row * GRID_SIZE + col] = Object.freeze({ ...cell, col, row });
    }
    const world = Object.freeze({ ...base, cells: Object.freeze(centered) });
    validateWorld(world);
    return { ok: true, world, ambience: { timeOfDay, weather, season } };
  } catch (error) { return caught(error); }
}
