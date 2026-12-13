import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createDefaultMeta } from '@/core/database/defaults';
import { generateNKeysBetween } from '@/core/lib/fractionalIndex';
import { newId } from '@/core/model/ids';
import type { Page } from '@/core/model/types';
import { pageRepo } from '@/core/repo/pageRepo';
import { databaseRepo } from '@/core/repo/databaseRepo';
import { expectNoA11yViolations } from '@/test/axe';
import { makePage } from '@/test/factories';
import { useDatabaseStore } from '@/store/databaseStore';
import { useSettingsStore } from '@/store/settingsStore';
import { useUiStore } from '@/store/uiStore';
import { useWorkspaceStore } from '@/store/workspaceStore';
import { DatabaseView } from './DatabaseView';

const DB = 'db1';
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

function seed(): void {
  const meta = createDefaultMeta(DB, NAMES, newId);
  const orders = generateNKeysBetween(null, null, 3); // valid fractional-index keys, as in production
  const rows: Page[] = ['Alpha', 'Beta', 'Gamma'].map((title, i) =>
    makePage({ id: `r${i}`, parentId: DB, title, order: orders[i] ?? '' }),
  );
  const database = makePage({ id: DB, kind: 'database', title: 'Projects' });
  useWorkspaceStore.setState({
    pages: Object.fromEntries([database, ...rows].map((p) => [p.id, p])),
    status: 'ready',
  });
  useDatabaseStore.setState({ metas: { [DB]: meta }, loaded: true });
}

const cell = (r: number, c: number): HTMLElement => {
  const el = document.querySelector<HTMLElement>(`[data-cell="${r}:${c}"]`);
  if (!el) throw new Error(`no cell ${r}:${c}`);
  return el;
};
const titles = (): string[] =>
  Object.values(useWorkspaceStore.getState().pages)
    .filter((p) => p.parentId === DB && p.archivedAt === null)
    .sort((a, b) => (a.order < b.order ? -1 : 1))
    .map((p) => p.title);

function renderView() {
  return render(
    <MemoryRouter>
      <DatabaseView databaseId={DB} />
    </MemoryRouter>,
  );
}

beforeAll(() => {
  // jsdom has no layout: scrolling is a no-op there.
  Element.prototype.scrollIntoView = vi.fn();
});

beforeEach(async () => {
  useSettingsStore.setState({
    language: 'en',
    calendar: 'gregorian',
    digits: 'latin',
    density: 'comfortable',
    rowOpen: 'peek',
  });
  useUiStore.setState({ toasts: [] });
  await pageRepo.clear();
  await databaseRepo.clear();
  seed();
});

