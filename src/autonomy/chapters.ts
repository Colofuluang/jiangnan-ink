import { getStructureFootprint, JiangnanWorld, StructureType, CellStructure } from '../world/grid';
import type { AutonomyState, AutonomyDecisionKind } from './types';

export type TownChapter = 1 | 2 | 3 | 4 | 5;
export interface ChapterEvent { readonly chapter: TownChapter; readonly step: number }
export const CHAPTER_NAMES = ['定津开埠', '枕水结庐', '桥市兴盛', '深巷藏园', '宝塔镇水与古镇稳态'] as const;
const ORDINALS = ['一', '二', '三', '四', '五'] as const;
export function getChapterLabel(chapter: TownChapter): string { return `第${ORDINALS[chapter - 1]}章 · ${CHAPTER_NAMES[chapter - 1]}`; }
export function getLandOpenRatio(world: JiangnanWorld): number {
  let land = 0;
  const occupied = new Set<number>();
  for (const cell of world.cells) {
    if (cell.terrain !== 'water') land++;
    if (cell.structure.type === 'none') continue;
    for (const fp of getStructureFootprint(cell.col, cell.row, cell.structure)) {
      const i = fp.row * world.cols + fp.col;
      if (world.cells[i]?.terrain !== 'water') occupied.add(i);
    }
  }
  return land ? 1 - occupied.size / land : 1;
}
/** Milestones are minimum ages; chapters never regress after terrain changes or old-save recovery. */
export function inferChapter(step: number): TownChapter { return step <= 25 ? 1 : step <= 55 ? 2 : step <= 100 ? 3 : step <= 135 ? 4 : 5; }
export function nextChapter(state: AutonomyState): TownChapter {
  return Math.min(state.chapter + 1, Math.max(state.chapter, inferChapter(state.step + 1))) as TownChapter;
}
export function chapterAllows(chapter: TownChapter, structure: CellStructure, kind: AutonomyDecisionKind): boolean {
  const t: StructureType = structure.type;
  if (t === 'pagoda') return chapter === 5;
  if (kind === 'retireToGarden') return chapter >= 4;
  if (kind === 'renovate') return chapter >= 3;
  if (['archBridge', 'flatBridge', 'dock'].includes(t)) return true;
  if (t === 'zigzagBridge') return chapter >= 4;
  if (t === 'willow') return true;
  if (t === 'house') return chapter >= 2 && (chapter >= 3 || structure.houseVariant === 'cottage1F');
  if (['teahouse', 'operaStage', 'watersideCorridor', 'paifang', 'stoneLantern'].includes(t)) return chapter >= 3;
  return chapter >= 4;
}
