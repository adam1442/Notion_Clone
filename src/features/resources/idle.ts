import { setVisibleInterval } from '@/core/async';
import { getSetting } from '@/features/settings/api';
import { disposeBackgroundModels, runDropper } from './resourceActions';
import { createLogger } from '@/core/log';

const log = createLogger('idle');

/**
 * Idle disposal: every minute (and only while the window is visible) models of background tabs unused for
 * `memory.idleMinutes` are released. Hidden tool windows are never mounted (ToolWindowHost), Git caches use TTLs,
 * and every timer in the app uses `setVisibleInterval` so nothing runs while `document.hidden`.
 */
export function installIdleDisposal(): () => void {
  return setVisibleInterval(() => {
    if (!getSetting<boolean>('memory.idleDispose')) return;
    const minutes = getSetting<number>('memory.idleMinutes');
    void runDropper('terminal');
    void disposeBackgroundModels(minutes * 60_000).then((r) => { if (r.count) log.info(`idle-disposed ${r.count} model(s)`); });
  }, 60_000);
}
