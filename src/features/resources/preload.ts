import { scheduleIdle } from '@/core/async';
import { getSetting } from '@/features/settings/api';
import { isPowerSave } from './powerSave';
import { useWorkspace } from '@/state/workspace.store';

/** Preloads heavy chunks one at a time when idle. Skipped entirely in Power Save Mode or with data-saver on. */
export function installPreload(): void {
  const jobs: (() => Promise<unknown>)[] = [
    () => import('@/features/welcome/NewSolutionDialog'),
    () => import('@/features/settings/SettingsDialog'),
    () => (useWorkspace.getState().kind === 'none' ? Promise.resolve() : import('@/features/editor/monaco/loader').then((m) => m.loadMonaco())),
  ];
  const conn = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
  const next = (i: number): void => {
    if (i >= jobs.length || isPowerSave() || conn?.saveData || !getSetting<boolean>('experimental.idlePreload')) return;
    scheduleIdle(() => void jobs[i]().catch(() => undefined).finally(() => next(i + 1)), 4000);
  };
  next(0);
}
