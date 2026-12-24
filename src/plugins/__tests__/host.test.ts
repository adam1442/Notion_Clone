import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { languageIdForPath, onDidChangeLanguages, resetDynamicLanguagesForTests } from '@/features/editor/languages/languageRegistry';
import { manifestListensTo, recommendationMatches, budgetExhausted, pruneFailures, triggerToEvent } from '../host/activation';
import { PluginHost, resetPluginHostForTests } from '../host/pluginHost';
import { usePluginStore } from '../host/store';
import { canTransition, PluginError, type PluginStatus } from '../host/types';
import { validateManifest } from '../packaging/manifest';
import { builtinManifest, demoModule, failingModule, hangingModule, leakyModule, makeBuiltin } from '../builtin/__tests__/fixtures/fixtures';
import { baseManifest, buildPackage, FakeEnv, tick } from './helpers';

let env: FakeEnv;
let host: PluginHost;

async function boot(...builtins: ReturnType<typeof makeBuiltin>[]): Promise<void> {
  env = new FakeEnv();
  host = new PluginHost(env);
  builtins.forEach((b) => host.registerBuiltin(b));
  await host.start();
}

beforeEach(() => resetDynamicLanguagesForTests());
afterEach(() => {
  host?.dispose();
  resetPluginHostForTests();
  vi.useRealTimers();
});

describe('lifecycle state machine', () => {
  const all: PluginStatus[] = ['discovered', 'resolved', 'disabled', 'incompatible', 'blocked', 'enabled-inactive', 'activating', 'active', 'deactivating', 'error'];
  it.each([
    ['discovered', 'resolved', true], ['resolved', 'enabled-inactive', true], ['enabled-inactive', 'activating', true], ['activating', 'active', true],
    ['active', 'deactivating', true], ['deactivating', 'enabled-inactive', true], ['activating', 'error', true], ['error', 'activating', true],
    ['discovered', 'active', false], ['disabled', 'activating', false], ['incompatible', 'active', false], ['active', 'activating', false], ['enabled-inactive', 'deactivating', false],
  ] as const)('%s → %s allowed: %s', (from, to, ok) => expect(canTransition(from, to)).toBe(ok));
  it('every state may stay where it is', () => all.forEach((s) => expect(canTransition(s, s)).toBe(true)));
});

describe('activation helpers', () => {
  const m = validateManifest(baseManifest({ kind: 'code', main: 'a.js', activationEvents: ['onLanguage:xyz'], contributes: { commands: [{ id: 'acme.demo.run', title: 'Run' }] }, recommendations: { fileExtensions: ['.xyz'], fileNames: ['XyzFile'] } })).manifest!;
  it('matches declared events', () => {
    expect(manifestListensTo(m, { type: 'language', languageId: 'xyz' })).toBe(true);
    expect(manifestListensTo(m, { type: 'language', languageId: 'other' })).toBe(false);
    expect(manifestListensTo(m, { type: 'startup' })).toBe(false);
  });
  it('activates on contributed commands implicitly', () => expect(manifestListensTo(m, { type: 'command', id: 'acme.demo.run' })).toBe(true));
  it('"*" listens to everything', () => expect(manifestListensTo({ ...m, activationEvents: ['*'] }, { type: 'setting', key: 'a' })).toBe(true));
  it('formats triggers as events', () => {
    expect(triggerToEvent({ type: 'fileExtension', extension: '.VERT' })).toBe('onFileExtension:.vert');
    expect(triggerToEvent({ type: 'workspaceContains', glob: '**/*.glsl' })).toBe('onWorkspaceContains:**/*.glsl');
  });
  it('recommendations match by extension and by file name, case-insensitively', () => {
    expect(recommendationMatches(m, 'C:/p/a.XYZ')).toBe(true);
    expect(recommendationMatches(m, 'C:/p/xyzfile')).toBe(true);
    expect(recommendationMatches(m, 'C:/p/a.txt')).toBe(false);
  });
  it('error budget is 3 failures in 10 minutes', () => {
    const now = 1_000_000;
    expect(budgetExhausted([now - 1000, now - 500], now)).toBe(false);
    expect(budgetExhausted([now - 1000, now - 500, now], now)).toBe(true);
    expect(budgetExhausted([now - 11 * 60_000, now - 1000, now], now)).toBe(false);
    expect(pruneFailures([now - 11 * 60_000, now], now)).toEqual([now]);
  });
});

