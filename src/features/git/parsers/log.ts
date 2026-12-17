import type { CommitInfo, RefLabel } from '../types';

/** Format string for `git log --format=…` (records end with 0x1e, fields split by 0x1f). */
export const LOG_FORMAT = '%H%x1f%P%x1f%an%x1f%ae%x1f%at%x1f%D%x1f%s%x1f%b%x1e';
/** Extended format used for commit details: adds committer name/email/time. */
export const DETAILS_FORMAT = '%H%x1f%P%x1f%an%x1f%ae%x1f%at%x1f%D%x1f%s%x1f%cn%x1f%ce%x1f%ct%x1f%b%x1e';

export function parseDecorations(d: string, remotes: readonly string[] = ['origin']): RefLabel[] {
  const out: RefLabel[] = [];
  if (!d.trim()) return out;
  for (const raw of d.split(', ')) {
    const part = raw.trim();
    if (!part) continue;
    if (part === 'HEAD') out.push({ name: 'HEAD', kind: 'head' });
    else if (part.startsWith('HEAD -> ')) {
      out.push({ name: 'HEAD', kind: 'head' });
      out.push({ name: part.slice(8), kind: 'local', current: true });
    } else if (part.startsWith('tag: ')) out.push({ name: part.slice(5), kind: 'tag' });
    else {
      const slash = part.indexOf('/');
      const isRemote = slash > 0 && remotes.includes(part.slice(0, slash));
      out.push({ name: part, kind: isRemote ? 'remote' : 'local' });
    }
  }
  return out;
}

/** Parses LOG_FORMAT output. Tolerates a leading newline between records. */
export function parseLog(out: string, remotes: readonly string[] = ['origin']): CommitInfo[] {
  const commits: CommitInfo[] = [];
  for (const rec of out.split('\x1e')) {
    const r = rec.replace(/^[\r\n]+/, '');
    if (!r) continue;
    const f = r.split('\x1f');
    if (f.length < 8) continue;
    commits.push({
      hash: f[0] ?? '',
      parents: (f[1] ?? '').split(' ').filter(Boolean),
      author: f[2] ?? '',
      email: f[3] ?? '',
      time: Number(f[4]) || 0,
      refs: parseDecorations(f[5] ?? '', remotes),
      subject: f[6] ?? '',
      body: f.slice(7).join('\x1f').replace(/\s+$/, ''),
    });
  }
  return commits;
}

export interface ParsedDetails {
  commit: CommitInfo;
  committer: string;
  committerEmail: string;
  committerTime: number;
}

export function parseDetails(out: string, remotes: readonly string[] = ['origin']): ParsedDetails | null {
  const r = out.split('\x1e')[0]?.replace(/^[\r\n]+/, '') ?? '';
  const f = r.split('\x1f');
  if (f.length < 11) return null;
  return {
    commit: {
      hash: f[0] ?? '',
      parents: (f[1] ?? '').split(' ').filter(Boolean),
      author: f[2] ?? '',
      email: f[3] ?? '',
      time: Number(f[4]) || 0,
      refs: parseDecorations(f[5] ?? '', remotes),
      subject: f[6] ?? '',
      body: f.slice(10).join('\x1f').replace(/\s+$/, ''),
    },
    committer: f[7] ?? '',
    committerEmail: f[8] ?? '',
    committerTime: Number(f[9]) || 0,
  };
}
