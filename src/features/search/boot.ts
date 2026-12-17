import { hydrateActionUsage } from '@/actions/usageStore';
import { hydrateKeymap } from '@/actions/keymap/keymap';
import { installContextKeySync } from '@/actions/contextSync';
import { installMonacoKeymap } from '@/actions/monacoKeymap';
import { EditorService } from '@/features/editor/service/EditorService';
import { hydrateRecentWorkspaces, installRecentTracker } from '@/state/recentWorkspaces.store';
import { hydrateNav, installNavTracking } from './navHistory';
import { installTodoWatcher } from './panels/todoStore';
import { registerSearchActions } from './register';

let started = false;

/** Synchronous registrations (actions + menus). Idempotent. */
export function registerSearchFeature(): void {
  if (started) return;
  started = true;
  registerSearchActions();
}

/** Async part: persisted state + long-lived listeners. Nothing here touches the disk or scans files. */
export async function startSearchFeature(): Promise<void> {
  await Promise.all([hydrateKeymap(), hydrateActionUsage(), hydrateNav(), hydrateRecentWorkspaces()]);
  installContextKeySync();
  installNavTracking();
  installRecentTracker();
  installTodoWatcher();
  EditorService.registerEditorContribution((_ed, monaco) => { installMonacoKeymap(monaco); });
}
