import { useEffect, useState } from 'react';
import { executeAction } from '@/actions/registry';
import { platform, platformReady } from '@/app/services';
import { notify } from '@/state/notifications.store';
import { useWorkspace } from '@/state/workspace.store';
import { IconButton } from '@/ui/IconButton';
import { menuSeparator, showMenuBelow } from '@/ui/contextMenu';
import { UiIcon } from '@/ui/icons/UiIcon';

const BADGE_COLORS = ['#9B59E8', '#E8743B', '#3C8DEB', '#2FA86B', '#D6477B', '#C79A1F'];

function badgeFor(name: string): { letters: string; color: string } {
  const letters = (name.match(/[\p{L}\p{N}]/gu)?.slice(0, 2).join('') ?? '?').toUpperCase();
  let h = 0;
  for (const ch of name) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return { letters, color: BADGE_COLORS[h % BADGE_COLORS.length] };
}

export function ProjectWidget() {
  const name = useWorkspace((s) => s.name);
  const hasRoot = useWorkspace((s) => s.kind !== 'none');
  const badge = badgeFor(name || 'KC');
  return (
    <button
      className="widget"
      aria-haspopup="menu"
      onClick={(e) =>
        showMenuBelow(e.currentTarget, [
          { id: 'demo', label: 'Open Demo Workspace', icon: 'folder-open', run: () => void executeAction('workspace.openDemo', undefined, 'toolbar') },
          { id: 'slnx', label: 'Open Demo .slnx', run: () => void executeAction('workspace.openDemo.slnx', undefined, 'toolbar') },
          { id: 'proj', label: 'Open Demo Solution-less Project', run: () => void executeAction('workspace.openDemo.project', undefined, 'toolbar') },
          { id: 'plain', label: 'Open Demo Plain Folder', run: () => void executeAction('workspace.openDemo.folder', undefined, 'toolbar') },
          { id: 'folder', label: 'Open Folder…', run: () => void executeAction('workspace.openFolder', undefined, 'toolbar') },
          menuSeparator('s'),
          { id: 'close', label: 'Close Project', disabled: !hasRoot, run: () => void executeAction('workspace.close', undefined, 'toolbar') },
        ])
      }
    >
      <span className="badge" style={{ background: badge.color }}>{badge.letters}</span>
      <span className="widget-label">{name || 'No project'}</span>
      <UiIcon name="chevron-down" size={14} />
    </button>
  );
}

/** The real VCS widget lives in features/git (agent 6). */
export { VcsWidget } from '@/features/git/ui/VcsWidget';

/** The real Run widget lives in features/run (agent 5). */
export { RunWidget } from '@/features/run/RunWidget';

export function WindowControls() {
  const [maximized, setMaximized] = useState(false);
  useEffect(() => {
    let off: (() => void) | undefined;
    let cancelled = false;
    void platformReady.then(async (p) => {
      if (cancelled) return;
      setMaximized(await p.window.isMaximized());
      off = p.window.onMaximizedChange(setMaximized);
    });
    return () => {
      cancelled = true;
      off?.();
    };
  }, []);
  return (
    <div className="winctl-group">
      <button className="winctl" aria-label="Minimize" onClick={() => void platform().window.minimize()}>
        <UiIcon name="minus" size={16} strokeWidth={1.4} />
      </button>
      <button className="winctl" aria-label={maximized ? 'Restore' : 'Maximize'} onClick={() => void platform().window.toggleMaximize()}>
        <UiIcon name={maximized ? 'restore' : 'maximize'} size={14} strokeWidth={1.4} />
      </button>
      <button className="winctl winctl-close" aria-label="Close" onClick={() => void platform().window.close()}>
        <UiIcon name="close" size={16} strokeWidth={1.4} />
      </button>
    </div>
  );
}
