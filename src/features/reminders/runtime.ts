import { collectReminders } from '@/core/reminders/collect';
import { createReminderScheduler } from '@/core/reminders/scheduler';
import { settingsRepo } from '@/core/repo/settingsRepo';
import { useDatabaseStore } from '@/store/databaseStore';
import { useFeaturesStore } from '@/store/featuresStore';
import { useNotificationStore } from '@/store/notificationStore';
import { useWorkspaceStore } from '@/store/workspaceStore';
import { notificationService } from './services';

const FIRED_KEY = 'reminders.fired';

/**
 * Starts the reminder scheduler (lazy background chunk). Sinks: the in-app notification centre (always) and
 * the platform `NotificationService` (only when permitted). Re-evaluated on edits (debounced), when the tab
 * becomes visible again, and by the scheduler's own timer.
 */
export function startReminders(): () => void {
  void useNotificationStore.getState().hydrate();
  const scheduler = createReminderScheduler({
    list: () =>
      useFeaturesStore.getState().flags.agenda
        ? collectReminders(useWorkspaceStore.getState().pages, useDatabaseStore.getState().metas)
        : [],
    sinks: [(payload) => useNotificationStore.getState().add(payload), (payload) => notificationService.notify(payload)],
    loadFired: async () => {
      const raw = await settingsRepo.get(FIRED_KEY);
      return Array.isArray(raw) ? raw.filter((v): v is string => typeof v === 'string') : [];
    },
    saveFired: (ids) => settingsRepo.set(FIRED_KEY, ids),
  });
  let timer: ReturnType<typeof setTimeout> | undefined;
  const poke = (delay: number): void => {
    clearTimeout(timer);
    timer = setTimeout(() => void scheduler.refresh(), delay);
  };
  const unsubscribes = [
    useWorkspaceStore.subscribe(() => poke(3000)),
    useDatabaseStore.subscribe(() => poke(3000)),
  ];
  const onVisible = (): void => {
    if (document.visibilityState === 'visible') poke(200);
  };
  document.addEventListener('visibilitychange', onVisible);
  poke(1500);
  return () => {
    clearTimeout(timer);
    scheduler.stop();
    for (const stop of unsubscribes) stop();
    document.removeEventListener('visibilitychange', onVisible);
  };
}
