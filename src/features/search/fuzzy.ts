/**
 * Fuzzy matcher for Search Everywhere / Go To. Allocation-light: a quick greedy subsequence reject (no allocation) runs for every
 * candidate; the fzy-style DP (camel humps / initials, contiguous runs, word + path-segment bonuses) only runs for survivors and uses
 * module-level typed arrays. Candidates and queries are folded the same way: NFC (queries), ASCII/Latin lower-casing,
 * Arabic→Persian letter variants (ك→ک, ي/ى→ی, limited ە/ۀ→ه, أ/إ/ٱ→ا), Arabic-Indic + Persian digits → ASCII, and ZWNJ / tatweel /
 * harakat are ignored (skipped in the candidate), so `میخواهم` finds `می‌خواهم`.
 */
export const MISS = -1e9;
const MAX_Q = 32;
const MAX_N = 256;
const NEG = -1e9;

const SCORE_GAP_LEADING = -2;
const SCORE_GAP_TRAILING = -1;
const SCORE_GAP_INNER = -8;
const SCORE_CONSECUTIVE = 60;
const BONUS_START = 90;
const BONUS_SEGMENT = 95;
const BONUS_WORD = 80;
const BONUS_CAMEL = 70;
const BONUS_CASE = 30;

// ── folding ────────────────────────────────────────────────────────────────────────────────────────────────────
const FOLD = new Uint16Array(0x700);
(function initFold() {
  for (let c = 0; c < 0x700; c++) {
    if (c < 0x80) FOLD[c] = c >= 65 && c <= 90 ? c + 32 : c;
    else if (c < 0x250) FOLD[c] = String.fromCharCode(c).toLowerCase().charCodeAt(0);
    else FOLD[c] = c;
  }
  const map = (from: number[], to: number): void => from.forEach((f) => (FOLD[f] = to));
  map([0x643], 0x6a9); // ك → ک
  map([0x64a, 0x649], 0x6cc); // ي ى → ی
  map([0x6d5, 0x6c0], 0x647); // ە ۀ → ه (deliberately limited: ة stays)
  map([0x623, 0x625, 0x671], 0x627); // أ إ ٱ → ا
  for (let d = 0; d < 10; d++) {
    FOLD[0x660 + d] = 48 + d;
    FOLD[0x6f0 + d] = 48 + d;
  }
  for (let c = 0x64b; c <= 0x65f; c++) FOLD[c] = 0; // harakat
  FOLD[0x670] = 0;
  FOLD[0x640] = 0; // tatweel
})();

/** 0 = ignorable. */
export function foldChar(c: number): number {
  if (c < 0x700) return FOLD[c];
  return c >= 0x200c && c <= 0x200f ? 0 : c;
}

/** NFC + same folding as the matcher, ignorable characters removed. For non-hot paths (query side, regex building, tests). */
export function foldString(s: string): string {
  const n = s.normalize('NFC');
  let out = '';
  for (let i = 0; i < n.length; i++) {
    const f = foldChar(n.charCodeAt(i));
    if (f) out += String.fromCharCode(f);
  }
  return out;
}

/** One bit per folded character (a–z → 0..25, everything else hashed into 26..31; collisions only cost a false positive). */
export function charBit(f: number): number {
  return f >= 97 && f <= 122 ? 1 << (f - 97) : 1 << (26 + (f % 6));
}

/** Bag-of-characters mask of `text[start,end)`; a candidate whose mask lacks a query bit can never match. */
export function charMask(text: string, start = 0, end = text.length): number {
  let m = 0;
  for (let j = start; j < end; j++) {
    const f = foldChar(text.charCodeAt(j));
    if (f) m |= charBit(f);
  }
  return m;
}

// ── query ──────────────────────────────────────────────────────────────────────────────────────────────────────
export interface ParsedQuery { text: string; line?: number; column?: number }

/** `name:line[:col]` suffix (also `:12` alone → current file). */
export function parseQuery(raw: string): ParsedQuery {
  const m = /^(.*?):(\d+)(?::(\d+))?\s*$/.exec(raw.trim());
  if (!m) return { text: raw.trim() };
  return { text: m[1].trim(), line: Number(m[2]), column: m[3] ? Number(m[3]) : undefined };
}

