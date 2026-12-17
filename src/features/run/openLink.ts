import { platform } from '@/app/services';
import { notify } from '@/state/notifications.store';
import { EditorService } from '@/features/editor/service/EditorService';
import { resolveLinkPath, type LogLink } from './logLinks';

/** Opens a detected link: files in the editor (at line/column, Persian paths included), URLs externally. */
export async function openLogLink(link: LogLink, cwd?: string): Promise<void> {
  if (link.kind === 'url' && link.url) {
    await platform().system.openExternal(link.url);
    return;
  }
  if (!link.path) return;
  const path = resolveLinkPath(link.path, cwd);
  const st = await platform().fs.stat(path).catch(() => null);
  if (!st) {
    notify({ kind: 'warning', title: 'File not found', message: path, timeoutMs: 3000 });
    return;
  }
  if (st.kind === 'dir') {
    EditorService.revealInExplorer(path);
    return;
  }
  await EditorService.openFile(path, { line: link.line, column: link.column });
}
