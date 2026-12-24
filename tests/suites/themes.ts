// Run: node scripts/run-ts-check.mjs tests/suites (via tests/suites.test.ts)
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { BUILTIN_THEMES, parseThemeFile, resolveTheme, themeCss, stripJsonComments } from '../../src/features/themes/model';
import { themeFileRules } from '../../src/features/themes/tokenRules';
import { SEMANTIC_TOKEN_MODIFIERS, tagLanguage } from '../../src/features/editor/monaco/semanticLegend';
import { SYMBOL_MAP } from '../../src/ui/icons/sprite';

// built-in themes are valid and complete
for (const [id, f] of Object.entries(BUILTIN_THEMES)) {
  const parsed = parseThemeFile(JSON.stringify(f));
  assert.ok('file' in parsed, `${id} parses`);
  const r = resolveTheme(id, f, (x) => BUILTIN_THEMES[x]);
  for (const k of ['bg-canvas', 'bg-editor', 'bg-tool', 'text', 'accent', 'border', 'hover', 'error']) assert.ok(r.ui[k], `${id} ui.${k}`);
  assert.ok(r.editor.colors['editor.background'] && r.editor.palette.keyword && r.editor.scheme.class, `${id} editor sections`);
  assert.equal(r.icons.variant, r.type);
}

// comments + trailing commas are accepted, bad files are reported
const commented = parseThemeFile('// c\n{ "type": "light", /* x */ "name": "A", "ui": { "accent": "#f00", }, }');
assert.ok('file' in commented && commented.file.name === 'A');
assert.ok('error' in parseThemeFile('{ "type": "blue" }'));
assert.ok('error' in parseThemeFile('{ nope'));
assert.equal(stripJsonComments('{"a":"//not a comment"}'), '{"a":"//not a comment"}');

// extends: child overrides win, the rest is inherited
const child = { type: 'dark' as const, extends: 'islands-dark', name: 'Child', ui: { accent: '#ff0000' }, editor: { palette: { keyword: '#00FF00' } } };
const rc = resolveTheme('child', child, (x) => (x === 'child' ? child : BUILTIN_THEMES[x]));
assert.equal(rc.ui.accent, '#ff0000');
assert.equal(rc.ui['bg-editor'], BUILTIN_THEMES['islands-dark'].ui!['bg-editor']);
assert.equal(rc.editor.palette.keyword, '#00FF00');
assert.match(themeCss(rc), /--accent: #ff0000/);
assert.match(themeCss(resolveTheme('x', { type: 'dark', ui: { 'bad;name': '1', ok: 'red; } body {' } }, (x) => BUILTIN_THEMES[x])), /color-scheme: dark/);
assert.doesNotMatch(themeCss(resolveTheme('x', { type: 'dark', ui: { ok: 'red; } body {' } }, (x) => BUILTIN_THEMES[x])), /body/);

// token + semantic rules, global and per language
const themed = resolveTheme('t', {
  type: 'dark',
  editor: {
    tokenColors: [{ scope: ['keyword', 'keyword.control'], settings: { foreground: '#112233', fontStyle: 'bold' } }],
    semanticTokenColors: { class: '#AA0000', 'method.static': { fontStyle: 'italic underline' }, '*.deprecated': { strikethrough: true } },
    languages: { xaml: { tokenColors: [{ scope: 'tag', settings: { foreground: '#00AAFF' } }], semanticTokenColors: { class: '#00FF00' } } },
  },
}, (x) => BUILTIN_THEMES[x]);
const rules = themeFileRules(themed, []);
const find = (t: string) => rules.find((r) => r.token === t);
assert.equal(find('keyword')?.foreground, '112233');
assert.equal(find('keyword')?.fontStyle, 'bold');
assert.equal(find('tag.xaml')?.foreground, '00AAFF');
assert.equal(find('class')?.foreground, 'AA0000');
assert.equal(find('class.lang-xaml')?.foreground, '00FF00');
assert.equal(find('class.lang-csharp')?.foreground, 'AA0000', 'untouched languages inherit the global style');
assert.equal(find('class.lang-xaml.static')?.foreground, '00FF00', 'modifier variants keep the language color');
assert.match(find('method.static')?.fontStyle ?? '', /italic/);
assert.match(find('method.lang-csharp.deprecated.static')?.fontStyle ?? '', /strikethrough/);

// language modifier tagging
assert.equal(SEMANTIC_TOKEN_MODIFIERS[0], 'lang-csharp');
const data = tagLanguage(new Uint32Array([0, 0, 3, 1, 0, 0, 4, 2, 2, 8]), 'xaml');
assert.equal(data[4], 1 << 2);
assert.equal(data[9], 8 | (1 << 2));
assert.equal(tagLanguage(new Uint32Array([0, 0, 1, 0, 0]), 'json')[4], 0);

// every logical icon id points to an existing SVG (light + dark)
const files = (k: string, dark: boolean): string => (k.startsWith('custom/') ? `src/assets/icons/custom/${k.slice(7)}` : `src/assets/icons/rider/${k}`) + (dark ? '_dark' : '') + '.svg';
for (const [id, key] of Object.entries(SYMBOL_MAP)) for (const d of [false, true]) assert.ok(fs.existsSync(files(key, d)), `icon ${id} -> ${files(key, d)}`);
console.log('themes-check: ok');
