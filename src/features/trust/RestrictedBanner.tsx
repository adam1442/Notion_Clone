import { useTrust } from './trustCore';

const bar: React.CSSProperties = {
  display: 'flex', alignItems: 'center', gap: 10, padding: '5px 12px', margin: '0 var(--gap-island, 6px) 4px',
  borderRadius: 'var(--r-island, 8px)', border: '1px solid var(--warn, #a96a00)', background: 'var(--warn-bg, rgba(201,133,18,.14))',
  fontSize: 'var(--fs-ui, 13px)', flex: '0 0 auto',
};

/** Shown under the toolbar while a folder is open in Restricted Mode. Subscribes to two primitives only. */
export function RestrictedBanner() {
  const restricted = useTrust((s) => !s.trusted && s.reason === 'restricted');
  if (!restricted) return null;
  return (
    <div role="status" aria-live="polite" style={bar} data-testid="restricted-banner">
      <strong>Restricted Mode</strong>
      <span style={{ flex: 1, minWidth: 0 }}>
        — Trust this workspace to enable building, running, debugging, terminals, the C# language server and XAML preview.
      </span>
      <button type="button" className="btn btn-primary" onClick={() => void import('./trustFlow').then((m) => m.trustCurrentWorkspace())}>Trust…</button>
      <button type="button" className="btn btn-ghost" onClick={() => void import('@/features/settings/dialogStore').then((m) => m.useSettingsDialog.getState().show(['Security', 'Workspace Trust']))}>Manage</button>
    </div>
  );
}
