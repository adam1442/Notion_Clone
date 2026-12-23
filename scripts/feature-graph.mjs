#!/usr/bin/env node
// Builds docs/plugins/feature-graph.md (who imports whom between feature folders) and the module table of
// docs/plugins/MIGRATION.md. Run: node scripts/feature-graph.mjs   (no dependencies; plain import-statement scan)
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const src = path.join(root, 'src');

/** name → [folder, decision, risk, reason, contributes] ; `plugin` entries are verified against the catalog. */
const MODULES = {
  trust: ['features/trust', 'core', 'high', 'Workspace Trust gate for process/pty/LSP; the safety net.', 'action gate, status widget, dialogs'],
  updates: ['features/updates', 'core', 'med', 'Self-update; must work when plugins are broken.', 'actions, settings'],
  spell: ['features/spell', 'plugin', 'low', 'Self-contained; worker released on disable.', 'settings, actions, subscription'],
  explorer: ['features/explorer', 'core', 'high', 'Primary shell tool window; Explorer menu contributors depend on it.', 'tool window, actions'],
  git: ['features/git', 'later', 'high', 'Explorer decorations, status widget, code lens, commit/log windows, many imports from other features.', 'tool windows, widgets, decorations'],
  terminal: ['features/terminal', 'later', 'high', 'PTY lifecycle + Workspace Trust; xterm instances cannot be torn down by scope yet.', 'tool window, actions'],
  run: ['features/run', 'later', 'high', 'RunService is called by hotreload, scratch, debug, tests, welcome.', 'tool windows, actions'],
  debug: ['features/debug', 'later', 'high', 'Debug session state is read by run/performance/status widgets.', 'tool window, actions'],
  problems: ['features/problems', 'core', 'med', 'Diagnostics shell contract (counts widget, Problems window).', 'tool window, widget'],
  nuget: ['features/nuget', 'later', 'high', 'Shares project/restore services with dependencies and the project system.', 'tool window, actions'],
  search: ['features/search', 'core', 'high', 'Search Everywhere, Find in Files, Go to; other features add providers to it.', 'actions, popups'],
  'shell/sidebar': ['shell/sidebar', 'core', 'high', 'Sidebar/stripe contract (docs/SIDEBAR.md).', 'actions, settings page'],
  bookmarks: ['features/bookmarks', 'later', 'med', 'Editor gutter decorations + persistence subscriptions + timers need explicit stop(); search provider is already disposable.', 'tool window, actions, gutter'],
  postfix: ['features/postfix', 'plugin', 'low', 'Monaco provider adopted by the scope.', 'settings, provider'],
  mvvm: ['features/mvvm', 'plugin', 'low', 'Monaco provider adopted by the scope.', 'actions, provider'],
  bindingErrors: ['features/bindingErrors', 'plugin', 'low', 'Tool window + status widget + provider.', 'tool window, widget, provider'],
  hotreload: ['features/hotreload', 'plugin', 'med', 'Actions + widget only; session watchers are released when a session ends.', 'actions, widget'],
  notifications: ['features/notifications', 'core', 'med', 'Notification center used by everything.', 'tool window'],
  statusbar: ['features/statusbar', 'core', 'low', 'Status bar contract.', 'widgets'],
  editor: ['features/editor', 'core', 'high', 'The editor.', 'actions, settings'],
  lsp: ['features/lsp', 'core', 'high', 'C# intelligence.', 'actions, widget'],
  inlay: ['features/inlay', 'later', 'med', 'Appearance subscriptions + Monaco hints provider registered from LSP start; needs stop() functions.', 'settings, provider'],
  codelens: ['features/codelens', 'later', 'med', 'Contributors are fed by lsp/git/xaml; `startCodeLensAppearance` and a document pointer listener have no stop().', 'provider, contributors'],
  xaml: ['features/xaml', 'later', 'high', 'XAML/WPF intelligence: preview host, x3, code-behind; deeply tied to lsp, project and editor.', 'many'],
  history: ['features/history', 'plugin', 'med', 'All listeners are scope-tracked emitters; settings moved into register().', 'actions, settings, listeners'],
  recovery: ['features/recovery', 'core', 'high', 'Crash/session recovery safety net.', 'actions, settings'],
  cleanup: ['features/cleanup', 'plugin', 'med', 'Formatter + save listener are scope-tracked.', 'actions, formatter'],
  tests: ['features/tests', 'later', 'high', 'Test explorer shares build/run services, status widget and code-lens.', 'tool window, widget'],
  services: ['features/services', 'core', 'med', 'Output viewer; overrides lsp.showLog (must stay after lsp).', 'tool window'],
  settings: ['features/settings', 'core', 'high', 'Settings registry and dialog.', 'dialog'],
  diagnostics: ['features/diagnostics', 'core', 'high', 'Diagnostics pipeline and appearance.', 'actions, widget'],
  resources: ['features/resources', 'core', 'med', 'Performance marks, power save, memory budget.', 'widgets'],
  about: ['features/about', 'core', 'low', 'About dialog and credits.', 'actions'],
  welcome: ['features/welcome', 'core', 'med', 'Start screen.', 'screen'],
  'project/properties': ['features/project/properties', 'later', 'med', 'Part of the project system (tool window + MSBuild editing).', 'tool window'],
  resx: ['features/resx', 'plugin', 'med', 'Actions + settings are scoped; language hooks install Monaco code actions that cannot be unloaded → needsReload.', 'actions, hooks'],
  publish: ['features/publish', 'plugin', 'low', 'Tool window + actions.', 'tool window, actions'],
  editorconfig: ['features/editorconfig', 'plugin', 'low', 'Actions + settings; the visual editor overlay stays in the editor shell.', 'actions, settings'],
  assets: ['features/assets', 'plugin', 'med', 'Tool window + hover provider (disposable).', 'tool window, hover'],
  dependencies: ['features/dependencies', 'plugin', 'low', 'Tool window + actions.', 'tool window, actions'],
  decompile: ['features/decompile', 'plugin', 'low', 'Doc bar, menu contributors, actions.', 'actions, doc bar, menus'],
  generated: ['features/generated', 'plugin', 'low', 'Doc bar, explorer contributors, watchers stopped on dispose.', 'actions, doc bar, menus'],
  ef: ['features/ef', 'plugin', 'low', 'Tool window, explorer contributor, actions.', 'tool window, actions'],
  performance: ['features/performance', 'plugin', 'low', 'Tool window; sampler only runs while mounted.', 'tool window, actions'],
  externalTools: ['features/externalTools', 'plugin', 'low', 'Per-tool actions released via trackFn.', 'actions, menus'],
  scratch: ['features/scratch', 'plugin', 'med', 'Tool window, doc bar, search provider, completion provider (all disposable).', 'tool window, doc bar, search provider'],
  plugins: ['features/plugins', 'core', 'high', 'The Plugin Manager itself.', 'page, actions'],
};

