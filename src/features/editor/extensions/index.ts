import type { Extensions } from '@tiptap/core';
import Link from '@tiptap/extension-link';
import Placeholder from '@tiptap/extension-placeholder';
import Table from '@tiptap/extension-table';
import TableCell from '@tiptap/extension-table-cell';
import TableHeader from '@tiptap/extension-table-header';
import TableRow from '@tiptap/extension-table-row';
import TaskList from '@tiptap/extension-task-list';
import Underline from '@tiptap/extension-underline';
import StarterKit from '@tiptap/starter-kit';
import type { MessageKey } from '@/i18n';
import { getDirection, tEditor as t } from '../lang';
import { Bookmark } from './bookmark';
import { Callout } from './callout';
import { CodeBlock } from './codeBlock';
import { Column, Columns } from './columns';
import { DatabaseBlock } from './databaseBlock';
import { DateMention } from './dateMention';
import { FocusMode } from './focusMode';
import { MathBlock, MathInline } from './math';
import { MermaidBlock } from './mermaid';
import { TableOfContents } from './tableOfContents';
import { DirectionExtension } from './direction';
import { ImageBlock } from './image';
import { Keys, type KeyHooks } from './keys';
import { PageMention } from './pageMention';
import { PageSuggest } from './pageSuggest';
import { PersianSlash } from './persianSlash';
import { SlashCommand } from './slashCommand';
import { SmartPaste } from './smartPaste';
import { DaftarTaskItem } from './taskItem';
import { Toggle } from './toggle';
import { BlockTone, HighlightTone, TextTone } from './tones';
import { TrailingNode } from './trailingNode';

export interface BuildOptions {
  getPageId: () => string;
  hooks: KeyHooks;
  /** Writing mode: dim every block except the one being edited. Read on each update. */
  isDim?: () => boolean;
}

function placeholderKey(
  type: string,
  parentType: string,
  level: unknown,
  isFirstChild: boolean,
): MessageKey {
  if (type === 'heading') {
    return level === 1
      ? 'ed.block.heading1'
      : level === 2
        ? 'ed.block.heading2'
        : 'ed.block.heading3';
  }
  if (parentType === 'listItem' || parentType === 'bulletList') return 'ed.placeholder.list';
  if (parentType === 'taskItem') return 'ed.placeholder.todo';
  if (parentType === 'toggle' && isFirstChild) return 'ed.placeholder.toggle';
  if (parentType === 'blockquote') return 'ed.placeholder.quote';
  return 'ed.placeholder.empty';
}

/**
 * Order matters: ProseMirror gives *later* extensions' plugins precedence for key handling
 * (TipTap reverses the list), so the suggestion/keys/paste extensions come last and win over
 * StarterKit's Enter/Arrow bindings while a menu is open.
 */
export function buildExtensions(options: BuildOptions): Extensions {
  const { getPageId, hooks, isDim } = options;
  return [
    StarterKit.configure({
      codeBlock: false,
      heading: { levels: [1, 2, 3] },
      dropcursor: { color: 'var(--accent)', width: 2 },
    }),
    Underline,
    Link.configure({
      openOnClick: false,
      autolink: true,
      linkOnPaste: false, // SmartPaste owns paste
      HTMLAttributes: { rel: 'noopener noreferrer nofollow', target: '_blank' },
    }),
    HighlightTone,
    TextTone,
    BlockTone,
    TaskList,
    DaftarTaskItem.configure({ nested: true, getEmptyLabel: () => t('ed.placeholder.todo') }),
    Table.configure({ resizable: false, allowTableNodeSelection: true }),
    TableRow,
    TableHeader,
    TableCell,
    CodeBlock,
    Callout,
    Toggle,
    ImageBlock.configure({ getPageId }),
    Bookmark,
    Columns,
    Column,
    TableOfContents,
    MathInline,
    MathBlock,
    MermaidBlock,
    DateMention,
    FocusMode.configure({ isDim: isDim ?? (() => false) }),
    DatabaseBlock.configure({ getPageId }),
    PageMention,
    DirectionExtension.configure({ getFallback: getDirection }),
    TrailingNode,
    Placeholder.configure({
      showOnlyCurrent: true,
      includeChildren: true,
      placeholder: ({ node, pos, editor }) => {
        const $pos = editor.state.doc.resolve(pos);
        return t(
          placeholderKey(
            node.type.name,
            $pos.parent.type.name,
            node.attrs['level'],
            $pos.index() === 0,
          ),
        );
      },
    }),
    PersianSlash,
    SlashCommand,
    PageSuggest.configure({ getPageId }),
    SmartPaste.configure({ getPageId }),
    Keys.configure({ hooks }),
  ];
}
