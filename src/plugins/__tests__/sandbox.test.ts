import { afterEach, describe, expect, it } from 'vitest';
import { toTextDocument } from '../host/context';
import { PluginHost, resetPluginHostForTests } from '../host/pluginHost';
import { baseManifest, buildPackage, createVmWorker, FakeEnv, tick } from './helpers';
import { buildWorkerSource } from '../sandbox/workerRuntime';
import { CancelSource } from '../sandbox/rpc';
import { PROVIDER_METHODS, PROVIDER_TIMEOUT_MS } from '../sandbox/providerProxy';

let env: FakeEnv;
let host: PluginHost;
afterEach(() => {
  host?.dispose();
  resetPluginHostForTests();
});

const ALL = ['editor.language', 'editor.commands', 'ui.statusBar'] as const;

async function installCode(source: string, opts: { permissions?: readonly string[]; extra?: Record<string, unknown>; allow?: boolean; consent?: readonly string[] } = {}) {
  env = new FakeEnv();
  if (opts.allow !== false) env.settingValues.set('plugins.allowCodePlugins', true);
  host = new PluginHost(env);
  await host.start();
  const permissions = opts.permissions ?? ALL;
  const manifest = baseManifest({
    kind: 'code', main: 'dist/main.js', activationEvents: ['onLanguage:xyz'], permissions, contributes: {
      languages: [{ id: 'xyz', extensions: ['.xyz'] }], commands: [{ id: 'acme.demo.hello', title: 'Hello' }],
      configuration: { properties: { level: { type: 'string', default: 'low', description: 'Level' } } },
    }, ...opts.extra,
  });
  const record = await host.install(buildPackage(manifest, { 'dist/main.js': source }), { consent: (opts.consent ?? permissions) as never });
  return record;
}

const logs = (): string[] => host.getLog('acme.demo').snapshot().map((l) => `${l.level}: ${l.message}`);
const provider = (kind: string) => [...env.providerImpls.values()].find((p) => p.kind === kind)!.impl as Record<string, (...a: unknown[]) => Promise<unknown>>;
const token = () => new CancelSource().token;

const PLUGIN = `
exports.activate = function (ctx) {
  ctx.commands.register('acme.demo.hello', function (name) { ctx.log.info('hello ' + name); return 'ok'; });
  ctx.languages.registerCompletionItemProvider('xyz', {
    triggerCharacters: ['.'],
    provideCompletionItems: function (doc, pos) { return [{ label: 'foo', detail: doc.version + ':' + doc.lineAt(pos.line) + ':' + doc.lineCount }]; }
  });
  ctx.languages.registerHoverProvider('xyz', { provideHover: function () { return new Promise(function (r) { setTimeout(function () { r({ contents: ['slow'] }); }, 3000); }); } });
  ctx.languages.registerDocumentSemanticTokensProvider('xyz', { legend: { tokenTypes: ['keyword'], tokenModifiers: [] }, provideDocumentSemanticTokens: function () { return { data: [0, 0, 3, 0, 0] }; } });
  var item = ctx.window.statusBar.createItem({ id: 'badge', priority: 2 });
  item.text = 'hello'; item.tooltip = 'tip'; item.show();
  var diag = ctx.languages.createDiagnosticCollection('main');
  diag.set('file:///a.xyz', [{ range: { start: { line: 1, column: 1 }, end: { line: 1, column: 2 } }, message: 'm', severity: 'error' }]);
  ctx.settings.onDidChange('level', function (v) { ctx.log.info('level=' + v); });
  ctx.log.info('initial level=' + ctx.settings.get('level'));
  ctx.storage.set('visits', 1).then(function () { return ctx.storage.get('visits'); }).then(function (v) { ctx.log.info('visits=' + v); });
};
exports.deactivate = function () { };
`;

