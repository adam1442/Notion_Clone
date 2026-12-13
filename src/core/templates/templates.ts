import { newBoardView, newListView, newProperty, newTableView } from '../database/defaults';
import type { DocNode } from '../editor/docTypes';
import { generateNKeysBetween } from '../lib/fractionalIndex';
import type { Bundle } from '../io/bundle';
import type { DatabaseMeta, Property, SelectOption, TonalColor } from '../model/database';
import type { ID, Page, PropValue } from '../model/types';

/**
 * Page templates as pure builders. All visible text comes from the catalogue through `t` (keys of the form
 * `tpl.<id>.<name>`), so templates are localised exactly like the rest of the UI; a unit test asserts
 * that every key used here exists in both catalogues (core/ cannot import the i18n layer itself).
 */

export const TEMPLATE_IDS = ['meeting', 'weekly', 'project', 'reading', 'journal'] as const;
export type TemplateId = (typeof TEMPLATE_IDS)[number];

export const TEMPLATE_ICONS: Readonly<Record<TemplateId, string>> = {
  meeting: '📝',
  weekly: '🗓️',
  project: '🚀',
  reading: '📚',
  journal: '📔',
};

export type Translate = (key: string) => string;

export interface TemplateInit {
  now: number;
  makeId: () => ID;
  parentId: ID | null;
  /** Fractional order key of the new page among its siblings. */
  order: string;
  t: Translate;
}

export interface TemplateResult {
  bundle: Bundle;
  rootId: ID;
}

const text = (value: string): DocNode => ({ type: 'text', text: value });
const p = (value: string): DocNode => ({ type: 'paragraph', content: value === '' ? [] : [text(value)] });
const h = (level: number, value: string): DocNode => ({ type: 'heading', attrs: { level }, content: [text(value)] });
const bullets = (items: string[]): DocNode => ({
  type: 'bulletList',
  content: items.map((i) => ({ type: 'listItem', content: [p(i)] })),
});
const tasks = (items: string[]): DocNode => ({
  type: 'taskList',
  content: items.map((i) => ({ type: 'taskItem', attrs: { checked: false }, content: [p(i)] })),
});
const doc = (...content: DocNode[]): DocNode => ({ type: 'doc', content });

