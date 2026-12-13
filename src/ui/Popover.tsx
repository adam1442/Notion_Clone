import * as Radix from '@radix-ui/react-popover';
import type { ReactNode } from 'react';
import styles from './menu.module.css';
import { cx } from './cx';
import { glassClass } from './glass/GlassSurface';

export interface PopoverContentProps {
  /** Popover content is a dialog: it needs an accessible name. */
  label: string;
  children: ReactNode;
  className?: string;
  align?: 'start' | 'center' | 'end';
  /** Lets the owner decide where focus goes on close (e.g. back to a grid cell). */
  onCloseAutoFocus?: (event: Event) => void;
  onOpenAutoFocus?: (event: Event) => void;
}

function Content({
  label,
  children,
  className,
  align = 'start',
  onCloseAutoFocus,
  onOpenAutoFocus,
}: PopoverContentProps) {
  return (
    <Radix.Portal>
      <Radix.Content
        aria-label={label}
        className={cx(styles['content'], glassClass('strong', 2), className)}
        align={align}
        sideOffset={6}
        collisionPadding={8}
        onCloseAutoFocus={onCloseAutoFocus}
        onOpenAutoFocus={onOpenAutoFocus}
      >
        {children}
      </Radix.Content>
    </Radix.Portal>
  );
}

export const Popover = {
  Root: Radix.Root,
  Trigger: Radix.Trigger,
  Anchor: Radix.Anchor,
  Close: Radix.Close,
  Content,
};
