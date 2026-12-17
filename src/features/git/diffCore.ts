// Pure (platform-free) line diff + unified patch generation. Shared by patch.ts, hunks.ts and the Node self-checks.

/** Largest line matrix (rows × cols) the exact LCS diff will allocate; bigger edits are emitted as one replace hunk. */
const MAX_MATRIX = 4_000_000;

const NO_EOL = '\u0001';
type Op = { t: ' ' | '-' | '+'; s: string };

function splitLines(text: string): { lines: string[]; noEol: boolean } {
  if (text === '') return { lines: [], noEol: false };
  const noEol = !text.endsWith('\n');
  const lines = text.split('\n');
  if (!noEol) lines.pop();
  // The EOL flag travels with the last line (\u0001) so "a" vs "a\n" is a real change, like in git.
  else lines[lines.length - 1] += NO_EOL;
  return { lines, noEol };
}

/** Line diff: trims the common prefix/suffix, then an LCS table on the middle (bounded). */
function diffLines(a: string[], b: string[]): Op[] {
  let start = 0;
  while (start < a.length && start < b.length && a[start] === b[start]) start++;
  let endA = a.length;
  let endB = b.length;
  while (endA > start && endB > start && a[endA - 1] === b[endB - 1]) { endA--; endB--; }
  const ops: Op[] = [];
  for (let i = 0; i < start; i++) ops.push({ t: ' ', s: a[i] });
  const n = endA - start;
  const m = endB - start;
  if (n * m > MAX_MATRIX || n === 0 || m === 0) {
    for (let i = start; i < endA; i++) ops.push({ t: '-', s: a[i] });
    for (let j = start; j < endB; j++) ops.push({ t: '+', s: b[j] });
  } else {
    const w = m + 1;
    const lcs = new Uint32Array((n + 1) * w);
    for (let i = n - 1; i >= 0; i--) {
      for (let j = m - 1; j >= 0; j--) {
        lcs[i * w + j] = a[start + i] === b[start + j] ? lcs[(i + 1) * w + j + 1] + 1 : Math.max(lcs[(i + 1) * w + j], lcs[i * w + j + 1]);
      }
    }
    let i = 0;
    let j = 0;
    while (i < n && j < m) {
      if (a[start + i] === b[start + j]) { ops.push({ t: ' ', s: a[start + i] }); i++; j++; }
      else if (lcs[(i + 1) * w + j] >= lcs[i * w + j + 1]) ops.push({ t: '-', s: a[start + i++] });
      else ops.push({ t: '+', s: b[start + j++] });
    }
    while (i < n) ops.push({ t: '-', s: a[start + i++] });
    while (j < m) ops.push({ t: '+', s: b[start + j++] });
  }
  for (let i = endA; i < a.length; i++) ops.push({ t: ' ', s: a[i] });
  return ops;
}

const range = (start: number, count: number): string => (count === 1 ? `${start}` : `${count === 0 ? start - 1 : start},${count}`);

/** Unified-diff hunks (no file header) of `before` → `after` with `context` lines around each change; '' when equal. */
export function unifiedHunks(before: string, after: string, context = 3): string {
  const A = splitLines(before);
  const B = splitLines(after);
  const ops = diffLines(A.lines, B.lines);
  if (!ops.some((o) => o.t !== ' ')) return '';
  const out: string[] = [];
  // 1-based line numbers of each op in the old/new file
  const oldNo: number[] = [];
  const newNo: number[] = [];
  let o = 1;
  let n = 1;
  for (const op of ops) { oldNo.push(o); newNo.push(n); if (op.t !== '+') o++; if (op.t !== '-') n++; }
  const changed = ops.map((p, i) => (p.t === ' ' ? -1 : i)).filter((i) => i >= 0);
  let k = 0;
  while (k < changed.length) {
    let from = Math.max(0, changed[k] - context);
    let to = Math.min(ops.length - 1, changed[k] + context);
    let next = k + 1;
    while (next < changed.length && changed[next] - context <= to + 1) { to = Math.min(ops.length - 1, changed[next] + context); next++; }
    k = next;
    if (from < 0) from = 0;
    let oc = 0;
    let nc = 0;
    for (let i = from; i <= to; i++) { if (ops[i].t !== '+') oc++; if (ops[i].t !== '-') nc++; }
    out.push(`@@ -${range(oldNo[from], oc)} +${range(newNo[from], nc)} @@`);
    for (let i = from; i <= to; i++) {
      const s = ops[i].s;
      const flagged = s.endsWith(NO_EOL);
      out.push(ops[i].t + (flagged ? s.slice(0, -1) : s));
      if (flagged) out.push('\\ No newline at end of file');
    }
  }
  return `${out.join('\n')}\n`;
}

export interface PatchFile { path: string; before: string | null; after: string | null }

/** `git apply`-compatible patch for a set of files (null = absent: added / deleted). Text files only. */
export function buildPatch(files: readonly PatchFile[]): string {
  const parts: string[] = [];
  for (const f of files) {
    const body = unifiedHunks(f.before ?? '', f.after ?? '');
    if (body === '' && f.before !== null && f.after !== null) continue;
    const head = [`diff --git a/${f.path} b/${f.path}`];
    if (f.before === null) head.push('new file mode 100644');
    if (f.after === null) head.push('deleted file mode 100644');
    if (body !== '') {
      head.push(f.before === null ? '--- /dev/null' : `--- a/${f.path}`, f.after === null ? '+++ /dev/null' : `+++ b/${f.path}`);
    }
    parts.push(`${head.join('\n')}\n${body}`);
  }
  return parts.join('');
}
