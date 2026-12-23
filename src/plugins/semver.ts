/**
 * A small, strict semver implementation (no dependency). Supports what plugin manifests need:
 * versions `MAJOR.MINOR.PATCH[-pre][+build]` and ranges made of `||`-separated sets of space-separated comparators
 * (`>=`, `>`, `<=`, `<`, `=`), caret, tilde, x-ranges (`1.x`, `1.2.*`, `*`) and hyphen ranges (`1.2.3 - 2.0.0`).
 */

export interface SemVer {
  major: number;
  minor: number;
  patch: number;
  prerelease: (string | number)[];
}

const VERSION_RE = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-((?:0|[1-9]\d*|\d*[A-Za-z-][0-9A-Za-z-]*)(?:\.(?:0|[1-9]\d*|\d*[A-Za-z-][0-9A-Za-z-]*))*))?(?:\+[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?$/;

export function parseVersion(input: string): SemVer | null {
  const m = VERSION_RE.exec(input);
  if (!m) return null;
  const prerelease = m[4] ? m[4].split('.').map((p) => (/^\d+$/.test(p) ? Number(p) : p)) : [];
  return { major: Number(m[1]), minor: Number(m[2]), patch: Number(m[3]), prerelease };
}

export const isValidVersion = (input: string): boolean => typeof input === 'string' && parseVersion(input) !== null;

function comparePre(a: (string | number)[], b: (string | number)[]): number {
  // A version without a prerelease tag is greater than one with.
  if (!a.length && !b.length) return 0;
  if (!a.length) return 1;
  if (!b.length) return -1;
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    const x = a[i];
    const y = b[i];
    if (x === undefined) return -1;
    if (y === undefined) return 1;
    if (x === y) continue;
    if (typeof x === 'number' && typeof y === 'number') return x < y ? -1 : 1;
    if (typeof x === 'number') return -1;
    if (typeof y === 'number') return 1;
    return x < y ? -1 : 1;
  }
  return 0;
}

export function compareVersions(a: SemVer, b: SemVer): number {
  if (a.major !== b.major) return a.major < b.major ? -1 : 1;
  if (a.minor !== b.minor) return a.minor < b.minor ? -1 : 1;
  if (a.patch !== b.patch) return a.patch < b.patch ? -1 : 1;
  return comparePre(a.prerelease, b.prerelease);
}

/** Compares two version strings; throws on malformed input. */
export function compare(a: string, b: string): number {
  const x = parseVersion(a);
  const y = parseVersion(b);
  if (!x || !y) throw new Error(`Invalid version: ${!x ? a : b}`);
  return compareVersions(x, y);
}

type Op = '>=' | '>' | '<=' | '<' | '=';
interface Comparator {
  op: Op;
  v: SemVer;
}

const v3 = (major: number, minor: number, patch: number, pre: (string | number)[] = []): SemVer => ({ major, minor, patch, prerelease: pre });

const PARTIAL_RE = /^v?(\d+|[xX*])(?:\.(\d+|[xX*]))?(?:\.(\d+|[xX*]))?(?:-([0-9A-Za-z.-]+))?(?:\+[0-9A-Za-z.-]+)?$/;

interface Partial3 {
  major: number | null;
  minor: number | null;
  patch: number | null;
  pre: (string | number)[];
}

function parsePartial(text: string): Partial3 | null {
  const m = PARTIAL_RE.exec(text);
  if (!m) return null;
  const num = (s: string | undefined): number | null => (s === undefined || /^[xX*]$/.test(s) ? null : Number(s));
  const major = num(m[1]);
  const minor = num(m[2]);
  const patch = num(m[3]);
  if (major === null && (minor !== null || patch !== null)) return null;
  if (minor === null && patch !== null) return null;
  const pre = m[4] ? m[4].split('.').map((p) => (/^\d+$/.test(p) ? Number(p) : p)) : [];
  return { major, minor, patch, pre };
}

/** Expands one range token into comparators; null = syntax error. */
function expandToken(op: string, text: string): Comparator[] | null {
  const p = parsePartial(text);
  if (!p) return null;
  const lowest = v3(p.major ?? 0, p.minor ?? 0, p.patch ?? 0, p.pre);
  if (p.major === null) return op === '' || op === '=' || op === '>=' || op === '<=' ? [] : null; // `*`
  if (op === '^') {
    const upper =
      p.major > 0 || p.minor === null ? v3(p.major + 1, 0, 0) : p.minor > 0 || p.patch === null ? v3(0, p.minor + 1, 0) : v3(0, 0, p.patch + 1);
    return [{ op: '>=', v: lowest }, { op: '<', v: upper }];
  }
  if (op === '~') {
    const upper = p.minor === null ? v3(p.major + 1, 0, 0) : v3(p.major, p.minor + 1, 0);
    return [{ op: '>=', v: lowest }, { op: '<', v: upper }];
  }
  const partial = p.minor === null || p.patch === null;
  if (op === '' || op === '=') {
    if (!partial) return [{ op: '=', v: lowest }];
    const upper = p.minor === null ? v3(p.major + 1, 0, 0) : v3(p.major, p.minor + 1, 0);
    return [{ op: '>=', v: lowest }, { op: '<', v: upper }];
  }
  if (op === '>' && partial) {
    const next = p.minor === null ? v3(p.major + 1, 0, 0) : v3(p.major, p.minor + 1, 0);
    return [{ op: '>=', v: next }];
  }
  if (op === '<=' && partial) {
    const next = p.minor === null ? v3(p.major + 1, 0, 0) : v3(p.major, p.minor + 1, 0);
    return [{ op: '<', v: next }];
  }
  return [{ op: op as Op, v: lowest }];
}

function parseSet(set: string): Comparator[] | null {
  const hyphen = /^\s*(\S+)\s+-\s+(\S+)\s*$/.exec(set);
  const out: Comparator[] = [];
  if (hyphen) {
    const lo = parsePartial(hyphen[1]);
    const hi = parsePartial(hyphen[2]);
    if (!lo || !hi || lo.major === null || hi.major === null) return null;
    out.push({ op: '>=', v: v3(lo.major, lo.minor ?? 0, lo.patch ?? 0, lo.pre) });
    if (hi.minor === null) out.push({ op: '<', v: v3(hi.major + 1, 0, 0) });
    else if (hi.patch === null) out.push({ op: '<', v: v3(hi.major, hi.minor + 1, 0) });
    else out.push({ op: '<=', v: v3(hi.major, hi.minor, hi.patch, hi.pre) });
    return out;
  }
  // Allow `>= 1.2.3` (space after operator) by gluing operators to their operand.
  const glued = set.trim().replace(/(>=|<=|>|<|=|\^|~)\s+/g, '$1');
  if (!glued) return [];
  for (const token of glued.split(/\s+/)) {
    const m = /^(>=|<=|>|<|=|\^|~)?(.+)$/.exec(token);
    if (!m) return null;
    const expanded = expandToken(m[1] ?? '', m[2]);
    if (!expanded) return null;
    out.push(...expanded);
  }
  return out;
}

function parseRange(range: string): Comparator[][] | null {
  if (typeof range !== 'string' || range.length > 200) return null;
  const sets: Comparator[][] = [];
  for (const part of range.split('||')) {
    const parsed = parseSet(part);
    if (!parsed) return null;
    sets.push(parsed);
  }
  return sets;
}

export function isValidRange(range: string): boolean {
  return parseRange(range) !== null;
}

function testComparator(version: SemVer, c: Comparator): boolean {
  const r = compareVersions(version, c.v);
  switch (c.op) {
    case '>=': return r >= 0;
    case '>': return r > 0;
    case '<=': return r <= 0;
    case '<': return r < 0;
    default: return r === 0;
  }
}

/**
 * True when `version` satisfies `range`. As in npm, a prerelease version only satisfies a set that names a
 * prerelease of the same `major.minor.patch` in one of its comparators (so `^1.0.0` does not match `1.1.0-beta`).
 */
export function satisfies(version: string, range: string): boolean {
  const v = parseVersion(version);
  const sets = parseRange(range);
  if (!v || !sets) return false;
  return sets.some((set) => {
    if (!set.every((c) => testComparator(v, c))) return false;
    if (!v.prerelease.length) return true;
    return set.some((c) => c.v.prerelease.length > 0 && c.v.major === v.major && c.v.minor === v.minor && c.v.patch === v.patch);
  });
}

/** Highest version in the list (or null). Invalid entries are ignored. */
export function maxVersion(versions: readonly string[]): string | null {
  let best: string | null = null;
  for (const v of versions) {
    if (!isValidVersion(v)) continue;
    if (best === null || compare(v, best) > 0) best = v;
  }
  return best;
}
