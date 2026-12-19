import { useEffect, useLayoutEffect, useRef, useState } from 'react';

interface Tip {
  text: string;
  shortcut?: string;
  desc?: string;
  rect: DOMRect;
  side: string;
}

const DELAY_MS = 500;

/**
 * Single shared tooltip instance. Any element opts in with `data-tooltip="Text"` (plus optional
 * `data-tooltip-shortcut` / `data-tooltip-side`), so there is no per-element React cost.
 */
export function TooltipHost() {
  const [tip, setTip] = useState<Tip | null>(null);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | null = null;
    let current: HTMLElement | null = null;
    let shown = false;
    let lastHide = 0;
    const hide = (): void => {
      if (shown) lastHide = Date.now();
      shown = false;
      if (timer !== null) clearTimeout(timer);
      timer = null;
      current = null;
      setTip(null);
    };
    const over = (e: PointerEvent): void => {
      const el = e.target instanceof Element ? (e.target.closest('[data-tooltip]') as HTMLElement | null) : null;
      if (el === current) return;
      hide();
      if (!el || !el.dataset.tooltip) return;
      current = el;
      // moving between neighbouring toolbar buttons: the next tooltip appears almost immediately
      timer = setTimeout(() => {
        shown = true;
        setTip({ text: el.dataset.tooltip ?? '', shortcut: el.dataset.tooltipShortcut, desc: el.dataset.tooltipDesc, rect: el.getBoundingClientRect(), side: el.dataset.tooltipSide ?? 'bottom' });
      }, Date.now() - lastHide < 400 ? 60 : DELAY_MS);
    };
    document.addEventListener('pointerover', over);
    document.addEventListener('pointerdown', hide, true);
    document.addEventListener('keydown', hide, true);
    window.addEventListener('blur', hide);
    return () => {
      hide();
      document.removeEventListener('pointerover', over);
      document.removeEventListener('pointerdown', hide, true);
      document.removeEventListener('keydown', hide, true);
      window.removeEventListener('blur', hide);
    };
  }, []);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!tip || !el) return;
    const { rect, side } = tip;
    const w = el.offsetWidth;
    const h = el.offsetHeight;
    let left = rect.left + rect.width / 2 - w / 2;
    let top = rect.bottom + 6;
    if (side === 'right') {
      left = rect.right + 8;
      top = rect.top + rect.height / 2 - h / 2;
    } else if (side === 'left') {
      left = rect.left - w - 8;
      top = rect.top + rect.height / 2 - h / 2;
    } else if (side === 'top' || top + h > window.innerHeight - 4) top = rect.top - h - 6;
    el.style.left = `${Math.round(Math.max(4, Math.min(left, window.innerWidth - w - 4)))}px`;
    el.style.top = `${Math.round(Math.max(4, Math.min(top, window.innerHeight - h - 4)))}px`;
    el.style.visibility = 'visible';
  }, [tip]);

  if (!tip) return null;
  return (
    <div ref={ref} className="tooltip" role="tooltip" style={{ visibility: 'hidden' }}>
      <div className="tooltip-head">
        <span>{tip.text}</span>
        {tip.shortcut && <span className="tooltip-key">{tip.shortcut}</span>}
      </div>
      {tip.desc && <div className="tooltip-desc">{tip.desc}</div>}
    </div>
  );
}
