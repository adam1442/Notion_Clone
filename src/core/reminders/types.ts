import type { ID } from '../model/types';

/** A reminder derived from content: a date mention or a date property that asked to be reminded. */
export interface Reminder {
  /** Stable across sessions (`m:<pageId>:<nodeId>` / `p:<rowId>:<propId>`), so "already fired" survives reloads. */
  id: string;
  pageId: ID;
  /** Text the user sees in the notification: the task/paragraph or row title. */
  title: string;
  /** When the thing is due (epoch ms, local time). */
  dueAt: number;
  /** When to notify: `dueAt` minus the chosen offset. */
  fireAt: number;
  source: 'mention' | 'property';
}

/** What a notification sink receives. */
export interface NotificationPayload {
  id: string;
  reminderId: string;
  pageId: ID;
  title: string;
  body: string;
  /** Epoch ms of delivery. */
  at: number;
  /** True when the reminder fired more than a minute after its time (the app was closed). */
  late: boolean;
}

export type NotifyPermission = 'granted' | 'denied' | 'default' | 'unsupported';

/**
 * The seam between the scheduler and the operating system. Phase 6B ships the web implementation
 * (Notification API); phase 7's desktop shell supplies a native one behind this same interface, so the
 * scheduler, the settings UI and the in-app notification centre never change. Nothing in `core/` may
 * touch `window`, so implementations live in `features/reminders/`.
 */
export interface NotificationService {
  /** Human-readable implementation name for diagnostics ("web", later "native"). */
  readonly kind: string;
  permission(): NotifyPermission;
  requestPermission(): Promise<NotifyPermission>;
  /** Must never throw: a failed OS notification must not stop the in-app one. */
  notify(payload: NotificationPayload): Promise<void>;
}