describe('Tier A (built-in) lifecycle', () => {
  it('registers lazily: the module is not loaded until an activation event fires', async () => {
    const calls: string[] = [];
    const plugin = makeBuiltin(builtinManifest('kekenik.demo', { activationEvents: ['onLanguage:xyz'] }), demoModule(calls));
    await boot(plugin);
    expect(host.get('kekenik.demo')?.status).toBe('enabled-inactive');
    expect(plugin.loads).toBe(0);
    env.runIdle();
    await tick();
    expect(plugin.loads).toBe(0);
    env.openEmitter.fire(env.doc('a.xyz', 'xyz'));
    await tick(5);
    expect(plugin.loads).toBe(1);
    expect(host.get('kekenik.demo')?.status).toBe('active');
    expect(calls).toEqual(['activate']);
  });
  it('onStartup plugins activate in idle time', async () => {
    const plugin = makeBuiltin(builtinManifest('kekenik.demo'), demoModule());
    await boot(plugin);
    expect(plugin.loads).toBe(0);
    env.runIdle();
    await tick(5);
    expect(host.get('kekenik.demo')?.status).toBe('active');
  });
  it('activates on file extension and on workspace content', async () => {
    const a = makeBuiltin(builtinManifest('kekenik.ext', { activationEvents: ['onFileExtension:.vert'] }), demoModule());
    const b = makeBuiltin(builtinManifest('kekenik.ws', { activationEvents: ['onWorkspaceContains:shader.cfg'] }), demoModule());
    await boot(a, b);
    env.files.set('C:/ws/shader.cfg', '');
    env.runIdle();
    await tick(10);
    expect(host.get('kekenik.ws')?.status).toBe('active');
    expect(host.get('kekenik.ext')?.status).toBe('enabled-inactive');
    env.openEmitter.fire(env.doc('C:/ws/a.vert', 'plaintext'));
    await tick(5);
    expect(host.get('kekenik.ext')?.status).toBe('active');
  });
  it('activates on a changed setting', async () => {
    const plugin = makeBuiltin(builtinManifest('kekenik.s', { activationEvents: ['onSetting:app.flag'] }), demoModule());
    await boot(plugin);
    env.setSetting('app.flag', true);
    await tick(5);
    expect(host.get('kekenik.s')?.status).toBe('active');
  });
  it('a contributed command shows up before activation and activates the plugin when run', async () => {
    const calls: string[] = [];
    const manifest = builtinManifest('kekenik.cmd', { activationEvents: [], contributes: { commands: [{ id: 'kekenik.cmd.hello', title: 'Hello' }] } });
    await boot(makeBuiltin(manifest, demoModule(calls)));
    expect(env.live.actions.has('kekenik.cmd.hello')).toBe(true);
    expect(host.get('kekenik.cmd')?.status).toBe('enabled-inactive');
    await env.actions.execute('kekenik.cmd.hello');
    expect(host.get('kekenik.cmd')?.status).toBe('active');
    expect(calls).toEqual(['activate', 'hello']);
  });
  it('publishes to the zustand store', async () => {
    await boot(makeBuiltin(builtinManifest('kekenik.demo'), demoModule()));
    expect(usePluginStore.getState().plugins.map((p) => p.id)).toEqual(['kekenik.demo']);
    expect(usePluginStore.getState().ready).toBe(true);
  });
  it('rejects an invalid built-in manifest without crashing the host', async () => {
    await boot(makeBuiltin({ schema: 1, id: 'nope' }, demoModule()));
    expect(host.list()).toEqual([]);
  });
  it('an activation timeout becomes an error (10 s) and the app keeps running', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    await boot(makeBuiltin(builtinManifest('kekenik.hang', { activationEvents: [] }), hangingModule));
    const pending = host.activate('kekenik.hang').catch((e: unknown) => e);
    await vi.advanceTimersByTimeAsync(10_100);
    const err = await pending;
    expect(err).toBeInstanceOf(PluginError);
    expect(host.get('kekenik.hang')).toMatchObject({ status: 'error' });
    expect(host.get('kekenik.hang')?.lastError).toMatch(/timed out/);
  });
  it('activation errors never propagate to the app; they are logged and counted', async () => {
    await boot(makeBuiltin(builtinManifest('kekenik.bad'), failingModule));
    env.runIdle();
    await tick(10);
    const rec = host.get('kekenik.bad')!;
    expect(rec.status).toBe('error');
    expect(rec.recentFailures).toBe(1);
    expect(host.getLog('kekenik.bad').snapshot().some((l) => l.level === 'error' && /exploded/.test(l.message))).toBe(true);
  });
  it('three failures in 10 minutes disable the plugin and offer "Re-enable"', async () => {
    await boot(makeBuiltin(builtinManifest('kekenik.bad', { activationEvents: [] }), failingModule));
    for (let i = 0; i < 3; i++) await host.activate('kekenik.bad').catch(() => undefined);
    expect(host.get('kekenik.bad')).toMatchObject({ status: 'disabled', enabled: false });
    const note = env.notifications.find((n) => /disabled/.test(n.title));
    expect(note?.actions?.[0].label).toBe('Re-enable');
    note!.actions![0].run();
    await tick(10);
    expect(host.get('kekenik.bad')).toMatchObject({ status: 'enabled-inactive', enabled: true, recentFailures: 0 });
  });
});

