import { mergeAttributes, Node } from '@tiptap/core';
import { NodeViewWrapper, ReactNodeViewRenderer, type NodeViewProps } from '@tiptap/react';
import { ExternalLink, Globe, Pencil } from 'lucide-react';
import { useState } from 'react';
import { hostnameOf, normalizeUrl } from '@/core/editor/url';
import { useT } from '@/i18n/useT';

/**
 * Link card. The title and description are typed by the user and NEVER fetched: resolving a page's title,
 * image or description would need a network request to an arbitrary site, which (a) tells that site (and any
 * proxy) which links you keep, (b) cannot work offline, and (c) needs a CORS proxy we refuse to run in a
 * local-first app with no backend. Manual metadata keeps the card private, offline and deterministic.
 */
function BookmarkView({ node, updateAttributes, editor }: NodeViewProps) {
  const t = useT();
  const attr = (name: string): string => (typeof node.attrs[name] === 'string' ? (node.attrs[name] as string) : '');
  const url = attr('url');
  const [draft, setDraft] = useState('');
  const [invalid, setInvalid] = useState(false);
  const [editing, setEditing] = useState(false);
  const [title, setTitle] = useState(attr('title'));
  const [description, setDescription] = useState(attr('description'));

  if (url === '') {
    return (
      <NodeViewWrapper className="dc-bookmark dc-bookmark-empty">
        <form
          className="dc-bookmark-form"
          contentEditable={false}
          onSubmit={(event) => {
            event.preventDefault();
            const normalized = normalizeUrl(draft);
            if (!normalized) {
              setInvalid(true);
              return;
            }
            updateAttributes({ url: normalized, title: hostnameOf(normalized) });
            setTitle(hostnameOf(normalized));
            setEditing(true);
          }}
        >
          <Globe size={16} aria-hidden="true" />
          <input
            className="dc-field"
            type="url"
            dir="ltr"
            value={draft}
            placeholder={t('ed.bookmark.prompt')}
            aria-label={t('ed.bookmark.prompt')}
            aria-invalid={invalid}
            aria-describedby={invalid ? 'dc-bookmark-error' : undefined}
            onChange={(event) => {
              setDraft(event.target.value);
              setInvalid(false);
            }}
          />
          <button type="submit" className="dc-btn dc-btn-primary">
            {t('ed.bookmark.add')}
          </button>
          {invalid ? (
            <span id="dc-bookmark-error" role="alert" className="dc-error">
              {t('ed.link.invalid')}
            </span>
          ) : null}
        </form>
      </NodeViewWrapper>
    );
  }

  if (editing && editor.isEditable) {
    const save = (): void => {
      updateAttributes({ title: title.trim() || hostnameOf(url), description: description.trim() });
      setEditing(false);
      editor.commands.focus();
    };
    return (
      <NodeViewWrapper className="dc-bookmark">
        {/* Escape cancels from any field of the form: a keydown listener on the form is the standard pattern. */}
        {/* eslint-disable-next-line jsx-a11y/no-noninteractive-element-interactions */}
        <form
          className="dc-bookmark-edit"
          contentEditable={false}
          onSubmit={(event) => {
            event.preventDefault();
            save();
          }}
          onKeyDown={(event) => {
            if (event.key === 'Escape') {
              event.preventDefault();
              setEditing(false);
            }
          }}
        >
          <label className="dc-bookmark-label">
            <span>{t('ed.bookmark.title')}</span>
            <input className="dc-field" dir="auto" value={title} onChange={(e) => setTitle(e.target.value)} />
          </label>
          <label className="dc-bookmark-label">
            <span>{t('ed.bookmark.description')}</span>
            <textarea
              className="dc-field"
              dir="auto"
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />
          </label>
          <p className="dc-bookmark-note">{t('ed.bookmark.manualNote')}</p>
          <div className="dc-bookmark-actions">
            <button type="submit" className="dc-btn dc-btn-primary">
              {t('common.save')}
            </button>
            <button type="button" className="dc-btn" onClick={() => setEditing(false)}>
              {t('common.cancel')}
            </button>
          </div>
        </form>
      </NodeViewWrapper>
    );
  }

  const shownTitle = attr('title') || hostnameOf(url);
  const shownDescription = attr('description');
  return (
    <NodeViewWrapper className="dc-bookmark">
      <div className="dc-bookmark-row">
        <a className="dc-bookmark-card" href={url} target="_blank" rel="noopener noreferrer" contentEditable={false}>
          <Globe size={18} aria-hidden="true" className="dc-bookmark-icon" />
          <span className="dc-bookmark-text">
            <span className="dc-bookmark-title" dir="auto">
              {shownTitle}
            </span>
            {shownDescription ? (
              <span className="dc-bookmark-desc" dir="auto">
                {shownDescription}
              </span>
            ) : null}
            <span className="dc-bookmark-url" dir="ltr">
              {url}
            </span>
          </span>
          <ExternalLink size={14} aria-hidden="true" className="dc-bookmark-open" />
        </a>
        {editor.isEditable ? (
          <button
            type="button"
            className="dc-bookmark-editbtn"
            contentEditable={false}
            aria-label={t('ed.bookmark.edit', { title: shownTitle })}
            onClick={() => {
              setTitle(attr('title'));
              setDescription(attr('description'));
              setEditing(true);
            }}
          >
            <Pencil size={14} aria-hidden="true" />
          </button>
        ) : null}
      </div>
    </NodeViewWrapper>
  );
}

export const Bookmark = Node.create({
  name: 'bookmark',
  group: 'block',
  atom: true,
  selectable: true,

  addAttributes() {
    return {
      url: {
        default: '',
        parseHTML: (el: HTMLElement) => normalizeUrl(el.getAttribute('data-url') ?? '') ?? '',
        renderHTML: (attrs: Record<string, unknown>) => ({ 'data-url': String(attrs['url'] ?? '') }),
      },
      title: {
        default: '',
        parseHTML: (el: HTMLElement) => el.getAttribute('data-title') ?? '',
        renderHTML: (attrs: Record<string, unknown>) => ({ 'data-title': String(attrs['title'] ?? '') }),
      },
      description: {
        default: '',
        parseHTML: (el: HTMLElement) => el.getAttribute('data-description') ?? '',
        renderHTML: (attrs: Record<string, unknown>) => ({
          'data-description': String(attrs['description'] ?? ''),
        }),
      },
    };
  },

  parseHTML() {
    return [{ tag: 'div[data-type="bookmark"]' }];
  },

  renderHTML({ HTMLAttributes }) {
    return ['div', mergeAttributes(HTMLAttributes, { 'data-type': 'bookmark' })];
  },

  renderText({ node }) {
    return String(node.attrs['url'] ?? '');
  },

  addNodeView() {
    return ReactNodeViewRenderer(BookmarkView);
  },
});
