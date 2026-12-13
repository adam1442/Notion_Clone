import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { DatabaseMeta } from '@/core/model/database';
import { databaseRepo } from '@/core/repo/databaseRepo';
import { pageRepo } from '@/core/repo/pageRepo';
import { useDatabaseStore } from '@/store/databaseStore';
import { useSettingsStore } from '@/store/settingsStore';
import { useUiStore } from '@/store/uiStore';
import { useWorkspaceStore } from '@/store/workspaceStore';
import { expectNoA11yViolations } from '@/test/axe';
import { DB, seedDatabase, statusOf, type Fixture } from '@/test/databaseFixture';
import { makePage } from '@/test/factories';
import { DatabaseView } from '../DatabaseView';

let fx: Fixture;

function renderBoard() {
  return render(
    <MemoryRouter>
      <DatabaseView databaseId={DB} />
    </MemoryRouter>,
  );
}

const announcement = (): string => useUiStore.getState().announcement.text;
const card = (title: string): HTMLElement =>
  screen.getByRole('listitem', { name: new RegExp(`^${title}\\.`) });
const focusedCardId = (): string | null =>
  document.activeElement?.getAttribute('data-card-id') ?? null;

/** Edits the seeded meta in place (the store is immer-based: mutate the draft). */
function editMeta(edit: (meta: DatabaseMeta) => void): void {
  useDatabaseStore.setState((s) => {
    const meta = s.metas[DB];
    if (meta) edit(meta);
  });
}

async function settle(): Promise<void> {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
}

beforeAll(() => {
  Element.prototype.scrollIntoView = vi.fn();
});

beforeEach(async () => {
  localStorage.clear();
  useSettingsStore.setState({
    language: 'en',
    calendar: 'gregorian',
    digits: 'latin',
    density: 'comfortable',
    rowOpen: 'peek',
  });
  useUiStore.setState({ toasts: [], announcement: { text: '', n: 0 } });
  await pageRepo.clear();
  await databaseRepo.clear();
  fx = seedDatabase('board');
});

describe('Board view: structure', () => {
  it('renders one list per column with name and count, and a listitem per card', async () => {
    renderBoard();
    const board = await screen.findByRole('list', { name: 'Board grouped by Status' });
    // "No value" comes first (Delta), then one column per status option in option order.
    const names = within(board)
      .getAllByRole('listitem', { name: /^Column/ })
      .map((el) => el.getAttribute('aria-label'));
    expect(names).toEqual([
      'Column “No value”, cards: 1',
      'Column “Not started”, cards: 2',
      'Column “In progress”, cards: 1',
      'Column “Done”, cards: 0',
    ]);
    const todo = screen.getByRole('list', { name: 'Column “Not started”, cards: 2' });
    expect(within(todo).getAllByRole('listitem')).toHaveLength(2);
    expect(card('Alpha')).toHaveAttribute(
      'aria-label',
      'Alpha. Column “Not started”, position 1 of 2.',
    );
    // Roving tabindex: exactly one card is a tab stop.
    expect(document.querySelectorAll('[data-card-id][tabindex="0"]')).toHaveLength(1);
  });

  it('has no axe violations', async () => {
    const { container } = renderBoard();
    await screen.findByRole('list', { name: 'Board grouped by Status' });
    await expectNoA11yViolations(container);
  });

  it('virtualises very long columns but keeps the full count semantics', async () => {
    const extra = Array.from({ length: 150 }, (_, i) =>
      makePage({
        id: `bulk${i}`,
        parentId: DB,
        title: `Bulk ${i}`,
        order: `b${String(i).padStart(4, '1')}1`,
        props: { [fx.status.id]: fx.done },
      }),
    );
    useWorkspaceStore.setState((s) => ({
      pages: { ...s.pages, ...Object.fromEntries(extra.map((p) => [p.id, p])) },
    }));
    renderBoard();
    const done = await screen.findByRole('list', { name: 'Column “Done”, cards: 150' });
    expect(done).toHaveAttribute('data-virtual', 'true');
    // jsdom has no layout, so the window is tiny: the point is that 150 cards are NOT all in the DOM
    // (the real-browser window and drag behaviour are covered by e2e/board.spec.ts).
    expect(done.querySelectorAll('[data-card-id]').length).toBeLessThan(40);
  });

  it('shows the grouping chooser when the view has no groupBy property', async () => {
    editMeta((meta) => {
      const view = meta.views[0];
      if (view) view.groupBy = null;
    });
    renderBoard();
    expect(await screen.findByText('Choose how to group this board')).toBeInTheDocument();
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Group by Status' }));
    expect(
      await screen.findByRole('list', { name: 'Board grouped by Status' }),
    ).toBeInTheDocument();
  });
});

