import { mergeAttributes, Node } from '@tiptap/core';
import { NodeViewWrapper, ReactNodeViewRenderer, type NodeViewProps } from '@tiptap/react';
import { Bell, CalendarDays } from 'lucide-react';
import { useState } from 'react';
import { DATE_KEYWORDS, isValidIso, REMINDER_OFFSETS, resolveKeyword } from '@/core/dates/mention';
import { addDaysIso, todayIso } from '@/core/lib/calendar';
import { formatIsoDate } from '@/core/lib/date';
import { reminderOffsetKey } from '@/features/reminders/offsets';
import { webNotificationService } from '@/features/reminders/webNotificationService';
import { useT } from '@/i18n/useT';
import type { MessageKey } from '@/i18n';
import { useSettingsStore } from '@/store/settingsStore';
import { Popover } from '@/ui/Popover';

/**
 * Inline date mention. Attributes: `id` (stable key for reminders), `date` (Gregorian ISO), `time`
 * ('' or HH:mm) and `remind` (null = no reminder, otherwise minutes before the due moment, 0 = at the time).
 * Display follows the user's calendar/digit preferences (Jalali or Gregorian, Persian or Latin digits); the
 * stored value never depends on them. Relative words (Today/Tomorrow/Yesterday) are shown when applicable.
 */
const RELATIVE: Readonly<Record<number, MessageKey>> = {
  [-1]: 'ed.date.yesterday',
  0: 'ed.date.today',
  1: 'ed.date.tomorrow',
};

function dayDiff(date: string): number {
  const a = Date.parse(`${date}T00:00:00Z`);
  const b = Date.parse(`${todayIso()}T00:00:00Z`);
  return Math.round((a - b) / 86_400_000);
}

function DateView({ node, updateAttributes, deleteNode, editor, selected }: NodeViewProps) {
  const t = useT();
  const language = useSettingsStore((s) => s.language);
  const calendar = useSettingsStore((s) => s.calendar);
  const digits = useSettingsStore((s) => s.digits);
  const [open, setOpen] = useState(false);
  const date = typeof node.attrs['date'] === 'string' ? node.attrs['date'] : todayIso();
  const time = typeof node.attrs['time'] === 'string' ? node.attrs['time'] : '';
  const remind = typeof node.attrs['remind'] === 'number' ? node.attrs['remind'] : null;
  const diff = dayDiff(date);
  const relative = RELATIVE[diff];
  const formatted = formatIsoDate(date, { language, calendar, digits });
  const text = `${relative ? t(relative) : formatted}${time ? ` ${time}` : ''}`;
  const full = `${formatted}${time ? ` ${time}` : ''}`;
  const past = diff < 0;

  const chip = (
    <span
      className="dc-date"
      data-past={past ? 'true' : undefined}
      data-selected={selected ? 'true' : undefined}
    >
      <CalendarDays size={13} aria-hidden="true" />
      <span dir="auto">{text}</span>
      {remind !== null ? <Bell size={12} aria-hidden="true" className="dc-date-bell" /> : null}
    </span>
  );

  if (!editor.isEditable) {
    return (
      <NodeViewWrapper as="span" className="dc-date-wrap" title={full}>
        {chip}
      </NodeViewWrapper>
    );
  }

  const setRemind = (minutes: number | null): void => {
    updateAttributes({ remind: minutes });
    // Asking inside the user's own click is the only moment browsers allow the permission prompt.
    if (minutes !== null && webNotificationService.permission() === 'default') {
      void webNotificationService.requestPermission();
    }
  };

  return (
    <NodeViewWrapper as="span" className="dc-date-wrap">
      <Popover.Root open={open} onOpenChange={setOpen}>
        <Popover.Trigger asChild>
          <button
            type="button"
            className="dc-date-button"
            contentEditable={false}
            aria-label={t('ed.date.edit', { date: full })}
            title={full}
          >
            {chip}
          </button>
        </Popover.Trigger>
        <Popover.Content
          label={t('ed.date.panel')}
          className="dc-date-panel"
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            editor.commands.focus();
          }}
        >
          <div className="dc-date-quick" role="group" aria-label={t('ed.date.quick')}>
            {DATE_KEYWORDS.filter((k) => k.id !== 'yesterday').map((k) => (
              <button
                key={k.id}
                type="button"
                className="dc-btn"
                onClick={() => updateAttributes({ date: resolveKeyword(k.id) })}
              >
                {t(`ed.date.${k.id}` as MessageKey)}
              </button>
            ))}
          </div>
          <label className="dc-date-row">
            <span>{t('ed.date.date')}</span>
            <input
              type="date"
              className="dc-field"
              value={date}
              onChange={(event) => {
                if (isValidIso(event.target.value)) updateAttributes({ date: event.target.value });
              }}
            />
          </label>
          <label className="dc-date-row">
            <span>{t('ed.date.time')}</span>
            <input
              type="time"
              className="dc-field"
              value={time}
              onChange={(event) => updateAttributes({ time: event.target.value })}
            />
          </label>
          <label className="dc-date-row">
            <span>{t('ed.date.remind')}</span>
            <select
              className="dc-field"
              value={remind === null ? '' : String(remind)}
              onChange={(event) => setRemind(event.target.value === '' ? null : Number(event.target.value))}
            >
              <option value="">{t('ed.date.remind.none')}</option>
              {REMINDER_OFFSETS.map((minutes) => (
                <option key={minutes} value={minutes}>
                  {t(reminderOffsetKey(minutes))}
                </option>
              ))}
            </select>
          </label>
          {remind !== null && time === '' ? <p className="dc-date-hint">{t('ed.date.remind.noTime')}</p> : null}
          <div className="dc-date-actions">
            <button type="button" className="dc-btn" onClick={() => updateAttributes({ date: addDaysIso(date, 1) })}>
              {t('ed.date.plusDay')}
            </button>
            <button
              type="button"
              className="dc-btn"
              onClick={() => {
                setOpen(false);
                deleteNode();
              }}
            >
              {t('ed.date.remove')}
            </button>
          </div>
        </Popover.Content>
      </Popover.Root>
    </NodeViewWrapper>
  );
}

