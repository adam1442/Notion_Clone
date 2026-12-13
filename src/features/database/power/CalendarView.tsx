import { ChevronLeft, ChevronRight, Plus } from 'lucide-react';
import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { weekStartFor } from '@/core/database/board';
import {
  daySpanOf,
  layoutWeek,
  resizeSpan,
  resolveDateProp,
  shiftSpan,
  dayDiff,
  type DaySpan,
} from '@/core/database/power';
import {
  addDaysIso,
  firstOfMonthIso,
  fromIso,
  gregorianToJalali,
  monthGrid,
  monthOf,
  shiftMonth,
  todayIso,
  weekdayOf,
  type CalendarDay,
} from '@/core/lib/calendar';
import { formatDigits, intlLocale } from '@/core/lib/date';
import type { CalendarMode } from '@/core/model/database';
import type { ID, Page } from '@/core/model/types';
import { useDirection, useT } from '@/i18n/useT';
import { useSettingsStore } from '@/store/settingsStore';
import { useUiStore } from '@/store/uiStore';
import { IconButton } from '@/ui/IconButton';
import { Popover } from '@/ui/Popover';
import { SegmentedControl } from '@/ui/SegmentedControl';
import { useDbFormat } from '../format';
import type { DatabaseController } from '../useDatabase';
import styles from '../database.module.css';
import power from './power.module.css';

export interface PowerViewProps {
  ctrl: DatabaseController;
  onOpenRow: (id: ID) => void;
  /** Bumped by the toolbar's "New" button. */
  newRequest: number;
}

const MAX_LANES_MONTH = 3;
const MAX_LANES_WEEK = 8;
const DRAG_THRESHOLD = 4;

interface Item {
  row: Page;
  span: DaySpan;
}

/** Day-of-month in the displayed calendar. */
function dayNumber(kind: 'jalali' | 'gregorian', iso: string): number {
  const g = fromIso(iso);
  return kind === 'gregorian' ? g.day : gregorianToJalali(g.year, g.month, g.day).day;
}

function weekOf(kind: 'jalali' | 'gregorian', anchor: string, weekStart: number): CalendarDay[] {
  const first = addDaysIso(anchor, -((weekdayOf(anchor) - weekStart + 7) % 7));
  const shown = monthOf(kind, anchor);
  return Array.from({ length: 7 }, (_, i) => {
    const iso = addDaysIso(first, i);
    const m = monthOf(kind, iso);
    return { iso, day: dayNumber(kind, iso), inMonth: m.year === shown.year && m.month === shown.month };
  });
}

/**
 * Month / week calendar following the WAI-ARIA grid pattern: one tab stop (the focused day, roving
 * tabindex), arrow keys move by day/week, PageUp/PageDown by month, Home/End to week edges, Enter
 * adds an item on the day. Items are buttons inside the cell where they start; multi-day items are
 * drawn across the following cells (grid + logical properties, so RTL needs no special case).
 * Moving/resizing works with the mouse (drag the bar / its end edge) and the keyboard
 * (Space picks up, arrows move, Shift+arrows resize, Space/Enter drops, Escape cancels).
 */
