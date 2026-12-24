import { beforeEach, describe, expect, it } from 'vitest';
import { MemoryFs } from '@/platform/web/memoryFs';
import type { FileSystemService } from '@/platform/types';
import { readKPlugin } from '../packaging/kplugin';
import { PluginDataStore, QuotaExceededError } from '../storage/pluginData';
import { PluginRepository } from '../storage/repository';
import { baseManifest, buildPackage } from './helpers';

const ROOT = 'C:/data/plugins';
type Fsw = { writeBytes: FileSystemService['writeBytes'] };
const text = (b: Uint8Array): string => new TextDecoder().decode(b);

async function install(repo: PluginRepository, version: string, id = 'acme.demo', extra: Record<string, string> = {}) {
  const pkg = await readKPlugin(buildPackage(baseManifest({ id, version }), extra));
  return repo.install(pkg.manifest, pkg.files, { source: 'file' });
}

describe('PluginRepository', () => {
  let fs: MemoryFs;
  let repo: PluginRepository;
  beforeEach(async () => {
    fs = new MemoryFs();
    repo = new PluginRepository(fs, ROOT);
    await repo.init();
  });

  it('creates the documented layout', async () => {
    for (const d of ['installed', 'staging', 'cache', 'data']) expect((await fs.stat(`${ROOT}/${d}`))?.kind).toBe('dir');
  });
  it('installs into installed/<id>/<version> and commits state.json', async () => {
    const st = await install(repo, '1.0.0');
    expect(st).toMatchObject({ id: 'acme.demo', installedVersion: '1.0.0', enabled: true, source: 'file', pinned: false });
    expect(text(await fs.readBytes(`${ROOT}/installed/acme.demo/1.0.0/plugin.json`))).toContain('acme.demo');
    expect(JSON.parse(text(await fs.readBytes(`${ROOT}/state.json`))).plugins['acme.demo'].installedVersion).toBe('1.0.0');
  });
  it('leaves staging empty after a successful install', async () => {
    await install(repo, '1.0.0');
    expect(await fs.readDir(`${ROOT}/staging`)).toEqual([]);
  });
  it('keeps the previous version for rollback and garbage-collects older ones', async () => {
    await install(repo, '1.0.0');
    await install(repo, '1.1.0');
    let st = repo.getState('acme.demo')!;
    expect(st.previousVersion).toBe('1.0.0');
    await install(repo, '1.2.0');
    st = repo.getState('acme.demo')!;
    expect(st).toMatchObject({ installedVersion: '1.2.0', previousVersion: '1.1.0' });
    expect(await repo.versionsOf('acme.demo')).toEqual(['1.1.0', '1.2.0']);
  });
  it('re-installing the same version keeps the rollback target', async () => {
    await install(repo, '1.0.0');
    await install(repo, '1.1.0');
    await install(repo, '1.1.0');
    expect(repo.getState('acme.demo')).toMatchObject({ installedVersion: '1.1.0', previousVersion: '1.0.0' });
  });
  it('rolls back to the previous version', async () => {
    await install(repo, '1.0.0');
    await install(repo, '1.1.0');
    await repo.rollback('acme.demo');
    expect(repo.getState('acme.demo')).toMatchObject({ installedVersion: '1.0.0', previousVersion: undefined });
    expect(await repo.versionsOf('acme.demo')).toEqual(['1.0.0']);
  });
  it('refuses to roll back without a previous version', async () => {
    await install(repo, '1.0.0');
    await expect(repo.rollback('acme.demo')).rejects.toThrow(/no previous version/);
  });
  it('uninstall removes package and data unless keepData', async () => {
    await install(repo, '1.0.0');
    await fs.mkdir(repo.dataDir('acme.demo'), true);
    await fs.writeBytes(`${repo.dataDir('acme.demo')}/store.json`, new Uint8Array([123, 125]));
    await repo.uninstall('acme.demo', { keepData: true });
    expect(await fs.stat(`${ROOT}/installed/acme.demo`)).toBeNull();
    expect(await fs.stat(`${repo.dataDir('acme.demo')}/store.json`)).not.toBeNull();
    await install(repo, '1.0.0');
    await repo.uninstall('acme.demo');
    expect(await fs.stat(repo.dataDir('acme.demo'))).toBeNull();
    expect(repo.getState('acme.demo')).toBeUndefined();
  });
  it('persists state across a restart (new repository instance)', async () => {
    await install(repo, '1.0.0');
    await repo.updateState('acme.demo', { enabled: false, pinned: true });
    const again = new PluginRepository(fs, ROOT);
    await again.init();
    expect(again.getState('acme.demo')).toMatchObject({ enabled: false, pinned: true, installedVersion: '1.0.0' });
    expect((await again.scan())[0].manifest?.id).toBe('acme.demo');
  });
  it('writes state.json atomically (writeBytes is called with atomic: true)', async () => {
    const calls: boolean[] = [];
    const original = (fs as unknown as Fsw).writeBytes.bind(fs);
    (fs as unknown as Fsw).writeBytes = async (p, d, o) => {
      if (p.endsWith('state.json')) calls.push(o?.atomic === true);
      return original(p, d, o);
    };
    await install(repo, '1.0.0');
    expect(calls.length).toBeGreaterThan(0);
    expect(calls.every(Boolean)).toBe(true);
  });
  it('serialises concurrent state saves', async () => {
    await install(repo, '1.0.0');
    await Promise.all([repo.updateState('acme.demo', { pinned: true }), repo.updateState('acme.demo', { enabled: false }), repo.updateState('acme.demo', { pinned: false })]);
    const again = new PluginRepository(fs, ROOT);
    await again.init();
    expect(again.getState('acme.demo')).toMatchObject({ pinned: false, enabled: false });
  });

  describe('crash recovery', () => {
    it('crash after unpacking into staging (before rename): the install never happened', async () => {
      await install(repo, '1.0.0');
      const crashing = new PluginRepository(fs, ROOT);
      await crashing.init();
      const realRename = fs.rename.bind(fs);
      fs.rename = async () => {
        throw new Error('power loss');
      };
      await expect(install(crashing, '1.1.0')).rejects.toThrow('power loss');
      fs.rename = realRename;
      expect((await fs.readDir(`${ROOT}/staging`)).length).toBe(1);
      const restarted = new PluginRepository(fs, ROOT);
      const report = await restarted.init();
      expect(report.purgedStaging).toBe(1);
      expect(restarted.getState('acme.demo')?.installedVersion).toBe('1.0.0');
      expect(await restarted.versionsOf('acme.demo')).toEqual(['1.0.0']);
    });
    it('crash after the rename but before state.json is written: the new folder is an orphan and is removed', async () => {
      await install(repo, '1.0.0');
      const crashing = new PluginRepository(fs, ROOT);
      await crashing.init();
      const realWrite = (fs as unknown as Fsw).writeBytes.bind(fs);
      (fs as unknown as Fsw).writeBytes = async (p, d, o) => {
        if (p.endsWith('state.json')) throw new Error('power loss');
        return realWrite(p, d, o);
      };
      await expect(install(crashing, '1.1.0')).rejects.toThrow('power loss');
      (fs as unknown as Fsw).writeBytes = realWrite;
      expect(await fs.stat(`${ROOT}/installed/acme.demo/1.1.0`)).not.toBeNull();
      const restarted = new PluginRepository(fs, ROOT);
      const report = await restarted.init();
      expect(report.removedOrphans).toContain('acme.demo@1.1.0');
      expect(restarted.getState('acme.demo')?.installedVersion).toBe('1.0.0');
      expect(await restarted.versionsOf('acme.demo')).toEqual(['1.0.0']);
    });
    it('crash during a first install leaves no trace after repair', async () => {
      const realWrite = (fs as unknown as Fsw).writeBytes.bind(fs);
      (fs as unknown as Fsw).writeBytes = async (p, d, o) => {
        if (p.endsWith('state.json')) throw new Error('power loss');
        return realWrite(p, d, o);
      };
      await expect(install(repo, '1.0.0')).rejects.toThrow();
      (fs as unknown as Fsw).writeBytes = realWrite;
      const restarted = new PluginRepository(fs, ROOT);
      await restarted.init();
      expect(restarted.allStates()).toEqual([]);
      expect(await fs.readDir(`${ROOT}/installed`)).toEqual([]);
    });
    it('crash during uninstall (state committed, folders remain) is cleaned up', async () => {
      await install(repo, '1.0.0');
      const crashing = new PluginRepository(fs, ROOT);
      await crashing.init();
      const realRemove = fs.remove.bind(fs);
      fs.remove = async () => {
        throw new Error('power loss');
      };
      // The commit (state.json) succeeded, so the failed folder deletion is not an error for the caller.
      await crashing.uninstall('acme.demo');
      fs.remove = realRemove;
      const restarted = new PluginRepository(fs, ROOT);
      const report = await restarted.init();
      expect(report.removedOrphans).toContain('acme.demo');
      expect(restarted.getState('acme.demo')).toBeUndefined();
    });
    it('a missing package folder rolls back to the previous version', async () => {
      await install(repo, '1.0.0');
      await install(repo, '1.1.0');
      await fs.remove(`${ROOT}/installed/acme.demo/1.1.0`, { recursive: true });
      const restarted = new PluginRepository(fs, ROOT);
      const report = await restarted.init();
      expect(report.rolledBack).toEqual(['acme.demo']);
      expect(restarted.getState('acme.demo')?.installedVersion).toBe('1.0.0');
    });
    it('a missing package folder without a previous version drops the entry', async () => {
      await install(repo, '1.0.0');
      await fs.remove(`${ROOT}/installed/acme.demo`, { recursive: true });
      const restarted = new PluginRepository(fs, ROOT);
      expect((await restarted.init()).dropped).toEqual(['acme.demo']);
      expect(restarted.allStates()).toEqual([]);
    });
    it('a corrupt state.json is moved aside and reported', async () => {
      await fs.writeBytes(`${ROOT}/state.json`, new TextEncoder().encode('{ not json'));
      const restarted = new PluginRepository(fs, ROOT);
      const report = await restarted.init();
      expect(report.corruptState).toBe(true);
      expect(await fs.stat(`${ROOT}/state.json.bad`)).not.toBeNull();
    });
    it('scan reports a tampered manifest as broken instead of throwing', async () => {
      await install(repo, '1.0.0');
      await fs.writeBytes(`${ROOT}/installed/acme.demo/1.0.0/plugin.json`, new TextEncoder().encode('{"schema":1}'));
      const [entry] = await repo.scan();
      expect(entry.manifest).toBeUndefined();
      expect(entry.error).toBeTruthy();
    });
  });
});