export const DateMention = Node.create({
  name: 'dateMention',
  group: 'inline',
  inline: true,
  atom: true,
  selectable: true,

  addAttributes() {
    return {
      id: {
        default: '',
        parseHTML: (el: HTMLElement) => el.getAttribute('data-id') ?? '',
        renderHTML: (attrs: Record<string, unknown>) => ({ 'data-id': String(attrs['id'] ?? '') }),
      },
      date: {
        default: '',
        parseHTML: (el: HTMLElement) => el.getAttribute('data-date') ?? '',
        renderHTML: (attrs: Record<string, unknown>) => ({ 'data-date': String(attrs['date'] ?? '') }),
      },
      time: {
        default: '',
        parseHTML: (el: HTMLElement) => el.getAttribute('data-time') ?? '',
        renderHTML: (attrs: Record<string, unknown>) => ({ 'data-time': String(attrs['time'] ?? '') }),
      },
      remind: {
        default: null,
        parseHTML: (el: HTMLElement) => {
          const raw = el.getAttribute('data-remind');
          return raw === null || raw === '' || Number.isNaN(Number(raw)) ? null : Number(raw);
        },
        renderHTML: (attrs: Record<string, unknown>) =>
          typeof attrs['remind'] === 'number' ? { 'data-remind': String(attrs['remind']) } : {},
      },
    };
  },
  parseHTML: () => [{ tag: 'span[data-type="dateMention"]' }],
  renderHTML: ({ node, HTMLAttributes }) => [
    'span',
    mergeAttributes(HTMLAttributes, { 'data-type': 'dateMention' }),
    String(node.attrs['date'] ?? ''),
  ],
  renderText: ({ node }) => String(node.attrs['date'] ?? ''),
  addNodeView: () => ReactNodeViewRenderer(DateView),
});
