import { trackFn } from '@/core/registrationScope';
import { setHistoryHooksActive } from './hooks';
import { registerHistorySettings } from './settings';
import { executeAction, registerAction } from '@/actions/registry';
import { platformReady } from '@/app/services';
import { docEvents, getDocState } from '@/features/editor/service/documents';
import { EditorService } from '@/features/editor/service/EditorService';
import { externalEvents } from '@/features/editor/service/externalChanges';
import { saveEvents } from '@/features/editor/service/saveService';
import { registerEditorMenuContributor } from '@/features/editor/monaco/editorMenu';
import { getSetting } from '@/features/settings/api';
import { registerSettingsPage } from '@/features/settings/registry';
import { notify } from '@/state/notifications.store';
import { menuSeparator } from '@/ui/menuStore';
import './settings';
import { openHistory, openRecent } from './uiStore';

/**
 * Registers this feature. Called by the built-in plugin `kekenik.history` (src/plugins/builtin) inside a registration scope,
 * so everything registered here is undone when the plugin is disabled.
 */
export function register(): void {
  registerHistorySettings();
  setHistoryHooksActive(true);
  trackFn(() => setHistoryHooksActive(false));
  /** Local History (agent 20): settings, actions, menus and event wiring. All heavy code is loaded on first use. */
  registerSettingsPage({ path: ['Editor', 'Local History'], title: 'Local History', keywords: ['history', 'revisions', 'snapshots', 'restore', 'recover', 'deleted', 'retention'], load: () => import('./HistorySettingsPage') });

  const lazyTriggers = <T,>(f: (m: typeof import('./triggers')) => T): void => void import('./triggers').then(f);
  saveEvents.afterSave.event((e) => lazyTriggers((m) => m.onSaved(e.path, e.bytes)));
  docEvents.dirtyChanged.event((doc) => { if (getDocState(doc.path)?.dirty) lazyTriggers((m) => void m.onFirstDirty(doc.path)); });
  docEvents.contentChanged.event((doc) => { if (getSetting<string>('history.snapshotMode') === 'interval') lazyTriggers((m) => m.armInterval(doc)); });
  externalEvents.event((ch) => lazyTriggers((m) => void m.onExternal(ch)));

  const pathArg = (args: unknown): string | null => (args && typeof args === 'object' && typeof (args as { path?: unknown }).path === 'string' ? (args as { path: string }).path : EditorService.activePath);

  registerAction({
    id: 'history.show', title: 'Show Local History', category: 'Local History',
    keys: { rider: ['Alt+Shift+H'], vs: ['Alt+Shift+H'], vscode: ['Alt+Shift+H'] }, aliases: ['revisions', 'local history', 'restore file'],
    menu: { path: ['File', 'Local History'], order: 10, group: 'lh' },
    run: async (_c, args) => {
      const p = pathArg(args);
      if (!p) return void notify({ kind: 'info', title: 'Local History', message: 'Open a file first.', timeoutMs: 2500 });
      const st = await (await platformReady).fs.stat(p).catch(() => null);
      if (st?.kind === 'dir') openRecent(p, 'recent'); // folder history = Recent Changes below the folder
      else openHistory({ path: p });
    },
  });
  registerAction({
    id: 'history.showSelection', title: 'Show Local History for Selection', category: 'Local History', aliases: ['selection history'],
    menu: { path: ['File', 'Local History'], order: 11, group: 'lh' },
    run: () => {
      const ed = EditorService.activeEditor;
      const p = EditorService.activePath;
      const s = ed?.getSelection();
      if (!ed || !p || !s) return void notify({ kind: 'info', title: 'Local History', message: 'Select some lines in an editor first.', timeoutMs: 2500 });
      openHistory({ path: p, selection: { from: s.startLineNumber, to: s.endColumn === 1 && s.endLineNumber > s.startLineNumber ? s.endLineNumber - 1 : s.endLineNumber } });
    },
  });
  registerAction({
    id: 'history.recent', title: 'Recent Changes (Local History)', category: 'Local History',
    keys: { rider: ['Alt+Shift+C'], vs: ['Alt+Shift+C'], vscode: ['Alt+Shift+C'] },
    menu: { path: ['File', 'Local History'], order: 12, group: 'lh' },
    run: (_c, args) => openRecent(args && typeof args === 'object' && typeof (args as { path?: unknown }).path === 'string' ? (args as { path: string }).path : null, 'recent'),
  });
  registerAction({
    id: 'history.recoverDeleted', title: 'Recover Deleted Files…', category: 'Local History',
    menu: { path: ['File', 'Local History'], order: 13, group: 'lh' },
    run: (_c, args) => openRecent(args && typeof args === 'object' && typeof (args as { path?: unknown }).path === 'string' ? (args as { path: string }).path : null, 'deleted'),
  });
  registerAction({
    id: 'history.putLabel', title: 'Put Local History Label…', category: 'Local History',
    menu: { path: ['File', 'Local History'], order: 14, group: 'lh' },
    run: async () => {
      const p = EditorService.activePath;
      const name = p ? window.prompt('Label for the current state of this file:') : null;
      if (!p || !name?.trim()) return;
      const { putLabel } = await import('./service');
      await putLabel(p, null, name.trim());
      notify({ kind: 'success', title: 'Label added', message: name.trim(), timeoutMs: 2000 });
    },
  });

  registerEditorMenuContributor((ed) => {
    const p = EditorService.activePath;
    if (!p) return [];
    const hasSel = !ed.getSelection()?.isEmpty();
    return [
      menuSeparator('lh-sep'),
      { id: 'lh', label: 'Local History', submenu: [
        { id: 'lh-show', label: 'Show History', shortcut: 'Alt+Shift+H', run: () => void executeAction('history.show') },
        { id: 'lh-sel', label: 'Show History for Selection', disabled: !hasSel, run: () => void executeAction('history.showSelection') },
        { id: 'lh-label', label: 'Put Label…', run: () => void executeAction('history.putLabel') },
      ] },
      { id: 'lh-clean', label: 'Cleanup Code…', run: () => void executeAction('cleanup.show') },
    ];
  });
}
