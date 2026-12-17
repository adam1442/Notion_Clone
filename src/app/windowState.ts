import { debounce } from '@/core/async';
import { registerFlush } from '@/state/persist';
import { platformReady } from './services';

/**
 * Window geometry persistence. Integration point for agent 9: the Tauri shell reads `loadWindowState()` before showing the
 * window (set size/position/maximized) and calls `saveWindowState()` on move/resize/maximize events. In the browser only
 * the inner size is meaningful.
 */
export interface WindowState { width: number; height: number; x: number; y: number; maximized: boolean }
export const WINDOW_STATE_KEY = 'window.state';

export async function loadWindowState(): Promise<WindowState | undefined> {
  return (await platformReady).store.get<WindowState>(WINDOW_STATE_KEY);
}

export async function saveWindowState(s: WindowState): Promise<void> {
  await (await platformReady).store.set(WINDOW_STATE_KEY, s);
}

export function installWindowState(): () => void {
  const snapshot = async (): Promise<void> => {
    const p = await platformReady;
    await saveWindowState({ width: window.innerWidth, height: window.innerHeight, x: window.screenX, y: window.screenY, maximized: await p.window.isMaximized().catch(() => false) });
  };
  const save = debounce(() => void snapshot(), 500);
  registerFlush(() => save.flush());
  window.addEventListener('resize', save, { passive: true });
  return () => window.removeEventListener('resize', save);
}
