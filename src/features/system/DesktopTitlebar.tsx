import { useEffect } from 'react';
import { Minus, Square, X } from 'lucide-react';
import { useT } from '@/i18n/useT';
import { platform } from '@/platform';
import styles from './DesktopTitlebar.module.css';

/** Native-feeling frameless chrome; OS caption controls remain at the physical top-right in RTL. */
export function DesktopTitlebar() {
  const t = useT();
  useEffect(() => {
    if (!platform.isDesktop) return;
    void platform.showMainWindow();
    document.documentElement.classList.remove('desktop-booting');
  }, []);
  if (!platform.isDesktop) return null;

  return (
    <header className={styles['bar']}>
      <div
        className={styles['drag']}
        data-tauri-drag-region
        onDoubleClick={() => void platform.toggleMaximizeWindow()}
      >
        <span className={styles['brand']} aria-hidden="true">
          <svg viewBox="0 0 24 24" focusable="false">
            <path d="M5 4h14v3H8v3h9v3H8v7H5z" fill="currentColor" />
          </svg>
        </span>
        <span className={styles['name']}>{t('desktop.appName')}</span>
        <span className={styles['separator']} aria-hidden="true" />
        <span className={styles['hint']}>{t('desktop.localWorkspace')}</span>
      </div>
      <div className={styles['controls']}>
        <button
          type="button"
          aria-label={t('desktop.minimize')}
          onClick={() => void platform.minimizeWindow()}
        >
          <Minus size={14} aria-hidden="true" />
        </button>
        <button
          type="button"
          aria-label={t('desktop.toggleMaximize')}
          onClick={() => void platform.toggleMaximizeWindow()}
        >
          <Square size={12} aria-hidden="true" />
        </button>
        <button
          type="button"
          className={styles['close']}
          aria-label={t('desktop.close')}
          onClick={() => void platform.closeWindow()}
        >
          <X size={15} aria-hidden="true" />
        </button>
      </div>
    </header>
  );
}
