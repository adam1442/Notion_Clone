import { useEffect } from 'react';
import { executeAction, shortcutOf } from '@/actions/registry';
import { IconButton } from '@/ui/IconButton';
import { menuSeparator, showMenuBelow } from '@/ui/menuStore';
import { UiIcon } from '@/ui/icons/UiIcon';
import { EditConfigsDialog, useConfigDialog } from './EditConfigsDialog';
import { mergedConfigs, selectedConfig, useRunConfigs, wireRunConfigs } from './configStore';
import { useDebug } from '@/features/debug/state';
import { isActiveStatus, RunService, useRuns } from './runService';

/** Main-toolbar run widget: configuration ▾, ▶ Run, 🐞 Debug (disabled), ■ Stop, ⋮ more. Also hosts the Edit Configurations dialog. */
export function RunWidget() {
  useEffect(() => wireRunConfigs(), []);
  const user = useRunConfigs((s) => s.user);
  const auto = useRunConfigs((s) => s.auto);
  const selectedId = useRunConfigs((s) => s.selectedId);
  const sessions = useRuns((s) => s.sessions);
  const debugStatus = useDebug((s) => s.status);
  const all = mergedConfigs(user, auto);
  const current = all.find((c) => c.id === selectedId && !c.disabledReason) ?? all.find((c) => !c.disabledReason);
  const live = sessions.filter((s) => isActiveStatus(s.status));
  const liveCurrent = current ? live.filter((s) => s.configId === current.id) : [];
  const edit = useConfigDialog((s) => s.show);

  return (
    <div className="run-widget">
      <button
        className="widget"
        aria-haspopup="menu"
        data-tooltip="Select run configuration"
        onClick={(e) =>
          showMenuBelow(e.currentTarget, [
            ...all.map((c) => ({ id: c.id, label: c.name, checked: c.id === current?.id, disabled: !!c.disabledReason, run: () => useRunConfigs.getState().select(c.id) })),
            ...(all.length ? [menuSeparator('s')] : []),
            { id: 'edit', label: 'Edit Configurations…', run: () => edit(current?.id) },
          ])
        }
      >
        <UiIcon name="run" size={13} />
        <span className="widget-label">{current?.name ?? 'Add Configuration…'}</span>
        <UiIcon name="chevron-down" size={14} />
      </button>
      <IconButton icon="run" title={current ? `Run '${current.name}'` : 'Run'} shortcut={shortcutOf('run.run')} filled className="ibtn-run" disabled={!current} onClick={() => void executeAction('run.run', undefined, 'toolbar')} />
      <IconButton icon="bug" title="Debug" shortcut={shortcutOf('debug.start')} disabled={!current && debugStatus === 'idle'} onClick={() => void executeAction('debug.start', undefined, 'toolbar')} />
      <IconButton icon="stop" title="Stop" shortcut={shortcutOf('run.stop')} filled className="ibtn-stop" disabled={liveCurrent.length === 0 && live.length === 0 && debugStatus === 'idle'} onClick={() => void executeAction('run.stop', undefined, 'toolbar')} />
      <IconButton
        icon="more-v"
        title="More Actions"
        onClick={(e) =>
          showMenuBelow(e.currentTarget, [
            { id: 'rerun', label: 'Rerun', shortcut: shortcutOf('run.rerun'), disabled: !current, run: () => void executeAction('run.rerun', undefined, 'toolbar') },
            { id: 'hot', label: debugStatus === 'idle' ? 'Run with Hot Reload (dotnet watch)' : 'Run with Hot Reload — unavailable while debugging', icon: 'run', shortcut: shortcutOf('run.hotReload'), disabled: !current || debugStatus !== 'idle', run: () => void executeAction('run.hotReload', undefined, 'toolbar') },
            { id: 'stopall', label: 'Stop All', disabled: live.length === 0, run: () => void RunService.stopAll() },
            menuSeparator('a'),
            { id: 'bs', label: 'Build Solution', icon: 'build', shortcut: shortcutOf('build.solution'), run: () => void executeAction('build.solution', undefined, 'toolbar') },
            { id: 'bp', label: 'Build Project', shortcut: shortcutOf('build.project'), run: () => void executeAction('build.project', undefined, 'toolbar') },
            menuSeparator('b'),
            { id: 'edit', label: 'Edit Configurations…', run: () => edit(selectedConfig()?.id) },
          ])
        }
      />
      <EditConfigsDialog />
    </div>
  );
}
