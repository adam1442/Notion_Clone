/**
 * Thin, always-loaded facade used by other features (Explorer, Git, workspace edits, cleanup).
 * Everything heavy is imported on demand so Local History costs nothing until something is actually snapshotted.
 * Every call is best-effort: a failing snapshot must never block the operation it protects.
 */
const safe = (p: Promise<unknown>): Promise<void> => p.then(() => undefined, () => undefined);

/**
 * True while the built-in plugin `kekenik.history` is active. Core code (Explorer, Git, workspace edits) always calls
 * these hooks; when the plugin is disabled they become no-ops instead of snapshotting with unregistered settings.
 */
let active = false;
export function setHistoryHooksActive(on: boolean): void {
  active = on;
}
const inactive = (): boolean => !active;

export const historyHooks = {
  /** Snapshot the given files (dirty buffer or disk content) before a risky operation. Awaitable (urgent). */
  beforeOperation(label: string, paths: string[]): Promise<void> {
    if (inactive() || paths.length === 0) return Promise.resolve();
    return safe(import('./service').then((m) => m.snapshotPaths(paths, 'before', { label, urgent: true })));
  },
  /** Explorer delete: keeps the last version of every text file below `paths` and writes deletion markers. */
  beforeDelete(paths: string[]): Promise<void> {
    if (inactive()) return Promise.resolve();
    return safe(import('./hookImpl').then((m) => m.beforeDelete(paths)));
  },
  afterMove(oldPath: string, newPath: string): Promise<void> {
    if (inactive()) return Promise.resolve();
    return safe(import('./hookImpl').then((m) => m.afterMove(oldPath, newPath)));
  },
  beforeGit(root: string, opType: string): Promise<void> {
    if (inactive()) return Promise.resolve();
    return safe(import('./hookImpl').then((m) => m.beforeGit(root, opType)));
  },
};
