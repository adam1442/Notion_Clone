import { fuzzyFilter } from '@/core/lib/fuzzy';
import type { FeatureFlags, FeatureKey } from '@/core/lib/features';
import type { Language } from '@/core/model/types';
import { translate, type MessageKey } from '@/i18n';

/**
 * Pure specification of every block the user can insert or "turn into". No React and no
 * TipTap here: the slash menu, the block menu and the shortcuts dialog all read this list,
 * and the unit tests exercise the search without a DOM.
 */
export type BlockId =
  | 'paragraph'
  | 'heading1'
  | 'heading2'
  | 'heading3'
  | 'bulletList'
  | 'orderedList'
  | 'taskList'
  | 'toggle'
  | 'blockquote'
  | 'callout'
  | 'codeBlock'
  | 'divider'
  | 'image'
  | 'bookmark'
  | 'table'
  | 'database'
  | 'pageLink'
  | 'columns2'
  | 'columns3'
  | 'columns4'
  | 'toc'
  | 'math'
  | 'mermaid'
  | 'date';

export type BlockGroup = 'basic' | 'lists' | 'media' | 'advanced';

export interface BlockSpec {
  id: BlockId;
  group: BlockGroup;
  label: MessageKey;
  description: MessageKey;
  /** English (and a few colloquial Persian) search terms; labels in both languages also match. */
  aliases: readonly string[];
  /** Can an existing text block be converted into this one? */
  turnInto: boolean;
  /** Hidden from menus while this feature is switched off (existing content still renders). */
  feature?: FeatureKey;
}

export const BLOCKS: readonly BlockSpec[] = [
  {
    id: 'paragraph',
    group: 'basic',
    label: 'ed.block.paragraph',
    description: 'ed.block.paragraph.desc',
    aliases: ['text', 'paragraph', 'plain', 'p', 'پاراگراف'],
    turnInto: true,
  },
  {
    id: 'heading1',
    group: 'basic',
    label: 'ed.block.heading1',
    description: 'ed.block.heading1.desc',
    aliases: ['h1', 'heading', 'title', 'header', '#', 'تیتر', 'سرتیتر'],
    turnInto: true,
  },
  {
    id: 'heading2',
    group: 'basic',
    label: 'ed.block.heading2',
    description: 'ed.block.heading2.desc',
    aliases: ['h2', 'heading', 'subheading', '##', 'تیتر'],
    turnInto: true,
  },
  {
    id: 'heading3',
    group: 'basic',
    label: 'ed.block.heading3',
    description: 'ed.block.heading3.desc',
    aliases: ['h3', 'heading', 'subheading', '###', 'تیتر'],
    turnInto: true,
  },
  {
    id: 'bulletList',
    group: 'lists',
    label: 'ed.block.bulletList',
    description: 'ed.block.bulletList.desc',
    aliases: ['ul', 'bullet', 'bulleted', 'list', 'unordered', '-', 'لیست'],
    turnInto: true,
  },
  {
    id: 'orderedList',
    group: 'lists',
    label: 'ed.block.orderedList',
    description: 'ed.block.orderedList.desc',
    aliases: ['ol', 'number', 'numbered', 'ordered', 'list', '1.', 'لیست'],
    turnInto: true,
  },
  {
    id: 'taskList',
    group: 'lists',
    label: 'ed.block.taskList',
    description: 'ed.block.taskList.desc',
    aliases: ['todo', 'to-do', 'task', 'checkbox', 'check', 'checklist', '[]', 'تسک', 'چک‌لیست'],
    turnInto: true,
  },
  {
    id: 'toggle',
    group: 'lists',
    label: 'ed.block.toggle',
    description: 'ed.block.toggle.desc',
    aliases: ['toggle', 'collapse', 'collapsible', 'details', 'accordion', 'dropdown'],
    turnInto: true,
  },
  {
    id: 'blockquote',
    group: 'basic',
    label: 'ed.block.blockquote',
    description: 'ed.block.blockquote.desc',
    aliases: ['quote', 'blockquote', 'citation', '>'],
    turnInto: true,
  },
  {
    id: 'callout',
    group: 'basic',
    label: 'ed.block.callout',
    description: 'ed.block.callout.desc',
    aliases: ['callout', 'note', 'info', 'alert', 'tip', 'warning', 'نکته', 'هشدار'],
    turnInto: true,
  },
  {
    id: 'codeBlock',
    group: 'advanced',
    label: 'ed.block.codeBlock',
    description: 'ed.block.codeBlock.desc',
    aliases: ['code', 'snippet', 'pre', 'programming', '```', 'کدنویسی'],
    turnInto: true,
  },
  {
    id: 'divider',
    group: 'basic',
    label: 'ed.block.divider',
    description: 'ed.block.divider.desc',
    aliases: ['hr', 'divider', 'line', 'separator', 'rule', '---', 'خط'],
    turnInto: false,
  },
  {
    id: 'image',
    group: 'media',
    label: 'ed.block.image',
    description: 'ed.block.image.desc',
    aliases: ['image', 'img', 'picture', 'photo', 'upload', 'عکس'],
    turnInto: false,
  },
  {
    id: 'bookmark',
    group: 'media',
    label: 'ed.block.bookmark',
    description: 'ed.block.bookmark.desc',
    aliases: ['bookmark', 'link', 'url', 'embed', 'card'],
    turnInto: false,
  },
  {
    id: 'table',
    group: 'advanced',
    label: 'ed.block.table',
    description: 'ed.block.table.desc',
    aliases: ['table', 'grid', 'rows', 'columns'],
    turnInto: false,
  },
  {
    id: 'database',
    group: 'advanced',
    label: 'ed.block.database',
    description: 'ed.block.database.desc',
    aliases: ['database', 'db', 'table database', 'data', 'sheet', 'دیتابیس', 'پایگاه داده', 'جدول'],
    turnInto: false,
  },
  {
    id: 'pageLink',
    group: 'advanced',
    label: 'ed.block.pageLink',
    description: 'ed.block.pageLink.desc',
    aliases: ['page', 'mention', 'link', '@', 'backlink', 'reference'],
    turnInto: false,
  },
  {
    id: 'columns2',
    group: 'advanced',
    label: 'ed.block.columns2',
    description: 'ed.block.columns2.desc',
    aliases: ['columns', 'column', '2 columns', 'two columns', 'layout', 'ستون', 'دو ستون'],
    turnInto: false,
  },
  {
    id: 'columns3',
    group: 'advanced',
    label: 'ed.block.columns3',
    description: 'ed.block.columns3.desc',
    aliases: ['columns', '3 columns', 'three columns', 'layout', 'ستون', 'سه ستون'],
    turnInto: false,
  },
  {
    id: 'columns4',
    group: 'advanced',
    label: 'ed.block.columns4',
    description: 'ed.block.columns4.desc',
    aliases: ['columns', '4 columns', 'four columns', 'layout', 'ستون', 'چهار ستون'],
    turnInto: false,
  },
  {
    id: 'toc',
    group: 'advanced',
    label: 'ed.block.toc',
    description: 'ed.block.toc.desc',
    aliases: ['toc', 'table of contents', 'contents', 'outline', 'فهرست', 'فهرست مطالب'],
    turnInto: false,
  },
  {
    id: 'math',
    group: 'advanced',
    label: 'ed.block.math',
    description: 'ed.block.math.desc',
    aliases: ['math', 'formula', 'equation', 'latex', 'tex', 'katex', '$$', 'فرمول', 'ریاضی'],
    turnInto: false,
    feature: 'math',
  },
  {
    id: 'mermaid',
    group: 'advanced',
    label: 'ed.block.mermaid',
    description: 'ed.block.mermaid.desc',
    aliases: ['diagram', 'mermaid', 'flowchart', 'chart', 'graph', 'نمودار'],
    turnInto: false,
    feature: 'diagrams',
  },
  {
    id: 'date',
    group: 'basic',
    label: 'ed.block.date',
    description: 'ed.block.date.desc',
    aliases: ['date', 'today', 'reminder', 'تاریخ', 'امروز', 'یادآور'],
    turnInto: false,
  },
];

