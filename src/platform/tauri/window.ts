import type { Unsubscribe, WindowService } from '../types';
import { toError } from './core';

type WindowApi = typeof import('@tauri-apps/api/window');
let apiPromise: Promise<WindowApi> | undefined;
export const loadWindowApi = (): Promise<WindowApi> => (apiPromise ??= import('@tauri-apps/api/window'));

const current = async () => (await loadWindowApi()).getCurrentWindow();

async function call<T>(f: (w: Awaited<ReturnType<typeof current>>) => Promise<T>): Promise<T> {
  try {
    return await f(await current());
  } catch (e) {
    throw toError(e);
  }
}

/** Custom window chrome (decorations are off). Double-click-to-maximize on drag regions is built into Tauri. */
export class TauriWindow implements WindowService {
  minimize(): Promise<void> {
    return call((w) => w.minimize());
  }

  toggleMaximize(): Promise<void> {
    return call((w) => w.toggleMaximize());
  }

  close(): Promise<void> {
    return call((w) => w.close()); // goes through onCloseRequested (unsaved-changes guard in shell.ts)
  }

  isMaximized(): Promise<boolean> {
    return call((w) => w.isMaximized());
  }

  setTitle(t: string): Promise<void> {
    return call((w) => w.setTitle(t));
  }

  /** Maximize/restore (button, double-click, Win+Up, snapping, dragging a maximized window) all produce a resize. */
  onMaximizedChange(cb: (m: boolean) => void): Unsubscribe {
    let disposed = false;
    let unlisten: (() => void) | undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let last: boolean | undefined;
    const check = (w: Awaited<ReturnType<typeof current>>): void => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        void w.isMaximized().then((m) => {
          if (!disposed && m !== last) {
            last = m;
            cb(m);
          }
        });
      }, 60);
    };
    void current().then(async (w) => {
      const off = await w.onResized(() => check(w));
      if (disposed) off();
      else unlisten = off;
    });
    return () => {
      disposed = true;
      clearTimeout(timer);
      unlisten?.();
    };
  }
}
