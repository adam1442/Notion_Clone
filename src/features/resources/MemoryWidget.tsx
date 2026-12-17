import { useEffect, useState } from 'react';
import { StatusText } from '@/shell/StatusBar';
import { Popup } from '@/ui/Popup';
import { Button } from '@/ui/Button';
import { useSetting } from '@/features/settings/api';
import { HISTORY, resourceMonitor, useResources, type Sample } from './monitor';
import { closeIdleTabs, collapseToolWindows, freeMemory, restartLanguageServer } from './resourceActions';
import { setPowerSave, usePowerSaveOn } from './powerSave';

const MB = 1048576;
const mb = (b: number): string => `${Math.round(b / MB)} MB`;

function Sparkline({ samples }: { samples: Sample[] }) {
  if (samples.length < 2) return <div className="mem-spark mem-empty">collecting…</div>;
  const vals = samples.map((s) => s.app + s.childTotal);
  const max = Math.max(...vals, 1);
  const min = Math.min(...vals);
  const span = Math.max(max - min, max * 0.05);
  const pts = vals.map((v, i) => `${((i / (HISTORY - 1)) * 220).toFixed(1)},${(38 - ((v - min) / span) * 34).toFixed(1)}`).join(' ');
  return (
    <svg className="mem-spark" viewBox="0 0 220 40" role="img" aria-label="Memory history">
      <polyline points={pts} fill="none" stroke="var(--accent)" strokeWidth="1.5" />
    </svg>
  );
}

/** Status bar memory indicator (“412 MB”, colored by thresholds) + Rider-style popup. */
export function MemoryWidget() {
  const latest = useResources((s) => s.latest);
  const show = useSetting<boolean>('memory.showIndicator');
  const warn = useSetting<number>('memory.warnMb');
  const crit = useSetting<number>('memory.criticalMb');
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const [busy, setBusy] = useState(false);
  const open = anchor !== null;
  useEffect(() => (open ? resourceMonitor.retain('memory-popup') : undefined), [open]);
  if (!show) return null;
  const total = latest ? latest.app + latest.childTotal : 0;
  const color = total / MB > crit ? 'var(--error)' : total / MB > warn ? 'var(--warn)' : undefined;
  return (
    <>
      <StatusText tooltip="Memory usage (click for details)" onClick={(e) => setAnchor(anchor ? null : e.currentTarget)}>
        <span style={{ color }}>{total > 0 ? mb(total) : '— MB'}</span>
      </StatusText>
      <Popup open={open} anchor={anchor} onClose={() => setAnchor(null)} placement="top-start" className="mem-popup">
        <div className="mem-body" role="dialog" aria-label="Memory indicator">
          <div className="mem-title">Memory</div>
          <table className="st-table">
            <tbody>
              <tr><td>IDE (webview + host)</td><td align="right">{latest ? mb(latest.app) : '—'}</td></tr>
              {latest && Object.entries(latest.children).map(([pid, b]) => <tr key={pid}><td>{latest.labels[pid] ?? `Process ${pid}`}</td><td align="right">{mb(b)}</td></tr>)}
              <tr><td><b>Total</b></td><td align="right"><b>{mb(total)}</b></td></tr>
            </tbody>
          </table>
          <Sparkline samples={useResources.getState().samples} />
          <div className="mem-actions">
            <Button variant="primary" disabled={busy} onClick={() => { setBusy(true); void freeMemory().finally(() => setBusy(false)); }}>{busy ? 'Freeing…' : 'Free Memory'}</Button>
            <Button onClick={() => void restartLanguageServer()}>Restart Language Server</Button>
            <Button onClick={() => closeIdleTabs()}>Close Idle Tabs</Button>
            <Button onClick={() => { collapseToolWindows(); setAnchor(null); }}>Collapse Tool Windows</Button>
          </div>
        </div>
      </Popup>
    </>
  );
}

export function PowerSaveWidget() {
  const on = usePowerSaveOn();
  if (!on) return null;
  return <StatusText tooltip="Power Save Mode is on — click to turn off" onClick={() => setPowerSave(false)}>🔋 Power Save</StatusText>;
}
