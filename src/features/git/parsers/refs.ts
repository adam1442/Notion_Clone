import type { BranchInfo, RefsResult, RemoteInfo, StashEntry, TagInfo } from '../types';

/** `git for-each-ref --format=<REF_FORMAT> refs/heads refs/remotes refs/tags` */
export const REF_FORMAT = '%(HEAD)%1f%(refname)%1f%(objectname)%1f%(upstream:short)%1f%(upstream:track)%1f%(contents:subject)%1f%(committerdate:unix)%1f%(*objectname)%1f%(creatordate:unix)%1e';
export const STASH_FORMAT = '%gd%x1f%H%x1f%at%x1f%gs%x1e';

export function parseTrack(track: string): { ahead: number; behind: number; gone: boolean } {
  if (!track) return { ahead: 0, behind: 0, gone: false };
  if (track.includes('gone')) return { ahead: 0, behind: 0, gone: true };
  const a = /ahead (\d+)/.exec(track);
  const b = /behind (\d+)/.exec(track);
  return { ahead: a ? Number(a[1]) : 0, behind: b ? Number(b[1]) : 0, gone: false };
}

export function parseRefs(out: string): RefsResult {
  const branches: BranchInfo[] = [];
  const tags: TagInfo[] = [];
  for (const rec of out.split('\x1e')) {
    const r = rec.replace(/^[\r\n]+/, '');
    if (!r) continue;
    const f = r.split('\x1f');
    if (f.length < 9) continue;
    const [head, ref, hash, upstream, track, subject, ctime, peeled, ptime] = f as [string, string, string, string, string, string, string, string, string];
    const tr = parseTrack(track);
    if (ref.startsWith('refs/heads/')) {
      branches.push({ name: ref.slice(11), isRemote: false, hash, current: head === '*', upstream: upstream || undefined, ...tr, subject, time: Number(ctime) || 0 });
    } else if (ref.startsWith('refs/remotes/')) {
      const name = ref.slice(13);
      if (name.endsWith('/HEAD')) continue;
      const slash = name.indexOf('/');
      branches.push({ name, remote: slash > 0 ? name.slice(0, slash) : undefined, isRemote: true, hash, current: false, ahead: 0, behind: 0, gone: false, subject, time: Number(ctime) || 0 });
    } else if (ref.startsWith('refs/tags/')) {
      tags.push({ name: ref.slice(10), hash: peeled || hash, annotated: !!peeled, subject, time: Number(peeled ? ptime : ctime) || 0 });
    }
  }
  return { branches, tags };
}

export function parseStashList(out: string): StashEntry[] {
  const res: StashEntry[] = [];
  for (const rec of out.split('\x1e')) {
    const r = rec.replace(/^[\r\n]+/, '');
    if (!r) continue;
    const [ref = '', hash = '', at = '0', gs = ''] = r.split('\x1f');
    const m = /^stash@\{(\d+)\}$/.exec(ref);
    if (!m) continue;
    const bm = /^(?:WIP on|On) ([^:]+): ?(.*)$/.exec(gs);
    res.push({ index: Number(m[1]), ref, hash, time: Number(at) || 0, message: bm ? (bm[2] ?? '') : gs, branch: bm ? (bm[1] ?? '') : '' });
  }
  return res;
}

/** `git remote -v` → one entry per remote (tab separated, `(fetch)` / `(push)` suffix). */
export function parseRemotes(out: string): RemoteInfo[] {
  const map = new Map<string, RemoteInfo>();
  for (const line of out.split(/\r?\n/)) {
    const m = /^(\S+)\t(.*) \((fetch|push)\)$/.exec(line);
    if (!m) continue;
    const name = m[1] ?? '';
    const e = map.get(name) ?? { name, fetchUrl: '', pushUrl: '' };
    if (m[3] === 'fetch') e.fetchUrl = m[2] ?? '';
    else e.pushUrl = m[2] ?? '';
    map.set(name, e);
  }
  return [...map.values()];
}

/** `git branch -vv` line parser (kept for the console/diagnostics; the UI uses for-each-ref). */
export function parseBranchVv(line: string): { current: boolean; name: string; hash: string; upstream?: string; track: string; subject: string } | null {
  const m = /^([* +]) (\S+)\s+([0-9a-f]{7,40}) (?:\[([^\]:]+)(?:: ([^\]]+))?\] )?(.*)$/.exec(line);
  if (!m) return null;
  return { current: m[1] === '*', name: m[2] ?? '', hash: m[3] ?? '', upstream: m[4], track: m[5] ?? '', subject: m[6] ?? '' };
}
