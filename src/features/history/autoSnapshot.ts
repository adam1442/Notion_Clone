import { autoSnapshotDue, DEFAULT_POLICY } from '@/core/versions/policy';
import type { ID, Page } from '@/core/model/types';
import { useFeaturesStore } from '@/store/featuresStore';
import { useWorkspaceStore } from '@/store/workspaceStore';
import { snapshotService } from './service';

/**
 * Automatic page snapshots (policy: core/versions/policy.ts). A page is snapshotted once it has been idle for
 * `idleMs` after an edit, at most once per `minAutoIntervalMs`. Change detection compares the `content`
 * object identity (the store replaces it on every saved edit and never mutates it), so watching 10k pages costs
 * a pointer comparison each. The very first edit of a page also stores the PRE-edit content as a baseline, so
 * even the first change can be undone from history.
 */
export function startAutoSnapshots(): () => void {
  const known = new Map<ID, unknown>();
  const timers = new Map<ID, ReturnType<typeof setTimeout>>();
  let stopped = false;
  const enabled = (): boolean => useFeaturesStore.getState().flags.history;

  const fire = async (id: ID): Promise<void> => {
    timers.delete(id);
    if (stopped || !enabled()) return;
    const page = useWorkspaceStore.getState().pages[id];
    if (!page || page.content === null) return;
    const now = Date.now();
    const lastAuto = (await snapshotService.list(id)).find((m) => m.kind === 'auto')?.createdAt ?? null;
    if (!autoSnapshotDue(lastAuto, now)) {
      const wait = DEFAULT_POLICY.minAutoIntervalMs - (now - (lastAuto ?? 0));
      timers.set(id, setTimeout(() => void fire(id), Math.max(wait, 1000)));
      return;
    }
    await snapshotService.capture(page, 'auto', '', now).catch(() => undefined);
  };

  const schedule = (id: ID): void => {
    clearTimeout(timers.get(id));
    timers.set(id, setTimeout(() => void fire(id), DEFAULT_POLICY.idleMs));
  };

  const baseline = async (page: Page, previous: unknown): Promise<void> => {
    if (previous === null || previous === undefined) return;
    if ((await snapshotService.list(page.id)).length > 0) return;
    await snapshotService.capture({ id: page.id, title: page.title, content: previous }, 'auto', '', Date.now() - 1).catch(() => undefined);
  };

  const scan = (pages: Record<ID, Page>): void => {
    for (const page of Object.values(pages)) {
      if (!known.has(page.id)) {
        known.set(page.id, page.content);
        continue;
      }
      const previous = known.get(page.id);
      if (previous === page.content) continue;
      known.set(page.id, page.content);
      if (!enabled() || page.content === null) continue;
      void baseline(page, previous).then(() => schedule(page.id));
    }
  };

  const unsubscribe = useWorkspaceStore.subscribe((state) => scan(state.pages));
  scan(useWorkspaceStore.getState().pages);
  return () => {
    stopped = true;
    unsubscribe();
    for (const timer of timers.values()) clearTimeout(timer);
  };
}
