import { addDaysIso } from '../lib/calendar';
import { isDocNode, type DocNode } from '../editor/docTypes';
import { isValidIso } from '../dates/mention';
import { datePartsOf, isRowDone } from '../reminders/collect';
import type { DatabaseMeta } from '../model/database';
import type { ID, Page } from '../model/types';
import { textOf, WITHOUT_DATES } from '../versions/diff';

/**
 * "My Day / Upcoming": every open to-do that carries a date mention, plus every database row with a date
 * and a not-done status. Pure: pages + metas in, items out. Checking off goes through `setTaskChecked`
 * (to-dos) or the database planners (rows), never through this module.
 */
export type Bucket = 'overdue' | 'today' | 'next7' | 'later';
export const BUCKETS: readonly Bucket[] = ['overdue', 'today', 'next7', 'later'];

export interface AgendaItem {
  key: string;
  kind: 'todo' | 'row';
  pageId: ID;
  pageTitle: string;
  title: string;
  date: string;
  time: string;
  /** to-do: indexes from the doc root to the taskItem. */
  path?: number[];
  /** row: the date property and its database. */
  propId?: ID;
  databaseId?: ID;
}

export function bucketOf(date: string, today: string): Bucket {
  if (date < today) return 'overdue';
  if (date === today) return 'today';
  return date <= addDaysIso(today, 7) ? 'next7' : 'later';
}

function firstMentionDate(node: DocNode): { date: string; time: string } | null {
  if (node.type === 'dateMention') {
    const date = node.attrs?.['date'];
    const time = node.attrs?.['time'];
    if (typeof date === 'string' && isValidIso(date)) return { date, time: typeof time === 'string' ? time : '' };
  }
  for (const child of node.content ?? []) {
    const found = firstMentionDate(child);
    if (found) return found;
  }
  return null;
}

/** The task's own text: its first child block (nested sub-lists are separate tasks). */
function taskText(task: DocNode): string {
  const first = task.content?.[0];
  return first ? textOf(first, WITHOUT_DATES).trim() : '';
}

function walkTasks(node: DocNode, path: number[], page: Page, out: AgendaItem[]): void {
  if (node.type === 'taskItem' && node.attrs?.['checked'] !== true) {
    const own = node.content?.[0];
    const found = own ? firstMentionDate(own) : null;
    if (found) {
      out.push({
        key: `t:${page.id}:${path.join('.')}`,
        kind: 'todo',
        pageId: page.id,
        pageTitle: page.title,
        title: taskText(node),
        date: found.date,
        time: found.time,
        path: [...path],
      });
    }
  }
  (node.content ?? []).forEach((child, index) => walkTasks(child, [...path, index], page, out));
}

export function collectAgenda(
  pages: Readonly<Record<ID, Page>>,
  metas: Readonly<Record<ID, DatabaseMeta>>,
): AgendaItem[] {
  const out: AgendaItem[] = [];
  for (const page of Object.values(pages)) {
    if (page.archivedAt !== null) continue;
    if (isDocNode(page.content)) walkTasks(page.content, [], page, out);
    const meta = page.parentId ? metas[page.parentId] : undefined;
    // Rows count only in databases that have a status column: "not done" needs a status to be meaningful.
    if (!meta || !meta.properties.some((p) => p.type === 'status') || isRowDone(meta, page)) continue;
    const prop = meta.properties.find((p) => p.type === 'date' && datePartsOf(page.props[p.id]) !== null);
    const parts = prop ? datePartsOf(page.props[prop.id]) : null;
    if (prop && parts) {
      out.push({
        key: `r:${page.id}:${prop.id}`,
        kind: 'row',
        pageId: page.id,
        pageTitle: pages[meta.pageId]?.title ?? '',
        title: page.title,
        date: parts.date,
        time: parts.time,
        propId: prop.id,
        databaseId: meta.pageId,
      });
    }
  }
  return out;
}

export function groupAgenda(items: readonly AgendaItem[], today: string): Record<Bucket, AgendaItem[]> {
  const groups: Record<Bucket, AgendaItem[]> = { overdue: [], today: [], next7: [], later: [] };
  for (const item of items) groups[bucketOf(item.date, today)].push(item);
  for (const bucket of BUCKETS) {
    groups[bucket].sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time) || a.title.localeCompare(b.title));
  }
  return groups;
}

/**
 * Returns a copy of `doc` with the task at `path` set to `checked`, or null when the document changed
 * since the agenda was computed (the node is gone or its text differs), so a stale click can never tick
 * the wrong task.
 */
export function setTaskChecked(doc: unknown, path: readonly number[], expectedText: string, checked: boolean): DocNode | null {
  if (!isDocNode(doc)) return null;
  const rebuild = (node: DocNode, depth: number): DocNode | null => {
    if (depth === path.length) {
      if (node.type !== 'taskItem' || taskText(node) !== expectedText) return null;
      return { ...node, attrs: { ...node.attrs, checked } };
    }
    const index = path[depth];
    const child = index === undefined ? undefined : node.content?.[index];
    if (index === undefined || !child || !node.content) return null;
    const replaced = rebuild(child, depth + 1);
    if (!replaced) return null;
    const content = [...node.content];
    content[index] = replaced;
    return { ...node, content };
  };
  return rebuild(doc, 0);
}
