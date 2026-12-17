// Smoke test (not part of the build). Requires: npm i --no-save jsdom. Run: node scripts/smoke-ui.mjs
import { JSDOM } from 'jsdom';
import { createServer } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'node:path';

const dom = new JSDOM('<!doctype html><html><body><div id="root"></div></body></html>', { url: 'http://localhost/', pretendToBeVisual: true });
const w = dom.window;
const def = (k, v) => Object.defineProperty(globalThis, k, { value: v, configurable: true, writable: true });
def('window', w); def('document', w.document); def('navigator', w.navigator);
for (const k of ['HTMLElement','Element','Node','MutationObserver','getComputedStyle','requestAnimationFrame','cancelAnimationFrame','localStorage','sessionStorage','Event','KeyboardEvent','MouseEvent','CustomEvent','DOMParser','HTMLInputElement','HTMLTextAreaElement','HTMLSelectElement','Blob','File','URL','FocusEvent','PointerEvent','InputEvent','DragEvent']) if (w[k]) def(k, w[k]);
w.ResizeObserver = globalThis.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };
w.matchMedia = globalThis.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} });
w.HTMLElement.prototype.scrollIntoView = function () {};
w.URL.createObjectURL = () => 'blob:x';
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const errors = [];
w.addEventListener('error', (e) => errors.push('window.error ' + e.message));
process.on('unhandledRejection', (e) => errors.push('unhandledRejection ' + (e?.stack ?? e)));

const root = path.resolve('.');
const vite = await createServer({ root, configFile: false, appType: 'custom', logLevel: 'error', plugins: [react()], resolve: { alias: { '@': path.resolve(root, 'src') } }, server: { middlewareMode: true, hmr: false }, optimizeDeps: { noDiscovery: true, include: [] } });
const load = (p) => vite.ssrLoadModule(p);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const { createElement } = await import('react');
const { createRoot } = await import('react-dom/client');
const { act } = await import('react');
const App = (await load('/src/app/App.tsx')).default;
const reg = await load('/src/actions/registry.ts');
const st = await load('/src/state/settings.store.ts');
const wsm = await load('/src/state/workspace.store.ts');
const sreg = await load('/src/features/settings/registry.ts');
const q = (s) => document.querySelector(s);
const qa = (s) => Array.from(document.querySelectorAll(s));
const click = async (el) => { await act(async () => { el.dispatchEvent(new w.MouseEvent('click', { bubbles: true })); }); await sleep(50); };
const typeInto = async (el, value) => {
  const proto = el.tagName === 'TEXTAREA' ? w.HTMLTextAreaElement.prototype : w.HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, value);
  await act(async () => { el.dispatchEvent(new w.Event('input', { bubbles: true })); });
  await sleep(50);
};
const ok = (name, cond, extra = '') => console.log(`${cond ? 'PASS' : 'FAIL'} ${name} ${extra}`);
// Completion audit (not part of the build). Run: node scripts/audit.mjs 2>&1 | grep -E "^(PASS|FAIL|INFO)"
const info = (...a) => console.log('INFO', ...a);
const rootEl = createRoot(document.getElementById('root'));
await act(async () => { rootEl.render(createElement(App)); });
await sleep(2000);
const sum = (name, list) => { const bad = list.filter((r) => !(r.ok ?? r.pass)); ok(name, bad.length === 0, `${list.length - bad.length}/${list.length} ${bad.slice(0, 4).map((b) => b.name).join('; ')}`); };
try { const m = await load('/src/features/project/dev/selfTests.ts'); sum('project namespace', m.runNamespaceTests()); sum('project templates', m.runTemplateTests()); } catch (e) { ok('project tests', false, String(e)); }
try { const m = await load('/src/features/git/dev/selfTests.ts'); sum('git pure', m.runGitSelfTests()); } catch (e) { ok('git tests', false, String(e)); }
try { const m = await load('/src/features/dotnet/dev/selfTests.ts'); sum('dotnet pure', m.runPureSelfTests()); } catch (e) { ok('dotnet tests', false, String(e)); }
// encoding round trip
const enc = await load('/src/features/editor/io/encoding.ts');
const fa = 'سلام دنیا\u200cمی‌خواهم ي ك';
for (const e of ['utf-8', 'utf-16le', 'utf-16be', 'windows-1256']) {
  const t = e === 'windows-1256' ? 'سلام دنيا مي‌خواهم پچژگ' : fa;
  const r = enc.encodeText(t, e, e !== 'windows-1256');
  const bytes = r.bytes ?? r;
  const d = enc.decodeBytes(bytes, e === 'utf-8' ? undefined : e);
  ok('encoding ' + e, d.text === t, JSON.stringify(d.text).slice(0, 60));
}
// fuzzy ranking
const fz = await load('/src/features/search/fuzzy.ts');
const sc = (q, t) => fz.scoreText(fz.prepareQuery(q), t);
ok('fuzzy Prg ranks Program over Pgr', sc('Prg', 'src/Program.cs') > sc('Prg', 'src/PgrXr.cs'), `${sc('Prg', 'src/Program.cs')} ${sc('Prg', 'src/PgrXr.cs')}`);
ok('fuzzy exact name beats gapped', sc('Program', 'Program.cs') > sc('Program', 'ProXgrXam.cs'));
ok('fuzzy persian variant fold', sc('كتاب', 'کتاب.cs') > -1e8);
ok('fuzzy miss', sc('zzzz', 'Program.cs') <= -1e8);
// keymap
const km = await load('/src/actions/keymap/keymap.ts');
for (const s of ['rider', 'vs', 'vscode']) { const c = km.findConflicts(s); info('conflicts', s, c.length, c.slice(0, 5).map((x) => x.binding + '=' + x.ids.join('|')).join(' ; ')); }
const ids = new Set(reg.listActions().map((a) => a.id));
info('registered actions', ids.size, Object.keys(reg).join(','));
for (const s of ['rider', 'vs', 'vscode']) { const orphan = Object.keys(km.SCHEME_TABLES[s]).filter((id) => ids.size && !ids.has(id)); ok('keymap orphans ' + s, orphan.length === 0, orphan.slice(0, 12).join(',')); }
const riderIds = Object.keys(km.SCHEME_TABLES.rider);
info('rider ids missing in vs', riderIds.filter((i) => !km.SCHEME_TABLES.vs[i]).length, 'in vscode', riderIds.filter((i) => !km.SCHEME_TABLES.vscode[i]).length);


