/**
 * W4 — per-document preview sessions: registry, scheduler, image budget, persistence, isolate/breadcrumb, leak counts.
 * Run: node scripts/run-ts-check.mjs scripts/xaml-preview-sessions-checks.ts   (headless, fake host + fake documents, no Monaco/Windows)
 */
import { normalizeKey } from '../src/platform/path';
import { parseXaml } from '../src/features/xaml/parser/parse';
import { ImageBudget, decodedBytes } from '../src/features/xaml/preview/imageBudget';
import { breadcrumbOf, collapseCrumbs, planIsolate, unshiftError, unshiftPos, unshiftSpan } from '../src/features/xaml/preview/isolate';
import { hostSessionId, SessionManager, sizeFor, type DocSource, type HostPort, type ManagerEnv, type MarkerSpec } from '../src/features/xaml/preview/manager';
import type { RenderRequest, RenderResult } from '../src/features/xaml/preview/protocol';
import { RenderScheduler, type Priority } from '../src/features/xaml/preview/scheduler';
import { createSessionStore, getSession, sessionsSummary } from '../src/features/xaml/preview/sessions';
import { nextInChain, uidAtPoint, buildIndex, warningPosition } from '../src/features/xaml/preview/store';
import { defaultView, emptyPrefs, migratePrefs, pruneLru, relKey, sanitizeLayout, sanitizeView, ViewPrefs, MAX_ENTRIES, type KV } from '../src/features/xaml/preview/viewPrefs';
import { fitZoom, stepZoom, zoomToRect } from '../src/features/xaml/preview/viewMath';

