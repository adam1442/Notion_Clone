import { useEditorState, type Editor } from '@tiptap/react';
import { ExternalLink, Pencil, Unlink } from 'lucide-react';
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { normalizeUrl } from '@/core/editor/url';
import { useT } from '@/i18n/useT';
import { Button } from '@/ui/Button';
import { IconButton } from '@/ui/IconButton';
import { place, selectionRect, useLiveRect, type Placement } from './floating';

interface Props {
  editor: Editor;
  /** Edit mode, opened from the toolbar button or Mod+Shift+L. */
  open: boolean;
  onOpen: () => void;
  onClose: () => void;
}

/**
 * Two states in one floating card:
 *  - edit (`open`): address field + Apply/Remove, focus moves into the field;
 *  - peek: when the caret rests inside an existing link, a small card shows the address with
 *    Open / Edit / Remove. It never steals focus from the text.
 */
export function LinkPopover({ editor, open, onOpen, onClose }: Props) {
  const t = useT();
  const rootRef = useRef<HTMLDivElement & HTMLFormElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const [draft, setDraft] = useState('');
  const [invalid, setInvalid] = useState(false);
  const [placement, setPlacement] = useState<Placement | null>(null);

  const s = useEditorState({
    editor,
    selector: ({ editor: e }) => ({
      href: (e.getAttributes('link')['href'] as string | undefined) ?? null,
      empty: e.state.selection.empty,
      focused: e.isFocused,
    }),
  });

  const peek = !open && s.href !== null && s.empty && s.focused;
  const visible = open || peek;
  const measure = useCallback(() => selectionRect(editor), [editor]);
  const anchor = useLiveRect(editor, visible, measure);

  useEffect(() => {
    if (!open) return;
    setDraft(editor.getAttributes('link')['href'] ?? '');
    setInvalid(false);
    // Wait for the field to mount before focusing it.
    const id = requestAnimationFrame(() => inputRef.current?.select());
    return () => cancelAnimationFrame(id);
  }, [open, editor]);

  useLayoutEffect(() => {
    const root = rootRef.current;
    if (!root || !anchor) return;
    const { width, height } = root.getBoundingClientRect();
    setPlacement(place(anchor, { width, height }, 'below', 'start-ltr'));
  }, [anchor, open]);

  // Escape closes edit mode from anywhere inside the card (a document listener keeps the
  // <form> itself free of key handlers).
  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent): void => {
      if (event.key !== 'Escape' || !rootRef.current?.contains(document.activeElement)) return;
      event.preventDefault();
      event.stopPropagation();
      onClose();
      editor.commands.focus();
    };
    document.addEventListener('keydown', onKey, true);
    return () => document.removeEventListener('keydown', onKey, true);
  }, [open, onClose, editor]);

  const apply = (): void => {
    const href = normalizeUrl(draft);
    if (!href) {
      setInvalid(true);
      return;
    }
    const chain = editor.chain().focus();
    if (editor.state.selection.empty && !editor.isActive('link')) {
      chain
        .insertContent({ type: 'text', text: href, marks: [{ type: 'link', attrs: { href } }] })
        .run();
    } else {
      chain.extendMarkRange('link').setLink({ href }).run();
    }
    onClose();
  };

  const remove = (): void => {
    editor.chain().focus().extendMarkRange('link').unsetLink().run();
    onClose();
  };

  if (!visible) return null;
  const style = placement
    ? { top: placement.top, left: placement.left }
    : { visibility: 'hidden' as const };

  if (peek && s.href) {
    return (
      <div
        ref={rootRef}
        className="dc-linkcard glass glass-strong glass-e2"
        style={style}
        role="group"
        aria-label={t('ed.mark.link')}
      >
        <a
          className="dc-linkcard-url"
          href={s.href}
          target="_blank"
          rel="noopener noreferrer"
          dir="ltr"
          aria-label={t('ed.link.open')}
        >
          <ExternalLink size={14} aria-hidden="true" />
          <span>{s.href}</span>
        </a>
        <IconButton
          label={t('ed.link.edit')}
          size="sm"
          onMouseDown={(e) => e.preventDefault()}
          onClick={onOpen}
        >
          <Pencil size={14} aria-hidden="true" />
        </IconButton>
        <IconButton
          label={t('ed.link.remove')}
          size="sm"
          onMouseDown={(e) => e.preventDefault()}
          onClick={remove}
        >
          <Unlink size={14} aria-hidden="true" />
        </IconButton>
      </div>
    );
  }

  return (
    <form
      ref={rootRef}
      className="dc-linkcard dc-linkcard-edit"
      style={style}
      aria-label={t('ed.link.label')}
      onSubmit={(event) => {
        event.preventDefault();
        apply();
      }}
    >
      <input
        ref={inputRef}
        className="dc-field"
        dir="ltr"
        inputMode="url"
        autoComplete="off"
        value={draft}
        aria-label={t('ed.link.url')}
        aria-invalid={invalid}
        aria-describedby={invalid ? 'dc-link-error' : undefined}
        placeholder="https://"
        onChange={(event) => {
          setDraft(event.target.value);
          setInvalid(false);
        }}
      />
      <Button type="submit" size="sm" variant="primary">
        {t('ed.link.apply')}
      </Button>
      {s.href ? (
        <IconButton label={t('ed.link.remove')} size="sm" onClick={remove}>
          <Unlink size={14} aria-hidden="true" />
        </IconButton>
      ) : null}
      {invalid ? (
        <span id="dc-link-error" role="alert" className="dc-error">
          {t('ed.link.invalid')}
        </span>
      ) : null}
    </form>
  );
}
