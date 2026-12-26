import { debounce, type Debounced } from '@/core/async';
import { parseXaml } from '../parser/parse';
import { elementAt, findAttribute } from '../parser/queries';
import { decodedBytes, ImageBudget, type UrlApi } from './imageBudget';
import { planIsolate, unshiftError, unshiftSpan, type IsolateShift } from './isolate';
import type { HitTestResult, RenderRequest, RenderResult } from './protocol';
import { placeholderAction } from './placeholderAction';
import type { BuiltRequest, ViewParams } from './requestBuilder';
import { RenderScheduler, type JobToken, type Priority } from './scheduler';
import {
  getSession, moveSession, newSession, patchSession, pickView, putSession, removeSession, sessionKey, usePreviewSessions, type SessionState, type SessionStore,
} from './sessions';
import { remapIndex } from './spanRemap';
import { buildIndex, uidAtPoint, uidAtPosition, type PreviewIndex } from './store';
import { defaultView, ViewPrefs, type KV, type ViewDefaults, type ViewSettings } from './viewPrefs';

/**
 * SessionManager (W4) — replaces the old singleton `PreviewController`.
 *
 * One `SessionState` per XAML document (registry in `sessions.ts`), reference-counted per view role:
 *   `split` = the pane docked to an editor tab, `tool` = the “XAML Preview” tool window (follows the active editor or is pinned).
 * A session nobody shows is SUSPENDED: no typing timer, no queued/in-flight request (cancelled on the host too), its picture is released
 * (`ImageBudget`: blob kept cold, URL revoked). While no view at all is mounted the manager holds no editor listeners and no timers.
 *
 * Everything outside the manager is injected through `ManagerEnv` (documents, host, request builder, settings, store) so the whole
 * thing runs headless against a fake host (scripts/xaml-preview-sessions-checks.ts).
 */
export type Role = 'split' | 'tool';
export type RefreshReason = 'manual' | 'save' | 'type' | 'open' | 'dependency' | 'built' | 'restart' | 'settings';
export type RefreshMode = 'onSave' | 'onTypeDebounced' | 'manual';
export const OWNER = 'xaml-preview';
/** Timeouts in a row after which a session is no longer re-rendered automatically. */
export const MAX_TIMEOUTS = 2;
export const PAUSED_NOTICE = 'Rendering timed out twice in a row, so automatic re-rendering is paused. Press Retry, or raise “Render timeout” in Settings ▸ Editor ▸ XAML Preview.';
/** These always reach the host, even when nothing in the request changed. */
const FORCED: ReadonlySet<RefreshReason> = new Set(['manual', 'built', 'restart']);
/** Outcomes that the same input reproduces; timeouts, crashes, i/o and memory errors are always tried again. */
const REPEATABLE_ERRORS: ReadonlySet<string> = new Set(['xml', 'parse', 'type', 'resource', 'unsupported']);
export const isXamlPath = (p: string | null | undefined): p is string => !!p && /\.xaml$/i.test(p);
export const hostSessionId = (key: string): string => `kk:${key}`;

type Unsub = () => void;
export interface MarkerSpec { kind: string; message: string; line?: number; col?: number }
export interface Range1 { startLine: number; startCol: number; endLine: number; endCol: number }

export interface DocSource {
  /** Current buffer text, undefined when the document is not open. */
  getText(path: string): string | undefined;
  /** Monotonic buffer version (Monaco `getVersionId`); lets a resumed session know whether it is out of date. */
  version(path: string): number | undefined;
  isLarge(path: string): boolean;
  activePath(): string | null;
  onActive(cb: () => void): Unsub;
  onContent(cb: (path: string) => void): Unsub;
  /** dirty → clean transition (file saved). */
  onSaved(cb: (path: string) => void): Unsub;
  /** The document model was disposed (last tab closed). */
  onDisposed(cb: (path: string) => void): Unsub;
  onStructureHover(cb: (h: { path: string; line: number; col: number } | null) => void): Unsub;
  /** Caret of the ACTIVE editor (re-binds itself when the active editor changes); fires once with the current position. */
  watchCaret(cb: (path: string, line: number, col: number) => void): Unsub;
  /** Opens `path` if needed, selects + reveals the range, focuses the editor. */
  reveal(path: string, range: Range1): Promise<void>;
  publishMarkers(path: string, marker: MarkerSpec | null): void;
}

export interface HostPort {
  render(req: RenderRequest): Promise<RenderResult>;
  hitTest(x: number, y: number, sessionId?: string): Promise<HitTestResult | null>;
  closeSession(id: string): Promise<boolean>;
  cancel(t: { targetId?: number; sessionId?: string }): Promise<boolean>;
  onRestarted(cb: (byUser?: boolean) => void): Unsub;
  setVisible(v: boolean): void;
  hasCapability(c: string): boolean;
}

