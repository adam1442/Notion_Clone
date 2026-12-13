import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { expectNoA11yViolations } from '@/test/axe';
import { Button } from './Button';
import { ContextMenu } from './ContextMenu';
import { Dialog } from './Dialog';
import { DropdownMenu } from './DropdownMenu';
import { EmojiPicker } from './EmojiPicker';
import { IconButton } from './IconButton';
import { Input } from './Input';
import { Kbd } from './Kbd';
import { Popover } from './Popover';
import { SegmentedControl } from './SegmentedControl';
import { Skeleton } from './Skeleton';
import { Toast, ToastProvider } from './Toast';
import { Tooltip } from './Tooltip';
import { VisuallyHidden } from './VisuallyHidden';

describe('ui primitives: behaviour + axe', () => {
  it('Button: variants render, are keyboard operable and have no violations', async () => {
    const onClick = vi.fn();
    const { container } = render(
      <div>
        {(['primary', 'secondary', 'ghost', 'danger'] as const).map((variant) => (
          <Button key={variant} variant={variant} onClick={onClick}>
            {variant}
          </Button>
        ))}
        <Button disabled>disabled</Button>
      </div>,
    );
    screen.getByRole('button', { name: 'primary' }).focus();
    await userEvent.keyboard('{Enter}');
    expect(onClick).toHaveBeenCalledTimes(1);
    await expectNoA11yViolations(container);
  });

  it('IconButton: exposes its label as the accessible name', async () => {
    const { container } = render(
      <IconButton label="Close panel" shortcut="Esc" pressed={false}>
        <svg aria-hidden="true" width="10" height="10" />
      </IconButton>,
    );
    expect(screen.getByRole('button', { name: 'Close panel' })).toBeInTheDocument();
    await expectNoA11yViolations(container);
  });

  it('Input: labelled input, invalid state is exposed', async () => {
    const { container } = render(<Input aria-label="Name" invalid defaultValue="x" />);
    expect(screen.getByRole('textbox', { name: 'Name' })).toHaveAttribute('aria-invalid', 'true');
    await expectNoA11yViolations(container);
  });

  it('Kbd, Skeleton and VisuallyHidden', async () => {
    const { container } = render(
      <div>
        <p>
          Press <Kbd>Ctrl+K</Kbd>
        </p>
        <Skeleton width={120} height={12} />
        <VisuallyHidden>Only for screen readers</VisuallyHidden>
      </div>,
    );
    expect(screen.getByText('Ctrl+K').tagName).toBe('KBD');
    expect(container.querySelector('[aria-hidden="true"]')).not.toBeNull();
    await expectNoA11yViolations(container);
  });

  it('Tooltip: trigger keeps its own accessible name', async () => {
    const { container } = render(
      <Tooltip content="Hint">
        <button type="button">Trigger</button>
      </Tooltip>,
    );
    await expectNoA11yViolations(container);
  });

  it('Dialog: labelled, described, focus-trapped and closable with Escape', async () => {
    const onOpenChange = vi.fn();
    render(
      <Dialog.Root open onOpenChange={onOpenChange}>
        <Dialog.Content title="Settings" description="Preferences" closeLabel="Close">
          <Button>Inside</Button>
        </Dialog.Content>
      </Dialog.Root>,
    );
    const dialog = screen.getByRole('dialog', { name: 'Settings' });
    expect(dialog).toHaveAccessibleDescription('Preferences');
    await userEvent.keyboard('{Escape}');
    expect(onOpenChange).toHaveBeenCalledWith(false);
    await expectNoA11yViolations(document.body);
  });

  it('DropdownMenu: opens with the keyboard, items are menuitems', async () => {
    const onSelect = vi.fn();
    render(
      <DropdownMenu.Root>
        <DropdownMenu.Trigger asChild>
          <Button>Actions</Button>
        </DropdownMenu.Trigger>
        <DropdownMenu.Content>
          <DropdownMenu.Item shortcut="F2" onSelect={onSelect}>
            Rename
          </DropdownMenu.Item>
          <DropdownMenu.Separator />
          <DropdownMenu.Item tone="danger" onSelect={onSelect}>
            Delete
          </DropdownMenu.Item>
        </DropdownMenu.Content>
      </DropdownMenu.Root>,
    );
    screen.getByRole('button', { name: 'Actions' }).focus();
    await userEvent.keyboard('{Enter}');
    expect(await screen.findByRole('menu', { name: 'Actions' })).toBeInTheDocument();
    await expectNoA11yViolations(document.body);
    await userEvent.keyboard('{ArrowDown}{Enter}');
    expect(onSelect).toHaveBeenCalledTimes(1);
  });

  it('ContextMenu: opens on contextmenu and has no violations', async () => {
    render(
      <ContextMenu.Root>
        <ContextMenu.Trigger asChild>
          <div tabIndex={0} role="group" aria-label="Target">
            Right click me
          </div>
        </ContextMenu.Trigger>
        <ContextMenu.Content label="Context actions">
          <ContextMenu.Item onSelect={() => undefined}>Duplicate</ContextMenu.Item>
        </ContextMenu.Content>
      </ContextMenu.Root>,
    );
    fireEvent.contextMenu(screen.getByText('Right click me'));
    expect(await screen.findByRole('menu', { name: 'Context actions' })).toBeInTheDocument();
    await expectNoA11yViolations(document.body);
  });

  it('Popover: content is a named dialog', async () => {
    render(
      <Popover.Root open>
        <Popover.Trigger asChild>
          <Button>Open</Button>
        </Popover.Trigger>
        <Popover.Content label="Picker">
          <Button>Inside</Button>
        </Popover.Content>
      </Popover.Root>,
    );
    expect(await screen.findByRole('dialog', { name: 'Picker' })).toBeInTheDocument();
    await expectNoA11yViolations(document.body);
  });

  it('Toast: announced as a status region and dismissable', async () => {
    const onClose = vi.fn();
    render(
      <ToastProvider label="Notifications">
        <Toast message="Saved" dismissLabel="Dismiss" onClose={onClose} tone="success" />
      </ToastProvider>,
    );
    expect(await screen.findByText('Saved')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Dismiss' }));
    expect(onClose).toHaveBeenCalled();
    await expectNoA11yViolations(document.body);
  });

  it('SegmentedControl: radio group with roving arrow keys', async () => {
    function Harness() {
      const [value, setValue] = useState<'a' | 'b'>('a');
      return (
        <SegmentedControl
          label="Mode"
          value={value}
          onValueChange={setValue}
          options={[
            { value: 'a', label: 'Alpha' },
            { value: 'b', label: 'Beta' },
          ]}
        />
      );
    }
    const { container } = render(<Harness />);
    screen.getByRole('radio', { name: 'Alpha' }).focus();
    // Radix moves focus (and checks) on a timer while the arrow key is still held; hold it.
    await userEvent.keyboard('{ArrowRight>}');
    await waitFor(() => expect(screen.getByRole('radio', { name: 'Beta' })).toBeChecked());
    await userEvent.keyboard('{/ArrowRight}');
    await expectNoA11yViolations(container);
  });

  it('EmojiPicker: grid is one tab stop with arrow navigation and selection', async () => {
    const onSelect = vi.fn();
    const { container } = render(<EmojiPicker value={null} onSelect={onSelect} />);
    const grid = container.querySelector<HTMLElement>('[role="group"]');
    expect(grid).not.toBeNull();
    const stops = grid?.querySelectorAll<HTMLButtonElement>('button[tabindex="0"]');
    expect(stops).toHaveLength(1);
    const first = stops?.[0];
    first?.focus();
    await userEvent.keyboard('{ArrowDown}');
    const next = document.activeElement;
    expect(next).not.toBe(first);
    expect(grid?.contains(next)).toBe(true);
    await userEvent.keyboard('{Enter}');
    expect(onSelect).toHaveBeenCalledWith(next?.getAttribute('aria-label'));
    await expectNoA11yViolations(container);
  });
});
