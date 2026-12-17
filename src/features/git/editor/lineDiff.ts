export interface Hunk {
  /** 0-based start in the old text and number of removed lines. */
  aStart: number;
  aCount: number;
  /** 0-based start in the new text and number of added lines. */
  bStart: number;
  bCount: number;
}

const MAX_D = 1200;

/**
 * Line diff (Myers O(ND), common prefix/suffix trimmed first). Pure. When the edit distance exceeds MAX_D the whole
 * differing middle is reported as a single replaced hunk (bounded CPU/memory on weak hardware).
 */
export function lineDiff(a: readonly string[], b: readonly string[]): Hunk[] {
  let s = 0;
  while (s < a.length && s < b.length && a[s] === b[s]) s++;
  let ea = a.length;
  let eb = b.length;
  while (ea > s && eb > s && a[ea - 1] === b[eb - 1]) {
    ea--;
    eb--;
  }
  const A = a.slice(s, ea);
  const B = b.slice(s, eb);
  const n = A.length;
  const m = B.length;
  if (n === 0 && m === 0) return [];
  if (n === 0 || m === 0) return [{ aStart: s, aCount: n, bStart: s, bCount: m }];

  const max = Math.min(n + m, MAX_D);
  const off = max + 1;
  let v = new Int32Array(2 * max + 3);
  const trace: Int32Array[] = [];
  let found = -1;
  outer: for (let d = 0; d <= max; d++) {
    trace.push(v.slice());
    for (let k = -d; k <= d; k += 2) {
      let x = k === -d || (k !== d && (v[k - 1 + off] ?? 0) < (v[k + 1 + off] ?? 0)) ? (v[k + 1 + off] ?? 0) : (v[k - 1 + off] ?? 0) + 1;
      let y = x - k;
      while (x < n && y < m && A[x] === B[y]) {
        x++;
        y++;
      }
      v[k + off] = x;
      if (x >= n && y >= m) {
        found = d;
        break outer;
      }
    }
    v = v.slice();
  }
  if (found < 0) return [{ aStart: s, aCount: n, bStart: s, bCount: m }];

  const delA = new Uint8Array(n);
  const insB = new Uint8Array(m);
  let x = n;
  let y = m;
  for (let d = found; d > 0; d--) {
    const pv = trace[d] as Int32Array;
    const k = x - y;
    const prevK = k === -d || (k !== d && (pv[k - 1 + off] ?? 0) < (pv[k + 1 + off] ?? 0)) ? k + 1 : k - 1;
    const prevX = pv[prevK + off] ?? 0;
    const prevY = prevX - prevK;
    while (x > prevX && y > prevY) {
      x--;
      y--;
    }
    if (x === prevX) insB[prevY] = 1;
    else delA[prevX] = 1;
    x = prevX;
    y = prevY;
  }

  const hunks: Hunk[] = [];
  let i = 0;
  let j = 0;
  while (i < n || j < m) {
    if (i < n && j < m && !delA[i] && !insB[j]) {
      i++;
      j++;
      continue;
    }
    const hi = i;
    const hj = j;
    while (i < n && delA[i]) i++;
    while (j < m && insB[j]) j++;
    if (i === hi && j === hj) {
      i++;
      j++;
      continue;
    }
    hunks.push({ aStart: s + hi, aCount: i - hi, bStart: s + hj, bCount: j - hj });
  }
  return hunks;
}
