import { platform } from '@/app/services';
import { throttle } from '@/core/async';
import { useActiveTasks } from '@/features/dotnet/taskRunner';
import { getSetting } from '@/features/settings/api';
import { dirname, join } from '@/platform/path';
import type { Unsubscribe } from '@/platform/types';
import { classifyGenerated } from './patterns';

/**
 * Refresh of expanded “Generated” nodes. The workspace watcher ignores `obj`, so a dedicated, bounded watcher is started
 * only for projects whose Generated node has been loaded (max 3). It is throttled; a build/run/restore task finishing
 * triggers one refresh too (covers a first build that creates `obj`). Everything stops on workspace change.
 */
const MAX_WATCHERS = 3;
const watchers = new Map<string, Unsubscribe>();
let refresh: ((projectPath?: string) => void) | null = null;
let stopTasks: Unsubscribe | null = null;
let schedule: ((p?: string) => void) | null = null;
let throttleMs = 0;

function scheduler(): (p?: string) => void {
  const ms = Math.max(300, getSetting<number>('generated.refreshThrottleMs') || 1500);
  if (!schedule || ms !== throttleMs) {
    throttleMs = ms;
    schedule = throttle((p?: string) => refresh?.(p), ms);
  }
  return schedule;
}

export function setGeneratedRefresher(fn: (projectPath?: string) => void): void { refresh = fn; }

export function watchGenerated(projectPath: string): void {
  if (!getSetting<boolean>('generated.autoRefresh')) return;
  ensureTaskSubscription();
  if (watchers.has(projectPath)) return;
  if (watchers.size >= MAX_WATCHERS) {
    const oldest = watchers.keys().next().value as string;
    watchers.get(oldest)?.();
    watchers.delete(oldest);
  }
  watchers.set(projectPath, () => undefined); // reserve the slot while the async watch starts
  const obj = join(dirname(projectPath), 'obj');
  void platform().fs.watch(obj, (batch) => {
    if (batch.some((c) => classifyGenerated(c.path, 'Other'))) scheduler()(projectPath);
  }, { ignore: ['ref', 'refint', 'TempPE'] }).then((unsub) => {
    if (watchers.has(projectPath)) watchers.set(projectPath, unsub); else unsub();
  }).catch(() => { /* obj does not exist yet: the task-finished refresh covers the first build */ });
}

function ensureTaskSubscription(): void {
  if (stopTasks) return;
  stopTasks = useActiveTasks.subscribe((s, prev) => {
    const ended = prev.tasks.some((t) => ['build', 'run', 'restore'].includes(t.kind) && !s.tasks.some((x) => x.id === t.id));
    if (ended && getSetting<boolean>('generated.autoRefresh')) scheduler()();
  });
}

export function stopGeneratedWatchers(): void {
  for (const u of watchers.values()) u();
  watchers.clear();
  stopTasks?.();
  stopTasks = null;
}
