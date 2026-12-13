import { Keyboard, PanelLeftOpen } from 'lucide-react';
import type { ReactNode } from 'react';
import { useT } from '@/i18n/useT';
import { IconButton } from '@/ui/IconButton';
import { modKey } from '@/ui/platform';
import { useUiStore } from '@/store/uiStore';
import { glassClass } from '@/ui/glass';
import { NotificationBell } from '@/features/reminders/NotificationBell';
import styles from './PageView.module.css';

/** Top strip of the main region: re-opens the sidebar when collapsed, hosts the breadcrumb. */
export function TopBar({ children }: { children?: ReactNode }) {
  const t = useT();
  const open = useUiStore((s) => s.sidebarOpen);
  const setOpen = useUiStore((s) => s.setSidebarOpen);
  const setShortcutsOpen = useUiStore((s) => s.setShortcutsOpen);
  return (
    <div className={`${styles['topBar']} ${glassClass('strong', 1)}`} data-chrome data-print-hide>
      {open ? null : (
        <IconButton
          label={t('sidebar.expand')}
          shortcut={`${modKey()}\\`}
          onClick={() => setOpen(true)}
        >
          <PanelLeftOpen size={16} aria-hidden="true" className="flip-rtl" />
        </IconButton>
      )}
      {children}
      <NotificationBell />
      <IconButton
        label={t('ed.shortcuts.open')}
        shortcut={`${modKey()}/`}
        className={styles['topAction']}
        onClick={() => setShortcutsOpen(true)}
      >
        <Keyboard size={16} aria-hidden="true" />
      </IconButton>
    </div>
  );
}
