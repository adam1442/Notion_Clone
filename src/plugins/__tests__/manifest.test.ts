import { describe, expect, it } from 'vitest';
import { isCompatible, isValidActivationEvent, pluginIdProblem, validateManifest } from '../packaging/manifest';
import { baseManifest } from './helpers';

const errorsOf = (m: unknown, opts?: { allowBuiltin?: boolean }): string[] => validateManifest(m, opts).errors.map((e) => `${e.path}: ${e.message}`);
const hasError = (m: unknown, path: string, opts?: { allowBuiltin?: boolean }): boolean => validateManifest(m, opts).errors.some((e) => e.path === path || e.path.startsWith(`${path}.`) || e.path.startsWith(`${path}[`));

describe('plugin id rules', () => {
  it.each(['acme.demo', 'a1.b-c', 'acme.my-plugin', 'x.y.z', '0a.1b'])('accepts %s', (id) => expect(pluginIdProblem(id)).toBeNull());
  it.each([
    ['', /3–64/], ['ab', /3–64/], ['a'.repeat(65), /3–64/], ['nodot', /publisher\.name/], ['Acme.demo', /segment/], ['acme.-demo', /segment/], ['acme..demo', /segment/],
    ['acme.demo_x', /segment/], ['acme.demo.', /segment/], ['acme.con', /reserved Windows/], ['nul.plugin', /reserved Windows/], ['acme.com1', /reserved Windows/], ['acme.dëmo', /segment/],
  ] as const)('rejects %j', (id, re) => expect(pluginIdProblem(id)).toMatch(re));
  it('rejects non-strings', () => expect(pluginIdProblem(42)).toMatch(/string/));
});

describe('manifest: valid', () => {
  it('accepts the minimal declarative manifest and fills defaults', () => {
    const r = validateManifest(baseManifest());
    expect(r.ok).toBe(true);
    const m = r.manifest!;
    expect(m.name).toBe('demo');
    expect(m.displayName).toBe('Demo');
    expect(m.readme).toBe('README.md');
    expect(m.permissions).toEqual([]);
    expect(m.capabilities.untrustedWorkspaces).toBe('limited');
    expect(m.needsReload).toBe(false);
  });
  it('accepts a name instead of a displayName', () => {
    const r = validateManifest(baseManifest({ displayName: undefined, name: 'demo' }));
    expect(r.ok).toBe(true);
    expect(r.manifest!.displayName).toBe('demo');
  });
  it('accepts a full code manifest', () => {
    const r = validateManifest(baseManifest({
      kind: 'code', main: 'dist/main.js', activationEvents: ['onLanguage:xyz', 'onStartup', 'onCommand:acme.demo.run'],
      permissions: ['editor.language', 'editor.commands', 'ui.statusBar'], categories: ['Languages'], keywords: ['a', 'b'],
      repository: 'https://example.com/r', homepage: 'https://example.com', bugs: 'https://example.com/b', license: 'MIT', changelog: 'CHANGELOG.md',
      recommendations: { fileExtensions: ['.xyz'], fileNames: ['xyzfile'] }, preview: true, extensionDependencies: { 'acme.base': '^1.0.0' },
      capabilities: { untrustedWorkspaces: 'supported' },
    }));
    expect(r.errors).toEqual([]);
    expect(r.ok).toBe(true);
  });
  it('allows built-ins with the reserved prefix and the core flag', () => {
    const r = validateManifest(baseManifest({ id: 'kekenik.glsl', kind: 'builtin', core: true }), { allowBuiltin: true });
    expect(r.errors).toEqual([]);
    expect(r.manifest!.core).toBe(true);
  });
  it('tolerates unknown top-level properties with a warning', () => {
    const r = validateManifest(baseManifest({ mystery: 1 }));
    expect(r.ok).toBe(true);
    expect(r.warnings.some((w) => w.path === 'mystery')).toBe(true);
  });
  it('accepts Persian display names and descriptions', () => {
    expect(validateManifest(baseManifest({ displayName: 'افزونه نمونه', description: 'توضیح فارسی' })).ok).toBe(true);
  });
});

