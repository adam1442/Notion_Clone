import { platform } from '@/app/services';
import { notify } from '@/state/notifications.store';
import { useWorkspace } from '@/state/workspace.store';
import { MEM } from '../strings.mem';
import { declarationPattern } from './pathModel';

/**
 * Opens the declaration of a type or field. There is no PDB line for types, so this is a text search in the project's
 * `.cs` files (first match wins). Returns true when the editor was asked to open something.
 */
export async function goToDeclaration(type: string, field: string | null): Promise<boolean> {
  const root = useWorkspace.getState().root;
  if (!root) return false;
  const ctl = new AbortController();
  try {
    const q = { root, pattern: declarationPattern(type, field), isRegex: true, caseSensitive: true, wholeWord: false, include: ['**/*.cs'], exclude: ['**/bin/**', '**/obj/**'], respectGitignore: true, maxResults: 20 };
    for await (const batch of platform().search.findInFiles(q, ctl.signal)) {
      const hit = batch[0];
      if (hit) {
        ctl.abort();
        const { EditorService } = await import('@/features/editor/service/EditorService');
        await EditorService.openFile(hit.path.replace(/\\/g, '/'), { line: hit.line, column: Math.max(1, hit.column) });
        return true;
      }
    }
  } catch { /* fall through to the friendly message */ }
  notify({ kind: 'info', title: MEM.path.notFound, message: `${field ? `${type}.${field}` : type}. ${MEM.path.notFoundText}`, timeoutMs: 5000 });
  return false;
}
