import * as Radix from '@radix-ui/react-dropdown-menu';
import { Check, ChevronRight } from 'lucide-react';
import type { ReactNode } from 'react';
import styles from './menu.module.css';
import { glassClass } from './glass/GlassSurface';
import { cx } from './cx';
import { InertApp } from './InertApp';
import type { MenuItemProps } from './menuTypes';

/** Radix names the menu after its trigger (aria-labelledby), so no separate label is needed. */
function Content({
  children,
  onCloseAutoFocus,
}: {
  children: ReactNode;
  /** Lets a caller send focus somewhere other than the trigger (e.g. back into an editor). */
  onCloseAutoFocus?: (event: Event) => void;
}) {
  return (
    <Radix.Portal>
      <Radix.Content
        className={cx(styles['content'], glassClass('strong', 2))}
        align="start"
        sideOffset={6}
        collisionPadding={8}
        onCloseAutoFocus={onCloseAutoFocus}
      >
        <InertApp />
        {children}
      </Radix.Content>
    </Radix.Portal>
  );
}

function Item({ icon, shortcut, tone = 'default', disabled, onSelect, children }: MenuItemProps) {
  return (
    <Radix.Item
      className={cx(styles['item'], tone === 'danger' && styles['danger'])}
      disabled={disabled}
      onSelect={() => onSelect()}
    >
      {icon ? <span className={styles['icon']}>{icon}</span> : null}
      {children}
      {shortcut ? <span className={styles['shortcut']}>{shortcut}</span> : null}
    </Radix.Item>
  );
}

function Separator() {
  return <Radix.Separator className={styles['separator']} />;
}

function Label({ children }: { children: ReactNode }) {
  return <Radix.Label className={styles['label']}>{children}</Radix.Label>;
}

function SubTrigger({ icon, children }: { icon?: ReactNode; children: ReactNode }) {
  return (
    <Radix.SubTrigger className={styles['item']}>
      {icon ? <span className={styles['icon']}>{icon}</span> : null}
      {children}
      <ChevronRight size={14} aria-hidden="true" className={cx(styles['shortcut'], 'flip-rtl')} />
    </Radix.SubTrigger>
  );
}

function SubContent({ children }: { children: ReactNode }) {
  return (
    <Radix.Portal>
      <Radix.SubContent
        className={cx(styles['content'], glassClass('strong', 2))}
        sideOffset={4}
        alignOffset={-4}
        collisionPadding={8}
      >
        {children}
      </Radix.SubContent>
    </Radix.Portal>
  );
}

/** A menu item that shows a check mark when `checked` (used for the current choice). */
function CheckItem({
  checked,
  icon,
  onSelect,
  children,
}: {
  checked: boolean;
  icon?: ReactNode;
  onSelect: () => void;
  children: ReactNode;
}) {
  return (
    <Radix.CheckboxItem className={styles['item']} checked={checked} onSelect={() => onSelect()}>
      {icon ? <span className={styles['icon']}>{icon}</span> : null}
      {children}
      <Radix.ItemIndicator className={styles['shortcut']}>
        <Check size={14} aria-hidden="true" />
      </Radix.ItemIndicator>
    </Radix.CheckboxItem>
  );
}

export const DropdownMenu = {
  Root: Radix.Root,
  Sub: Radix.Sub,
  SubTrigger,
  SubContent,
  CheckItem,
  Trigger: Radix.Trigger,
  Content,
  Item,
  Separator,
  Label,
};