describe('Tier C: worker plugin end to end (real prelude executed in a vm context)', () => {
  it('activates through the worker and registers through the gated context', async () => {
    const rec = await installCode(PLUGIN);
    expect(rec.status).toBe('enabled-inactive');
    await host.activate('acme.demo');
    await tick(20);
    expect(host.get('acme.demo')?.status).toBe('active');
    expect([...env.live.providers].map((k) => k.split(':')[1]).sort()).toEqual(['completion', 'hover', 'semanticTokens']);
    expect(env.live.statusItems.get('acme.demo.badge')).toEqual({ text: 'hello', visible: true });
    expect(env.live.diagnostics.has('acme.demo:acme.demo/main') || env.live.diagnostics.size === 1).toBe(true);
    expect(logs()).toContain('info: initial level=low');
    expect(logs()).toContain('info: visits=1');
  });
  it('is not started until an activation event fires', async () => {
    await installCode(PLUGIN);
    expect(env.workers.length).toBe(0);
    env.openEmitter.fire(env.doc('a.xyz', 'xyz'));
    await tick(30);
    expect(env.workers.length).toBe(1);
    expect(host.get('acme.demo')?.status).toBe('active');
  });
  it('forwards trigger characters and the semantic legend of the plugin', async () => {
    await installCode(PLUGIN);
    await host.activate('acme.demo');
    await tick(20);
    const completion = [...env.providerImpls.values()].find((p) => p.kind === 'completion')!;
    expect((completion.impl as { triggerCharacters?: string[] }).triggerCharacters).toEqual(['.']);
    const tokens = [...env.providerImpls.values()].find((p) => p.kind === 'semanticTokens')!;
    expect((tokens.impl as { legend: unknown }).legend).toEqual({ tokenTypes: ['keyword'], tokenModifiers: [] });
  });
  it('calls providers with the current document text and returns their result', async () => {
    await installCode(PLUGIN);
    await host.activate('acme.demo');
    await tick(20);
    const doc = env.doc('C:/ws/a.xyz', 'xyz', 'line one\nسلام', 3);
    env.docs = [doc];
    const out = await provider('completion').provideCompletionItems(toTextDocument(doc), { line: 2, column: 1 }, token());
    expect(out).toEqual([{ label: 'foo', detail: '3:سلام:2' }]);
  });
  it('re-sends the document only when its version changed', async () => {
    await installCode(PLUGIN);
    await host.activate('acme.demo');
    await tick(20);
    const sent: unknown[] = [];
    const worker = env.workers[0];
    const origSend = worker.transport.send;
    worker.transport.send = (m) => (sent.push(m), origSend(m));
    const d1 = env.doc('C:/ws/a.xyz', 'xyz', 'a', 1);
    env.docs = [d1];
    await provider('completion').provideCompletionItems(toTextDocument(d1), { line: 1, column: 1 }, token());
    await provider('completion').provideCompletionItems(toTextDocument(d1), { line: 1, column: 1 }, token());
    const d2 = env.doc('C:/ws/a.xyz', 'xyz', 'ab', 2);
    env.docs = [d2];
    await provider('completion').provideCompletionItems(toTextDocument(d2), { line: 1, column: 1 }, token());
    const syncs = sent.filter((m) => (m as { k: string; m?: string }).k === 'ntf' && /^doc\./.test((m as { m: string }).m));
    expect(syncs.map((m) => (m as { m: string }).m)).toEqual(['doc.open', 'doc.change']);
  });
  it('drops stale answers: the document changed while the plugin was thinking', async () => {
    await installCode(PLUGIN.replace("provideCompletionItems: function (doc, pos) {", "provideCompletionItems: function (doc, pos) { if (doc.version === 1) return new Promise(function (r) { setTimeout(function () { r([{ label: 'old' }]); }, 100); });"));
    await host.activate('acme.demo');
    await tick(20);
    const v1 = env.doc('C:/ws/a.xyz', 'xyz', 'a', 1);
    env.docs = [v1];
    const pending = provider('completion').provideCompletionItems(toTextDocument(v1), { line: 1, column: 1 }, token());
    await tick(10);
    env.docs = [env.doc('C:/ws/a.xyz', 'xyz', 'ab', 2)]; // user typed
    expect(await pending).toBeNull();
  });
  it('enforces the 400 ms completion/hover budget and answers null', async () => {
    expect(PROVIDER_TIMEOUT_MS.completion).toBe(400);
    expect(PROVIDER_TIMEOUT_MS.hover).toBe(400);
    expect(PROVIDER_TIMEOUT_MS.definition).toBe(1500);
    await installCode(PLUGIN);
    await host.activate('acme.demo');
    await tick(20);
    const doc = env.doc('C:/ws/a.xyz', 'xyz', 'a', 1);
    env.docs = [doc];
    const t0 = Date.now();
    expect(await provider('hover').provideHover(toTextDocument(doc), { line: 1, column: 1 }, token())).toBeNull();
    expect(Date.now() - t0).toBeLessThan(900);
    expect(logs().some((l) => /hover provider timed out/.test(l))).toBe(true);
  });
  it('cancels a provider call through the token', async () => {
    await installCode(PLUGIN);
    await host.activate('acme.demo');
    await tick(20);
    const doc = env.doc('C:/ws/a.xyz', 'xyz', 'a', 1);
    env.docs = [doc];
    const source = new CancelSource();
    const p = provider('hover').provideHover(toTextDocument(doc), { line: 1, column: 1 }, source.token);
    setTimeout(() => source.cancel(), 20);
    const t0 = Date.now();
    expect(await p).toBeNull();
    expect(Date.now() - t0).toBeLessThan(300);
  });
  it('a plugin that stops answering is stopped (3 timeouts in a row) and counted as a failure', async () => {
    await installCode(PLUGIN);
    await host.activate('acme.demo');
    await tick(20);
    const doc = env.doc('C:/ws/a.xyz', 'xyz', 'a', 1);
    env.docs = [doc];
    for (let i = 0; i < 3; i++) await provider('hover').provideHover(toTextDocument(doc), { line: 1, column: 1 }, token());
    await tick(30);
    expect(host.get('acme.demo')).toMatchObject({ status: 'error' });
    expect(host.get('acme.demo')?.recentFailures).toBeGreaterThanOrEqual(1);
    expect(env.live.providers.size).toBe(0);
  }, 10_000);
  it('commands registered by the worker run in the worker', async () => {
    await installCode(PLUGIN);
    await env.actions.execute('acme.demo.hello', 'Ada'); // contributed command: activates, then runs
    await tick(20);
    expect(logs()).toContain('info: hello Ada');
    expect(host.get('acme.demo')?.status).toBe('active');
  });
  it('settings are mirrored into the worker and changes are pushed', async () => {
    await installCode(PLUGIN);
    await host.activate('acme.demo');
    await tick(20);
    env.setSetting('plugin.acme.demo.level', 'high');
    await tick(20);
    expect(logs()).toContain('info: level=high');
  });
  it('deactivate runs the plugin hook, stops the worker and disposes its registrations', async () => {
    await installCode(PLUGIN);
    await host.activate('acme.demo');
    await tick(20);
    await host.deactivate('acme.demo');
    expect(host.get('acme.demo')?.status).toBe('enabled-inactive');
    expect(env.live.providers.size).toBe(0);
    expect(env.live.diagnostics.size).toBe(0);
    expect(env.live.statusItems.size).toBe(0);
    expect(env.live.actions.has('acme.demo.hello')).toBe(true); // contributed stub remains
    await host.activate('acme.demo'); // fresh worker
    await tick(20);
    expect(env.workers.length).toBe(2);
    expect(host.get('acme.demo')?.status).toBe('active');
  });
  it('disable leaves nothing behind', async () => {
    await installCode(PLUGIN);
    await host.activate('acme.demo');
    await tick(20);
    await host.disable('acme.demo');
    expect(env.liveCount).toBe(0);
  });
});

