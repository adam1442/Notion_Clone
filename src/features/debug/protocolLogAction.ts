import { useLayout } from '@/state/layout.store';
import { notify } from '@/state/notifications.store';
import { getSetting, setSetting } from '@/features/settings/api';
import { useDebugUi } from './uiStore';

/** View ▸ Tool Windows ▸ Debug Protocol Log. Capture is opt-in, so with the setting off the action offers to enable it. */
export function showProtocolLog(): void {
  if (getSetting<boolean>('debug.logDapTraffic') !== true) {
    notify({ kind: 'info', title: 'Debug Protocol Log is off', message: 'Capturing DAP traffic is disabled by default; messages can contain sensitive data.', timeoutMs: 9000, actions: [{ label: 'Enable and open', run: () => { setSetting('debug.logDapTraffic', true); useDebugUi.getState().setTab('dapLog'); useLayout.getState().showToolWindow('debug'); } }] });
    return;
  }
  useDebugUi.getState().setTab('dapLog'); useLayout.getState().showToolWindow('debug');
}
