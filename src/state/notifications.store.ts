import { create } from 'zustand';
import { uid } from '@/core/ids';
import { useSettings } from './settings.store';

export type NotificationKind = 'info' | 'success' | 'warning' | 'error';

export interface NotificationAction {
  label: string;
  run(): void;
}

export interface AppNotification {
  id: string;
  kind: NotificationKind;
  title: string;
  message?: string;
  actions?: NotificationAction[];
  /** 0 = sticky. Default: `notifications.seconds`. */
  timeoutMs?: number;
  /** Notification group (general | build | git | lsp | memory | project | search); drives per-group balloon toggles and grouping in the center. */
  group?: string;
  /** Stable key: when set, the toast offers “Don’t show again” and the choice is persisted in settings. */
  doNotShowAgain?: string;
  createdAt?: number;
}

interface NotificationsState {
  items: AppNotification[];
  history: AppNotification[];
  dismiss(id: string): void;
  clearHistory(): void;
  removeFromHistory(id: string): void;
}

export const useNotifications = create<NotificationsState>((set) => ({
  items: [],
  history: [],
  dismiss: (id) => set((s) => ({ items: s.items.filter((n) => n.id !== id) })),
  clearHistory: () => set({ history: [], items: [] }),
  removeFromHistory: (id) => set((s) => ({ history: s.history.filter((n) => n.id !== id), items: s.items.filter((n) => n.id !== id) })),
}));

/** Balloons on screen at once (older ones stay in the Notifications tool window). */
const MAX_VISIBLE = 3;
const MAX_HISTORY = 100;
const SUPPRESSED_KEY = 'notifications.suppressed';

const suppressed = (): string[] => {
  const v = useSettings.getState().values[SUPPRESSED_KEY];
  return Array.isArray(v) ? (v as string[]) : [];
};

export function suppressNotification(key: string): void {
  useSettings.getState().setValue(SUPPRESSED_KEY, Array.from(new Set([...suppressed(), key])));
}

export function notify(n: Omit<AppNotification, 'id'>): string {
  if (n.doNotShowAgain && suppressed().includes(n.doNotShowAgain)) return '';
  const item: AppNotification = { ...n, id: uid('toast'), createdAt: Date.now() };
  const v = useSettings.getState().values;
  const balloons = v['notifications.enabled'] !== false && (!n.group || v[`notifications.group.${n.group}`] !== false);
  useNotifications.setState((s) => ({
    items: balloons ? [...s.items, item].slice(-MAX_VISIBLE) : s.items,
    history: [item, ...s.history].slice(0, MAX_HISTORY),
  }));
  const seconds = typeof v['notifications.seconds'] === 'number' ? (v['notifications.seconds'] as number) : 5;
  const ms = n.timeoutMs ?? seconds * 1000;
  if (balloons && ms > 0) setTimeout(() => useNotifications.getState().dismiss(item.id), ms);
  return item.id;
}