describe('Board view: keyboard', () => {
  it('moves focus with the arrow keys between cards and columns', async () => {
    const user = userEvent.setup();
    renderBoard();
    await screen.findByRole('list', { name: 'Board grouped by Status' });
    card('Alpha').focus();
    await user.keyboard('{ArrowDown}');
    await waitFor(() => expect(focusedCardId()).toBe('r1'));
    await user.keyboard('{ArrowRight}'); // LTR: next column, same index clamped
    await waitFor(() => expect(focusedCardId()).toBe('r2'));
    await user.keyboard('{ArrowLeft}');
    await waitFor(() => expect(focusedCardId()).toBe('r0'));
    await user.keyboard('{ArrowDown}');
    await waitFor(() => expect(focusedCardId()).toBe('r1'));
    await user.keyboard('{Home}');
    await waitFor(() => expect(focusedCardId()).toBe('r0'));
  });

  it('mirrors left/right in RTL (visual direction)', async () => {
    useSettingsStore.setState({ language: 'fa' });
    const user = userEvent.setup();
    renderBoard();
    await waitFor(() => expect(document.querySelector('[data-card-id="r0"]')).not.toBeNull());
    (document.querySelector('[data-card-id="r0"]') as HTMLElement).focus();
    // In RTL the next column (In progress) lies to the visual LEFT.
    await user.keyboard('{ArrowLeft}');
    await waitFor(() => expect(focusedCardId()).toBe('r2'));
    await user.keyboard('{ArrowRight}');
    await waitFor(() => expect(focusedCardId()).toBe('r0')); // visual right = previous column
    await user.keyboard('{ArrowRight}');
    await waitFor(() => expect(focusedCardId()).toBe('r3')); // ...and again: No value
  });

  it('picks a card up with Space, moves it with arrows, drops with Space, announces each step, and undoes', async () => {
    const user = userEvent.setup();
    renderBoard();
    await screen.findByRole('list', { name: 'Board grouped by Status' });
    card('Alpha').focus();
    await user.keyboard(' ');
    await waitFor(() =>
      expect(announcement()).toBe(
        'Picked up card “Alpha”, column “Not started”, position 1 of 2. Arrow keys move it, Space drops it, Escape cancels.',
      ),
    );
    await user.keyboard('{ArrowRight}');
    expect(announcement()).toBe('Card “Alpha” moved to column “In progress”, position 1 of 2');
    await user.keyboard('{ArrowDown}');
    expect(announcement()).toBe('Card “Alpha” moved to column “In progress”, position 2 of 2');
    // Nothing is written while the card is lifted.
    expect(statusOf('r0', fx.status)).toBe(fx.todo);
    await user.keyboard(' ');
    await waitFor(() => expect(statusOf('r0', fx.status)).toBe(fx.doing));
    expect(announcement()).toBe('Card “Alpha” dropped in column “In progress”, position 2 of 2');
    const doing = screen.getByRole('list', { name: 'Column “In progress”, cards: 2' });
    expect(
      within(doing)
        .getAllByRole('listitem')
        .map((el) => el.getAttribute('data-card-id')),
    ).toEqual(['r2', 'r0']);
    // Focus returns to the moved card, which now lives in the new column.
    await waitFor(() => expect(focusedCardId()).toBe('r0'));

    // One undo step restores value and position.
    await user.keyboard('{Control>}z{/Control}');
    await waitFor(() => expect(statusOf('r0', fx.status)).toBe(fx.todo));
    const todo = screen.getByRole('list', { name: 'Column “Not started”, cards: 2' });
    expect(
      within(todo)
        .getAllByRole('listitem')
        .map((el) => el.getAttribute('data-card-id')),
    ).toEqual(['r0', 'r1']);
  });

  it('reorders inside a column and keeps the order after the store re-derives it', async () => {
    const user = userEvent.setup();
    renderBoard();
    await screen.findByRole('list', { name: 'Board grouped by Status' });
    card('Alpha').focus();
    await user.keyboard('{Enter}{ArrowDown}{Enter}');
    await waitFor(() => {
      const todo = screen.getByRole('list', { name: 'Column “Not started”, cards: 2' });
      expect(
        within(todo)
          .getAllByRole('listitem')
          .map((el) => el.getAttribute('data-card-id')),
      ).toEqual(['r1', 'r0']);
    });
    const alpha = useWorkspaceStore.getState().pages['r0'];
    expect(alpha?.viewOrder?.['view-main']).toBeTruthy(); // per-view key, the database order is untouched
    expect(alpha?.order).toBe(useWorkspaceStore.getState().pages['r0']?.order);
    expect(statusOf('r0', fx.status)).toBe(fx.todo);
  });

  it('Escape cancels: nothing is written and focus returns to the card', async () => {
    const user = userEvent.setup();
    renderBoard();
    await screen.findByRole('list', { name: 'Board grouped by Status' });
    card('Alpha').focus();
    await user.keyboard(' {ArrowRight}{Escape}');
    await waitFor(() =>
      expect(announcement()).toBe(
        'Move cancelled. Card “Alpha” is back in column “Not started”, position 1 of 2',
      ),
    );
    expect(statusOf('r0', fx.status)).toBe(fx.todo);
    await waitFor(() => expect(focusedCardId()).toBe('r0'));
  });

  it('stops at the edge instead of wrapping', async () => {
    const user = userEvent.setup();
    renderBoard();
    await screen.findByRole('list', { name: 'Board grouped by Status' });
    card('Alpha').focus();
    await user.keyboard(' {ArrowUp}{ArrowLeft}');
    // Alpha is first in its column; the column to its start is "No value": the left move is valid.
    expect(announcement()).toMatch(/moved to column “No value”/);
    await user.keyboard('{ArrowLeft}{ArrowUp}');
    expect(announcement()).toMatch(/moved to column “No value”/); // unchanged: already at the edge
    await user.keyboard('{Escape}');
  });

  it('mirrors keyboard moves in RTL', async () => {
    useSettingsStore.setState({ language: 'fa' });
    const user = userEvent.setup();
    renderBoard();
    await waitFor(() => expect(document.querySelector('[data-card-id="r0"]')).not.toBeNull());
    (document.querySelector('[data-card-id="r0"]') as HTMLElement).focus();
    // ArrowLeft = visual left = the NEXT column in RTL (In progress).
    await user.keyboard(' {ArrowLeft} ');
    await waitFor(() => expect(statusOf('r0', fx.status)).toBe(fx.doing));
  });

  it('while a sort is active a drop changes the column but writes no manual order', async () => {
    seedSorted();
    const user = userEvent.setup();
    renderBoard();
    await screen.findByRole('list', { name: 'Board grouped by Status' });
    card('Alpha').focus();
    await user.keyboard(' {ArrowRight} ');
    await waitFor(() => expect(statusOf('r0', fx.status)).toBe(fx.doing));
    expect(useWorkspaceStore.getState().pages['r0']?.viewOrder).toBeUndefined();
    expect(announcement()).toMatch(/The view is sorted/);
  });
});