export interface ManagerSettings { enabled: boolean; refresh: RefreshMode; debounceMs: number; powerSave: boolean; defaults: ViewDefaults; liveCapMb: number }

export interface ManagerEnv {
  docs: DocSource;
  host: HostPort;
  build(path: string, text: string, view: ViewParams, o: { askTrust: boolean }): Promise<BuiltRequest>;
  depKey(path: string): string;
  /** Modification time of a file on disk, null when it does not exist. */
  mtime(path: string): Promise<number | null>;
  /** A successful build finished (any origin). */
  onBuilt?(cb: () => void): Unsub;
  settings(): ManagerSettings;
  store: KV | null;
  /** Shared persistence (the editor-side layout store uses the same instance); default: a private one over `store`. */
  prefs?: ViewPrefs;
  workspaceRoot(): string | undefined;
  readBytes(path: string): Promise<Uint8Array>;
  urlApi: UrlApi;
  now(): number;
  buildProject?(csproj: string): Promise<void>;
  /** Shown as a one-off notification (never required). */
  info?(message: string): void;
}

interface LastRender { input: string; files: [string, number | null][]; hadImage: boolean; status: 'ok' | 'error'; notice: string | null }

interface Meta {
  key: string;
  path: string;
  refs: Record<Role, number>;
  deps: Set<string>;
  /** Control files the host read for source expansion in the last render. */
  sources: Set<string>;
  lastBuilt: BuiltRequest | null;
  typeTimer: ReturnType<typeof setTimeout> | null;
  /** Needs a render the next time it is visible. */
  dirty: boolean;
  reason: RefreshReason;
  renderedVersion: number | undefined;
  /** Buffer text / version the current source map was made from, and its translation to a newer buffer. */
  shown: { text: string; version: number | undefined } | null;
  remapped: { from: PreviewIndex; text: string; to: PreviewIndex } | null;
  /** What the last completed render was made of; an identical request is not sent again. */
  last: LastRender | null;
  /** A manual refresh, finished build or host restart is waiting: render even an identical request. */
  force: boolean;
  /** A render was sent, so the host holds (or is building) a visual tree for this session. */
  hosted: boolean;
  userTouched: boolean;
  /** Render timeouts in a row. */
  timeouts: number;
  ready: Promise<void>;
}

/** View fields that change what the host draws (→ re-render); the others are purely client side. */
export const RENDER_FIELDS: readonly (keyof ViewSettings)[] = ['sizeMode', 'presetW', 'presetH', 'customW', 'customH', 'landscape', 'dpi', 'theme', 'flow', 'culture'];
const TEXT_ATTRS = ['Text', 'Content', 'Header', 'Title', 'Watermark', 'ToolTip'];

