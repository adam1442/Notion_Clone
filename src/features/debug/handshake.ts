import { DapClient } from './dapClient';
import { toAdapterPath } from './paths';

export interface SourceBreakpoints { path: string; breakpoints: Record<string, unknown>[] }
export interface ConfigureOptions {
  timeoutMs?: number;
  /** Runs after the per-file breakpoints and before configurationDone (function breakpoints, exception filters). */
  afterSources?: () => Promise<void>;
}
/**
 * DAP permits a launch response to wait for configurationDone. Subscribe to initialized
 * before sending launch and do not await the launch response until configuration completes.
 */
export async function configureSession(client: DapClient, kind: 'launch' | 'attach', args: Record<string, unknown>, sources: SourceBreakpoints[], options: ConfigureOptions | number = {}): Promise<unknown[]> {
  const opts: ConfigureOptions = typeof options === 'number' ? { timeoutMs: options } : options;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let off = (): void => undefined;
  const initialized = new Promise<void>((resolve, reject) => {
    off = client.on('initialized', () => resolve());
    if (client.initialized) resolve();
    timer = setTimeout(() => reject(new Error('Debug adapter did not send initialized')), opts.timeoutMs ?? 15000);
  });
  // Observe failures immediately while configuration is pending, avoiding unhandled rejections.
  const launch = client.request(kind, args).then(() => ({ ok: true as const }), (error: unknown) => ({ ok: false as const, error }));
  try {
    await Promise.race([initialized, launch.then((r) => { if (!r.ok) throw r.error; return initialized; })]);
    const results: unknown[] = [];
    for (const s of sources) results.push(await client.request('setBreakpoints', { source: { path: toAdapterPath(s.path) }, breakpoints: s.breakpoints }));
    if (opts.afterSources) await opts.afterSources();
    else {
      if (client.capabilities.supportsFunctionBreakpoints === true) await client.request('setFunctionBreakpoints', { breakpoints: [] });
      if (Array.isArray(client.capabilities.exceptionBreakpointFilters) && client.capabilities.exceptionBreakpointFilters.length) await client.request('setExceptionBreakpoints', { filters: [] });
    }
    if (client.capabilities.supportsConfigurationDoneRequest === true) await client.request('configurationDone');
    const result = await launch;
    if (!result.ok) throw result.error;
    return results;
  } finally { off(); if (timer) clearTimeout(timer); }
}
