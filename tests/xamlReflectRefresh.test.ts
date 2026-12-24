/** Reflection is re-run after a successful build (debounced), and project data is dropped on a workspace switch. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const loads = vi.hoisted(() => ({ calls: [] as (string | undefined)[], cleared: 0 }));
vi.mock('@/features/xaml/reflect/reflectCatalog', () => ({
  loadReflectedCatalogs: async (c: { version: number }, root: string | undefined) => {
    loads.calls.push(root);
    c.version++;
    return { ok: true, types: 1, message: 'ok' };
  },
  clearProjectReflection: () => void loads.cleared++,
}));

import type { BuildResult } from '@/features/build/buildService';
import type { Catalog } from '@/features/xaml/catalog/catalog';
import { AFTER_BUILD_DELAY_MS, createReflectRefresher } from '@/features/xaml/reflect/refresh';

let fire: (r: Partial<BuildResult>) => void;
let changed = 0;
const make = () =>
  createReflectRefresher({
    catalog: { version: 0 } as Catalog,
    root: () => '/ws',
    onBuildFinished: (l) => {
      fire = (r) => l(r as BuildResult);
      return () => undefined;
    },
    onChanged: () => void changed++,
  });

beforeEach(() => {
  vi.useFakeTimers();
  loads.calls = [];
  changed = 0;
});
afterEach(() => vi.useRealTimers());

describe('reflection refresh', () => {
  it('runs once after a burst of successful builds', async () => {
    make();
    for (let i = 0; i < 3; i++) {
      fire({ ok: true, kind: 'build' });
      await vi.advanceTimersByTimeAsync(AFTER_BUILD_DELAY_MS / 2);
    }
    expect(loads.calls).toEqual([]);
    await vi.advanceTimersByTimeAsync(AFTER_BUILD_DELAY_MS);
    expect(loads.calls).toEqual(['/ws']);
    expect(changed).toBe(1);
  });
  it('ignores failed builds, clean and restore', async () => {
    make();
    fire({ ok: false, kind: 'build' });
    fire({ ok: true, kind: 'clean' });
    fire({ ok: true, kind: 'restore' });
    await vi.advanceTimersByTimeAsync(10 * AFTER_BUILD_DELAY_MS);
    expect(loads.calls).toEqual([]);
  });
  it('does nothing on its own, and drops project data as soon as the workspace changes', async () => {
    const r = make();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(loads.calls).toEqual([]);
    r.workspaceChanged();
    expect(loads.cleared).toBe(1);
  });
});
