import { registerAction } from '@/actions/registry';
import { toDisposable } from '@/core/disposable';
import { track } from '@/core/registrationScope';
import { registerCodeLensCommand } from '@/features/codelens/commands';
import { codeLensRegistry } from '@/features/codelens/registry';
import { registerDecorationProvider } from '@/features/explorer/decorations';
import { EditorService } from '@/features/editor/service/EditorService';
import { registerEditorMenuContributor } from '@/features/editor/monaco/editorMenu';
import { clearExtraProblems } from '@/features/problems/extra';
import { getSetting, onDidChange, setSetting } from '@/features/settings/api';
import { menuSeparator } from '@/ui/menuStore';
import { useLayout } from '@/state/layout.store';
import { useBuild } from '@/features/build/buildStore';
import { feedControl, useOverlay } from './overlayStore';
import { useProfilerStatus } from './statusStore';
import { fileKey } from './pathKey';

/**
 * The thin, always-loaded half of the IDE integration (editor overlay, CodeLens, Explorer badges, Problems, editor actions).
 * Everything here only subscribes and dispatches; the real work is in lazily imported modules, and nothing happens until a
 * session selected in the Profiler has produced overlay data. Everything is disposed with the plugin's registration scope.
 */
const overlayOn = (): boolean => getSetting<boolean>('profiler.editor.overlay') !== false;
const lazy = <T,>(f: () => Promise<T>): Promise<T> => f();

interface Ctl { dispose(): void }

