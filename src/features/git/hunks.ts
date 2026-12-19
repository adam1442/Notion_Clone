import { buildPatch, unifiedHunks } from './diffCore';

/** One hunk of a unified diff (our own `unifiedHunks` output or a patch built from it). `lines` keep their ' ', '-' or '+' prefix. */
export interface Hunk {
  header: string;
  oldStart: number;
  oldCount: number;
  newStart: number;
  newCount: number;
  lines: string[];
  oldNoEol: boolean;
  newNoEol: boolean;
}

const HEADER = /^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/;

/** Parses every `@@` hunk found in `text` (file headers before the first `@@` are ignored). */
export function parseHunks(text: string): Hunk[] {
  const out: Hunk[] = [];
  let cur: Hunk | null = null;
  for (const line of text.split('\n')) {
    const m = HEADER.exec(line);
    if (m) {
      cur = {
        header: line, oldStart: Number(m[1]), oldCount: m[2] === undefined ? 1 : Number(m[2]),
        newStart: Number(m[3]), newCount: m[4] === undefined ? 1 : Number(m[4]), lines: [], oldNoEol: false, newNoEol: false,
      };
      out.push(cur);
    } else if (cur && line.startsWith('\\')) {
      const prev = cur.lines[cur.lines.length - 1];
      if (prev === undefined) continue;
      if (prev[0] !== '+') cur.oldNoEol = true;
      if (prev[0] !== '-') cur.newNoEol = true;
    } else if (cur && (line[0] === ' ' || line[0] === '-' || line[0] === '+')) cur.lines.push(line);
  }
  return out;
}

/** Hunks that turn `base` (index / HEAD text) into `work`. */
export const listHunks = (base: string, work: string): Hunk[] => parseHunks(unifiedHunks(base, work));

/** Applies the selected hunks (indexes into `hunks`, computed against `base`) to `base`. Line endings (CR) stay inside the lines. */
export function applyHunks(base: string, hunks: readonly Hunk[], selected: ReadonlySet<number>): string {
  const baseEol = base === '' || base.endsWith('\n');
  const lines = base === '' ? [] : base.split('\n');
  if (baseEol && lines.length > 0) lines.pop();
  const origLen = lines.length;
  let eol = baseEol;
  for (let i = hunks.length - 1; i >= 0; i--) {
    const h = hunks[i];
    if (!h || !selected.has(i)) continue;
    const begin = h.oldCount === 0 ? h.oldStart : h.oldStart - 1;
    lines.splice(begin, h.oldCount, ...h.lines.filter((l) => l[0] !== '-').map((l) => l.slice(1)));
    if (begin + h.oldCount >= origLen) eol = !h.newNoEol;
  }
  return lines.length === 0 ? '' : lines.join('\n') + (eol ? '\n' : '');
}

/** Applies a whole patch for ONE file (as produced by `buildHunkPatch`) to `base`. Used by the demo git service. */
export function applyPatchText(base: string, patch: string): string {
  const hunks = parseHunks(patch);
  return applyHunks(base, hunks, new Set(hunks.map((_, i) => i)));
}

/** `git apply --cached --recount` patch containing only the selected hunks ('' when nothing is selected). */
export function buildHunkPatch(path: string, base: string, work: string, hunks: readonly Hunk[], selected: ReadonlySet<number>): string {
  if (selected.size === 0) return '';
  const partial = applyHunks(base, hunks, selected);
  return buildPatch([{ path, before: base, after: partial }]);
}

/**
 * Patch (forward, against the *index* text) that removes the `selected` staged hunks again: hunks are those between HEAD and the index,
 * every hunk that is not selected stays staged. Applied with the same `git apply --cached --recount` as staging, so no reverse flag is needed.
 */
export function buildUnstagePatch(path: string, head: string, index: string, hunks: readonly Hunk[], selected: ReadonlySet<number>): string {
  if (selected.size === 0) return '';
  const keep = new Set(hunks.map((_, i) => i).filter((i) => !selected.has(i)));
  return buildPatch([{ path, before: index, after: applyHunks(head, hunks, keep) }]);
}

/** Path of the file a single-file patch targets (`+++ b/…`, or `--- a/…` for deletions). */
export function patchTargetPath(patch: string): string | null {
  const plus = /^\+\+\+ b\/(.+)$/m.exec(patch);
  if (plus?.[1]) return plus[1];
  const minus = /^--- a\/(.+)$/m.exec(patch);
  return minus?.[1] ?? null;
}

export function runHunkSelfTests(): { name: string; ok: boolean }[] {
  const t = (name: string, ok: boolean): { name: string; ok: boolean } => ({ name, ok });
  const base = Array.from({ length: 30 }, (_, i) => `l${i}`).join('\n') + '\n';
  const work = Array.from({ length: 30 }, (_, i) => (i === 2 ? 'X2' : i === 15 ? 'X15' : i === 27 ? 'X27' : `l${i}`)).join('\n') + '\n';
  const hs = listHunks(base, work);
  const only = (...ix: number[]): ReadonlySet<number> => new Set(ix);
  const mid = applyHunks(base, hs, only(1));
  const noEolBase = 'a\nb';
  const noEolWork = 'a\nB';
  const nh = listHunks(noEolBase, noEolWork);
  return [
    t('three separate hunks', hs.length === 3),
    t('all hunks → work', applyHunks(base, hs, only(0, 1, 2)) === work),
    t('no hunks → base', applyHunks(base, hs, only()) === base),
    t('middle hunk only', mid.includes('X15') && !mid.includes('X2\n') && !mid.includes('X27')),
    t('first+last hunk', (() => { const x = applyHunks(base, hs, only(0, 2)); return x.includes('X2') && x.includes('X27') && !x.includes('X15'); })()),
    t('patch re-applies to the same result', applyPatchText(base, buildHunkPatch('f.txt', base, work, hs, only(1))) === mid),
    t('no-EOL file round-trip', applyHunks(noEolBase, nh, only(0)) === noEolWork),
    t('adding a final newline', applyHunks('a', listHunks('a', 'a\n'), only(0)) === 'a\n'),
    t('Persian text', (() => { const b = 'سلام\nدنیا\n'; const w = 'سلام\nجهان\n'; return applyHunks(b, listHunks(b, w), only(0)) === w; })()),
    t('pure insertion into empty file', applyHunks('', listHunks('', 'x\ny\n'), only(0)) === 'x\ny\n'),
    t('unstage one of three staged hunks', (() => { const x = buildUnstagePatch('f.txt', base, work, hs, only(1)); const after = applyPatchText(work, x); return after.includes('X2') && after.includes('X27') && !after.includes('X15'); })()),
    t('unstage everything → HEAD', applyPatchText(work, buildUnstagePatch('f.txt', base, work, hs, only(0, 1, 2))) === base),
    t('target path', patchTargetPath(buildHunkPatch('src/a b.cs', base, work, hs, only(0))) === 'src/a b.cs'),
  ];
}
