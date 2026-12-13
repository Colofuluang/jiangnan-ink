// Economy event declarations augmenting '@/life/api' SignalEvents.

import type { CellKey } from '@/core/grid';
import type { Load } from '../people/errand';

export interface ErrandStepDoneEvent {
  readonly chainId: string;
  readonly tag: string;
  readonly cell: CellKey;
  readonly personId: string;
  readonly unloadedCount: number;
  readonly planHasBreadLift: boolean;
  readonly loadBefore: Load | null;
  readonly loadAfter: Load | null;
}

export interface RaidLootDroppedEvent {
  readonly kind: 'raider' | 'chief' | 'vessel' | 'wave_clear';
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly florins: number;
  readonly materials: number;
  readonly wave: number;
  readonly earlyBonus: boolean;
}

declare module '@/life/api' {
  interface SignalEvents {
    errandStepDone: ErrandStepDoneEvent;
    raidLootDropped: RaidLootDroppedEvent;
  }
}
