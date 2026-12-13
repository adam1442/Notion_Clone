import { lensEnabled } from '@/core/lib/glass';
import { useUiStore } from '@/store/uiStore';
import { startGlassController } from './controller';
import { MEDIA, prefersReducedMotion, readGlassEnv } from './env';
import { startPerfGuard } from './perfGuard';
import { useGlassStore } from './glassStore';

/**
 * Boot + live wiring of the glass system. Everything visual keys off `<html data-glass>` ONLY;
 * this module is the single writer of that attribute (ADR-0008).
 */
let started = false;

export function initGlass(): void {
  if (started || typeof document === 'undefined') return;
  started = true;
  const root = document.documentElement;
  const store = useGlassStore;
  store.getState().setEnv(readGlassEnv());

  // Platform signals can change while the app runs (OS accessibility toggles, motion setting).
  for (const media of [MEDIA.forcedColors, MEDIA.reducedTransparency, MEDIA.contrastMore]) {
    window.matchMedia(media).addEventListener('change', () => {
      store.getState().setEnv(readGlassEnv());
    });
  }

  let stopController: (() => void) | null = null;
  let stopGuard: (() => void) | null = null;
  let controllerKey = '';

  const apply = (): void => {
    const { mode, env, ambient, preference } = store.getState();
    root.dataset['glass'] = mode;
    root.dataset['ambient'] = mode === 'off' ? 'off' : ambient;

    const lens = lensEnabled(mode, env);
    const light = mode === 'full' && !prefersReducedMotion();
    const key = `${lens}|${light}`;
    if (key !== controllerKey) {
      stopController?.();
      stopController = lens || light ? startGlassController({ lens, pointerLight: light }) : null;
      controllerKey = key;
    }

    // The guard only watches `auto`: an explicit user choice is never overridden.
    const wantGuard = preference === 'auto' && mode !== 'off';
    if (wantGuard && !stopGuard) {
      stopGuard = startPerfGuard(
        () => store.getState().mode,
        () => {
          const next = store.getState().mode === 'full' ? 'reduced' : 'off';
          store.getState().setCap(next);
          useUiStore.getState().pushToast({
            key: 'glass.perfReduced',
            tone: 'info',
            action: {
              labelKey: 'glass.revert',
              run: () => {
                store.getState().setPreference('full');
              },
            },
          });
        },
      );
    } else if (!wantGuard && stopGuard) {
      stopGuard();
      stopGuard = null;
    }
  };

  store.subscribe(apply);
  apply();

  // Ambient drift is paused while the window is hidden or unfocused (battery + GPU).
  const syncPaused = (): void => {
    root.dataset['ambientPaused'] = document.hidden || !document.hasFocus() ? '1' : '0';
  };
  document.addEventListener('visibilitychange', syncPaused);
  window.addEventListener('focus', syncPaused);
  window.addEventListener('blur', syncPaused);
  syncPaused();
}
