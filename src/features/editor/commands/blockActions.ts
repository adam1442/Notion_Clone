import type { Editor } from '@tiptap/core';
import { nanoid } from 'nanoid';
import { todayIso } from '@/core/lib/calendar';
import { columnsContent } from '../extensions/columns';
import type { BlockId } from '../slash/catalog';

/**
 * Applies a catalogue block at the selection: converts the current text block ("turn into") or
 * inserts a new block. Shared by the slash menu, the block menu and the bubble toolbar.
 * `clearNodes` first lifts the block out of list/quote/callout wrappers so a conversion replaces
 * the structure instead of nesting inside it.
 */
export function runBlock(editor: Editor, id: BlockId): void {
  const chain = editor.chain().focus();
  switch (id) {
    case 'paragraph':
      chain.clearNodes().run();
      return;
    case 'heading1':
      chain.clearNodes().setHeading({ level: 1 }).run();
      return;
    case 'heading2':
      chain.clearNodes().setHeading({ level: 2 }).run();
      return;
    case 'heading3':
      chain.clearNodes().setHeading({ level: 3 }).run();
      return;
    case 'bulletList':
      chain.clearNodes().toggleBulletList().run();
      return;
    case 'orderedList':
      chain.clearNodes().toggleOrderedList().run();
      return;
    case 'taskList':
      chain.clearNodes().toggleTaskList().run();
      return;
    case 'toggle':
      chain.clearNodes().toggleToggle().run();
      return;
    case 'blockquote':
      chain.clearNodes().toggleBlockquote().run();
      return;
    case 'callout':
      chain.clearNodes().toggleCallout().run();
      return;
    case 'codeBlock':
      chain.clearNodes().setCodeBlock().run();
      return;
    case 'divider':
      chain.setHorizontalRule().run();
      return;
    case 'image':
      chain.pickImage().run();
      return;
    case 'bookmark':
      chain.insertContent({ type: 'bookmark' }).run();
      return;
    case 'table':
      chain.insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run();
      return;
    case 'database':
      chain.insertDatabase().run();
      return;
    case 'columns2':
      chain.insertContent(columnsContent(2)).run();
      return;
    case 'columns3':
      chain.insertContent(columnsContent(3)).run();
      return;
    case 'columns4':
      chain.insertContent(columnsContent(4)).run();
      return;
    case 'toc':
      chain.insertContent({ type: 'tableOfContents' }).run();
      return;
    case 'math':
      chain.insertContent({ type: 'mathBlock', attrs: { latex: '' } }).run();
      return;
    case 'mermaid':
      chain.insertContent({ type: 'mermaid', attrs: { source: 'graph TD\n  A[Start] --> B[Done]' } }).run();
      return;
    case 'date':
      chain
        .insertContent([
          { type: 'dateMention', attrs: { id: nanoid(8), date: todayIso(), time: '', remind: null } },
          { type: 'text', text: ' ' },
        ])
        .run();
      return;
    case 'pageLink':
      // Typing the trigger character opens the page picker through the normal suggestion flow.
      chain.insertContent('@').run();
      return;
  }
}

/** Which catalogue block describes the block at the selection (for the "Turn into" label). */
export function activeBlockId(editor: Editor): BlockId {
  if (editor.isActive('heading', { level: 1 })) return 'heading1';
  if (editor.isActive('heading', { level: 2 })) return 'heading2';
  if (editor.isActive('heading', { level: 3 })) return 'heading3';
  if (editor.isActive('taskList')) return 'taskList';
  if (editor.isActive('bulletList')) return 'bulletList';
  if (editor.isActive('orderedList')) return 'orderedList';
  if (editor.isActive('toggle')) return 'toggle';
  if (editor.isActive('callout')) return 'callout';
  if (editor.isActive('blockquote')) return 'blockquote';
  if (editor.isActive('codeBlock')) return 'codeBlock';
  return 'paragraph';
}
