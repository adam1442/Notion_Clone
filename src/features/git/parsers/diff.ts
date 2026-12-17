import type { ChangedFile } from '../types';

/** `git diff --name-status -z` (also `show --name-status -z --format=`). */
export function parseNameStatus(out: string): ChangedFile[] {
  const t = out.split('\0');
  const files: ChangedFile[] = [];
  for (let i = 0; i < t.length; i++) {
    const code = t[i];
    if (!code) continue;
    const s = code[0] ?? 'M';
    if (s === 'R' || s === 'C') {
      const from = t[++i] ?? '';
      const to = t[++i] ?? '';
      files.push({ status: s, path: to, origPath: from, added: null, deleted: null, binary: false });
    } else {
      files.push({ status: s, path: t[++i] ?? '', added: null, deleted: null, binary: false });
    }
  }
  return files;
}

/** `git diff --numstat -z` → map path → counts. Renames arrive as `a\td\t\0old\0new\0`. */
export function parseNumstat(out: string): Map<string, { added: number | null; deleted: number | null; binary: boolean }> {
  const map = new Map<string, { added: number | null; deleted: number | null; binary: boolean }>();
  const t = out.split('\0');
  for (let i = 0; i < t.length; i++) {
    const rec = t[i];
    if (!rec) continue;
    const m = /^(-|\d+)\t(-|\d+)\t(.*)$/s.exec(rec);
    if (!m) continue;
    let path = m[3] ?? '';
    if (path === '') {
      i++; // old path
      path = t[++i] ?? '';
    }
    const binary = m[1] === '-';
    map.set(path, { added: binary ? null : Number(m[1]), deleted: binary ? null : Number(m[2]), binary });
  }
  return map;
}

export function mergeNumstat(files: ChangedFile[], stats: ReturnType<typeof parseNumstat>): ChangedFile[] {
  return files.map((f) => {
    const s = stats.get(f.path);
    return s ? { ...f, ...s } : f;
  });
}

/** `git ls-files -z`, `git check-ignore -z` … : NUL separated path list. */
export function parseNulList(out: string): string[] {
  return out.split('\0').filter(Boolean);
}

export function parseConfigValue(out: string): string | null {
  const v = out.replace(/\r?\n$/, '');
  return v === '' ? null : v;
}

/** stderr of `git clone --progress`: `Receiving objects:  45% (450/1000), 1.20 MiB | 2.00 MiB/s` (lines separated by \r). */
export function parseProgress(chunk: string): { phase: string; percent: number; detail: string } | null {
  const lines = chunk.split(/[\r\n]+/).filter(Boolean);
  for (let i = lines.length - 1; i >= 0; i--) {
    const m = /^(?:remote: )?([A-Za-z][A-Za-z ]+?):\s+(\d+)%(?: \(([^)]*)\))?(.*)$/.exec(lines[i] ?? '');
    if (m) return { phase: m[1] ?? '', percent: Number(m[2]), detail: `${m[3] ?? ''}${m[4] ?? ''}`.replace(/^, /, '').trim() };
  }
  return null;
}

export function looksLikeAuthFailure(stderr: string): boolean {
  return /could not read (Username|Password)|Authentication failed|terminal prompts disabled|Permission denied \(publickey|HTTP 40[13]|fatal: unable to access .*(403|401)/i.test(stderr);
}
