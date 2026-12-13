import { sanitizePastedHtml } from '@/features/io/sanitizeHtml';
import { EditorContent, useEditor, type Editor as TipTapEditor } from '@tiptap/react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { isDocNode, type DocNode } from '@/core/editor/docTypes';
import type { Page } from '@/core/model/types';
import { useSettingsStore } from '@/store/settingsStore';
import { useUiStore } from '@/store/uiStore';
import { useWorkspaceStore } from '@/store/workspaceStore';
import { WordGoal } from './components/WordGoal';
import { registerLiveEditor } from './liveEditors';
import { useFeature } from '@/store/featuresStore';
import { useWritingStore } from '@/store/writingStore';
import { BlockHandle, type BlockHandleApi } from './components/BlockHandle';
import { BubbleToolbar, type BubbleHandle } from './components/BubbleToolbar';
import { LinkPopover } from './components/LinkPopover';
import { TableToolbar } from './components/TableToolbar';
import { buildExtensions } from './extensions';
import type { KeyHooks } from './extensions/keys';
import './editor.css';
import './blocks.css';
import './tones.css';

/** What the page header needs from the editor: move focus into the body. */
export interface EditorControl {
  focus: (position: 'start' | 'end') => void;
}

export interface EditorProps {
  page: Page;
  /** id of the element naming the editor (the page title) for `aria-labelledby`. */
  labelledBy: string;
  controlRef: { current: EditorControl | null };
}

/** Beyond this many top-level blocks, off-screen blocks skip layout/paint (content-visibility). */
const LARGE_DOC_BLOCKS = 300;

function markLarge(editor: TipTapEditor): void {
  editor.view.dom.classList.toggle('dc-large', editor.state.doc.childCount > LARGE_DOC_BLOCKS);
}

const EMPTY_DOC: DocNode = { type: 'doc', content: [{ type: 'paragraph' }] };

/** Stored content may be null (new page) or, defensively, not a TipTap doc at all. */
function initialContent(content: unknown): DocNode {
  return isDocNode(content) && content.type === 'doc' && (content.content?.length ?? 0) > 0
    ? content
    : EMPTY_DOC;
}

/**
 * The block editor for one page (remounted per page: `PageView` keys it by page id).
 *
 * Why TipTap/ProseMirror: IME composition (Persian/Arabic input methods), selection mapping,
 * undo history, clipboard serialisation and collaborative-grade transactions are the hard,
 * bug-prone parts of rich text. ProseMirror has years of browser quirks fixed; we add blocks
 * and UI on top instead of writing a contenteditable engine.
 *
 * Saving: the editor owns the live document. Each update only *schedules* a write; the store
 * calls `editor.getJSON()` once, 400 ms after the last edit (never per keystroke), and flushes
 * on blur, unmount and `pagehide`.
 */
