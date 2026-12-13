import type { NotificationService } from '@/core/reminders/types';
import { webNotificationService } from './webNotificationService';

/**
 * The ONE place that decides which `NotificationService` the app uses. Phase 7 returns the native desktop
 * implementation here (when running inside the desktop shell); the scheduler, the in-app centre and the
 * permission UI only ever see the interface.
 */
export const notificationService: NotificationService = webNotificationService;