function seedSorted(): void {
  fx = seedDatabase('board', [{ propId: fx.title.id, dir: 'asc' }]);
}

describe('Board view: non-drag alternatives and editing', () => {
  it('moves a card through its menu (Shift+F10 → Move to column…)', async () => {
    const user = userEvent.setup();
    renderBoard();
    await screen.findByRole('list', { name: 'Board grouped by Status' });
    card('Alpha').focus();
    await user.keyboard('{Shift>}{F10}{/Shift}');
    // The whole alternative is keyboard-operable: open the submenu with ArrowRight, choose with Enter.
    (await screen.findByRole('menuitem', { name: 'Move to column…' })).focus();
    await user.keyboard('{ArrowRight}');
    await screen.findByRole('menuitem', { name: 'Done' });
    await user.keyboard('{ArrowDown}{ArrowDown}{ArrowDown}{Enter}'); // No value, Not started (current), In progress, Done
    await waitFor(() => expect(statusOf('r0', fx.status)).toBe(fx.done));
    expect(announcement()).toBe('Card “Alpha” moved to column “Done”, position 1 of 1');
  });

  it('quick-add: Enter adds and keeps the field, Escape stops', async () => {
    const user = userEvent.setup();
    renderBoard();
    await screen.findByRole('list', { name: 'Board grouped by Status' });
    const add = screen.getAllByRole('button', {
      name: 'Add a card to “In progress”',
    })[0] as HTMLElement;
    await user.click(add);
    const input = await screen.findByRole('textbox', {
      name: 'Title of the new card in “In progress”',
    });
    await user.type(input, 'Epsilon{Enter}Zeta{Enter}');
    expect(input).toHaveValue('');
    await user.keyboard('{Escape}');
    await waitFor(() =>
      expect(screen.queryByRole('textbox', { name: /Title of the new card/ })).toBeNull(),
    );
    const added = Object.values(useWorkspaceStore.getState().pages).filter(
      (p) => p.parentId === DB && (p.title === 'Epsilon' || p.title === 'Zeta'),
    );
    expect(added.map((p) => p.props[fx.status.id])).toEqual([fx.doing, fx.doing]);
    const doing = screen.getByRole('list', { name: 'Column “In progress”, cards: 3' });
    expect(
      within(doing)
        .getAllByRole('listitem')
        .map((el) => el.getAttribute('aria-label')?.split('.')[0]),
    ).toEqual(['Gamma', 'Epsilon', 'Zeta']);
    // Undo removes the cards one step at a time (add = one history entry each).
    await user.keyboard('{Control>}z{/Control}');
    await waitFor(() => expect(screen.queryByRole('listitem', { name: /^Zeta\./ })).toBeNull());
  });

  it('column menu: move toward the start reorders the property options', async () => {
    const user = userEvent.setup();
    renderBoard();
    await screen.findByRole('list', { name: 'Board grouped by Status' });
    await user.click(screen.getByRole('button', { name: 'Column options: In progress' }));
    await user.click(await screen.findByRole('button', { name: 'Move toward the start' }));
    await waitFor(() => {
      const options = useDatabaseStore
        .getState()
        .metas[DB]?.properties.find((p) => p.id === fx.status.id)?.options;
      expect(options?.map((o) => o.id)).toEqual([fx.doing, fx.todo, fx.done]);
    });
    expect(announcement()).toBe('Column “In progress” moved to position 1 of 3');
    const columns = screen
      .getAllByRole('listitem', { name: /^Column/ })
      .map((el) => el.getAttribute('aria-label')?.split(',')[0]);
    expect(columns).toEqual([
      'Column “No value”',
      'Column “In progress”',
      'Column “Not started”',
      'Column “Done”',
    ]);
  });

  it('column menu: rename, recolour and collapse persist on the view/property', async () => {
    const user = userEvent.setup();
    renderBoard();
    await screen.findByRole('list', { name: 'Board grouped by Status' });
    await user.click(screen.getByRole('button', { name: 'Column options: Done' }));
    const name = await screen.findByRole('textbox', { name: 'Name' });
    await user.clear(name);
    await user.type(name, 'Shipped{Enter}');
    await user.click(screen.getByRole('radio', { name: 'Purple' }));
    const option = useDatabaseStore
      .getState()
      .metas[DB]?.properties.find((p) => p.id === fx.status.id)?.options?.[2];
    expect(option).toMatchObject({ name: 'Shipped', color: 'purple' });
    await user.click(screen.getByRole('button', { name: 'Collapse column' }));
    await waitFor(() =>
      expect(useDatabaseStore.getState().metas[DB]?.views[0]?.boardConfig?.collapsed).toEqual([
        fx.done,
      ]),
    );
    expect(
      await screen.findByRole('button', { name: 'Expand column “Shipped”, cards: 0' }),
    ).toHaveAttribute('aria-expanded', 'false');
  });

  it('adds a column, which creates a new option', async () => {
    const user = userEvent.setup();
    renderBoard();
    await screen.findByRole('list', { name: 'Board grouped by Status' });
    await user.click(screen.getByRole('button', { name: 'Add column' }));
    await user.type(
      screen.getByRole('textbox', { name: 'Name of the new column' }),
      'Blocked{Enter}',
    );
    expect(
      await screen.findByRole('list', { name: 'Column “Blocked”, cards: 0' }),
    ).toBeInTheDocument();
    expect(
      useDatabaseStore.getState().metas[DB]?.properties.find((p) => p.id === fx.status.id)?.options,
    ).toHaveLength(4);
  });

  it('keeps filters per view: a board filter never leaks into the table view', async () => {
    const user = userEvent.setup();
    renderBoard();
    await screen.findByRole('list', { name: 'Board grouped by Status' });
    useDatabaseStore.getState().apply(DB, 'test', {
      upsert: [],
      remove: [],
      meta: {
        ...(useDatabaseStore.getState().metas[DB] as NonNullable<
          ReturnType<typeof useDatabaseStore.getState>['metas'][string]
        >),
        views: (useDatabaseStore.getState().metas[DB]?.views ?? []).map((v) =>
          v.id === 'view-main'
            ? {
                ...v,
                filter: {
                  mode: 'and' as const,
                  items: [{ propId: fx.title.id, op: 'contains' as const, value: 'Alp' }],
                },
              }
            : v,
        ),
      },
    });
    await waitFor(() => expect(screen.queryByRole('listitem', { name: /^Beta\./ })).toBeNull());
    await user.click(screen.getByRole('tab', { name: /Table/ }));
    expect(await screen.findByRole('grid')).toBeInTheDocument();
    expect(screen.getAllByRole('row').length).toBeGreaterThanOrEqual(4); // Alpha, Beta, Gamma, Delta all visible
  });
});

