import type KatexDefault from 'katex';
import { InputRule, mergeAttributes, Node } from '@tiptap/core';
import { NodeViewWrapper, ReactNodeViewRenderer, type NodeViewProps } from '@tiptap/react';
import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { useT } from '@/i18n/useT';
import { useFeaturesStore } from '@/store/featuresStore';

/**
 * Math with KaTeX, lazy-loaded the first time a formula is rendered (the library never reaches the initial
 * bundle). Output is MathML (`output: 'mathml'`): no web fonts or CSS to ship offline, the browser's native
 * math layout, and assistive technology can read it. The node view also sets `role="math"` with an
 * `aria-label` holding the TeX source, per the brief. `trust` stays false, so \href and friends are inert.
 * Direction: formulas are always LTR and isolated (`dir="ltr"`, `unicode-bidi: isolate` in editor.css),
 * so a formula inside Persian text neither reorders nor gets reordered by the surrounding runs.
 */
type KatexModule = typeof KatexDefault;
let katexPromise: Promise<KatexModule> | null = null;
const loadKatex = (): Promise<KatexModule> => (katexPromise ??= import('katex').then((m) => m.default));

function useRenderedMath(latex: string, display: boolean): { html: string | null; error: string | null } {
  const [state, setState] = useState<{ html: string | null; error: string | null }>({ html: null, error: null });
  useEffect(() => {
    let cancelled = false;
    if (latex.trim() === '') {
      setState({ html: null, error: null });
      return undefined;
    }
    void loadKatex()
      .then((katex) => {
        if (cancelled) return;
        try {
          setState({
            html: katex.renderToString(latex, { displayMode: display, output: 'mathml', throwOnError: true, trust: false }),
            error: null,
          });
        } catch (error) {
          setState({ html: null, error: error instanceof Error ? error.message : String(error) });
        }
      })
      .catch(() => {
        if (!cancelled) setState({ html: null, error: 'KaTeX failed to load' });
      });
    return () => {
      cancelled = true;
    };
  }, [latex, display]);
  return state;
}

function MathView({ node, updateAttributes, deleteNode, editor, selected, extension }: NodeViewProps) {
  const t = useT();
  const display = extension.name === 'mathBlock';
  const latex = typeof node.attrs['latex'] === 'string' ? node.attrs['latex'] : '';
  const [editing, setEditing] = useState(latex === '');
  const [draft, setDraft] = useState(latex);
  const fieldRef = useRef<HTMLTextAreaElement & HTMLInputElement>(null);
  const { html, error } = useRenderedMath(editing ? draft : latex, display);
  const editable = editor.isEditable;

  useEffect(() => {
    if (editing) fieldRef.current?.focus();
  }, [editing]);

  const close = (save: boolean): void => {
    setEditing(false);
    if (save) {
      if (draft.trim() === '') deleteNode();
      else updateAttributes({ latex: draft });
    } else if (latex === '') deleteNode();
    else setDraft(latex);
    editor.commands.focus();
  };

  const onKeyDown = (event: KeyboardEvent): void => {
    if (event.key === 'Escape') {
      event.preventDefault();
      close(false);
    } else if (event.key === 'Enter' && (!display || event.ctrlKey || event.metaKey)) {
      event.preventDefault();
      close(true);
    }
  };

  const source = editing ? draft : latex;
  const rendered = (
    <span
      className="dc-math-render"
      role="math"
      aria-label={`${t('ed.math.label')}: ${source}`}
      data-error={error ? 'true' : undefined}
    >
      {html ? (
        <span dangerouslySetInnerHTML={{ __html: html }} />
      ) : (
        <code dir="ltr">{source === '' ? t('ed.math.empty') : source}</code>
      )}
    </span>
  );
  const Tag = display ? 'div' : 'span';
  return (
    <NodeViewWrapper
      as={Tag}
      className={display ? 'dc-math dc-math-block' : 'dc-math dc-math-inline'}
      data-selected={selected ? 'true' : undefined}
      dir="ltr"
    >
      {editing ? (
        <span className="dc-math-edit" contentEditable={false}>
          {display ? (
            <textarea
              ref={fieldRef}
              className="dc-field dc-math-field"
              dir="ltr"
              rows={3}
              value={draft}
              aria-label={t('ed.math.source')}
              placeholder={t('ed.math.placeholder')}
              onChange={(event) => setDraft(event.target.value)}
              onKeyDown={onKeyDown}
              onBlur={() => close(true)}
            />
          ) : (
            <input
              ref={fieldRef}
              className="dc-field dc-math-field"
              dir="ltr"
              value={draft}
              aria-label={t('ed.math.source')}
              placeholder={t('ed.math.placeholder')}
              onChange={(event) => setDraft(event.target.value)}
              onKeyDown={onKeyDown}
              onBlur={() => close(true)}
            />
          )}
          {error ? (
            <span role="alert" className="dc-error dc-math-error" dir="ltr">
              {error}
            </span>
          ) : null}
        </span>
      ) : null}
      {editable && !editing ? (
        <button
          type="button"
          className="dc-math-button"
          contentEditable={false}
          aria-label={t('ed.math.edit', { source: latex })}
          onClick={() => {
            setDraft(latex);
            setEditing(true);
          }}
        >
          {rendered}
        </button>
      ) : editing ? (
        <span className="dc-math-preview" contentEditable={false}>
          {rendered}
        </span>
      ) : (
        <span contentEditable={false}>{rendered}</span>
      )}
    </NodeViewWrapper>
  );
}

