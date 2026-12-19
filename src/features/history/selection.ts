import { listHunks } from '@/features/git/hunks';
import type { Hunk } from '@/features/git/hunks';

export const normEol = (s: string): string => s.replace(/\r\n/g, '\n');

export { listHunks };
export type { Hunk };

/** Reverts one hunk of `rev → current` inside `current` (new-side lines are replaced by the old-side lines). Texts are '\n' normalised. */
export function revertHunk(current: string, h: Hunk): string {
  const lines = current.split('\n');
  const oldSide = h.lines.filter((l) => l[0] === ' ' || l[0] === '-').map((l) => l.slice(1));
  const start = h.newCount === 0 ? h.newStart : h.newStart - 1;
  const count = h.newCount;
  // The new side of the hunk includes its context lines; the old side includes the same context, so replacing the whole span is exact.
  lines.splice(start, count, ...oldSide);
  return lines.join('\n');
}

/** Smallest single edit that turns `a` into `b` (common prefix / suffix trimmed): offsets into `a`. */
export function minimalEdit(a: string, b: string): { start: number; end: number; text: string } {
  let s = 0;
  const max = Math.min(a.length, b.length);
  while (s < max && a.charCodeAt(s) === b.charCodeAt(s)) s++;
  let ea = a.length;
  let eb = b.length;
  while (ea > s && eb > s && a.charCodeAt(ea - 1) === b.charCodeAt(eb - 1)) { ea--; eb--; }
  return { start: s, end: ea, text: b.slice(s, eb) };
}

/**
 * Best-effort: where do the current lines [from..to] (1-based) live in an older revision? Walks the hunks of `rev → current`:
 * unchanged lines map exactly, a changed line maps to the old lines it replaced (an insertion maps to an empty range).
 * Not a blame: moved code is not followed.
 */
export function mapRangeToRevision(revText: string, currentText: string, from: number, to: number): { from: number; to: number } {
  const hunks = listHunks(revText, currentText);
  const inHunk = new Map<number, { from: number; to: number }>();
  for (const h of hunks) {
    let o = h.oldCount === 0 ? h.oldStart + 1 : h.oldStart;
    let n = h.newCount === 0 ? h.newStart + 1 : h.newStart;
    let blockStart = -1;
    let blockOld = 0;
    let blockNew: number[] = [];
    const flush = (): void => {
      for (const ln of blockNew) inHunk.set(ln, { from: blockStart, to: blockStart + blockOld - 1 });
      blockNew = [];
      blockOld = 0;
      blockStart = -1;
    };
    for (const l of h.lines) {
      if (l[0] === ' ') { flush(); inHunk.set(n, { from: o, to: o }); o++; n++; continue; }
      if (blockStart < 0) blockStart = o;
      if (l[0] === '-') { blockOld++; o++; } else { blockNew.push(n); n++; }
    }
    flush();
  }
  const one = (line: number): { from: number; to: number } => {
    const hit = inHunk.get(line);
    if (hit) return hit;
    let delta = 0;
    for (const h of hunks) {
      const newEnd = h.newCount === 0 ? h.newStart : h.newStart + h.newCount - 1;
      if (newEnd < line) delta += h.oldCount - h.newCount;
    }
    return { from: line + delta, to: line + delta };
  };
  let a = Infinity;
  let b = -Infinity;
  for (let l = from; l <= to; l++) {
    const m = one(l);
    a = Math.min(a, m.from);
    b = Math.max(b, m.to);
  }
  return { from: Math.max(1, a), to: Math.max(Math.max(1, a) - 1, b) };
}

export function sliceLines(text: string, from: number, to: number): string {
  return text.split('\n').slice(from - 1, to).join('\n');
}

/** Revisions (newest first) in which the selected lines differ from the current selection text; duplicates collapse. */
export function selectionDiffers(revText: string, currentText: string, from: number, to: number): boolean {
  const m = mapRangeToRevision(normEol(revText), normEol(currentText), from, to);
  return sliceLines(normEol(revText), m.from, m.to) !== sliceLines(normEol(currentText), from, to);
}