// ---- session 10A additions ----
for (const s2 of ['rider', 'vs', 'vscode']) ok('keymap conflicts ' + s2 + ' == 0', km.findConflicts(s2).length === 0, km.findConflicts(s2).map((x) => x.binding + '=' + x.ids.join('|')).join(' ; '));
const twIdx = (await load('/src/shell/toolWindows.ts')).toolWindows.list().filter((d) => d.shortcutIndex !== undefined);
const seen = new Map(); for (const d of twIdx) seen.set(d.shortcutIndex, [...(seen.get(d.shortcutIndex) ?? []), d.id]);
ok('tool window Alt+N unique', [...seen.values()].every((v) => v.length === 1), JSON.stringify([...seen]));
const e1256 = enc.encodeText('سلام کتاب پدر ی', 'windows-1256', false);
ok('1256 substitutes ی/ک instead of ?', e1256.lossy === 0 && e1256.substituted === 1, JSON.stringify({ l: e1256.lossy, s: e1256.substituted }));
ok('1256 decode back', enc.decodeBytes(e1256.bytes, 'windows-1256').text === 'سلام کتاب پدر ي', enc.decodeBytes(e1256.bytes, 'windows-1256').text);
const ts = await load('/src/features/tests/testsService.ts');
const listed = ts.parseListTests(['Build started', 'The following Tests are available:', '    A.B.One', '    A.B.Two(x: 1)', '', 'done']);
ok('parseListTests', listed.length === 2 && listed[1] === 'A.B.Two(x: 1)', JSON.stringify(listed));
ok('buildFilter', ts.buildFilter(['A.B.One', 'A.B.Two(x: 1)']) === 'FullyQualifiedName=A.B.One|FullyQualifiedName~A.B.Two', ts.buildFilter(['A.B.One', 'A.B.Two(x: 1)']));
const lg = await load('/src/features/project/legacyProjectEdit.ts');
const csproj = '<Project>\r\n  <ItemGroup>\r\n    <Compile Include="Form1.cs">\r\n      <SubType>Form</SubType>\r\n    </Compile>\r\n    <Compile Include="Form1.Designer.cs">\r\n      <DependentUpon>Form1.cs</DependentUpon>\r\n    </Compile>\r\n    <Compile Include="Sub\\A.cs" />\r\n    <Compile Include="Sub\\B.cs" />\r\n  </ItemGroup>\r\n</Project>';
let r1 = lg.syncLegacyProjectItems(csproj, 'Form1.cs', 'Main.cs');
ok('legacy rename include + DependentUpon', r1.text.includes('Include="Main.cs"') && r1.text.includes('<DependentUpon>Main.cs</DependentUpon>') && r1.text.includes('\r\n') && r1.changed === 2, JSON.stringify(r1.changed));
r1 = lg.syncLegacyProjectItems(csproj, 'Sub', 'Lib');
ok('legacy folder rename', r1.text.includes('Include="Lib\\A.cs"') && r1.text.includes('Include="Lib\\B.cs"') && r1.changed === 2);
r1 = lg.syncLegacyProjectItems(csproj, 'Form1.cs', null);
ok('legacy delete element + children', !r1.text.includes('SubType') && r1.text.includes('Form1.Designer.cs') && r1.changed === 1, r1.text.length + '');
r1 = lg.syncLegacyProjectItems(csproj, 'Sub', null);
ok('legacy delete folder', !r1.text.includes('Sub\\') && r1.changed === 2);
const th = await load('/src/features/editor/monaco/themes.ts');
const v = th.validateOverrides({ keyword: '#ff0000', 'editor.background': '00ff00', bogus: '#fff', string: 'red' });
ok('validateOverrides', Object.keys(v.valid).length === 2 && v.valid['editor.background'] === '#00ff00' && v.ignored.length === 2, JSON.stringify(v));
const defs = []; const fakeMonaco = { editor: { defineTheme: (n, d) => defs.push([n, d]) } };
th.setThemeOverrides({ keyword: '#ff0000', 'editor.background': '#010203' }); th.defineThemes(fakeMonaco);
const dk = defs.find((d) => d[0] === 'islands-dark')[1];
ok('themes apply overrides', dk.colors['editor.background'] === '#010203' && dk.rules.some((x) => x.token.includes('keyword') && x.foreground === 'ff0000'), defs.length + ' themes');
st.useSettings.getState().setValue('editor.colorScheme', 'darcula');
ok('darcula selectable', th.themeForApp('light') === 'darcula');
st.useSettings.getState().setValue('editor.colorScheme', 'auto');
ok('auto follows theme', th.themeForApp('light') === 'islands-light' && th.themeForApp('dark') === 'islands-dark');
// end-to-end: open demo workspace -> discover tests -> run one test through the simulated dotnet
try {
  await act(async () => { await reg.executeAction('workspace.openDemo.slnx'); }); await sleep(1500);
} catch (e) { info('openDemo failed', String(e)); }
info('demo actions', reg.listActions().filter((a) => a.id.startsWith('workspace.openDemo')).map((a) => a.id).join(','));
info('root', wsm.useWorkspace.getState().root);
try {
  await ts.discoverTests(); const d = ts.useTests.getState().discovered; ok('discoverTests via sim dotnet', d.length === 4, JSON.stringify(d));
  await ts.runTests(['Tests.CalculatorTests.Add']); let rs = Object.values(ts.useTests.getState().results);
  ok('run single test', rs.length === 1 && rs[0].outcome === 'Passed', JSON.stringify(rs.map((x) => x.name + ':' + x.outcome)));
  await ts.runTests(); rs = Object.values(ts.useTests.getState().results);
  ok('run all tests', rs.length === 4 && rs.filter((x) => x.outcome === 'Failed').length === 1, rs.length + '');
  await ts.rerunFailed(); rs = Object.values(ts.useTests.getState().results);
  ok('rerun failed keeps merged results', rs.length === 4 && ts.useTests.getState().results['Tests.CalculatorTests.Add'].outcome === 'Passed');
} catch (e) { ok('tests e2e', false, String(e && e.stack || e).slice(0, 300)); }
// stripe drag-reorder (jsdom: synthetic DnD events with a stub dataTransfer)
{
  const lay = await load('/src/state/layout.store.ts');
  const btns = () => qa('.stripe[data-side="left"] .stripe-group:first-child button');
  const before = btns().map((b) => b.getAttribute('aria-label'));
  const dt = { effectAllowed: '', setData() {} };
  const fire = async (el, type) => { const ev = new w.Event(type, { bubbles: true, cancelable: true }); Object.defineProperty(ev, 'dataTransfer', { value: dt }); await act(async () => { el.dispatchEvent(ev); }); };
  if (before.length >= 2) {
    await fire(btns()[0], 'dragstart'); await fire(btns()[1], 'dragover'); await fire(btns()[1], 'drop');
    const after = btns().map((b) => b.getAttribute('aria-label'));
    ok('stripe drag-reorder', after[0] === before[1] && after[1] === before[0], before.join(',') + ' -> ' + after.join(',') + ' stored=' + JSON.stringify(lay.useLayout.getState().stripeOrder));
  } else ok('stripe drag-reorder', false, 'fewer than 2 buttons ' + before.join(','));
}
// Free Memory runs the built-in cache droppers (git/search/nuget/type index)
{
  const ra2 = await load('/src/features/resources/resourceActions.ts');
  const r = await ra2.freeMemory();
  ok('freeMemory runs built-in droppers', /5 caches|\d+ caches/.test(r.summary), r.summary);
}
// Git remotes through the fake (demo) service + the same runOp the dialog uses
try {
  const gc = await load('/src/features/git/controller.ts'); const ops = await load('/src/features/git/ops.tsx');
  const wr = wsm.useWorkspace.getState().root; await gc.discover(wr); await sleep(300);
  if (!gc.useGit.getState().root) { await gc.getService().init(wr, { branch: 'main' }); await gc.discover(wr); await sleep(500); }
  const root = gc.useGit.getState().root; info('git root', root, 'demo', gc.useGit.getState().demo);
  if (root) {
    const before = (await gc.getService().remotes(root)).length;
    const r1 = await ops.runOp({ t: 'remoteAdd', name: 'upstream', url: 'https://example.com/a.git' }, { label: 'Add Remote', quietErrors: true });
    const mid = await gc.getService().remotes(root);
    const r2 = await ops.runOp({ t: 'remoteRemove', name: 'upstream' }, { label: 'Remove Remote', quietErrors: true });
    const after = (await gc.getService().remotes(root)).length;
    ok('git remote add/remove (fake service)', !!r1 && !!r2 && mid.length === before + 1 && after === before, `${before}/${mid.length}/${after}`);
  } else ok('git remote add/remove (fake service)', false, 'no repo root');
} catch (e) { ok('git remotes', false, String(e && e.stack || e).slice(0, 200)); }
// Regression (10A-2): `memory.hiddenScrollback` threw "Unknown setting" through the tool-settings reader (idle sweep, every minute)
try {
  const ts = await load('/src/features/dotnet/toolSettings.ts'); const xv = await load('/src/features/terminal/xtermView.ts');
  const ra3 = await load('/src/features/resources/resourceActions.ts'); const central = await load('/src/features/settings/api.ts');
  const keys = ['memory.hiddenScrollback', 'memory.idleMinutes', 'memory.warnMb', 'editor.fontSize'].filter((k) => sreg.getDefinition(k));
  ok('toolSettings reads central keys', keys.every((k) => ts.getSetting(k) === central.getSetting(k)), keys.join(','));
  let threw = false; try { ts.getSetting('no.such.key'); } catch { threw = true; } ok('toolSettings still throws for truly unknown keys', threw);
  ok('trimHiddenTerminals() does not throw', typeof xv.trimHiddenTerminals() === 'number');
  ok('runDropper(terminal) resolves', typeof (await ra3.runDropper('terminal')) === 'number');
} catch (e) { ok('hiddenScrollback regression', false, String(e && e.stack || e).slice(0, 300)); }
// 10A-2: patch generator, switcher early release, new settings + consumers, action wiring
try {
  const pm = await load('/src/features/git/patch.ts'); sum('git patch self-tests', pm.runPatchSelfTests());
  const fs = await import('node:fs'); const cp = await import('node:child_process'); const os = await import('node:os');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kkpatch-')); const sh = (c) => cp.execSync(c, { cwd: dir, stdio: 'pipe' }).toString();
  const before = Array.from({ length: 30 }, (_, i) => `line ${i}`).join('\n') + '\nلا نهایه';
  const after = before.replace('line 3\n', 'LINE 3\n').replace('line 25\n', 'line 25\nextra\n') + '\n';
  try {
    sh('git init -q .'); fs.writeFileSync(path.join(dir, 'a.txt'), before); sh('git add . && git -c user.email=a@b -c user.name=n commit -qm base');
    fs.writeFileSync(path.join(dir, 'a.txt'), after); const patch = pm.buildPatch([{ path: 'a.txt', before, after }, { path: 'n.txt', before: null, after: 'new\n' }]);
    sh('git checkout -q -- a.txt'); fs.writeFileSync(path.join(dir, 'p.patch'), patch); sh('git apply --check p.patch'); sh('git apply p.patch');
    ok('git apply accepts our patch and reproduces the file', fs.readFileSync(path.join(dir, 'a.txt'), 'utf8') === after && fs.readFileSync(path.join(dir, 'n.txt'), 'utf8') === 'new\n');
  } catch (e) { ok('git apply accepts our patch', false, String(e.stderr || e).slice(0, 200)); }
  const sw = await load('/src/features/search/Switcher.tsx');
  sw.armSwitcher(); w.dispatchEvent(new w.KeyboardEvent('keyup', { key: 'Control', bubbles: true }));
  ok('switcher remembers Ctrl released before mount', sw.consumeEarlyRelease() === true && sw.consumeEarlyRelease() === false);
  sw.armSwitcher(); ok('switcher without release stays false', sw.consumeEarlyRelease() === false);
  const central = await load('/src/features/settings/api.ts');
  for (const k of ['explorer.confirmDelete', 'explorer.hiddenNames', 'system.fileReload', 'search.persianVariants']) ok(`setting registered ${k}`, !!sreg.getDefinition(k), JSON.stringify(central.getSetting(k)));
  const ff = await load('/src/features/search/find/findStore.ts');
  central.setSetting('search.persianVariants', false); ok('Find default follows search.persianVariants', ff.useFind.getState().opts.persian === false);
  central.setSetting('search.persianVariants', true); ok('Find default restored', ff.useFind.getState().opts.persian === true);
  const acts = reg.listActions().map((a) => a.id);
  for (const id of ['git.compareClipboard', 'git.createPatch', 'git.copyPatch']) ok(`action ${id} registered + in menu model`, acts.includes(id));
  const sr = fs.readFileSync('src/features/search/register.ts', 'utf8'); ok('Git menu lists the new actions', ['git.compareClipboard', 'git.createPatch', 'git.copyPatch'].every((i) => sr.includes(`'${i}'`)));
} catch (e) { ok('10A-2 checks', false, String(e && e.stack || e).slice(0, 400)); }
// 10A-2: Explorer "Show Members"
try {
  const tr = await load('/src/features/explorer/tree.ts'); const exs = await load('/src/features/explorer/explorerStore.ts');
  const syms = [{ name: 'Program', spriteKind: 'class', nameLine: 3, nameColumn: 7, children: [{ name: 'Main', detail: 'void', spriteKind: 'method', nameLine: 5, nameColumn: 10, children: [] }] }];
  const nodes = tr.symbolsToNodes('C:/x/Program.cs', syms);
  ok('symbolsToNodes maps nested members', nodes.length === 1 && nodes[0].children?.[0].name === 'Main' && nodes[0].children[0].data.line === 5 && nodes[0].kind === 'member');
  ok('symbolsToNodes honours the cap', tr.symbolsToNodes('f', Array.from({ length: 1000 }, (_, i) => ({ name: 'm' + i, spriteKind: 'method', nameLine: i, nameColumn: 1, children: [] }))).length === tr.MEMBER_CAP);
  exs.useExplorer.getState().setOption('showMembers', true); tr.explorerTree.memberSource = async () => syms; tr.explorerTree.rebuild();
  const queue = [...tr.explorerTree.roots]; let file = null; let guardN = 0;
  while (queue.length && !file && guardN++ < 60) {
    const n = queue.shift(); if (['root', 'dir', 'project', 'solution', 'solutionFolder'].includes(n.kind)) { await tr.explorerTree.load(n); queue.push(...(n.children ?? [])); }
    else if (n.kind === 'file' && n.data?.members) file = n;
  }
  ok('a .cs file node is expandable when Show Members is on', !!file, file?.name);
  if (file) {
    await tr.explorerTree.load(file);
    ok('expanding the file lists members (Program ▸ Main)', file.children?.[0]?.kind === 'member' && file.children[0].children?.[0]?.name === 'Main', JSON.stringify(file.children?.map((c) => c.name)));
    ok('member ids registered for selection/reveal', !!tr.explorerTree.get(file.children[0].id));
    tr.explorerTree.memberSource = async () => []; await tr.explorerTree.load(file);
    ok('empty result shows a message node and re-expands refresh', file.children?.[0]?.kind === 'message');
  }
  exs.useExplorer.getState().setOption('showMembers', false); tr.explorerTree.rebuild();
  ok('Show Members off → no member flags', ![...tr.explorerTree.byId.values()].some((n) => n.data?.members));
} catch (e) { ok('show members', false, String(e && e.stack || e).slice(0, 400)); }
// 10A-2: Find "Project Files" scope is the owning project's folder
try {
  const ff2 = await load('/src/features/search/find/findStore.ts'); const ps = await load('/src/features/project/projectService.ts'); const es = await load('/src/features/editor/service/EditorService.ts');
  const wr2 = wsm.useWorkspace.getState().root; const file = (await (await load('/src/app/services.ts')).platformReady).fs; 
  const opts = { ...ff2.useFind.getState().opts, scope: 'project' };
  ok('project scope without active file falls back to workspace root', ff2.searchRoot(opts, wr2) === wr2);
  const proj = ps.projectService.getProjectForFile; ps.projectService.getProjectForFile = () => ({ path: 'C:/Demo/WebShop/src/Web/Web.csproj' });
  Object.defineProperty(es.EditorService, 'activePath', { get: () => 'C:/Demo/WebShop/src/Web/Program.cs', configurable: true });
  ok('project scope → owning project folder', ff2.searchRoot(opts, wr2) === 'C:/Demo/WebShop/src/Web', ff2.searchRoot(opts, wr2));
  ok('other scopes keep the workspace root', ff2.searchRoot({ ...opts, scope: 'solution' }, wr2) === wr2);
  ps.projectService.getProjectForFile = proj;
} catch (e) { ok('find project scope', false, String(e && e.stack || e).slice(0, 300)); }
// 10A-2: explorer.confirmDelete + explorer.hiddenNames consumers (real tree / commands on MemoryFs)
try {
  const central = await load('/src/features/settings/api.ts'); const cmds = await load('/src/features/explorer/commands.ts'); const tr = await load('/src/features/explorer/tree.ts');
  const fsv = (await (await load('/src/app/services.ts')).platformReady).fs; const base = 'C:/Demo/WebShop';
  await fsv.mkdir(`${base}/zz_hidden_test`, { recursive: true }).catch(() => undefined); await fsv.writeBytes(`${base}/zz_hidden_test/a.txt`, new TextEncoder().encode('x')); await fsv.writeBytes(`${base}/zz_del.txt`, new TextEncoder().encode('x'));
  const names = async () => (await tr.explorerTree.dirChildren(base, { id: 'r', kind: 'root', name: 'r', path: base, children: [] }, undefined, [])).map((n) => n.name);
  const shown = await names(); central.setSetting('explorer.hiddenNames', ['bin', 'zz_hidden_test']); const hidden = await names(); central.setSetting('explorer.hiddenNames', ['bin', 'obj', '.vs', '.idea', 'node_modules', '.git']);
  ok('explorer.hiddenNames filters the real directory listing', shown.includes('zz_hidden_test') && !hidden.includes('zz_hidden_test'), `${shown.length}→${hidden.length}`);
  central.setSetting('explorer.confirmDelete', false);
  await cmds.deleteNodes([{ id: 'file:' + base + '/zz_del.txt', kind: 'file', name: 'zz_del.txt', path: `${base}/zz_del.txt` }]);
  ok('confirmDelete=false deletes without a dialog', (await fsv.stat(`${base}/zz_del.txt`)) === null || (await fsv.stat(`${base}/zz_del.txt`)) === undefined);
  central.setSetting('explorer.confirmDelete', true); await fsv.remove(`${base}/zz_hidden_test`, { recursive: true }).catch(() => undefined);
} catch (e) { ok('explorer settings consumers', false, String(e && e.stack || e).slice(0, 400)); }
await sleep(200); process.exit(0);
