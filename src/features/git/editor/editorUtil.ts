import type { editor } from 'monaco-editor';
import { decodeBytes } from '@/features/editor/io/encoding';
import { useGroups } from '@/features/editor/service/groupsStore';
import { EditorService } from '@/features/editor/service/EditorService';
import { fromFileUri, isUnder, relative } from '@/platform/path';
import { currentRoot, getService, useGit } from '../controller';

export function modelPath(model: editor.ITextModel | null): string | null {
  if (!model || model.uri.scheme !== 'file') return null;
  try {
    return fromFileUri(model.uri.toString());
  } catch {
    return null;
  }
}

/** Repo root + repo-relative path of a model, or null when it is outside the repository. */
export function repoFile(model: editor.ITextModel | null): { root: string; rel: string; abs: string } | null {
  const abs = modelPath(model);
  const root = currentRoot();
  if (!abs || !root || !isUnder(root, abs)) return null;
  return { root, rel: relative(root, abs).replace(/\\/g, '/'), abs };
}

export function activeEditor(): editor.IStandaloneCodeEditor | undefined {
  return EditorService.getEditorForGroup(useGroups.getState().focused);
}

const MAX = 40;
const blobs = new Map<string, Promise<string | null>>();

/** Drops cached HEAD blobs (Free Memory). */
export function clearHeadTextCache(): number { const n = blobs.size; blobs.clear(); return n * 40_000; }

/** HEAD text of a file, cached by (root, HEAD oid, path) and bounded. */
export function headText(root: string, rel: string): Promise<string | null> {
  const oid = useGit.getState().status?.branch.oid ?? '';
  const key = `${root}\0${oid}\0${rel}`;
  let p = blobs.get(key);
  if (!p) {
    p = getService().readFile(root, 'HEAD', rel).then((b) => (b ? decodeBytes(b).text : null)).catch(() => null);
    blobs.set(key, p);
    if (blobs.size > MAX) blobs.delete(blobs.keys().next().value as string);
  }
  return p;
}
