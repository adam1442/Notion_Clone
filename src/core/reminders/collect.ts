import { isDocNode, type DocNode } from '../editor/docTypes';
import type { DatabaseMeta, Property } from '../model/database';
import type { ID, Page } from '../model/types';
import { dueAt, isValidIso, reminderFireAt } from '../dates/mention';
import { textOf, WITHOUT_DATES } from '../versions/diff';
import type { Reminder } from './types';

const TEXT_BLOCKS = new Set(['paragraph', 'heading']);

/** Status columns are done when the row holds the LAST option (the same positional rule as the UI icons). */
export function isRowDone(meta: DatabaseMeta, row: Page): boolean {
  for (const prop of meta.properties) {
    if (prop.type !== 'status' || !prop.options || prop.options.length === 0) continue;
    const value = row.props[prop.id];
    const last = prop.options[prop.options.length - 1];
    if (last && value === last.id) return true;
  }
  return false;
}

export interface DateParts {
  date: string;
  time: string;
}

/** Date property values are `YYYY-MM-DD` or `YYYY-MM-DDTHH:mm`. */
export function datePartsOf(value: unknown): DateParts | null {
  const start =
    typeof value === 'string' ? value : typeof value === 'object' && value !== null ? (value as { start?: unknown }).start : null;
  if (typeof start !== 'string') return null;
  const [date = '', time = ''] = start.split('T');
  return isValidIso(date) ? { date, time: time.slice(0, 5) } : null;
}

interface Walk {
  checked: boolean;
  context: string;
}

function walk(node: DocNode, pageId: ID, pageTitle: string, ctx: Walk, out: Reminder[]): void {
  let next = ctx;
  if (node.type === 'taskItem') next = { ...ctx, checked: node.attrs?.['checked'] === true };
  if (TEXT_BLOCKS.has(node.type)) next = { ...next, context: textOf(node, WITHOUT_DATES) };
  if (node.type === 'dateMention') {
    const attrs = node.attrs ?? {};
    const date = attrs['date'];
    const remind = attrs['remind'];
    const id = attrs['id'];
    if (
      !next.checked &&
      typeof date === 'string' &&
      isValidIso(date) &&
      typeof remind === 'number' &&
      typeof id === 'string' &&
      id !== ''
    ) {
      const time = typeof attrs['time'] === 'string' ? attrs['time'] : '';
      out.push({
        id: `m:${pageId}:${id}`,
        pageId,
        title: next.context.trim() || pageTitle,
        dueAt: dueAt(date, time),
        fireAt: reminderFireAt(date, time, remind),
        source: 'mention',
      });
    }
  }
  for (const child of node.content ?? []) walk(child, pageId, pageTitle, next, out);
}

/** Every pending reminder in the workspace. Pure: pages and database metas in, reminders out. */
export function collectReminders(
  pages: Readonly<Record<ID, Page>>,
  metas: Readonly<Record<ID, DatabaseMeta>>,
): Reminder[] {
  const out: Reminder[] = [];
  for (const page of Object.values(pages)) {
    if (page.archivedAt !== null) continue;
    if (isDocNode(page.content)) walk(page.content, page.id, page.title, { checked: false, context: '' }, out);
    const meta = page.parentId ? metas[page.parentId] : undefined;
    if (!meta) continue;
    const reminderProps: Property[] = meta.properties.filter(
      (p) => p.type === 'date' && typeof p.reminderMinutes === 'number',
    );
    if (reminderProps.length === 0 || isRowDone(meta, page)) continue;
    for (const prop of reminderProps) {
      const parts = datePartsOf(page.props[prop.id]);
      if (!parts) continue;
      out.push({
        id: `p:${page.id}:${prop.id}`,
        pageId: page.id,
        title: page.title,
        dueAt: dueAt(parts.date, parts.time),
        fireAt: reminderFireAt(parts.date, parts.time, prop.reminderMinutes ?? 0),
        source: 'property',
      });
    }
  }
  return out;
}
