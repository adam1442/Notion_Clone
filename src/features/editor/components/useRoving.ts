import { useEffect, type KeyboardEvent, type RefObject } from 'react';

const ITEM = '[data-toolbar-item]';

/**
 * WAI-ARIA toolbar keyboard model: a single tab stop, arrows (mirrored in RTL), Home/End, and
 * Escape to leave. Items opt in with `data-toolbar-item`. DOM-level tabindex management keeps it
 * working for Radix triggers whose props we do not own.
 */
export function useRovingToolbar(
  rootRef: RefObject<HTMLElement | null>,
  active: boolean,
  onEscape: () => void,
): { onKeyDown: (event: KeyboardEvent<HTMLElement>) => void } {
  useEffect(() => {
    const root = rootRef.current;
    if (!root || !active) return;
    const items = [...root.querySelectorAll<HTMLElement>(ITEM)];
    items.forEach((el, i) => {
      el.tabIndex = i === 0 ? 0 : -1;
    });
    const onFocusIn = (event: FocusEvent): void => {
      const target = (event.target as HTMLElement).closest<HTMLElement>(ITEM);
      if (!target) return;
      root.querySelectorAll<HTMLElement>(ITEM).forEach((el) => {
        el.tabIndex = el === target ? 0 : -1;
      });
    };
    root.addEventListener('focusin', onFocusIn);
    return () => root.removeEventListener('focusin', onFocusIn);
  }, [rootRef, active]);

  return {
    onKeyDown: (event) => {
      const root = rootRef.current;
      if (!root) return;
      if (event.key === 'Escape') {
        event.preventDefault();
        onEscape();
        return;
      }
      const items = [...root.querySelectorAll<HTMLElement>(ITEM)];
      const index = items.findIndex(
        (el) => el === document.activeElement || el.contains(document.activeElement),
      );
      if (index < 0) return;
      const rtl = getComputedStyle(root).direction === 'rtl';
      let next = index;
      if (event.key === 'ArrowRight') next = index + (rtl ? -1 : 1);
      else if (event.key === 'ArrowLeft') next = index + (rtl ? 1 : -1);
      else if (event.key === 'Home') next = 0;
      else if (event.key === 'End') next = items.length - 1;
      else return;
      event.preventDefault();
      items[(next + items.length) % items.length]?.focus();
    },
  };
}