export default function CalendarView({ ctrl, onOpenRow, newRequest }: PowerViewProps) {
  const t = useT();
  const dir = useDirection();
  const fmt = useDbFormat();
  const language = useSettingsStore((s) => s.language);
  const digits = useSettingsStore((s) => s.digits);
  const announce = useUiStore((s) => s.announce);
  const hintId = useId();
  const gridRef = useRef<HTMLDivElement>(null);
  const focusAfter = useRef(false);
  const config = ctrl.view.calendarConfig ?? { dateProp: null, mode: 'month' as CalendarMode };
  const mode = config.mode;
  const dateProp = resolveDateProp(ctrl.properties, config.dateProp);
  const kind = fmt.calendar;
  const weekStart = weekStartFor(kind);
  const today = todayIso();
  const [anchor, setAnchor] = useState(today);
  const [grabbed, setGrabbed] = useState<{ id: ID; span: DaySpan; original: DaySpan } | null>(null);
  const [drag, setDrag] = useState<{ id: ID; span: DaySpan } | null>(null);
  const pointer = useRef<{
    id: ID;
    mode: 'move' | 'end';
    x: number;
    y: number;
    originDay: string;
    original: DaySpan;
    moved: boolean;
  } | null>(null);

  const locale = intlLocale({ language, calendar: kind, digits });
  const num = (n: number): string => formatDigits(String(n), digits);
  const rtl = dir === 'rtl';

  const { items, undated } = useMemo(() => {
    const dated: Item[] = [];
    const none: Page[] = [];
    for (const row of ctrl.rows) {
      const span = dateProp ? daySpanOf(row, dateProp) : null;
      if (span) dated.push({ row, span });
      else none.push(row);
    }
    return { items: dated, undated: none };
  }, [ctrl.rows, dateProp]);

  const shownSpan = (item: Item): DaySpan => {
    if (grabbed?.id === item.row.id) return grabbed.span;
    if (drag?.id === item.row.id) return drag.span;
    return item.span;
  };

  const weeks: CalendarDay[][] = useMemo(() => {
    if (mode === 'week') return [weekOf(kind, anchor, weekStart)];
    const { year, month } = monthOf(kind, anchor);
    return monthGrid(kind, year, month, weekStart);
  }, [mode, kind, anchor, weekStart]);

  const weekdayNames = useMemo(() => {
    const formatter = new Intl.DateTimeFormat(locale, { weekday: 'short', timeZone: 'UTC' });
    return (weeks[0] ?? []).map((d) => {
      const g = fromIso(d.iso);
      return formatter.format(new Date(Date.UTC(g.year, g.month - 1, g.day)));
    });
  }, [weeks, locale]);

  useEffect(() => {
    if (!focusAfter.current) return;
    focusAfter.current = false;
    gridRef.current?.querySelector<HTMLElement>(`[data-day="${anchor}"]`)?.focus();
  });

  const createOn = (iso: string): void => {
    if (!dateProp) return;
    const template = ctrl.view.defaultTemplateId ?? null;
    const id = ctrl.addRowFromTemplate(template, { props: { [dateProp.id]: iso } });
    if (id) onOpenRow(id);
  };
  const firstRequest = useRef(newRequest);
  useEffect(() => {
    if (newRequest !== firstRequest.current) {
      firstRequest.current = newRequest;
      createOn(anchor);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- reacts only to the toolbar's "New" counter
  }, [newRequest]);

  const move = (iso: string): void => {
    focusAfter.current = true;
    setAnchor(iso);
  };
  const shiftView = (dir1: 1 | -1): void => {
    if (mode === 'week') return setAnchor(addDaysIso(anchor, 7 * dir1));
    const next = shiftMonth(kind, monthOf(kind, anchor), dir1);
    setAnchor(firstOfMonthIso(kind, next.year, next.month));
  };

  const onGridKey = (event: KeyboardEvent<HTMLDivElement>): void => {
    if ((event.target as HTMLElement).dataset['day'] === undefined) return;
    const step = (right: boolean): number => (right !== rtl ? 1 : -1);
    switch (event.key) {
      case 'ArrowRight':
      case 'ArrowLeft':
        event.preventDefault();
        return move(addDaysIso(anchor, step(event.key === 'ArrowRight')));
      case 'ArrowDown':
        event.preventDefault();
        return move(addDaysIso(anchor, 7));
      case 'ArrowUp':
        event.preventDefault();
        return move(addDaysIso(anchor, -7));
      case 'Home':
        event.preventDefault();
        return move(addDaysIso(anchor, -((weekdayOf(anchor) - weekStart + 7) % 7)));
      case 'End':
        event.preventDefault();
        return move(addDaysIso(anchor, 6 - ((weekdayOf(anchor) - weekStart + 7) % 7)));
      case 'PageUp':
      case 'PageDown': {
        event.preventDefault();
        const delta = event.key === 'PageDown' ? 1 : -1;
        if (mode === 'week') return move(addDaysIso(anchor, 7 * delta));
        const target = shiftMonth(kind, monthOf(kind, anchor), delta);
        const first = firstOfMonthIso(kind, target.year, target.month);
        const keepDay = Math.min(dayNumber(kind, anchor), 28);
        return move(addDaysIso(first, keepDay - 1));
      }
      case 'Enter':
        event.preventDefault();
        return createOn(anchor);
      default:
    }
  };

  const rangeText = (span: DaySpan): string =>
    fmt.date(span.start === span.end ? span.start : { start: span.start, end: span.end });

  // ---- keyboard pick-up / move / resize of an item
  const onItemKey = (event: KeyboardEvent<HTMLElement>, item: Item): void => {
    const id = item.row.id;
    const title = item.row.title.trim() === '' ? t('page.untitled') : item.row.title;
    if (!grabbed || grabbed.id !== id) {
      if (event.key === ' ') {
        event.preventDefault();
        setGrabbed({ id, span: item.span, original: item.span });
        announce(t('cal.pickedUp', { title, range: rangeText(item.span) }));
      } else if (event.key === 'Enter') {
        event.preventDefault();
        onOpenRow(id);
      }
      return;
    }
    const sign = (right: boolean): number => (right !== rtl ? 1 : -1);
    let next: DaySpan | null = null;
    if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') {
      const days = sign(event.key === 'ArrowRight');
      next = event.shiftKey ? resizeSpan(grabbed.span, 'end', days) : shiftSpan(grabbed.span, days);
    } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      const days = event.key === 'ArrowDown' ? 7 : -7;
      next = event.shiftKey ? resizeSpan(grabbed.span, 'end', days) : shiftSpan(grabbed.span, days);
    } else if (event.key === ' ' || event.key === 'Enter') {
      event.preventDefault();
      commit(id, grabbed.span, grabbed.original);
      announce(t('cal.dropped', { title, range: rangeText(grabbed.span) }));
      setGrabbed(null);
      return;
    } else if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      setGrabbed(null);
      announce(t('cal.cancelled'));
      return;
    }
    if (next) {
      event.preventDefault();
      setGrabbed({ ...grabbed, span: next });
      announce(t('cal.movedTo', { title, range: rangeText(next) }));
    }
  };

  const commit = (id: ID, span: DaySpan, original: DaySpan): void => {
    if (!dateProp || (span.start === original.start && span.end === original.end)) return;
    const resized = span.start === original.start || span.end !== original.end;
    ctrl.setItemSpan(id, dateProp.id, span, resized && dayDiff(span.end, span.start) !== dayDiff(original.end, original.start) ? 'db.cmd.resizeDate' : 'db.cmd.moveDate');
  };

  // ---- pointer drag (move the bar, or its end edge)
  const dayUnder = (event: PointerEvent): string | null => {
    for (const el of document.elementsFromPoint(event.clientX, event.clientY)) {
      const day = (el as HTMLElement).dataset?.['day'];
      if (day) return day;
    }
    return null;
  };
  const onBarDown = (event: PointerEvent<HTMLElement>, item: Item, mode2: 'move' | 'end'): void => {
    if (event.button !== 0 || !dateProp) return;
    const originDay = dayUnder(event);
    if (!originDay) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    pointer.current = { id: item.row.id, mode: mode2, x: event.clientX, y: event.clientY, originDay, original: item.span, moved: false };
  };
  const onBarMove = (event: PointerEvent<HTMLElement>): void => {
    const p = pointer.current;
    if (!p) return;
    if (!p.moved && Math.hypot(event.clientX - p.x, event.clientY - p.y) < DRAG_THRESHOLD) return;
    p.moved = true;
    const day = dayUnder(event);
    if (!day) return;
    const delta = dayDiff(day, p.originDay);
    setDrag({ id: p.id, span: p.mode === 'move' ? shiftSpan(p.original, delta) : resizeSpan(p.original, 'end', delta) });
  };
  const onBarUp = (event: PointerEvent<HTMLElement>): void => {
    const p = pointer.current;
    pointer.current = null;
    if (!p) return;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
    if (!p.moved) {
      setDrag(null);
      onOpenRow(p.id);
      return;
    }
    const finalSpan = drag?.id === p.id ? drag.span : p.original;
    setDrag(null);
    if (p.mode === 'end') {
      if (finalSpan.end !== p.original.end && dateProp) ctrl.setItemSpan(p.id, dateProp.id, finalSpan, 'db.cmd.resizeDate');
    } else commit(p.id, finalSpan, p.original);
  };

  const monthTitle = fmt.month(mode === 'week' ? anchor : firstOfMonthIso(kind, monthOf(kind, anchor).year, monthOf(kind, anchor).month));
  const maxLanes = mode === 'week' ? MAX_LANES_WEEK : MAX_LANES_MONTH;

  if (!dateProp) return <p className={styles['emptyHint']}>{t('cal.noDateProp')}</p>;

  return (
    <div className={power['cal']}>
      <div className={power['calHead']}>
        <IconButton label={t('cal.prev')} size="sm" onClick={() => shiftView(-1)}>
          <ChevronLeft size={16} aria-hidden="true" className="flip-rtl" />
        </IconButton>
        <IconButton label={t('cal.next')} size="sm" onClick={() => shiftView(1)}>
          <ChevronRight size={16} aria-hidden="true" className="flip-rtl" />
        </IconButton>
        <button type="button" className={styles['toolButton']} onClick={() => setAnchor(today)}>
          {t('cal.today')}
        </button>
        <h2 className={power['calTitle']} aria-live="polite">
          {monthTitle}
        </h2>
        <SegmentedControl<CalendarMode>
          label={t('cal.mode')}
          value={mode}
          onValueChange={(next) => ctrl.setCalendarConfig({ mode: next })}
          options={[
            { value: 'month', label: t('cal.mode.month') },
            { value: 'week', label: t('cal.mode.week') },
          ]}
        />
      </div>
      <p id={hintId} className="sr-only">
        {t('cal.moveHint')}
      </p>
      {/* The grid container only forwards bubbled key presses from its focusable cells. */}
      {/* eslint-disable-next-line jsx-a11y/interactive-supports-focus */}
      <div
        ref={gridRef}
        role="grid"
        aria-label={t('cal.label', { month: monthTitle })}
        aria-describedby={hintId}
        className={power['calGrid']}
        onKeyDown={onGridKey}
      >
        <div role="row" className={power['calWeekdays']}>
          {weekdayNames.map((name, i) => (
            <div key={i} role="columnheader" className={power['calWeekday']}>
              {name}
            </div>
          ))}
        </div>
        {weeks.map((week) => {
          const segments = layoutWeek(
            week.map((d) => d.iso),
            items.map((i) => ({ id: i.row.id, span: shownSpan(i) })),
          );
          const lanesShown = Math.min(maxLanes, Math.max(0, ...segments.map((s) => s.lane + 1)));
          const byId = new Map(items.map((i) => [i.row.id, i]));
          return (
            <div
              key={week[0]?.iso}
              role="row"
              className={power['calWeek']}
              style={{ ['--lanes' as string]: lanesShown, ['--lane-cap' as string]: maxLanes }}
              data-mode={mode}
            >
              {week.map((day, col) => {
                const activeCol = week.findIndex((d) => d.iso === anchor);
                const here = segments.filter((s) => s.startCol === col && s.lane < maxLanes);
                const covering = segments.filter((s) => s.startCol <= col && s.endCol >= col);
                const hidden = covering.filter((s) => s.lane >= maxLanes);
                const dayItems = covering.flatMap((s) => {
                  const it = byId.get(s.id);
                  return it ? [it] : [];
                });
                const isActive = day.iso === anchor;
                const label = fmt.date(day.iso);
                return (
                  <div
                    key={day.iso}
                    role="gridcell"
                    tabIndex={isActive ? 0 : -1}
                    data-day={day.iso}
                    data-today={day.iso === today || undefined}
                    data-outside={!day.inMonth && mode === 'month' ? true : undefined}
                    aria-current={day.iso === today ? 'date' : undefined}
                    aria-selected={isActive}
                    aria-label={t('cal.cellLabel', { date: label, count: dayItems.length })}
                    className={power['calCell']}
                    onFocus={() => setAnchor(day.iso)}
                  >
                    <div className={power['calCellHead']}>
                      <span className={power['calDayNum']}>{num(day.day)}</span>
                      <button
                        type="button"
                        className={power['calAdd']}
                        tabIndex={isActive ? 0 : -1}
                        aria-label={t('cal.addOn', { date: label })}
                        onClick={() => createOn(day.iso)}
                      >
                        <Plus size={13} aria-hidden="true" />
                      </button>
                    </div>
                    {here.map((seg) => {
                      const item = byId.get(seg.id);
                      if (!item) return null;
                      const span = shownSpan(item);
                      const isGrabbed = grabbed?.id === seg.id;
                      const title = item.row.title.trim() === '' ? t('page.untitled') : item.row.title;
                      const reachable = activeCol >= seg.startCol && activeCol <= seg.endCol;
                      return (
                        <div
                          key={seg.id}
                          className={power['calBar']}
                          style={{
                            ['--lane' as string]: seg.lane,
                            ['--span' as string]: seg.endCol - seg.startCol + 1,
                          }}
                          data-before={seg.before || undefined}
                          data-after={seg.after || undefined}
                          data-grabbed={isGrabbed || undefined}
                          data-dragging={drag?.id === seg.id || undefined}
                        >
                          <button
                            type="button"
                            className={power['calBarMain']}
                            tabIndex={reachable ? 0 : -1}
                            aria-label={t('cal.item', { title, range: rangeText(span) })}
                            aria-describedby={hintId}
                            aria-pressed={isGrabbed || undefined}
                            dir="auto"
                            onKeyDown={(event) => onItemKey(event, item)}
                            onPointerDown={(event) => onBarDown(event, item, 'move')}
                            onPointerMove={onBarMove}
                            onPointerUp={onBarUp}
                            onPointerCancel={() => {
                              pointer.current = null;
                              setDrag(null);
                            }}
                            onClick={(event) => {
                              // Pointer clicks are handled on pointer-up; this covers assistive tech clicks.
                              if (event.detail === 0) onOpenRow(seg.id);
                            }}
                          >
                            {title}
                          </button>
                          {!seg.after ? (
                            <span
                              className={power['calHandle']}
                              role="presentation"
                              title={t('cal.resizeEnd', { title })}
                              onPointerDown={(event) => {
                                event.stopPropagation();
                                onBarDown(event, item, 'end');
                              }}
                              onPointerMove={onBarMove}
                              onPointerUp={onBarUp}
                            />
                          ) : null}
                        </div>
                      );
                    })}
                    {hidden.length > 0 ? (
                      <Popover.Root>
                        <Popover.Trigger asChild>
                          <button
                            type="button"
                            className={power['calMore']}
                            tabIndex={isActive ? 0 : -1}
                            style={{ ['--lane' as string]: maxLanes }}
                          >
                            {t('cal.more', { count: num(hidden.length) })}
                          </button>
                        </Popover.Trigger>
                        <Popover.Content label={t('cal.moreTitle', { date: label })} className={styles['popoverContent']}>
                          <ul className={power['moreList']}>
                            {dayItems.map((it) => (
                              <li key={it.row.id}>
                                <button type="button" className={styles['menuButton']} dir="auto" onClick={() => onOpenRow(it.row.id)}>
                                  {it.row.title.trim() === '' ? t('page.untitled') : it.row.title}
                                </button>
                              </li>
                            ))}
                          </ul>
                        </Popover.Content>
                      </Popover.Root>
                    ) : null}
                  </div>
                );
              })}
            </div>
          );
        })}
      </div>
      {undated.length > 0 ? (
        <Popover.Root>
          <Popover.Trigger asChild>
            <button type="button" className={`${styles['toolButton']} ${power['calUndated']}`}>
              {t('cal.undated', { count: num(undated.length) })}
            </button>
          </Popover.Trigger>
          <Popover.Content label={t('cal.undated', { count: num(undated.length) })} className={styles['popoverContent']}>
            <ul className={power['moreList']}>
              {undated.map((row) => (
                <li key={row.id}>
                  <button type="button" className={styles['menuButton']} dir="auto" onClick={() => onOpenRow(row.id)}>
                    {row.title.trim() === '' ? t('page.untitled') : row.title}
                  </button>
                </li>
              ))}
            </ul>
          </Popover.Content>
        </Popover.Root>
      ) : null}
    </div>
  );
}