describe('leak-proof disposal', () => {
  it('disable disposes EVERYTHING a leaky plugin registered, even though it kept no handles', async () => {
    const manifest = builtinManifest('kekenik.leaky', { contributes: { languages: [{ id: 'xyz', extensions: ['.xyz'] }], statusBarItems: [{ id: 'st', text: 'x' }] } });
    await boot(makeBuiltin(manifest, leakyModule));
    const baseline = env.openEmitter.size; // the host's own trigger listener
    await host.activate('kekenik.leaky');
    expect(env.live.providers.size).toBe(3);
    expect(env.live.statusItems.size).toBe(2);
    expect(env.live.diagnostics.size).toBe(1);
    expect(env.liveCount).toBeGreaterThan(6);
    expect(env.openEmitter.size).toBe(baseline + 1);
    await host.disable('kekenik.leaky');
    expect(env.liveCount).toBe(0);
    expect(env.openEmitter.size).toBe(baseline);
    expect(env.settingEmitters.get('plugin.kekenik.leaky.x')?.size ?? 0).toBe(0);
    expect(languageIdForPath('a.leaky')).toBe('plaintext');
  });
  it('deactivate drops only the activation registrations; contributions stay until disable', async () => {
    const manifest = builtinManifest('kekenik.leaky', { contributes: { statusBarItems: [{ id: 'st', text: 'x' }] } });
    await boot(makeBuiltin(manifest, leakyModule));
    await host.activate('kekenik.leaky');
    await host.deactivate('kekenik.leaky');
    expect(env.live.providers.size).toBe(0);
    expect(env.live.diagnostics.size).toBe(0);
    expect(env.live.statusItems.size).toBe(1); // the contributed one
    expect(host.get('kekenik.leaky')?.status).toBe('enabled-inactive');
    await host.activate('kekenik.leaky'); // can be re-activated
    expect(env.live.providers.size).toBe(3);
  });
  it('the module deactivate() hook runs before disposal', async () => {
    const calls: string[] = [];
    await boot(makeBuiltin(builtinManifest('kekenik.demo'), demoModule(calls)));
    await host.activate('kekenik.demo');
    await host.disable('kekenik.demo');
    expect(calls).toEqual(['activate', 'deactivate']);
    expect(env.live.actions.size).toBe(0);
  });
  it('permission checks reject undeclared use for non-built-ins (see sandbox tests) but built-ins get everything', async () => {
    await boot(makeBuiltin(builtinManifest('kekenik.leaky'), leakyModule));
    await expect(host.activate('kekenik.leaky')).resolves.toBeUndefined();
  });
});

