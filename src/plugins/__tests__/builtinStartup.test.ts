import { afterEach, describe, expect, it } from 'vitest';
import { runInScope, track } from '@/core/registrationScope';
import { DisposableStore, toDisposable } from '@/core/disposable';
import { PluginHost, resetPluginHostForTests } from '../host/pluginHost';
import type { PluginModule } from '../api/types';
import { builtinManifest, makeBuiltin } from '../builtin/__tests__/fixtures/fixtures';
import { FakeEnv } from './helpers';

let host: PluginHost | undefined;
afterEach(() => {
  host?.dispose();
  host = undefined;
  resetPluginHostForTests();
});

/** A module in the style of the migrated features: registers through a scope-aware registry, never keeps a handle. */
const recordingModule = (name: string, log: string[], live: Set<string>): PluginModule<unknown> => ({
  activate(ctx) {
    log.push(name);
    runInScope(ctx.subscriptions, () => {
      live.add(name);
      track(toDisposable(() => live.delete(name)));
    });
  },
});

describe('built-in plugin startup (feature migration)', () => {
  it('eagerStartup activates onStartup plugins in registration order before start() resolves', async () => {
    const order: string[] = [];
    const live = new Set<string>();
    host = new PluginHost(new FakeEnv());
    for (const name of ['c', 'a', 'b']) host.registerBuiltin(makeBuiltin(builtinManifest(`kekenik.${name}`), recordingModule(name, order, live)));
    await host.start({ eagerStartup: true });
    expect(order).toEqual(['c', 'a', 'b']);
    expect([...live].sort()).toEqual(['a', 'b', 'c']);
  });

  it('without eagerStartup nothing is activated before idle', async () => {
    const order: string[] = [];
    host = new PluginHost(new FakeEnv());
    host.registerBuiltin(makeBuiltin(builtinManifest('kekenik.a'), recordingModule('a', order, new Set())));
    await host.start();
    expect(order).toEqual([]);
  });

  it('disable disposes the scoped registrations; enable activates the plugin again immediately', async () => {
    const order: string[] = [];
    const live = new Set<string>();
    host = new PluginHost(new FakeEnv());
    host.registerBuiltin(makeBuiltin(builtinManifest('kekenik.a'), recordingModule('a', order, live)));
    await host.start({ eagerStartup: true });
    expect(live.has('a')).toBe(true);

    await host.disable('kekenik.a');
    expect(live.has('a')).toBe(false);

    await host.enable('kekenik.a');
    expect(live.has('a')).toBe(true);
    expect(order).toEqual(['a', 'a']);
  });

  it('a failing plugin does not stop the others', async () => {
    const order: string[] = [];
    const live = new Set<string>();
    host = new PluginHost(new FakeEnv());
    host.registerBuiltin(makeBuiltin(builtinManifest('kekenik.bad'), { activate: () => { throw new Error('boom'); } }));
    host.registerBuiltin(makeBuiltin(builtinManifest('kekenik.good'), recordingModule('good', order, live)));
    await host.start({ eagerStartup: true });
    expect(live.has('good')).toBe(true);
  });
});

describe('registration scope', () => {
  it('a registration made after the scope was disposed is disposed immediately (adopter)', async () => {
    const { adopter } = await import('@/core/registrationScope');
    const store = new DisposableStore();
    const adopt = runInScope(store, () => adopter());
    store.dispose();
    let disposed = false;
    adopt(toDisposable(() => { disposed = true; }));
    expect(disposed).toBe(true);
  });

  it('outside a scope track() is a no-op', () => {
    let disposed = false;
    track(toDisposable(() => { disposed = true; }));
    expect(disposed).toBe(false);
  });
});