describe('PluginDataStore', () => {
  const make = (quota?: number) => {
    const fs = new MemoryFs();
    return { fs, store: new PluginDataStore(fs, `${ROOT}/data/acme.demo`, quota) };
  };
  it('round-trips JSON values, deep-copies them and lists keys', async () => {
    const { store } = make();
    const value = { a: [1, 2, { b: 'سلام' }] };
    await store.set('k', value);
    value.a.push(3);
    expect(await store.get('k')).toEqual({ a: [1, 2, { b: 'سلام' }] });
    expect(await store.keys()).toEqual(['k']);
    await store.delete('k');
    expect(await store.get('k')).toBeUndefined();
  });
  it('persists to disk and reloads', async () => {
    const { fs, store } = make();
    await store.set('n', 42);
    const again = new PluginDataStore(fs, `${ROOT}/data/acme.demo`);
    expect(await again.get('n')).toBe(42);
  });
  it('enforces the quota without corrupting what is stored', async () => {
    const { store } = make(200);
    await store.set('small', 'ok');
    await expect(store.set('big', 'x'.repeat(500))).rejects.toBeInstanceOf(QuotaExceededError);
    expect(await store.get('small')).toBe('ok');
    expect(await store.get('big')).toBeUndefined();
  });
  it('rejects undefined values', async () => expect(make().store.set('k', undefined)).rejects.toThrow(TypeError));
  it('treats a corrupt store file as empty', async () => {
    const { fs, store } = make();
    await fs.mkdir(`${ROOT}/data/acme.demo`, true);
    await fs.writeBytes(`${ROOT}/data/acme.demo/store.json`, new TextEncoder().encode('garbage'));
    expect(await store.keys()).toEqual([]);
  });
  it('serialises concurrent writes', async () => {
    const { fs, store } = make();
    await Promise.all(Array.from({ length: 20 }, (_, i) => store.set(`k${i}`, i)));
    const again = new PluginDataStore(fs, `${ROOT}/data/acme.demo`);
    expect((await again.keys()).length).toBe(20);
  });
});
