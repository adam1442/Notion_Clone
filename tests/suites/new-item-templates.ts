// Usage: node scripts/run-vite-check.mjs tests/suites (via tests/suites.test.ts)
// Deterministic checks for the "New ▸ Resource File / Localized Resource Set / File" templates.
import { TEMPLATES, templateText, missingTemplateTexts } from '../../src/features/project/templates/library';
import { renderTemplate } from '../../src/features/project/templates/render';
import { parseNewName, validateNewName } from '../../src/features/project/newItem';

let fail = 0;
const ok = (name: string, cond: boolean, extra = ''): void => { console.log(`${cond ? 'PASS' : 'FAIL'} ${name}${extra ? ` — ${extra}` : ''}`); if (!cond) fail++; };
const by = (id: string) => TEMPLATES.find((t) => t.id === id);
const ctx = { name: 'Strings', namespace: 'App', style: 'file-scoped' as const, flags: {}, vars: {}, usings: [], implicit: new Set<string>(), indent: '    ', eol: '\r\n' as const };

const resx = by('config.resx');
const set = by('config.resxSet');
const file = by('general.file');
ok('templates registered', !!resx && !!set && !!file);
ok('no missing template texts', missingTemplateTexts().length === 0, missingTemplateTexts().join(','));
if (resx && set && file) {
  const one = renderTemplate(resx, templateText, ctx);
  ok('resx: single neutral file', one.length === 1 && one[0].name === 'Strings.resx' && one[0].text.includes('text/microsoft-resx') && one[0].text.includes('\r\n'));
  const def = Object.fromEntries((set.options ?? []).map((o) => [o.id, o.default]));
  const names = renderTemplate(set, templateText, ctx, def).map((f) => f.name);
  ok('resx set: default = neutral + fa', names.join() === 'Strings.resx,Strings.fa.resx', names.join());
  const all = renderTemplate(set, templateText, ctx, { fa: true, ar: true, en: true }).map((f) => f.name);
  ok('resx set: fa+ar+en', all.length === 4, all.join());
  ok('parse: Strings → Strings.resx', parseNewName('Strings', resx).fileName === 'Strings.resx');
  ok('parse: Strings.fa → Strings.fa.resx', parseNewName('Res/Strings.fa', resx).fileName === 'Strings.fa.resx' && parseNewName('Res/Strings.fa', resx).dirs[0] === 'Res');
  ok('parse: Strings.resx kept', parseNewName('Strings.resx', resx).fileName === 'Strings.resx');
  ok('file: notes.md verbatim', parseNewName('notes.md', file).fileName === 'notes.md');
  ok('file: Makefile warns, not an error', validateNewName('Makefile', file).warning !== undefined && validateNewName('Makefile', file).error === undefined);
  ok('file: .env and data.csv no warning', validateNewName('.env', file).warning === undefined && validateNewName('data.csv', file).warning === undefined);
  ok('file: empty name blocks Create', validateNewName('', file).error === '');
  const f = renderTemplate(file, templateText, { ...ctx, name: 'notes.md' });
  ok('file: created as notes.md, empty', f.length === 1 && f[0].name === 'notes.md' && f[0].text === '');
}
process.exitCode = fail ? 1 : 0;
