// Verifies hunk-level staging against the REAL git: node scripts/hunk-git-check.mjs  (needs git on PATH; not part of the build)
import { build } from 'esbuild';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

const out = path.join(mkdtempSync(path.join(tmpdir(), 'kk-hunk-')), 'h.mjs');
await build({ entryPoints: ['src/features/git/hunks.ts'], bundle: true, format: 'esm', outfile: out, logLevel: 'error' });
const { listHunks, buildHunkPatch, buildUnstagePatch, runHunkSelfTests } = await import(out);
let fail = 0;
const check = (name, ok, extra = '') => { if (!ok) fail++; console.log(`${ok ? 'PASS' : 'FAIL'} ${name} ${extra}`); };
for (const r of runHunkSelfTests()) check('self-test: ' + r.name, r.ok);

const repo = mkdtempSync(path.join(tmpdir(), 'kk-repo-'));
const git = (...a) => execFileSync('git', a, { cwd: repo, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
git('init', '-q'); git('config', 'user.email', 'a@b.c'); git('config', 'user.name', 'T');
let seed = 7; const rnd = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
const variants = [
  { eol: '\n', end: '\n' }, { eol: '\n', end: '' }, { eol: '\r\n', end: '\r\n' }, { eol: '\n', end: '\n', persian: true },
];
let cases = 0;
for (let round = 0; round < 40; round++) {
  const v = variants[round % variants.length];
  const n = 15 + Math.floor(rnd() * 40);
  const mkLine = (i) => (v.persian ? `خط شماره ${i} — سلام` : `line ${i}`);
  const baseLines = Array.from({ length: n }, (_, i) => mkLine(i));
  const base = baseLines.join(v.eol) + v.end;
  const workLines = [...baseLines];
  for (let k = 0; k < 1 + Math.floor(rnd() * 6); k++) {
    const at = Math.floor(rnd() * workLines.length); const m = rnd();
    if (m < 0.4) workLines[at] = 'CHANGED ' + k; else if (m < 0.7) workLines.splice(at, 0, 'ADDED ' + k); else workLines.splice(at, 1);
  }
  const work = workLines.join(v.eol) + (round % 5 === 4 ? '' : v.end);
  const file = 'f.txt';
  writeFileSync(path.join(repo, file), base); git('add', file); git('commit', '-q', '-m', 'base' + round);
  writeFileSync(path.join(repo, file), work);
  const hs = listHunks(base, work);
  const sel = new Set(hs.map((_, i) => i).filter(() => rnd() < 0.5));
  if (hs.length === 0 || sel.size === 0) continue;
  const patch = buildHunkPatch(file, base, work, hs, sel);
  const pf = path.join(repo, '.git', 'KEKENIK_PATCH'); writeFileSync(pf, patch);
  let ok = true; let msg = '';
  try { git('apply', '--cached', '--recount', '--whitespace=nowarn', pf); } catch (e) { ok = false; msg = String(e.stderr).slice(0, 150); }
  if (ok) {
    const staged = execFileSync('git', ['show', ':' + file], { cwd: repo, encoding: 'utf8' });
    const rest = git('diff', '--stat', '--', file);
    const full = sel.size === hs.length;
    ok = full ? staged === work : staged !== base && rest.length > 0 && staged.length > 0;
    if (!ok) msg = 'staged content mismatch';
  }
  cases++;
  check(`round ${round} (${hs.length} hunks, ${sel.size} staged, ${JSON.stringify(v).slice(0, 24)})`, ok, msg);
  git('reset', '-q', '--hard');
}

// Unstage a single hunk (10G): stage everything, then remove hunk 1 of 3 again through `git apply --cached --recount`.
{
  const f = 'u.txt';
  const b0 = Array.from({ length: 30 }, (_, i) => `l${i}`).join('\n') + '\n';
  const w0 = Array.from({ length: 30 }, (_, i) => (i === 2 ? 'X2' : i === 15 ? 'X15' : i === 27 ? 'X27' : `l${i}`)).join('\n') + '\n';
  writeFileSync(path.join(repo, f), b0); git('add', f); git('commit', '-q', '-m', 'base');
  writeFileSync(path.join(repo, f), w0); git('add', f);
  const hs0 = listHunks(b0, w0);
  const patch = buildUnstagePatch(f, b0, w0, hs0, new Set([1]));
  const pf = path.join(repo, '.git', 'KK_UNSTAGE');
  writeFileSync(pf, patch);
  git('apply', '--cached', '--recount', '--whitespace=nowarn', pf);
  const idx = execFileSync('git', ['show', ':' + f], { cwd: repo, encoding: 'utf8' });
  check('real git: unstage middle hunk keeps the others staged', idx.includes('X2') && idx.includes('X27') && !idx.includes('X15'));
  check('real git: unstaged hunk is still in the working tree', git('diff', '--stat', '--', f).includes(f));
  cases++;
}
console.log(`${cases} real-git apply cases, ${fail} failures`);
process.exit(fail ? 1 : 0);
