import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { planAddRows, planSetCells } from '@/core/database/ops';
import { newId } from '@/core/model/ids';
import { databaseRepo } from '@/core/repo/databaseRepo';
import { pageRepo } from '@/core/repo/pageRepo';
import { settingsRepo } from '@/core/repo/settingsRepo';
import { historyOf, useDatabaseStore } from './databaseStore';
import { useSettingsStore } from './settingsStore';
import { useUiStore } from './uiStore';
import { useWorkspaceStore } from './workspaceStore';

const ws = () => useWorkspaceStore.getState();
const db = () => useDatabaseStore.getState();

beforeAll(async () => {
  useSettingsStore.setState({ language: 'en' });
  await db().load(); // registers the orphan-cleanup and duplicate listeners once
});

beforeEach(async () => {
  useWorkspaceStore.setState({ pages: {}, status: 'ready', firstRunPageId: null });
  useDatabaseStore.setState({ metas: {} });
  useUiStore.setState({ toasts: [], expanded: {} });
  await pageRepo.clear();
  await databaseRepo.clear();
  await settingsRepo.clear();
});

function newDatabase() {
  const page = db().createDatabase(null);
  const meta = db().metas[page.id];
  if (!meta) throw new Error('meta missing');
  return { page, meta };
}

function addRow(databaseId: string, title: string): string {
  const meta = db().metas[databaseId];
  if (!meta) throw new Error('meta missing');
  const rows = Object.values(ws().pages).filter((p) => p.parentId === databaseId);
  const change = planAddRows(meta, rows, [{ title }], { now: Date.now(), makeId: newId });
  db().apply(databaseId, 'add', change);
  return change.upsert[0]?.id ?? '';
}

describe('databaseStore', () => {
  it('creates a database page with the default schema and persists both records', async () => {
    const { page, meta } = newDatabase();
    await ws().settled();
    expect(page.kind).toBe('database');
    expect(meta.properties.map((p) => p.type)).toEqual(['title', 'multiSelect', 'date', 'status']);
    expect(meta.views).toHaveLength(1);
    expect((await databaseRepo.listAll()).map((m) => m.pageId)).toEqual([page.id]);
    expect((await pageRepo.get(page.id))?.kind).toBe('database');
  });

  it('applies a change optimistically, persists it, and undo/redo replay it in memory and storage', async () => {
    const { page } = newDatabase();
    const rowId = addRow(page.id, 'First');
    await ws().settled();
    expect(ws().pages[rowId]?.title).toBe('First');
    expect((await pageRepo.get(rowId))?.parentId).toBe(page.id);

    expect(db().undo(page.id)).toBe('add');
    await ws().settled();
    expect(ws().pages[rowId]).toBeUndefined();
    expect(await pageRepo.get(rowId)).toBeUndefined();

    expect(db().redo(page.id)).toBe('add');
    await ws().settled();
    expect(ws().pages[rowId]?.title).toBe('First');
    expect((await pageRepo.get(rowId))?.title).toBe('First');
  });

  it('keeps one history per database', () => {
    const a = newDatabase().page;
    const b = newDatabase().page;
    addRow(a.id, 'in A');
    expect(historyOf(a.id).canUndo).toBe(true);
    expect(historyOf(b.id).canUndo).toBe(false);
  });

  it("undoing a cell edit never reverts text typed into the row's page afterwards", async () => {
    const { page, meta } = newDatabase();
    const rowId = addRow(page.id, 'Row');
    const title = meta.properties[0];
    if (!title) throw new Error('no title');
    const row = ws().pages[rowId];
    if (!row) throw new Error('no row');
    const edit = planSetCells(
      meta,
      (id) => ws().pages[id],
      [{ rowId, propId: title.id, value: 'Renamed' }],
      Date.now(),
    );
    db().apply(page.id, 'rename', edit);
    const body = { type: 'doc', content: [{ type: 'paragraph' }] };
    ws().applyLocal([{ ...(ws().pages[rowId] ?? row), content: body }], []); // user types in the row body
    db().undo(page.id);
    expect(ws().pages[rowId]?.title).toBe('Row');
    expect(ws().pages[rowId]?.content).toEqual(body);
  });

  it('rolls memory back, clears history and warns when persistence fails', async () => {
    const { page } = newDatabase();
    await ws().settled();
    vi.spyOn(databaseRepo, 'commit').mockRejectedValueOnce(new Error('quota'));
    const rowId = addRow(page.id, 'Doomed');
    await ws().settled();
    expect(ws().pages[rowId]).toBeUndefined();
    expect(historyOf(page.id).canUndo).toBe(false);
    expect(useUiStore.getState().toasts.some((t) => t.key === 'toast.persistFailed')).toBe(true);
  });

  it('clones the schema (and rows) when a database page is duplicated', async () => {
    const { page, meta } = newDatabase();
    addRow(page.id, 'Row');
    const copyId = ws().duplicatePage(page.id);
    await ws().settled();
    const copy = copyId ? db().metas[copyId] : undefined;
    expect(copy?.pageId).toBe(copyId);
    expect(copy?.properties).toEqual(meta.properties);
    const copiedRows = Object.values(ws().pages).filter((p) => p.parentId === copyId);
    expect(copiedRows.map((r) => r.title)).toEqual(['Row']);
    expect((await databaseRepo.listAll()).map((m) => m.pageId).sort()).toEqual(
      [page.id, copyId].sort(),
    );
  });

  it('drops the schema when the database page is deleted permanently', async () => {
    const { page } = newDatabase();
    await ws().settled();
    ws().deletePermanently(page.id);
    await ws().settled();
    await ws().settled();
    expect(db().metas[page.id]).toBeUndefined();
    expect(await databaseRepo.listAll()).toEqual([]);
  });
});
