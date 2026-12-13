/* eslint-disable jsx-a11y/interactive-supports-focus -- WAI-ARIA date-picker grid: focus lives on the roving day buttons; the grid element only receives their bubbled key events. */
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import {
  addDaysIso,
  fromIso,
  monthGrid,
  monthOf,
  shiftMonth,
  todayIso,
  weekdayOf,
  firstOfMonthIso,
} from '@/core/lib/calendar';
import { formatDigits, formatIsoDate, intlLocale } from '@/core/lib/date';
import type { PropValue } from '@/core/model/types';
import { toDateSpan } from '@/core/query/values';
import { useT } from '@/i18n/useT';
import { useSettingsStore } from '@/store/settingsStore';
import { Button } from '@/ui/Button';
import { IconButton } from '@/ui/IconButton';
import styles from '../database.module.css';

export interface DatePanelProps {
  value: PropValue;
  includeTime: boolean;
  /** Filters pick a single day; cells may hold a start–end range. */
  allowRange: boolean;
  onChange: (value: PropValue) => void;
  onIncludeTimeChange?: (include: boolean) => void;
  onDone?: () => void;
}

const WEEKDAY_PROBE = new Date(2023, 0, 1); // a Sunday

/**
 * Calendar popover content. Gregorian and Jalali use the same grid; only the month arithmetic
 * and labels differ (core/lib/calendar.ts). Keyboard: arrows move by day/week, PageUp/PageDown by
 * month, Home/End to the week's edges, Enter/Space picks (WAI-ARIA date picker grid).
 */
