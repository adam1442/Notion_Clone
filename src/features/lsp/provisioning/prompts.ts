import { platformReady } from '@/app/services';
import { notify } from '@/state/notifications.store';
import type { LspServerId } from '@/platform/types';
import { selectRoslynFolder } from './folderSelect';
import { installServer, SERVER_NAMES } from './install';

let offered = false;

/**
 * First-run prompt when no server is installed and automatic download is off ("Install csharp-ls now?"), and the
 * fallback offer when the Roslyn download failed but an SDK exists. Shown at most once per session.
 * `onInstalled` is invoked after a successful install (the manager restarts itself).
 */
export function offerInstall(serverId: LspServerId, reason: string, onInstalled: () => void, sdkAvailable: boolean): void {
  if (offered) return;
  offered = true;
  const run = (id: LspServerId): void =>
    void platformReady
      .then((p) => installServer(p, id, { dotnetPath: undefined }))
      .then(() => {
        offered = false;
        onInstalled();
      })
      .catch((e: unknown) => {
        offered = false;
        notify({ kind: 'error', title: `${SERVER_NAMES[id]} could not be installed`, message: e instanceof Error ? e.message : String(e), timeoutMs: 0 });
      });
  const target: LspServerId = serverId === 'roslyn' && sdkAvailable ? 'csharp-ls' : serverId;
  notify({
    kind: 'warning',
    title: `Install ${SERVER_NAMES[target]} now?`,
    message: `${reason} No C# language server is available, so completion and diagnostics are off.`,
    timeoutMs: 0,
    actions: [
      { label: 'Install', run: () => run(target) },
      ...(target === 'roslyn' || !sdkAvailable ? [{ label: 'Select server folder…', run: () => void selectRoslynFolder().then((p) => p && onInstalled()) }] : []),
    ],
  });
}
