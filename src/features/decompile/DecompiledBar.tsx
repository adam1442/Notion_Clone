import { platform } from '@/app/services';
import { notify } from '@/state/notifications.store';
import { writeClipboard } from '@/ui/clipboard';
import { writeText } from '@/platform/fsUtils';
import { basename } from '@/platform/path';
import { getSetting } from '@/features/settings/api';
import { EditorService } from '@/features/editor/service/EditorService';
import { isGeneratedPath } from '@/features/generated/patterns';
import { SOURCE_GENERATED_SCHEME } from '@/features/generated/serverDocs';
import { getVirtualMeta, isVirtualReadOnly } from './virtualDocs';
import './decompile.css';

/** Banner above read-only decompiled / metadata documents. */
export function DecompiledBar({ path }: { path: string }) {
  if (!isVirtualReadOnly(path)) return null;
  const meta = getVirtualMeta(path);
  if (!meta && isGeneratedPath(path)) return null; // the Generated Sources banner owns those
  const gui = getSetting<string>('decompile.ilspyGuiPath').trim();
  const text = (): string => EditorService.getDocument(path)?.model.getValue() ?? '';
  // Shader disassembly and cross-compiled views are not decompiled assemblies.
  if (meta?.origin === 'shader') return null;
  const label = meta?.sourceUri && SOURCE_GENERATED_SCHEME.test(meta.sourceUri) ? 'Source-generated document from the language server — Generated, do not edit' : meta?.origin === 'ilspy' ? `Decompiled with ILSpy — not editable${meta.assembly ? ` (${basename(meta.assembly)})` : ''}` : meta?.origin === 'server' ? 'Metadata source from the language server — not editable' : 'Metadata source — not editable';
  const saveAs = async (): Promise<void> => {
    const to = await platform().dialog.saveAs({ defaultPath: basename(path) });
    if (!to) return;
    await writeText(platform().fs, to, text());
    notify({ kind: 'success', title: 'Saved', message: to, timeoutMs: 2500 });
  };
  return (
    <div className="kk-banner info kk-dc-bar" role="status">
      <span>{label}</span>
      <button onClick={() => void writeClipboard(text())}>Copy</button>
      <button onClick={() => void saveAs()}>Save as…</button>
      {gui && meta?.assembly && <button onClick={() => void platform().process.spawn({ command: gui, args: [meta.assembly as string], killTreeOnExit: false })}>Open in ILSpy</button>}
    </div>
  );
}
