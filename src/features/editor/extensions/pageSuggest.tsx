import { Extension } from '@tiptap/core';
import { PluginKey } from '@tiptap/pm/state';
import Suggestion from '@tiptap/suggestion';
import { CalendarDays, FileText } from 'lucide-react';
import { nanoid } from 'nanoid';
import { DATE_KEYWORDS, parseDateInput, resolveKeyword } from '@/core/dates/mention';
import { formatIsoDate } from '@/core/lib/date';
import { searchPages } from '@/core/lib/pageSearch';
import type { ID, Page } from '@/core/model/types';
import type { MessageKey } from '@/i18n';
import { useSettingsStore } from '@/store/settingsStore';
import { useWorkspaceStore } from '@/store/workspaceStore';
import { tEditor as t } from '../lang';
import { createSuggestionRender, Dismissal } from '../components/suggestionRender';

export interface PageSuggestOptions {
  getPageId: () => ID;
}

type Item =
  | { id: string; kind: 'page'; page: Page }
  | { id: string; kind: 'date'; iso: string; label: MessageKey | null };

/**
 * Date entries for `@today`, `@tomorrow`, `@date`, `@+3d`, `@2025-03-01`, `@فردا` ... shown above pages.
 * With an empty query only Today/Tomorrow are offered so the page list stays the main content.
 */
function dateItems(query: string): Item[] {
  const q = query.trim().toLowerCase();
  const now = new Date();
  const out: Item[] = [];
  for (const k of DATE_KEYWORDS) {
    const key = `ed.date.${k.id}` as MessageKey;
    const match =
      q === ''
        ? k.id === 'today' || k.id === 'tomorrow'
        : k.aliases.some((a) => a.startsWith(q)) || t(key).toLowerCase().startsWith(q);
    if (match) out.push({ id: `date-${k.id}`, kind: 'date', iso: resolveKeyword(k.id, now), label: key });
  }
  const parsed = q === '' ? null : parseDateInput(q, now);
  if (parsed && !out.some((o) => o.kind === 'date' && o.iso === parsed)) {
    out.push({ id: `date-${parsed}`, kind: 'date', iso: parsed, label: null });
  }
  if (q !== '' && 'date'.startsWith(q) && out.length === 0) {
    out.push({ id: 'date-pick', kind: 'date', iso: resolveKeyword('today', now), label: 'ed.date.pick' });
  }
  return out;
}

/** `@` opens a picker of dates and pages, `[[` of pages only; both insert an inline atom node. */
export const PageSuggest = Extension.create<PageSuggestOptions>({
  name: 'pageSuggest',

  addOptions() {
    return { getPageId: () => '' };
  },

  addProseMirrorPlugins() {
    const { getPageId } = this.options;
    const make = (char: string, key: string, listboxId: string, withDates: boolean) => {
      const dismissal = new Dismissal();
      this.editor.on('selectionUpdate', ({ editor }) =>
        dismissal.resetIfFar(editor.state.selection.from),
      );
      return Suggestion<Item, Item>({
        editor: this.editor,
        pluginKey: new PluginKey(key),
        char,
        allow: ({ range }) => !dismissal.isDismissed(range.from),
        items: ({ query }) => [
          ...(withDates ? dateItems(query) : []),
          ...searchPages(useWorkspaceStore.getState().pages, query, { excludeId: getPageId() }).map(
            (page): Item => ({ id: page.id, kind: 'page', page }),
          ),
        ],
        command: ({ editor, range, props: item }) => {
          const node =
            item.kind === 'page'
              ? { type: 'pageMention', attrs: { pageId: item.page.id, label: item.page.title } }
              : { type: 'dateMention', attrs: { id: nanoid(8), date: item.iso, time: '', remind: null } };
          editor
            .chain()
            .focus()
            .insertContentAt(range, [node, { type: 'text', text: ' ' }])
            .run();
        },
        render: createSuggestionRender<Item>({
          listboxId,
          dismissal,
          toEntry: (item) => {
            if (item.kind === 'date') {
              const { language, calendar, digits } = useSettingsStore.getState();
              const formatted = formatIsoDate(item.iso, { language, calendar, digits });
              return {
                id: item.id,
                title: item.label ? t(item.label) : formatted,
                description: `${t('ed.date.kind')} · ${formatted}`,
                icon: <CalendarDays size={18} />,
              };
            }
            const { page } = item;
            const parent = page.parentId
              ? useWorkspaceStore.getState().pages[page.parentId]
              : undefined;
            return {
              id: page.id,
              title: page.title.trim() ? page.title : t('page.untitled'),
              description: parent
                ? parent.title.trim()
                  ? parent.title
                  : t('page.untitled')
                : undefined,
              icon: page.icon ? <span>{page.icon}</span> : <FileText size={18} />,
            };
          },
          label: () => t('ed.mention.label'),
          empty: () => t('ed.mention.empty'),
          announce: (count) => t('ed.mention.results', { count }),
        }),
      });
    };
    return [
      make('@', 'daftarMentionAt', 'dc-mention-at', true),
      make('[[', 'daftarMentionBrackets', 'dc-mention-brackets', false),
    ];
  },
});
