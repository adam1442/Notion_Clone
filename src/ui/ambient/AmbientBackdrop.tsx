import type { CSSProperties } from 'react';
import { useMatch } from 'react-router-dom';
import styles from './AmbientBackdrop.module.css';
import { useAmbientHue } from './useAmbientHue';

/**
 * The thing the glass refracts. Four huge low-chroma colour fields drifting very slowly (transforms
 * only). It sits BEHIND the app shell; long-form text is never placed on it directly (the content
 * layer is an opaque paper sheet). Hidden entirely when glass is off or the user disabled it.
 */
export function AmbientBackdrop() {
  const pageId = useMatch('/p/:id')?.params['id'];
  const hue = useAmbientHue(pageId);
  return (
    <div
      className={styles['root']}
      aria-hidden="true"
      data-ambient-canvas
      data-print-hide
      style={{ '--ambient-hue': Math.round(hue) } as CSSProperties}
    >
      <span className={styles['a']} />
      <span className={styles['b']} />
      <span className={styles['c']} />
      <span className={styles['d']} />
    </div>
  );
}
