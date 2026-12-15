// Quality gate. Usage: node scripts/verify.mjs   (exit code 1 on hard failures)
// Hard checks (all pages):   media order/count == source, every asset path exists, every code include exists,
//                            toc status matches content, no failed downloads.
// Strict checks (status "done" only): headings / paragraphs / list items / links / code blocks must equal the source.
// Companion pages intentionally contain study notes, not the article text, so their prose counts are reported, not enforced.
import fs from 'node:fs';
import path from 'node:path';

const data = JSON.parse(fs.readFileSync('src/generated/content.json', 'utf8'));
const toc = JSON.parse(fs.readFileSync('content/toc.json', 'utf8')).items;
const leaves = []; (function f(a) { a.forEach((n) => (n.children ? f(n.children) : leaves.push(n))); })(toc);
const errors = []; const rows = [];
const fail = (m) => errors.push(m);

const failed = JSON.parse(fs.readFileSync('source/_failed-downloads.json', 'utf8'));
if (failed.length) fail('failed downloads: ' + failed.join(', '));

for (const [id, p] of Object.entries(data.pages)) {
  const slug = id.replace(/\//g, '--');
  const srcFile = `source/${slug}.json`;
  if (!fs.existsSync(srcFile)) { fail(`${id}: missing ${srcFile}`); continue; }
  const s = JSON.parse(fs.readFileSync(srcFile, 'utf8'));
  const leaf = leaves.find((l) => l.id === id);
  if (!leaf) fail(`${id}: not in toc`);
  else if (leaf.status === 'todo') fail(`${id}: has content but toc status is todo`);

  // media: same files, same order
  const want = s.images.map((i) => i.local); const got = p.stats.images;
  if (JSON.stringify(want) !== JSON.stringify(got)) fail(`${id}: image order/count differs\n  source: ${want}\n  page:   ${got}`);
  const vids = (p.html.match(/<video/g) || []).length;
  if (vids !== s.counts.videos) fail(`${id}: videos ${vids} != source ${s.counts.videos}`);
  for (const m of [...s.images, ...s.videos]) if (!fs.existsSync(path.join('public', m.local))) fail(`${id}: missing asset ${m.local}`);
  for (const src of [...p.html.matchAll(/(?:src|href)="(assets\/[^"]+)"/g)].map((m) => m[1])) if (!fs.existsSync(path.join('public', src))) fail(`${id}: asset path not found ${src}`);
  for (const inc of p.stats.includes) if (!fs.existsSync(inc)) fail(`${id}: include not found ${inc}`);
  if (/\bassets\/[^"]*\bundefined\b/.test(p.html)) fail(`${id}: bad asset path`);

  const TPL_H1 = 2; // the site template adds 2 non-content <h1> (#content-title, #content-url) to every page
  const cmp = [['headings', s.counts.headings - TPL_H1, p.stats.headings], ['paragraphs', s.counts.paragraphs, p.stats.paragraphs],
    ['listItems', s.counts.listItems, p.stats.listItems], ['links', s.counts.links, p.stats.links],
    ['codeBlocks', s.counts.codeBlocks, p.stats.codeBlocks], ['images', s.counts.images, p.stats.images.length],
    ['videos', s.counts.videos, vids], ['math', s.counts.math, (p.html.match(/class="katex"/g) || []).length]];
  const strict = p.status === 'done';
  for (const [k, a, b] of cmp) if (strict && a !== b) fail(`${id}: ${k} ${b} != source ${a} (strict)`);
  rows.push({ page: id, status: p.status, ...Object.fromEntries(cmp.map(([k, a, b]) => [k, `${b}/${a}`])) });
}
// toc consistency the other way round
for (const l of leaves) if (l.status !== 'todo' && !data.pages[l.id]) fail(`${l.id}: toc says ${l.status} but no content file`);

console.log('page rows: our/source  (images, videos, assets are enforced; prose counts differ by design for "companion")');
console.table(rows);
console.log(`pages checked: ${rows.length}; toc leaves: ${leaves.length}`);
if (errors.length) { console.error('\nFAILURES:\n- ' + errors.join('\n- ')); process.exit(1); }
console.log('QUALITY GATE: PASS (hard checks)');
