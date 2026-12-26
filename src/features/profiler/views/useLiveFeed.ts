import { useEffect } from 'react';
import { usePowerSaveOn } from '@/features/resources/powerSave';
import { profilerHost } from '../host/client';
import { liveFeed } from '../store/liveStore';

/**
 * Keeps the host's live subscription open only while `wanted` and the page is visible. Leaving the page (unmount),
 * hiding the window or losing the target sends `live.unsubscribe`: a hidden Live page costs the host nothing.
 * Power Save Mode slows the rate to 3 s.
 */
export function useLiveFeed(pid: number | null, wanted: boolean): void {
  const powerSave = usePowerSaveOn();
  useEffect(() => {
    if (!pid || !wanted) return undefined;
    let on = false;
    const start = (): void => { if (!on && document.visibilityState === 'visible') { on = true; void liveFeed.attach(profilerHost, pid, powerSave ? 3000 : 1000); } };
    const stop = (): void => { if (on) { on = false; void liveFeed.detach(profilerHost); } };
    const onVis = (): void => (document.visibilityState === 'visible' ? start() : stop());
    document.addEventListener('visibilitychange', onVis);
    start();
    return () => { document.removeEventListener('visibilitychange', onVis); stop(); };
  }, [pid, wanted, powerSave]);
}
