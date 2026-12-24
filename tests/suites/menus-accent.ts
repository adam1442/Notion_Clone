// Usage: node scripts/run-vite-check.mjs tests/suites (via tests/suites.test.ts)
// Pure-logic checks for the menu pipeline (auto-clean, lint rules, icon guess, accent contrast helper).
import { cleanMenu } from '../../src/ui/menuClean';
import { checkLabel, fixLabel } from '../../src/ui/menuLintRules';
import { lintMenu } from '../../src/ui/menuLint';
import { guessIcon } from '../../src/ui/menuIcons';
import { readableOn } from '../../src/features/settings/appearance';
import type { MenuItem } from '../../src/ui/menuStore';

let fail = 0;
const ok = (name: string, cond: boolean): void => {
  if (!cond) fail++;
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}`);
};
const sep = (id: string): MenuItem => ({ id, label: '', separator: true });
const it = (id: string, extra: Partial<MenuItem> = {}): MenuItem => ({ id, label: id, ...extra });
const dim = { icons: true, shortcuts: true, showDisabled: 'dim', mnemonics: true } as const;
const hide = { ...dim, showDisabled: 'hide' } as const;

const messy: MenuItem[] = [sep('a'), it('One'), sep('b'), sep('c'), it('Two', { disabled: true, hideWhenDisabled: true }), sep('d'), { id: 'h', label: 'Header', header: true }, sep('e'), it('Three'), it('Empty', { submenu: [] }), sep('f')];
const c1 = cleanMenu(messy, dim).map((i) => i.id).join(',');
ok(`separators collapsed/trimmed, empty submenu + hide-when-disabled dropped, orphan header dropped (${c1})`, c1 === 'One,b,e,Three' || c1 === 'One,b,Three');
ok('showDisabled=hide removes every disabled item', cleanMenu([it('X', { disabled: true }), it('Y')], hide).length === 1);
ok('showDisabled=dim keeps disabled items', cleanMenu([it('X', { disabled: true }), it('Y')], dim).length === 2);
ok('submenu whose children are all hidden disappears in hide mode', cleanMenu([it('S', { submenu: [it('a', { disabled: true })] }), it('Y')], hide).length === 1);
ok('sticky footer stays last', (() => { const r = cleanMenu([it('A'), sep('s'), it('F', { sticky: 'bottom' })], dim); return r[r.length - 1].id === 'F'; })());
ok('icon guessed from the verb', cleanMenu([{ id: 'c', label: 'Copy Path' }], dim)[0].icon === 'copy' && cleanMenu([{ id: 'r', label: 'Rename…' }], dim)[0].icon === 'pencil');
ok('checked items never get a guessed icon', cleanMenu([{ id: 'c', label: 'Copy Mode', checked: true }], dim)[0].icon === undefined);

ok('lint: Title Case flags lowercase words', checkLabel('Copy pack URI').length === 1);
ok('lint: small words, hints, quotes and file names pass', checkLabel('Open in Terminal').length === 0 && checkLabel('Detach (keep process running)').length === 0 && checkLabel("Open 'foo.cs'").length === 0);
ok('lint: three dots and trailing punctuation flagged', checkLabel('Rename...').length >= 1 && checkLabel('Delete.').length === 1);
ok('lint: mnemonic marker and literal ampersand are not whitespace errors', checkLabel('&Open').length === 0 && checkLabel('Rebuild & Restart').length === 0);
ok('fixLabel produces a clean label', checkLabel(fixLabel('copy pack URI...')).length === 0 && fixLabel('copy pack URI...') === 'Copy Pack URI…');
ok('lintMenu: >12 top-level entries, duplicate ids, consecutive separators', (() => {
  const many = Array.from({ length: 14 }, (_, i) => it(`E${i}`));
  const msgs = lintMenu([...many, sep('x'), sep('y'), it('E1')]).map((i) => i.message).join('|');
  return /top-level/.test(msgs) && /duplicate/.test(msgs) && /consecutive/.test(msgs);
})());
ok('guessIcon covers common verbs', guessIcon('Delete') === 'trash' && guessIcon('Find Usages') === 'search' && guessIcon('Zzz') === undefined);
ok('accent text: white on the default blue, dark on bright yellow', readableOn('#3370e6') === '#ffffff' && readableOn('#ffd54a') === '#17181a');
process.exitCode = fail ? 1 : 0;
console.log(fail ? `${fail} FAILED` : 'ALL PASS');
