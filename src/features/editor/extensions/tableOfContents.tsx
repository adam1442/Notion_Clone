import { mergeAttributes, Node, type Editor } from '@tiptap/core';
import { NodeViewWrapper, ReactNodeViewRenderer, type NodeViewProps } from '@tiptap/react';
import { useEffect, useState } from 'react';
import { nestHeadings, type FlatHeading, type TocEntry } from '@/core/editor/toc';
import { useT } from '@/i18n/useT';

function readHeadings(editor: Editor): FlatHeading[] {
  const out: FlatHeading[] = [];
  editor.state.doc.descendants((node, pos) => {
    if (node.type.name === 'heading') {
      out.push({ level: Number(node.attrs['level']) || 1, text: node.textContent, pos });
      return false;
    }
    // Headings inside columns, toggles and callouts count too, so we keep descending into containers.
    return true;
  });
  return out;
}

const prefersReducedMotion = (): boolean => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

function scrollToHeading(editor: Editor, pos: number): void {
  if (editor.state.doc.nodeAt(pos)?.type.name !== 'heading') return;
  const dom = editor.view.nodeDOM(pos);
  if (dom instanceof HTMLElement) {
    dom.scrollIntoView({ behavior: prefersReducedMotion() ? 'auto' : 'smooth', block: 'start' });
  }
  editor.chain().setTextSelection(pos + 1).run();
  editor.view.focus();
}

function TocList({ entries, editor, untitled }: { entries: TocEntry[]; editor: Editor; untitled: string }) {
  return (
    <ol className="dc-toc-list">
      {entries.map((entry) => (
        <li key={entry.pos}>
          <button type="button" className="dc-toc-link" dir="auto" onClick={() => scrollToHeading(editor, entry.pos)}>
            {entry.text.trim() || untitled}
          </button>
          {entry.children.length > 0 ? <TocList entries={entry.children} editor={editor} untitled={untitled} /> : null}
        </li>
      ))}
    </ol>
  );
}

/** Live table of contents: re-reads the headings 250 ms after the last change (never per keystroke). */
function TocView({ editor }: NodeViewProps) {
  const t = useT();
  const [entries, setEntries] = useState<TocEntry[]>(() => nestHeadings(readHeadings(editor)));
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const refresh = (): void => {
      clearTimeout(timer);
      timer = setTimeout(() => setEntries(nestHeadings(readHeadings(editor))), 250);
    };
    editor.on('update', refresh);
    return () => {
      editor.off('update', refresh);
      clearTimeout(timer);
    };
  }, [editor]);
  return (
    <NodeViewWrapper className="dc-toc" contentEditable={false}>
      <nav aria-label={t('ed.toc.label')}>
        <p className="dc-toc-title" aria-hidden="true">
          {t('ed.toc.title')}
        </p>
        {entries.length === 0 ? (
          <p className="dc-toc-empty">{t('ed.toc.empty')}</p>
        ) : (
          <TocList entries={entries} editor={editor} untitled={t('ed.toc.untitled')} />
        )}
      </nav>
    </NodeViewWrapper>
  );
}

export const TableOfContents = Node.create({
  name: 'tableOfContents',
  group: 'block',
  atom: true,
  selectable: true,
  draggable: true,
  parseHTML() {
    return [{ tag: 'div[data-type="tableOfContents"]' }];
  },
  renderHTML({ HTMLAttributes }) {
    return ['div', mergeAttributes(HTMLAttributes, { 'data-type': 'tableOfContents' })];
  },
  renderText() {
    return '';
  },
  addNodeView() {
    return ReactNodeViewRenderer(TocView);
  },
});
