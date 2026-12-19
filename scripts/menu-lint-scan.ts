// Usage: node scripts/run-vite-check.mjs scripts/menu-lint-scan.ts   (add `--` free; set MENU_SCAN_VERBOSE=1 for the per-file table)
// Static menu-model audit: every `label: '…'` literal in files that build menus is checked with the shared rules (ui/menuLintRules.ts).
import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { checkLabel, fixLabel } from '../src/ui/menuLintRules';

const MENU_FILE = /showContextMenu|showMenuBelow|useContextMenu|MenuItem\b|menuSeparator|actionItem\(/;
const SKIP = /[\\/](dev|catalog|fixtures)[\\/]|Dev\.tsx$|MenusDev|UiKit|menuLint|scripts/;

function walk(dir: string, out: string[]): string[] {
  for (const n of readdirSync(dir)) {
    const p = join(dir, n);
    if (statSync(p).isDirectory()) walk(p, out);
    else if (/\.(ts|tsx)$/.test(n)) out.push(p);
  }
  return out;
}

const files = walk('src', []).filter((f) => !SKIP.test(f));
const issues: string[] = [];
const rows: string[] = [];
let totalLabels = 0;
let menuFiles = 0;
for (const f of files) {
  const src = readFileSync(f, 'utf8');
  if (!MENU_FILE.test(src)) continue;
  menuFiles++;
  const re = /\blabel:\s*(['"])((?:(?!\1)[^\\\n]|\\.)*)\1/g;
  let m: RegExpExecArray | null;
  let n = 0;
  while ((m = re.exec(src))) {
    const label = m[2].replace(/\\'/g, "'");
    if (!label) continue;
    n++;
    totalLabels++;
    for (const msg of checkLabel(label)) issues.push(`${f}: “${label}” — ${msg}`);
  }
  if (process.env.MENU_SCAN_FIX) {
    const fixed = src.replace(re, (all, q: string, body: string) => {
      const raw = body.replace(/\\'/g, "'");
      if (!raw || checkLabel(raw).length === 0 || q !== "'") return all;
      return `label: '${fixLabel(raw).replace(/'/g, "\\'")}'`;
    });
    if (fixed !== src) writeFileSync(f, fixed);
  }
  const icons = (src.match(/\b(icon|symbol):/g) ?? []).length;
  const shortcuts = (src.match(/\bshortcut|actionItem\(/g) ?? []).length;
  const sites = (src.match(/showContextMenu|showMenuBelow|useContextMenu/g) ?? []).length;
  rows.push(`${f.padEnd(62)} sites=${sites} labels=${n} icons=${icons} shortcut-refs=${shortcuts}`);
}
if (process.env.MENU_SCAN_VERBOSE) console.log(rows.join('\n'));
console.log(`menu files: ${menuFiles}, label literals: ${totalLabels}, issues: ${issues.length}`);
for (const i of issues) console.log(i);
process.exitCode = issues.length > 0 ? 1 : 0;
