import type MermaidDefault from 'mermaid';
import { mergeAttributes, Node } from '@tiptap/core';
import { NodeViewWrapper, ReactNodeViewRenderer, type NodeViewProps } from '@tiptap/react';
import { Code2, Download, Eye } from 'lucide-react';
import { useEffect, useId, useState } from 'react';
import { downloadBlob } from '@/features/io/download';
import { useT } from '@/i18n/useT';

/**
 * Diagram block (Mermaid). The library is large, so it is imported on first render only. It follows the
 * app theme (`data-theme` on <html>): the diagram re-renders when the theme flips. `securityLevel: 'strict'`
 * makes Mermaid sanitise labels and disable click handlers, and the SVG it returns is the only HTML we inject.
 * "Exported as SVG": the toolbar downloads the rendered SVG, and Markdown export keeps the source as a
 * ```mermaid fence (core/io/mdExport.ts).
 */
type MermaidModule = typeof MermaidDefault;
let mermaidPromise: Promise<MermaidModule> | null = null;
/**
 * Mermaid is NOT bundled (ADR-0009): its dependency graph is thousands of modules, which neither the
 * single-file build (ADR-0002) nor the 250 KB budget can carry. The self-contained browser build ships as the
 * static asset `public/vendor/mermaid.min.js` (precached by the service worker, so it works offline) and is
 * injected on first use. Only the *types* come from the npm package.
 */
const MERMAID_SRC = './vendor/mermaid.min.js';

const loadMermaid = (): Promise<MermaidModule> => {
  mermaidPromise ??= new Promise<MermaidModule>((resolve, reject) => {
    const existing = (window as unknown as { mermaid?: MermaidModule }).mermaid;
    if (existing) {
      resolve(existing);
      return;
    }
    const script = document.createElement('script');
    script.src = MERMAID_SRC;
    script.async = true;
    script.onload = () => {
      const lib = (window as unknown as { mermaid?: MermaidModule }).mermaid;
      if (lib) resolve(lib);
      else reject(new Error('Mermaid did not initialise'));
    };
    script.onerror = () => {
      mermaidPromise = null; // allow a retry (e.g. after coming back online)
      reject(new Error('Mermaid could not be loaded'));
    };
    document.head.append(script);
  });
  return mermaidPromise;
};

const currentTheme = (): 'dark' | 'default' =>
  document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'default';

function useThemeKey(): 'dark' | 'default' {
  const [theme, setTheme] = useState(currentTheme);
  useEffect(() => {
    const observer = new MutationObserver(() => setTheme(currentTheme()));
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    return () => observer.disconnect();
  }, []);
  return theme;
}

function MermaidView({ node, updateAttributes, editor }: NodeViewProps) {
  const t = useT();
  const uid = useId().replace(/:/g, '');
  const source = typeof node.attrs['source'] === 'string' ? node.attrs['source'] : '';
  const [mode, setMode] = useState<'preview' | 'source'>(source === '' ? 'source' : 'preview');
  const [svg, setSvg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const theme = useThemeKey();
  const editable = editor.isEditable;

  useEffect(() => {
    if (source.trim() === '') {
      setSvg(null);
      setError(null);
      return undefined;
    }
    let cancelled = false;
    const timer = setTimeout(() => {
      void loadMermaid()
        .then(async (mermaid) => {
          mermaid.initialize({ startOnLoad: false, theme, securityLevel: 'strict' });
          const result = await mermaid.render(`dc-mermaid-${uid}-${Date.now()}`, source);
          if (!cancelled) {
            setSvg(result.svg);
            setError(null);
          }
        })
        .catch((e: unknown) => {
          if (!cancelled) {
            setSvg(null);
            setError(e instanceof Error ? e.message : String(e));
          }
        });
    }, 200);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [source, theme, uid]);

  const exportSvg = (): void => {
    if (svg) downloadBlob('diagram.svg', new Blob([svg], { type: 'image/svg+xml' }));
  };

  return (
    <NodeViewWrapper className="dc-mermaid">
      <div className="dc-mermaid-bar" contentEditable={false} role="toolbar" aria-label={t('ed.mermaid.toolbar')}>
        {editable ? (
          <button
            type="button"
            className="dc-btn"
            aria-pressed={mode === 'source'}
            onClick={() => setMode(mode === 'source' ? 'preview' : 'source')}
          >
            {mode === 'source' ? <Eye size={14} aria-hidden="true" /> : <Code2 size={14} aria-hidden="true" />}
            {mode === 'source' ? t('ed.mermaid.showPreview') : t('ed.mermaid.showSource')}
          </button>
        ) : null}
        <button type="button" className="dc-btn" disabled={!svg} onClick={exportSvg}>
          <Download size={14} aria-hidden="true" />
          {t('ed.mermaid.exportSvg')}
        </button>
      </div>
      {mode === 'source' && editable ? (
        <textarea
          className="dc-field dc-mermaid-source"
          dir="ltr"
          rows={Math.min(14, Math.max(4, source.split('\n').length + 1))}
          value={source}
          spellCheck={false}
          aria-label={t('ed.mermaid.source')}
          placeholder={t('ed.mermaid.placeholder')}
          contentEditable={false}
          onChange={(event) => updateAttributes({ source: event.target.value })}
        />
      ) : null}
      <div className="dc-mermaid-preview" contentEditable={false}>
        {error ? (
          <p role="alert" className="dc-error dc-mermaid-error" dir="ltr">
            {`${t('ed.mermaid.error')}: ${error}`}
          </p>
        ) : svg ? (
          <div
            role="img"
            aria-label={t('ed.mermaid.alt', { source: source.split('\n')[0] ?? '' })}
            dangerouslySetInnerHTML={{ __html: svg }}
          />
        ) : (
          <p className="dc-mermaid-empty">{source.trim() === '' ? t('ed.mermaid.empty') : t('app.loading')}</p>
        )}
      </div>
    </NodeViewWrapper>
  );
}

export const MermaidBlock = Node.create({
  name: 'mermaid',
  group: 'block',
  atom: true,
  selectable: true,
  draggable: true,
  addAttributes() {
    return {
      source: {
        default: '',
        parseHTML: (el: HTMLElement) => el.getAttribute('data-source') ?? '',
        renderHTML: (attrs: Record<string, unknown>) => ({ 'data-source': String(attrs['source'] ?? '') }),
      },
    };
  },
  parseHTML: () => [{ tag: 'div[data-type="mermaid"]' }],
  renderHTML: ({ HTMLAttributes }) => ['div', mergeAttributes(HTMLAttributes, { 'data-type': 'mermaid' })],
  renderText: ({ node }) => String(node.attrs['source'] ?? ''),
  addNodeView: () => ReactNodeViewRenderer(MermaidView),
});
