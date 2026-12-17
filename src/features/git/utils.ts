import { join, normalizeKey, relative } from '@/platform/path';
import type { ChangeKind } from './types';

/** Git ref-name rules (git-check-ref-format) for branch names. Persian and other Unicode letters are allowed. */
export function validateBranchName(name: string, existing: readonly string[] = []): string | null {
  if (!name) return 'Enter a name';
  if (name === '@') return "'@' is not a valid name";
  // eslint-disable-next-line no-control-regex
  if (/[\x00-\x20\x7f~^:?*[\\]/.test(name)) return 'Name contains a forbidden character (space ~ ^ : ? * [ \\)';
  if (name.includes('..')) return "Name cannot contain '..'";
  if (name.includes('@{')) return "Name cannot contain '@{'";
  if (name.startsWith('/') || name.endsWith('/') || name.includes('//')) return "Invalid '/' placement";
  if (name.startsWith('-')) return "Name cannot start with '-'";
  if (name.endsWith('.')) return "Name cannot end with '.'";
  if (name.split('/').some((p) => p.startsWith('.') || p.endsWith('.lock'))) return "A path component cannot start with '.' or end with '.lock'";
  if (existing.includes(name)) return 'A branch with this name already exists';
  return null;
}

export function relTime(unixSec: number, now = Date.now()): string {
  const s = Math.max(0, Math.round(now / 1000 - unixSec));
  if (s < 60) return 'just now';
  const units: [number, string][] = [[31536000, 'year'], [2592000, 'month'], [604800, 'week'], [86400, 'day'], [3600, 'hour'], [60, 'minute']];
  for (const [sec, name] of units) if (s >= sec) {
    const n = Math.floor(s / sec);
    return `${n} ${name}${n > 1 ? 's' : ''} ago`;
  }
  return 'just now';
}

export const fullDate = (unixSec: number): string => new Date(unixSec * 1000).toLocaleString();

export const shortHash = (h: string): string => h.slice(0, 7);

export function statusColor(kind: ChangeKind): string {
  switch (kind) {
    case 'modified': case 'typechange': return 'modified';
    case 'added': case 'copied': return 'added';
    case 'deleted': return 'deleted';
    case 'renamed': return 'renamed';
    case 'untracked': return 'untracked';
    case 'ignored': return 'ignored';
    case 'conflicted': return 'conflict';
  }
}

export const statusBadge = (kind: ChangeKind): string => ({ modified: 'M', added: 'A', deleted: 'D', renamed: 'R', copied: 'C', typechange: 'T', untracked: 'U', ignored: 'I', conflicted: '!' })[kind];

export const absPath = (root: string, rel: string): string => join(root, rel);
export const relPath = (root: string, abs: string): string => relative(root, abs).replace(/\\/g, '/');
export const pathKey = (abs: string): string => normalizeKey(abs);

export function quoteForShell(s: string): string {
  return /^[\w@%+=:,./-]+$/.test(s) ? s : `"${s.replace(/(["\\$`])/g, '\\$1')}"`;
}

/** Splits `text` into lines keeping an empty last element out (so "a\n" → ["a"]). */
export function splitLines(text: string): string[] {
  const l = text.split(/\r\n|\n|\r/);
  if (l.length > 0 && l[l.length - 1] === '') l.pop();
  return l;
}
