import { executeAction } from '@/actions/registry';
import { usePluginStore } from '@/plugins';
import { StatusText } from '@/shell/StatusBar';
import { UiIcon } from '@/ui/icons/UiIcon';
import { usePluginUi } from './store';
import { S } from './strings';

/**
 * Appears only when something needs attention (plugin error, reload required, updates). Subscribes to three primitives,
 * so ordinary plugin traffic does not re-render the status bar.
 */
export function PluginsStatusWidget() {
  const attention = usePluginStore((s) => s.plugins.reduce((n, p) => n + (p.status === 'error' || p.status === 'blocked' || p.status === 'incompatible' ? 1 : 0), 0));
  const reload = usePluginStore((s) => s.plugins.some((p) => p.requiresReload));
  const updates = usePluginUi((s) => s.updates.length);
  if (attention === 0 && !reload && updates === 0) return null;
  const label = attention > 0 ? S.status.attention(attention) : reload ? S.status.reload : S.status.updates(updates);
  const query = attention > 0 ? '@error' : reload ? '' : '@update';
  return (
    <StatusText tooltip={label} onClick={() => void executeAction('plugins.manage', { query }, 'api')}>
      <UiIcon name="puzzle" size={12} /> {label}
    </StatusText>
  );
}