describe('DatabaseView (table)', () => {
  it('exposes the WAI-ARIA grid structure with virtualisation-aware counts', () => {
    renderView();
    const grid = screen.getByRole('grid');
    expect(grid).toHaveAttribute('aria-rowcount', '6'); // header + 3 rows + new + footer
    expect(grid).toHaveAttribute('aria-colcount', '5'); // select + 4 properties
    expect(within(grid).getAllByRole('columnheader').length).toBeGreaterThanOrEqual(5);
    expect(within(grid).getAllByRole('row')[1]).toHaveAttribute('aria-rowindex', '2');
    expect(screen.getByRole('tab', { name: /Table/ })).toHaveAttribute('aria-selected', 'true');
    expect(cell(0, 1)).toHaveAttribute('tabindex', '0'); // roving tabindex: one tab stop
    expect(cell(1, 1)).toHaveAttribute('tabindex', '-1');
  });

  it('has no axe violations (table, toolbar)', async () => {
    const { container } = renderView();
    await expectNoA11yViolations(container);
  });

  it('navigates with arrow keys, edits with Enter/typing and commits with Enter', async () => {
    const user = userEvent.setup();
    renderView();
    cell(0, 1).focus();
    await user.keyboard('{ArrowDown}');
    expect(cell(1, 1)).toHaveAttribute('data-active');
    await user.keyboard('{Enter}');
    const input = await screen.findByRole('textbox', { name: /Edit Name/ });
    await user.keyboard('Delta{Enter}');
    expect(input).not.toBeInTheDocument();
    expect(titles()).toEqual(['Alpha', 'Delta', 'Gamma']);
    await user.keyboard('x');
    await user.keyboard('{Escape}');
    expect(titles()).toEqual(['Alpha', 'Delta', 'Gamma']); // Escape cancels the edit
  });

  it('Ctrl+Enter adds a row after the active one and opens its title for editing', async () => {
    const user = userEvent.setup();
    renderView();
    cell(0, 1).focus();
    await user.keyboard('{Control>}{Enter}{/Control}');
    await waitFor(() =>
      expect(screen.getByRole('textbox', { name: /Edit Name/ })).toBeInTheDocument(),
    );
    await user.keyboard('Inserted{Enter}');
    expect(titles()).toEqual(['Alpha', 'Inserted', 'Beta', 'Gamma']);
  });

  it('undo and redo with the keyboard cover every mutation in this database', async () => {
    const user = userEvent.setup();
    renderView();
    cell(0, 1).focus();
    await user.keyboard('{Enter}Zed{Enter}');
    expect(titles()[0]).toBe('Zed');
    await user.keyboard('{Control>}z{/Control}');
    expect(titles()[0]).toBe('Alpha');
    await user.keyboard('{Control>}{Shift>}z{/Shift}{/Control}');
    expect(titles()[0]).toBe('Zed');
  });

  it('pastes spreadsheet TSV: updates cells, appends rows, creates tag options (one undo step)', async () => {
    renderView();
    act(() => cell(1, 1).focus());
    act(() => {
      fireEvent.paste(cell(1, 1), {
        clipboardData: { getData: () => 'Bravo\tred, blue\nCharlie\tred\nDelta\t' },
      });
    });
    await waitFor(() => expect(titles()).toEqual(['Alpha', 'Bravo', 'Charlie', 'Delta']));
    const meta = useDatabaseStore.getState().metas[DB];
    const tags = meta?.properties.find((p) => p.type === 'multiSelect');
    expect(tags?.options?.map((o) => o.name)).toEqual(['red', 'blue']);
    act(() => useDatabaseStore.getState().undo(DB));
    expect(titles()).toEqual(['Alpha', 'Beta', 'Gamma']);
    expect(
      useDatabaseStore.getState().metas[DB]?.properties.find((p) => p.type === 'multiSelect')
        ?.options,
    ).toEqual([]);
  });

  it('copies a cell range as TSV', async () => {
    const user = userEvent.setup();
    renderView();
    cell(0, 1).focus();
    await user.keyboard('{Shift>}{ArrowDown}{/Shift}');
    const setData = vi.fn();
    fireEvent.copy(cell(1, 1), { clipboardData: { setData } });
    expect(setData).toHaveBeenCalledWith('text/plain', 'Alpha\nBeta');
  });

  it('deletes rows with an undo toast and restores them', async () => {
    const user = userEvent.setup();
    renderView();
    cell(1, 0).focus();
    await user.keyboard('{Delete}');
    expect(titles()).toEqual(['Alpha', 'Gamma']);
    const toast = useUiStore.getState().toasts.at(-1);
    expect(toast?.key).toBe('db.toast.rowsDeleted');
    act(() => toast?.action?.run());
    expect(titles()).toEqual(['Alpha', 'Beta', 'Gamma']);
  });

  it('sets aria-sort on the sorted header and disables row dragging while sorting', async () => {
    renderView();
    const meta = useDatabaseStore.getState().metas[DB];
    const view = meta?.views[0];
    const title = meta?.properties[0];
    if (!meta || !view || !title) throw new Error('seed');
    act(() => {
      useDatabaseStore.getState().apply(DB, 'sort', {
        upsert: [],
        remove: [],
        meta: { ...meta, views: [{ ...view, sorts: [{ propId: title.id, dir: 'desc' }] }] },
      });
    });
    const header = screen
      .getAllByRole('columnheader')
      .find((h) => h.getAttribute('aria-sort') === 'descending');
    expect(header).toBeDefined();
    expect(screen.queryAllByRole('button', { name: /Drag to reorder/ })).toHaveLength(0);
    expect(
      within(screen.getAllByRole('row')[1] as HTMLElement).getAllByRole('gridcell')[1],
    ).toHaveTextContent('Gamma');
  });

  it('opens the select editor from the keyboard, creates an option by typing, and closes with focus restored', async () => {
    const user = userEvent.setup();
    renderView();
    cell(0, 2).focus(); // Tags (multi-select)
    await user.keyboard('{Enter}');
    const search = await screen.findByRole('combobox', { name: /Search or create/ });
    await user.type(search, 'urgent');
    await user.keyboard('{Enter}');
    const tags = useDatabaseStore
      .getState()
      .metas[DB]?.properties.find((p) => p.type === 'multiSelect');
    expect(tags?.options?.map((o) => o.name)).toEqual(['urgent']);
    expect(useWorkspaceStore.getState().pages['r0']?.props[tags?.id ?? '']).toEqual([
      tags?.options?.[0]?.id,
    ]);
    await expectNoA11yViolations(document.body);
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('combobox')).not.toBeInTheDocument());
    await waitFor(() => expect(cell(0, 2)).toHaveFocus());
  });

  it('status cells show an icon and text, and the date editor is an accessible calendar grid', async () => {
    const user = userEvent.setup();
    renderView();
    cell(0, 4).focus(); // Status
    await user.keyboard('{Enter}');
    const options = await screen.findAllByRole('option');
    expect(options.map((o) => o.textContent)).toEqual(['Not started', 'In progress', 'Done']);
    await user.click(options[2] as HTMLElement);
    await waitFor(() => expect(within(cell(0, 4)).getByText('Done')).toBeInTheDocument());
    expect(cell(0, 4).querySelector('svg')).not.toBeNull(); // the stage icon accompanies the text

    cell(0, 3).focus(); // Date
    await user.keyboard('{Enter}');
    const grid = await screen.findByRole('grid', { name: /Calendar/ });
    await expectNoA11yViolations(document.body);
    const day =
      within(grid)
        .getAllByRole('button')
        .find((b) => b.getAttribute('data-today') !== null) ??
      within(grid).getAllByRole('button')[10];
    await user.click(day as HTMLElement);
    await waitFor(() => expect(cell(0, 3).textContent).not.toBe(''));
  });

  it('shows footer calculations and the count of the filtered rows', async () => {
    const user = userEvent.setup();
    renderView();
    const footerButton = screen.getAllByRole('button', { name: /Calculate/ })[0] as HTMLElement;
    await user.click(footerButton);
    await user.click(await screen.findByRole('button', { name: 'Count' }));
    expect(within(cell(4, 1)).getByText('3')).toBeInTheDocument();
  });
});