export function DatePanel({
  value,
  includeTime,
  allowRange,
  onChange,
  onIncludeTimeChange,
  onDone,
}: DatePanelProps) {
  const t = useT();
  const language = useSettingsStore((s) => s.language);
  const calendar = useSettingsStore((s) => s.calendar);
  const digits = useSettingsStore((s) => s.digits);
  const options = useMemo(() => ({ language, calendar, digits }), [language, calendar, digits]);
  const locale = intlLocale(options);
  const span = toDateSpan(value);
  const today = todayIso();

  const [range, setRange] = useState(span?.end != null);
  const [month, setMonth] = useState(() => monthOf(calendar, span?.start ?? today));
  const [focusIso, setFocusIso] = useState(span?.start.slice(0, 10) ?? today);
  const [startTime, setStartTime] = useState(span?.start.split('T')[1] ?? '09:00');
  const [endTime, setEndTime] = useState(span?.end?.split('T')[1] ?? '10:00');
  const gridRef = useRef<HTMLDivElement>(null);
  const moved = useRef(false);

  const weekStart = calendar === 'jalali' || language === 'fa' ? 6 : 0;
  const weeks = useMemo(
    () => monthGrid(calendar, month.year, month.month, weekStart),
    [calendar, month, weekStart],
  );
  const monthLabel = new Intl.DateTimeFormat(locale, { month: 'long', year: 'numeric' }).format(
    (() => {
      const g = fromIso(firstOfMonthIso(calendar, month.year, month.month));
      return new Date(g.year, g.month - 1, g.day);
    })(),
  );
  const weekdays = Array.from({ length: 7 }, (_, i) => {
    const d = new Date(WEEKDAY_PROBE);
    d.setDate(1 + ((weekStart + i) % 7));
    return new Intl.DateTimeFormat(locale, { weekday: 'narrow' }).format(d);
  });

  useEffect(() => {
    if (!moved.current) return;
    gridRef.current?.querySelector<HTMLElement>(`[data-iso="${focusIso}"]`)?.focus();
  }, [focusIso, month]);

  const withTime = (iso: string, time: string): string => (includeTime ? `${iso}T${time}` : iso);
  const emit = (
    start: string | null,
    end: string | null,
    times = { start: startTime, end: endTime },
  ): void => {
    if (!start) return onChange(null);
    const s = withTime(start, times.start);
    onChange(end && range ? { start: s, end: withTime(end, times.end) } : s);
  };

  const startDay = span?.start.slice(0, 10) ?? null;
  const endDay = span?.end?.slice(0, 10) ?? null;

  const pick = (iso: string): void => {
    if (!allowRange || !range) {
      emit(iso, null);
      if (!includeTime) onDone?.();
      return;
    }
    if (!startDay || endDay || iso < startDay) emit(iso, null);
    else emit(startDay, iso);
  };

  const goto = (iso: string): void => {
    moved.current = true;
    setFocusIso(iso);
    const shown = monthOf(calendar, iso);
    if (shown.year !== month.year || shown.month !== month.month) setMonth(shown);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>): void => {
    const rtl = language === 'fa';
    const step: Record<string, number> = {
      ArrowRight: rtl ? -1 : 1,
      ArrowLeft: rtl ? 1 : -1,
      ArrowDown: 7,
      ArrowUp: -7,
    };
    const delta = step[event.key];
    if (delta !== undefined) {
      event.preventDefault();
      goto(addDaysIso(focusIso, delta));
    } else if (event.key === 'PageDown' || event.key === 'PageUp') {
      event.preventDefault();
      const next = shiftMonth(
        calendar,
        monthOf(calendar, focusIso),
        event.key === 'PageDown' ? 1 : -1,
      );
      goto(firstOfMonthIso(calendar, next.year, next.month));
    } else if (event.key === 'Home' || event.key === 'End') {
      event.preventDefault();
      const offset = (weekdayOf(focusIso) - weekStart + 7) % 7;
      goto(addDaysIso(focusIso, event.key === 'Home' ? -offset : 6 - offset));
    }
  };

  const fullLabel = (iso: string): string => formatIsoDate(iso, options);

  return (
    <div className={styles['panel']}>
      <div className={styles['calHeader']}>
        <IconButton
          label={t('db.date.prev')}
          size="sm"
          tooltip={false}
          onClick={() => setMonth(shiftMonth(calendar, month, -1))}
        >
          <ChevronLeft size={16} aria-hidden="true" className="flip-rtl" />
        </IconButton>
        <strong aria-live="polite" className={styles['calMonth']}>
          {monthLabel}
        </strong>
        <IconButton
          label={t('db.date.next')}
          size="sm"
          tooltip={false}
          onClick={() => setMonth(shiftMonth(calendar, month, 1))}
        >
          <ChevronRight size={16} aria-hidden="true" className="flip-rtl" />
        </IconButton>
      </div>
      <div
        ref={gridRef}
        role="grid"
        aria-label={t('db.date.grid', { month: monthLabel })}
        className={styles['calGrid']}
        onKeyDown={onKeyDown}
      >
        <div role="row" className={styles['calRow']}>
          {weekdays.map((name, i) => (
            <span key={i} role="columnheader" className={styles['calWeekday']}>
              {name}
            </span>
          ))}
        </div>
        {weeks.map((week) => (
          <div role="row" key={week[0]?.iso} className={styles['calRow']}>
            {week.map((day) => {
              const selected = day.iso === startDay || day.iso === endDay;
              const inRange =
                startDay !== null && endDay !== null && day.iso > startDay && day.iso < endDay;
              return (
                <span
                  role="gridcell"
                  key={day.iso}
                  aria-selected={selected}
                  className={styles['calCell']}
                >
                  <button
                    type="button"
                    tabIndex={day.iso === focusIso ? 0 : -1}
                    data-iso={day.iso}
                    data-outside={!day.inMonth || undefined}
                    data-today={day.iso === today || undefined}
                    data-selected={selected || undefined}
                    data-in-range={inRange || undefined}
                    className={styles['calDay']}
                    aria-label={fullLabel(day.iso)}
                    onClick={() => {
                      setFocusIso(day.iso);
                      pick(day.iso);
                    }}
                  >
                    {formatDigits(String(day.day), digits)}
                  </button>
                </span>
              );
            })}
          </div>
        ))}
      </div>
      {includeTime && startDay ? (
        <div className={styles['timeRow']}>
          <label className={styles['timeLabel']}>
            {t('db.date.startTime')}
            <input
              type="time"
              className={styles['panelInput']}
              value={startTime}
              onChange={(event) => {
                setStartTime(event.target.value);
                emit(startDay, endDay, { start: event.target.value, end: endTime });
              }}
            />
          </label>
          {range && endDay ? (
            <label className={styles['timeLabel']}>
              {t('db.date.endTime')}
              <input
                type="time"
                className={styles['panelInput']}
                value={endTime}
                onChange={(event) => {
                  setEndTime(event.target.value);
                  emit(startDay, endDay, { start: startTime, end: event.target.value });
                }}
              />
            </label>
          ) : null}
        </div>
      ) : null}
      <div className={styles['dateToggles']}>
        {allowRange ? (
          <label className={styles['check']}>
            <input
              type="checkbox"
              checked={range}
              onChange={(event) => {
                setRange(event.target.checked);
                if (!event.target.checked && startDay) onChange(withTime(startDay, startTime));
              }}
            />
            {t('db.date.endDate')}
          </label>
        ) : null}
        {onIncludeTimeChange ? (
          <label className={styles['check']}>
            <input
              type="checkbox"
              checked={includeTime}
              onChange={(event) => onIncludeTimeChange(event.target.checked)}
            />
            {t('db.date.includeTime')}
          </label>
        ) : null}
      </div>
      <div className={styles['panelFooter']}>
        <Button
          size="sm"
          variant="ghost"
          onClick={() => {
            goto(today);
            pick(today);
          }}
        >
          {t('db.date.today')}
        </Button>
        <Button
          size="sm"
          variant="ghost"
          onClick={() => {
            onChange(null);
            onDone?.();
          }}
        >
          {t('db.date.clear')}
        </Button>
      </div>
    </div>
  );
}
