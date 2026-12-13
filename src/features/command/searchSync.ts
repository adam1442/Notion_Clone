import { useDatabaseStore } from '@/store/databaseStore';
import { useWorkspaceStore } from '@/store/workspaceStore';
import { getSearchClient } from './searchClient';

const SYNC_DEBOUNCE_MS = 600;

/**
 * Keeps the worker's index in step with the stores: one reconcile after boot (cheap when the persisted
 * index is current: only stamps are compared), then a debounced reconcile whenever pages or database
 * schemas change. Returns a stop function.
 */
export function startSearchSync(): () => void {
  const client = getSearchClient();
  let timer: ReturnType<typeof setTimeout> | null = null;
  const reconcile = (): void => {
    timer = null;
    client.sync(useWorkspaceStore.getState().pages, useDatabaseStore.getState().metas);
  };
  const schedule = (): void => {
    if (timer !== null) clearTimeout(timer);
    timer = setTimeout(reconcile, SYNC_DEBOUNCE_MS);
  };
  const stopPages = useWorkspaceStore.subscribe((state, previous) => {
    if (state.pages !== previous.pages) schedule();
  });
  const stopMetas = useDatabaseStore.subscribe((state, previous) => {
    if (state.metas !== previous.metas) schedule();
  });
  void client.ready.then(reconcile);
  return () => {
    stopPages();
    stopMetas();
    if (timer !== null) clearTimeout(timer);
  };
}
