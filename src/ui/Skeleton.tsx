import type { CSSProperties } from 'react';
import styles from './Skeleton.module.css';
import { cx } from './cx';

export interface SkeletonProps {
  width?: CSSProperties['inlineSize'];
  height?: CSSProperties['blockSize'];
  className?: string;
}

/** Purely decorative placeholder: hidden from assistive tech (the container announces loading). */
export function Skeleton({ width = '100%', height = 14, className }: SkeletonProps) {
  return (
    <div
      aria-hidden="true"
      className={cx(styles['skeleton'], className)}
      style={{ inlineSize: width, blockSize: height }}
    />
  );
}
