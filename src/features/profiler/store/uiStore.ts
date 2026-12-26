import { create } from 'zustand';
import type { TimeRange } from '../host/protocol';
import { DEFAULT_OPTIONS, type PresetId, type RecordingOptions } from '../model/presets';
import { sameRange } from '../ui/kit/chartMath';

export type ViewId = 'overview' | 'live' | 'cpu' | 'memory' | 'gc' | 'events' | 'threads' | 'freezes' | 'insights' | 'sessions';
export type Mode = 'simple' | 'advanced';

/** Rail order (UX_SPEC). `simple` = also shown in Simple mode. */
export const RAIL: readonly { id: ViewId; simple: boolean; key: string }[] = [
  { id: 'overview', simple: true, key: '1' }, { id: 'live', simple: true, key: '2' }, { id: 'cpu', simple: true, key: '3' }, { id: 'memory', simple: true, key: '4' },
  { id: 'gc', simple: false, key: '5' }, { id: 'events', simple: false, key: '6' }, { id: 'threads', simple: false, key: '7' }, { id: 'freezes', simple: true, key: '8' },
  { id: 'insights', simple: true, key: '9' }, { id: 'sessions', simple: true, key: '0' },
];
export const railFor = (mode: Mode): typeof RAIL => (mode === 'advanced' ? RAIL : RAIL.filter((r) => r.simple));

export interface ExplainTopic { id: string; title: string; what: string; why?: string; fix?: string; /** Selects a tiny inline sketch in the drawer. */ illustration?: 'hotspots' | 'calltree' | 'flame' }

export interface UiState {
  view: ViewId;
  mode: Mode | null; // null = follow the setting `profiler.mode`
  preset: PresetId;
  options: RecordingOptions;
  configuration: 'Release' | 'Debug';
  targetKey: string | null;
  manualPid: number | null;
  explainOpen: boolean;
  explain: ExplainTopic | null;
  setView(v: ViewId): void;
  setMode(m: Mode): void;
  setPreset(p: PresetId): void;
  setOptions(o: Partial<RecordingOptions>): void;
  setConfiguration(c: 'Release' | 'Debug'): void;
  setTarget(key: string | null, manualPid?: number | null): void;
  showExplain(t: ExplainTopic | null): void;
  toggleExplain(): void;
}

const PREFIX = 'kekenik.profiler.ui:';
let wsKey = '';

/** Last view / mode / preset are remembered per workspace (localStorage; a failure only means "not remembered"). */
export function loadPrefs(root: string | undefined): void {
  wsKey = (root ?? '').replace(/\\/g, '/').toLowerCase();
  try {
    const raw = typeof localStorage === 'undefined' ? null : localStorage.getItem(PREFIX + wsKey);
    const p = raw ? (JSON.parse(raw) as Partial<Pick<UiState, 'view' | 'mode' | 'preset' | 'configuration' | 'targetKey'>>) : {};
    useProfilerUi.setState({
      view: RAIL.some((r) => r.id === p.view) ? p.view! : 'overview',
      mode: p.mode === 'simple' || p.mode === 'advanced' ? p.mode : null,
      preset: p.preset ?? 'find',
      configuration: p.configuration === 'Debug' ? 'Debug' : 'Release',
      targetKey: p.targetKey ?? null,
    });
  } catch { /* corrupt entry: defaults */ }
}

const persist = (): void => {
  try {
    if (typeof localStorage === 'undefined') return;
    const { view, mode, preset, configuration, targetKey } = useProfilerUi.getState();
    localStorage.setItem(PREFIX + wsKey, JSON.stringify({ view, mode, preset, configuration, targetKey }));
  } catch { /* quota or privacy mode */ }
};

export const useProfilerUi = create<UiState>((set) => ({
  view: 'overview', mode: null, preset: 'find', options: { ...DEFAULT_OPTIONS }, configuration: 'Release', targetKey: null, manualPid: null, explainOpen: true, explain: null,
  setView: (view) => { set({ view }); persist(); },
  setMode: (mode) => { set({ mode }); persist(); },
  setPreset: (preset) => { set({ preset }); persist(); },
  setOptions: (o) => set((s) => ({ options: { ...s.options, ...o } })),
  setConfiguration: (configuration) => { set({ configuration }); persist(); },
  setTarget: (targetKey, manualPid) => { set((s) => ({ targetKey, manualPid: manualPid === undefined ? s.manualPid : manualPid })); persist(); },
  showExplain: (explain) => set(explain ? { explain, explainOpen: true } : { explain: null }),
  toggleExplain: () => set((s) => ({ explainOpen: !s.explainOpen })),
}));

/** The shared brush of the master timeline: every view honours it. `Esc` clears it. */
export const useTimeRange = create<{ range: TimeRange | null; set(r: TimeRange | null): void; clear(): void }>((set, get) => ({
  range: null,
  set: (range) => { if (!sameRange(get().range, range)) set({ range }); },
  clear: () => { if (get().range) set({ range: null }); },
}));