const latexAttr = {
  latex: {
    default: '',
    parseHTML: (el: HTMLElement) => el.getAttribute('data-latex') ?? '',
    renderHTML: (attrs: Record<string, unknown>) => ({ 'data-latex': String(attrs['latex'] ?? '') }),
  },
};

const mathOn = (): boolean => useFeaturesStore.getState().flags.math;

export const MathInline = Node.create({
  name: 'mathInline',
  group: 'inline',
  inline: true,
  atom: true,
  selectable: true,
  addAttributes: () => latexAttr,
  parseHTML: () => [{ tag: 'span[data-type="mathInline"]' }],
  renderHTML: ({ node, HTMLAttributes }) => [
    'span',
    mergeAttributes(HTMLAttributes, { 'data-type': 'mathInline' }),
    `$${String(node.attrs['latex'] ?? '')}$`,
  ],
  renderText: ({ node }) => `$${String(node.attrs['latex'] ?? '')}$`,
  addNodeView: () => ReactNodeViewRenderer(MathView),
  addInputRules() {
    const type = this.type;
    return [
      new InputRule({
        // "$x^2$" - no space just inside the dollars, so prices like "$5 and $6" are left alone.
        find: /(^|[\s(])\$(?!\s)([^$\n]*[^$\s\n])\$$/,
        handler: ({ state, range, match }) => {
          const latex = match[2] ?? '';
          if (!mathOn() || /^[\d.,]+$/.test(latex)) return null;
          const start = range.from + (match[1]?.length ?? 0);
          state.tr.replaceWith(start, range.to, type.create({ latex }));
          return undefined;
        },
      }),
    ];
  },
});

export const MathBlock = Node.create({
  name: 'mathBlock',
  group: 'block',
  atom: true,
  selectable: true,
  draggable: true,
  addAttributes: () => latexAttr,
  parseHTML: () => [{ tag: 'div[data-type="mathBlock"]' }],
  renderHTML: ({ node, HTMLAttributes }) => [
    'div',
    mergeAttributes(HTMLAttributes, { 'data-type': 'mathBlock' }),
    `$$${String(node.attrs['latex'] ?? '')}$$`,
  ],
  renderText: ({ node }) => `$$${String(node.attrs['latex'] ?? '')}$$`,
  addNodeView: () => ReactNodeViewRenderer(MathView),
  addInputRules() {
    const type = this.type;
    return [
      new InputRule({
        find: /^\$\$\s$/,
        handler: ({ state, range }) => {
          if (!mathOn()) return null;
          const $from = state.doc.resolve(range.from);
          state.tr.replaceWith($from.before(), $from.after(), type.create({ latex: '' }));
          return undefined;
        },
      }),
    ];
  },
});