export const GROUP_ORDER: readonly BlockGroup[] = ['basic', 'lists', 'media', 'advanced'];

export const GROUP_LABEL: Readonly<Record<BlockGroup, MessageKey>> = {
  basic: 'ed.group.basic',
  lists: 'ed.group.lists',
  media: 'ed.group.media',
  advanced: 'ed.group.advanced',
};

export function blockSpec(id: BlockId): BlockSpec {
  const spec = BLOCKS.find((b) => b.id === id);
  if (!spec) throw new Error(`Unknown block ${id}`);
  return spec;
}

/**
 * Fuzzy search over block names in the active language, the other language, English aliases and
 * (weakly) descriptions. Typing "عنوان" or "h1" both find Heading 1 in either UI language.
 */
export function searchBlocks(query: string, language: Language, flags?: FeatureFlags): BlockSpec[] {
  const other: Language = language === 'fa' ? 'en' : 'fa';
  const available = BLOCKS.filter((b) => !b.feature || flags?.[b.feature] !== false);
  return fuzzyFilter(available, query, (block) => [
    { text: translate(language, block.label), weight: 3 },
    { text: translate(other, block.label), weight: 2 },
    ...block.aliases.map((text) => ({ text, weight: 2.5 })),
    { text: translate(language, block.description), weight: 0.5 },
  ]);
}

/** Groups results in display order, preserving the relevance order inside each group. */
export function groupBlocks(
  blocks: readonly BlockSpec[],
): Array<{ group: BlockGroup; items: BlockSpec[] }> {
  return GROUP_ORDER.map((group) => ({
    group,
    items: blocks.filter((b) => b.group === group),
  })).filter((entry) => entry.items.length > 0);
}
