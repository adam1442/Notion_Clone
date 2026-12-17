import { decodeBytes } from '@/features/editor/io/encoding';
import type { DiffSide } from '@/features/editor/service/diffStore';
import { EditorService } from '@/features/editor/service/EditorService';
import { join } from '@/platform/path';
import { platform } from '@/app/services';
import { notify } from '@/state/notifications.store';
import { getService } from './controller';
import type { ChangedFile, FileChange } from './types';
import { shortHash } from './utils';

const text = (b: Uint8Array | null): string => (b ? decodeBytes(b).text : '');
const rev = (r: string): string => (/^[0-9a-f]{40}$/.test(r) ? shortHash(r) : r);

export interface FileRef {
  path: string;
  origPath?: string;
  status: string;
}

/** Left/right diff sides for a file between revisions `a` and `b` (b = null → working tree, editable). */
export async function sidesForRevisions(root: string, a: string, b: string | null, f: FileRef): Promise<{ left: DiffSide; right: DiffSide }> {
  const svc = getService();
  const left = f.status === 'A' ? '' : text(await svc.readFile(root, a, f.origPath ?? f.path));
  const label = (r: string | null): string => (r === null ? 'Working Tree' : rev(r));
  if (b === null) {
    const exists = f.status !== 'D';
    return {
      left: { label: label(a), text: left, path: f.path },
      right: { label: label(null), text: '', path: f.path, workingPath: exists ? join(root, f.path) : undefined },
    };
  }
  const right = f.status === 'D' ? '' : text(await svc.readFile(root, b, f.path));
  return { left: { label: label(a), text: left, path: f.origPath ?? f.path }, right: { label: label(b), text: right, path: f.path } };
}

export async function openRevisionDiff(root: string, a: string, b: string | null, f: ChangedFile | FileRef): Promise<void> {
  try {
    const { left, right } = await sidesForRevisions(root, a, b, f);
    EditorService.openDiff(left, right, { title: `Diff: ${f.path} (${left.label} ↔ ${right.label})` });
  } catch (e) {
    notify({ kind: 'error', title: 'Cannot open diff', message: e instanceof Error ? e.message : String(e) });
  }
}

/** HEAD ↔ Working Tree for a Commit-window entry (untracked files diff against empty). */
export async function openChangeDiff(root: string, c: FileChange): Promise<void> {
  const status = c.kind === 'untracked' || c.kind === 'added' ? 'A' : c.kind === 'deleted' ? 'D' : 'M';
  await openRevisionDiff(root, 'HEAD', null, { path: c.path, origPath: c.origPath, status });
}

/** Compare a working-tree file with its version at `revision` (branch, tag, hash). */
export async function compareFileWithRevision(root: string, absFile: string, revision: string): Promise<void> {
  const rel = absFile.slice(root.length).replace(/^[\\/]+/, '').replace(/\\/g, '/');
  await openRevisionDiff(root, revision, null, { path: rel, status: 'M' });
}

/** Buffer ↔ disk compare (agent 2's “file changed on disk” flow). */
export async function compareWithDiskVersion(path: string): Promise<void> {
  const disk = text(await platform().fs.readBytes(path).catch(() => null));
  EditorService.openDiff({ label: 'On Disk', text: disk, path }, { label: 'Editor Buffer', text: '', path, workingPath: path }, { title: `Compare: ${path}` });
}

/** Active editor buffer ↔ clipboard text (the editable side is the live buffer). */
export async function compareWithClipboard(): Promise<void> {
  const path = EditorService.activePath;
  const ed = EditorService.activeEditor;
  if (!path || !ed) { notify({ kind: 'info', title: 'Compare with Clipboard', message: 'Open a file in the editor first.', timeoutMs: 3000 }); return; }
  let clip: string;
  try {
    const t = await navigator.clipboard?.readText();
    if (t === undefined) throw new Error('Clipboard access is not available.');
    clip = t;
  } catch (e) {
    notify({ kind: 'warning', title: 'Compare with Clipboard', message: e instanceof Error ? `Cannot read the clipboard: ${e.message}` : 'Cannot read the clipboard.', timeoutMs: 4000 });
    return;
  }
  EditorService.openDiff({ label: 'Clipboard', text: clip, path }, { label: 'Editor Buffer', text: '', path, workingPath: path }, { title: `Compare: ${path} ↔ Clipboard` });
}