describe('enable → disable → enable with dynamic languages', () => {
  it('re-detects an open .xyz file as the plugin goes away and comes back', async () => {
    const events: number[] = [];
    const off = onDidChangeLanguages(() => events.push(1));
    await env_boot_with_xyz();
    expect(languageIdForPath('C:/ws/a.xyz')).toBe('xyz');
    await host.disable('acme.demo');
    expect(languageIdForPath('C:/ws/a.xyz')).toBe('plaintext');
    await host.enable('acme.demo');
    expect(languageIdForPath('C:/ws/a.xyz')).toBe('xyz');
    expect(events.length).toBeGreaterThanOrEqual(3);
    off();
  });
});

async function env_boot_with_xyz(): Promise<void> {
  await boot();
  await host.install(buildPackage());
}

describe('Tier B (declarative) packages', () => {
  const grammar = JSON.stringify({ tokenizer: { root: [['//.*$', 'comment']] } });
  const full = baseManifest({
    contributes: {
      languages: [{ id: 'xyz', label: 'XYZ', extensions: ['.xyz'] }],
      grammars: [{ language: 'xyz', path: 'g.json' }],
      languageConfigurations: [{ language: 'xyz', path: 'lc.json' }],
      snippets: [{ language: 'xyz', path: 's.json' }],
      commands: [{ id: 'acme.demo.format', title: 'Format', action: 'host.format' }],
      keybindings: [{ command: 'acme.demo.format', key: 'ctrl+alt+f' }],
      configuration: { properties: { level: { type: 'enum', enum: ['low', 'high'], default: 'low', description: 'Level' } } },
      semanticTokenTypes: [{ id: 'shaderUniform' }],
      statusBarItems: [{ id: 'badge', text: 'XYZ', language: 'xyz' }],
      fileIcons: [{ extensions: ['.xyz'], iconName: 'a.txt' }],
    },
  });
  const files = { 'g.json': grammar, 'lc.json': '{"comments":{"lineComment":"//"}}', 's.json': '{"A":{"prefix":"a","body":"b"}}' };

  it('applies every contribution point and goes straight to active', async () => {
    await boot();
    const rec = await host.install(buildPackage(full, files));
    expect(rec).toMatchObject({ status: 'active', kind: 'declarative', source: 'file' });
    expect([...env.live.languages]).toEqual(['acme.demo:xyz']);
    expect(env.live.grammars.size + env.live.configs.size + env.live.snippets.size).toBe(3);
    expect(env.live.actions.has('acme.demo.format')).toBe(true);
    expect(env.live.keybindings.has('acme.demo.format:ctrl+alt+f')).toBe(true);
    expect([...env.live.settingDefs]).toEqual(['plugin.acme.demo.level']);
    expect(env.live.legend.has('shaderUniform')).toBe(true);
    expect(env.live.statusItems.get('acme.demo.badge')).toEqual({ text: 'XYZ', visible: true });
    expect(env.live.icons).toBe(1);
  });
  it('a Tier B command aliases an existing host action (and reports a missing one)', async () => {
    await boot();
    await host.install(buildPackage(full, files));
    const ran = vi.fn();
    env.live.actions.set('host.format', { title: 'F', run: ran });
    await env.actions.execute('acme.demo.format', 'arg');
    expect(ran).toHaveBeenCalledWith('arg');
    env.live.actions.delete('host.format');
    await expect(env.live.actions.get('acme.demo.format')!.run()).rejects.toThrow(/does not exist/);
  });
  it('uninstall removes every registration and the files', async () => {
    await boot();
    await host.install(buildPackage(full, files));
    await host.uninstall('acme.demo');
    expect(env.liveCount).toBe(0);
    expect(host.get('acme.demo')).toBeUndefined();
    expect(await env.fs.stat('C:/data/plugins/installed/acme.demo')).toBeNull();
  });
  it('a broken contribution is logged but does not stop the others', async () => {
    await boot();
    await host.install(buildPackage(full, files));
    await host.reload('acme.demo'); // fine
    await env.fs.remove('C:/data/plugins/installed/acme.demo/1.0.0/g.json');
    await host.reload('acme.demo');
    expect(env.live.actions.has('acme.demo.format')).toBe(true);
    expect(host.getLog('acme.demo').snapshot().some((l) => /grammar g\.json/.test(l.message))).toBe(true);
  });
  it('updating installs the new version, keeps the old for rollback, then rolls back', async () => {
    await boot();
    await host.install(buildPackage(baseManifest({ version: '1.0.0' })));
    await host.install(buildPackage(baseManifest({ version: '1.1.0' })));
    expect(host.get('acme.demo')).toMatchObject({ version: '1.1.0', previousVersion: '1.0.0' });
    await host.rollback('acme.demo');
    expect(host.get('acme.demo')).toMatchObject({ version: '1.0.0', status: 'active' });
  });
  it('survives a restart: a second host instance loads the installed package', async () => {
    await boot();
    await host.install(buildPackage(full, files));
    await host.disable('acme.demo');
    const again = new PluginHost(env);
    await again.start();
    expect(again.get('acme.demo')).toMatchObject({ status: 'disabled', enabled: false });
    await again.enable('acme.demo');
    expect(again.get('acme.demo')?.status).toBe('active');
    again.dispose();
  });
  it('rejects incompatible packages at install time', async () => {
    await boot();
    await expect(host.install(buildPackage(baseManifest({ engines: { kekenik: '^9.0.0', api: 1 } })))).rejects.toMatchObject({ code: 'incompatible' });
  });
  it('rejects broken packages with a PluginError', async () => {
    await boot();
    await expect(host.install(new Uint8Array([1, 2, 3]))).rejects.toMatchObject({ code: 'invalid-package' });
  });
  it('marks an installed plugin incompatible after the app version changes', async () => {
    await boot();
    await host.install(buildPackage(full, files));
    env.appVersion = '5.0.0';
    const again = new PluginHost(env);
    await again.start();
    expect(again.get('acme.demo')).toMatchObject({ status: 'incompatible' });
    expect(again.get('acme.demo')?.reason).toMatch(/Requires Kekenik Code/);
    again.dispose();
  });
  it('built-in plugins cannot be uninstalled or overwritten', async () => {
    await boot(makeBuiltin(builtinManifest('kekenik.demo'), demoModule()));
    await expect(host.uninstall('kekenik.demo')).rejects.toMatchObject({ code: 'builtin-protected' });
  });
  it('flags requiresReload for plugins that declare needsReload', async () => {
    await boot();
    await host.install(buildPackage(baseManifest({ needsReload: true })));
    await host.disable('acme.demo');
    expect(host.get('acme.demo')?.requiresReload).toBe(true);
  });
  it('pinning is persisted', async () => {
    await boot();
    await host.install(buildPackage());
    await host.setPinned('acme.demo', true);
    expect(host.get('acme.demo')?.pinned).toBe(true);
  });
});

