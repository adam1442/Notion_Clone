import { useEffect, useRef, useState } from 'react';
import type * as M from 'monaco-editor';
import { Button } from '@/ui/Button';
import { markerPipeline } from '../markerPipeline';
import { ensureDiagnosticsInstalled } from '../runtime';
import { buildPreviewMarkers, CS_SAMPLE, CS_SPECS, PREVIEW_OWNER, XAML_SAMPLE, XAML_SPECS } from './previewSample';

type Lang = 'csharp' | 'xaml';

/**
 * Read-only Monaco instance with synthetic markers for every category. It is mounted only while the page is open, uses
 * the very same pipeline / appearance engine as real editors (owner `preview`, exempt from source & level filters) and
 * is disposed on unmount (models included).
 */
export function LivePreview() {
  const host = useRef<HTMLDivElement>(null);
  const state = useRef<{ ed: M.editor.IStandaloneCodeEditor; models: Record<Lang, M.editor.ITextModel> } | null>(null);
  const [lang, setLang] = useState<Lang>('csharp');
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let disposed = false;
    let ro: ResizeObserver | undefined;
    void ensureDiagnosticsInstalled().then((monaco) => {
      const el = host.current;
      if (disposed || !el) return;
      const mk = (name: string, text: string, language: string): M.editor.ITextModel => {
        const uri = monaco.Uri.parse(`inmemory://kk-diagnostics-preview/${name}`);
        monaco.editor.getModel(uri)?.dispose();
        return monaco.editor.createModel(text, language, uri);
      };
      const models: Record<Lang, M.editor.ITextModel> = { csharp: mk('Sample.cs', CS_SAMPLE, 'csharp'), xaml: mk('Sample.xaml', XAML_SAMPLE, 'xaml') };
      const ed = monaco.editor.create(el, {
        model: models.csharp, readOnly: true, domReadOnly: true, fontSize: 12, lineHeight: 18, minimap: { enabled: false }, scrollBeyondLastLine: false,
        folding: false, contextmenu: false, renderLineHighlight: 'none', occurrencesHighlight: 'off', selectionHighlight: false, stickyScroll: { enabled: false },
        lineNumbersMinChars: 3, automaticLayout: false, scrollbar: { vertical: 'auto', horizontal: 'hidden' }, renderValidationDecorations: 'on',
      });
      state.current = { ed, models };
      markerPipeline.publish(PREVIEW_OWNER, models.csharp, buildPreviewMarkers(models.csharp, CS_SPECS));
      markerPipeline.publish(PREVIEW_OWNER, models.xaml, buildPreviewMarkers(models.xaml, XAML_SPECS));
      ro = new ResizeObserver(() => ed.layout());
      ro.observe(el);
      setReady(true);
    });
    return () => {
      disposed = true;
      ro?.disconnect();
      const s = state.current;
      state.current = null;
      if (s) {
        s.ed.dispose();
        s.models.csharp.dispose();
        s.models.xaml.dispose();
      }
    };
  }, []);

  useEffect(() => {
    const s = state.current;
    if (ready && s) s.ed.setModel(s.models[lang]);
  }, [lang, ready]);

  return (
    <div className="dx-preview" aria-label="Live preview">
      <div className="dx-preview-bar">
        <strong>Live preview</strong>
        <Button variant="ghost" data-active={lang === 'csharp'} onClick={() => setLang('csharp')}>C#</Button>
        <Button variant="ghost" data-active={lang === 'xaml'} onClick={() => setLang('xaml')}>XAML</Button>
        <span className="dx-spacer" />
        <span>Synthetic markers · same pipeline and engine as the editor</span>
      </div>
      <div ref={host} className="dx-preview-host" data-kk-dx-preview="true" />
    </div>
  );
}
