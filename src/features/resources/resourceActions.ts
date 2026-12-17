import { notify } from '@/state/notifications.store';
import { useLayout } from '@/state/layout.store';
import { platformReady } from '@/app/services';
import { createLogger } from '@/core/log';
import { disposeDoc, getDocState, listDocs } from '@/features/editor/service/documents';
import { groupsActions, useGroups } from '@/features/editor/service/groupsStore';
import { LanguageServerManager } from '@/features/lsp/LanguageServerManager';
import { sampleNow } from './monitor';
import { BUILT_IN_DROPPERS, type Dropper } from './droppers';

const log = createLogger('resources');
const MB = 1024 * 1024;

const droppers = new Map<string, Dropper>();

/** Features register cache droppers (return the estimated bytes released); Free Memory runs them all. */
export function registerCacheDropper(name: string, fn: Dropper): () => void {
  droppers.set(name, fn);
  return () => void droppers.delete(name);
}

const nextFrame = (): Promise<void> => new Promise((r) => (document.hidden ? setTimeout(r, 16) : requestAnimationFrame(() => r())));

export function runGcHint(): boolean {
  const g = (globalThis as { gc?: () => void }).gc;
  if (typeof g !== 'function') return false;
  g();
  return true;
}

function visiblePaths(): Set<string> {
  const g = useGroups.getState();
  return new Set(Object.values(g.groups).flatMap((x) => (x.active ? [x.active.toLowerCase()] : [])));
}
function pinnedPaths(): Set<string> {
  return new Set(Object.values(useGroups.getState().groups).flatMap((g) => g.tabs.filter((t) => t.pinned).map((t) => t.path.toLowerCase())));
}

/** Disposes models of clean, unpinned, non-visible tabs. They are re-created (view state preserved) on activation. */
export async function disposeBackgroundModels(olderThanMs = 0): Promise<{ count: number; bytes: number }> {
  const vis = visiblePaths();
  const pin = pinnedPaths();
  const now = Date.now();
  let count = 0;
  let bytes = 0;
  const victims = listDocs().filter((d) => !vis.has(d.path.toLowerCase()) && !pin.has(d.path.toLowerCase()) && !getDocState(d.path)?.dirty && now - d.lastUsed >= olderThanMs);
  for (let i = 0; i < victims.length; i++) {
    const d = victims[i];
    bytes += d.model.getValueLength() * 6; // UTF-16 text + tokens/line-start tables (rough)
    disposeDoc(d.path);
    count++;
    if (i % 4 === 3) await nextFrame();
  }
  return { count, bytes };
}

export interface FreeResult { savedBytes: number; disposedModels: number; summary: string }

/** The “Free Memory” routine: models → registered caches → gc() hint → measure. Work is spread over animation frames. */
export async function freeMemory(): Promise<FreeResult> {
  const totalOf = (s: { app: number; childTotal: number } | null | undefined): number => (s ? s.app + s.childTotal : 0);
  const before = totalOf(await sampleNow());
  const models = await disposeBackgroundModels();
  await nextFrame();
  let cacheBytes = 0;
  for (const [name, fn] of [...Object.entries(BUILT_IN_DROPPERS), ...droppers]) {
    try { cacheBytes += Number(await fn()) || 0; } catch (err) { log.warn(`cache dropper ${name} failed`, err); }
    await nextFrame();
  }
  const gc = runGcHint();
  const caps = (await platformReady).system.capabilities;
  if (!caps.nativeFs) {
    // DEMO: shrink the simulated child processes so the saved figure is visible in the preview.
    const m = await import('@/platform/web/simRegistry');
    m.simRegistry.trim(0.9);
  }
  await nextFrame();
  const after = totalOf(await sampleNow()) || before;
  const measured = before - after;
  const saved = Math.max(measured > 0 ? measured : 0, models.bytes + cacheBytes);
  const summary = `Freed ≈ ${(saved / MB).toFixed(1)} MB (${models.count} editor model${models.count === 1 ? '' : 's'}${`, ${Object.keys(BUILT_IN_DROPPERS).length + droppers.size} caches`}${gc ? ', GC' : ''}).`;
  notify({ kind: 'success', title: 'Free Memory', message: summary, timeoutMs: 4000 });
  return { savedBytes: saved, disposedModels: models.count, summary };
}

/** Runs one registered dropper by name (no-op when its feature was never loaded). */
export async function runDropper(name: string): Promise<number> {
  const fn = droppers.get(name);
  if (!fn) return 0;
  try { return Number(await fn()) || 0; } catch (err) { log.warn(`cache dropper ${name} failed`, err); return 0; }
}

export async function restartLanguageServer(): Promise<void> {
  await LanguageServerManager.restart();
}

/** Closes clean, unpinned tabs that are not active and not among the 5 most recently used. Returns the number of closed tabs. */
export function closeIdleTabs(): number {
  const g = useGroups.getState();
  const recent = new Set(g.mru.slice(0, 5).map((p) => p.toLowerCase()));
  let n = 0;
  for (const grp of Object.values(g.groups)) {
    for (const t of grp.tabs) {
      const k = t.path.toLowerCase();
      if (t.pinned || grp.active === t.path || recent.has(k) || getDocState(t.path)?.dirty) continue;
      groupsActions.closeTab(grp.id, t.path);
      n++;
    }
  }
  return n;
}

export function collapseToolWindows(): void {
  useLayout.getState().hideAll();
}
