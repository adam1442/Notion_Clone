import { notify } from '@/state/notifications.store';
import { writeClipboard } from '@/ui/clipboard';
import type { Method } from '../host/protocol';
import { CPU } from '../strings.cpu';
import { editorPath, friendlyName } from './names';

/** Opens the method's file at its first line. Without a PDB it explains why, in plain words. Returns true when the editor was asked. */
export async function goToSource(m: Method): Promise<boolean> {
  // Source Resolution Service: handles moved files, other drives, generated files, SourceLink paths, and finds user types without a PDB.
  if ((m.file && m.line) || (m.isUserCode && m.typeName)) {
    const nav = await import('../ide/navigate');
    if (await nav.openSource({ file: m.file, line: m.line, type: m.isUserCode ? m.typeName : null, member: m.name })) return true;
    if (m.file && m.line) {
      const { EditorService } = await import('@/features/editor/service/EditorService');
      await EditorService.openFile(editorPath(m.file), { line: m.line, column: 1 });
      return true;
    }
  }
  const why = m.isGenerated ? CPU.noSource.generated : `${CPU.noSource.text}${m.sourceHint ? ` ${m.sourceHint}` : ''}`;
  notify({ kind: 'info', title: CPU.noSource.title, message: why, timeoutMs: 6000 });
  return false;
}

export async function copyName(m: Method): Promise<void> {
  const ok = await writeClipboard(friendlyName(m).full);
  notify(ok ? { kind: 'info', title: CPU.actions.copied, message: friendlyName(m).full, timeoutMs: 1800 } : { kind: 'warning', title: CPU.hot.copyFail, timeoutMs: 3000 });
}

export async function copyText(text: string): Promise<void> {
  const ok = await writeClipboard(text);
  notify(ok ? { kind: 'info', title: CPU.actions.copied, timeoutMs: 1800 } : { kind: 'warning', title: CPU.hot.copyFail, timeoutMs: 3000 });
}

/** Saves a blob through a temporary link (works in the WebView without a native dialog). */
export function downloadBlob(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
