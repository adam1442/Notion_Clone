// @vitest-environment jsdom
import fs from 'node:fs';
import path from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { DisposableStore } from '@/core/disposable';
import type { PluginContext } from '@/plugins/api/types';
import { BUILTIN_PLUGINS } from '@/plugins/builtin/catalog';
import { collectRegistrySnapshot, type RegistrySnapshot } from './registrySnapshot';
import { diffSnapshots, isEmptyDiff } from './snapshotDiff';

/**
 * Safety net of the "strangler" migration (docs/plugins/MIGRATION.md):
 *  1. core registrations + all built-in plugins activated  ==  golden snapshot taken from `main` (before the migration);
 *  2. disposing every plugin gives back EXACTLY the core-only state (no leaked action, window, listener, setting …);
 *  3. each plugin on its own: disabling removes only things, enabling brings the identical set back.
 */
const golden = JSON.parse(fs.readFileSync(path.join(__dirname, 'golden/registries.main.json'), 'utf8')) as RegistrySnapshot;

// The golden file is the picture of `main`; plugins that are new features (not migrations) have their own leak test.
const MIGRATED = BUILTIN_PLUGINS.filter((p) => (p.manifest as { id: string }).id !== 'kekenik.glsl-shader-tools');

interface Active {
  id: string;
  store: DisposableStore;
}

async function activate(plugin: (typeof MIGRATED)[number]): Promise<Active> {
  const loaded = await plugin.load();
  const mod = 'default' in loaded ? loaded.default : loaded;
  const store = new DisposableStore();
  await mod.activate({ subscriptions: store } as unknown as PluginContext<unknown>);
  return { id: (plugin.manifest as { id: string }).id, store };
}

/** Some registrations finish in a `.then()` after a dynamic import (search providers …). */
const settle = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 30));

let core: RegistrySnapshot;
let all: RegistrySnapshot;
let active: Active[] = [];

beforeAll(async () => {
  await import('./coreRegisters');
  core = collectRegistrySnapshot();
  for (const plugin of MIGRATED) active.push(await activate(plugin));
  await settle();
  all = collectRegistrySnapshot();
}, 170_000);

describe('built-in plugin migration', () => {
  it('bootstrap.ts imports exactly the core registrations listed in tests/coreRegisters.ts', () => {
    const imports = (file: string): string[] => fs.readFileSync(file, 'utf8').split('\n').filter((l) => /^import '@\/.*register';/.test(l)).map((l) => l.replace(/;.*$/, ''));
    expect(imports(path.join(__dirname, '../src/app/bootstrap.ts'))).toEqual(imports(path.join(__dirname, 'coreRegisters.ts')));
  });

  it('all plugins enabled is identical to main (golden snapshot)', () => {
    // Deliberate update after adding actions/menus/windows: KK_WRITE_GOLDEN=1 npx vitest run tests/registries.golden.test.ts
    if (process.env.KK_WRITE_GOLDEN) fs.writeFileSync(path.join(__dirname, 'golden/registries.main.json'), `${JSON.stringify(all, null, 2)}\n`);
    const diff = diffSnapshots(process.env.KK_WRITE_GOLDEN ? all : golden, all);
    expect(diff).toEqual({ added: [], removed: [], changed: [] });
    expect(all).toEqual(golden);
  });

  it('every plugin has a manifest, icon and README and a unique id', () => {
    const ids = MIGRATED.map((p) => (p.manifest as { id: string }).id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids.length).toBeGreaterThanOrEqual(12);
    for (const p of MIGRATED) {
      expect(p.assets.icon).toContain('currentColor');
      expect(p.assets.readme.length).toBeGreaterThan(200);
    }
  });

  it.each(MIGRATED.map((p) => [(p.manifest as { id: string }).id]))('%s: disable removes only its own entries, enable restores them', async (id) => {
    const index = active.findIndex((a) => a.id === id);
    active[index].store.dispose();
    await settle();
    const without = collectRegistrySnapshot();
    const removal = diffSnapshots(all, without);
    expect(removal.added).toEqual([]);
    expect(removal.removed.length + removal.changed.length).toBeGreaterThan(0);

    active[index] = await activate(MIGRATED.find((p) => (p.manifest as { id: string }).id === id)!);
    await settle();
    const again = diffSnapshots(all, collectRegistrySnapshot());
    expect(again).toEqual({ added: [], removed: [], changed: [] });
  }, 60_000);

  it('disposing all plugins leaves exactly the core-only state (nothing leaks)', async () => {
    for (const a of active) a.store.dispose();
    active = [];
    await settle();
    const diff = diffSnapshots(core, collectRegistrySnapshot());
    expect(diff).toEqual({ added: [], removed: [], changed: [] });
  });
});
