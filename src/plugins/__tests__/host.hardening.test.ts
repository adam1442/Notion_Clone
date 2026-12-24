import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { resetDynamicLanguagesForTests } from '@/features/editor/languages/languageRegistry';
import { PluginHost, resetPluginHostForTests } from '../host/pluginHost';
import { builtinManifest, demoModule, makeBuiltin } from '../builtin/__tests__/fixtures/fixtures';
import { baseManifest, buildPackage, FakeEnv } from './helpers';

let env: FakeEnv;
let host: PluginHost;

async function boot(...builtins: ReturnType<typeof makeBuiltin>[]): Promise<void> {
  env = new FakeEnv();
  host = new PluginHost(env);
  builtins.forEach((b) => host.registerBuiltin(b));
  await host.start();
}

const version = (v: string): Uint8Array => buildPackage(baseManifest({ version: v }));
const lazy = () => makeBuiltin(builtinManifest('kekenik.demo', { activationEvents: ['onLanguage:xyz'] }), demoModule([]));

beforeEach(() => resetDynamicLanguagesForTests());
afterEach(() => {
  host?.dispose();
  resetPluginHostForTests();
});

describe('races between enable, disable and activation', () => {
  it('an activation queued behind a disable does not revive the plugin', async () => {
    await boot(lazy());
    const off = host.disable('kekenik.demo');
    const on = host.activate('kekenik.demo').catch(() => undefined);
    await Promise.all([off, on]);
    expect(host.get('kekenik.demo')?.status).toBe('disabled');
    expect(env.liveCount).toBe(0);
  });

  it('50 rapid toggles end in the state of the last click, with nothing leaked', async () => {
    await boot(makeBuiltin(builtinManifest('kekenik.demo', { activationEvents: ['onStartup'] }), demoModule([])));
    env.runIdle();
    for (const last of ['disable', 'enable'] as const) {
      const jobs: Promise<unknown>[] = [];
      for (let i = 0; i < 50; i++) jobs.push(i % 2 ? host.enable('kekenik.demo') : host.disable('kekenik.demo'));
      jobs.push(host[last]('kekenik.demo'));
      await Promise.all(jobs);
      expect(host.get('kekenik.demo')?.status).toBe(last === 'enable' ? 'active' : 'disabled');
      if (last === 'disable') expect(env.liveCount).toBe(0);
    }
    const afterToggles = env.liveCount;
    await host.disable('kekenik.demo');
    await host.enable('kekenik.demo');
    expect(env.liveCount).toBe(afterToggles);
  });
});

describe('failed operations leave the installed plugin working', () => {
  it('an update whose commit fails', async () => {
    await boot();
    await host.install(version('1.0.0'));
    const before = { status: host.get('acme.demo')?.status, live: env.liveCount };
    const rename = env.fs.rename.bind(env.fs);
    env.fs.rename = async (from, to) => {
      if (from.includes('/staging/')) throw new Error('EPERM: file is locked');
      return rename(from, to);
    };
    await expect(host.install(version('1.1.0'))).rejects.toThrow('EPERM');
    expect(host.get('acme.demo')?.version).toBe('1.0.0');
    expect(host.get('acme.demo')?.status).toBe(before.status);
    expect(env.liveCount).toBe(before.live);
  });

  it('a rollback without a previous version', async () => {
    await boot();
    await host.install(version('1.0.0'));
    const live = env.liveCount;
    await expect(host.rollback('acme.demo')).rejects.toThrow();
    expect(env.liveCount).toBe(live);
  });

  it('an uninstall that cannot delete the folder', async () => {
    await boot();
    await host.install(version('1.0.0'));
    const live = env.liveCount;
    const remove = env.fs.remove.bind(env.fs);
    env.fs.remove = async (path, opts) => {
      if (path.includes('/installed/')) throw new Error('EBUSY');
      return remove(path, opts);
    };
    await host.uninstall('acme.demo').catch(() => undefined);
    env.fs.remove = remove;
    const record = host.get('acme.demo');
    if (record) expect(env.liveCount).toBe(live);
    else expect(env.liveCount).toBe(0);
  });
});
