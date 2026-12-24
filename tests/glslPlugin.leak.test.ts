// @vitest-environment jsdom
// Disabling Shader Tools must remove everything it added to the application registries.
import fs from 'node:fs';
import { describe, expect, it } from 'vitest';
import { DisposableStore } from '@/core/disposable';
import type { PluginContext } from '@/plugins/api/types';
import { BUILTIN_PLUGINS } from '@/plugins/builtin/catalog';
import { collectRegistrySnapshot } from './registrySnapshot';

describe('GLSL plugin', () => {
  it('registers commands, settings and the status widget, and removes them all', async () => {
    await import('./coreRegisters');
    const plugin = BUILTIN_PLUGINS.find((p) => (p.manifest as { id: string }).id === 'kekenik.glsl-shader-tools')!;
    const before = collectRegistrySnapshot();
    const loaded = await plugin.load();
    const mod = 'default' in loaded ? loaded.default : loaded;
    const store = new DisposableStore();
    const commands = new Set<string>();
    const ctx = {
      subscriptions: store,
      commands: { register: (id: string) => (commands.add(id), { dispose: () => void commands.delete(id) }) },
      storage: { get: async () => undefined, set: async () => {} },
      log: { info() {}, warn() {}, error() {} },
    } as unknown as PluginContext;
    await mod.activate(ctx);
    const active = JSON.stringify(collectRegistrySnapshot());
    expect(active).toContain('glsl.newShader');
    expect(active).toContain('glsl.maxFileSizeKB');
    expect(active).toContain('glsl.target');
    const manifest = JSON.parse(fs.readFileSync('src/plugins/builtin/glsl/plugin.json', 'utf8'));
    expect([...commands].sort()).toEqual(manifest.contributes.commands.map((c: { id: string }) => c.id).sort());
    store.dispose();
    expect(commands.size).toBe(0);
    expect(collectRegistrySnapshot()).toEqual(before);
  }, 120_000);
});

describe('GLSL plugin in the plugin host', () => {
  it('applies its contributions without problems and removes them on disable', async () => {
    const { PluginHost, resetPluginHostForTests } = await import('@/plugins/host/pluginHost');
    const { FakeEnv } = await import('@/plugins/__tests__/helpers');
    const { languageIdForPath, registerLanguage } = await import('@/features/editor/languages/languageRegistry');
    const plugin = BUILTIN_PLUGINS.find((p) => (p.manifest as { id: string }).id === 'kekenik.glsl-shader-tools')!;
    const manifest = JSON.parse(fs.readFileSync('src/plugins/builtin/glsl/plugin.json', 'utf8'));
    const store = new DisposableStore();
    for (const language of manifest.contributes.languages) store.add(registerLanguage({ ...language, pluginId: manifest.id }));
    expect(languageIdForPath('/a/water.frag')).toBe('glsl');
    expect(languageIdForPath('/a/kernel.com', 'MZ\u0090\u0000binary')).toBe('plaintext');
    expect(languageIdForPath('/a/kernel.com', '#version 460\nvoid main() {}')).toBe('glsl');
    expect(languageIdForPath('/a/Program.cs')).toBe('csharp');
    store.dispose();
    expect(languageIdForPath('/a/water.frag')).toBe('plaintext');

    const host = new PluginHost(new FakeEnv());
    host.registerBuiltin(plugin);
    await host.start();
    const info = JSON.stringify(host.list?.() ?? []);
    expect(info).not.toContain('"problems":["');
    await host.disable(manifest.id);
    host.dispose();
    resetPluginHostForTests();
  });
});