describe('dependencies', () => {
  const dep = (range = '^1.0.0') => buildPackage(baseManifest({ id: 'acme.top', displayName: 'Top', contributes: { languages: [{ id: 'top', extensions: ['.top'] }] }, extensionDependencies: { 'acme.base': range } }));
  const base = () => buildPackage(baseManifest({ id: 'acme.base', displayName: 'Base', contributes: { languages: [{ id: 'base', extensions: ['.base'] }] } }));

  it('a plugin with a missing dependency is blocked, and unblocks when the dependency arrives', async () => {
    await boot();
    await host.install(dep());
    expect(host.get('acme.top')).toMatchObject({ status: 'blocked' });
    expect(host.get('acme.top')?.reason).toMatch(/not installed/);
    await host.install(base());
    await host.enable('acme.top');
    expect(host.get('acme.top')?.status).toBe('active');
  });
  it('a dependency range mismatch blocks', async () => {
    await boot();
    await host.install(base());
    await host.install(dep('^2.0.0'));
    expect(host.get('acme.top')?.reason).toMatch(/Requires "acme.base" \^2\.0\.0/);
  });
  it('disabling a depended-on plugin reports the dependents instead of acting', async () => {
    await boot();
    await host.install(base());
    await host.install(dep());
    expect(host.get('acme.base')?.dependents).toEqual(['acme.top']);
    expect(await host.disable('acme.base')).toEqual({ disabled: false, dependents: ['acme.top'] });
    expect(host.get('acme.base')?.status).toBe('active');
    expect(await host.disable('acme.base', { cascade: true })).toEqual({ disabled: true, dependents: ['acme.top'] });
    expect(host.get('acme.top')?.status).toBe('disabled');
  });
  it('uninstall refuses while dependents exist', async () => {
    await boot();
    await host.install(base());
    await host.install(dep());
    await expect(host.uninstall('acme.base')).rejects.toMatchObject({ code: 'has-dependents' });
    await host.uninstall('acme.base', { cascade: true });
    expect(host.get('acme.base')).toBeUndefined();
  });
  it('activates dependencies first (Tier A)', async () => {
    const order: string[] = [];
    const mk = (id: string, deps?: Record<string, string>) =>
      makeBuiltin(builtinManifest(id, { activationEvents: id === 'kekenik.top' ? ['onStartup'] : [], extensionDependencies: deps ?? {} }), { activate: () => void order.push(id) });
    await boot(mk('kekenik.top', { 'kekenik.base': '*' }), mk('kekenik.base'));
    env.runIdle();
    await tick(10);
    expect(order).toEqual(['kekenik.base', 'kekenik.top']);
  });
  it('detects dependency cycles', async () => {
    const mk = (id: string, other: string) => makeBuiltin(builtinManifest(id, { activationEvents: [], extensionDependencies: { [other]: '*' } }), demoModule());
    await boot(mk('kekenik.a', 'kekenik.b'), mk('kekenik.b', 'kekenik.a'));
    await expect(host.activate('kekenik.a')).rejects.toMatchObject({ code: 'dependency' });
  });
});

