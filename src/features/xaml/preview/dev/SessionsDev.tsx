import { useEffect, useMemo, useState } from 'react';
import { normalizeKey } from '@/platform/path';
import { previewHost } from '../hostClient';
import { SessionManager, type DocSource, type ManagerEnv, type MarkerSpec } from '../manager';
import { PreviewSplit } from '../PreviewSplit';
import { PreviewView } from '../PreviewView';
import { sharedPrefs } from '../prefsShared';
import { overrideSessionManager } from '../runtime';
import { sessionsSummary, usePreviewSessions } from '../sessions';
import { useSplitPreview } from '../split';
import '../preview.css';

/**
 * Dev route `#/dev/xaml-preview` — the REAL preview components (split pane per tab, Code|Split|Design switch, toolbar, breadcrumb, canvas,
 * pin-able tool window) driven by a SessionManager with in-memory documents and the demo (canvas) renderer, so the per-tab independence can
 * be clicked through without Windows. Try: open both tabs in Split, zoom one, select an element, switch tabs, close/rename, watch the counters.
 */
const A = '/dev/Main.xaml';
const B = '/dev/Settings.xaml';
const NS = 'xmlns="http://schemas.microsoft.com/winfx/2006/xaml/presentation" xmlns:x="http://schemas.microsoft.com/winfx/2006/xaml"';
const INITIAL: Record<string, string> = {
  [A]: `<Window ${NS} Width="520" Height="300" Title="Main">\n  <StackPanel Margin="16">\n    <TextBlock Text="Main window" FontSize="22"/>\n    <Button x:Name="Save" Content="Save" Width="120"/>\n  </StackPanel>\n</Window>`,
  [B]: `<UserControl ${NS} Width="420" Height="240">\n  <Grid Background="#FF2D2D30">\n    <TextBlock Text="Settings" Foreground="White" FontSize="28" Margin="20"/>\n    <CheckBox Content="Dark mode" Margin="20,70,0,0"/>\n  </Grid>\n</UserControl>`,
};

class MemoryDocs implements DocSource {
  texts = new Map<string, string>(Object.entries(INITIAL));
  versions = new Map<string, number>();
  active: string | null = A;
  private subs = { active: new Set<() => void>(), content: new Set<(p: string) => void>(), saved: new Set<(p: string) => void>(), disposed: new Set<(p: string) => void>() };
  private on<T>(set: Set<T>, cb: T): () => void { set.add(cb); return () => void set.delete(cb); }
  getText = (p: string): string | undefined => this.texts.get(p);
  version = (p: string): number | undefined => this.versions.get(p) ?? 0;
  isLarge = (): boolean => false;
  activePath = (): string | null => this.active;
  onActive = (cb: () => void): (() => void) => this.on(this.subs.active, cb);
  onContent = (cb: (p: string) => void): (() => void) => this.on(this.subs.content, cb);
  onSaved = (cb: (p: string) => void): (() => void) => this.on(this.subs.saved, cb);
  onDisposed = (cb: (p: string) => void): (() => void) => this.on(this.subs.disposed, cb);
  onStructureHover = (): (() => void) => () => undefined;
  watchCaret = (): (() => void) => () => undefined;
  reveal = async (path: string, r: unknown): Promise<void> => { revealLog.unshift(`${path.split('/').pop()} ← ${JSON.stringify(r)}`); revealLog.length = Math.min(revealLog.length, 4); bump(); };
  publishMarkers = (path: string, m: MarkerSpec | null): void => { if (m) revealLog.unshift(`marker ${path.split('/').pop()}: ${m.message}`); };
  edit(p: string, text: string): void { this.texts.set(p, text); this.versions.set(p, (this.versions.get(p) ?? 0) + 1); this.subs.content.forEach((c) => c(p)); }
  save(p: string): void { this.subs.saved.forEach((c) => c(p)); }
  activate(p: string): void { this.active = p; this.subs.active.forEach((c) => c()); }
  dispose(p: string): void { this.subs.disposed.forEach((c) => c(p)); }
}
const revealLog: string[] = [];
let bump: () => void = () => undefined;

