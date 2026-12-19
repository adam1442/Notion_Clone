import { registerFlush } from '@/state/persist';
/**
 * Per-workspace session state lives in the platform KeyValueStore (app data) under `workspace:<hash(path)>`.
 * It is never written into the repository: `.vs/` / `.idea/` style folders pollute git status and fail on read-only checkouts.
 */
import { platformReady } from '@/app/services';
import { debounce } from '@/core/async';
import { normalizeKey } from '@/platform/path';

export type ExplorerViewId = 'solution' | 'files' | 'packages' | 'scratches';

export interface WorkspaceSession {
  v: 1;
  view: ExplorerViewId;
  expanded: string[];
  selected: string[];
  startupProject?: string;
  unloaded: string[];
}

export function hashPath(path: string): string {
  let h = 0x811c9dc5;
  for (const ch of normalizeKey(path)) {
    h ^= ch.codePointAt(0) ?? 0;
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, '0');
}

export const sessionKey = (root: string): string => `workspace:${hashPath(root)}`;
export const EMPTY_SESSION: WorkspaceSession = { v: 1, view: 'solution', expanded: [], selected: [], unloaded: [] };

export async function loadSession(root: string): Promise<WorkspaceSession> {
  try {
    const s = await (await platformReady).store.get<WorkspaceSession>(sessionKey(root));
    return s && s.v === 1 ? { ...EMPTY_SESSION, ...s } : { ...EMPTY_SESSION };
  } catch {
    return { ...EMPTY_SESSION };
  }
}

const writers = new Map<string, (s: WorkspaceSession) => void>();

/** Debounced save (300 ms) per workspace. */
export function saveSession(root: string, session: WorkspaceSession): void {
  let w = writers.get(root);
  if (!w) {
    const fn = debounce((s: WorkspaceSession) => void platformReady.then((p) => p.store.set(sessionKey(root), s)), 300);
    registerFlush(() => fn.flush());
    w = (s) => fn(s);
    writers.set(root, w);
  }
  w(session);
}

export interface LastWorkspace { path: string }
const LAST_KEY = 'workspace:last';

export async function rememberLastWorkspace(path: string): Promise<void> {
  await (await platformReady).store.set<LastWorkspace>(LAST_KEY, { path });
}

export async function readLastWorkspace(): Promise<string | undefined> {
  return (await (await platformReady).store.get<LastWorkspace>(LAST_KEY))?.path;
}

export async function forgetLastWorkspace(): Promise<void> {
  await (await platformReady).store.delete(LAST_KEY);
}
