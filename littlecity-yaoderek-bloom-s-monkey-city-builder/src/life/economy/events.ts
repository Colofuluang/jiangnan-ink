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

declare module '@/life/api' {
  interface SignalEvents {
    errandStepDone: ErrandStepDoneEvent;
  }
}
