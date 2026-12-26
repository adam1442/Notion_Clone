import { create } from 'zustand';
import { executeAction } from '@/actions/registry';
import { useLayout } from '@/state/layout.store';
import { profilerHost } from '../host/client';
import type { FixAction } from '../model/errors';
import { useProfilerUi } from '../store/uiStore';

/** Lines of the host log while the user looks at them (null = hidden). */
export const useHostLog = create<{ lines: string[] | null; howOpen: boolean }>(() => ({ lines: null, howOpen: false }));

const check = (): void => { void profilerHost.envCheck().catch(() => undefined); };

/** One place that turns a "hint button" of an error card into an IDE action. */
export async function runFix(a: FixAction): Promise<void> {
  switch (a) {
    case 'trust': void executeAction('trust.trustWorkspace'); return;
    case 'locateHost': case 'openSettings': {
      const m = await import('@/features/settings/dialogStore');
      m.useSettingsDialog.getState().show(['Tools', 'Profiler']);
      return;
    }
    case 'showLog': {
      try {
        const r = await profilerHost.request('host.log', { limit: 200 });
        useHostLog.setState({ lines: r.lines.map((l) => `[${l.level}] ${l.message}`) });
      } catch {
        useHostLog.setState({ lines: [] });
      }
      return;
    }
    case 'retry': check(); return;
    case 'restart': void profilerHost.restart().then(check, () => undefined); return;
    case 'openBuild': useLayout.getState().showToolWindow('build'); return;
    case 'openSessions': useProfilerUi.getState().setView('sessions'); return;
    case 'none': return;
  }
}
