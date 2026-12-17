import { dirtyPaths } from '@/features/editor/service/saveService';
import { getSetting } from '@/features/settings/api';
import { setTemplateOverrides } from '@/features/project/templates/library';
import { flushPersistence } from '@/state/persist';
import { installGlobalErrorHandlers } from './globalErrors';
import { platformReady } from './services';
import { installWindowState } from './windowState';

/** Polish layer started after persisted state is loaded: error handlers, flush-on-hide, window state, exit guard. */
export function startPolish(): void {
  installGlobalErrorHandlers();
  installWindowState();
  document.addEventListener('visibilitychange', () => { if (document.hidden) flushPersistence(); });
  window.addEventListener('pagehide', flushPersistence);
  window.addEventListener('beforeunload', (e) => {
    flushPersistence();
    if (getSetting<boolean>('system.confirmExit') && dirtyPaths().length > 0) { e.preventDefault(); e.returnValue = ''; }
  });
  void platformReady.then((p) => p.store.get<Record<string, string>>('templates.overrides')).then((o) => { if (o && typeof o === 'object') setTemplateOverrides(o); });
}

/** Resource management: memory monitor, Power Save, idle disposal, idle preloading. */
export async function startResources(): Promise<void> {
  const [{ resourceMonitor }, { installPowerSave }, { installIdleDisposal }, { installPreload }] = await Promise.all([
    import('@/features/resources/monitor'),
    import('@/features/resources/powerSave'),
    import('@/features/resources/idle'),
    import('@/features/resources/preload'),
  ]);
  installPowerSave();
  resourceMonitor.start();
  installIdleDisposal();
  installPreload();
}
