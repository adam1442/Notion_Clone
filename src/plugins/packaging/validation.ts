/** Tiny helpers for the hand-written validators: every message carries the JSON path and a reason. */

export interface Issue {
  path: string;
  message: string;
}

export class Issues {
  readonly errors: Issue[] = [];
  readonly warnings: Issue[] = [];

  error(path: string, message: string): void {
    this.errors.push({ path, message });
  }

  warn(path: string, message: string): void {
    this.warnings.push({ path, message });
  }

  get ok(): boolean {
    return this.errors.length === 0;
  }
}

export const formatIssue = (i: Issue): string => `${i.path || '(root)'}: ${i.message}`;
export const formatIssues = (list: readonly Issue[]): string => list.map(formatIssue).join('; ');

export type Json = Record<string, unknown>;

export const isRecord = (v: unknown): v is Json => typeof v === 'object' && v !== null && !Array.isArray(v);

/** Joins a path segment (`a`, `b` → `a.b`; index → `a[0]`). */
export const at = (base: string, key: string | number): string => (typeof key === 'number' ? `${base}[${key}]` : base ? `${base}.${key}` : key);

export interface StringRule {
  required?: boolean;
  max?: number;
  min?: number;
  pattern?: RegExp;
  patternHint?: string;
}

/** Reads an optional/required string property; returns undefined (after reporting) when invalid. */
export function readString(obj: Json, key: string, path: string, issues: Issues, rule: StringRule = {}): string | undefined {
  const v = obj[key];
  const p = at(path, key);
  if (v === undefined) {
    if (rule.required) issues.error(p, 'is required');
    return undefined;
  }
  if (typeof v !== 'string') {
    issues.error(p, 'must be a string');
    return undefined;
  }
  if (rule.min !== undefined && v.length < rule.min) {
    issues.error(p, `must be at least ${rule.min} characters`);
    return undefined;
  }
  if (rule.max !== undefined && v.length > rule.max) {
    issues.error(p, `must be at most ${rule.max} characters (is ${v.length})`);
    return undefined;
  }
  if (rule.pattern && !rule.pattern.test(v)) {
    issues.error(p, rule.patternHint ?? `has an invalid format`);
    return undefined;
  }
  return v;
}

export function readStringArray(obj: Json, key: string, path: string, issues: Issues, opts: { max?: number; itemMax?: number; itemPattern?: RegExp; itemHint?: string } = {}): string[] | undefined {
  const v = obj[key];
  const p = at(path, key);
  if (v === undefined) return undefined;
  if (!Array.isArray(v)) {
    issues.error(p, 'must be an array of strings');
    return undefined;
  }
  if (opts.max !== undefined && v.length > opts.max) {
    issues.error(p, `must contain at most ${opts.max} items`);
    return undefined;
  }
  const out: string[] = [];
  v.forEach((item, i) => {
    if (typeof item !== 'string') return issues.error(at(p, i), 'must be a string');
    if (opts.itemMax !== undefined && item.length > opts.itemMax) return issues.error(at(p, i), `must be at most ${opts.itemMax} characters`);
    if (opts.itemPattern && !opts.itemPattern.test(item)) return issues.error(at(p, i), opts.itemHint ?? 'has an invalid format');
    out.push(item);
  });
  return out;
}

export function readBoolean(obj: Json, key: string, path: string, issues: Issues): boolean | undefined {
  const v = obj[key];
  if (v === undefined) return undefined;
  if (typeof v !== 'boolean') {
    issues.error(at(path, key), 'must be a boolean');
    return undefined;
  }
  return v;
}

export function readNumber(obj: Json, key: string, path: string, issues: Issues, range: { min?: number; max?: number; integer?: boolean } = {}): number | undefined {
  const v = obj[key];
  if (v === undefined) return undefined;
  const p = at(path, key);
  if (typeof v !== 'number' || !Number.isFinite(v)) {
    issues.error(p, 'must be a finite number');
    return undefined;
  }
  if (range.integer && !Number.isInteger(v)) issues.error(p, 'must be an integer');
  if (range.min !== undefined && v < range.min) issues.error(p, `must be ≥ ${range.min}`);
  if (range.max !== undefined && v > range.max) issues.error(p, `must be ≤ ${range.max}`);
  return v;
}

/** Warns about properties that are not in `known`. */
export function warnUnknown(obj: Json, known: readonly string[], path: string, issues: Issues): void {
  for (const key of Object.keys(obj)) if (!known.includes(key)) issues.warn(at(path, key), 'unknown property (ignored)');
}

/** Package-relative path rules shared by the manifest validator and the zip reader. */
export function packagePathProblem(path: string): string | null {
  if (!path) return 'must not be empty';
  if (path.length > 240) return 'is too long';
  if (path.includes('\\')) return 'must use forward slashes';
  if (path.includes('\0')) return 'must not contain NUL';
  if (path.startsWith('/') || /^[A-Za-z]:/.test(path)) return 'must be relative to the package root';
  const segments = path.split('/');
  for (const s of segments) {
    if (s === '' || s === '.' || s === '..') return 'must not contain empty, "." or ".." segments';
    if (/[. ]$/.test(s)) return 'segments must not end with a dot or a space';
    if (/[<>:"|?*\u0000-\u001f]/.test(s)) return 'contains characters that are invalid on Windows';
    if (/^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\..*)?$/i.test(s)) return `"${s}" is a reserved Windows name`;
  }
  return null;
}
