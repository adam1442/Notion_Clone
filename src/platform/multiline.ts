/** Whole-text matching used by multi-line Find (browser/demo search and open-editor search). */
export interface MultilineHit { line: number; column: number; length: number; preview: string }

/** Offsets of the first character of every line of `text` (LF-only text). */
export function lineStartsOf(text: string): number[] {
  const starts = [0];
  for (let i = text.indexOf('\n'); i >= 0; i = text.indexOf('\n', i + 1)) starts.push(i + 1);
  return starts;
}

/** Line index (0-based) containing `offset`, by binary search over `starts`. */
export function lineIndexAt(starts: number[], offset: number): number {
  let lo = 0;
  let hi = starts.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (starts[mid] <= offset) lo = mid;
    else hi = mid - 1;
  }
  return lo;
}

/**
 * Runs the global regex `re` over the whole text (CRLF folded to LF first, so columns equal the per-line columns of
 * `\r?\n` splitting). Empty matches are skipped. `length` counts a line break as one character.
 */
export function findMultiline(text: string, re: RegExp, limit: number): MultilineHit[] {
  const t = text.includes('\r') ? text.replace(/\r\n?/g, '\n') : text;
  const starts = lineStartsOf(t);
  const out: MultilineHit[] = [];
  re.lastIndex = 0;
  for (let m = re.exec(t); m && out.length < limit; m = re.exec(t)) {
    if (m[0].length === 0) {
      re.lastIndex++;
      continue;
    }
    const li = lineIndexAt(starts, m.index);
    const end = t.indexOf('\n', starts[li]);
    const line = t.slice(starts[li], end < 0 ? t.length : end);
    out.push({ line: li + 1, column: m.index - starts[li] + 1, length: m[0].length, preview: line.length > 2000 ? line.slice(0, 2000) : line });
  }
  return out;
}
