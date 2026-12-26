import type { CpuSummary, HotSpotRow, SampleFilter } from '../host/protocol';
import { CPU } from '../strings.cpu';
import { formatPercent } from '../ui/kit/chartMath';
import { friendlyName } from './names';

export type ThreadScope = 'ui' | 'pool' | 'one' | 'all';

export interface TakeawayInput {
  /** The hot spots sorted by self time, largest first (only the first one is used for the sentence). */
  top: readonly HotSpotRow[];
  summary: CpuSummary | null;
  scope: ThreadScope;
  samples: SampleFilter;
}

export interface Takeaway {
  tone: 'info' | 'warn';
  /** The sentence is `before + method + after`; the UI draws `method` as code. */
  before: string;
  method: string;
  after: string;
  methodId: number | null;
  percent: number;
  text: string;
}

const make = (tone: Takeaway['tone'], before: string, method = '', after = '', methodId: number | null = null, percent = 0): Takeaway => (
  { tone, before, method, after, methodId, percent, text: before + method + after }
);

/** Waiting + native share of a method's total time above which we say it "mostly waits" (a suspicion, not a measurement). */
export const WAITING_SHARE = 0.6;

/** The one-sentence takeaway of the Hot spots page. Pure: same input, same words. */
export function buildTakeaway(i: TakeawayInput): Takeaway {
  const top = i.top[0];
  if (!top || !i.summary || i.summary.totalSamples === 0) return make('info', CPU.takeaway.empty);
  const name = friendlyName(top.method).name;
  const pct = top.percentSelf;
  const where = i.scope === 'ui' ? CPU.takeaway.onUi : i.scope === 'pool' ? CPU.takeaway.onPool : '';
  const waits = i.samples === 'all' && top.inclusiveSamples > 0 && (top.waitSamples + top.nativeSamples) / top.inclusiveSamples >= WAITING_SHARE;
  const tail = (where ? ` — ${where}` : '') + (waits ? ` ${CPU.takeaway.waiting}` : '');
  if (pct < 5) return make('info', CPU.takeaway.spread, name, ` (${formatPercent(pct)})${tail}`, top.methodId, pct);
  const lead = pct >= 50 ? CPU.takeaway.most : pct >= 25 ? CPU.takeaway.large : CPU.takeaway.biggest;
  return make(pct >= 50 ? 'warn' : 'info', lead, name, ` (${formatPercent(pct)})${tail}`, top.methodId, pct);
}
