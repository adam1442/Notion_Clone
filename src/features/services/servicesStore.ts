import { create } from 'zustand';
import { platform } from '@/app/services';

export type ServicesTab = 'services' | 'output';
export type OutputSource = 'lsp' | 'app' | 'projectLoad' | 'features';

interface ServicesUi {
  tab: ServicesTab;
  output: OutputSource;
  selected: string;
  setTab(t: ServicesTab): void;
  setOutput(o: OutputSource): void;
  select(id: string): void;
}
export const useServicesUi = create<ServicesUi>((set) => ({
  tab: 'services',
  output: 'lsp',
  selected: 'app',
  setTab: (tab) => set({ tab }),
  setOutput: (output) => set({ output }),
  select: (selected) => set({ selected }),
}));

/** Rolling memory samples (bytes) per key (`app`, or a PID string). Bounded: 60 samples × a handful of keys. */
export const MAX_SAMPLES = 60;
interface MemState { samples: Record<string, number[]>; totalBytes: number; freeBytes: number }
export const useMemorySamples = create<MemState>(() => ({ samples: {}, totalBytes: 0, freeBytes: 0 }));

/** One poll via `SystemService.memory()`. The caller (Services window) runs it every 5 s while visible only. */
export async function pollMemory(): Promise<void> {
  try {
    const m = await platform().system.memory();
    useMemorySamples.setState((s) => {
      const samples: Record<string, number[]> = {};
      const entries: [string, number][] = [['app', m.appBytes], ...Object.entries(m.childBytes)];
      for (const [k, v] of entries) samples[k] = [...(s.samples[k] ?? []), v].slice(-MAX_SAMPLES);
      return { samples, totalBytes: m.totalBytes, freeBytes: m.freeBytes };
    });
  } catch { /* memory() is best-effort */ }
}

export const fmtBytes = (b: number | undefined): string => (b === undefined || b <= 0 ? '—' : b >= 1024 ** 3 ? `${(b / 1024 ** 3).toFixed(2)} GB` : `${Math.round(b / 1024 ** 2)} MB`);
