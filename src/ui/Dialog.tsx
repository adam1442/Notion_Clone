import * as Radix from '@radix-ui/react-dialog';
import { X } from 'lucide-react';
import type { ReactNode } from 'react';
import styles from './Dialog.module.css';
import { cx } from './cx';
import { IconButton } from './IconButton';
import { InertApp } from './InertApp';
import { glassClass } from './glass/GlassSurface';

export interface DialogContentProps {
  title: string;
  /** Required: gives the dialog an accessible description (rule 6). */
  description: string;
  closeLabel: string;
  children: ReactNode;
  size?: 'sm' | 'md' | 'lg';
  hideDescription?: boolean;
}

function Content({
  title,
  description,
  closeLabel,
  children,
  size = 'md',
  hideDescription,
}: DialogContentProps) {
  return (
    <Radix.Portal>
      <Radix.Overlay className={cx(styles['overlay'], 'glass-dim')} />
      <Radix.Content
        className={cx(styles['content'], styles[size], glassClass('strong', 3))}
        data-glass-sheet=""
      >
        <header className={styles['header']}>
          <div>
            <Radix.Title className={styles['title']}>{title}</Radix.Title>
            <Radix.Description className={cx(styles['description'], hideDescription && 'sr-only')}>
              {description}
            </Radix.Description>
          </div>
          <Radix.Close asChild>
            <IconButton label={closeLabel} size="sm" tooltip={false}>
              <X size={16} aria-hidden="true" />
            </IconButton>
          </Radix.Close>
        </header>
        <div className={styles['body']}>{children}</div>
        <InertApp />
      </Radix.Content>
    </Radix.Portal>
  );
}

export const Dialog = { Root: Radix.Root, Trigger: Radix.Trigger, Close: Radix.Close, Content };