/** Every key a template can request, derived from the same table the builders use. */
const KEYS: Readonly<Record<TemplateId, readonly string[]>> = {
  meeting: ['title', 'date', 'attendees', 'agenda', 'agenda1', 'agenda2', 'notes', 'actions', 'action1', 'action2'],
  weekly: ['title', 'goals', 'goal1', 'goal2', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun', 'task1', 'task2', 'review'],
  project: ['title', 'name', 'status', 'backlog', 'doing', 'done', 'priority', 'high', 'medium', 'low', 'due', 'owner', 'view', 'viewTable', 'row1', 'row2', 'row3', 'row4'],
  reading: ['title', 'name', 'author', 'status', 'toRead', 'reading', 'finished', 'rating', 'link', 'viewList', 'viewTable', 'book1', 'book2', 'book3', 'author1', 'author2', 'author3'],
  journal: ['title', 'today', 'feeling', 'highlights', 'highlight1', 'gratitude', 'gratitude1', 'tomorrow'],
};

export function templateKeys(id: TemplateId): string[] {
  return KEYS[id].map((name) => `tpl.${id}.${name}`);
}

function blankPage(init: TemplateInit, over: Partial<Page>): Page {
  return {
    id: init.makeId(),
    parentId: init.parentId,
    kind: 'page',
    title: '',
    icon: null,
    cover: null,
    order: init.order,
    content: null,
    props: {},
    isFavorite: false,
    archivedAt: null,
    createdAt: init.now,
    updatedAt: init.now,
    ...over,
  };
}

function options(init: TemplateInit, entries: readonly [string, TonalColor][]): SelectOption[] {
  return entries.map(([name, color]) => ({ id: init.makeId(), name, color }));
}

function database(
  init: TemplateInit,
  id: TemplateId,
  properties: Property[],
  build: (meta: DatabaseMeta) => DatabaseMeta['views'],
  rows: (meta: DatabaseMeta) => Record<ID, PropValue>[],
  titles: string[],
): TemplateResult {
  const dbPage = blankPage(init, { kind: 'database', title: init.t(`tpl.${id}.title`), icon: TEMPLATE_ICONS[id] });
  const meta: DatabaseMeta = { pageId: dbPage.id, properties, views: [] };
  meta.views = build(meta);
  const orderKeys = generateNKeysBetween(null, null, Math.max(1, titles.length));
  const values = rows(meta);
  const rowPages = titles.map((title, i) =>
    blankPage(init, { parentId: dbPage.id, title, props: values[i] ?? {}, order: orderKeys[i] ?? 'a0' }),
  );
  return { bundle: { pages: [dbPage, ...rowPages], databases: [meta], assets: [] }, rootId: dbPage.id };
}

export function buildTemplate(id: TemplateId, init: TemplateInit): TemplateResult {
  const t = (name: string): string => init.t(`tpl.${id}.${name}`);
  const page = (content: DocNode): TemplateResult => {
    const root = blankPage(init, { title: t('title'), icon: TEMPLATE_ICONS[id], content });
    return { bundle: { pages: [root], databases: [], assets: [] }, rootId: root.id };
  };

  switch (id) {
    case 'meeting':
      return page(
        doc(
          h(2, t('date')),
          p(''),
          h(2, t('attendees')),
          bullets(['', '']),
          h(2, t('agenda')),
          { type: 'orderedList', content: [t('agenda1'), t('agenda2')].map((i) => ({ type: 'listItem', content: [p(i)] })) },
          h(2, t('notes')),
          p(''),
          h(2, t('actions')),
          tasks([t('action1'), t('action2')]),
        ),
      );
    case 'weekly':
      return page(
        doc(
          h(2, t('goals')),
          bullets([t('goal1'), t('goal2')]),
          ...(['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'] as const).flatMap((day) => [
            h(3, t(day)),
            tasks(day === 'mon' ? [t('task1'), t('task2')] : ['']),
          ]),
          h(2, t('review')),
          p(''),
        ),
      );
    case 'journal':
      return page(
        doc(
          h(2, t('today')),
          p(t('feeling')),
          h(2, t('highlights')),
          bullets([t('highlight1')]),
          h(2, t('gratitude')),
          bullets([t('gratitude1')]),
          h(2, t('tomorrow')),
          tasks(['']),
        ),
      );
    case 'project': {
      return database(
        init,
        id,
        [
          newProperty('title', t('name'), init.makeId),
          { ...newProperty('status', t('status'), init.makeId), options: options(init, [[t('backlog'), 'gray'], [t('doing'), 'blue'], [t('done'), 'green']]) },
          { ...newProperty('select', t('priority'), init.makeId), options: options(init, [[t('high'), 'red'], [t('medium'), 'yellow'], [t('low'), 'gray']]) },
          newProperty('date', t('due'), init.makeId),
          newProperty('text', t('owner'), init.makeId),
        ],
        (meta) => {
          const status = meta.properties[1] as Property;
          return [
            newBoardView(init.makeId(), t('view'), meta.properties, status.id),
            newTableView(init.makeId(), t('viewTable'), meta.properties),
          ];
        },
        (meta) => {
          const [, status, priority] = meta.properties as [Property, Property, Property];
          const s = (i: number): string => status.options?.[i]?.id ?? '';
          const pr = (i: number): string => priority.options?.[i]?.id ?? '';
          return [
            { [status.id]: s(1), [priority.id]: pr(0) },
            { [status.id]: s(0), [priority.id]: pr(1) },
            { [status.id]: s(0), [priority.id]: pr(2) },
            { [status.id]: s(2), [priority.id]: pr(1) },
          ];
        },
        [t('row1'), t('row2'), t('row3'), t('row4')],
      );
    }
    case 'reading': {
      return database(
        init,
        id,
        [
          newProperty('title', t('name'), init.makeId),
          newProperty('text', t('author'), init.makeId),
          { ...newProperty('select', t('status'), init.makeId), options: options(init, [[t('toRead'), 'gray'], [t('reading'), 'blue'], [t('finished'), 'green']]) },
          newProperty('number', t('rating'), init.makeId),
          newProperty('url', t('link'), init.makeId),
        ],
        (meta) => {
          const status = meta.properties[2] as Property;
          return [
            newListView(init.makeId(), t('viewList'), meta.properties),
            newTableView(init.makeId(), t('viewTable'), meta.properties),
            newBoardView(init.makeId(), status.name, meta.properties, status.id),
          ];
        },
        (meta) => {
          const [, author, status, rating] = meta.properties as [Property, Property, Property, Property];
          const s = (i: number): string => status.options?.[i]?.id ?? '';
          return [
            { [author.id]: t('author1'), [status.id]: s(2), [rating.id]: 5 },
            { [author.id]: t('author2'), [status.id]: s(1) },
            { [author.id]: t('author3'), [status.id]: s(0) },
          ];
        },
        [t('book1'), t('book2'), t('book3')],
      );
    }
  }
}
