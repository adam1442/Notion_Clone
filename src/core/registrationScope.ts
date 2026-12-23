import type { Disposable } from '@/platform/types';

/**
 * Registration scope: lets a built-in plugin capture *everything* its feature registers while `activate()` runs,
 * without touching each of the feature's `registerAction(...)` / `toolWindows.register(...)` calls.
 *
 * Registries call `track(...)` with the disposer of what they just registered. Outside a scope that is a no-op, so
 * existing callers (core features, tests) behave exactly as before. Inside `runInScope(store, fn)` the disposer is
 * added to `store` (normally the plugin's `ctx.subscriptions`), which the host disposes on disable / deactivate.
 *
 * Scopes only cover the *synchronous* part of `fn`. Code that registers after an `await` must grab the store first
 * (`currentScope()`) and re-enter it with `runInScope` — see `ownLater` below.
 */
export interface ScopeStore {
  add<T extends Disposable>(d: T): T;
  readonly disposed?: boolean;
}

let current: ScopeStore | null = null;

export function runInScope<T>(store: ScopeStore, fn: () => T): T {
  const previous = current;
  current = store;
  try {
    return fn();
  } finally {
    current = previous;
  }
}

export function currentScope(): ScopeStore | null {
  return current;
}

/** Registers `d` with the active scope (if any) and returns it unchanged. */
export function track<T extends Disposable>(d: T): T {
  current?.add(d);
  return d;
}

/** Same for a bare cleanup function (`Emitter.event`, zustand `subscribe`, `onDidChange` return one). */
export function trackFn<T extends () => void>(fn: T): T {
  current?.add({ dispose: () => fn() });
  return fn;
}

/**
 * Wraps a callback so that it re-enters the *current* scope when it runs later (e.g. inside `.then(...)`).
 * If the scope was disposed in the meantime the callback is skipped — a plugin that was disabled while its
 * lazy chunk was loading must not register anything afterwards.
 */
export function ownLater<A extends unknown[]>(fn: (...args: A) => void): (...args: A) => void {
  const scope = current;
  if (!scope) return fn;
  return (...args: A) => {
    if (scope.disposed) return;
    runInScope(scope, () => fn(...args));
  };
}

/**
 * For registrations that happen after an `await`: capture the scope now, hand the disposable over later.
 * When the scope is already disposed the store disposes the late registration immediately (DisposableStore semantics).
 * Outside a scope the disposable is simply returned (nobody owns it, same as before the plugin migration).
 */
export function adopter(): <T extends Disposable>(d: T) => T {
  const scope = current;
  return (d) => {
    scope?.add(d);
    return d;
  };
}
