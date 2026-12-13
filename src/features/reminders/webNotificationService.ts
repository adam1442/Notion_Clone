import type { NotificationPayload, NotificationService, NotifyPermission } from '@/core/reminders/types';

/**
 * Web implementation of `NotificationService` (Notification API). It deliberately has no knowledge of the
 * scheduler or the in-app centre. Phase 7's desktop shell provides another implementation of the same
 * interface and swaps it in `features/reminders/services.ts`; nothing else changes.
 * Foreground-only by nature: a plain web page cannot fire timers once its tab/PWA is closed, so reminders
 * that came due while the app was closed are delivered (marked "late") the next time it opens.
 */
function supported(): boolean {
  return typeof Notification === 'function';
}

export const webNotificationService: NotificationService = {
  kind: 'web',
  permission: (): NotifyPermission => (supported() ? Notification.permission : 'unsupported'),
  requestPermission: async (): Promise<NotifyPermission> => {
    if (!supported()) return 'unsupported';
    try {
      return await Notification.requestPermission();
    } catch {
      return Notification.permission;
    }
  },
  notify: async (payload: NotificationPayload): Promise<void> => {
    if (!supported() || Notification.permission !== 'granted') return;
    try {
      const note = new Notification(payload.title, {
        body: payload.body,
        tag: payload.reminderId,
        lang: document.documentElement.lang,
        dir: document.documentElement.dir === 'rtl' ? 'rtl' : 'ltr',
      });
      note.onclick = () => {
        window.focus();
        location.hash = `#/p/${payload.pageId}`;
        note.close();
      };
    } catch {
      /* some platforms only allow notifications from a service worker; the in-app centre still shows it */
    }
  },
};
