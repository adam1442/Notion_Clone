import { createLogger } from '@/core/log';
import { notify } from '@/state/notifications.store';

const log = createLogger('global');
let last = 0;
const RATE_MS = 15_000;
const IGNORED = /ResizeObserver loop|Script error\.?$|The operation was aborted/i;

function report(kind: string, err: unknown): void {
  const msg = err instanceof Error ? err.message : String(err);
  if (IGNORED.test(msg)) return;
  log.error(`${kind}: ${msg}`, err instanceof Error ? (err.stack ?? '') : '');
  const now = Date.now();
  if (now - last < RATE_MS) return; // rate-limited toast; everything is still in the Output log
  last = now;
  notify({ kind: 'error', group: 'general', title: 'Unexpected error', message: msg.slice(0, 200), timeoutMs: 8000, actions: [{ label: 'Show Log', run: () => void import('@/actions/registry').then((m) => m.executeAction('lsp.showLog')) }] });
}

/** Global `error` / `unhandledrejection` handlers → Output ring buffer + rate-limited notification. */
export function installGlobalErrorHandlers(): () => void {
  const onError = (e: ErrorEvent): void => report('uncaught error', e.error ?? e.message);
  const onRejection = (e: PromiseRejectionEvent): void => report('unhandled rejection', e.reason);
  window.addEventListener('error', onError);
  window.addEventListener('unhandledrejection', onRejection);
  return () => { window.removeEventListener('error', onError); window.removeEventListener('unhandledrejection', onRejection); };
}
