import { LanguageServerManager } from '@/features/lsp/LanguageServerManager';
import { lspLogStore } from '@/features/lsp/stores/logStore';
import { toFileUri } from '@/platform/path';
import { notify } from '@/state/notifications.store';

const RESTART_COOLDOWN_MS = 5 * 60_000;
let lastRestart = 0;

export const hasServer = (): boolean => LanguageServerManager.client !== null;

/** `workspace/didChangeWatchedFiles` (1 created, 2 changed) for generated files, the csproj and the assets file; then a diagnostics re-pull. */
export function notifyFilesChanged(files: { path: string; created: boolean }[]): boolean {
  const client = LanguageServerManager.client;
  if (!client || files.length === 0) return false;
  client.notify('workspace/didChangeWatchedFiles', { changes: files.map((f) => ({ uri: toFileUri(f.path), type: f.created ? 1 : 2 })) });
  lspLogStore.append('info', `[xaml] notified ${files.length} generated/project file change(s)`);
  refreshDiagnostics();
  return true;
}

export function refreshDiagnostics(): void {
  LanguageServerManager.client?.onRefresh.fire('diagnostic');
}

/** Roslyn: send the profile's project/solution open notification again (a project reload). csharp-ls has no such message. */
export async function reopenProjects(): Promise<boolean> {
  const client = LanguageServerManager.client;
  if (!client || client.profile.id !== 'roslyn') return false;
  try {
    await client.profile.afterInitialized(client, client.ctx);
    lspLogStore.append('info', '[xaml] re-sent project/solution open to the language server');
    return true;
  } catch (err) {
    lspLogStore.append('warn', `[xaml] project re-open failed: ${String(err)}`);
    return false;
  }
}

export const canRestartNow = (): boolean => Date.now() - lastRestart >= RESTART_COOLDOWN_MS;

/** Restarts the language server, at most once per 5 minutes unless `force` (manual button). */
export async function restartServer(force: boolean): Promise<boolean> {
  if (!force && !canRestartNow()) return false;
  if (!LanguageServerManager.running && !force) return false;
  lastRestart = Date.now();
  notify({ kind: 'info', title: 'Reloading C# language server to load XAML-generated code…', timeoutMs: 6000, group: 'lsp' } as Parameters<typeof notify>[0]);
  await LanguageServerManager.restart();
  return true;
}

export const waitFor = async (cond: () => boolean, ms: number, step = 500): Promise<boolean> => {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (cond()) return true;
    await new Promise((r) => setTimeout(r, step));
  }
  return cond();
};
