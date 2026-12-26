import { create } from 'zustand';

/**
 * What the editor overlay, CodeLens, Explorer badges and Problems read. Lives in the main bundle (tiny); the lazy profiler
 * feed (`overlayFeed.ts`) fills it when a session is selected in the Profiler, and clears it on switch / delete / disable.
 */
export type OverlaySeverity = 'critical' | 'warning' | 'info' | 'good';

export interface OverlayMethod {
  key: string; methodId: number; name: string; typeName: string; full: string; line: number;
  inclusiveMs: number; exclusiveMs: number; /** Share of the running samples (inclusive), 0-100. */ percent: number; percentSelf: number;
}
export interface OverlayFinding {
  id: string; ruleId: string; category: string; severity: OverlaySeverity; confidence: string; title: string;
  what: string; why: string; fix: string; method: string | null; type: string | null; methodId: number | null;
  line: number | null; timeRange: { fromMs: number; toMs: number } | null; evidence: { metric: string; value: string; unit: string | null }[];
}
export interface FileOverlay { key: string; path: string; methods: OverlayMethod[]; findings: OverlayFinding[]; /** The file changed after the recording ended. */ stale: boolean }
export interface ExplorerBadge { badge: string; tooltip: string; tone: 'hot' | 'warn' | 'info' }
export interface OverlayData {
  sessionId: string; title: string; /** End of the recording (epoch ms) - used for stale detection. */ recordedEndMs: number;
  lostEvents: number | null; files: Record<string, FileOverlay>; explorer: Record<string, ExplorerBadge>; findings: OverlayFinding[];
}

export interface OverlayState {
  data: OverlayData | null;
  version: number;
  /** Finding / rule ids the user chose to ignore (Problems quick action). Persisted per workspace by the feed. */
  ignored: string[];
  setData(d: OverlayData | null): void;
  ignore(id: string): void;
  setIgnored(ids: string[]): void;
  clear(): void;
}

export const useOverlay = create<OverlayState>((set, get) => ({
  data: null, version: 0, ignored: [],
  setData: (data) => set({ data, version: get().version + 1 }),
  ignore: (id) => { if (!get().ignored.includes(id)) set({ ignored: [...get().ignored, id] }); },
  setIgnored: (ignored) => set({ ignored }),
  clear: () => { if (get().data) set({ data: null, version: get().version + 1 }); },
}));

/** Set by the lazy feed so the plugin's disposer can stop it without importing it. */
export const feedControl: { stop: (() => void) | null } = { stop: null };