export interface PreparedQuery {
  raw: string;
  codes: Uint16Array;
  upper: Uint8Array;
  length: number;
  /** Contains `/` or `\` → match against the whole relative path with segment bonuses. */
  pathLike: boolean;
  hasUpper: boolean;
  /** Letter-bag bitmask of the folded query (see `charMask`). */
  mask: number;
  line?: number;
  column?: number;
}

export function prepareQuery(input: string): PreparedQuery {
  const parsed = parseQuery(input);
  const text = parsed.text.normalize('NFC').replace(/\\/g, '/').replace(/\*/g, '');
  const codes = new Uint16Array(MAX_Q);
  const upper = new Uint8Array(MAX_Q);
  let n = 0;
  let hasUpper = false;
  for (let i = 0; i < text.length && n < MAX_Q; i++) {
    const c = text.charCodeAt(i);
    const f = foldChar(c);
    if (!f || (f === 32 && n === 0)) continue;
    codes[n] = f;
    const isUp = c >= 65 && c <= 90;
    upper[n] = isUp ? 1 : 0;
    if (isUp) hasUpper = true;
    n++;
  }
  let mask = 0;
  for (let i = 0; i < n; i++) mask |= charBit(codes[i]);
  return { raw: input, codes, upper, length: n, pathLike: text.includes('/'), hasUpper, mask, line: parsed.line, column: parsed.column };
}

// ── scorer ─────────────────────────────────────────────────────────────────────────────────────────────────────
const H = new Uint16Array(MAX_N);
const ORIG = new Uint16Array(MAX_N);
const BON = new Int16Array(MAX_N);
const RAWUP = new Uint8Array(MAX_N);
const D = new Int32Array(MAX_Q * MAX_N);
const M = new Int32Array(MAX_Q * MAX_N);

function isSep(c: number): boolean {
  return c === 47 || c === 92 || c === 46 || c === 95 || c === 45 || c === 32 || c === 58 || c === 0x200c || c === 40 || c === 60;
}

function bonusFor(prev: number, cur: number): number {
  if (prev === 47 || prev === 92) return BONUS_SEGMENT;
  if (isSep(prev)) return BONUS_WORD;
  const prevLower = (prev >= 97 && prev <= 122) || (prev >= 48 && prev <= 57);
  if (prevLower && cur >= 65 && cur <= 90) return BONUS_CAMEL;
  return 0;
}

/**
 * Scores `text[start,end)`. Returns `MISS` when the query is not a (folded) subsequence. Higher is better.
 * Call `extractPositions` right after (same arguments) to get the matched indices for highlighting.
 */
export function scoreText(q: PreparedQuery, text: string, start = 0, end = text.length): number {
  const m = q.length;
  if (m === 0) return 0;
  // 1) quick reject, no allocation
  let qi = 0;
  const codes = q.codes;
  for (let j = start; j < end && qi < m; j++) {
    if (foldChar(text.charCodeAt(j)) === codes[qi]) qi++;
  }
  if (qi < m) return MISS;

  // 2) compress ignorable characters out, clamp to the last MAX_N characters
  const from = end - start > MAX_N * 2 ? end - MAX_N * 2 : start;
  let n = 0;
  for (let j = from; j < end && n < MAX_N; j++) {
    const raw = text.charCodeAt(j);
    const f = foldChar(raw);
    if (!f) continue;
    H[n] = f;
    ORIG[n] = j - from;
    const prev = j === start ? 47 : text.charCodeAt(j - 1);
    BON[n] = j === start ? BONUS_START : bonusFor(prev, raw);
    RAWUP[n] = raw >= 65 && raw <= 90 ? 1 : 0;
    n++;
  }
  if (n < m) return MISS;

  for (let i = 0; i < m; i++) {
    const qc = codes[i];
    const qUp = q.upper[i];
    const gap = i === m - 1 ? SCORE_GAP_TRAILING : SCORE_GAP_INNER;
    const row = i * n;
    const prow = row - n;
    for (let j = 0; j < n; j++) {
      let d = NEG;
      if (H[j] === qc) {
        if (i === 0) d = j * SCORE_GAP_LEADING + BON[j];
        else if (j > 0) {
          const viaM = M[prow + j - 1];
          const viaD = D[prow + j - 1];
          if (viaM > NEG / 2) d = viaM + BON[j];
          if (viaD > NEG / 2 && viaD + SCORE_CONSECUTIVE > d) d = viaD + SCORE_CONSECUTIVE;
        }
        if (d > NEG / 2 && qUp && RAWUP[j]) d += BONUS_CASE;
      }
      D[row + j] = d;
      let best = d;
      if (j > 0) {
        const left = M[row + j - 1];
        if (left > NEG / 2 && left + gap > best) best = left + gap;
      }
      M[row + j] = best;
    }
  }
  const s = M[(m - 1) * n + n - 1];
  if (s <= NEG / 2) return MISS;
  lastFrom = from;
  lastN = n;
  return s;
}

