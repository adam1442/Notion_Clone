import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { databaseRepo } from '@/core/repo/databaseRepo';
import { pageRepo } from '@/core/repo/pageRepo';
import { useDatabaseStore } from '@/store/databaseStore';
import { useSettingsStore } from '@/store/settingsStore';
import { useUiStore } from '@/store/uiStore';
import { useWorkspaceStore } from '@/store/workspaceStore';
import { expectNoA11yViolations } from '@/test/axe';
import { DB, seedDatabase, statusOf, type Fixture } from '@/test/databaseFixture';
import { DatabaseView } from '../DatabaseView';

let fx: Fixture;
const renderList = () =>
  render(
    <MemoryRouter>
      <DatabaseView databaseId={DB} />
    </MemoryRouter>,
  );
const row = (title: string): HTMLElement =>
  screen.getByRole('listitem', { name: new RegExp(`^${title}$`) });
const ids = (list: HTMLElement): (string | null)[] =>
  within(list)
    .getAllByRole('listitem')
    .map((el) => el.getAttribute('data-row-id'));
const focusedRow = (): string | null => document.activeElement?.getAttribute('data-row-id') ?? null;

beforeAll(() => {
  Element.prototype.scrollIntoView = vi.fn();
});

beforeEach(async () => {
  localStorage.clear();
  useSettingsStore.setState({
    language: 'en',
    calendar: 'gregorian',
    digits: 'latin',
    rowOpen: 'peek',
  });
  useUiStore.setState({ toasts: [], announcement: { text: '', n: 0 } });
  await pageRepo.clear();
  await databaseRepo.clear();
});

describe('List view', () => {
  it('renders rows with roving tabindex and passes axe', async () => {
    fx = seedDatabase('list');
    const { container } = renderList();
    const list = await screen.findByRole('list', { name: 'List' });
    expect(ids(list)).toEqual(['r0', 'r1', 'r2', 'r3']);
    expect(document.querySelectorAll('[data-row-id][tabindex="0"]')).toHaveLength(1);
    await expectNoA11yViolations(container);
  });

  it('navigates with arrows, renames with F2 (Enter commits, Escape cancels)', async () => {
    fx = seedDatabase('list');
    const user = userEvent.setup();
    renderList();
    await screen.findByRole('list', { name: 'List' });
    row('Alpha').focus();
    await user.keyboard('{ArrowDown}');
    await waitFor(() => expect(focusedRow()).toBe('r1'));
    await user.keyboard('{F2}');
    const input = await screen.findByRole('textbox', { name: 'New title for “Beta”' });
    await user.clear(input);
    await user.type(input, 'Bravo{Enter}');
    await waitFor(() => expect(useWorkspaceStore.getState().pages['r1']?.title).toBe('Bravo'));
    await waitFor(() => expect(focusedRow()).toBe('r1'));
    await user.keyboard('{F2}x{Escape}');
    expect(useWorkspaceStore.getState().pages['r1']?.title).toBe('Bravo');
  });

  it('Alt+Arrow reorders with a per-view key and announces the new position', async () => {
    fx = seedDatabase('list');
    const user = userEvent.setup();
    renderList();
    const list = await screen.findByRole('list', { name: 'List' });
    row('Alpha').focus();
    await user.keyboard('{Alt>}{ArrowDown}{/Alt}');
    await waitFor(() => expect(ids(list)).toEqual(['r1', 'r0', 'r2', 'r3']));
    expect(useUiStore.getState().announcement.text).toBe('“Alpha” moved to position 2 of 4');
    const pages = useWorkspaceStore.getState().pages;
    expect(pages['r0']?.viewOrder?.['view-main']).toBeTruthy();
    expect(pages['r1']?.viewOrder).toBeUndefined(); // exactly one record written
  });

  it('does not reorder under a sort and says so', async () => {
    fx = seedDatabase('list', [{ propId: '', dir: 'asc' }]);
    fx.view.sorts = [];
    useDatabaseStore.setState((s) => {
      const view = s.metas[DB]?.views[0];
      if (view) view.sorts = [{ propId: fx.title.id, dir: 'asc' }];
    });
    const user = userEvent.setup();
    renderList();
    await screen.findByRole('list', { name: 'List' });
    row('Alpha').focus();
    await user.keyboard('{Alt>}{ArrowDown}{/Alt}');
    expect(useUiStore.getState().announcement.text).toBe(
      'Items are sorted by the view and cannot be reordered by hand.',
    );
    expect(useWorkspaceStore.getState().pages['r0']?.viewOrder).toBeUndefined();
  });

  it('grouped: sections are collapsible and Alt+Arrow crosses the group border (sets the value)', async () => {
    fx = seedDatabase('listGrouped');
    const user = userEvent.setup();
    renderList();
    await screen.findByRole('list', { name: 'Group “Not started”, items: 2' });
    row('Beta').focus();
    await user.keyboard('{Alt>}{ArrowDown}{/Alt}');
    await waitFor(() => expect(statusOf('r1', fx.status)).toBe(fx.doing));
    expect(useUiStore.getState().announcement.text).toBe(
      '“Beta” moved to group “In progress”, position 1 of 2',
    );
    const toggle = screen.getByRole('button', { name: 'In progress, items: 2' });
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    await user.click(toggle);
    await waitFor(() =>
      expect(useDatabaseStore.getState().metas[DB]?.views[0]?.listConfig?.collapsed).toEqual([
        fx.doing,
      ]),
    );
    expect(screen.queryByRole('list', { name: /Group “In progress”/ })).toBeNull();
    expect(screen.getByRole('button', { name: 'In progress, items: 2' })).toHaveAttribute(
      'aria-expanded',
      'false',
    );
  });

  it('shows a friendly empty state with a call to action', async () => {
    fx = seedDatabase('list');
    useWorkspaceStore.setState((s) => ({
      pages: Object.fromEntries(Object.entries(s.pages).filter(([, p]) => p.parentId !== DB)),
    }));
    const user = userEvent.setup();
    renderList();
    expect(await screen.findByText('This list is empty')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'New item' }));
    expect(await screen.findByRole('textbox', { name: /New title for/ })).toBeInTheDocument();
  });
});
