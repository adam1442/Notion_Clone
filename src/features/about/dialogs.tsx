import { useEffect, useMemo, useState } from 'react';
import { listActions } from '@/actions/registry';
import { bindingsOf } from '@/actions/keymap/keymap';
import { formatKeybinding } from '@/actions/keys';
import { APP_NAME } from '@/app/brand';
import { BUILD_INFO } from '@/app/buildInfo';
import { BUILD_STAMP } from '@/app/buildStamp';
import { APP_VERSION } from '@/app/version';
import { useSetting } from '@/features/settings/api';
import { Dialog } from '@/ui/Dialog';
import { Input } from '@/ui/Input';
import { showDialog } from '@/features/project/dialogs';
import { startupRows, STARTUP_BUDGETS } from '@/features/resources/perf';

function AboutDialog({ close }: { close(): void }) {
  const channel = useSetting<string>('updates.channel');
  const [profiler, setProfiler] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    void import('@/features/profiler/host/version').then((m) => m.installedHostVersion()).then((v) => { if (live) setProfiler(v); });
    return () => { live = false; };
  }, []);
  return (
    <Dialog open title={`About ${APP_NAME}`} width={560} onClose={close} buttons={[{ id: 'ok', label: 'Close', primary: true, onClick: close }]}>
      <div style={{ display: 'grid', gap: 6 }}>
        <div style={{ fontSize: 18, fontWeight: 600 }}>{APP_NAME}</div>
        <div className="st-note">Version {APP_VERSION} · built {BUILD_INFO.buildDate} · update channel: {channel}</div>
        <div className="st-note">Build: {BUILD_STAMP.branch} @ {BUILD_STAMP.commit}</div>
        {profiler && <div className="st-note">Profiler component (ProfilerHost) {profiler}</div>}
        <div>A lightweight C# / .NET editor with Persian and RTL support, built for modest hardware.</div>
        <div className="st-title" style={{ marginTop: 8 }}>Open-source components</div>
        <div className="st-list" style={{ maxHeight: 220 }}>
          <table className="st-table">
            <thead><tr><th>Package</th><th>Version</th><th>License</th></tr></thead>
            <tbody>{BUILD_INFO.credits.map((c) => <tr key={c.name}><td>{c.name}</td><td>{c.version}</td><td>{c.license}</td></tr>)}</tbody>
          </table>
        </div>
        <div className="st-note">Fonts: JetBrains Mono (OFL-1.1), Vazirmatn (OFL-1.1), Inter (OFL-1.1).</div>
      </div>
    </Dialog>
  );
}

function ShortcutsDialog({ close }: { close(): void }) {
  const [q, setQ] = useState('');
  const groups = useMemo(() => {
    const m = new Map<string, { title: string; keys: string }[]>();
    for (const a of listActions()) {
      const b = bindingsOf(a.id);
      if (!a.title || b.length === 0) continue;
      m.set(a.category, [...(m.get(a.category) ?? []), { title: a.title, keys: b.map(formatKeybinding).join('   ') }]);
    }
    return Array.from(m.entries()).sort((x, y) => x[0].localeCompare(y[0]));
  }, []);
  const t = q.trim().toLowerCase();
  return (
    <Dialog open title="Keyboard Shortcuts" width={760} onClose={close} buttons={[{ id: 'ok', label: 'Close', primary: true, onClick: close }]}>
      <Input autoFocus type="search" aria-label="Filter shortcuts" placeholder="Filter" value={q} onChange={(e) => setQ(e.target.value)} />
      <div className="st-list" style={{ marginTop: 8, height: 420, padding: 8, columnCount: 2, columnGap: 24 }}>
        {groups.map(([cat, items]) => {
          const shown = items.filter((i) => !t || `${i.title} ${i.keys} ${cat}`.toLowerCase().includes(t));
          return shown.length === 0 ? null : (
            <section key={cat} style={{ breakInside: 'avoid', marginBottom: 12 }}>
              <h3 className="st-section-title">{cat}</h3>
              {shown.map((i) => <div key={i.title + i.keys} style={{ display: 'flex', justifyContent: 'space-between', gap: 8, fontSize: 12, padding: '1px 0' }}><span>{i.title}</span><span className="st-unit">{i.keys}</span></div>)}
            </section>
          );
        })}
      </div>
    </Dialog>
  );
}

function StartupProfilerDialog({ close }: { close(): void }) {
  const rows = startupRows();
  return (
    <Dialog open title="Startup Profiler" width={560} onClose={close} buttons={[{ id: 'ok', label: 'Close', primary: true, onClick: close }]}>
      <table className="st-table">
        <thead><tr><th>Mark</th><th align="right">At (ms)</th><th align="right">Δ (ms)</th><th>Budget</th></tr></thead>
        <tbody>
          {rows.map((r) => {
            const b = STARTUP_BUDGETS[r.name];
            return <tr key={r.name + r.at}><td>{r.name}</td><td align="right">{r.at.toFixed(0)}</td><td align="right">{r.delta.toFixed(0)}</td><td>{b ? (r.at <= b ? `✓ ≤ ${b}` : `✗ > ${b}`) : ''}</td></tr>;
          })}
        </tbody>
      </table>
      <div className="st-note" style={{ marginTop: 8 }}>Budgets are for a dev machine: first paint 300 ms, interactive shell 800 ms, editor ready 1.5 s. Times are since navigation start.</div>
    </Dialog>
  );
}

export const showAbout = (): void => void showDialog<void>((close) => <AboutDialog close={close} />);
export const showShortcuts = (): void => void showDialog<void>((close) => <ShortcutsDialog close={close} />);
export const showStartupProfiler = (): void => void showDialog<void>((close) => <StartupProfilerDialog close={close} />);