let lastFrom = 0;
let lastN = 0;

/** Matched character indices (into `text`) of the last `scoreText` call. Cheap: only for rows that are displayed. */
export function extractPositions(q: PreparedQuery, text: string, start = 0, end = text.length): number[] {
  const m = q.length;
  if (m === 0 || scoreText(q, text, start, end) === MISS) return [];
  const n = lastN;
  const out = new Array<number>(m);
  let matchRequired = false;
  let j = n - 1;
  for (let i = m - 1; i >= 0; i--) {
    for (; j >= 0; j--) {
      const d = D[i * n + j];
      if (d > NEG / 2 && (matchRequired || d === M[i * n + j])) {
        const cb = q.upper[i] && RAWUP[j] ? BONUS_CASE : 0;
        matchRequired = i > 0 && j > 0 && M[i * n + j] === D[(i - 1) * n + j - 1] + SCORE_CONSECUTIVE + cb;
        out[i] = lastFrom + ORIG[j];
        j--;
        break;
      }
    }
  }
  return out;
}

/** Positions → `[start, end)` ranges for highlighting. */
export function toRanges(positions: readonly number[], offset = 0): [number, number][] {
  const out: [number, number][] = [];
  for (const p of positions) {
    const q = p - offset;
    if (q < 0) continue;
    const last = out[out.length - 1];
    if (last && last[1] === q) last[1] = q + 1;
    else out.push([q, q + 1]);
  }
  return out;
}

// ── ranking ────────────────────────────────────────────────────────────────────────────────────────────────────
export const collator = new Intl.Collator('fa', { numeric: true, sensitivity: 'base' });

/** Bounded top-K by score (desc), then by `tie` (asc). O(n·log k) worst case, usually O(n). */
export class TopK {
  readonly idx: number[] = [];
  readonly score: number[] = [];
  readonly tie: number[] = [];
  constructor(private readonly k: number) {}

  get threshold(): number {
    return this.idx.length < this.k ? MISS : this.score[this.score.length - 1];
  }

  push(i: number, s: number, tie = 0): void {
    const len = this.idx.length;
    if (len >= this.k && (s < this.score[len - 1] || (s === this.score[len - 1] && tie >= this.tie[len - 1]))) return;
    let lo = 0;
    let hi = len;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (this.score[mid] > s || (this.score[mid] === s && this.tie[mid] <= tie)) lo = mid + 1;
      else hi = mid;
    }
    this.idx.splice(lo, 0, i);
    this.score.splice(lo, 0, s);
    this.tie.splice(lo, 0, tie);
    if (this.idx.length > this.k) {
      this.idx.pop();
      this.score.pop();
      this.tie.pop();
    }
  }
}

/** File-like candidate: name first (initials / camel humps), then the whole path at a penalty; path-like queries use the path. */
export function scorePath(q: PreparedQuery, path: string, nameMask = -1, pathMask = -1): number {
  const len = path.length;
  if (q.pathLike) return (q.mask & ~pathMask) !== 0 ? MISS : scoreText(q, path, 0, len);
  if ((q.mask & ~pathMask) !== 0) return MISS;
  const nameStart = path.lastIndexOf('/') + 1;
  if ((q.mask & ~nameMask) === 0) {
    const s = scoreText(q, path, nameStart, len);
    if (s !== MISS) return s + 200;
  }
  if (q.length < 2) return MISS;
  return scoreText(q, path, 0, len);
}

/** Pass 1 of two-pass file ranking: file name only (+200 so name hits always outrank path-only hits). */
export function scoreName(q: PreparedQuery, path: string, nameMask: number): number {
  if ((q.mask & ~nameMask) !== 0) return MISS;
  const s = scoreText(q, path, path.lastIndexOf('/') + 1, path.length);
  return s === MISS ? MISS : s + 200;
}

