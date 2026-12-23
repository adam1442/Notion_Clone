import { Emitter } from '@/core/events';
import { createLogger } from '@/core/log';
import { toDisposable } from '@/core/disposable';
import { track } from '@/core/registrationScope';
import type { Disposable } from '@/platform/types';
import { notify } from '@/state/notifications.store';
import { contextKeys } from './contextKeys';
import type { ActionContext, ActionDescriptor } from './types';
import { useActionUsage } from './usageStore';

const log = createLogger('actions');
const actions = new Map<string, ActionDescriptor>();
/**
 * First-registration rank per action id. `listActions()` is ordered by it, so an action of a plugin that is disabled and
 * enabled again returns to its ORIGINAL place (menus order equal `order` values by list position).
 */
const rankById = new Map<string, number>();
let sortedCache: ActionDescriptor[] | null = null;
const changed = new Emitter<void>();
let shortcutResolver: (id: string) => string | undefined = (id) => actions.get(id)?.defaultKeys?.[0];

export const onDidChangeActions = changed.event;

export function registerAction(a: ActionDescriptor): Disposable {
  if (!rankById.has(a.id)) rankById.set(a.id, rankById.size);
  actions.set(a.id, a);
  sortedCache = null;
  changed.fire();
  return track(
    toDisposable(() => {
      if (actions.get(a.id) === a) actions.delete(a.id);
      sortedCache = null;
      changed.fire();
    }),
  );
}

export function getAction(id: string): ActionDescriptor | undefined {
  return actions.get(id);
}

export function listActions(): ActionDescriptor[] {
  sortedCache ??= Array.from(actions.values()).sort((a, b) => (rankById.get(a.id) ?? 0) - (rankById.get(b.id) ?? 0));
  return sortedCache.slice();
}

/** The keymap module installs the real resolver (active scheme + user overrides). */
export function setShortcutResolver(fn: (id: string) => string | undefined): void {
  shortcutResolver = fn;
}

/** First keybinding of an action in the active scheme, for tooltips and menus. */
export function shortcutOf(id: string): string | undefined {
  return shortcutResolver(id);
}

/** Optional veto (Workspace Trust): returns what is being blocked, or null. Registered by features/trust/register.ts. */
let actionGate: ((id: string) => string | null) | null = null;
export function setActionGate(fn: ((id: string) => string | null) | null): void {
  actionGate = fn;
}

export function isActionEnabled(a: ActionDescriptor, ctx: ActionContext = { source: 'api' }): boolean {
  if (!contextKeys.evaluate(a.when)) return false;
  if (actionGate?.(a.id)) return false;
  try {
    return a.enabled ? a.enabled(ctx) : true;
  } catch {
    return false;
  }
}

export function isActionChecked(a: ActionDescriptor, ctx: ActionContext = { source: 'api' }): boolean {
  try {
    return a.checked ? a.checked(ctx) : false;
  } catch {
    return false;
  }
}

export async function executeAction(id: string, args?: unknown, source: ActionContext['source'] = 'api'): Promise<boolean> {
  const a = actions.get(id);
  if (!a) {
    log.warn(`unknown action ${id}`);
    return false;
  }
  const ctx: ActionContext = { source, args };
  const blocked = actionGate?.(id);
  if (blocked) {
    void import('@/features/trust/trustCore').then((m) => m.notifyRestricted(blocked));
    return false;
  }
  if (!isActionEnabled(a, ctx)) return false;
  if (source !== 'api') useActionUsage.getState().record(id);
  try {
    await a.run(ctx, args);
    return true;
  } catch (err) {
    log.error(`action ${id} failed`, err);
    notify({ kind: 'error', title: `${a.title} failed`, message: err instanceof Error ? err.message : String(err) });
    return false;
  }
}
