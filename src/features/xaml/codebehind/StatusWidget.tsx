import { executeAction } from '@/actions/registry';
import { showContextMenu, type MenuItem } from '@/ui/menuStore';
import { cancelGeneration } from './generated/service';
import { useGenStatus } from './generated/status';

/** Status bar: “Generating XAML code…” progress, failure note, or “XAML names: fallback” while false diagnostics are being downgraded. */
export function CodeBehindWidget() {
  const phase = useGenStatus((s) => s.phase);
  const message = useGenStatus((s) => s.message);
  const suppressed = useGenStatus((s) => Object.values(s.suppressed).reduce((a, b) => a + b, 0));
  const busy = phase !== 'idle' && phase !== 'failed';
  if (!busy && phase !== 'failed' && suppressed === 0) return null;
  const text = busy ? (message ?? 'Generating XAML code…') : phase === 'failed' ? 'XAML code generation failed' : `XAML names: editor fallback (${suppressed})`;
  const tip = busy ? 'The WPF markup compiler is generating the x:Name fields. Click for actions.' : phase === 'failed' ? (message ?? 'See Project Load') : `${suppressed} “name does not exist” diagnostic(s) for XAML-generated names are shown as hints until the language server loads the generated code.`;
  const items: MenuItem[] = [
    { id: 'regen', label: 'Regenerate XAML Code', disabled: busy, run: () => void executeAction('xaml.regenerateGeneratedCode') },
    { id: 'rr', label: 'Restore & Reload Project', disabled: busy, run: () => void executeAction('lsp.restoreAndReload') },
    { id: 'info', label: 'Show Project Load Info', run: () => void executeAction('lsp.showProjectLoadInfo') },
    ...(busy ? [{ id: 'cancel', label: 'Cancel', run: () => cancelGeneration() }] : []),
  ];
  return (
    <span role="button" tabIndex={0} data-tooltip={tip} onClick={(e) => showContextMenu(e as unknown as MouseEvent, items)} style={{ padding: '0 8px', cursor: 'pointer', whiteSpace: 'nowrap', opacity: busy ? 1 : 0.85, color: phase === 'failed' ? 'var(--kc-danger, #e5534b)' : undefined }}>
      {busy ? '⟳ ' : ''}{text}
    </span>
  );
}
