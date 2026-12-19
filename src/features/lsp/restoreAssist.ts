import { executeAction } from '@/actions/registry';
import { debounce } from '@/core/async';
import { createLogger } from '@/core/log';
import { BuildService } from '@/features/build/buildService';
import { isPowerSave } from '@/features/resources/powerSave';
import { isTrusted } from '@/features/trust/trustCore';
import { dirname, join } from '@/platform/path';
import { notify } from '@/state/notifications.store';
import { useLayout } from '@/state/layout.store';
import { useWorkspace } from '@/state/workspace.store';
import { failedProjects, loadHealthChanged, type FailedProject } from './loadHealth';
import { lspLogStore } from './stores/logStore';
import { roslynEvents } from './profiles/roslyn';

const log = createLogger('lsp.restore');

/**
 * Restore assistant. A project the language server cannot load because a NuGet package is missing from the local cache
 * (NETSDK1064 / "Package X, version Y was not found") leaves the whole solution without IntelliSense and produces floods of
 * bogus errors. This runs `dotnet restore` ONCE per distinct failure set (trusted workspaces only, never in Power Save Mode),
 * then asks the server and the XAML code generator to reload. A failed restore is explained, never retried silently.
 */

const handled = new Set<string>();
let running = false;
let installed = false;
let pendingManual = false;

const signature = (list: FailedProject[]): string => list.map((p) => `${p.path}|${p.reason}|${p.packages.join(',')}`).sort().join(';');
const restorable = (p: FailedProject): boolean => p.reason !== 'load-error' || /restore|assets/i.test(p.detail);

function restoreTarget(list: FailedProject[]): { target: string; scope: 'solution' | 'project' } | null {
  const ws = useWorkspace.getState();
  if (ws.entryFile && ws.kind === 'solution') return { target: ws.entryFile, scope: 'solution' };
  const first = list[0];
  return first ? { target: first.path, scope: 'project' } : null;
}

async function reloadServer(list: FailedProject[]): Promise<void> {
  const mod = await import('@/features/xaml/codebehind/generated/lsNotify');
  mod.notifyFilesChanged(list.flatMap((p) => [{ path: join(dirname(p.path), 'obj', 'project.assets.json'), created: false }, { path: p.path, created: false }]));
  await mod.reopenProjects();
  mod.refreshDiagnostics();
  const gen = await import('@/features/xaml/codebehind/generated/service');
  void gen.regenerate({ reason: 'diagnostics' });
}

/** Runs the restore for the currently failed projects. `manual` bypasses the once-per-signature guard. */
export async function restoreFailedProjects(manual = false): Promise<boolean> {
  const list = failedProjects().filter(restorable);
  if (list.length === 0 || running) return false;
  const t = restoreTarget(list);
  if (!t) return false;
  const sig = signature(list);
  if (!manual && handled.has(sig)) return false;
  handled.add(sig);
  running = true;
  const pkgs = [...new Set(list.flatMap((p) => p.packages))];
  lspLogStore.append('info', `[restore] ${list.length} project(s) failed to load${pkgs.length ? ` (missing: ${pkgs.join(', ')})` : ''}; running dotnet restore on ${t.target}`);
  notify({ kind: 'info', title: 'Restoring NuGet packages…', message: pkgs.length ? `Missing: ${pkgs.slice(0, 3).join(', ')}${pkgs.length > 3 ? '…' : ''}` : 'Some projects could not be loaded.', timeoutMs: 4000, group: 'project' });
  try {
    const r = await BuildService.run({ kind: 'restore', scope: t.scope, target: t.target, title: 'NuGet Restore (language server)', reveal: false });
    if (r.cancelled) return false;
    if (r.ok) {
      lspLogStore.append('info', '[restore] succeeded; reloading projects');
      notify({ kind: 'success', title: 'NuGet packages restored', message: 'Reloading projects in the language server…', timeoutMs: 3500, group: 'project' });
      await reloadServer(list);
      return true;
    }
    notify({
      kind: 'error', title: 'NuGet restore failed', timeoutMs: 0, group: 'project',
      message: `${pkgs.length ? `Package ${pkgs[0]} could not be restored. ` : ''}Check the network / NuGet sources, or fix the package version in the .csproj (a version that does not exist on any feed can never be restored). Details are in the Build window.`,
      actions: [
        { label: 'Retry', run: () => void restoreFailedProjects(true) },
        { label: 'Show build output', run: () => useLayout.getState().showToolWindow('build') },
        { label: 'Language server log', run: () => void executeAction('lsp.showProjectLoadInfo') },
      ],
    });
    return false;
  } catch (err) {
    log.warn('restore assist failed', err);
    return false;
  } finally {
    running = false;
  }
}

const check = debounce(() => {
  const list = failedProjects().filter(restorable);
  if (list.length === 0) return;
  if (!isTrusted()) {
    const sig = `untrusted:${signature(list)}`;
    if (handled.has(sig)) return;
    handled.add(sig);
    notify({
      kind: 'warning', title: 'Some projects could not be loaded', timeoutMs: 0, group: 'project',
      message: 'NuGet packages are missing, but this workspace is in Restricted Mode, so restore is not run automatically. Trust the workspace to let Kekenik Code restore packages.',
      actions: [{ label: 'Language server log', run: () => void executeAction('lsp.showProjectLoadInfo') }],
    });
    return;
  }
  if (isPowerSave() && !pendingManual) {
    const sig = `power:${signature(list)}`;
    if (handled.has(sig)) return;
    handled.add(sig);
    notify({
      kind: 'warning', title: 'Some projects could not be loaded', timeoutMs: 0, group: 'project',
      message: 'NuGet packages are missing. Automatic restore is paused in Power Save Mode.',
      actions: [{ label: 'Restore now', run: () => void restoreFailedProjects(true) }],
    });
    return;
  }
  void restoreFailedProjects(false);
}, 2500);

/** Idempotent. Called once from the LSP registration. */
export function installRestoreAssist(): void {
  if (installed) return;
  installed = true;
  loadHealthChanged.event(() => check());
  roslynEvents.projectNeedsRestore.event((files) => {
    lspLogStore.append('info', `[restore] server asked for restore of ${files.length} project(s)`);
    check();
  });
}