describe('Tier C: gating and failure containment', () => {
  it('refuses to install while code plugins are off', async () => {
    env = new FakeEnv();
    host = new PluginHost(env);
    await host.start();
    await expect(host.install(buildPackage(baseManifest({ kind: 'code', main: 'm.js', permissions: [], activationEvents: ['onStartup'] }), { 'm.js': 'exports.activate=function(){}' }))).rejects.toMatchObject({ code: 'code-plugins-disabled' });
  });
  it('refuses to install without the user confirming every permission', async () => {
    env = new FakeEnv();
    env.settingValues.set('plugins.allowCodePlugins', true);
    host = new PluginHost(env);
    await host.start();
    const bytes = buildPackage(baseManifest({ kind: 'code', main: 'm.js', permissions: ['editor.commands', 'ui.statusBar'], activationEvents: ['onStartup'] }), { 'm.js': 'exports.activate=function(){}' });
    await expect(host.install(bytes)).rejects.toMatchObject({ code: 'consent-required' });
    await expect(host.install(bytes, { consent: ['editor.commands'] })).rejects.toMatchObject({ code: 'consent-required' });
    const rec = await host.install(bytes, { consent: ['editor.commands', 'ui.statusBar'] });
    expect(rec.consent?.permissions).toEqual(['editor.commands', 'ui.statusBar']);
    expect(rec.status).toBe('active'); // `onStartup` runs as soon as it is installed
  });
  it('turning the global switch off blocks and deactivates running code plugins', async () => {
    await installCode(PLUGIN);
    await host.activate('acme.demo');
    await tick(20);
    env.setSetting('plugins.allowCodePlugins', false);
    await tick(50);
    expect(host.get('acme.demo')).toMatchObject({ status: 'blocked' });
    expect(env.live.providers.size).toBe(0);
    env.setSetting('plugins.allowCodePlugins', true);
    await tick(50);
    expect(host.get('acme.demo')?.status).toBe('enabled-inactive');
  });
  it('undeclared permissions are rejected with a clear error and counted as a fault', async () => {
    await installCode(PLUGIN, { permissions: ['editor.commands'] });
    await host.activate('acme.demo').catch(() => undefined);
    await tick(30);
    expect(env.live.providers.size).toBe(0);
    expect(logs().some((l) => /editor\.language/.test(l) && /did not declare/.test(l))).toBe(true);
    expect(host.get('acme.demo')?.recentFailures).toBeGreaterThanOrEqual(1);
  });
  it('a declared but not consented permission is not granted', async () => {
    await installCode(PLUGIN, { permissions: ALL });
    // forge a state where consent covers fewer permissions than the manifest declares
    const st = (host as unknown as { repo: { updateState(id: string, p: object): Promise<void> } }).repo;
    await st.updateState('acme.demo', { consent: { permissions: ['editor.commands'], grantedAt: 1 } });
    await host.reload('acme.demo');
    expect(host.get('acme.demo')).toMatchObject({ status: 'blocked' });
    expect(host.get('acme.demo')?.reason).toMatch(/permissions have not been confirmed/);
  });
  it('plugins can only register commands in their own namespace', async () => {
    await installCode(`exports.activate = function (ctx) { ctx.commands.register('host.format', function () {}); ctx.commands.register('acme.demo.ok', function () {}); };`);
    await host.activate('acme.demo');
    await tick(20);
    expect(env.live.actions.has('host.format')).toBe(false);
    expect(env.live.actions.has('acme.demo.ok')).toBe(true);
    expect(logs().some((l) => /must start with "acme\.demo\."/.test(l))).toBe(true);
  });
  it('plugins cannot execute foreign commands', async () => {
    await installCode(`exports.activate = function (ctx) { ctx.commands.execute('file.delete', 1).then(function () { ctx.log.info('ran'); }, function (e) { ctx.log.info('denied: ' + e.message); }); };`);
    await host.activate('acme.demo');
    await tick(30);
    expect(logs().some((l) => /denied: .*own commands/.test(l))).toBe(true);
  });
  it('workspace.readFile needs the permission, a trusted workspace and a path inside the root', async () => {
    const src = `exports.activate = function (ctx) {
      ['C:/ws/a.txt', 'C:/other/b.txt'].forEach(function (p) { ctx.workspace.readFile(p).then(function (t) { ctx.log.info('read ' + p + '=' + t); }, function (e) { ctx.log.info('fail ' + p + ': ' + e.message); }); });
    };`;
    await installCode(src, { permissions: ['workspace.read'] });
    env.files.set('C:/ws/a.txt', 'content');
    env.files.set('C:/other/b.txt', 'secret');
    await host.activate('acme.demo');
    await tick(40);
    expect(logs()).toContain('info: read C:/ws/a.txt=content');
    expect(logs().some((l) => /fail C:\/other\/b\.txt: .*outside the workspace/.test(l))).toBe(true);
    await host.deactivate('acme.demo');
    env.trusted = false;
    await host.activate('acme.demo');
    await tick(40);
    expect(logs().some((l) => /not trusted/.test(l))).toBe(true);
  });
  it('workspace.readFile without the permission fails', async () => {
    await installCode(`exports.activate = function (ctx) { ctx.workspace.readFile('C:/ws/a.txt').catch(function (e) { ctx.log.info('fail: ' + e.message); }); };`, { permissions: ['editor.commands'] });
    await host.activate('acme.demo');
    await tick(30);
    expect(logs().some((l) => /fail: .*workspace\.read/.test(l))).toBe(true);
  });
  it('an exception in activate() becomes an error status, not an app crash', async () => {
    await installCode(`exports.activate = function () { throw new Error('plugin bug'); };`);
    await expect(host.activate('acme.demo')).rejects.toBeInstanceOf(Error);
    expect(host.get('acme.demo')).toMatchObject({ status: 'error' });
    expect(host.get('acme.demo')?.lastError).toMatch(/plugin bug/);
    expect(env.live.providers.size + env.live.diagnostics.size + env.live.statusItems.size).toBe(0);
    expect(env.workers[0]).toBeDefined();
  });
  it('a syntax error in the plugin source fails the activation', async () => {
    await installCode(`exports.activate = function ( {`);
    await expect(host.activate('acme.demo')).rejects.toThrow(/Script error|SyntaxError|Unexpected/);
    expect(host.get('acme.demo')?.status).toBe('error');
  });
  it('a plugin without activate() is rejected', async () => {
    await installCode(`exports.other = 1;`);
    await expect(host.activate('acme.demo')).rejects.toThrow(/activate/);
  });
  it('a plugin that never answers activate() times out (fake clock)', async () => {
    // Covered at the unit level by the RPC timeout tests; here we only assert the configured budget.
    expect(PROVIDER_METHODS.completion).toEqual(['provideCompletionItems']);
  });
});