describe('manifest: invalid matrix', () => {
  const cases: [string, Record<string, unknown>, string][] = [
    ['wrong schema', { schema: 2 }, 'schema'],
    ['missing schema', { schema: undefined }, 'schema'],
    ['missing id', { id: undefined }, 'id'],
    ['bad id', { id: 'Bad Id' }, 'id'],
    ['reserved prefix for non-builtin', { id: 'kekenik.evil' }, 'id'],
    ['builtin kind from a package', { kind: 'builtin', id: 'kekenik.x' }, 'kind'],
    ['unknown kind', { kind: 'native' }, 'kind'],
    ['missing kind', { kind: undefined }, 'kind'],
    ['no name and no displayName', { displayName: undefined }, 'name'],
    ['displayName too long', { displayName: 'x'.repeat(49) }, 'displayName'],
    ['empty displayName', { displayName: '' }, 'displayName'],
    ['bad machine name', { name: 'Bad Name' }, 'name'],
    ['missing version', { version: undefined }, 'version'],
    ['non-strict version', { version: '1.0' }, 'version'],
    ['v-prefixed version', { version: 'v1.0.0' }, 'version'],
    ['missing publisher', { publisher: undefined }, 'publisher'],
    ['missing description', { description: undefined }, 'description'],
    ['description too long', { description: 'd'.repeat(201) }, 'description'],
    ['engines missing', { engines: undefined }, 'engines'],
    ['engines range invalid', { engines: { kekenik: 'banana', api: 1 } }, 'engines.kekenik'],
    ['engines api wrong', { engines: { kekenik: '*', api: 2 } }, 'engines.api'],
    ['icon missing', { icon: undefined }, 'icon'],
    ['icon wrong extension', { icon: 'icon.gif' }, 'icon'],
    ['icon traversal', { icon: '../icon.png' }, 'icon'],
    ['icon absolute', { icon: '/icon.png' }, 'icon'],
    ['icon backslash', { icon: 'a\\icon.png' }, 'icon'],
    ['icon reserved name', { icon: 'CON.png' }, 'icon'],
    ['readme not markdown', { readme: 'README.txt' }, 'readme'],
    ['changelog not markdown', { changelog: 'CHANGES.txt' }, 'changelog'],
    ['main on declarative', { main: 'dist/a.js' }, 'main'],
    ['code without main', { kind: 'code' }, 'main'],
    ['main not js', { kind: 'code', main: 'dist/a.txt' }, 'main'],
    ['unknown category', { categories: ['Cooking'] }, 'categories'],
    ['too many keywords', { keywords: Array.from({ length: 11 }, (_, i) => `k${i}`) }, 'keywords'],
    ['repository not a URL', { repository: 'git@github.com:x/y' }, 'repository'],
    ['unknown activation event', { kind: 'code', main: 'a.js', activationEvents: ['onMagic'] }, 'activationEvents'],
    ['bad onLanguage', { kind: 'code', main: 'a.js', activationEvents: ['onLanguage:'] }, 'activationEvents'],
    ['unknown permission', { permissions: ['root.access'] }, 'permissions'],
    ['declarative asks workspace.read', { permissions: ['workspace.read'] }, 'permissions'],
    ['code asks process.spawn', { kind: 'code', main: 'a.js', permissions: ['process.spawn'] }, 'permissions'],
    ['dependency on itself', { extensionDependencies: { 'acme.demo': '*' } }, 'extensionDependencies'],
    ['dependency bad id', { extensionDependencies: { 'BAD': '*' } }, 'extensionDependencies'],
    ['dependency bad range', { extensionDependencies: { 'acme.base': 'nope' } }, 'extensionDependencies'],
    ['recommendation extension without dot', { recommendations: { fileExtensions: ['xyz'] } }, 'recommendations'],
    ['bad untrustedWorkspaces', { capabilities: { untrustedWorkspaces: 'yes' } }, 'capabilities.untrustedWorkspaces'],
    ['core without builtin rights', { core: true }, 'core'],
    ['contributes not an object', { contributes: [] }, 'contributes'],
    ['language id with uppercase', { contributes: { languages: [{ id: 'XYZ' }] } }, 'contributes.languages[0].id'],
    ['language extension without dot', { contributes: { languages: [{ id: 'xyz', extensions: ['xyz'] }] } }, 'contributes.languages[0].extensions'],
    ['empty sniffer marker', { contributes: { languages: [{ id: 'xyz', extensions: ['.x'], contentSniffer: [''] }] } }, 'contributes.languages[0].contentSniffer'],
    ['grammar path traversal', { contributes: { grammars: [{ language: 'xyz', path: '../g.json' }] } }, 'contributes.grammars[0].path'],
    ['grammar not json', { contributes: { grammars: [{ language: 'xyz', path: 'g.txt' }] } }, 'contributes.grammars[0].path'],
    ['snippet without language', { contributes: { snippets: [{ path: 's.json' }] } }, 'contributes.snippets[0].language'],
    ['command foreign id', { contributes: { commands: [{ id: 'other.cmd', title: 'T', action: 'editor.format' }] } }, 'contributes.commands[0].id'],
    ['declarative command without action', { contributes: { commands: [{ id: 'acme.demo.run', title: 'Run' }] } }, 'contributes.commands[0]'],
    ['command without title', { contributes: { commands: [{ id: 'acme.demo.run', action: 'x.y' }] } }, 'contributes.commands[0].title'],
    ['keybinding invalid key', { contributes: { keybindings: [{ command: 'a.b', key: 'ctrl+' }] } }, 'contributes.keybindings[0].key'],
    ['keybinding unknown modifier', { contributes: { keybindings: [{ command: 'a.b', key: 'hyper+k' }] } }, 'contributes.keybindings[0].key'],
    ['setting default type mismatch', { contributes: { configuration: { properties: { a: { type: 'boolean', default: 'yes', description: 'd' } } } } }, 'contributes.configuration.properties.a.default'],
    ['setting enum without values', { contributes: { configuration: { properties: { a: { type: 'enum', default: 'x', description: 'd' } } } } }, 'contributes.configuration.properties.a.enum'],
    ['setting enum default outside', { contributes: { configuration: { properties: { a: { type: 'enum', enum: ['p'], default: 'q', description: 'd' } } } } }, 'contributes.configuration.properties.a.default'],
    ['setting number outside range', { contributes: { configuration: { properties: { a: { type: 'number', default: 50, minimum: 0, maximum: 10, description: 'd' } } } } }, 'contributes.configuration.properties.a.default'],
    ['setting unknown type', { contributes: { configuration: { properties: { a: { type: 'object', default: {}, description: 'd' } } } } }, 'contributes.configuration.properties.a.type'],
    ['setting array of numbers', { contributes: { configuration: { properties: { a: { type: 'array', default: [1], description: 'd' } } } } }, 'contributes.configuration.properties.a.default'],
    ['setting without description', { contributes: { configuration: { properties: { a: { type: 'string', default: '' } } } } }, 'contributes.configuration.properties.a.description'],
    ['setting key with space', { contributes: { configuration: { properties: { 'a b': { type: 'string', default: '', description: 'd' } } } } }, 'contributes.configuration.properties.a b'],
    ['semantic type with dash', { contributes: { semanticTokenTypes: [{ id: 'my-type' }] } }, 'contributes.semanticTokenTypes[0].id'],
    ['semantic scopes bad selector', { contributes: { semanticTokenScopes: [{ scopes: { '1bad': ['a'] } }] } }, 'contributes.semanticTokenScopes[0].scopes.1bad'],
    ['status item bad alignment', { contributes: { statusBarItems: [{ id: 'a.b', text: 't', alignment: 'middle' }] } }, 'contributes.statusBarItems[0].alignment'],
    ['file icon without target', { contributes: { fileIcons: [{ iconName: 'a.txt' }] } }, 'contributes.fileIcons[0]'],
    ['file icon svg with script', { contributes: { fileIcons: [{ extensions: ['.x'], svg: '<svg><script>1</script></svg>' }] } }, 'contributes.fileIcons[0].svg'],
    ['too many languages', { contributes: { languages: Array.from({ length: 21 }, (_, i) => ({ id: `l${i}`, extensions: [`.l${i}`] })) } }, 'contributes.languages'],
  ];
  it.each(cases)('%s', (_name, patch, path) => {
    const manifest = baseManifest(patch);
    for (const [k, v] of Object.entries(patch)) if (v === undefined) delete manifest[k];
    const r = validateManifest(manifest);
    expect(r.ok, errorsOf(manifest).join('\n')).toBe(false);
    expect(hasError(manifest, path), `expected an error at "${path}" but got:\n${errorsOf(manifest).join('\n')}`).toBe(true);
  });
  it.each([null, 42, 'str', [], undefined])('rejects a non-object root: %j', (raw) => {
    expect(validateManifest(raw).ok).toBe(false);
  });
  it('every error carries a path and a reason', () => {
    for (const e of validateManifest({ schema: 5 }).errors) {
      expect(typeof e.path).toBe('string');
      expect(e.message.length).toBeGreaterThan(3);
    }
  });
});

