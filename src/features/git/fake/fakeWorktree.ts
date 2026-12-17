import { platform } from '@/app/services';
import { join } from '@/platform/path';
import type { FileChange } from '../types';
import { CONFLICT_TEXT } from './fakeData';

const SKIP = new Set(['bin', 'obj', '.git', 'node_modules', '.vs']);

export async function listFiles(root: string, max = 400): Promise<string[]> {
  const out: string[] = [];
  const fs = platform().fs;
  const walk = async (dir: string, rel: string): Promise<void> => {
    if (out.length >= max) return;
    let entries;
    try {
      entries = await fs.readDir(dir);
    } catch {
      return;
    }
    entries.sort((a, b) => a.name.localeCompare(b.name));
    for (const e of entries) {
      if (out.length >= max) return;
      if (SKIP.has(e.name)) continue;
      if (e.kind === 'dir') await walk(e.path, rel ? `${rel}/${e.name}` : e.name);
      else out.push(rel ? `${rel}/${e.name}` : e.name);
    }
  };
  await walk(root, '');
  return out;
}

async function ensureFile(root: string, rel: string, text: string): Promise<void> {
  const fs = platform().fs;
  const abs = join(root, rel);
  if (await fs.stat(abs)) return;
  const slash = rel.lastIndexOf('/');
  if (slash > 0) await fs.mkdir(join(root, rel.slice(0, slash)), true);
  await fs.writeBytes(abs, new TextEncoder().encode(text));
}

const ch = (path: string, x: string, y: string, kind: FileChange['kind'], extra: Partial<FileChange> = {}): FileChange => ({ path, x, y, kind, ...extra });

/** Seeds the demo working tree: modified / staged / added / renamed / deleted / untracked / conflicted entries. */
export async function seedWorktree(root: string): Promise<{ files: string[]; changes: FileChange[] }> {
  await ensureFile(root, 'Services/MergeConflictDemo.cs', CONFLICT_TEXT);
  await ensureFile(root, 'یادداشت‌ها/گزارش نهایی.md', '# گزارش نهایی\n\nاین فایل هنوز در گیت ثبت نشده است.\n');
  await ensureFile(root, 'scratch notes.txt', 'temporary notes with spaces in the name\n');
  const all = await listFiles(root);
  const tracked = all.filter((p) => /\.(cs|csproj|json|md|razor|xml|props)$/i.test(p) && !/MergeConflictDemo|یادداشت|scratch/.test(p));
  const pickF = (i: number): string => tracked[i % Math.max(1, tracked.length)] ?? 'Program.cs';
  const changes: FileChange[] = [
    ch(pickF(0), '.', 'M', 'modified'),
    ch(pickF(2), '.', 'M', 'modified'),
    ch(pickF(4), 'M', '.', 'modified'),
    ch(pickF(5), 'M', 'M', 'modified'),
    ch(pickF(6), 'A', '.', 'added'),
    ch(pickF(7), 'R', '.', 'renamed', { origPath: 'Models/OldName.cs' }),
    ch('Legacy/OldHelper.cs', '.', 'D', 'deleted'),
    ch('Services/MergeConflictDemo.cs', 'U', 'U', 'conflicted', { conflict: 'UU' }),
    ch('یادداشت‌ها/گزارش نهایی.md', '.', '?', 'untracked'),
    ch('scratch notes.txt', '.', '?', 'untracked'),
  ];
  const seen = new Set<string>();
  const dedup = changes.filter((c) => (seen.has(c.path) ? false : (seen.add(c.path), true)));
  return { files: all.filter((p) => !dedup.some((c) => c.path === p && c.kind === 'untracked') && !/scratch|یادداشت/.test(p)), changes: dedup };
}
