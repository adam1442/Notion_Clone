import { Bell } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useT } from '@/i18n/useT';
import styles from '@/features/workflow/workflow.module.css';
import { useFeature } from '@/store/featuresStore';
import { useNotificationStore } from '@/store/notificationStore';
import { useSettingsStore } from '@/store/settingsStore';
import { formatDateTime } from '@/core/lib/date';
import { Button } from '@/ui/Button';
import { IconButton } from '@/ui/IconButton';
import { Popover } from '@/ui/Popover';
import { useState } from 'react';
import { notificationService } from './services';

/** In-app notification centre. Works without OS permission; the permission row only adds system banners. */
export function NotificationBell() {
  const t = useT();
  const enabled = useFeature('agenda');
  const navigate = useNavigate();
  const items = useNotificationStore((s) => s.items);
  const language = useSettingsStore((s) => s.language);
  const calendar = useSettingsStore((s) => s.calendar);
  const digits = useSettingsStore((s) => s.digits);
  const [permission, setPermission] = useState(() => notificationService.permission());
  if (!enabled) return null;
  const unread = items.filter((i) => !i.read).length;
  return (
    <Popover.Root onOpenChange={(open) => !open && useNotificationStore.getState().markAllRead()}>
      <Popover.Trigger asChild>
        <span className={styles['bellWrap']}>
          <IconButton label={t('notify.bell', { count: unread })}>
            <Bell size={16} aria-hidden="true" />
          </IconButton>
          {unread > 0 ? (
            <span className={styles['badgeCount']} aria-hidden="true">
              {unread > 9 ? '9+' : unread}
            </span>
          ) : null}
        </span>
      </Popover.Trigger>
      <Popover.Content label={t('notify.title')} align="end" className={styles['notifyPanel']}>
        {items.length === 0 ? (
          <p className={styles['muted']}>{t('notify.empty')}</p>
        ) : (
          <ul className={styles['notifyList']}>
            {items.map((item) => (
              <li key={item.id}>
                <Popover.Close asChild>
                  <button
                    type="button"
                    className={styles['notify']}
                    data-unread={!item.read || undefined}
                    aria-label={t('notify.open', { title: item.title })}
                    onClick={() => navigate(`/p/${item.pageId}`)}
                  >
                    <span dir="auto">{item.title}</span>
                    <span className={styles['versionMeta']}>
                      {[
                        t('notify.reminder'),
                        formatDateTime(item.at, { language, calendar, digits }),
                        item.late ? t('notify.late') : '',
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </span>
                  </button>
                </Popover.Close>
              </li>
            ))}
          </ul>
        )}
        {items.length > 0 ? (
          <Button size="sm" onClick={() => useNotificationStore.getState().clear()}>
            {t('notify.clear')}
          </Button>
        ) : null}
        {permission === 'default' ? (
          <Button
            size="sm"
            onClick={() => void notificationService.requestPermission().then(setPermission)}
          >
            {t('notify.permission.enable')}
          </Button>
        ) : (
          <p className={styles['muted']}>
            {permission === 'granted'
              ? t('notify.permission.granted')
              : permission === 'denied'
                ? t('notify.permission.denied')
                : t('notify.permission.unsupported')}
          </p>
        )}
      </Popover.Content>
    </Popover.Root>
  );
}
