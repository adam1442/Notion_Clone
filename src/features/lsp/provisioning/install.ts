import type { LspInstallStatus, LspServerId, Platform } from '@/platform/types';
import { lspLogStore } from '../stores/logStore';

const mb = (n: number): string => (n / 1048576).toFixed(1);

export const SERVER_NAMES: Record<LspServerId, string> = { roslyn: 'Roslyn Language Server', 'csharp-ls': 'csharp-ls' };

export function progressText(name: string, s: LspInstallStatus): string {
  if (s.state === 'extracting') return `Extracting ${name}…`;
  if (s.state === 'downloading' && s.totalBytes > 0) return `Downloading ${name}… ${mb(s.receivedBytes)} / ${mb(s.totalBytes)} MB`;
  return s.message || `Installing ${name}…`;
}

export interface InstallOptions {
  dotnetPath?: string;
  /** Re-download (Roslyn) / `dotnet tool update` (csharp-ls) even when a valid install exists. */
  force?: boolean;
  onProgress?(text: string, status: LspInstallStatus): void;
}

/**
 * The single place that drives `platform.lsp.provisioner.install` (used by the automatic first-start provisioning, the
 * Settings buttons, the command palette and the "Install now?" prompts). Output goes to the Output ▸ Language Server log.
 * Resolves with the installed server path; throws a human-readable Error otherwise.
 */
export async function installServer(platform: Platform, serverId: LspServerId, o: InstallOptions = {}): Promise<{ path: string; version?: string }> {
  const prov = platform.lsp.provisioner;
  if (!prov) throw new Error('Installing language servers is only available in the desktop app.');
  const name = SERVER_NAMES[serverId];
  lspLogStore.append('info', `${o.force ? 'Updating' : 'Installing'} ${name} into the portable tools folder…`);
  let lastState = '';
  const done = await prov.install(serverId, {
    force: o.force,
    dotnetPath: o.dotnetPath,
    onProgress: (s) => {
      o.onProgress?.(progressText(name, s), s);
      if (s.state !== lastState) {
        lastState = s.state;
        if (s.message) lspLogStore.append('info', s.message);
      }
    },
  });
  if (done.state !== 'ready' || !done.path) {
    const msg = done.error || done.message || `${name} could not be installed`;
    lspLogStore.append('error', msg);
    throw new Error(msg);
  }
  lspLogStore.append('info', `${name} ${done.version ?? ''} ready: ${done.path}`);
  return { path: done.path, version: done.version ?? undefined };
}
