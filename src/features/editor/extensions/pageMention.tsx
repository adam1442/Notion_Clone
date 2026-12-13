import { mergeAttributes, Node } from '@tiptap/core';
import { NodeViewWrapper, ReactNodeViewRenderer, type NodeViewProps } from '@tiptap/react';
import { FileText } from 'lucide-react';
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { isDocNode } from '@/core/editor/docTypes';
import { textOf } from '@/core/versions/diff';
import { useNavigate } from 'react-router-dom';
import { useT } from '@/i18n/useT';
import { useWorkspaceStore } from '@/store/workspaceStore';

/**
 * Inline page mention. The node stores only the target id (plus a `label` snapshot for plain-text
 * and export); the *rendered* title comes live from the workspace store, so renaming the target
 * page updates every mention immediately without touching this document.
 */
function MentionView({ node, selected }: NodeViewProps) {
  const t = useT();
  const navigate = useNavigate();
  const pageId = typeof node.attrs['pageId'] === 'string' ? node.attrs['pageId'] : '';
  const page = useWorkspaceStore((s) => s.pages[pageId]);
  const label = typeof node.attrs['label'] === 'string' ? node.attrs['label'] : '';
  const missing = !page;
  // Hover preview: delayed (so passing the pointer over a mention never flashes a card) and reachable from the
  // keyboard through focus, which is the keyboard equivalent of hover. Escape dismisses it.
  const previewId = useId();
  const [preview, setPreview] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const arm = (delay: number): void => {
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setPreview(true), delay);
  };
  const disarm = (): void => {
    clearTimeout(timer.current);
    setPreview(false);
  };
  useEffect(() => () => clearTimeout(timer.current), []);
  const excerpt = useMemo(
    () =>
      preview && page && isDocNode(page.content)
        ? textOf(page.content).replace(/\s+/g, ' ').trim().slice(0, 220)
        : '',
    [preview, page],
  );
  const title = page
    ? page.title.trim()
      ? page.title
      : t('page.untitled')
    : label || t('ed.mention.deleted');

  return (
    <NodeViewWrapper as="span" className="dc-mention-wrap" onMouseEnter={() => arm(500)} onMouseLeave={disarm}>
      <a
        className="dc-mention"
        href={`#/p/${pageId}`}
        contentEditable={false}
        data-missing={missing ? 'true' : undefined}
        data-selected={selected ? 'true' : undefined}
        aria-describedby={preview && page ? previewId : undefined}
        onFocus={() => arm(300)}
        onBlur={disarm}
        onKeyDown={(event) => {
          if (event.key === 'Escape') disarm();
        }}
        onClick={(event) => {
          event.preventDefault();
          disarm();
          if (!missing) navigate(`/p/${pageId}`);
        }}
      >
        <span aria-hidden="true" className="dc-mention-icon">
          {page?.icon ?? <FileText size={14} />}
        </span>
        <span className="dc-mention-title" dir="auto">
          {missing ? t('ed.mention.deleted') : title}
        </span>
      </a>
      {preview && page ? (
        <span id={previewId} role="tooltip" className="dc-mention-preview" contentEditable={false}>
          <p className="dc-mention-preview-title" dir="auto">
            {page.icon ? `${page.icon} ` : ''}
            {title}
          </p>
          <p className="dc-mention-preview-body" dir="auto">
            {excerpt || t('ed.mention.preview.empty')}
          </p>
        </span>
      ) : null}
    </NodeViewWrapper>
  );
}

export const PageMention = Node.create({
  name: 'pageMention',
  group: 'inline',
  inline: true,
  atom: true,
  selectable: true,

  addAttributes() {
    return {
      pageId: {
        default: '',
        parseHTML: (el: HTMLElement) => el.getAttribute('data-page-id') ?? '',
        renderHTML: (attrs: Record<string, unknown>) => ({
          'data-page-id': String(attrs['pageId'] ?? ''),
        }),
      },
      label: {
        default: '',
        parseHTML: (el: HTMLElement) => el.getAttribute('data-label') ?? el.textContent ?? '',
        renderHTML: (attrs: Record<string, unknown>) => ({
          'data-label': String(attrs['label'] ?? ''),
        }),
      },
    };
  },

  parseHTML() {
    return [{ tag: 'span[data-type="pageMention"]' }];
  },

  renderHTML({ node, HTMLAttributes }) {
    return [
      'span',
      mergeAttributes(HTMLAttributes, { 'data-type': 'pageMention' }),
      String(node.attrs['label'] ?? ''),
    ];
  },

  renderText({ node }) {
    return String(node.attrs['label'] ?? '');
  },

  addNodeView() {
    return ReactNodeViewRenderer(MentionView);
  },
});
