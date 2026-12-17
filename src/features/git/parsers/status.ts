import type { BranchHead, ChangeKind, FileChange, ParsedStatus } from '../types';

/** Split `s` into the first `n` space-separated fields plus the remainder (which may contain spaces). */
export function splitFields(s: string, n: number): string[] {
  const out: string[] = [];
  let pos = 0;
  for (let i = 0; i < n; i++) {
    const sp = s.indexOf(' ', pos);
    if (sp < 0) {
      out.push(s.slice(pos));
      return out;
    }
    out.push(s.slice(pos, sp));
    pos = sp + 1;
  }
  out.push(s.slice(pos));
  return out;
}

function kindOf(x: string, y: string): ChangeKind {
  if (x === 'R' || y === 'R') return 'renamed';
  if (x === 'C' || y === 'C') return 'copied';
  if (x === 'A') return 'added';
  if (x === 'D' || y === 'D') return 'deleted';
  if (x === 'T' || y === 'T') return 'typechange';
  if (y === 'A') return 'added';
  return 'modified';
}

const dot = (c: string | undefined): string => c ?? '.';

/** Parses `git status --porcelain=v2 --branch -z`. Pure; paths are verbatim (UTF-8, spaces preserved). */
export function parseStatusV2(out: string): ParsedStatus {
  const branch: BranchHead = { oid: null, head: null, ahead: 0, behind: 0 };
  const changes: FileChange[] = [];
  const toks = out.split('\0');
  for (let i = 0; i < toks.length; i++) {
    const t = toks[i];
    if (!t) continue;
    if (t.startsWith('# ')) {
      const sp = t.indexOf(' ', 2);
      const key = t.slice(2, sp < 0 ? undefined : sp);
      const val = sp < 0 ? '' : t.slice(sp + 1);
      if (key === 'branch.oid') branch.oid = val === '(initial)' ? null : val;
      else if (key === 'branch.head') branch.head = val === '(detached)' ? null : val;
      else if (key === 'branch.upstream') branch.upstream = val;
      else if (key === 'branch.ab') {
        const m = /^\+(\d+) -(\d+)$/.exec(val);
        if (m) {
          branch.ahead = Number(m[1]);
          branch.behind = Number(m[2]);
        }
      }
      continue;
    }
    const c = t[0];
    if (c === '1') {
      const f = splitFields(t, 8);
      const xy = f[1] ?? '..';
      const x = dot(xy[0]);
      const y = dot(xy[1]);
      changes.push({ path: f[8] ?? '', x, y, kind: kindOf(x, y) });
    } else if (c === '2') {
      const f = splitFields(t, 9);
      const xy = f[1] ?? '..';
      const x = dot(xy[0]);
      const y = dot(xy[1]);
      const orig = toks[++i] ?? '';
      changes.push({ path: f[9] ?? '', origPath: orig, x, y, kind: kindOf(x, y) });
    } else if (c === 'u') {
      const f = splitFields(t, 10);
      const xy = f[1] ?? 'UU';
      changes.push({ path: f[10] ?? '', x: dot(xy[0]), y: dot(xy[1]), kind: 'conflicted', conflict: xy });
    } else if (c === '?') {
      changes.push({ path: t.slice(2), x: '.', y: '?', kind: 'untracked' });
    } else if (c === '!') {
      changes.push({ path: t.slice(2), x: '.', y: '!', kind: 'ignored' });
    }
  }
  return { branch, changes };
}

export const isStaged = (c: FileChange): boolean => c.kind !== 'untracked' && c.kind !== 'ignored' && c.kind !== 'conflicted' && c.x !== '.';
export const isUnstaged = (c: FileChange): boolean => c.kind !== 'ignored' && c.kind !== 'conflicted' && c.y !== '.';
