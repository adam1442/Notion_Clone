import { nanoid } from 'nanoid';
import type { NotificationPayload, Reminder } from './types';

/** Reminders older than this are not announced after a long absence (they would only be noise). */
export const MAX_LATE_MS = 7 * 24 * 3_600_000;
const LATE_THRESHOLD_MS = 60_000;
/** setTimeout cannot exceed 2^31 ms; we also re-evaluate regularly because the clock may change. */
const MAX_WAIT_MS = 5 * 60_000;
const MAX_FIRED = 1000;

/** Reminders whose time has come and that have not fired. Pure. */
export function dueReminders(
  reminders: readonly Reminder[],
  now: number,
  fired: ReadonlySet<string>,
): Reminder[] {
  return reminders
    .filter((r) => r.fireAt <= now && now - r.fireAt <= MAX_LATE_MS && !fired.has(r.id))
    .sort((a, b) => a.fireAt - b.fireAt);
}

/** Milliseconds until the next unfired reminder (null = nothing pending). */
export function nextWait(
  reminders: readonly Reminder[],
  now: number,
  fired: ReadonlySet<string>,
): number | null {
  let soonest: number | null = null;
  for (const r of reminders) {
    if (fired.has(r.id) || r.fireAt <= now) continue;
    if (soonest === null || r.fireAt < soonest) soonest = r.fireAt;
  }
  return soonest === null ? null : soonest - now;
}

export type ReminderSink = (payload: NotificationPayload) => void | Promise<void>;

export interface SchedulerDeps {
  list: () => Reminder[];
  sinks: readonly ReminderSink[];
  loadFired: () => Promise<string[]>;
  saveFired: (ids: string[]) => Promise<void>;
  now?: () => number;
  setTimer?: (fn: () => void, ms: number) => unknown;
  clearTimer?: (handle: unknown) => void;
}

export interface ReminderScheduler {
  /** Re-reads reminders and fires what is due; call after edits and when the tab becomes visible. */
  refresh(): Promise<void>;
  stop(): void;
}

/**
 * Drives reminders without knowing about the DOM or the OS: it asks for the current reminders, hands due
 * ones to the sinks (in-app centre, OS notification service) and remembers what fired so a reload never
 * repeats a notification. A reminder edited to a new time gets a new chance because fired ids are
 * dropped when the reminder moves into the future again.
 */
export function createReminderScheduler(deps: SchedulerDeps): ReminderScheduler {
  const now = deps.now ?? Date.now;
  const setTimer = deps.setTimer ?? ((fn, ms) => setTimeout(fn, ms));
  const clearTimer = deps.clearTimer ?? ((h) => clearTimeout(h as ReturnType<typeof setTimeout>));
  let fired: Set<string> | null = null;
  let handle: unknown = null;
  let stopped = false;
  let running: Promise<void> = Promise.resolve();

  const run = async (): Promise<void> => {
    if (stopped) return;
    fired ??= new Set(await deps.loadFired());
    const reminders = deps.list();
    const t = now();
    // A reminder rescheduled into the future is armed again.
    const future = new Set(reminders.filter((r) => r.fireAt > t).map((r) => r.id));
    let changed = false;
    for (const id of [...fired]) {
      if (future.has(id)) {
        fired.delete(id);
        changed = true;
      }
    }
    for (const r of dueReminders(reminders, t, fired)) {
      fired.add(r.id);
      changed = true;
      const payload: NotificationPayload = {
        id: nanoid(10),
        reminderId: r.id,
        pageId: r.pageId,
        title: r.title,
        body: '',
        at: t,
        late: t - r.fireAt > LATE_THRESHOLD_MS,
      };
      for (const sink of deps.sinks) {
        try {
          await sink(payload);
        } catch {
          // One failing sink (e.g. OS notifications blocked) must not stop the others.
        }
      }
    }
    if (changed) await deps.saveFired([...fired].slice(-MAX_FIRED));
    if (handle !== null) clearTimer(handle);
    const wait = nextWait(reminders, now(), fired);
    handle = stopped ? null : setTimer(() => void api.refresh(), Math.min(MAX_WAIT_MS, Math.max(1000, wait ?? MAX_WAIT_MS)));
  };

  const api: ReminderScheduler = {
    refresh: () => {
      running = running.then(run, run);
      return running;
    },
    stop: () => {
      stopped = true;
      if (handle !== null) clearTimer(handle);
      handle = null;
    },
  };
  return api;
}