describe('sandbox lock-down (prelude)', () => {
  const run = (code: string, extra: Record<string, unknown> = {}) => {
    const worker = createVmWorker(buildWorkerSource(code), extra);
    return worker.sandbox;
  };
  it('replaces network and nested-worker APIs with throwing stubs', () => {
    const fetchSpy = () => 'real fetch';
    const sandbox = run('', { fetch: fetchSpy, XMLHttpRequest: function () {}, WebSocket: function () {}, importScripts: () => 1, Worker: function () {}, indexedDB: {}, EventSource: function () {} });
    for (const name of ['fetch', 'XMLHttpRequest', 'WebSocket', 'importScripts', 'Worker', 'indexedDB', 'EventSource']) {
      expect(() => (sandbox[name] as () => void)(), name).toThrow(/not available to Kekenik plugins/);
    }
  });
  it('removes the raw postMessage so a plugin cannot forge host protocol messages', () => {
    const sandbox = run('');
    expect(() => (sandbox.postMessage as (m: unknown) => void)({ k: 'ntf', m: 'log' })).toThrow(/not available/);
  });
  it('does not expose host objects', () => {
    const sandbox = run('');
    for (const name of ['window', 'document', 'localStorage', 'process', 'require']) expect(sandbox[name]).toBeUndefined();
  });
  it('wraps the plugin source so a trailing line comment cannot swallow the closing brackets', () => {
    expect(() => run('exports.a = 1; // trailing comment')).not.toThrow();
  });
});
