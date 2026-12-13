import * as Radix from '@radix-ui/react-context-menu';
import type { ReactNode } from 'react';
import styles from './menu.module.css';
import { glassClass } from './glass/GlassSurface';
import { cx } from './cx';
import { InertApp } from './InertApp';
import type { MenuItemProps } from './menuTypes';

function Content({ children, label }: { children: ReactNode; label: string }) {
  return (
    <Radix.Portal>
      <Radix.Content
        aria-label={label}
        className={cx(styles['content'], glassClass('strong', 2))}
        collisionPadding={8}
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

export const ContextMenu = {
  Root: Radix.Root,
  Trigger: Radix.Trigger,
  Content,
  Item,
  Separator,
  Label,
};