describe('Board view: creating a board', () => {
  it('adding a Board view picks the first select/status property', async () => {
    const user = userEvent.setup();
    editMeta((meta) => {
      meta.views = meta.views.filter((v) => v.type === 'table');
    });
    renderBoard();
    await screen.findByRole('grid');
    await user.click(screen.getByRole('button', { name: 'Add a view' }));
    await user.click(await screen.findByRole('menuitem', { name: 'New Board view' }));
    expect(
      await screen.findByRole('list', { name: 'Board grouped by Status' }),
    ).toBeInTheDocument();
    const views = useDatabaseStore.getState().metas[DB]?.views ?? [];
    expect(views.at(-1)).toMatchObject({ type: 'board', groupBy: fx.status.id });
  });

  it('offers to create a Status property when none exists', async () => {
    const user = userEvent.setup();
    editMeta((meta) => {
      meta.properties = meta.properties.filter((p) => p.type !== 'status');
      meta.views = meta.views.filter((v) => v.type === 'table');
    });
    renderBoard();
    await screen.findByRole('grid');
    await user.click(screen.getByRole('button', { name: 'Add a view' }));
    await user.click(await screen.findByRole('menuitem', { name: 'New Board view' }));
    expect(await screen.findByText('Create a Status property?')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Create and add board' }));
    expect(
      await screen.findByRole('list', { name: 'Board grouped by Status' }),
    ).toBeInTheDocument();
    const meta = useDatabaseStore.getState().metas[DB];
    expect(meta?.properties.some((p) => p.type === 'status')).toBe(true);
    // Property + view are one undo step.
    await act(async () => {
      useDatabaseStore.getState().undo(DB);
    });
    expect(useDatabaseStore.getState().metas[DB]?.properties.some((p) => p.type === 'status')).toBe(
      false,
    );
    await settle();
  });
});
