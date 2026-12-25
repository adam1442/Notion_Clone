import { rafCoalesce } from '@/core/observe';
import { useCallback, useLayoutEffect, useRef, useState } from 'react';
import { observeResize } from '@/ui/observers';

/**
 * Windowing math shared by VirtualList / VirtualTree. State only changes when the first visible row
 * changes (not on every scroll pixel), and scroll events are coalesced with rAF.
 */
export function useVirtualWindow(count: number, rowHeight: number, overscan = 8) {
  const ref = useRef<HTMLDivElement>(null);
  const raf = useRef(0);
  const [view, setView] = useState({ first: 0, height: 600 });

  const measure = useCallback(() => {
    const el = ref.current;
    if (!el) return;
    const first = Math.floor(el.scrollTop / rowHeight);
    const height = el.clientHeight;
    setView((v) => (v.first === first && v.height === height ? v : { first, height }));
  }, [rowHeight]);

  useLayoutEffect(() => {
    measure();
    const el = ref.current;
    if (!el) return;
    const ro = observeResize(el, rafCoalesce(measure));
    return () => {
      ro.disconnect();
      cancelAnimationFrame(raf.current);
    };
  }, [measure]);

  const onScroll = useCallback(() => {
    if (raf.current !== 0) return;
    raf.current = requestAnimationFrame(() => {
      raf.current = 0;
      measure();
    });
  }, [measure]);

  const scrollToIndex = useCallback(
    (index: number) => {
      const el = ref.current;
      if (!el) return;
      const top = index * rowHeight;
      if (top < el.scrollTop) el.scrollTop = top;
      else if (top + rowHeight > el.scrollTop + el.clientHeight) el.scrollTop = top + rowHeight - el.clientHeight;
    },
    [rowHeight],
  );

  const start = Math.max(0, view.first - overscan);
  const end = Math.min(count, view.first + Math.ceil(view.height / rowHeight) + overscan);
  return { ref, onScroll, start, end, totalHeight: count * rowHeight, scrollToIndex, pageSize: Math.max(1, Math.floor(view.height / rowHeight) - 1) };
}
