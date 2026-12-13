import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { MessageKey } from '@/i18n';
import { useT } from '@/i18n/useT';
import { useUiStore } from '@/store/uiStore';
import { Button } from '@/ui/Button';
import { modKey } from '@/ui/platform';
import styles from './Tour.module.css';

/** localStorage (not IndexedDB): the tour state is UI-only and must be readable synchronously at boot. */
export const TOUR_KEY = 'daftar.tour';

const STEPS = [
  { target: 'sidebar', title: 'tour.s1.title', body: 'tour.s1.body' },
  { target: 'search', title: 'tour.s2.title', body: 'tour.s2.body' },
  { target: 'new', title: 'tour.s3.title', body: 'tour.s3.body' },
  { target: 'settings', title: 'tour.s4.title', body: 'tour.s4.body' },
] as const satisfies readonly { target: string; title: MessageKey; body: MessageKey }[];

export function tourSeen(): boolean {
  try {
    return localStorage.getItem(TOUR_KEY) === 'done';
  } catch {
    return true; // storage blocked: never nag
  }
}

interface Box {
  top: number;
  left: number;
  width: number;
  height: number;
}

/**
 * Four-step tour that spotlights the real controls (`[data-tour=…]`). It is non-modal for the app (nothing is
 * made inert, the highlighted UI is real) but its card owns focus: focus moves to the card on open and on every
 * step, Tab cycles inside it, Escape skips, and focus returns to where it was when the tour ends.
 */
export function Tour() {
  const t = useT();
  const setOpen = useUiStore((s) => s.setTourOpen);
  const [step, setStep] = useState(0);
  const [box, setBox] = useState<Box | null>(null);
  const cardRef = useRef<HTMLDivElement>(null);
  const returnTo = useRef<Element | null>(document.activeElement);
  const current = STEPS[step] ?? STEPS[0];
  const last = step === STEPS.length - 1;

  const finish = (): void => {
    try {
      localStorage.setItem(TOUR_KEY, 'done');
    } catch {
      // ignore: the tour may show once more
    }
    setOpen(false);
    if (returnTo.current instanceof HTMLElement) returnTo.current.focus();
  };

  useLayoutEffect(() => {
    const measure = (): void => {
      const el = document.querySelector<HTMLElement>(`[data-tour="${current.target}"]`);
      if (!el) return setBox(null);
      el.scrollIntoView({ block: 'nearest' });
      const r = el.getBoundingClientRect();
      setBox({ top: r.top, left: r.left, width: r.width, height: r.height });
    };
    // The sidebar may be closed (narrow screens): the tour needs it open to point at real controls.
    useUiStore.getState().setSidebarOpen(true);
    const id = requestAnimationFrame(measure);
    window.addEventListener('resize', measure);
    return () => {
      cancelAnimationFrame(id);
      window.removeEventListener('resize', measure);
    };
  }, [current.target]);

  useEffect(() => {
    cardRef.current?.querySelector<HTMLElement>('[data-primary]')?.focus();
  }, [step]);

  const onKeyDown = (event: React.KeyboardEvent): void => {
    if (event.key === 'Escape') {
      event.stopPropagation();
      finish();
    } else if (event.key === 'Tab') {
      const focusable = Array.from(cardRef.current?.querySelectorAll<HTMLElement>('button') ?? []);
      const first = focusable[0];
      const lastEl = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        lastEl?.focus();
      } else if (!event.shiftKey && document.activeElement === lastEl) {
        event.preventDefault();
        first?.focus();
      }
    }
  };

  const rtl = document.documentElement.dir === 'rtl';
  const cardStyle = box
    ? {
        insetBlockStart: Math.max(12, Math.min(box.top, window.innerHeight - 260)),
        insetInlineStart: rtl ? window.innerWidth - box.left + 14 : box.left + box.width + 14,
      }
    : { insetBlockStart: 96, insetInlineStart: 24 };

  return (
    <>
      <div className={styles['scrim']} aria-hidden="true" />
      {box ? (
        <div
          className={styles['spot']}
          aria-hidden="true"
          style={{ top: box.top - 4, left: box.left - 4, width: box.width + 8, height: box.height + 8 }}
        />
      ) : null}
      {/* eslint-disable-next-line jsx-a11y/no-noninteractive-element-interactions -- the handler only traps Tab and handles Escape for the dialog */}
      <div
        ref={cardRef}
        role="dialog"
        aria-label={t('tour.label')}
        aria-describedby="tour-body"
        className={styles['card']}
        style={cardStyle}
        onKeyDown={onKeyDown}
      >
        <p className={styles['step']}>{t('tour.step', { n: step + 1, total: STEPS.length })}</p>
        <h2 className={styles['title']}>{t(current.title)}</h2>
        <p id="tour-body" className={styles['body']} aria-live="polite">
          {t(current.body, { shortcut: `${modKey()}K` })}
        </p>
        <div className={styles['actions']}>
          <Button variant="ghost" size="sm" onClick={finish}>
            {t('tour.skip')}
          </Button>
          <span className={styles['spacer']} />
          {step > 0 ? (
            <Button size="sm" onClick={() => setStep(step - 1)}>
              {t('tour.back')}
            </Button>
          ) : null}
          <Button variant="primary" size="sm" data-primary onClick={() => (last ? finish() : setStep(step + 1))}>
            {last ? t('tour.done') : t('tour.next')}
          </Button>
        </div>
      </div>
    </>
  );
}
