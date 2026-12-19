import { presetSet } from '@/state/sidebar';
import { useSettings } from '@/state/settings.store';
import { useWorkspace } from '@/state/workspace.store';
import { toolWindows } from '@/shell/toolWindows';
import { getOverride, setOverride } from './sidebarState';

const AUTO = 'sidebar.autoPresetByProjectKind';

/**
 * `sidebar.autoPresetByProjectKind` (default off): a workspace that contains a WPF project gets the “WPF Developer” preset as a
 * WORKSPACE override, once per workspace and only if the user has not chosen anything for it. Nothing is subscribed while the setting is off.
 */
export function installSidebarEffects(): () => void {
  const applied = new Set<string>();
  let off: (() => void) | null = null;
  let starting = false;

  const evaluate = (models: Record<string, { kind?: string; properties?: Record<string, string> }>): void => {
    const root = useWorkspace.getState().root;
    if (!root || applied.has(root) || getOverride()) return;
    const wpf = Object.values(models).some((m) => m.kind === 'wpf' || /^true$/i.test(m.properties?.UseWPF ?? ''));
    if (!wpf) return;
    applied.add(root);
    setOverride(presetSet('wpf', toolWindows.list()));
  };

  const start = (): void => {
    if (off || starting) return;
    starting = true;
    void import('@/features/project/projectStore').then(({ useProjects }) => {
      starting = false;
      if (off || useSettings.getState().values[AUTO] !== true) return;
      off = useProjects.subscribe((s, prev) => { if (s.models !== prev.models) evaluate(s.models); });
      evaluate(useProjects.getState().models);
    });
  };
  const sync = (): void => {
    if (useSettings.getState().values[AUTO] === true) start();
    else if (off) { off(); off = null; }
  };
  sync();
  const unsub = useSettings.subscribe((s, p) => { if (s.values[AUTO] !== p.values[AUTO]) sync(); });
  return () => { unsub(); off?.(); off = null; };
}
