import type { PlaceholderAction } from './placeholderAction';
import { create } from 'zustand';
import { useShallow } from 'zustand/react/shallow';
import { normalizeKey } from '@/platform/path';
import type { PreviewImage } from './imageBudget';
import type { HostError } from './protocol';
import type { PreviewIndex, PreviewStatus } from './store';
import { defaultView, type ViewSettings } from './viewPrefs';
import type { ElementInfo } from './protocol';

/**
 * One preview session per XAML document (W4). `SessionState` = transient render state + the persisted view settings.
 * The registry is a zustand store of `key → SessionState`; components subscribe through `useSession(path, selector)` so that a change in
 * one file never re-renders the preview of another. Each patch replaces only that session's object.
 */
export interface SessionState extends ViewSettings {
  key: string;
  path: string;
  status: PreviewStatus;
  /** The picture shown is older than the buffer (edited since, or the host is offline). */
  stale: boolean;
  image: PreviewImage | null;
  index: PreviewIndex | null;
  elements: ElementInfo[];
  error: HostError | null;
  warnings: string[];
  elapsedMs: number | undefined;
  rootType: string;
  notice: string | null;
  /** The .csproj to build when project assemblies are wanted but missing (“Build then preview”). */
  buildCsproj: string | null;
  /** Automatic re-renders stopped after repeated timeouts (Retry resumes). */
  paused: boolean;
  /** What to do about the placeholders of the last render. */
  action: PlaceholderAction | null;
  /** Pointer hover / editor caret / click selection / Structure-window hover — per session. */
  hoverUid: string | null;
  caretUid: string | null;
  selectedUid: string | null;
  outlineUid: string | null;
  panX: number;
  panY: number;
  /** Original-text position of the isolated element (null = whole document). */
  isolateAt: { line: number; col: number } | null;
  isolateLabel: string | null;
  /** No view (split pane / tool window) shows this session: no timers, no picture. */
  suspended: boolean;
  lastRenderAt: number | undefined;
  renderCount: number;
  imageBytes: number;
  imageLive: boolean;
  /** Encoded size of the last picture (KB), for the Services window. */
  imageKb: number;
}

export const sessionKey = (path: string): string => normalizeKey(path);

export function newSession(path: string, view: ViewSettings = defaultView()): SessionState {
  return {
    ...view, key: sessionKey(path), path, status: 'idle', stale: false, image: null, index: null, elements: [], error: null, warnings: [], elapsedMs: undefined, rootType: '', notice: null,
    buildCsproj: null, paused: false, action: null, hoverUid: null, caretUid: null, selectedUid: null, outlineUid: null, panX: 0, panY: 0, isolateAt: null, isolateLabel: null, suspended: true, lastRenderAt: undefined,
    renderCount: 0, imageBytes: 0, imageLive: false, imageKb: 0,
  };
}

/** What a view of “no file” sees. */
export const EMPTY_SESSION: SessionState = newSession('');

export interface RegistryState { sessions: Record<string, SessionState> }
export type SessionStore = ReturnType<typeof createSessionStore>;

export function createSessionStore() {
  return create<RegistryState>(() => ({ sessions: {} }));
}

/** The application-wide registry. */
export const usePreviewSessions: SessionStore = createSessionStore();

export function getSession(key: string, store: SessionStore = usePreviewSessions): SessionState | undefined {
  return store.getState().sessions[key];
}

export function putSession(s: SessionState, store: SessionStore = usePreviewSessions): void {
  store.setState((r) => ({ sessions: { ...r.sessions, [s.key]: s } }));
}

/** Shallow patch of ONE session; no-op (no notification) when nothing changes or the session is gone. */
export function patchSession(key: string, p: Partial<SessionState>, store: SessionStore = usePreviewSessions): void {
  const cur = store.getState().sessions[key];
  if (!cur) return;
  let changed = false;
  for (const k of Object.keys(p) as (keyof SessionState)[]) if (cur[k] !== p[k]) { changed = true; break; }
  if (!changed) return;
  store.setState((r) => ({ sessions: { ...r.sessions, [key]: { ...cur, ...p } } }));
}

export function removeSession(key: string, store: SessionStore = usePreviewSessions): void {
  if (!store.getState().sessions[key]) return;
  store.setState((r) => {
    const next = { ...r.sessions };
    delete next[key];
    return { sessions: next };
  });
}

export function moveSession(from: string, to: string, path: string, store: SessionStore = usePreviewSessions): void {
  store.setState((r) => {
    const cur = r.sessions[from];
    if (!cur || from === to) return r;
    const next = { ...r.sessions };
    delete next[from];
    next[to] = { ...cur, key: to, path };
    return { sessions: next };
  });
}

/** Selector hook: `useSession(path, (s) => s.zoom)`. Returns values of EMPTY_SESSION while the file has no session. */
export function useSession<T>(path: string | null | undefined, select: (s: SessionState) => T): T {
  const key = path ? sessionKey(path) : '';
  return usePreviewSessions((r) => select(r.sessions[key] ?? EMPTY_SESSION));
}

const VIEW_KEYS: (keyof ViewSettings)[] = ['zoomMode', 'zoom', 'background', 'sizeMode', 'presetW', 'presetH', 'customW', 'customH', 'landscape', 'dpi', 'showHover', 'showBounds', 'showGrid', 'showRulers', 'theme', 'flow', 'culture'];
export function pickView(s: SessionState): ViewSettings {
  const o: Record<string, unknown> = {};
  for (const k of VIEW_KEYS) o[k] = s[k];
  return o as unknown as ViewSettings;
}
export const VIEW_FIELD_NAMES: readonly (keyof ViewSettings)[] = VIEW_KEYS;

/** The persisted/view part of a session, shallow-compared (the toolbar re-renders only when a setting changes). */
export function useSessionView(path: string | null | undefined): ViewSettings {
  const key = path ? sessionKey(path) : '';
  return usePreviewSessions(useShallow((r) => pickView(r.sessions[key] ?? EMPTY_SESSION)));
}

/** One-line summary for the Services window (`3 sessions (1 visible) · 2.4 MB picture`). */
export function sessionsSummary(r: RegistryState): string {
  const all = Object.values(r.sessions);
  if (!all.length) return 'none';
  const vis = all.filter((s) => !s.suspended).length;
  const live = all.reduce((n, s) => n + (s.imageLive ? s.imageBytes : 0), 0);
  return `${all.length} session${all.length === 1 ? '' : 's'} (${vis} visible) · ${(live / 1048576).toFixed(1)} MB decoded`;
}
