import type { EnvCheckResult } from '../host/protocol';
import { STRINGS } from '../strings';
import type { HostState } from '../store/hostStore';

export type Tone = 'ok' | 'warn' | 'bad' | 'idle';
export interface CheckRow { id: 'host' | 'runtime' | 'memory' | 'disk'; label: string; value: string; tone: Tone }

export const formatBytes = (n: number): string => (n >= 1024 ** 3 ? `${(n / 1024 ** 3).toFixed(1)} GB` : `${Math.round(n / 1024 ** 2)} MB`);

export const statusTone = (s: HostState['status']): Tone => (s === 'ready' ? 'ok' : s === 'failed' || s === 'unsupported' ? 'bad' : s === 'stopped' || s === 'starting' ? 'idle' : 'warn');

/** The newest .NET runtime, by numeric version. */
export function newestRuntime(env: EnvCheckResult): string | undefined {
  return env.runtimes
    .filter((r) => r.name === 'Microsoft.NETCore.App')
    .map((r) => r.version)
    .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }))
    .pop();
}

export function envRows(state: HostState): CheckRow[] {
  const s = STRINGS.env;
  const rows: CheckRow[] = [{
    id: 'host',
    label: s.host,
    value: state.hello ? `${STRINGS.statusLabel[state.status]} · v${state.hello.hostVersion} · .NET ${state.hello.runtimeVersion} · ${state.hello.arch}` : STRINGS.statusLabel[state.status],
    tone: statusTone(state.status),
  }];
  const env = state.env;
  if (!env) return rows;
  const warned = (code: string): boolean => env.warnings.some((w) => w.code === code);
  const runtime = newestRuntime(env);
  rows.push(
    { id: 'runtime', label: s.runtime, value: warned('E_UNSUPPORTED_RUNTIME') || !runtime ? s.noRuntime : `.NET ${runtime}`, tone: warned('E_UNSUPPORTED_RUNTIME') || !runtime ? 'bad' : 'ok' },
    { id: 'memory', label: s.memory, value: `${formatBytes(env.ram.availableBytes)} of ${formatBytes(env.ram.totalBytes)}`, tone: warned('E_LOW_MEMORY') ? 'warn' : 'ok' },
    { id: 'disk', label: s.disk, value: env.disk ? formatBytes(env.disk.freeBytes) : s.unknown, tone: !env.disk ? 'idle' : warned('E_LOW_DISK') ? 'warn' : 'ok' },
  );
  return rows;
}