export function registerIdeIntegration(): void {
  // 1) editor overlay: one controller per editor, created only while there is data and the toggle is on.
  track(EditorService.registerEditorContribution((ed, monaco) => {
    let ctl: Ctl | null = null;
    let loading = false;
    let dead = false;
    const sync = (): void => {
      const want = !dead && overlayOn() && useOverlay.getState().data !== null;
      if (want && !ctl && !loading) {
        loading = true;
        void lazy(() => import('./overlayController')).then((m) => { loading = false; if (!dead && overlayOn() && useOverlay.getState().data) ctl = m.attachOverlay(ed, monaco); }, () => { loading = false; });
      } else if (!want && ctl) { ctl.dispose(); ctl = null; }
    };
    const off = useOverlay.subscribe((s, p) => { if ((s.data === null) !== (p.data === null)) sync(); });
    const offSetting = onDidChange('profiler.editor.overlay', sync);
    sync();
    return { dispose: () => { dead = true; off(); offSetting(); ctl?.dispose(); ctl = null; } };
  }));

  // 2) CodeLens contributor + click handler
  track(codeLensRegistry.register({
    id: 'profiler', title: 'Profiler results', settingKey: 'profiler', languages: ['csharp'],
    enabledWhen: (s) => s.profiler === true && overlayOn() && useOverlay.getState().data !== null,
    provide: async (model) => (await import('./lensProvider')).provideLenses(model),
  }));
  track(toDisposable(registerCodeLensCommand('profiler.lens.open', (args) => void import('./actionsImpl').then((m) => m.openLens(args[0] as { methodKey: string | null; findingId: string | null; path: string }))).dispose));
  track(toDisposable(useOverlay.subscribe((s, p) => { if (s.version !== p.version) codeLensRegistry.refresh(); })));

  // 3) Explorer badges (data is precomputed per file / folder, so `decorate` is a map lookup)
  track(registerDecorationProvider({
    id: 'profiler',
    decorate: (path) => {
      const d = useOverlay.getState().data;
      if (!d || getSetting<boolean>('profiler.explorer.badges') === false) return undefined;
      const b = d.explorer[fileKey(path)];
      return b ? { color: 'warning', badge: b.badge, tooltip: b.tooltip } : undefined;
    },
    onDidChange: (cb) => useOverlay.subscribe((s, p) => { if (s.version !== p.version) cb(); }),
  }));

  // 4) Problems: re-sync when the data, the ignore list or a problems setting changes
  const resync = (): void => { if (useOverlay.getState().data) void import('./problemsSync').then((m) => m.syncProblems()); else clearExtraProblems('profiler'); };
  track(toDisposable(useOverlay.subscribe((s, p) => { if (s.version !== p.version || s.ignored !== p.ignored) resync(); })));
  track(toDisposable(onDidChange('profiler.problems.show', resync)));
  track(toDisposable(onDidChange('profiler.problems.criticalAs', resync)));

  // 5) editor context menu
  track(registerEditorMenuContributor((_ed, _m) => {
    if (!useOverlay.getState().data) return [{ id: 'prof.profile', label: 'Profile This Project', run: () => void import('@/actions/registry').then((m) => m.executeAction('profiler.profileMethodProject')) }];
    return [
      menuSeparator('prof'),
      { id: 'prof.show', label: 'Show This Method in Profiler', shortcut: 'Ctrl+Alt+Shift+R', run: () => void import('@/actions/registry').then((m) => m.executeAction('profiler.revealInProfiler')) },
      { id: 'prof.callers', label: 'Profiler: Show Callers', run: () => void import('@/actions/registry').then((m) => m.executeAction('profiler.showCallers')) },
      { id: 'prof.alloc', label: 'Profiler: Find Allocations Here', run: () => void import('@/actions/registry').then((m) => m.executeAction('profiler.findAllocations')) },
      { id: 'prof.profile', label: 'Profiler: Profile This Method’s Project', run: () => void import('@/actions/registry').then((m) => m.executeAction('profiler.profileMethodProject')) },
      { id: 'prof.overlay', label: 'Profiler: Hide Editor Overlay', checked: overlayOn(), run: () => void setSetting('profiler.editor.overlay', !overlayOn()) },
    ];
  }));

  // 6) actions (Find Action / palette; aliases make "slow", "leak", "freeze" … find them)
  const ALIASES = ['perf', 'performance', 'slow', 'leak', 'memory', 'freeze', 'cpu', 'gc', 'flame', 'hot'];
  const act = (id: string, title: string, fn: () => Promise<void>, extra: Record<string, unknown> = {}): void => {
    registerAction({ id, title, category: 'Profiler', aliases: ALIASES, run: fn, ...extra } as Parameters<typeof registerAction>[0]);
  };
  act('profiler.revealInProfiler', 'Profiler: Show This Method in Profiler', async () => (await import('./actionsImpl')).revealAtCursor('hotspots'), { keys: { rider: ['Ctrl+Alt+Shift+R'], vs: ['Ctrl+Alt+Shift+R'], vscode: ['Ctrl+Alt+Shift+R'] }, when: 'editorFocus' });
  act('profiler.showCallers', 'Profiler: Show Callers', async () => (await import('./actionsImpl')).revealAtCursor('callers'));
  act('profiler.findAllocations', 'Profiler: Find Allocations Here', async () => (await import('./actionsImpl')).findAllocations());
  act('profiler.profileMethodProject', 'Profiler: Profile This Method’s Project', async () => (await import('./actionsImpl')).profileActiveProject());
  act('profiler.toggleOverlay', 'Profiler: Toggle Editor Overlay', async () => { setSetting('profiler.editor.overlay', !overlayOn()); });
  act('profiler.toggleExplorerBadges', 'Profiler: Toggle Explorer Badges', async () => { setSetting('profiler.explorer.badges', getSetting<boolean>('profiler.explorer.badges') === false); }, { menu: { path: ['View'], order: 90, group: 'profiler' } });
  act('profiler.bookmarkFinding', 'Profiler: Add Bookmark From Finding', async () => (await import('./actionsImpl')).bookmarkFindingAtCursor());
  act('profiler.openFinding', 'Profiler: Open Finding in Profiler', async () => { await (await import('./actionsImpl')).openFindingById(undefined); });
  act('profiler.cleanup', 'Profiler: Clean Up Recordings…', async () => { useLayout.getState().showToolWindow('profiler'); (await import('../store/uiStore')).useProfilerUi.getState().setView('sessions'); });

  // 7) one-time notice: Hot Reload while recording distorts the numbers
  let noticed = false;
  track(toDisposable(useProfilerStatus.subscribe((s, p) => {
    if (s.phase !== 'recording' || p.phase === 'recording' || noticed) return;
    void import('@/features/hotreload/service').then(async (m) => {
      if (noticed || !Object.values(m.useHotReload.getState().sessions).some((x) => x.state !== 'stopped')) return;
      noticed = true;
      (await import('@/state/notifications.store')).notify({ kind: 'warning', title: 'Hot Reload is on while recording', message: 'Applying a code change during a recording can distort the numbers (the runtime recompiles methods). For clean results, record without editing.', timeoutMs: 9000, doNotShowAgain: 'profiler.hotReloadNotice' });
    }).catch(() => undefined);
  })));

  // 8) after a rebuild that follows a recording: offer to record again and compare
  let offered = '';
  track(toDisposable(useBuild.subscribe((s, p) => {
    const data = useOverlay.getState().data;
    if (!data || p.status !== 'running' || s.status !== 'succeeded' || offered === data.sessionId) return;
    offered = data.sessionId;
    void import('@/state/notifications.store').then(({ notify }) => notify({
      kind: 'info', title: 'Rebuilt after a recording', message: 'Record again and compare with the previous recording to see if your change helped?', timeoutMs: 15000,
      actions: [{ label: 'Record again & compare', run: () => void import('./actionsImpl').then((m) => m.recordAgainAndCompare()) }],
    }));
  })));

  track(toDisposable(() => {
    // Disabling the plugin removes every decoration / lens / badge / problem, and stops the feed.
    feedControl.stop?.();
    useOverlay.getState().clear();
    clearExtraProblems('profiler');
  }));
}
