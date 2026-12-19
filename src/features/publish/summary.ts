import { platform } from '@/app/services';
import { join } from '@/platform/path';

export interface FileInfo { path: string; size: number }
export interface FolderSummary { files: number; bytes: number; largest: FileInfo[]; exes: FileInfo[]; truncated: boolean }

export function fmtBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  if (n < 1024 * 1024 * 1024) return `${(n / 1024 / 1024).toFixed(1)} MB`;
  return `${(n / 1024 / 1024 / 1024).toFixed(2)} GB`;
}

/** Walks the publish output (bounded: `cap` entries) and keeps only the N largest files in memory. */
export async function scanFolder(root: string, topN = 12, cap = 60000): Promise<FolderSummary> {
  const fs = platform().fs;
  const out: FolderSummary = { files: 0, bytes: 0, largest: [], exes: [], truncated: false };
  const stack: { abs: string; rel: string }[] = [{ abs: root, rel: '' }];
  let seen = 0;
  while (stack.length) {
    const cur = stack.pop() as { abs: string; rel: string };
    let entries;
    try { entries = await fs.readDir(cur.abs); } catch { continue; }
    for (const e of entries) {
      if (++seen > cap) { out.truncated = true; return out; }
      const rel = cur.rel ? `${cur.rel}/${e.name}` : e.name;
      if (e.kind === 'dir') { stack.push({ abs: join(cur.abs, e.name), rel }); continue; }
      out.files++;
      out.bytes += e.size;
      const fi = { path: rel, size: e.size };
      if (/\.exe$/i.test(e.name) && !cur.rel) out.exes.push(fi);
      if (out.largest.length < topN || e.size > out.largest[out.largest.length - 1].size) {
        out.largest.push(fi);
        out.largest.sort((a, b) => b.size - a.size);
        if (out.largest.length > topN) out.largest.pop();
      }
    }
  }
  out.exes.sort((a, b) => b.size - a.size);
  return out;
}
