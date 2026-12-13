import { createDefaultMeta, newBoardView, newListView } from '@/core/database/defaults';
import { generateNKeysBetween } from '@/core/lib/fractionalIndex';
import { newId } from '@/core/model/ids';
import type { DatabaseMeta, Property, View } from '@/core/model/database';
import type { ID, Page } from '@/core/model/types';
import { useDatabaseStore } from '@/store/databaseStore';
import { useWorkspaceStore } from '@/store/workspaceStore';
import { makePage } from './factories';

export const DB = 'db1';

const NAMES = {
  title: 'Name',
  tags: 'Tags',
  date: 'Date',
  status: 'Status',
  notStarted: 'Not started',
  inProgress: 'In progress',
  done: 'Done',
  view: 'Table',
};

export interface Fixture {
  meta: DatabaseMeta;
  status: Property;
  title: Property;
  view: View;
  /** option ids by role */
  todo: ID;
  doing: ID;
  done: ID;
}

function must<T>(value: T | undefined, what: string): T {
  if (value === undefined) throw new Error(`fixture: missing ${what}`);
  return value;
}

/**
 * Seeds one database with the default schema, a board or list view as the *first* (default) view
 * and four rows: Alpha + Beta (Not started), Gamma (In progress), Delta (no status).
 */
export function seedDatabase(
  kind: 'board' | 'list' | 'listGrouped',
  sorts: View['sorts'] = [],
): Fixture {
  const meta = createDefaultMeta(DB, NAMES, newId);
  const status = must(
    meta.properties.find((p) => p.type === 'status'),
    'status',
  );
  const title = must(
    meta.properties.find((p) => p.type === 'title'),
    'title',
  );
  const [todo, doing, done] = (status.options ?? []).map((o) => o.id);
  const view =
    kind === 'board'
      ? newBoardView('view-main', 'Board', meta.properties, status.id)
      : kind === 'listGrouped'
        ? { ...newListView('view-main', 'List', meta.properties), groupBy: status.id }
        : newListView('view-main', 'List', meta.properties);
  view.sorts = sorts;
  meta.views = [view, ...meta.views];

  const orders = generateNKeysBetween(null, null, 4);
  const rows: Page[] = [
    { id: 'r0', title: 'Alpha', props: { [status.id]: must(todo, 'todo') } },
    { id: 'r1', title: 'Beta', props: { [status.id]: must(todo, 'todo') } },
    { id: 'r2', title: 'Gamma', props: { [status.id]: must(doing, 'doing') } },
    { id: 'r3', title: 'Delta', props: {} },
  ].map((row, i) => makePage({ ...row, parentId: DB, order: orders[i] ?? '' }));
  const database = makePage({ id: DB, kind: 'database', title: 'Projects' });
  useWorkspaceStore.setState({
    pages: Object.fromEntries([database, ...rows].map((p) => [p.id, p])),
    status: 'ready',
  });
  useDatabaseStore.setState({ metas: { [DB]: meta }, loaded: true });
  return {
    meta,
    status,
    title,
    view,
    todo: must(todo, 'todo'),
    doing: must(doing, 'doing'),
    done: must(done, 'done'),
  };
}

export function statusOf(rowId: ID, status: Property): unknown {
  return useWorkspaceStore.getState().pages[rowId]?.props[status.id];
}