describe('manifest: warnings', () => {
  it('warns when a code plugin has no activation events', () => {
    const r = validateManifest(baseManifest({ kind: 'code', main: 'a.js', contributes: {} }));
    expect(r.warnings.some((w) => w.path === 'activationEvents')).toBe(true);
  });
  it('warns about "*" activation', () => {
    const r = validateManifest(baseManifest({ kind: 'code', main: 'a.js', activationEvents: ['*'] }));
    expect(r.warnings.some((w) => /prefer specific/.test(w.message))).toBe(true);
  });
  it('warns about a declarative plugin that contributes nothing', () => {
    expect(validateManifest(baseManifest({ contributes: {} })).warnings.some((w) => w.path === 'contributes')).toBe(true);
  });
  it('warns about languages without any association', () => {
    expect(validateManifest(baseManifest({ contributes: { languages: [{ id: 'abc' }] } })).warnings.length).toBeGreaterThan(0);
  });
});

describe('activation events and compatibility', () => {
  it.each(['onStartup', '*', 'onLanguage:glsl', 'onFileExtension:.vert', 'onCommand:acme.demo.run', 'onWorkspaceContains:**/*.glsl', 'onSetting:plugin.acme.demo.level'])('valid %s', (e) => expect(isValidActivationEvent(e)).toBe(true));
  it.each(['', 'onLanguage', 'onLanguage:UPPER', 'onFileExtension:vert', 'onCommand:', 'onWorkspaceContains:', 'startup'])('invalid %j', (e) => expect(isValidActivationEvent(e)).toBe(false));
  it('checks the engine range and API level against the app version', () => {
    const m = validateManifest(baseManifest()).manifest!;
    expect(isCompatible(m, '0.0.20')).toBe(true);
    expect(isCompatible(m, '0.0.21')).toBe(false);
    expect(isCompatible({ ...m, engines: { kekenik: '>=0.0.1', api: 1 } }, '0.5.0')).toBe(true);
  });
});
