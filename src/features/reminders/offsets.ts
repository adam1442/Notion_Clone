import type { MessageKey } from '@/i18n';

/** Label of a "minutes before" reminder offset (0 = at the time). Shared by date mentions and date columns. */
export function reminderOffsetKey(minutes: number): MessageKey {
  switch (minutes) {
    case 0:
      return 'ed.date.remind.atTime';
    case 5:
      return 'ed.date.remind.5';
    case 15:
      return 'ed.date.remind.15';
    case 30:
      return 'ed.date.remind.30';
    case 60:
      return 'ed.date.remind.60';
    default:
      return 'ed.date.remind.1440';
  }
}