export default function Editor({ page, labelledBy, controlRef }: EditorProps) {
  const digits = useSettingsStore((s) => s.digits);
  const containerRef = useRef<HTMLDivElement>(null);
  const bubbleRef = useRef<BubbleHandle>(null);
  const handleRef = useRef<BlockHandleApi>(null);
  const [linkOpen, setLinkOpen] = useState(false);

  const hooks = useMemo<KeyHooks>(
    () => ({
      openBlockMenu: () => handleRef.current?.openMenu(),
      focusToolbar: () => bubbleRef.current?.focus(),
      openLink: () => setLinkOpen(true),
      openShortcuts: () => useUiStore.getState().setShortcutsOpen(true),
    }),
    [],
  );
  const pageId = page.id;
  const writingOn = useFeature('writing');
  const typewriter = useWritingStore((s) => s.typewriter) && writingOn;
  const dim = useWritingStore((s) => s.dim) && writingOn;
  const goalOn = useWritingStore((s) => s.goalOn) && writingOn;
  const goal = useWritingStore((s) => s.goal);
  const dimRef = useRef(dim);
  dimRef.current = dim;
  const extensions = useMemo(
    () => buildExtensions({ getPageId: () => pageId, hooks, isDim: () => dimRef.current }),
    [pageId, hooks],
  );

  const editor = useEditor(
    {
      extensions,
      content: initialContent(page.content),
      editable: page.archivedAt === null && page.locked !== true,
      editorProps: {
        // DOMPurify (docs/SECURITY.md): pasted HTML never reaches ProseMirror with scripts or handlers.
        transformPastedHTML: sanitizePastedHtml,
        attributes: {
          role: 'textbox',
          'aria-multiline': 'true',
          'aria-labelledby': labelledBy,
          class: 'dc-prose',
          spellcheck: 'true',
        },
      },
      onCreate: ({ editor: e }) => markLarge(e),
      onUpdate: ({ editor: e }) => {
        markLarge(e);
        useWorkspaceStore.getState().setContent(pageId, () => e.getJSON());
      },
      onBlur: () => {
        void useWorkspaceStore.getState().flushContent();
      },
      onDestroy: () => {
        void useWorkspaceStore.getState().flushContent();
      },
    },
    [pageId],
  );

  const archived = page.archivedAt !== null;
  const locked = page.locked === true;
  useEffect(() => {
    editor?.setEditable(!archived && !locked);
  }, [editor, archived, locked]);

  // Version restore, My Day and Quick Capture edit a page through its mounted editor (see liveEditors.ts).
  useEffect(() => (editor ? registerLiveEditor(pageId, editor) : undefined), [editor, pageId]);

  // Dim mode: the decoration plugin reads `dimRef`; a no-op transaction makes it re-evaluate on toggle.
  useEffect(() => {
    if (editor && !editor.isDestroyed) editor.view.dispatch(editor.state.tr);
  }, [editor, dim]);

  // Typewriter scrolling: keep the caret line near the vertical centre of its scroll pane. The scroll is
  // an instant offset adjustment (never animated), so it is inherently reduced-motion safe.
  useEffect(() => {
    if (!editor || !typewriter) return undefined;
    const centre = (): void => {
      if (!editor.isFocused || !editor.state.selection.empty) return;
      const pane = containerRef.current?.closest<HTMLElement>('[data-scroll-pane]');
      if (!pane) return;
      const caret = editor.view.coordsAtPos(editor.state.selection.head);
      const rect = pane.getBoundingClientRect();
      const delta = caret.top - (rect.top + rect.height * 0.45);
      if (Math.abs(delta) > 24) pane.scrollTop += delta;
    };
    editor.on('selectionUpdate', centre);
    editor.on('update', centre);
    return () => {
      editor.off('selectionUpdate', centre);
      editor.off('update', centre);
    };
  }, [editor, typewriter]);

  useEffect(() => {
    if (!editor) return;
    controlRef.current = { focus: (position) => editor.commands.focus(position) };
    return () => {
      controlRef.current = null;
    };
  }, [editor, controlRef]);

  if (!editor) return null;
  return (
    <div
      className="dc-editor"
      data-digits={digits}
      data-dim={dim || undefined}
      data-typewriter={typewriter || undefined}
      ref={containerRef}
    >
      <EditorContent editor={editor} className="dc-editor-content" />
      <BlockHandle ref={handleRef} editor={editor} containerRef={containerRef} />
      <BubbleToolbar ref={bubbleRef} editor={editor} onLink={() => setLinkOpen(true)} />
      <LinkPopover
        editor={editor}
        open={linkOpen}
        onOpen={() => setLinkOpen(true)}
        onClose={() => setLinkOpen(false)}
      />
      <TableToolbar editor={editor} />
      <TailClickTarget editor={editor} />
      {goalOn ? <WordGoal editor={editor} goal={goal} /> : null}
    </div>
  );
}

/** Clicking the empty space below the last block puts the caret at the end, as in Notion. */
function TailClickTarget({ editor }: { editor: TipTapEditor }) {
  return (
    // Pointer-only convenience: keyboard users reach the end with Ctrl+End, so it is not a control.
    // eslint-disable-next-line jsx-a11y/no-static-element-interactions
    <div
      className="dc-tail"
      onMouseDown={(event) => {
        event.preventDefault();
        editor.commands.focus('end');
      }}
    />
  );
}
