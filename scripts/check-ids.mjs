// Usage: node scripts/check-ids.mjs — fails on duplicate setting ids (d('xaml.…'), sev('xaml.…'), key:'…') and duplicate refactor/action ids.
import { readdirSync, readFileSync } from 'node:fs';
const walk = (d) => readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(`${d}/${e.name}`) : /\.tsx?$/.test(e.name) ? [`${d}/${e.name}`] : []));
const files = walk('src/features');
const seen = new Map();
const dup = [];
const add = (kind, id, f) => { const k = `${kind}:${id}`; if (seen.has(k) && seen.get(k) !== f + '#') dup.push(`${kind} ${id}  (${seen.get(k)} and ${f})`); else seen.set(k, f); };
for (const f of files) {
  const s = readFileSync(f, 'utf8');
  for (const m of s.matchAll(/\b(?:d|sev|b|bool)\(\s*'((?:xaml)\.[\w.]+)'/g)) add('setting', m[1], f);
  for (const m of s.matchAll(/\bkey:\s*'(xaml\.[\w.]+)'/g)) add('setting', m[1], f);
  if (/x3\/refactor\/.*\.ts$|inspections\//.test(f)) for (const m of s.matchAll(/\bid:\s*'(xaml\.[\w.]+)'/g)) add('action', m[1], f);
  for (const m of s.matchAll(/\bact\(\s*'(xaml\.[\w.]+)'/g)) add('action', m[1], f);
}
console.log(`checked ${seen.size} ids in ${files.length} files`);
if (dup.length) { console.log(`DUPLICATES:\n${dup.join('\n')}`); process.exit(1); }
console.log('no duplicate setting/action ids');
