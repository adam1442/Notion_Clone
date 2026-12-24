// node scripts/run-ts-check.mjs tests/suites (via tests/suites.test.ts)   (agent 28: pure modules only)
import { addSection, deleteSection, duplicateSection, mergeText, moveSection, parseEc, removeKey, renameSection, setKey, setRoot } from '../../src/features/editorconfig/ecModel';
import { exampleName, readNaming, validateNaming, writeRule, writeStyle, writeSymbols, STARTER_RULES } from '../../src/features/editorconfig/ecNaming';
import { PRESETS, applyPreset, newFileFromPreset } from '../../src/features/editorconfig/ecPresets';
import { validateEc } from '../../src/features/editorconfig/ecValidate';
import { splitValue, joinValue, searchOptions, ALL_OPTIONS } from '../../src/features/editorconfig/catalog';
import { buildGraph, findCycles } from '../../src/features/dependencies/graph';
import { parsePackageList, compareVersions, explainFailure } from '../../src/features/dependencies/dotnetList';
import { readDimensions } from '../../src/features/assets/imageInfo';

let ok = 0; let bad = 0;
const check = (name: string, cond: boolean, extra = ''): void => { if (cond) ok++; else { bad++; console.log(`✗ ${name} ${extra}`); } };

const src = '\uFEFF# top comment\r\nroot = true\r\n\r\n# all files\r\n[*]\r\nindent_style = space   # keep me\r\nindent_size=4\r\n\r\n[*.cs]\r\ncsharp_style_var_elsewhere = false:silent\r\n# tail comment';
// minimal diff
let t = setKey(src, '*', 'indent_size', '2');
check('value replaced only', t === src.replace('indent_size=4', 'indent_size=2'), JSON.stringify(t));
t = setKey(src, '*', 'indent_style', 'tab');
check('inline comment kept', t.includes('indent_style = tab   # keep me'));
t = setKey(src, '*.cs', 'csharp_prefer_braces', 'true:warning');
check('insert after last entry, BOM/CRLF kept', t.startsWith('\uFEFF# top') && t.includes('false:silent\r\ncsharp_prefer_braces = true:warning\r\n# tail comment'), JSON.stringify(t.slice(-120)));
t = removeKey(src, '*.cs', 'csharp_style_var_elsewhere');
check('remove key keeps comment', t.endsWith('[*.cs]\r\n# tail comment'), JSON.stringify(t.slice(-40)));
check('unix + no final newline insert', setKey('[*]\nindent_size = 2', '*', 'charset', 'utf-8') === '[*]\nindent_size = 2\ncharset = utf-8');
check('new section appended', addSection('[*]\na = 1\n', '*.md') === '[*]\na = 1\n\n[*.md]\n');
check('add section to empty', addSection('', '*') === '[*]\n');
t = setKey('', '*', 'indent_size', '4');
check('setKey creates section', t === '[*]\nindent_size = 4\n', JSON.stringify(t));
check('root toggle true', setRoot('[*]\nx = 1\n', true) === 'root = true\n\n[*]\nx = 1\n', JSON.stringify(setRoot('[*]\nx = 1\n', true)));
check('root toggle false->true in place', setRoot('root = false\n[*]\n', true) === 'root = true\n[*]\n');
check('root keeps header comment', setRoot('# hdr\n\n[*]\n', true).startsWith('# hdr\n\nroot = true'));
const multi = '# a\n[*]\nx = 1\n\n# b\n[*.cs]\ny = 2\n\n[*.vb]\nz = 3\n';
check('rename', renameSection(multi, 1, '*.csx') === multi.replace('[*.cs]', '[*.csx]'));
check('delete removes attached comment', deleteSection(multi, 1) === '# a\n[*]\nx = 1\n\n[*.vb]\nz = 3\n', JSON.stringify(deleteSection(multi, 1)));
check('duplicate', parseEc(duplicateSection(multi, 1, '*.fs')).sections.map((s) => s.glob).join() === '*,*.cs,*.fs,*.vb');
check('duplicate last (no trailing newline)', parseEc(duplicateSection('[*]\nx = 1', 0, '*.cs')).sections.length === 2);
t = moveSection(multi, 1, 1);
check('move down', parseEc(t).sections.map((s) => s.glob).join() === '*,*.vb,*.cs' && t.includes('# b\n[*.cs]'), JSON.stringify(t));
t = moveSection(multi, 2, -1);
check('move up', parseEc(t).sections.map((s) => s.glob).join() === '*,*.vb,*.cs');
check('idempotent same value', setKey(src, '*', 'indent_size', '4') === src);
const m = mergeText('[*]\na = 1\n', '[*]\na = 2\nb = 3\n[*.cs]\nc = 4\n', false);
check('merge keep', m.text.includes('a = 1') && m.text.includes('b = 3') && m.text.includes('[*.cs]') && m.added === 2, JSON.stringify(m));
check('merge overwrite', mergeText('[*]\na = 1\n', '[*]\na = 2\n', true).text === '[*]\na = 2\n');
check('colon separator + persian comment', parseEc('# سلام\n[*]\nindent_size: 4\n').sections[0].entries[0].value === '4');
// naming
let n = '[*.cs]\n';
for (const r of STARTER_RULES) n = writeRule(writeStyle(writeSymbols(n, '*.cs', r.symbols), '*.cs', r.style), '*.cs', r.rule);
const model = readNaming(parseEc(n).sections[0]);
check('naming roundtrip', model.rules.length === 3 && model.symbols.length === 3 && model.styles.length === 3 && validateNaming(model).length === 0, JSON.stringify(validateNaming(model)));
check('naming example', exampleName(model.styles.find((s) => s.name === 'underscore_camel')) === '_mySampleName');
check('naming missing style flagged', validateNaming(readNaming(parseEc('[*]\ndotnet_naming_rule.a.symbols = s\ndotnet_naming_rule.a.style = x\ndotnet_naming_rule.a.severity = warning\ndotnet_naming_symbols.s.applicable_kinds = field\n').sections[0])).some((i) => /missing naming style/.test(i.message)));
// presets & validation
for (const p of PRESETS) {
  const text = newFileFromPreset(p);
  const issues = validateEc(parseEc(text), { hintUnknown: false }).filter((i) => i.level === 'error');
  check(`preset ${p.id} valid`, issues.length === 0, JSON.stringify(issues.slice(0, 3)));
  check(`preset ${p.id} idempotent`, applyPreset(text, p) === text);
}
const bs = validateEc(parseEc('[*.cs]\ncsharp_prefer_braces = maybe\nindent_size = 0\ncsharp_prefer_braces = true\ndotnet_diagnostic.CA1707.severity = loud\ncsharp_new_line_before_else = true:warning\n[*.cs]\n[*.{a,b]\n'), { hintUnknown: true });
const msgs = bs.map((i) => i.message).join('\n');
check('validation finds duplicates', /set again/.test(msgs));
check('validation finds bad diag severity', /Severity must be/.test(msgs));
check('validation bool severity suffix rejected', /does not accept a severity/.test(msgs));
check('validation duplicate section', /Duplicate section/.test(msgs));
check('validation unbalanced glob', /unbalanced/.test(msgs));
check('validation int', /positive number/.test(msgs));
const ov = validateEc(parseEc('[*.cs]\nindent_size = 2\n[*.{cs,vb}]\nindent_size = 4\n'), { hintUnknown: false });
check('overlap hint', ov.some((i) => /overrides/.test(i.message)));
check('splitValue', splitValue('true:suggestion').sev === 'suggestion' && splitValue('a,b').sev === null && joinValue('x', 'error') === 'x:error');
check('catalog unique keys', new Set(ALL_OPTIONS.map((o) => o.key)).size === ALL_OPTIONS.length);
check('catalog search', searchOptions('namespace').some((o) => o.key === 'csharp_style_namespace_declarations'));
check('catalog enum defaults valid', ALL_OPTIONS.every((o) => !o.def || o.kind !== 'enum' || (o.values ?? []).includes(o.def)));
// graph
const g = buildGraph([
  { id: 'app', name: 'App', path: 'app', kind: 'wpf', tfms: ['net8.0-windows'], refs: ['core', 'ui'] },
  { id: 'ui', name: 'Ui', path: 'ui', kind: 'library', tfms: ['net8.0'], refs: ['core'] },
  { id: 'core', name: 'Core', path: 'core', kind: 'library', tfms: ['net8.0'], refs: [] },
  { id: 'tests', name: 'Tests', path: 'tests', kind: 'test', tfms: ['net8.0'], refs: ['app'] },
]);
const L = (id: string): number => g.nodes.find((x) => x.id === id)?.layer ?? -1;
check('layering longest path', L('tests') === 0 && L('app') === 1 && L('ui') === 2 && L('core') === 3, JSON.stringify(g.nodes.map((x) => [x.id, x.layer])));
check('no cycles', g.cycles.length === 0);
const app = g.nodes.find((x) => x.id === 'app');
check('transitive counts', app?.direct === 2 && app.transitive === 2 && g.nodes.find((x) => x.id === 'core')?.dependents === 2);
const gc = buildGraph([
  { id: 'a', name: 'A', path: 'a', kind: 'app', tfms: [], refs: ['b'] }, { id: 'b', name: 'B', path: 'b', kind: 'library', tfms: [], refs: ['c'] },
  { id: 'c', name: 'C', path: 'c', kind: 'library', tfms: [], refs: ['b', 'd'] }, { id: 'd', name: 'D', path: 'd', kind: 'library', tfms: [], refs: ['d'] },
]);
check('cycle detection', gc.cycles.length === 2 && gc.nodes.filter((x) => x.inCycle).map((x) => x.id).sort().join() === 'b,c,d', JSON.stringify(gc.cycles));
check('cycle edges flagged, layout finite', gc.edges.some((e) => e.cycle) && gc.nodes.every((x) => Number.isFinite(x.x) && Number.isFinite(x.y)));
check('findCycles empty', findCycles(['x'], new Map()).length === 0);
// barycenter: two crossing chains should be uncrossed
const gx = buildGraph([
  { id: 'a', name: 'A', path: 'a', kind: 'app', tfms: [], refs: ['y'] }, { id: 'b', name: 'B', path: 'b', kind: 'app', tfms: [], refs: ['x'] },
  { id: 'x', name: 'X', path: 'x', kind: 'library', tfms: [], refs: [] }, { id: 'y', name: 'Y', path: 'y', kind: 'library', tfms: [], refs: [] },
]);
const px = (id: string): number => gx.nodes.find((n) => n.id === id)?.order ?? -1;
check('barycenter removes crossing', (px('a') - px('b')) * (px('y') - px('x')) > 0, JSON.stringify(gx.nodes.map((n) => [n.id, n.order])));
// dotnet list json
const json = JSON.stringify({ version: 1, parameters: '--vulnerable', problems: [{ level: 'warn', text: 'careful' }], projects: [{ path: 'C:\\a\\A.csproj', frameworks: [{ framework: 'net8.0', topLevelPackages: [{ id: 'Newtonsoft.Json', requestedVersion: '12.0.1', resolvedVersion: '12.0.1', latestVersion: '13.0.3', vulnerabilities: [{ severity: 'High', advisoryurl: 'https://github.com/advisories/GHSA-5crp-9r3c-p9vr' }] }], transitivePackages: [{ id: 'X', resolvedVersion: '1.0.0', deprecationReasons: ['Legacy'], alternativePackage: { id: 'Y', versionRange: '>=2' } }] }] }] });
const pr = parsePackageList(`warn: something\n${json}\n`);
check('list parse', pr.entries.length === 2 && pr.entries[0].vulns[0].severity === 'High' && pr.entries[1].transitive && pr.entries[1].deprecated?.alternative === 'Y' && pr.problems[0] === 'careful', JSON.stringify(pr));
check('list garbage', parsePackageList('nope').entries.length === 0 && parsePackageList('{bad}').problems.length === 1);
check('versions', compareVersions('1.10.0', '1.9.9') > 0 && compareVersions('2.0.0-beta', '2.0.0') < 0 && compareVersions('1.0', '1.0.0') === 0);
check('offline message', /unreachable/.test(explainFailure('error NU1301: Unable to load the service index')) && /restored/.test(explainFailure('Please run restore')));
// image headers
const png = new Uint8Array(32); png.set([0x89, 0x50, 0x4e, 0x47], 0); new DataView(png.buffer).setUint32(16, 320); new DataView(png.buffer).setUint32(20, 200);
check('png dims', readDimensions(png, 'png')?.w === 320 && readDimensions(png, 'png')?.h === 200);
const gif = new Uint8Array(12); gif.set([0x47, 0x49, 0x46], 0); gif[6] = 10; gif[8] = 20;
check('gif dims', readDimensions(gif, 'gif')?.h === 20);
console.log(`${ok} passed, ${bad} failed`);
process.exit(bad ? 1 : 0);