function Tab({ path, docs, manager }: { path: string; docs: MemoryDocs; manager: SessionManager }) {
  const [text, setText] = useState(docs.texts.get(path) ?? '');
  return (
    <div style={{ position: 'relative', flex: 1, minHeight: 0, border: '1px solid var(--border)' }}>
      <textarea className="kk-monaco" value={text} spellCheck={false} onChange={(e) => { setText(e.target.value); docs.edit(path, e.target.value); }} style={{ fontFamily: 'monospace', fontSize: 12, resize: 'none', background: 'var(--bg-editor)', color: 'var(--text)', border: 0, padding: 8 }} />
      <PreviewSplit path={path} />
      <button className="btn" style={{ position: 'absolute', left: 8, bottom: 8, zIndex: 5 }} onClick={() => docs.save(path)}>Save (Ctrl+S)</button>
      <button className="btn" style={{ position: 'absolute', left: 120, bottom: 8, zIndex: 5 }} onClick={() => { manager.closeSession(path); }}>Close session</button>
    </div>
  );
}

export default function SessionsDev() {
  const docs = useMemo(() => new MemoryDocs(), []);
  const manager = useMemo(() => {
    const env: ManagerEnv = {
      docs, host: previewHost, store: null, prefs: sharedPrefs, workspaceRoot: () => '/dev', now: () => Date.now(), depKey: normalizeKey,
      build: async (path, text, view) => ({ req: { xamlText: text, xamlPath: path, width: view.width, height: view.height, dpi: view.dpi, background: view.background }, deps: new Set<string>(), needsBuild: false, notes: [] }),
      settings: () => ({ enabled: true, refresh: 'onTypeDebounced', debounceMs: 500, powerSave: false, defaults: { presetW: 1280, presetH: 720, dpi: 100, background: 'checker', showHover: true }, liveCapMb: 48 }),
      readBytes: async () => new Uint8Array(),
      urlApi: { create: (b) => URL.createObjectURL(b), revoke: (u) => URL.revokeObjectURL(u) },
    };
    return new SessionManager(env);
  }, [docs]);
  const [active, setActive] = useState(A);
  const [pinned, setPinned] = useState<string | null>(null);
  const [tick, setTick] = useState(0);
  const summary = usePreviewSessions((r) => sessionsSummary(r));
  const layouts = useSplitPreview((s) => JSON.stringify(Object.fromEntries(Object.entries(s.byKey).map(([k, v]) => [k.split('/').pop(), `${v.mode}/${v.orient}`]))));
  useEffect(() => { bump = () => setTick((t) => t + 1); overrideSessionManager(manager); return () => overrideSessionManager(null); }, [manager]);
  const res = manager.resources();
  const st = manager.images.stats();
  const toolPath = pinned ?? active;
  void tick;
  return (
    <div style={{ display: 'flex', height: '100vh', background: 'var(--bg-canvas)', color: 'var(--text)', fontSize: 12 }}>
      <div style={{ flex: 1, display: 'flex', flexDirection: 'column', minWidth: 0 }}>
        <div style={{ display: 'flex', gap: 6, padding: 6, alignItems: 'center', borderBottom: '1px solid var(--border)' }}>
          {[A, B].map((p) => <button key={p} className="btn" style={{ fontWeight: active === p ? 700 : 400 }} onClick={() => { setActive(p); docs.activate(p); }}>{p.split('/').pop()}</button>)}
          <span style={{ flex: 1 }} />
          <span>sessions: {summary} · views {res.views} · timers {res.timers} · listeners {res.listeners} · live pics {st.liveCount} · cold {st.coldCount} · layouts {layouts}</span>
        </div>
        {/* both tabs stay mounted: a hidden tab keeps its layout but its preview detaches (suspends) because only the active tab renders its pane */}
        <div style={{ display: 'flex', flex: 1, minHeight: 0 }}>{active === A ? <Tab key={A} path={A} docs={docs} manager={manager} /> : <Tab key={B} path={B} docs={docs} manager={manager} />}</div>
        <div style={{ padding: 6, borderTop: '1px solid var(--border)', color: 'var(--text-2)' }}>reveal/marker log: {revealLog.join(' | ') || '—'}</div>
      </div>
      <div style={{ width: 420, borderLeft: '1px solid var(--border)', display: 'flex', flexDirection: 'column' }}>
        <div className="xp-pin">
          <span>Tool window — {pinned ? 'pinned' : 'follows the active tab'}</span><span style={{ flex: 1 }} />
          <button className="btn" onClick={() => setPinned(pinned ? null : active)}>{pinned ? 'Unpin' : 'Pin'}</button>
        </div>
        <div style={{ flex: 1, minHeight: 0 }}><PreviewView path={toolPath} role="tool" /></div>
      </div>
    </div>
  );
}
