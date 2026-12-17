/** Pure conflict-marker scanner (no Monaco imports; unit-testable in Node). */
export interface ConflictBlock {
  start: number;
  base: number | null;
  mid: number;
  end: number;
}

/** Finds `<<<<<<<` … `=======` … `>>>>>>>` blocks (diff3 `|||||||` supported). Pure over the line list. */
export function findConflicts(lines: readonly string[]): ConflictBlock[] {
  const out: ConflictBlock[] = [];
  let start = -1;
  let base: number | null = null;
  let mid = -1;
  lines.forEach((l, i) => {
    if (l.startsWith('<<<<<<< ') || l === '<<<<<<<') {
      start = i + 1;
      base = null;
      mid = -1;
    } else if (start > 0 && l.startsWith('|||||||')) base = i + 1;
    else if (start > 0 && l === '=======') mid = i + 1;
    else if (start > 0 && mid > 0 && (l.startsWith('>>>>>>> ') || l === '>>>>>>>')) {
      out.push({ start, base, mid, end: i + 1 });
      start = -1;
    }
  });
  return out;
}

