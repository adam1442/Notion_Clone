import { useEffect, useState } from 'react';
import { create } from 'zustand';
import { Dialog } from '@/ui/Dialog';
import { showMenuBelow } from '@/ui/contextMenu';
import type { RenameItem, RenamePlan } from '../providers/references';
import { useWpfStats } from './stats';

interface PreviewState {
  open: { plan: RenamePlan; resolve(items: RenameItem[] | null): void } | null;
}
const usePreview = create<PreviewState>(() => ({ open: null }));

/** Shows the rename preview (files / occurrences with checkboxes); resolves with the accepted items or null. */
export function showRenamePreview(plan: RenamePlan): Promise<RenameItem[] | null> {
  return new Promise((resolve) => usePreview.setState({ open: { plan, resolve } }));
}

const KIND_LABEL: Record<RenameItem['kind'], string> = { xaml: 'XAML', 'cs-decl': 'C# declaration', 'cs-identifier': 'C# identifier', 'cs-string': 'C# string literal' };

function PreviewDialog() {
  const open = usePreview((s) => s.open);
  const [checked, setChecked] = useState<boolean[]>([]);
  useEffect(() => {
    setChecked(open ? open.plan.items.map((i) => i.checked) : []);
  }, [open]);
  if (!open) return null;
  const { plan, resolve } = open;
  const close = (accepted: RenameItem[] | null): void => {
    usePreview.setState({ open: null });
    resolve(accepted);
  };
  const byFile = new Map<string, number[]>();
  plan.items.forEach((it, i) => byFile.set(it.path, [...(byFile.get(it.path) ?? []), i]));
  const count = checked.filter(Boolean).length;
  return (
    <Dialog
      open
      title={plan.title}
      width={720}
      onClose={() => close(null)}
      buttons={[
        { id: 'cancel', label: 'Cancel', onClick: () => close(null) },
        { id: 'ok', label: `Refactor (${count})`, primary: true, disabled: count === 0, onClick: () => close(plan.items.filter((_, i) => checked[i])) },
      ]}
    >
      <div style={{ maxHeight: 360, overflow: 'auto', fontSize: 12 }} role="tree" aria-label="Rename preview">
        {plan.items.length === 0 && <div style={{ opacity: 0.7 }}>Nothing to rename.</div>}
        {Array.from(byFile, ([path, idx]) => (
          <div key={path} style={{ marginBottom: 8 }}>
            <div style={{ fontWeight: 600, opacity: 0.9 }}>{path.split(/[\\/]/).slice(-2).join('/')} <span style={{ opacity: 0.6 }}>({idx.length})</span></div>
            {idx.map((i) => (
              <label key={i} style={{ display: 'flex', gap: 8, alignItems: 'baseline', padding: '1px 0 1px 12px', cursor: 'pointer' }}>
                <input type="checkbox" checked={!!checked[i]} onChange={(e) => setChecked((c) => c.map((v, j) => (j === i ? e.target.checked : v)))} />
                <span style={{ opacity: 0.6, minWidth: 34 }}>{plan.items[i].line}</span>
                <span style={{ fontFamily: 'JetBrains Mono, monospace', whiteSpace: 'pre', overflow: 'hidden', textOverflow: 'ellipsis' }}>{plan.items[i].preview}</span>
                <span style={{ marginLeft: 'auto', opacity: 0.6, whiteSpace: 'nowrap' }}>{KIND_LABEL[plan.items[i].kind]}</span>
              </label>
            ))}
          </div>
        ))}
        {plan.items.some((i) => i.kind === 'cs-string') && <div style={{ opacity: 0.7, marginTop: 6 }}>String literals are only pre-selected when they look like resource lookups (FindResource, Resources["…"]).</div>}
      </div>
    </Dialog>
  );
}

/** Status-bar widget “WPF index: N types, M resources” (+ rebuild menu); also hosts the rename preview dialog. */
export function WpfIndexWidget() {
  const s = useWpfStats();
  return (
    <>
      <PreviewDialog />
      {s.state !== 'off' && (
        <button
          type="button"
          data-tooltip="WPF project index (XAML ↔ C#). Click for options."
          style={{ background: 'none', border: 0, color: 'inherit', font: 'inherit', padding: '0 8px', opacity: 0.85, cursor: 'pointer', whiteSpace: 'nowrap' }}
          onClick={(e) =>
            showMenuBelow(e.currentTarget, [
              { id: 'rebuild', label: 'Rebuild WPF index', run: () => void import('./service').then((m) => m.getRuntime()?.rebuild()) },
            ])
          }
        >
          {s.state === 'paused' ? 'WPF index: paused (Power Save)' : s.state === 'indexing' ? `WPF index: indexing… ${s.types} types` : `WPF index: ${s.types} types, ${s.resources} resources`}
        </button>
      )}
    </>
  );
}