function listFiles(dir) {
  const out = [];
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) out.push(...listFiles(p));
    else if (/\.(ts|tsx)$/.test(e.name) && !/\.test\.tsx?$/.test(e.name) && !p.includes('__tests__')) out.push(p);
  }
  return out;
}

const owners = Object.entries(MODULES).map(([name, v]) => [name, v[0]]).sort((a, b) => b[1].length - a[1].length);
const ownerOf = (rel) => owners.find(([, folder]) => rel === folder || rel.startsWith(folder + '/'))?.[0] ?? null;
const edges = new Map();
for (const file of listFiles(src)) {
  const rel = path.relative(src, file).replace(/\\/g, '/');
  const from = ownerOf(rel);
  if (!from) continue;
  const text = fs.readFileSync(file, 'utf8');
  for (const m of text.matchAll(/(?:from|import)\s*\(?\s*'(@\/[^']+)'/g)) {
    const to = ownerOf(m[1].slice(2));
    if (!to || to === from) continue;
    const key = `${from}→${to}`;
    edges.set(key, (edges.get(key) ?? 0) + 1);
  }
}
const dependents = Object.fromEntries(Object.keys(MODULES).map((n) => [n, []]));
const deps = Object.fromEntries(Object.keys(MODULES).map((n) => [n, []]));
for (const [key, count] of edges) {
  const [from, to] = key.split('→');
  dependents[to].push(`${from} (${count})`);
  deps[from].push(`${to} (${count})`);
}

let graph = '# Feature dependency graph\n\nGenerated by `node scripts/feature-graph.mjs` (static `import` statements between the feature folders of `docs/plugins/MIGRATION.md`; type-only imports included). A plugin must not import the internals of another **optional** plugin: use `extensionDependencies` or a guarded lookup such as `getAction(id)?.run`.\n\n| Feature | Imports (count) | Imported by (count) |\n|---|---|---|\n';
for (const name of Object.keys(MODULES)) graph += `| \`${name}\` | ${deps[name].sort().join(', ') || '—'} | ${dependents[name].sort().join(', ') || '—'} |\n`;
const pluginNames = Object.entries(MODULES).filter(([, v]) => v[1] === 'plugin').map(([n]) => n);
graph += '\n## Cross-links between converted plugins\n\n';
const cross = [...edges].filter(([k]) => { const [a, b] = k.split('→'); return pluginNames.includes(a) && pluginNames.includes(b); });
graph += cross.length ? cross.map(([k, c]) => `* \`${k.replace('→', '` → `')}\` (${c})`).join('\n') + '\n' : 'None: no converted plugin imports another converted plugin.\n';
graph += '\n## Core code that imports a converted plugin (must stay guarded)\n\n';
const intoPlugins = [...edges].filter(([k]) => { const [a, b] = k.split('→'); return !pluginNames.includes(a) && pluginNames.includes(b); });
graph += intoPlugins.length ? intoPlugins.map(([k, c]) => `* \`${k.replace('→', '` → `')}\` (${c})`).join('\n') + '\n' : 'None.\n';
fs.writeFileSync(path.join(root, 'docs/plugins/feature-graph.md'), graph);

let table = '| Module | Contributes | Imported by (feature folders) | Disposability | Risk | Decision | Reason |\n|---|---|---|---|---|---|---|\n';
for (const [name, [, decision, risk, reason, what]] of Object.entries(MODULES)) {
  const disposable = decision === 'plugin' ? 'yes (scope + tests)' : decision === 'core' ? 'n/a (never disabled)' : 'partial / no';
  table += `| \`${name}\` | ${what} | ${dependents[name].map((d) => d.replace(/ \(\d+\)/, '')).join(', ') || '—'} | ${disposable} | ${risk} | **${decision}** | ${reason} |\n`;
}
fs.writeFileSync(path.join(root, 'docs/plugins/.migration-table.md'), table);
console.log(`${Object.keys(MODULES).length} modules, ${edges.size} edges; plugins=${pluginNames.length}`);
for (const [k, c] of intoPlugins) console.log('core→plugin', k, c);
for (const [k, c] of cross) console.log('plugin→plugin', k, c);
