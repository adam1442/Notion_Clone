import { create } from 'zustand';
import { platformReady } from '@/app/services';
import { notify } from '@/state/notifications.store';
import { getSetting } from '@/features/settings/api';
import { useLanguageServerStatus } from '@/features/lsp/stores/statusStore';

const MB = 1024 * 1024;
export const HISTORY = 120;
const FAST_MS = 5000;
const SLOW_MS = 30000;

export interface Sample {
  t: number;
  app: number;
  children: Record<string, number>;
  labels: Record<string, string>;
  childTotal: number;
}

interface ResourceState {
  samples: Sample[];
  latest: Sample | null;
}
export const useResources = create<ResourceState>(() => ({ samples: [], latest: null }));

const retainers = new Map<symbol, string>();
let timer: ReturnType<typeof setTimeout> | null = null;
let started = false;
let lastLspWarn = 0;
let simLabel: ((pid: string) => string | undefined) | null = null;

async function labelOf(pid: string): Promise<string> {
  if (String(useLanguageServerStatus.getState().pid ?? '') === pid) return 'Language server';
  if (!simLabel) {
    // DEMO: the preview's simulated processes know their names; native builds fall through to the PID.
    const m = await import('@/platform/web/simRegistry');
    simLabel = (p) => m.simRegistry.label(p);
  }
  return simLabel(pid) ?? `Process ${pid}`;
}

function checkLspCap(s: Sample): void {
  const pid = useLanguageServerStatus.getState().pid;
  const cap = getSetting<number>('lsp.memoryCapMb');
  if (!pid || cap <= 0 || !getSetting<boolean>('memory.lspPrompt')) return;
  const bytes = s.children[String(pid)];
  if (!bytes || bytes <= cap * MB || Date.now() - lastLspWarn < 10 * 60_000) return;
  lastLspWarn = Date.now();
  notify({
    kind: 'warning',
    title: `Language server uses ${Math.round(bytes / MB)} MB`,
    message: `That is above the ${cap} MB cap. Restart it to free memory?`,
    timeoutMs: 0,
    actions: [{ label: 'Restart', run: () => void import('./resourceActions').then((m) => m.restartLanguageServer()) }],
  });
}

export async function sampleNow(): Promise<Sample | null> {
  if (typeof document !== 'undefined' && document.hidden) return null;
  try {
    const m = await (await platformReady).system.memory();
    const labels: Record<string, string> = {};
    for (const pid of Object.keys(m.childBytes)) labels[pid] = await labelOf(pid);
    const s: Sample = { t: Date.now(), app: m.appBytes, children: m.childBytes, labels, childTotal: Object.values(m.childBytes).reduce((a, b) => a + b, 0) };
    useResources.setState((st) => ({ latest: s, samples: [...st.samples.slice(-(HISTORY - 1)), s] }));
    checkLspCap(s);
    return s;
  } catch {
    return null;
  }
}

function schedule(): void {
  if (timer) clearTimeout(timer);
  timer = null;
  if (!started || document.hidden) return;
  timer = setTimeout(() => void sampleNow().finally(schedule), retainers.size > 0 ? FAST_MS : SLOW_MS);
}

/**
 * Polls `SystemService.memory()`: every 5 s only while a consumer (memory popup, Services window, Power Save evaluation)
 * holds a `retain()`, otherwise every 30 s; nothing at all while the window is hidden.
 */
export const resourceMonitor = {
  start(): void {
    if (started) return;
    started = true;
    document.addEventListener('visibilitychange', () => { if (!document.hidden) void sampleNow().finally(schedule); else schedule(); });
    void sampleNow().finally(schedule);
  },
  retain(reason: string): () => void {
    const id = Symbol(reason);
    retainers.set(id, reason);
    if (retainers.size === 1) { void sampleNow(); schedule(); }
    return () => { retainers.delete(id); };
  },
  intervalMs: (): number => (retainers.size > 0 ? FAST_MS : SLOW_MS),
};
