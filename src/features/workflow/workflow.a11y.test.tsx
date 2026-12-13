import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { CaptureForm } from '@/features/capture/CaptureForm';
import { TabBar } from '@/features/tabs/TabBar';
import * as T from '@/core/tabs/tabs';
import { useTabsStore } from '@/store/tabsStore';
import { expectNoA11yViolations } from '@/test/axe';

describe('phase 6B surfaces: behaviour + axe', () => {
  beforeEach(() => {
    useTabsStore.setState({ state: T.createTabs('/', 'a') });
  });

  it('TabBar: ARIA tablist, roving focus, keyboard activation and no violations', async () => {
    useTabsStore.getState().update((s) => T.openTab(s, '/my-day', { id: 'b', activate: false }));
    const { container } = render(
      <MemoryRouter>
        <main id="main" />
        <TabBar />
      </MemoryRouter>,
    );
    const tablist = screen.getByRole('tablist');
    const tabs = screen.getAllByRole('tab');
    expect(tablist).toBeInTheDocument();
    expect(tabs).toHaveLength(2);
    expect(tabs[0]).toHaveAttribute('aria-selected', 'true');
    expect(tabs[0]).toHaveAttribute('tabindex', '0');
    expect(tabs[1]).toHaveAttribute('tabindex', '-1');
    await expectNoA11yViolations(container);

    tabs[0]?.focus();
    await userEvent.keyboard('{ArrowRight}');
    await waitFor(() => expect(useTabsStore.getState().state.activeId).toBe('b'));
  });

  it('TabBar: Delete closes a tab and keeps one tab alive', async () => {
    useTabsStore.getState().update((s) => T.openTab(s, '/p/x', { id: 'b' }));
    render(
      <MemoryRouter>
        <TabBar />
      </MemoryRouter>,
    );
    screen.getAllByRole('tab')[1]?.focus();
    await userEvent.keyboard('{Delete}');
    expect(useTabsStore.getState().state.tabs).toHaveLength(1);
  });

  it('CaptureForm: submits text and kind with Ctrl+Enter, keeps text on failure, no violations', async () => {
    const onSubmit = vi.fn().mockRejectedValueOnce(new Error('fail')).mockResolvedValue(undefined);
    const onDone = vi.fn();
    const { container } = render(<CaptureForm onSubmit={onSubmit} onDone={onDone} />);
    await expectNoA11yViolations(container);
    const field = screen.getByRole('textbox');
    await userEvent.type(field, 'buy milk @tomorrow');
    await userEvent.click(screen.getByRole('radio', { name: /./, checked: false }));
    field.focus();
    await userEvent.keyboard('{Control>}{Enter}{/Control}');
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(field).toHaveValue('buy milk @tomorrow');
    await userEvent.keyboard('{Control>}{Enter}{/Control}');
    await waitFor(() => expect(onDone).toHaveBeenCalledTimes(1));
    expect(onSubmit).toHaveBeenLastCalledWith('buy milk @tomorrow', 'todo');
  });
});