let fail = 0;
let total = 0;
const check = (name: string, ok: boolean, extra = ''): void => {
  total++;
  if (!ok) fail++;
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${ok ? '' : ` ${extra}`}`);
};
const eq = (name: string, a: unknown, b: unknown): void => check(name, JSON.stringify(a) === JSON.stringify(b), `got ${JSON.stringify(a)} want ${JSON.stringify(b)}`);
const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

// ── timer accounting (every setTimeout that has neither fired nor been cleared) ─────────────────────
const realSet = globalThis.setTimeout;
const realClear = globalThis.clearTimeout;
const liveTimers = new Set<unknown>();
(globalThis as { setTimeout: unknown }).setTimeout = ((fn: (...a: unknown[]) => void, ms?: number, ...a: unknown[]) => {
  const h = realSet(() => { liveTimers.delete(h); fn(...a); }, ms);
  liveTimers.add(h);
  return h;
}) as typeof setTimeout;
(globalThis as { clearTimeout: unknown }).clearTimeout = ((h: Parameters<typeof clearTimeout>[0]) => { liveTimers.delete(h); realClear(h); }) as typeof clearTimeout;

// ── fakes ─────────────────────────────────────────────────────────────────────────────────────
class Emitter<A extends unknown[]> {
  readonly subs = new Set<(...a: A) => void>();
  on(cb: (...a: A) => void): () => void { this.subs.add(cb); return () => void this.subs.delete(cb); }
  fire(...a: A): void { for (const s of [...this.subs]) s(...a); }
}
class FakeDocs implements DocSource {
  texts = new Map<string, string>();
  versions = new Map<string, number>();
  large = new Set<string>();
  active: string | null = null;
  markers: { path: string; m: MarkerSpec | null }[] = [];
  revealed: { path: string; r: unknown }[] = [];
  eActive = new Emitter<[]>(); eContent = new Emitter<[string]>(); eSaved = new Emitter<[string]>(); eDisposed = new Emitter<[string]>();
  eStruct = new Emitter<[{ path: string; line: number; col: number } | null]>(); eCaret = new Emitter<[string, number, number]>();
  getText(p: string): string | undefined { return this.texts.get(normalizeKey(p)); }
  version(p: string): number | undefined { return this.versions.get(normalizeKey(p)); }
  isLarge(p: string): boolean { return this.large.has(normalizeKey(p)); }
  activePath(): string | null { return this.active; }
  onActive(cb: () => void): () => void { return this.eActive.on(cb); }
  onContent(cb: (p: string) => void): () => void { return this.eContent.on(cb); }
  onSaved(cb: (p: string) => void): () => void { return this.eSaved.on(cb); }
  onDisposed(cb: (p: string) => void): () => void { return this.eDisposed.on(cb); }
  onStructureHover(cb: (h: { path: string; line: number; col: number } | null) => void): () => void { return this.eStruct.on(cb); }
  watchCaret(cb: (p: string, l: number, c: number) => void): () => void { return this.eCaret.on(cb); }
  async reveal(path: string, r: unknown): Promise<void> { this.revealed.push({ path, r }); }
  publishMarkers(path: string, m: MarkerSpec | null): void { this.markers.push({ path, m }); }
  set(p: string, text: string): void { const k = normalizeKey(p); this.texts.set(k, text); this.versions.set(k, (this.versions.get(k) ?? 0) + 1); }
  edit(p: string, text: string): void { this.set(p, text); this.eContent.fire(p); }
  listeners(): number { return this.eActive.subs.size + this.eContent.subs.size + this.eSaved.subs.size + this.eDisposed.subs.size + this.eStruct.subs.size + this.eCaret.subs.size; }
}
interface Rendered { sessionId?: string; priority?: string; text?: string; path?: string; flow?: string; language?: string; theme?: string }
class FakeHost implements HostPort {
  renders: Rendered[] = [];
  closed: string[] = [];
  cancelled: string[] = [];
  delay = 6;
  big = new Set<string>();
  failWith: RenderResult['error'] | null = null;
  warnOnly = false;
  restartCbs = new Set<() => void>();
  visibleCalls: boolean[] = [];
  inflight = new Map<string, (r: RenderResult) => void>();
  async render(req: RenderRequest): Promise<RenderResult> {
    this.renders.push({ sessionId: req.sessionId, priority: req.priority, text: req.xamlText, path: req.xamlPath, flow: req.flowDirection, language: req.language, theme: req.theme });
    const sid = req.sessionId ?? '';
    return new Promise<RenderResult>((resolve) => {
      let done = false;
      const finish = (r: RenderResult): void => { if (!done) { done = true; this.inflight.delete(sid); resolve(r); } };
      this.inflight.set(sid, finish);
      realSet(() => {
        if (this.failWith) return finish({ ok: false, error: this.failWith, elapsedMs: 2 });
        const big = [...this.big].some((b) => (req.xamlPath ?? '').toLowerCase().endsWith(b));
        finish({
          ok: true, pngBase64: 'iVBORw0KGgo=', pixelWidth: big ? 4096 : 400, pixelHeight: big ? 4096 : 300, scale: 1, layoutWidth: 400, layoutHeight: 300, rootType: 'Window', elapsedMs: 3,
          warnings: this.warnOnly ? ['Font \'X\' not installed (line 3, column 5)'] : [],
          elements: [{ uid: 'r', type: 'Window', x: 0, y: 0, w: 400, h: 300 }, { uid: 'b', type: 'Button', name: 'ok', x: 10, y: 10, w: 100, h: 30, parentUid: 'r' }],
          sourceMap: [{ uid: 'r', startLine: 1, startCol: 1, endLine: 1, endCol: 120, tagEndLine: 1, tagEndCol: 30 }, { uid: 'b', startLine: 1, startCol: 50, endLine: 1, endCol: 70 }],
        });
      }, this.delay);
    });
  }
  async hitTest(): Promise<null> { return null; }
  async closeSession(id: string): Promise<boolean> { this.closed.push(id); return true; }
  async cancel(t: { sessionId?: string }): Promise<boolean> {
    if (t.sessionId) { this.cancelled.push(t.sessionId); this.inflight.get(t.sessionId)?.({ ok: false, cancelled: true }); }
    return true;
  }
  onRestarted(cb: () => void): () => void { this.restartCbs.add(cb); return () => void this.restartCbs.delete(cb); }
  setVisible(v: boolean): void { this.visibleCalls.push(v); }
  hasCapability(): boolean { return true; }
  crash(): void { for (const c of [...this.restartCbs]) c(); }
}
class KvStore implements KV {
  data = new Map<string, unknown>();
  async get<T>(k: string): Promise<T | undefined> { return this.data.get(k) as T | undefined; }
  async set<T>(k: string, v: T): Promise<void> { this.data.set(k, JSON.parse(JSON.stringify(v))); }
}

const APP = '/ws/App.xaml';
const mk = (name: string, extra = ''): string => `<Window xmlns="http://schemas.microsoft.com/winfx/2006/xaml/presentation" xmlns:x="http://schemas.microsoft.com/winfx/2006/xaml" x:Class="W.${name}" Width="800" Height="600"><Grid ${extra}><Button x:Name="ok" Content="${name}"/></Grid></Window>`;
const files = { A: '/ws/A.xaml', B: '/ws/B.xaml', C: '/ws/C.xaml', D: '/ws/D.xaml' };
const NO_DEPS = new Set(['/ws/c.xaml']);

interface Rig { docs: FakeDocs; host: FakeHost; store: KvStore; mgr: SessionManager; reg: ReturnType<typeof createSessionStore>; urls: { created: number; live: Set<string> }; settings: { enabled: boolean; refresh: 'onSave' | 'onTypeDebounced' | 'manual'; powerSave: boolean; cap: number }; clock: { t: number }; builds: string[]; built(): void }
function rig(store = new KvStore()): Rig {
  const docs = new FakeDocs();
  for (const [n, p] of Object.entries(files)) docs.set(p, mk(n));
  const host = new FakeHost();
  const urls = { created: 0, live: new Set<string>() };
  const settings = { enabled: true, refresh: 'onSave' as 'onSave' | 'onTypeDebounced' | 'manual', powerSave: false, cap: 48 };
  const clock = { t: 1000 };
  const builds: string[] = [];
  const eBuilt = new Emitter<[]>();
  const reg = createSessionStore();
  const env: ManagerEnv = {
    docs, host, store, workspaceRoot: () => '/ws', now: () => ++clock.t, depKey: normalizeKey,
    mtime: async (p) => docs.version(p) ?? null, // saving a file in the fake = a new mtime
    onBuilt: (cb) => eBuilt.on(cb),
    build: async (path, text, view) => {
      builds.push(path);
      return { req: { xamlText: text, xamlPath: path, ...(normalizeKey(path) === normalizeKey(files.C) ? {} : { appXamlPath: APP }), width: view.width, height: view.height, dpi: view.dpi, background: view.background }, deps: normalizeKey(path) === normalizeKey(files.C) ? new Set() : new Set([normalizeKey(APP)]), needsBuild: false, notes: [] };
    },
    settings: () => ({ enabled: settings.enabled, refresh: settings.refresh, debounceMs: 30, powerSave: settings.powerSave, defaults: { presetW: 1280, presetH: 720, dpi: 100, background: 'checker', showHover: true }, liveCapMb: settings.cap }),
    readBytes: async () => new Uint8Array([1, 2, 3]),
    urlApi: { create: () => { const u = `blob:fake/${++urls.created}`; urls.live.add(u); return u; }, revoke: (u) => void urls.live.delete(u) },
  };
  return { docs, host, store, mgr: new SessionManager(env, reg), reg, urls, settings, clock, builds, built: () => eBuilt.fire() };
}
const settle = async (r: Rig): Promise<void> => { await r.mgr.scheduler.idle(); await sleep(2); await r.mgr.scheduler.idle(); };
const S = (r: Rig, p: string) => getSession(normalizeKey(p), r.reg);

async function main(): Promise<void> {
  void NO_DEPS;
  // ── 1. two sessions, independent state ─────────────────────────────────────────────
  {
    const r = rig();
    r.docs.active = files.A;
    const offA = r.mgr.attach(files.A, 'split');
    const offB = r.mgr.attach(files.B, 'split');
    await settle(r);
    const a = S(r, files.A)!; const b = S(r, files.B)!;
    check('two sessions exist, both ok', a.status === 'ok' && b.status === 'ok');
    check('different pictures (own object URLs)', !!a.image && !!b.image && a.image.url !== b.image.url);
    r.mgr.setView(files.A, { zoomMode: 'custom', zoom: 2.5, background: 'dark', dpi: 150 });
    check('A zoom changed', S(r, files.A)!.zoom === 2.5 && S(r, files.A)!.background === 'dark');
    check('B zoom unaffected', S(r, files.B)!.zoom === 1 && S(r, files.B)!.zoomMode === 'fit' && S(r, files.B)!.background === 'checker');
    await settle(r);
    check('dpi change re-rendered only A', r.host.renders.filter((x) => x.sessionId === hostSessionId(normalizeKey(files.A))).length === 2 && r.host.renders.filter((x) => x.sessionId === hostSessionId(normalizeKey(files.B))).length === 1);
    await r.mgr.reveal(files.A, 'b', 'element');
    check('selection is per session', S(r, files.A)!.selectedUid === 'b' && S(r, files.B)!.selectedUid === null);
    r.clock.t += 1000; // the reveal above suppresses caret echo for 400 ms of (fake) time
    r.mgr.caretAt(files.B, 1, 55);
    check('caret only reaches the session of its file', S(r, files.B)!.caretUid === 'b' && S(r, files.A)!.caretUid === 'b');
    r.mgr.caretAt(files.A, 1, 5);
    check('caret in A does not move B', S(r, files.A)!.caretUid === 'r' && S(r, files.B)!.caretUid === 'b');
    r.mgr.setView(files.B, { sizeMode: 'preset', presetW: 1920, presetH: 1080, landscape: false });
    eq('portrait preset size is per session', [sizeFor('<Window/>', S(r, files.B)!), sizeFor('<Window/>', S(r, files.A)!)], [{ width: 1080, height: 1920 }, { width: 1280, height: 720 }]);
    check('session ids sent to the host are per document', new Set(r.host.renders.map((x) => x.sessionId)).size === 2);
    offA(); offB(); r.mgr.dispose();
  }

  // ── 2. scheduling: active first, FIFO, aging, latest wins ─────────────────────────────
  {
    const r = rig();
    r.docs.active = files.B;
    r.host.delay = 15;
    const o1 = r.mgr.attach(files.A, 'split');
    const o2 = r.mgr.attach(files.B, 'split');
    const o3 = r.mgr.attach(files.C, 'split');
    await settle(r);
    const first = r.host.renders.map((x) => x.sessionId);
    eq('A was already in flight when B (active) arrived', first[0], hostSessionId(normalizeKey(files.A))); // A was attached first and was already in flight when B arrived
    check('B is served before C (active before background)', first.indexOf(hostSessionId(normalizeKey(files.B))) < first.indexOf(hostSessionId(normalizeKey(files.C))));
    eq('priorities sent to the host', r.host.renders.map((x) => `${x.sessionId!.slice(-6)}:${x.priority}`), ['A.xaml:background', 'B.xaml:active', 'C.xaml:background']);
    // latest wins per session
    const n0 = r.host.renders.length;
    r.docs.set(files.B, mk('B1')); r.mgr.refresh(files.B, 'manual');
    r.docs.set(files.B, mk('B2')); r.mgr.refresh(files.B, 'manual');
    r.docs.set(files.B, mk('B3')); r.mgr.refresh(files.B, 'manual');
    await settle(r);
    const bRenders = r.host.renders.slice(n0);
    check('latest wins: at most 2 host renders for 3 quick refreshes', bRenders.length <= 2, String(bRenders.length));
    check('latest wins: the last render carries the newest text', /B3/.test(bRenders[bRenders.length - 1].text ?? ''));
    check('in-flight request of the same session was cancelled on the host', r.host.cancelled.includes(hostSessionId(normalizeKey(files.B))));
    check('exactly one render in flight (scheduler idle afterwards)', !r.mgr.scheduler.isBusy());
    o1(); o2(); o3(); r.mgr.dispose();
  }

  // ── 3. tool window + split share ONE session ─────────────────────────────────────────
  {
    const r = rig();
    r.docs.active = files.A;
    const t = r.mgr.attach(files.A, 'tool');
    const s = r.mgr.attach(files.A, 'split');
    await settle(r);
    check('tool + split on one file = one render, one session', r.host.renders.length === 1 && r.mgr.resources().sessions === 1);
    s();
    check('still visible while the tool window shows it', S(r, files.A)!.suspended === false && !!S(r, files.A)!.image);
    t();
    check('suspended when the last view detaches', S(r, files.A)!.suspended === true && S(r, files.A)!.image === null);
    eq('no listeners/timers/views left after detaching', r.mgr.resources(), { sessions: 1, timers: 0, listeners: 2, views: 0 });
    r.mgr.dispose();
  }

  // ── 4. suspend / resume, hidden edits, cold blob reuse ───────────────────────────────
  {
    const r = rig();
    r.docs.active = files.A;
    const off = r.mgr.attach(files.A, 'split');
    await settle(r);
    const live1 = r.urls.live.size;
    off();
    check('hidden session released its object URL', r.urls.live.size === live1 - 1);
    check('hidden session keeps the encoded blob (cold)', r.mgr.images.stats().coldCount === 1);
    const n = r.host.renders.length;
    const off2 = r.mgr.attach(files.A, 'split');
    await settle(r);
    check('unchanged file: resume re-uses the cold blob (no new render)', r.host.renders.length === n && !!S(r, files.A)!.image);
    check('resumed picture has a fresh live URL', r.urls.live.size === 1);
    off2();
    r.docs.edit(files.A, mk('A-edited'));
    const off3 = r.mgr.attach(files.A, 'split');
    await settle(r);
    check('edited while hidden: resume re-renders', r.host.renders.length === n + 1 && /A-edited/.test(r.host.renders[n].text ?? ''));
    off3();
    // hidden session in typing mode must not hold a timer
    r.settings.refresh = 'onTypeDebounced';
    const off4 = r.mgr.attach(files.A, 'split');
    await settle(r);
    r.docs.edit(files.A, mk('typing'));
    check('typing mode: one debounce timer while visible', r.mgr.resources().timers >= 1);
    off4();
    r.mgr.images.flushRevokes();
    check('typing timer dropped on suspend', r.mgr.resources().timers === 0);
    r.mgr.dispose();
  }

  // ── 5. typing mode, Power Save, large file ───────────────────────────────────────────
  {
    const r = rig();
    r.docs.active = files.A;
    r.settings.refresh = 'onTypeDebounced';
    const off = r.mgr.attach(files.A, 'split');
    await settle(r);
    const n = r.host.renders.length;
    r.docs.edit(files.A, mk('t1')); r.docs.edit(files.A, mk('t2'));
    await sleep(80); await settle(r);
    check('typing debounce coalesces edits into one render', r.host.renders.length === n + 1 && /t2/.test(r.host.renders[n].text ?? ''));
    r.settings.powerSave = true;
    r.docs.edit(files.A, mk('t3'));
    await sleep(60);
    check('Power Save downgrades typing mode to on-save', r.host.renders.length === n + 1 && r.mgr.effectiveMode(files.A) === 'onSave');
    r.settings.powerSave = false; r.docs.large.add(normalizeKey(files.A));
    check('large files downgrade typing mode', r.mgr.effectiveMode(files.A) === 'onSave');
    r.docs.eSaved.fire(files.A); await settle(r);
    check('save triggers a render', r.host.renders.length === n + 2);
    off(); r.mgr.dispose();
  }

  // ── 6. close / rename ─────────────────────────────────────────────────────────────────
  {
    const r = rig();
    r.docs.active = files.A;
    r.host.delay = 40;
    const off = r.mgr.attach(files.A, 'split');
    const offB = r.mgr.attach(files.B, 'split');
    await sleep(10); // A in flight, B queued
    r.mgr.closeSession(files.B);
    r.mgr.closeSession(files.A);
    await settle(r);
    check('tab close cancels the in-flight request on the host', r.host.cancelled.includes(hostSessionId(normalizeKey(files.A))));
    check('tab close cancels the queued request (B never reached the host)', !r.host.renders.some((x) => x.sessionId === hostSessionId(normalizeKey(files.B))));
    check('closeSession is forwarded to the host', r.host.closed.includes(hostSessionId(normalizeKey(files.A))) && r.host.closed.includes(hostSessionId(normalizeKey(files.B))));
    check('registry and URLs are empty after close', Object.keys(r.reg.getState().sessions).length === 0 && r.urls.live.size === 0);
    off(); offB();
    // rename
    const r2 = rig();
    r2.docs.active = files.A;
    const o = r2.mgr.attach(files.A, 'split');
    await settle(r2);
    r2.mgr.setView(files.A, { zoomMode: 'custom', zoom: 3, flow: 'rtl' });
    await settle(r2);
    const oldUrl = S(r2, files.A)!.image!.url;
    const renamed = '/ws/Sub/Renamed.xaml';
    r2.docs.set(renamed, mk('A'));
    r2.mgr.images.flushRevokes();
    r2.mgr.rename(files.A, renamed);
    check('rename: old key is gone, new key has the state', !S(r2, files.A) && S(r2, renamed)!.zoom === 3 && S(r2, renamed)!.path === renamed);
    check('rename: the picture moved with the session (no leak)', S(r2, renamed)!.image?.url === oldUrl && r2.urls.live.size === 1);
    check('rename: old host slot closed', r2.host.closed.includes(hostSessionId(normalizeKey(files.A))));
    await settle(r2);
    check('rename: new session id re-rendered with the same view overrides', r2.host.renders.at(-1)?.sessionId === hostSessionId(normalizeKey(renamed)) && r2.host.renders.at(-1)?.flow === 'rtl');
    r2.mgr.prefs.flush(); await sleep(2);
    const saved = JSON.stringify([...r2.store.data.values()]);
    check('rename: preferences moved to the new key', /sub\/renamed\.xaml/i.test(saved) && !/"A\.xaml"/i.test(saved));
    r2.docs.eDisposed.fire(normalizeKey(files.A)); // doc disposal of the OLD key after rename must not kill the session
    check('rename: disposal of the old document keeps the renamed session', !!S(r2, renamed));
    o(); r2.mgr.dispose();
  }

  // ── 7. persistence (manager level) ───────────────────────────────────────────────────
  {
    const store = new KvStore();
    const r = rig(store);
    r.docs.active = files.A;
    const off = r.mgr.attach(files.A, 'split');
    await settle(r);
    r.mgr.setView(files.A, { zoomMode: '200', background: 'white', showBounds: true, sizeMode: 'custom', customW: 640, customH: 480, theme: 'dark', flow: 'rtl', culture: 'fa-IR', landscape: false });
    r.mgr.prefs.setLayout(files.A, { mode: 'design', orient: 'stacked', width: 500, height: 250 });
    r.mgr.prefs.flush(); await sleep(2);
    off(); r.mgr.dispose();
    const r2 = rig(store);
    r2.docs.active = files.A;
    const off2 = r2.mgr.attach(files.A, 'split');
    await settle(r2);
    const s = S(r2, files.A)!;
    eq('restored view settings (new manager, same store)', [s.zoomMode, s.background, s.showBounds, s.sizeMode, s.customW, s.theme, s.flow, s.culture, s.landscape], ['200', 'white', true, 'custom', 640, 'dark', 'rtl', 'fa-IR', false]);
    eq('restored layout', r2.mgr.prefs.getLayout(files.A), { mode: 'design', orient: 'stacked', width: 500, height: 250 });
    eq('restored settings are sent to the host', [r2.host.renders[0].flow, r2.host.renders[0].language, r2.host.renders[0].theme], ['rtl', 'fa-IR', 'dark']);
    check('another file keeps defaults', S(r2, files.A) !== undefined && r2.mgr.prefs.getView(files.B, defaultView()) === null);
    off2(); r2.mgr.dispose();
  }

  // ── 8. ViewPrefs: sanitize / migrate / LRU / relKey ─────────────────────────────────
  {
    const d = defaultView();
    eq('sanitize: garbage → defaults', sanitizeView('x', d), d);
    const s = sanitizeView({ zoom: 999, dpi: 'abc', background: 'purple', flow: 'rtl', culture: 'fa_IR!', extra: 1, showGrid: 'yes', sizeMode: 'custom', customW: 5 }, d);
    eq('sanitize: clamps, rejects bad enums, drops unknown', [s.zoom, s.dpi, s.background, s.flow, s.culture, s.showGrid, s.sizeMode, s.customW, 'extra' in s], [16, 100, 'checker', 'rtl', '', false, 'custom', 16, false]);
    eq('sanitizeLayout fills holes', sanitizeLayout({ mode: 'split', width: 5 }), { mode: 'split', orient: 'side', width: 280, height: 320 });
    eq('migrate: null → empty', migratePrefs(null), emptyPrefs());
    const v1 = migratePrefs({ 'a.xaml': { zoom: 2 }, 'b.xaml': 5, 'c.xaml': { zoom: 3 } });
    eq('migrate: v1 map becomes v2 entries (non-objects skipped)', [Object.keys(v1.entries), v1.v], [['a.xaml', 'c.xaml'], 2]);
    const v2 = migratePrefs({ v: 2, entries: { a: { t: 5, view: { zoom: 2 }, bogus: 1 }, b: null, c: { view: 'x' } } });
    eq('migrate: v2 keeps valid entries only', Object.keys(v2.entries), ['a', 'c']);
    const big = emptyPrefs();
    for (let i = 0; i < 230; i++) big.entries[`f${i}.xaml`] = { t: i, view: {} };
    pruneLru(big);
    check('LRU cap is 200 and drops the oldest', Object.keys(big.entries).length === MAX_ENTRIES && !big.entries['f0.xaml'] && !!big.entries['f229.xaml']);
    eq('relKey is workspace relative + normalised', [relKey('/ws/Views/Main.xaml', '/ws'), relKey('/other/x.xaml', '/ws'), relKey('/ws/a.xaml', undefined)], ['Views/Main.xaml', '/other/x.xaml', '/ws/a.xaml']);
    const store = new KvStore();
    const p = new ViewPrefs(store, 5);
    await p.load('/ws');
    for (let i = 0; i < 250; i++) p.setView(`/ws/f${i}.xaml`, defaultView());
    check('prefs: write is debounced into one pending timer', p.pending);
    p.flush(); await sleep(2);
    check('prefs: no timer after flush, ≤ 200 entries persisted', !p.pending && p.size === 200 && Object.keys((store.data.get([...store.data.keys()][0]) as { entries: object }).entries).length === 200);
    const other = new ViewPrefs(store, 5);
    await other.load('/elsewhere');
    check('prefs are workspace scoped', other.size === 0);
  }

  // ── NF-05: a render slower than the typing debounce is shown, with exactly one follow-up ───────────
  {
    const r = rig();
    r.docs.active = files.A;
    r.settings.refresh = 'onTypeDebounced';
    const off = r.mgr.attach(files.A, 'split');
    await settle(r);
    const n = r.host.renders.length;
    const count = S(r, files.A)!.renderCount;
    r.host.delay = 120;
    r.docs.edit(files.A, mk('k1'));
    await sleep(60); // k1 is in flight
    r.docs.edit(files.A, mk('k2'));
    await sleep(60);
    r.docs.edit(files.A, mk('k3'));
    await sleep(60); // k1 finished, the follow-up is in flight
    check('NF-05: the running render is shown while the user keeps typing', S(r, files.A)!.renderCount === count + 1, String(S(r, files.A)!.renderCount - count));
    check('NF-05: that picture is marked out of date', S(r, files.A)!.stale === true);
    check('NF-05: typing does not cancel on the host', r.host.cancelled.length === 0);
    await sleep(200); await settle(r);
    check('NF-05: exactly one follow-up, with the latest text', r.host.renders.length === n + 2 && /k3/.test(r.host.renders.at(-1)!.text ?? ''), String(r.host.renders.length - n));
    check('NF-05: the final picture is current', S(r, files.A)!.stale === false && S(r, files.A)!.status === 'ok');
    r.docs.edit(files.A, mk('k4'));
    await sleep(60);
    r.mgr.setView(files.A, { dpi: 150 });
    await sleep(5);
    check('NF-05: a view-setting change still cancels', r.host.cancelled.length === 1);
    await settle(r);
    off(); r.mgr.dispose();
  }
  // ── NF-05: positions of an older text are translated or dropped, never used as they are ──────────────
  {
    const r = rig();
    r.docs.active = files.A;
    const off = r.mgr.attach(files.A, 'split');
    await settle(r);
    const before = r.mgr.liveIndex(files.A)!.spans.get('b')!;
    r.docs.set(files.A, `<!-- new -->\n${mk('A')}`);
    const after = r.mgr.liveIndex(files.A)!.spans.get('b');
    eq('NF-05: span follows an insertion above it', [after?.startLine, after?.startCol, after?.endCol], [2, before.startCol, before.endCol]);
    await r.mgr.reveal(files.A, 'b', 'element');
    eq('NF-05: reveal uses the translated position', (r.docs.revealed.at(-1)!.r as { startLine: number }).startLine, 2);
    r.docs.set(files.A, '<Window/>');
    const n = r.docs.revealed.length;
    await r.mgr.reveal(files.A, 'b', 'element');
    check('NF-05: a span inside rewritten text is not used', r.docs.revealed.length === n && r.mgr.elementText(files.A, 'b') === null);
    off(); r.mgr.dispose();
  }

  // ── XP-14: an identical request is not rendered again ─────────────────────────────────
  {
    const r = rig();
    r.docs.active = files.A;
    const off = r.mgr.attach(files.A, 'split');
    await settle(r);
    const n = r.host.renders.length;
    r.docs.eSaved.fire(files.A); await settle(r);
    check('XP-14: saving without a change does not render', r.host.renders.length === n && S(r, files.A)!.status === 'ok' && !S(r, files.A)!.stale);
    r.mgr.refresh(files.A); await settle(r);
    check('XP-14: manual refresh always renders', r.host.renders.length === n + 1);
    r.host.crash(); await settle(r);
    check('XP-14: a host restart always renders', r.host.renders.length === n + 2);
    r.mgr.setView(files.A, { dpi: 150 }); await settle(r);
    check('XP-14: a view setting is part of the request', r.host.renders.length === n + 3);
    r.docs.set(APP, '<Application/>'); r.docs.eSaved.fire(APP); await settle(r);
    check('XP-14: a newer dependency renders', r.host.renders.length === n + 4);
    r.host.failWith = { kind: 'parse', message: 'bad', line: 1, col: 2 };
    r.docs.set(files.A, mk('broken')); r.docs.eSaved.fire(files.A); await settle(r);
    const marks = r.docs.markers.length;
    r.docs.eSaved.fire(files.A); await settle(r);
    check('XP-14: an unchanged broken file is not rendered again and keeps its error', r.host.renders.length === n + 5 && S(r, files.A)!.status === 'error' && S(r, files.A)!.error?.message === 'bad' && r.docs.markers.slice(marks).every((x) => !!x.m));
    r.host.failWith = { kind: 'internal', message: 'boom' };
    r.docs.set(files.A, mk('flaky')); r.docs.eSaved.fire(files.A); await settle(r);
    r.docs.eSaved.fire(files.A); await settle(r);
    check('XP-14: a failure that may not repeat is tried again', r.host.renders.length === n + 7);
    off(); r.mgr.dispose();
  }
  // ── XP-15: Manual mode renders only when asked ──────────────────────────────────────
  {
    const r = rig();
    r.docs.active = files.A;
    r.settings.refresh = 'manual';
    const a = r.mgr.attach(files.A, 'split');
    const b = r.mgr.attach(files.B, 'split');
    await settle(r);
    b();
    const n = r.host.renders.length;
    r.docs.set(APP, '<Application/>'); r.docs.eSaved.fire(APP); r.built(); r.host.crash(); await settle(r);
    check('XP-15: dependency save, build and restart do not render in Manual mode', r.host.renders.length === n);
    check('XP-15: the visible session is marked out of date', S(r, files.A)!.stale === true);
    const b2 = r.mgr.attach(files.B, 'split'); await settle(r);
    check('XP-15: showing a hidden stale session does not render either', r.host.renders.length === n && !!S(r, files.B)!.image && S(r, files.B)!.stale);
    r.mgr.refresh(files.A); await settle(r);
    check('XP-15: Refresh renders', r.host.renders.length === n + 1 && !S(r, files.A)!.stale);
    a(); b2(); r.mgr.dispose();
  }

  // ── NF-07: at most one hidden visual tree stays in the host ─────────────────────────────
  {
    const r = rig();
    const off: Record<string, () => void> = {};
    for (const n of ['A', 'B', 'C'] as const) { r.docs.active = files[n]; off[n] = r.mgr.attach(files[n], 'split'); await settle(r); }
    const id = (p: string): string => hostSessionId(normalizeKey(p));
    off.A();
    eq('NF-07: the first hidden tree may stay', r.host.closed, []);
    off.B(); off.C();
    eq('NF-07: older hidden trees are closed', r.host.closed, [id(files.A), id(files.B)]);
    const n = r.host.renders.length;
    r.docs.active = files.A;
    const again = r.mgr.attach(files.A, 'split');
    await settle(r);
    await r.mgr.clickAt(files.A, 20, 20, 'element'); // the fake host answers no hit test, like a closed session
    check('NF-07: clicking after resume works through the local hit test', r.host.renders.length === n && r.docs.revealed.length === 1 && S(r, files.A)!.selectedUid === 'b');
    again(); r.mgr.dispose();
  }

  // ── 9. dependency invalidation + crash restart ──────────────────────────────────────
  {
    const r = rig();
    r.docs.active = files.A;
    const a = r.mgr.attach(files.A, 'split');
    const c = r.mgr.attach(files.C, 'split');
    const b = r.mgr.attach(files.B, 'split');
    await settle(r);
    b(); // B hidden but has deps
    const n = r.host.renders.length;
    r.docs.set(APP, '<Application/>'); r.docs.eSaved.fire(APP); await settle(r);
    const after = r.host.renders.slice(n).map((x) => x.sessionId!.slice(-6));
    eq('saving App.xaml re-renders only the visible dependent (A)', after, ['A.xaml']);
    check('hidden dependent is marked dirty, not rendered', r.mgr.isDirty(files.B) && !after.includes('B.xaml'));
    check('independent session C untouched', !after.includes('C.xaml'));
    const n2 = r.host.renders.length;
    const b2 = r.mgr.attach(files.B, 'split'); await settle(r);
    check('dirty session re-renders when shown', r.host.renders.length === n2 + 1 && !r.mgr.isDirty(files.B));
    // crash
    b2();
    const n3 = r.host.renders.length;
    r.host.crash(); await settle(r);
    const re = r.host.renders.slice(n3).map((x) => x.sessionId!.slice(-6)).sort();
    eq('host restart re-renders visible sessions only', re, ['A.xaml', 'C.xaml']);
    check('hidden session waits (dirty) after the restart', r.mgr.isDirty(files.B));
    a(); c(); r.mgr.dispose();
  }

  // ── 10. errors, warnings, last good picture ────────────────────────────────────────
  {
    const r = rig();
    r.docs.active = files.A;
    r.host.warnOnly = true;
    const off = r.mgr.attach(files.A, 'split');
    await settle(r);
    check('warnings-only result is ok, no error', S(r, files.A)!.status === 'ok' && S(r, files.A)!.error === null && S(r, files.A)!.warnings.length === 1);
    eq('warning position is parsed for the link', warningPosition(S(r, files.A)!.warnings[0]), { line: 3, col: 5 });
    r.host.warnOnly = false;
    r.host.failWith = { kind: 'font', message: 'Cannot find font', exceptionType: 'System.IO.FileNotFoundException', detail: 'orig chain', line: 1, col: 9 };
    r.mgr.refresh(files.A, 'manual'); await settle(r);
    const s = S(r, files.A)!;
    check('error keeps kind + original exception text', s.status === 'error' && s.error?.kind === 'font' && s.error.detail === 'orig chain' && s.error.exceptionType === 'System.IO.FileNotFoundException');
    check('last good picture stays (dimmed by the canvas)', !!s.image);
    check('error is published as an editor marker', r.docs.markers.some((m) => m.m?.kind === 'font' && m.m.line === 1));
    r.host.failWith = null;
    r.mgr.refresh(files.A, 'manual'); await settle(r);
    check('a good render clears the error and the marker', S(r, files.A)!.error === null && r.docs.markers.at(-1)?.m === null);
    r.settings.enabled = false;
    r.mgr.refresh(files.A, 'manual');
    check('preview disabled in settings → offline notice, no render', S(r, files.A)!.status === 'offline' && /disabled/.test(S(r, files.A)!.notice ?? ''));
    off(); r.mgr.dispose();
  }

  // ── 11. image budget ──────────────────────────────────────────────────────────────
  {
    const urls = { created: 0, live: new Set<string>() };
    const changed: string[] = [];
    const b = new ImageBudget({ urlApi: { create: () => { const u = `u${++urls.created}`; urls.live.add(u); return u; }, revoke: (u) => void urls.live.delete(u) }, revokeDelayMs: 0, onChange: (k) => void changed.push(k) });
    const meta4k = { pixelWidth: 4096, pixelHeight: 4096, scale: 1, layoutWidth: 4096, layoutHeight: 4096, rootType: 'Window' };
    eq('decoded estimate = w×h×4', decodedBytes(meta4k), 4096 * 4096 * 4);
    const blob = new Blob([new Uint8Array(1000)]);
    b.setActive('k1');
    b.put('k1', blob, meta4k); b.put('k2', blob, meta4k); b.put('k3', blob, meta4k);
    const st = b.stats();
    check('4096² pictures: only one stays live under a 48 MB cap', st.liveCount === 1 && st.liveBytes === 64 * 1024 * 1024, JSON.stringify(st));
    check('the focused editor\'s picture is the one that stays live', b.get('k1') !== null && b.get('k2') === null && b.get('k3') === null);
    check('evictions were reported and every evicted URL revoked', changed.length === 2 && urls.live.size === 1);
    const small = { ...meta4k, pixelWidth: 800, pixelHeight: 600 };
    const b2 = new ImageBudget({ urlApi: { create: () => { const u = `v${++urls.created}`; urls.live.add(u); return u; }, revoke: (u) => void urls.live.delete(u) }, revokeDelayMs: 0 });
    for (let i = 0; i < 100; i++) b2.put(`s${i}`, blob, small);
    check('100 small pictures fit the cap (≈ 183 MB would not → ≤ 48 MB live)', b2.stats().liveBytes <= 48 * 1024 * 1024, String(b2.stats().liveBytes));
    for (let i = 0; i < 100; i++) b2.drop(`s${i}`);
    check('dropping everything leaves no URL behind', b2.stats().liveCount === 0 && [...urls.live].every((u) => !u.startsWith('v')));
    const b3 = new ImageBudget({ urlApi: { create: () => 'x', revoke: () => undefined }, coldCapBytes: 2500, revokeDelayMs: 0 });
    for (let i = 0; i < 5; i++) { b3.put(`c${i}`, blob, small); b3.setVisible(`c${i}`, false); }
    check('cold cap evicts the least recently used encoded blobs', b3.stats().coldCount === 2 && !b3.has('c0') && b3.has('c4'));
    const b4 = new ImageBudget({ urlApi: { create: () => 'y', revoke: () => undefined }, revokeDelayMs: 50 });
    b4.put('z', blob, small); b4.put('z', blob, small);
    check('replace revokes later (no flicker) and the timer is tracked', b4.hasTimer() && b4.stats().pendingRevokes === 1);
    b4.flushRevokes();
    check('flushRevokes leaves no timer', !b4.hasTimer() && b4.stats().pendingRevokes === 0);
  }

  // ── 11b. manager + synthetic 4096×4096 pictures ───────────────────────────────────────
  {
    const r = rig();
    r.docs.active = files.A;
    r.host.big.add('a.xaml'); r.host.big.add('b.xaml'); r.host.big.add('c.xaml');
    const offs = [files.A, files.B, files.C].map((f) => r.mgr.attach(f, 'split'));
    await settle(r);
    const st = r.mgr.images.stats();
    console.log(`  4096² x3 visible: live ${st.liveCount} (${(st.liveBytes / 1048576).toFixed(0)} MB decoded est.), cold ${st.coldCount}, URLs ${r.urls.live.size}`);
    check('three visible 4096² sessions: one live picture (cap 48 MB), the focused one', st.liveCount === 1 && !!S(r, files.A)!.image && !S(r, files.B)!.image && !S(r, files.C)!.image);
    check('evicted visible sessions explain why the picture is gone', /memory cap/.test(S(r, files.B)!.notice ?? '') && S(r, files.B)!.status === 'ok');
    check('only one object URL is alive', r.urls.live.size === 1 || (r.mgr.images.flushRevokes(), r.urls.live.size === 1));
    offs.forEach((o) => o());
    check('hiding everything leaves zero live URLs', r.urls.live.size === 0 && r.mgr.images.stats().liveCount === 0);
    r.mgr.dispose();
  }

  // ── 12. leak test: 100 open/close cycles ───────────────────────────────────────────
  {
    const r = rig();
    r.docs.active = files.A;
    r.host.delay = 1;
    await sleep(60);
    const timers0 = liveTimers.size; const urls0 = r.urls.live.size; const listeners0 = r.docs.listeners();
    for (let i = 0; i < 100; i++) {
      const p = i % 2 ? files.A : files.B;
      const off = r.mgr.attach(p, i % 3 ? 'split' : 'tool');
      if (i % 10 === 0) await settle(r);
      off();
      if (i % 4 === 0) r.mgr.closeSession(p);
    }
    await settle(r);
    for (const p of [files.A, files.B]) r.mgr.closeSession(p);
    r.mgr.images.flushRevokes();
    await sleep(50);
    console.log(`  leak counts before/after 100 cycles: timers ${timers0}→${liveTimers.size}, object URLs ${urls0}→${r.urls.live.size}, doc listeners ${listeners0}→${r.docs.listeners()}`);
    check('no leaked object URLs after 100 open/close cycles', r.urls.live.size === urls0, String(r.urls.live.size));
    check('no leaked doc listeners after 100 cycles', r.docs.listeners() === listeners0 && r.mgr.resources().listeners === 0);
    check('no leaked timers after 100 cycles', liveTimers.size <= timers0 + 0, `${liveTimers.size} vs ${timers0}`);
    eq('manager holds nothing', r.mgr.resources(), { sessions: 0, timers: 0, listeners: 0, views: 0 });
    check('host was released (visible=false)', r.host.visibleCalls.at(-1) === false);
    check('registry empty', Object.keys(r.reg.getState().sessions).length === 0 && sessionsSummary(r.reg.getState()) === 'none');
  }

  // ── 13. scheduler (pure) ───────────────────────────────────────────────────────────
  {
    const order: string[] = [];
    const cancels: string[] = [];
    const sched = new RenderScheduler(async (k, _p: Priority, t) => { order.push(k); await sleep(4); if (t.cancelled) order.push(`${k}!`); }, (k) => void cancels.push(k), 2);
    sched.request('bg1', 'background'); // starts immediately
    sched.request('bg2', 'background');
    sched.request('bg3', 'background');
    sched.request('a1', 'active');
    sched.request('a2', 'active');
    sched.request('a3', 'active');
    sched.request('a4', 'active');
    await sched.idle();
    eq('active before background, FIFO inside a class', order.slice(0, 3), ['bg1', 'a1', 'a2']);
    check('aging serves a waiting background after 2 active picks (no starvation)', order.indexOf('bg2') === 3, order.join(','));
    check('every request was served', ['bg1', 'bg2', 'bg3', 'a1', 'a2', 'a3', 'a4'].every((k) => order.includes(k)));
    const o2: string[] = [];
    const s2 = new RenderScheduler(async (k) => { o2.push(k); await sleep(6); });
    s2.request('x', 'background'); s2.request('y', 'background'); s2.request('y', 'active'); s2.request('z', 'active');
    await s2.idle();
    eq('re-requesting a queued session upgrades it but keeps its place', o2, ['x', 'y', 'z']);
    const o3: string[] = [];
    const s3 = new RenderScheduler(async (k, _p, t) => { o3.push(k + (t.cancelled ? '' : '')); await sleep(8); if (t.cancelled) o3.push('dropped'); }, (k) => void cancels.push(`c:${k}`));
    s3.request('x', 'active'); await sleep(1); s3.request('x', 'active'); s3.request('x', 'active');
    await s3.idle();
    eq('request during flight: cancel once, replay once', [o3.filter((s) => s === 'x').length, o3.includes('dropped'), cancels.filter((c) => c === 'c:x').length >= 1], [2, true, true]);
    s3.request('p', 'active'); s3.request('q', 'background'); s3.cancel('q');
    await s3.idle();
    check('cancel removes a queued session', !o3.includes('q'));
  }

  // ── 14. isolate + breadcrumb + math ────────────────────────────────────────────────
  {
    const doc = `<Window xmlns="http://schemas.microsoft.com/winfx/2006/xaml/presentation"
        xmlns:x="http://schemas.microsoft.com/winfx/2006/xaml"
        xmlns:d="http://schemas.microsoft.com/expression/blend/2008"
        xmlns:mc="http://schemas.openxmlformats.org/markup-compatibility/2006"
        mc:Ignorable="d" x:Class="App.Main">
  <Grid>
    <StackPanel x:Name="sp" d:DesignWidth="100">
      <Button x:Name="Save" Content="Save"/>
    </StackPanel>
  </Grid>
</Window>`;
    const off = doc.indexOf('<Button') + 3;
    const p = planIsolate(doc, off);
    check('isolate: button subtree planned', p.ok && p.element.type === 'Button');
    if (p.ok) {
      check('isolate: inherited default + x + d + mc namespaces copied', ['xmlns="http://schemas.microsoft.com/winfx/2006/xaml/presentation"', 'xmlns:x=', 'xmlns:d=', 'xmlns:mc='].every((n) => p.text.includes(n)));
      check('isolate: mc:Ignorable inherited so d: attributes stay ignorable', /mc:Ignorable="d"/.test(p.text));
      eq('isolate: line of the element is unchanged (newline padding)', p.text.split('\n').findIndex((l) => l.includes('<Button')), doc.slice(0, off).split('\n').length - 1);
      eq('isolate: column of the element is unchanged (space padding)', p.text.split('\n')[p.element.startLine - 1].indexOf('<Button'), p.element.startCol - 1);
      check('isolate: nothing after the element survives', !p.text.includes('</Grid>') && !p.text.includes('</Window>'));
      check('isolate: result is parseable XAML with Button as root', parseXaml(p.text, 0).root?.name.local === 'Button');
      check('isolate: shift describes the inserted xmlns text', !!p.shift && p.shift.len > 50 && p.shift.line === p.element.startLine);
      eq('unshift: columns before the insert point stay', unshiftPos(p.shift!.line, 3, p.shift), { line: p.shift!.line, col: 3 });
      eq('unshift: columns after the insert shift back', unshiftPos(p.shift!.line, p.shift!.col + p.shift!.len + 5, p.shift), { line: p.shift!.line, col: p.shift!.col + 5 });
      eq('unshift: other lines untouched', unshiftPos(p.shift!.line + 1, 40, p.shift), { line: p.shift!.line + 1, col: 40 });
      const sp = unshiftSpan({ uid: 'u', startLine: p.shift!.line, startCol: p.shift!.col + p.shift!.len + 2, endLine: p.shift!.line, endCol: p.shift!.col + p.shift!.len + 9, tagEndLine: p.shift!.line, tagEndCol: p.shift!.col + p.shift!.len + 8 }, p.shift);
      eq('unshiftSpan maps start/end/tagEnd', [sp.startCol, sp.endCol, sp.tagEndCol], [p.shift!.col + 2, p.shift!.col + 9, p.shift!.col + 8]);
      eq('unshiftError maps the error position', unshiftError({ kind: 'xml', message: 'm', line: p.shift!.line, col: p.shift!.col + p.shift!.len + 1 }, p.shift).col, p.shift!.col + 1);
    }
    const sp = planIsolate(doc, doc.indexOf('<StackPanel') + 3);
    check('isolate: own xmlns wins, x:Class never copied, d: attribute kept', sp.ok && !/x:Class/.test(sp.text) && /d:DesignWidth="100"/.test(sp.text));
    const propDoc = `<Window xmlns="http://schemas.microsoft.com/winfx/2006/xaml/presentation"><Grid><Grid.RowDefinitions><RowDefinition/></Grid.RowDefinitions></Grid></Window>`;
    const prop = planIsolate(propDoc, propDoc.indexOf('<Grid.RowDefinitions') + 3);
    check('isolate: a property element isolates its owner', prop.ok && prop.element.type === 'Grid');
    eq('isolate: the document root cannot be isolated', planIsolate(doc, 5), { ok: false, reason: 'root' });
    const clsDoc = `<Window xmlns="http://schemas.microsoft.com/winfx/2006/xaml/presentation" xmlns:x="http://schemas.microsoft.com/winfx/2006/xaml"><UserControl x:Class="A.B" x:Name="n"/></Window>`;
    const cls = planIsolate(clsDoc, clsDoc.indexOf('<UserControl') + 3);
    check('isolate: x:Class blanked with spaces (columns stay), x:Name kept', cls.ok && !/x:Class/.test(cls.text) && /x:Name="n"/.test(cls.text));

    const ix = buildIndex([{ uid: 'r', type: 'Window', x: 0, y: 0, w: 100, h: 100 }, { uid: 'g', type: 'Grid', x: 0, y: 0, w: 90, h: 90, parentUid: 'r' }, { uid: 'b', type: 'Button', name: 'Save', x: 1, y: 1, w: 20, h: 20, parentUid: 'g' }], []);
    eq('breadcrumb: root first, Name appended', breadcrumbOf(ix.byUid, 'b').map((c) => c.label), ['Window', 'Grid', 'Button#Save']);
    eq('breadcrumb: unknown / null', [breadcrumbOf(ix.byUid, 'zz'), breadcrumbOf(undefined, 'b'), breadcrumbOf(ix.byUid, null)], [[], [], []]);
    const loop = buildIndex([{ uid: 'a', type: 'A', x: 0, y: 0, w: 1, h: 1, parentUid: 'b' }, { uid: 'b', type: 'B', x: 0, y: 0, w: 1, h: 1, parentUid: 'a' }], []);
    check('breadcrumb: parent cycle terminates', breadcrumbOf(loop.byUid, 'a').length === 2);
    const long = Array.from({ length: 10 }, (_, i) => ({ uid: `u${i}`, label: `L${i}`, type: 'T' }));
    eq('collapseCrumbs keeps first + tail with an ellipsis', collapseCrumbs(long, 5).map((c) => c.label), ['L0', '…', 'L7', 'L8', 'L9']);
    eq('nextInChain cycles and wraps', [nextInChain(['a', 'b', 'c'], null), nextInChain(['a', 'b', 'c'], 'a'), nextInChain(['a', 'b', 'c'], 'c'), nextInChain(['a', 'b', 'c'], 'a', true)], ['a', 'b', 'a', 'c']);
    eq('uidAtPoint chain is innermost first (for Tab cycling)', uidAtPoint([...ix.byUid.values()], 5, 5).chain, ['b', 'g', 'r']);
    check('fitZoom never upscales', fitZoom(1000, 1000, 100, 100) === 1 && fitZoom(500, 500, 1000, 1000) < 0.5);
    const z = zoomToRect({ x: 100, y: 50, w: 200, h: 100 }, 1, { w: 800, h: 600 });
    eq('zoomToRect fills 80 % of the stage and centres the element', [Math.round(z.zoom * 100) / 100, Math.round(z.panX + (100 + 100) * z.zoom), Math.round(z.panY + (50 + 50) * z.zoom)], [3.2, 400, 300]);
    check('stepZoom clamps', stepZoom(16, 1) === 16 && stepZoom(0.05, -1) === 0.05);
  }

  // ── 15. isolate through the manager ──────────────────────────────────────────────────
  {
    const r = rig();
    r.docs.active = files.A;
    r.docs.set(files.A, `<Window xmlns="http://schemas.microsoft.com/winfx/2006/xaml/presentation">\n  <Grid>\n    <Button x:Name="b"/>\n  </Grid>\n</Window>`);
    const off = r.mgr.attach(files.A, 'split');
    await settle(r);
    r.mgr.isolate(files.A, { line: 3, col: 5, label: 'Button#b' });
    await settle(r);
    const last = r.host.renders.at(-1)!;
    check('manager sends only the isolated element, namespaces preserved', /^\n\n {4}<Button xmlns="http:\/\/schemas\.microsoft\.com\/winfx\/2006\/xaml\/presentation"/.test(last.text ?? '') && !/<Grid>/.test(last.text ?? ''), JSON.stringify(last.text));
    check('isolated session shows the note and the label', S(r, files.A)!.isolateLabel === 'Button#b' && /Isolated: Button/.test(S(r, files.A)!.notice ?? ''));
    r.mgr.isolate(files.A, null);
    await settle(r);
    check('leaving isolation renders the whole document again', /<Grid>/.test(r.host.renders.at(-1)!.text ?? '') && S(r, files.A)!.isolateLabel === null);
    off(); r.mgr.dispose();
  }

  console.log(`\n${total - fail}/${total} assertions passed`);
  console.log(fail ? `${fail} FAILED` : 'ALL PASSED');
  process.exit(fail ? 1 : 0);
}

void main();
