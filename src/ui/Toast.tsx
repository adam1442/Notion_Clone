import * as Radix from '@radix-ui/react-toast';
import { AlertTriangle, CheckCircle2, Info, X } from 'lucide-react';
import type { ReactNode } from 'react';
import styles from './Toast.module.css';
import { glassClass } from './glass/GlassSurface';
import { cx } from './cx';
import { IconButton } from './IconButton';

export function ToastProvider({ label, children }: { label: string; children: ReactNode }) {
  return (
    <Radix.Provider label={label} swipeDirection="right" duration={4500}>
      {children}
      <Radix.Viewport className={styles['viewport']} />
    </Radix.Provider>
  );
}

export interface ToastProps {
  message: string;
  tone?: 'info' | 'success' | 'danger';
  dismissLabel: string;
  onClose: () => void;
  /** Optional action button, e.g. Undo. Radix needs `altText` for screen readers. */
  action?: { label: string; onRun: () => void };
}

const ICONS = { info: Info, success: CheckCircle2, danger: AlertTriangle } as const;

export function Toast({ message, tone = 'info', dismissLabel, onClose, action }: ToastProps) {
  const Icon = ICONS[tone];
  return (
    <Radix.Root
      className={cx(styles['toast'], styles[tone], glassClass('strong', 2))}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <Icon size={16} aria-hidden="true" className={styles['icon']} />
      <Radix.Description className={styles['message']}>{message}</Radix.Description>
      {action ? (
        <Radix.Action asChild altText={action.label}>
          <button type="button" className={styles['action']} onClick={action.onRun}>
            {action.label}
          </button>
        </Radix.Action>
      ) : null}
      <Radix.Close asChild>
        <IconButton label={dismissLabel} size="sm" tooltip={false}>
          <X size={14} aria-hidden="true" />
        </IconButton>
      </Radix.Close>
    </Radix.Root>
  );
}
