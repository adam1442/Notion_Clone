import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { weekStartFor } from '@/core/database/board';
import {
  ZOOM_PX_PER_DAY,
  barGeometry,
  dayDiff,
  daySpanOf,
  resizeSpan,
  resolveDateProp,
  shiftSpan,
  timelineRange,
  visibleWindow,
  type DaySpan,
} from '@/core/database/power';
import { addDaysIso, fromIso, gregorianToJalali, monthOf, todayIso, weekdayOf } from '@/core/lib/calendar';
import { formatDigits } from '@/core/lib/date';
import type { TimelineZoom } from '@/core/model/database';
import type { ID, Page } from '@/core/model/types';
import { useDirection, useT } from '@/i18n/useT';
import { useSettingsStore } from '@/store/settingsStore';
import { useUiStore } from '@/store/uiStore';
import { SegmentedControl } from '@/ui/SegmentedControl';
import { useDbFormat } from '../format';
import styles from '../database.module.css';
import power from './power.module.css';
import type { PowerViewProps } from './CalendarView';

const ROW_H = 34;
const HEAD_H = 44;
const LABEL_W = 200;
const ZOOMS: readonly TimelineZoom[] = ['day', 'week', 'month', 'quarter'];
const OVERSCAN_ROWS = 6;

function dayNumber(kind: 'jalali' | 'gregorian', iso: string): number {
  const g = fromIso(iso);
  return kind === 'gregorian' ? g.day : gregorianToJalali(g.year, g.month, g.day).day;
}

/**
 * Gantt-lite. Rendering choice (ADR-0009): absolutely positioned HTML, not canvas or SVG. Bars must
 * be focusable, carry real text (with correct bidi shaping) and an accessible name; canvas would need
 * a parallel DOM, SVG text has poor RTL/bidi handling. Performance comes from windowing instead:
 * only rows inside the vertical viewport and bars/ticks inside the horizontal window are mounted
 * (a few dozen nodes for 500 items), and every update is a transform-free style change on those.
 */