function b64(s: string): Uint8Array {
  const bin = atob(s);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export function hasDocSize(text: string): boolean {
  const root = parseXaml(text, 0).root;
  if (!root) return false;
  const has = (n: string): boolean => !!findAttribute(root, n)?.value;
  return (has('Width') && has('Height')) || (has('d:DesignWidth') && has('d:DesignHeight'));
}

export function sizeFor(text: string, s: Pick<ViewSettings, 'sizeMode' | 'landscape' | 'customW' | 'customH' | 'presetW' | 'presetH'>): { width?: number; height?: number } {
  const fit = (w: number, h: number): { width: number; height: number } => (s.landscape ? { width: Math.max(w, h), height: Math.min(w, h) } : { width: Math.min(w, h), height: Math.max(w, h) });
  if (s.sizeMode === 'content') return {};
  if (s.sizeMode === 'custom') return fit(s.customW, s.customH);
  if (s.sizeMode === 'doc' && hasDocSize(text)) return {};
  return fit(s.presetW, s.presetH);
}

/** 0-based offset → 1-based line/col and back (shared by reveal + isolate). */
export function posAt(text: string, offset: number): { line: number; col: number } {
  let line = 1;
  let ls = 0;
  for (let i = 0; i < offset && i < text.length; i++) if (text.charCodeAt(i) === 10) { line++; ls = i + 1; }
  return { line, col: offset - ls + 1 };
}
export function offsetOf(text: string, line: number, col: number): number {
  let off = 0;
  for (let l = 1; l < line; l++) {
    const n = text.indexOf('\n', off);
    if (n < 0) return text.length;
    off = n + 1;
  }
  return Math.min(text.length, off + col - 1);
}

export class SessionManager {
  readonly images: ImageBudget;
  readonly prefs: ViewPrefs;
  readonly scheduler: RenderScheduler;
  private readonly meta = new Map<string, Meta>();
  private total = 0;
  /** The one hidden session whose tree the host may keep (quick tab switching); older ones are closed. */
  private parked: string | null = null;
  private globalOffs: Unsub[] = [];
  private lifeOffs: Unsub[] = [];
  private suppressCaretUntil = 0;
  private readonly caretSync: Debounced<[string, number, number]>;

  constructor(private readonly env: ManagerEnv, private readonly reg: SessionStore = usePreviewSessions) {
    this.prefs = env.prefs ?? new ViewPrefs(env.store, 600, env.now);
    this.images = new ImageBudget({
      liveCapBytes: env.settings().liveCapMb * 1024 * 1024, urlApi: env.urlApi,
      onChange: (key, image) => {
        const s = getSession(key, this.reg);
        if (!s) return;
        patchSession(key, { image, imageLive: !!image, notice: image ? s.notice : 'Picture released to stay within the preview memory cap — press Refresh to show it again.' }, this.reg);
      },
    });
    this.scheduler = new RenderScheduler((key, prio, token) => this.runJob(key, prio, token), (key) => void this.env.host.cancel({ sessionId: hostSessionId(key) }));
    this.caretSync = debounce((p: string, l: number, c: number) => this.applyCaret(p, l, c), 100);
  }

  // ── lifecycle ─────────────────────────────────────────────────────────

  private visible(m: Meta): boolean {
    return m.refs.split + m.refs.tool > 0;
  }
  isAttached(path: string): boolean {
    const m = this.meta.get(sessionKey(path));
    return !!m && this.visible(m);
  }

  private ensure(path: string): Meta {
    const key = sessionKey(path);
    let m = this.meta.get(key);
    if (m) return m;
    // two cheap subscriptions that live exactly as long as there is a session (no timers): document disposal, and saves — a save of App.xaml
    // / a dictionary must mark HIDDEN dependants dirty even while no view is mounted, otherwise every tab switch would have to re-render.
    if (this.meta.size === 0) this.lifeOffs = [this.env.docs.onDisposed((p) => this.closeSession(p)), this.env.docs.onSaved((p) => this.onSaved(p))];
    const defaults = defaultView(this.env.settings().defaults);
    const saved = this.prefs.isLoaded ? this.prefs.getView(path, defaults) : null;
    putSession(newSession(path, saved ?? defaults), this.reg);
    const created: Meta = {
      key, path, refs: { split: 0, tool: 0 }, deps: new Set(), sources: new Set(), lastBuilt: null, typeTimer: null, dirty: false, reason: 'open', renderedVersion: undefined, shown: null, remapped: null, last: null, force: false, hosted: false, userTouched: false, timeouts: 0,
      ready: Promise.resolve(),
    };
    created.ready = this.prefs.load(this.env.workspaceRoot()).then(() => {
      if (created.userTouched || !this.meta.has(created.key)) return;
      const v = this.prefs.getView(created.path, defaults);
      if (v) patchSession(created.key, v, this.reg);
    });
    this.meta.set(key, created);
    m = created;
    return m;
  }

  /** A view (split pane / tool window) starts showing `path`. Returns the detach function (idempotent). */
  attach(path: string, role: Role): Unsub {
    const m = this.ensure(path);
    m.refs[role]++;
    if (++this.total === 1) this.startGlobal();
    if (m.refs.split + m.refs.tool === 1) this.resume(m.key);
    let done = false;
    return () => {
      if (done) return;
      done = true;
      m.refs[role]--;
      if (!this.visible(m)) this.suspend(m.key);
      if (--this.total === 0) this.stopGlobal();
    };
  }

  private startGlobal(): void {
    const d = this.env.docs;
    const st = this.env.settings();
    this.images.liveCap = (st.powerSave ? Math.min(16, st.liveCapMb) : st.liveCapMb) * 1024 * 1024;
    this.env.host.setVisible(true);
    this.globalOffs = [
      d.onActive(() => this.onActive()),
      d.onContent((p) => this.onContent(p)),
      this.env.host.onRestarted((byUser) => this.onRestart(byUser)),
      ...(this.env.onBuilt ? [this.env.onBuilt(() => this.onBuilt())] : []),
      d.onStructureHover((h) => this.onStructureHover(h)),
      d.watchCaret((p, l, c) => this.caretSync(p, l, c)),
    ];
    this.images.setActive(this.activeKey());
  }

  private stopGlobal(): void {
    for (const o of this.globalOffs) o();
    this.globalOffs = [];
    this.caretSync.cancel();
    this.scheduler.cancelAll();
    for (const m of this.meta.values()) this.clearTypeTimer(m);
    this.env.host.setVisible(false);
  }

  private resume(key: string): void {
    const m = this.meta.get(key);
    const s = getSession(key, this.reg);
    if (!m || !s) return;
    if (this.parked === key) this.parked = null;
    const img = this.images.setVisible(key, true);
    patchSession(key, { suspended: false, ...(img ? { image: img, imageLive: true } : {}) }, this.reg);
    const version = this.env.docs.version(m.path);
    const edited = version !== undefined && m.renderedVersion !== undefined && version !== m.renderedVersion;
    // Manual mode: showing a tab again renders only when there is nothing to show (or a render was asked for while hidden).
    const render = this.effectiveMode(m.path) === 'manual'
      ? m.dirty || s.status === 'idle' || s.status === 'rendering' || (!img && !s.error)
      : m.dirty || edited || !img || s.status === 'idle' || s.status === 'rendering' || s.stale;
    if (render) this.request(key, 'open');
    else if (s.error && !edited) this.env.docs.publishMarkers(m.path, { kind: s.error.kind, message: s.error.message, line: s.error.line, col: s.error.col });
  }

  private suspend(key: string): void {
    const m = this.meta.get(key);
    if (!m) return;
    this.clearTypeTimer(m);
    this.scheduler.cancel(key);
    this.images.setVisible(key, false);
    const s = getSession(key, this.reg);
    patchSession(key, { suspended: true, image: null, imageLive: false, hoverUid: null, outlineUid: null, status: s?.error ? 'error' : s?.status === 'rendering' ? 'idle' : (s?.status ?? 'idle') }, this.reg);
    this.env.docs.publishMarkers(m.path, null);
    if (m.hosted) this.park(key);
  }

  /** The newest hidden tree stays; the one before it is freed. A later click uses the editor's own hit test. */
  private park(key: string): void {
    const old = this.parked;
    this.parked = key;
    if (!old || old === key) return;
    const m = this.meta.get(old);
    if (m) m.hosted = false;
    void this.env.host.closeSession(hostSessionId(old));
  }

  private clearTypeTimer(m: Meta): void {
    if (m.typeTimer) clearTimeout(m.typeTimer);
    m.typeTimer = null;
  }

  /** Tab closed / file deleted: nothing of the session may survive (host slot, picture, URL, timers, queue). */
  closeSession(path: string): void {
    const key = sessionKey(path);
    const m = this.meta.get(key);
    if (!m) return;
    this.clearTypeTimer(m);
    this.scheduler.cancel(key);
    this.images.drop(key);
    if (this.parked === key) this.parked = null;
    this.env.docs.publishMarkers(m.path, null);
    removeSession(key, this.reg);
    this.meta.delete(key);
    void this.env.host.closeSession(hostSessionId(key));
    if (this.meta.size === 0) {
      for (const o of this.lifeOffs) o();
      this.lifeOffs = [];
    }
  }

  /** File renamed/moved: the session (state, picture, preferences) follows; the host slot is re-created by the next render. */
  rename(oldPath: string, newPath: string): void {
    this.prefs.rename(oldPath, newPath);
    const a = sessionKey(oldPath);
    const b = sessionKey(newPath);
    const m = this.meta.get(a);
    if (!m || a === b) return;
    this.clearTypeTimer(m);
    this.scheduler.cancel(a);
    void this.env.host.closeSession(hostSessionId(a));
    this.env.docs.publishMarkers(m.path, null);
    this.meta.delete(a);
    m.key = b;
    m.path = newPath;
    m.renderedVersion = undefined;
    m.last = null;
    m.hosted = false;
    if (this.parked === a) this.parked = null;
    this.meta.set(b, m);
    moveSession(a, b, newPath, this.reg);
    this.images.move(a, b);
    if (this.visible(m)) this.request(b, 'open');
    else m.dirty = true;
  }

  // ── scheduling ────────────────────────────────────────────────────────

  private activeKey(): string | null {
    const p = this.env.docs.activePath();
    return p && isXamlPath(p) ? sessionKey(p) : null;
  }
  private prio(key: string): Priority {
    return key === this.activeKey() ? 'active' : 'background';
  }

  effectiveMode(path: string): RefreshMode {
    const st = this.env.settings();
    if (st.refresh !== 'onTypeDebounced') return st.refresh;
    return st.powerSave || this.env.docs.isLarge(path) ? 'onSave' : st.refresh;
  }

  /** Asks for a render. Hidden sessions only remember that they are dirty. */
  request(key: string, reason: RefreshReason): void {
    const m = this.meta.get(key);
    if (!m) return;
    if (reason !== 'type') this.clearTypeTimer(m);
    m.reason = reason;
    if (FORCED.has(reason)) m.force = true;
    if (reason === 'manual') m.timeouts = 0;
    else if (m.timeouts >= MAX_TIMEOUTS) return this.showPaused(key);
    if (!this.visible(m)) {
      m.dirty = true;
      patchSession(key, { stale: true }, this.reg);
      return;
    }
    if (!this.env.settings().enabled) {
      patchSession(key, { status: 'offline', stale: true, notice: 'XAML preview is disabled in Settings ▸ Editor ▸ XAML Preview.' }, this.reg);
      return;
    }
    patchSession(key, { status: 'rendering', notice: null, paused: false }, this.reg);
    this.scheduler.request(key, this.prio(key), reason === 'type' || reason === 'save');
  }

  private showPaused(key: string): void {
    const s = getSession(key, this.reg);
    if (s) patchSession(key, { paused: true, stale: true, notice: PAUSED_NOTICE, ...(s.status === 'rendering' || s.status === 'idle' ? { status: 'offline' } : {}) }, this.reg);
  }

  refresh(path: string, reason: RefreshReason = 'manual'): void {
    this.request(sessionKey(path), reason);
  }

  private onActive(): void {
    const ak = this.activeKey();
    this.images.setActive(ak);
    this.scheduler.reprioritize((k) => this.prio(k));
    const m = ak ? this.meta.get(ak) : undefined;
    if (ak && m && this.visible(m)) {
      const s = getSession(ak, this.reg);
      if (m.dirty || s?.status === 'idle') this.request(ak, 'open');
    }
  }

  private onContent(path: string): void {
    const key = sessionKey(path);
    const m = this.meta.get(key);
    if (!m || !this.visible(m)) return;
    patchSession(key, { stale: true }, this.reg);
    if (this.effectiveMode(path) !== 'onTypeDebounced') return;
    this.clearTypeTimer(m);
    m.typeTimer = setTimeout(() => {
      m.typeTimer = null;
      this.request(key, 'type');
    }, this.env.settings().debounceMs);
  }

  private onSaved(path: string): void {
    if (!this.env.settings().enabled) return;
    const key = sessionKey(path);
    const own = this.meta.get(key);
    if (own && this.visible(own) && this.effectiveMode(path) !== 'manual') this.request(key, 'save');
    const dk = this.env.depKey(path);
    for (const m of this.meta.values()) {
      if (m.key === key || !(m.deps.has(dk) || m.sources.has(dk))) continue;
      this.autoRequest(m, 'dependency');
    }
  }

  /** A render nobody asked for (dependency saved, build, host restart). Manual mode only marks the picture as out of date. */
  private autoRequest(m: Meta, reason: 'dependency' | 'built' | 'restart'): void {
    // Set here too: hidden and Manual sessions render later with another reason.
    if (FORCED.has(reason)) m.force = true;
    if (this.effectiveMode(m.path) === 'manual') patchSession(m.key, { stale: true }, this.reg);
    else if (this.visible(m)) this.request(m.key, reason);
    else m.dirty = true;
  }

  /** New assemblies on disk: render again (a host that holds old ones answers with a restart hint, which re-renders once more). */
  private onBuilt(): void {
    for (const m of this.meta.values()) {
      if (!m.lastBuilt || !(m.lastBuilt.needsBuild || m.lastBuilt.req.loadAssemblies)) continue;
      this.autoRequest(m, 'built');
    }
  }

  private onRestart(byUser?: boolean): void {
    for (const m of this.meta.values()) {
      if (byUser) m.timeouts = 0;
      m.hosted = false; // the new process holds no trees
      if (this.parked === m.key) this.parked = null;
      this.autoRequest(m, 'restart');
    }
  }

  // ── render job ────────────────────────────────────────────────────────

  private async runJob(key: string, prio: Priority, token: JobToken): Promise<void> {
    const m = this.meta.get(key);
    if (!m) return;
    await m.ready;
    if (token.cancelled || !this.meta.has(key)) return;
    // A replay queued while the render that just timed out was in flight.
    if (m.timeouts >= MAX_TIMEOUTS) return this.showPaused(key);
    const path = m.path;
    const text = this.env.docs.getText(path);
    const s = getSession(key, this.reg);
    if (text === undefined || !s) return;
    if (!this.env.settings().enabled) return void patchSession(key, { status: 'offline', stale: true, notice: 'XAML preview is disabled in Settings ▸ Editor ▸ XAML Preview.' }, this.reg);
    patchSession(key, { status: 'rendering', notice: null }, this.reg);
    const version = this.env.docs.version(path);
    m.renderedVersion = version;
    m.dirty = false;

    let send = text;
    let shift: IsolateShift | null = null;
    let isolateNote: string | null = null;
    if (s.isolateAt) {
      const plan = planIsolate(text, offsetOf(text, s.isolateAt.line, s.isolateAt.col) + 1);
      if (plan.ok) {
        send = plan.text;
        shift = plan.shift;
        isolateNote = `Isolated: ${plan.element.type}`;
      } else patchSession(key, { isolateAt: null, isolateLabel: null }, this.reg);
    }
    let built: BuiltRequest;
    try {
      built = await this.env.build(path, send, { ...sizeFor(send, s), dpi: s.dpi, background: 'transparent' }, { askTrust: m.reason !== 'type' });
    } catch (e) {
      if (!token.cancelled) patchSession(key, { status: 'offline', notice: `Could not prepare the render request: ${e instanceof Error ? e.message : String(e)}` }, this.reg);
      return;
    }
    if (token.cancelled || !this.meta.has(key)) return;
    m.deps = built.deps;
    m.lastBuilt = built;
    const req: RenderRequest = {
      ...built.req, sessionId: hostSessionId(key), priority: prio,
      ...(s.flow !== 'default' ? { flowDirection: s.flow } : {}), ...(s.culture ? { language: s.culture } : {}), ...(s.theme !== 'default' ? { theme: s.theme } : {}),
    };
    const input = JSON.stringify({ ...req, sessionId: undefined, priority: undefined });
    const paths = [built.csproj, req.appXamlPath, ...(req.resourceDictionaries ?? []), ...(req.assemblyPaths ?? [])].filter((p): p is string => !!p);
    const known = new Map(await this.mtimes([...paths, ...(m.last?.files.map(([p]) => p) ?? [])]));
    if (token.cancelled || !this.meta.has(key)) return;
    if (!m.force && m.last && this.unchanged(key, m.last, input, known)) return this.keep(key, m, m.last, { text, version });
    patchSession(key, { buildCsproj: built.needsBuild ? (built.csproj ?? null) : null }, this.reg);
    const forced = m.force;
    m.force = false;
    m.hosted = true;
    const res = await this.env.host.render(req);
    // Counted even when the result is obsolete: a newer request does not make the timeout less real.
    if (!res.cancelled) m.timeouts = res.error?.kind === 'timeout' ? m.timeouts + 1 : 0;
    if (res.cancelled || token.cancelled || !this.meta.has(key)) {
      m.force ||= forced;
      return;
    }
    m.last = null;
    if (!res.offline) {
      m.sources = new Set((res.sourceFiles ?? []).map((f) => this.env.depKey(f)));
      const action = placeholderAction(res.placeholders, built);
      patchSession(key, { action, ...(action?.kind === 'build' && built.csproj ? { buildCsproj: built.csproj } : {}) }, this.reg);
    }
    await this.apply(key, m, res, built, shift, isolateNote, token, { text, version });
    const s2 = getSession(key, this.reg);
    const repeatable = !res.offline && !res.restart && (res.ok ? s2?.status === 'ok' : REPEATABLE_ERRORS.has(res.error?.kind ?? ''));
    if (repeatable && s2) {
      const sources = await this.mtimes(res.sourceFiles ?? []);
      const files = new Map([...sources, ...paths.map((p): [string, number | null] => [p, known.get(p) ?? null])]);
      for (const [p] of sources) if (known.has(p)) files.set(p, known.get(p) ?? null);
      m.last = { input, files: [...files], hadImage: !!s2.image, status: res.ok ? 'ok' : 'error', notice: s2.notice };
    }
    if (m.timeouts >= MAX_TIMEOUTS && this.meta.has(key)) this.showPaused(key);
  }

  private mtimes(paths: readonly string[]): Promise<[string, number | null][]> {
    return Promise.all([...new Set(paths)].map(async (p): Promise<[string, number | null]> => [p, await this.env.mtime(p).catch(() => null)]));
  }

  private unchanged(key: string, last: LastRender, input: string, now: ReadonlyMap<string, number | null>): boolean {
    const s = getSession(key, this.reg);
    return !!s && last.input === input && (!last.hadImage || !!s.image) && (last.status === 'error') === !!s.error && last.files.every(([p, t]) => now.get(p) === t);
  }

  /** Nothing changed since the last render: what is on screen (picture or error) already is the answer. */
  private keep(key: string, m: Meta, last: LastRender, source: { text: string; version: number | undefined }): void {
    const s = getSession(key, this.reg);
    if (!s) return;
    if (m.shown?.text === source.text) m.shown = source;
    const outdated = this.outdated(m, source);
    const e = s.error;
    if (e && this.visible(m) && !outdated) this.env.docs.publishMarkers(m.path, { kind: e.kind, message: e.message, line: e.line, col: e.col });
    patchSession(key, { status: last.status, stale: !!e || outdated, notice: last.notice }, this.reg);
  }

  private async apply(key: string, m: Meta, res: RenderResult, built: BuiltRequest, shift: IsolateShift | null, isolateNote: string | null, token: JobToken, source: { text: string; version: number | undefined }): Promise<void> {
    const reg = this.reg;
    const notes = [...(isolateNote ? [isolateNote] : []), ...built.notes].join(' ') || null;
    if (res.offline) {
      return void patchSession(key, { status: 'offline', stale: true, notice: res.error?.message ?? 'The preview host is not available.' }, reg);
    }
    const warnings = res.warnings ?? [];
    if (!res.ok) {
      const e = unshiftError(res.error ?? { kind: 'internal', message: 'Render failed.' }, shift);
      // An error position of older text would underline the wrong place: the follow-up render publishes the right one.
      if (this.visible(m) && !this.outdated(m, source)) this.env.docs.publishMarkers(m.path, { kind: e.kind, message: e.message, line: e.line, col: e.col });
      return void patchSession(key, { status: 'error', error: e, warnings, stale: true, elapsedMs: res.elapsedMs, notice: notes }, reg);
    }
    let bytes: Uint8Array | null = null;
    try {
      bytes = res.pngBase64 ? b64(res.pngBase64) : res.pngPath ? await this.env.readBytes(res.pngPath) : null;
    } catch (e) {
      return void patchSession(key, { status: 'offline', stale: true, notice: `Could not read the rendered image: ${e instanceof Error ? e.message : String(e)}` }, reg);
    }
    if (token.cancelled || !this.meta.has(key)) return;
    if (!bytes) return void patchSession(key, { status: 'error', error: { kind: 'internal', message: 'The host returned no image.' } }, reg);
    const meta = { pixelWidth: res.pixelWidth ?? 0, pixelHeight: res.pixelHeight ?? 0, scale: res.scale ?? 1, layoutWidth: res.layoutWidth ?? 0, layoutHeight: res.layoutHeight ?? 0, rootType: res.rootType ?? '' };
    const image = this.images.put(key, new Blob([bytes as BlobPart], { type: 'image/png' }), meta, this.visible(m));
    const prev = getSession(key, reg);
    const index = buildIndex(res.elements ?? [], (res.sourceMap ?? []).map((sp) => unshiftSpan(sp, shift)));
    this.env.docs.publishMarkers(m.path, null);
    m.shown = source;
    m.remapped = null;
    patchSession(key, {
      status: 'ok', stale: this.outdated(m, source), error: null, warnings, elapsedMs: res.elapsedMs, rootType: res.rootType ?? '', notice: notes, elements: res.elements ?? [], index, hoverUid: null,
      selectedUid: null, image, imageLive: !!image, ...(!image && this.visible(m) ? { notice: 'Picture released to stay within the preview memory cap — press Refresh to show it again.' } : {}), imageBytes: decodedBytes(meta), imageKb: Math.round(bytes.length / 102.4) / 10, lastRenderAt: this.env.now(), renderCount: (prev?.renderCount ?? 0) + 1,
    }, reg);
  }

  // ── selection / caret ────────────────────────────────────────────────

  /** Has the buffer changed since `source` was read from it? */
  private outdated(m: Meta, source: { text: string; version: number | undefined }): boolean {
    if (source.version !== undefined && this.env.docs.version(m.path) === source.version) return false;
    const now = this.env.docs.getText(m.path);
    return now !== undefined && now !== source.text;
  }

  /** The source map of the shown picture in CURRENT buffer positions (elements that cannot be located any more are left out). */
  liveIndex(path: string): PreviewIndex | null {
    const key = sessionKey(path);
    const m = this.meta.get(key);
    const index = getSession(key, this.reg)?.index ?? null;
    if (!m || !index || !m.shown || !this.outdated(m, m.shown)) return index;
    const text = this.env.docs.getText(m.path) ?? m.shown.text;
    if (m.remapped?.from !== index || m.remapped.text !== text) m.remapped = { from: index, text, to: remapIndex(index, m.shown.text, text) };
    return m.remapped.to;
  }

  private applyCaret(path: string, line: number, col: number): void {
    if (this.env.now() < this.suppressCaretUntil) return;
    const key = sessionKey(path);
    const s = getSession(key, this.reg);
    if (!s || s.suspended) return;
    const uid = uidAtPosition(this.liveIndex(path), line, col);
    if (uid !== s.caretUid) patchSession(key, { caretUid: uid }, this.reg);
  }

  /** Feeds a caret position directly (tests). */
  caretAt(path: string, line: number, col: number): void {
    this.applyCaret(path, line, col);
  }

  private onStructureHover(h: { path: string; line: number; col: number } | null): void {
    const target = h ? sessionKey(h.path) : null;
    for (const m of this.meta.values()) {
      const s = getSession(m.key, this.reg);
      if (!s) continue;
      if (m.key === target && h) patchSession(m.key, { outlineUid: uidAtPosition(this.liveIndex(m.path), h.line, h.col) }, this.reg);
      else if (s.outlineUid) patchSession(m.key, { outlineUid: null }, this.reg);
    }
  }

  /** Click in the preview → select the element's source range (Ctrl = opening tag only, double-click = text-like attribute value). */
  async clickAt(path: string, xDip: number, yDip: number, mode: 'element' | 'tag' | 'attribute', cycle = false): Promise<void> {
    const key = sessionKey(path);
    const s = getSession(key, this.reg);
    if (!s?.index) return;
    const local = uidAtPoint(s.elements, xDip, yDip);
    const index = this.liveIndex(path);
    const hit = await this.env.host.hitTest(xDip, yDip, hostSessionId(key));
    const chain = (hit?.chain?.length ? hit.chain : local.chain).filter((u) => index?.spans.has(u));
    let uid = [hit?.uid, ...chain].find((u) => !!u && index?.spans.has(u)) ?? null;
    if (cycle && chain.length > 1) {
      const i = s.selectedUid ? chain.indexOf(s.selectedUid) : -1;
      if (i >= 0) uid = chain[(i + 1) % chain.length];
    }
    if (uid) await this.reveal(path, uid, mode);
  }

  async reveal(path: string, uid: string, mode: 'element' | 'tag' | 'attribute'): Promise<void> {
    const key = sessionKey(path);
    const span = this.liveIndex(path)?.spans.get(uid);
    const text = this.env.docs.getText(path);
    if (!span || text === undefined) return;
    let r: Range1 = { startLine: span.startLine, startCol: span.startCol, endLine: mode === 'element' ? span.endLine : (span.tagEndLine ?? span.endLine), endCol: mode === 'element' ? span.endCol : (span.tagEndCol ?? span.endCol) };
    if (mode === 'attribute') {
      try {
        const el = elementAt(parseXaml(text, 0), offsetOf(text, span.startLine, span.startCol) + 1);
        const attr = el ? TEXT_ATTRS.map((n) => findAttribute(el, n)).find((a) => !!a) : undefined;
        if (attr) {
          const a = posAt(text, attr.valueRange.start);
          const b = posAt(text, attr.valueRange.end);
          r = { startLine: a.line, startCol: a.col, endLine: b.line, endCol: b.col };
        }
      } catch { /* keep the element range */ }
    }
    this.suppressCaretUntil = this.env.now() + 400;
    await this.env.docs.reveal(path, r);
    patchSession(key, { selectedUid: uid, caretUid: uid }, this.reg);
  }

  /** Source text of an element of the last render (context menu “Copy element XAML”). */
  elementText(path: string, uid: string): string | null {
    const span = this.liveIndex(path)?.spans.get(uid);
    const text = this.env.docs.getText(path);
    if (!span || text === undefined) return null;
    return text.slice(offsetOf(text, span.startLine, span.startCol), offsetOf(text, span.endLine, span.endCol));
  }

  /** Selects without moving the editor (hover/inspector use). */
  select(path: string, uid: string | null): void {
    patchSession(sessionKey(path), { selectedUid: uid }, this.reg);
  }

  // ── view settings ─────────────────────────────────────────────────────

  setView(path: string, patch: Partial<ViewSettings>): void {
    const key = sessionKey(path);
    const m = this.meta.get(key);
    const before = getSession(key, this.reg);
    if (!m || !before) return;
    m.userTouched = true;
    patchSession(key, patch, this.reg);
    const after = getSession(key, this.reg);
    if (!after || after === before) return;
    this.prefs.setView(m.path, pickView(after));
    if (RENDER_FIELDS.some((f) => f in patch && before[f] !== after[f])) this.request(key, 'settings');
  }

  setPan(path: string, x: number, y: number): void {
    patchSession(sessionKey(path), { panX: x, panY: y }, this.reg);
  }

  /** Re-render only the element at the source position as the root (null = back to the whole document). */
  isolate(path: string, at: { line: number; col: number; label?: string } | null): void {
    const key = sessionKey(path);
    patchSession(key, { isolateAt: at ? { line: at.line, col: at.col } : null, isolateLabel: at?.label ?? null, selectedUid: null, hoverUid: null }, this.reg);
    this.request(key, 'settings');
  }

  async buildThenPreview(path: string): Promise<void> {
    const proj = getSession(sessionKey(path), this.reg)?.buildCsproj;
    if (proj && this.env.buildProject) await this.env.buildProject(proj);
    this.refresh(path, 'manual');
  }

  // ── introspection (tests, Services window, leak checks) ───────────────

  getBuilt(path: string): BuiltRequest | null {
    return this.meta.get(sessionKey(path))?.lastBuilt ?? null;
  }
  dependencies(path: string): ReadonlySet<string> {
    const m = this.meta.get(sessionKey(path));
    return new Set([...(m?.deps ?? []), ...(m?.sources ?? [])]);
  }
  isDirty(path: string): boolean {
    return !!this.meta.get(sessionKey(path))?.dirty;
  }
  /** Live resources held by the manager: must be 0/0/0 after every view is detached and every session closed. */
  resources(): { sessions: number; timers: number; listeners: number; views: number } {
    let timers = this.prefs.pending ? 1 : 0;
    if (this.images.hasTimer()) timers++;
    for (const m of this.meta.values()) if (m.typeTimer) timers++;
    return { sessions: this.meta.size, timers, listeners: this.globalOffs.length + this.lifeOffs.length, views: this.total };
  }

  dispose(): void {
    for (const k of [...this.meta.keys()]) {
      const m = this.meta.get(k);
      if (m) m.refs = { split: 0, tool: 0 };
      this.closeSession(k);
    }
    this.total = 0;
    this.stopGlobal();
    this.images.flushRevokes();
    this.prefs.flush();
  }
}