describe('safe mode', () => {
  it('only core built-ins run; packages are blocked', async () => {
    env = new FakeEnv();
    env.settingValues.set('plugins.safeMode', true);
    host = new PluginHost(env);
    host.registerBuiltin(makeBuiltin(builtinManifest('kekenik.core', { core: true }), demoModule()));
    host.registerBuiltin(makeBuiltin(builtinManifest('kekenik.extra'), demoModule()));
    await host.start();
    expect(host.isSafeMode).toBe(true);
    expect(host.get('kekenik.core')?.status).toBe('enabled-inactive');
    expect(host.get('kekenik.extra')).toMatchObject({ status: 'blocked' });
  });
  it('the SAFE_MODE marker file works even when settings are unavailable', async () => {
    env = new FakeEnv();
    await env.fs.mkdir('C:/data/plugins', true);
    await env.fs.writeBytes('C:/data/plugins/SAFE_MODE', new Uint8Array());
    host = new PluginHost(env);
    await host.start();
    expect(host.isSafeMode).toBe(true);
  });
});

describe('developer folders', () => {
  async function writeFolder(version: string): Promise<void> {
    await env.fs.mkdir('C:/dev/plug', true);
    const put = (n: string, c: string) => env.fs.writeBytes(`C:/dev/plug/${n}`, new TextEncoder().encode(c));
    await put('plugin.json', JSON.stringify(baseManifest({ version })));
    await put('icon.svg', '<svg xmlns="http://www.w3.org/2000/svg"/>');
    await put('README.md', '# dev');
  }
  it('loads an unpacked folder and hot-reloads when files change', async () => {
    await boot();
    await writeFolder('1.0.0');
    const rec = await host.installFromFolder('C:/dev/plug');
    expect(rec).toMatchObject({ source: 'dev-folder', status: 'active', version: '1.0.0' });
    await writeFolder('1.0.1');
    await tick(600);
    expect(host.get('acme.demo')?.version).toBe('1.0.1');
    expect(env.live.languages.size).toBe(1);
  });
  it('rejects a folder without plugin.json', async () => {
    await boot();
    await env.fs.mkdir('C:/dev/empty', true);
    await expect(host.installFromFolder('C:/dev/empty')).rejects.toMatchObject({ code: 'invalid-package' });
  });
  it('is remembered across restarts', async () => {
    await boot();
    await writeFolder('1.0.0');
    await host.installFromFolder('C:/dev/plug', { watch: false });
    const again = new PluginHost(env);
    await again.start();
    expect(again.get('acme.demo')).toMatchObject({ source: 'dev-folder', status: 'active' });
    again.dispose();
  });
});
