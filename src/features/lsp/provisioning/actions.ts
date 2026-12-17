import { platformReady } from '@/app/services';
import { DotnetService } from '@/features/dotnet/service';
import { setSetting } from '@/features/settings/api';
import type { LspServerId } from '@/platform/types';
import { notify } from '@/state/notifications.store';
import { LanguageServerManager } from '../LanguageServerManager';
import { DOTNET_DOWNLOAD_URL } from './constants';
import { installServer, SERVER_NAMES, type InstallOptions } from './install';
import { selectCsharpLsExecutable, selectRoslynFolder } from './folderSelect';

/** Returns a path to dotnet when an SDK is installed; otherwise shows the "install the .NET SDK" notification. */
export async function requireDotnetSdk(what: string): Promise<string | null> {
  const info = await DotnetService.info(true);
  if (info.available && info.sdks.length > 0) return info.dotnetPath;
  const p = await platformReady;
  notify({
    kind: 'error',
    title: '.NET SDK not found',
    message: `${what} needs the .NET SDK (it is installed with “dotnet tool install”). Install the SDK, or set Settings ▸ Language Servers ▸ dotnet path.`,
    timeoutMs: 0,
    actions: [{ label: 'Download .NET SDK', run: () => void p.system.openExternal(DOTNET_DOWNLOAD_URL).catch(() => undefined) }],
  });
  return null;
}

export interface ActionResult { ok: boolean; path?: string; error?: string }

/**
 * Settings ▸ "Install / Update C# language server" (csharp-ls via `dotnet tool`, Roslyn LS via the NuGet package).
 * Never throws: failures become an error notification and `{ ok: false }`.
 */
export async function installOrUpdateServer(serverId: LspServerId, o: Pick<InstallOptions, 'force' | 'onProgress'> = {}): Promise<ActionResult> {
  const p = await platformReady;
  if (!p.lsp.provisioner) {
    notify({ kind: 'info', title: 'Desktop only', message: 'Language servers are installed by the desktop app (the browser preview uses a demo server).', timeoutMs: 4000 });
    return { ok: false, error: 'not-desktop' };
  }
  const name = SERVER_NAMES[serverId];
  let dotnetPath: string | undefined;
  if (serverId === 'csharp-ls') {
    const d = await requireDotnetSdk('csharp-ls');
    if (!d) return { ok: false, error: 'no-sdk' };
    dotnetPath = d;
  } else {
    dotnetPath = (await DotnetService.info()).dotnetPath;
  }
  try {
    const r = await installServer(p, serverId, { ...o, dotnetPath });
    const wasRunning = LanguageServerManager.running;
    notify({
      kind: 'info',
      title: `${name} ${o.force ? 'updated' : 'installed'}`,
      message: r.version ? `Version ${r.version}` : r.path,
      timeoutMs: 6000,
      actions: wasRunning ? [{ label: 'Restart language server', run: () => void LanguageServerManager.restart() }] : [],
    });
    return { ok: true, path: r.path };
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    notify({ kind: 'error', title: `${name} could not be installed`, message: msg, timeoutMs: 0, actions: [{ label: 'Retry', run: () => void installOrUpdateServer(serverId, o) }] });
    return { ok: false, error: msg };
  }
}

/** Switches the preferred server and restarts. */
export function useServer(serverId: LspServerId): void {
  setSetting('lsp.server', serverId);
  void LanguageServerManager.restart();
}

export { selectRoslynFolder, selectCsharpLsExecutable };
