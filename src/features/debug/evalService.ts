import { DapError } from './dapClient';
import { valueFormatArgs, firstLine } from './format';
import { activeClient } from './session';
import { useDebug, type EvalResult } from './state';

export type EvalContext = 'watch' | 'hover' | 'repl' | 'clipboard';
export class EvalError extends Error {
  constructor(message: string, readonly cancelled = false) { super(message); this.name = 'EvalError'; }
}
const channels = new Map<string, AbortController>();
export const isCancelled = (e: unknown): boolean => e instanceof EvalError && e.cancelled;

/** Aborts the in-flight request of a channel (e.g. `hover`, `watch:<id>`). */
export function cancelEvaluations(channel?: string): void {
  for (const [name, ctl] of channels) if (!channel || name === channel || name.startsWith(`${channel}:`)) { ctl.abort(); channels.delete(name); }
}
/**
 * DAP `evaluate` against the selected frame. A new request on the same channel cancels the previous one, and a
 * result that arrives after the debuggee moved on (epoch changed) is discarded instead of shown.
 */
export async function evaluate(expression: string, context: EvalContext, channel: string = context): Promise<EvalResult> {
  const c = activeClient(); const s = useDebug.getState();
  if (!c || s.status !== 'paused' || s.frameId === undefined) throw new EvalError('Evaluation is available only while paused.');
  channels.get(channel)?.abort();
  const ctl = new AbortController(); channels.set(channel, ctl);
  const { epoch, frameId } = s;
  // `hover` context requires supportsEvaluateForHovers; otherwise the adapter only promises `watch`.
  const ctx: EvalContext = context === 'hover' && c.capabilities.supportsEvaluateForHovers !== true ? 'watch' : context;
  try {
    const body = await c.request<{ result?: string; type?: string; variablesReference?: number; memoryReference?: string }>('evaluate', { expression, frameId, context: ctx, ...valueFormatArgs() }, { signal: ctl.signal, timeoutMs: 10000 });
    if (ctl.signal.aborted) throw new EvalError('Evaluation cancelled', true);
    if (useDebug.getState().epoch !== epoch) throw new EvalError('Stale evaluation discarded', true);
    return { result: body.result ?? '', type: body.type, variablesReference: body.variablesReference ?? 0, memoryReference: body.memoryReference };
  } catch (e) {
    if (e instanceof EvalError) throw e;
    if (ctl.signal.aborted) throw new EvalError('Evaluation cancelled', true);
    throw new EvalError(e instanceof DapError || e instanceof Error ? firstLine(e.message) : String(e));
  } finally { if (channels.get(channel) === ctl) channels.delete(channel); }
}
