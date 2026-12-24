/**
 * When reflected data is (re)loaded: XAML start / "reload catalogs" (deferred), workspace switch (the old project data is
 * dropped at once) and after a successful build. All requests share one debounced timer.
 */
import type { BuildResult } from '@/features/build/buildService';
import type { Catalog } from '../catalog/catalog';
import { clearProjectReflection, loadReflectedCatalogs } from './reflectCatalog';

export const AFTER_BUILD_DELAY_MS = 1500;

export interface ReflectRefresherDeps {
  catalog: Catalog;
  root(): string | undefined;
  /** Returns an unsubscribe function. */
  onBuildFinished(listener: (r: BuildResult) => void): () => void;
  /** The catalog changed: diagnostics are stale. */
  onChanged(): void;
  log?(message: string): void;
}

export interface ReflectRefresher {
  schedule(delayMs: number): void;
  workspaceChanged(): void;
  dispose(): void;
}

export function createReflectRefresher(deps: ReflectRefresherDeps): ReflectRefresher {
  let timer: ReturnType<typeof setTimeout> | undefined;

  const run = async (): Promise<void> => {
    const before = deps.catalog.version;
    const r = await loadReflectedCatalogs(deps.catalog, deps.root());
    deps.log?.(`xaml reflect: ${r.message}`);
    if (deps.catalog.version !== before) deps.onChanged();
  };

  const schedule = (delayMs: number): void => {
    if (timer !== undefined) clearTimeout(timer);
    timer = setTimeout(() => {
      timer = undefined;
      void run();
    }, delayMs);
  };

  const unsubscribe = deps.onBuildFinished((r) => {
    // only a build changes the assemblies (a clean or restore must not take the known types away)
    if (r.ok && (r.kind === 'build' || r.kind === 'rebuild')) schedule(AFTER_BUILD_DELAY_MS);
  });

  return {
    schedule,
    workspaceChanged() {
      const before = deps.catalog.version;
      clearProjectReflection(deps.catalog);
      if (deps.catalog.version !== before) deps.onChanged();
    },
    dispose() {
      if (timer !== undefined) clearTimeout(timer);
      unsubscribe();
    },
  };
}
