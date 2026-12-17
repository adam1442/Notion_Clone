import type { UiIconName } from '@/ui/icons/UiIcon';
import type { SeTab } from './popupStore';

export type ResultKind = 'file' | 'class' | 'symbol' | 'action' | 'text' | 'goto';

/** One row of Search Everywhere. Bounded (≤ a few hundred per provider); no per-row React state. */
export interface SearchResult {
  id: string;
  kind: ResultKind;
  title: string;
  titleRanges?: [number, number][];
  /** Dimmed container / path. */
  detail?: string;
  detailRanges?: [number, number][];
  /** FileIcon symbol id or file name (`fileName` wins when set). */
  symbol?: string;
  fileName?: string;
  icon?: UiIconName;
  shortcut?: string;
  checked?: boolean;
  disabled?: boolean;
  score: number;
  /** Group label shown on the All tab. */
  group: string;
  path?: string;
  line?: number;
  column?: number;
  run(): void;
}

export interface SearchOptions {
  includeNonProject: boolean;
  /** Aborted when the popup closes — long scans (type index) must stop with it. */
  session: AbortSignal;
}

export interface SearchProvider {
  id: string;
  tab: Exclude<SeTab, 'all'>;
  label: string;
  /** Calls `onBatch` with the provider's *complete current* result list (progressive). Must honour `signal`. */
  search(query: string, signal: AbortSignal, onBatch: (results: SearchResult[]) => void, opts: SearchOptions): Promise<void>;
}

export const tick = (): Promise<void> => new Promise((r) => setTimeout(r, 0));