export default function TimelineView({ ctrl, onOpenRow, newRequest }: PowerViewProps) {
  const t = useT();
  const dir = useDirection();
  const fmt = useDbFormat();
  const digits = useSettingsStore((s) => s.digits);
  const announce = useUiStore((s) => s.announce);
  const hintId = useId();
  const scroller = useRef<HTMLDivElement>(null);
  const config = ctrl.view.timelineConfig ?? { dateProp: null, zoom: 'week' as TimelineZoom };
  const zoom = config.zoom;
  const dateProp = resolveDateProp(ctrl.properties, config.dateProp);
  const kind = fmt.calendar;
  const px = ZOOM_PX_PER_DAY[zoom];
  const today = todayIso();
  const rtl = dir === 'rtl';
  const [view, setView] = useState({ left: 0, top: 0, width: 800, height: 480 });
  const [drag, setDrag] = useState<{ id: ID; span: DaySpan } | null>(null);
  const pointer = useRef<{ id: ID; mode: 'move' | 'end'; x: number; original: DaySpan; moved: boolean } | null>(null);

  const { items, undated } = useMemo(() => {
    const dated: { row: Page; span: DaySpan }[] = [];
    const none: Page[] = [];
    for (const row of ctrl.rows) {
      const span = dateProp ? daySpanOf(row, dateProp) : null;
      if (span) dated.push({ row, span });
      else none.push(row);
    }
    return { items: dated, undated: none };
  }, [ctrl.rows, dateProp]);

  const range = useMemo(() => timelineRange(items.map((i) => i.span), today), [items, today]);
  const totalW = range.days * px;
  const spanOf = (item: { row: Page; span: DaySpan }): DaySpan => (drag?.id === item.row.id ? drag.span : item.span);

  const first = useRef(newRequest);
  useEffect(() => {
    if (newRequest !== first.current) {
      first.current = newRequest;
      if (!dateProp) return;
      const id = ctrl.addRowFromTemplate(ctrl.view.defaultTemplateId ?? null, { props: { [dateProp.id]: today } });
      if (id) onOpenRow(id);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- reacts only to the toolbar's "New" counter
  }, [newRequest]);

  // Track the scroll window (rAF-throttled) and the viewport size.
  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    let frame = 0;
    const read = (): void => {
      frame = 0;
      setView({ left: Math.abs(el.scrollLeft), top: el.scrollTop, width: el.clientWidth, height: el.clientHeight });
    };
    const schedule = (): void => {
      if (frame === 0) frame = requestAnimationFrame(read);
    };
    read();
    el.addEventListener('scroll', schedule, { passive: true });
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(schedule);
    observer?.observe(el);
    return () => {
      el.removeEventListener('scroll', schedule);
      observer?.disconnect();
      if (frame !== 0) cancelAnimationFrame(frame);
    };
  }, [dateProp]);

  // Bring today into view when the zoom (and therefore the geometry) changes.
  useLayoutEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const x = dayDiff(today, range.start) * px;
    const target = Math.max(0, x - (el.clientWidth - LABEL_W) / 2);
    el.scrollLeft = rtl ? -target : target;
  }, [zoom, px, rtl, today, range.start]);

  if (!dateProp) return <p className={styles['emptyHint']}>{t('tl.noDateProp')}</p>;

  const win = visibleWindow(view.left, view.width - LABEL_W);
  const firstRow = Math.max(0, Math.floor(view.top / ROW_H) - OVERSCAN_ROWS);
  const lastRow = Math.min(items.length, Math.ceil((view.top + view.height) / ROW_H) + OVERSCAN_ROWS);

  // ---- ticks inside the horizontal window
  const ticks: { x: number; label: string; major: boolean; key: string }[] = [];
  const weekStart = weekStartFor(kind);
  const fromDay = Math.max(0, Math.floor(win.from / px));
  const toDay = Math.min(range.days - 1, Math.ceil(win.to / px));
  for (let d = fromDay; d <= toDay; d += 1) {
    const iso = addDaysIso(range.start, d);
    const dn = dayNumber(kind, iso);
    const m = monthOf(kind, iso);
    const monthStart = dn === 1;
    const x = d * px;
    if (zoom === 'day') ticks.push({ x, label: monthStart ? fmt.month(iso) : formatDigits(String(dn), digits), major: monthStart, key: iso });
    else if (zoom === 'week') {
      if (weekdayOf(iso) === weekStart || monthStart) ticks.push({ x, label: monthStart ? fmt.month(iso) : formatDigits(String(dn), digits), major: monthStart, key: iso });
    } else if (monthStart && (zoom === 'month' || (m.month - 1) % 3 === 0)) {
      ticks.push({ x, label: fmt.month(iso), major: true, key: iso });
    }
  }
  const todayX = dayDiff(today, range.start) * px;

  const commit = (id: ID, span: DaySpan, label: 'db.cmd.moveDate' | 'db.cmd.resizeDate'): void => {
    ctrl.setItemSpan(id, dateProp.id, span, label);
  };
  const rangeText = (span: DaySpan): string => fmt.date(span.start === span.end ? span.start : { start: span.start, end: span.end });

  const onBarKey = (event: KeyboardEvent<HTMLElement>, item: { row: Page; span: DaySpan }): void => {
    const sign = (right: boolean): number => (right !== rtl ? 1 : -1);
    const title = item.row.title.trim() === '' ? t('page.untitled') : item.row.title;
    let next: DaySpan | null = null;
    let label: 'db.cmd.moveDate' | 'db.cmd.resizeDate' = 'db.cmd.moveDate';
    if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') {
      const days = sign(event.key === 'ArrowRight');
      if (event.shiftKey) {
        next = resizeSpan(item.span, 'end', days);
        label = 'db.cmd.resizeDate';
      } else next = shiftSpan(item.span, days);
    } else if (event.key === 'PageUp' || event.key === 'PageDown') {
      next = shiftSpan(item.span, event.key === 'PageDown' ? 7 : -7);
    } else if (event.key === 'Enter') {
      event.preventDefault();
      return onOpenRow(item.row.id);
    }
    if (next) {
      event.preventDefault();
      commit(item.row.id, next, label);
      announce(t('tl.moved', { title, range: rangeText(next) }));
    }
  };

  const onDown = (event: PointerEvent<HTMLElement>, item: { row: Page; span: DaySpan }, mode: 'move' | 'end'): void => {
    if (event.button !== 0) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    pointer.current = { id: item.row.id, mode, x: event.clientX, original: item.span, moved: false };
  };
  const onMove = (event: PointerEvent<HTMLElement>): void => {
    const p = pointer.current;
    if (!p) return;
    const dx = (rtl ? -1 : 1) * (event.clientX - p.x);
    if (!p.moved && Math.abs(dx) < 4) return;
    p.moved = true;
    const days = Math.round(dx / px);
    setDrag({ id: p.id, span: p.mode === 'move' ? shiftSpan(p.original, days) : resizeSpan(p.original, 'end', days) });
  };
  const onUp = (event: PointerEvent<HTMLElement>): void => {
    const p = pointer.current;
    pointer.current = null;
    if (!p) return;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
    const finalSpan = drag?.id === p.id ? drag.span : p.original;
    setDrag(null);
    if (!p.moved) return onOpenRow(p.id);
    if (finalSpan.start !== p.original.start || finalSpan.end !== p.original.end) {
      commit(p.id, finalSpan, p.mode === 'end' ? 'db.cmd.resizeDate' : 'db.cmd.moveDate');
    }
  };

  return (
    <div className={power['tlWrap']}>
      <div className={power['calHead']}>
        <SegmentedControl<TimelineZoom>
          label={t('tl.zoom')}
          value={zoom}
          onValueChange={(next) => ctrl.setTimelineConfig({ zoom: next })}
          options={ZOOMS.map((z) => ({ value: z, label: t(`tl.zoom.${z}`) }))}
        />
        <button
          type="button"
          className={styles['toolButton']}
          onClick={() => {
            const el = scroller.current;
            if (!el) return;
            const target = Math.max(0, todayX - (el.clientWidth - LABEL_W) / 2);
            el.scrollTo({ left: rtl ? -target : target, behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
          }}
        >
          {t('tl.today')}
        </button>
      </div>
      <p id={hintId} className="sr-only">
        {t('tl.hint')}
      </p>
      <div
        ref={scroller}
        className={power['tl']}
        // A scrollable region must be keyboard reachable: focusable with an accessible name.
        // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex
        tabIndex={0}
        role="region"
        aria-label={t('tl.label')}
        aria-describedby={hintId}
      >
        <div className={power['tlCanvas']} style={{ inlineSize: LABEL_W + totalW, blockSize: HEAD_H + Math.max(items.length, 1) * ROW_H }}>
          <div className={power['tlHead']} style={{ blockSize: HEAD_H }} aria-hidden="true">
            <div className={power['tlCorner']} style={{ inlineSize: LABEL_W }}>
              {t('tl.rows')}
            </div>
            {ticks.map((tick) => (
              <span
                key={tick.key}
                className={power['tlTick']}
                data-major={tick.major || undefined}
                style={{ insetInlineStart: LABEL_W + tick.x }}
              >
                {tick.label}
              </span>
            ))}
          </div>
          <div
            className={power['tlToday']}
            aria-hidden="true"
            style={{ insetInlineStart: LABEL_W + todayX + px / 2, insetBlockStart: HEAD_H }}
          />
          <ul className={power['tlRows']} style={{ insetBlockStart: HEAD_H }}>
            {items.slice(firstRow, lastRow).map((item, i) => {
              const index = firstRow + i;
              const span = spanOf(item);
              const geo = barGeometry(span, range.start, px);
              const title = item.row.title.trim() === '' ? t('page.untitled') : item.row.title;
              const visible = geo.x + geo.width >= win.from && geo.x <= win.to;
              return (
                <li key={item.row.id} className={power['tlRow']} style={{ insetBlockStart: index * ROW_H, blockSize: ROW_H }}>
                  <span className={power['tlLabel']} style={{ inlineSize: LABEL_W }} dir="auto">
                    {title}
                  </span>
                  {visible ? (
                    <div
                      className={power['tlBarWrap']}
                      style={{ insetInlineStart: LABEL_W + geo.x, inlineSize: Math.max(geo.width, 6) }}
                      data-dragging={drag?.id === item.row.id || undefined}
                    >
                      <button
                        type="button"
                        className={power['tlBar']}
                        aria-label={t('tl.bar', { title, range: rangeText(span) })}
                        aria-describedby={hintId}
                        onKeyDown={(event) => onBarKey(event, item)}
                        onPointerDown={(event) => onDown(event, item, 'move')}
                        onPointerMove={onMove}
                        onPointerUp={onUp}
                        onPointerCancel={() => {
                          pointer.current = null;
                          setDrag(null);
                        }}
                        onClick={(event) => {
                          if (event.detail === 0) onOpenRow(item.row.id);
                        }}
                      >
                        <span className={power['tlBarText']} dir="auto">
                          {title}
                        </span>
                      </button>
                      <span
                        className={power['tlHandle']}
                        role="presentation"
                        title={t('tl.resizeEnd', { title })}
                        onPointerDown={(event) => {
                          event.stopPropagation();
                          onDown(event, item, 'end');
                        }}
                        onPointerMove={onMove}
                        onPointerUp={onUp}
                      />
                    </div>
                  ) : null}
                </li>
              );
            })}
          </ul>
        </div>
      </div>
      {undated.length > 0 ? (
        <p className={styles['hint']}>
          {`${t('tl.undated', { count: formatDigits(String(undated.length), digits) })} `}
          {undated.slice(0, 8).map((row, i) => (
            <span key={row.id}>
              {i > 0 ? ' ' : ''}
              <button type="button" className={power['inlineLink']} dir="auto" onClick={() => onOpenRow(row.id)}>
                {row.title.trim() === '' ? t('page.untitled') : row.title}
              </button>
            </span>
          ))}
        </p>
      ) : null}
    </div>
  );
}