/** Pass 2: whole relative path (segment bonuses). Only needed when pass 1 produced too few results. */
export function scoreWholePath(q: PreparedQuery, path: string, pathMask: number): number {
  return (q.mask & ~pathMask) !== 0 ? MISS : scoreText(q, path, 0, path.length);
}

/** Precomputed per-candidate masks for a path list (built once per index version, in idle chunks by the caller). */
export class MaskedPaths {
  readonly name: Int32Array;
  readonly path: Int32Array;
  private filled = 0;
  constructor(readonly paths: readonly string[]) {
    this.name = new Int32Array(paths.length);
    this.path = new Int32Array(paths.length);
  }
  get done(): boolean { return this.filled >= this.paths.length; }
  /** Computes up to `count` more masks; returns true when finished. */
  fill(count: number): boolean {
    const end = Math.min(this.paths.length, this.filled + count);
    for (let i = this.filled; i < end; i++) {
      const p = this.paths[i];
      const ns = p.lastIndexOf('/') + 1;
      this.name[i] = charMask(p, ns, p.length);
      this.path[i] = this.name[i] | charMask(p, 0, ns);
    }
    this.filled = end;
    return this.done;
  }
  get filledCount(): number { return this.filled; }
}

// ── self checks (#/dev/search) ─────────────────────────────────────────────────────────────────────────────────
export interface SelfTest { name: string; ok: boolean; detail: string }

function best(query: string, items: string[]): string | undefined {
  const q = prepareQuery(query);
  const top = new TopK(1);
  items.forEach((t, i) => {
    const s = scorePath(q, t);
    if (s !== MISS) top.push(i, s, t.length);
  });
  return top.idx.length ? items[top.idx[0]] : undefined;
}

export function runFuzzySelfTests(): SelfTest[] {
  const t: SelfTest[] = [];
  const check = (name: string, got: unknown, want: unknown): void => {
    t.push({ name, ok: JSON.stringify(got) === JSON.stringify(want), detail: `got ${JSON.stringify(got)}, want ${JSON.stringify(want)}` });
  };
  check('initials FCS → FooClassService', best('FCS', ['src/FooBar.cs', 'src/FooClassService.cs', 'README.md']), 'src/FooClassService.cs');
  check('Prg → Program.cs', best('Prg', ['src/Properties.cs', 'src/App/Program.cs', 'src/Pager.cs']), 'src/App/Program.cs');
  check('PrCs matches Program.cs', best('PrCs', ['src/App/Program.cs', 'src/Other.txt']), 'src/App/Program.cs');
  check('no match', best('zzzq', ['src/App/Program.cs']), undefined);
  check('path prefix src/App/Prog', best('src/App/Prog', ['src/Other/Program.cs', 'src/App/Program.cs']), 'src/App/Program.cs');
  check('smart name beats path', best('app', ['lib/application/x.cs', 'src/App.cs']), 'src/App.cs');
  check('suffix prog:12', [parseQuery('prog:12').text, parseQuery('prog:12').line, parseQuery('prog:12').column], ['prog', 12, undefined]);
  check('suffix prog:12:3', [parseQuery('prog:12:3').line, parseQuery('prog:12:3').column], [12, 3]);
  check('suffix :40 alone', [parseQuery(':40').text, parseQuery(':40').line], ['', 40]);
  check('Arabic kaf folds to Persian', best('كتاب', ['src/کتاب.cs', 'src/Other.cs']), 'src/کتاب.cs');
  check('Arabic yeh folds', best('علي', ['src/علی.cs']), 'src/علی.cs');
  check('Persian digits → ASCII', best('۱۲', ['src/File12.cs']), 'src/File12.cs');
  check('Arabic-Indic digits → ASCII', best('٣', ['src/Item3.cs', 'src/Item.cs']), 'src/Item3.cs');
  check('ZWNJ ignored in candidate', best('میخواهم', ['src/می\u200cخواهم.cs']), 'src/می\u200cخواهم.cs');
  check('tatweel ignored', best('كتاب', ['src/كـتاب.cs']), 'src/كـتاب.cs');
  const q = prepareQuery('FCS');
  const p = extractPositions(q, 'FooClassService.cs');
  check('positions FCS', p, [0, 3, 8]);
  check('foldString', foldString('كيۀ۱٢'), 'کیه12');
  return t;
}
