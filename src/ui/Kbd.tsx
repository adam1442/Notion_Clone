import type { HTMLAttributes } from 'react';
import styles from './Kbd.module.css';
import { cx } from './cx';

export function Kbd({ className, ...rest }: HTMLAttributes<HTMLElement>) {
  return <kbd className={cx(styles['kbd'], className)} {...rest} />;
}
