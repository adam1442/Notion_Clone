import { useEffect, useState } from 'react';
import { platform } from '@/app/services';
import { EditorService } from '@/features/editor/service/EditorService';
import { getSetting } from '@/features/settings/api';
import { dirname, join, normalize } from '@/platform/path';
import { writeClipboard } from '@/ui/clipboard';
import { notify } from '@/state/notifications.store';
import { classifyGenerated, markupSourceFromText } from './patterns';
import '../decompile/decompile.css';

/** Banner above read-only generated documents (WPF markup output, generator output, AssemblyInfo …). */
export function GeneratedBar({ path }: { path: string }) {
  const group = classifyGenerated(path, 'Other');
  const on = group !== null && /\/obj\/|\.g(\.i)?\.cs$|\.AssemblyInfo\.cs$|\.GlobalUsings\.g\.cs$/i.test(normalize(path)) && getSetting<boolean>('generated.readOnly') !== false;
  const [source, setSource] = useState<string | null>(null);
  useEffect(() => {
    setSource(null);
    if (!on) return;
    let live = true;
    void (async () => {
      const text = EditorService.getDocument(path)?.model.getValue();
      const rel = text ? markupSourceFromText(text) : null;
      if (!rel) return;
      const abs = normalize(join(dirname(path), rel));
      if (live && (await platform().fs.stat(abs))) setSource(abs);
    })();
    return () => { live = false; };
  }, [path, on]);
  if (!on) return null;
  return (
    <div className="kk-banner info kk-dc-bar" role="status">
      <span>Generated — do not edit ({group}). Changes are lost on the next build.</span>
      {source && <button onClick={() => void EditorService.openFile(source)}>Open source markup</button>}
      <button onClick={() => void writeClipboard(path).then(() => notify({ kind: 'info', title: 'Path copied', timeoutMs: 1500 }))}>Copy path</button>
      <button onClick={() => void platform().system.revealInOsExplorer(path)}>Reveal</button>
    </div>
  );
}
