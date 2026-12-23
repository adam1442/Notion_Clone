import { registerCleanupSettings } from './profiles';
import { registerAction } from '@/actions/registry';
import { platformReady } from '@/app/services';
import { EditorService } from '@/features/editor/service/EditorService';
import { registerSettingsPage } from '@/features/settings/registry';
import { useSafetyUi } from '@/features/history/uiStore';
import { notify } from '@/state/notifications.store';
import { installFormatOnSave } from './formatOnSave';
import './profiles';
import type { CleanupRequest } from './types';

/**
 * Registers this feature. Called by the built-in plugin `kekenik.cleanup` (src/plugins/builtin) inside a registration scope,
 * so everything registered here is undone when the plugin is disabled.
 */
export function register(): void {
  registerCleanupSettings();
  /** Code Cleanup + format on save (agent 20). The service, dialog and dotnet runner load on first use. */
  registerSettingsPage({ path: ['Editor', 'Code Cleanup'], title: 'Code Cleanup', keywords: ['dotnet format', 'cleanup', 'profiles', 'format on save', 'usings', 'whitespace', 'editorconfig'], load: () => import('./CleanupProfilesPage') });
  installFormatOnSave();

  async function requestFor(args: unknown): Promise<CleanupRequest | null> {
    const given = args && typeof args === 'object' ? (args as { path?: unknown; scope?: unknown }) : {};
    const path = typeof given.path === 'string' ? given.path : EditorService.activePath;
    if (!path) return null;
    if (typeof given.scope === 'string') return { scope: given.scope as CleanupRequest['scope'], path };
    if (/\.(sln|slnx)$/i.test(path)) return { scope: 'solution', path };
    if (/\.(cs|vb|fs)proj$/i.test(path)) return { scope: 'project', path };
    const st = await (await platformReady).fs.stat(path).catch(() => null);
    return { scope: st?.kind === 'dir' ? 'folder' : 'file', path };
  }

  registerAction({
    id: 'cleanup.show', title: 'Cleanup Code…', category: 'Code',
    keys: { rider: ['Ctrl+Alt+Shift+L'], vs: ['Ctrl+K Ctrl+E'], vscode: ['Ctrl+Alt+Shift+L'] },
    aliases: ['code cleanup', 'dotnet format', 'reformat and cleanup'],
    menu: { path: ['Code'], order: 22, group: 'fmt' },
    run: async (_c, args) => {
      const r = await requestFor(args);
      if (r) useSafetyUi.setState({ cleanup: r });
      else notify({ kind: 'info', title: 'Cleanup Code', message: 'Open a file or choose a folder / project in the Explorer.', timeoutMs: 3000 });
    },
  });

  registerAction({
    id: 'cleanup.silent', title: 'Run Default Cleanup Profile on File', category: 'Code', aliases: ['silent cleanup', 'quick cleanup'],
    menu: { path: ['Code'], order: 23, group: 'fmt' },
    run: async (_c, args) => {
      const r = await requestFor(args);
      if (!r) return;
      const [{ runCleanupWithUi }, { getProfile }] = await Promise.all([import('./cleanupService'), import('./profiles')]);
      await runCleanupWithUi(r, getProfile());
    },
  });
}
