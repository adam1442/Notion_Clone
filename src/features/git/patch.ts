import { decodeBytes } from '@/features/editor/io/encoding';
import { platform } from '@/app/services';
import { join } from '@/platform/path';
import { getService } from './controller';
import type { FileChange } from './types';
import { buildPatch, unifiedHunks, type PatchFile } from './diffCore';

export { buildPatch, unifiedHunks, type PatchFile };

const text = (b: Uint8Array | null): string | null => (b ? decodeBytes(b).text : null);

/** Reads HEAD and working-tree contents of the given changes (HEAD ↔ working tree, binary-looking files skipped). */
export async function collectPatchFiles(root: string, changes: readonly FileChange[]): Promise<{ files: PatchFile[]; skipped: string[] }> {
  const svc = getService();
  const files: PatchFile[] = [];
  const skipped: string[] = [];
  for (const c of changes) {
    if (c.kind === 'ignored' || c.conflict) { skipped.push(c.path); continue; }
    const headBytes = c.kind === 'untracked' || c.kind === 'added' ? null : await svc.readFile(root, 'HEAD', c.origPath ?? c.path).catch(() => null);
    const diskBytes = c.kind === 'deleted' ? null : await platform().fs.readBytes(join(root, c.path)).catch(() => null);
    if ([headBytes, diskBytes].some((b) => b && b.subarray(0, 4096).includes(0))) { skipped.push(c.path); continue; }
    files.push({ path: c.path, before: text(headBytes), after: text(diskBytes) });
  }
  return { files, skipped };
}

/** Self-checks for the diff generator (used by scripts/audit.mjs and #/dev/git). */
export function runPatchSelfTests(): { name: string; ok: boolean }[] {
  const t = (name: string, ok: boolean): { name: string; ok: boolean } => ({ name, ok });
  const one = unifiedHunks('a\nb\nc\n', 'a\nB\nc\n');
  const add = unifiedHunks('a\n', 'a\nb\n');
  const far = unifiedHunks(Array.from({ length: 20 }, (_, i) => `l${i}`).join('\n') + '\n', Array.from({ length: 20 }, (_, i) => (i === 1 || i === 18 ? `x${i}` : `l${i}`)).join('\n') + '\n');
  return [
    t('equal → empty', unifiedHunks('x\n', 'x\n') === ''),
    t('single change', one === '@@ -1,3 +1,3 @@\n a\n-b\n+B\n c\n'),
    t('append', add === '@@ -1 +1,2 @@\n a\n+b\n'),
    t('two far hunks', (far.match(/^@@/gm) ?? []).length === 2),
    t('no-eol marker', unifiedHunks('a', 'a\n') === '@@ -1 +1 @@\n-a\n\\ No newline at end of file\n+a\n'),
    t('Persian lines', unifiedHunks('سلام\nدنیا\n', 'سلام\nجهان\n').includes('-دنیا\n+جهان')),
    t('new file header', buildPatch([{ path: 'n.txt', before: null, after: 'hi\n' }]).startsWith('diff --git a/n.txt b/n.txt\nnew file mode 100644\n--- /dev/null\n+++ b/n.txt\n@@ -0,0 +1 @@\n+hi\n')),
    t('deleted file header', buildPatch([{ path: 'd.txt', before: 'bye\n', after: null }]).includes('deleted file mode 100644\n--- a/d.txt\n+++ /dev/null\n@@ -1 +0,0 @@\n-bye\n')),
  ];
}
