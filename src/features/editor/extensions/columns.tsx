import { mergeAttributes, Node, type JSONContent } from '@tiptap/core';
import type { Node as PMNode } from '@tiptap/pm/model';
import { NodeViewContent, NodeViewWrapper, ReactNodeViewRenderer, type NodeViewProps } from '@tiptap/react';
import { useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent } from 'react';
import { useT } from '@/i18n/useT';

/**
 * Multi-column layout: `columns` (2-4 `column` children) rendered as a CSS grid. Column widths are
 * stored as relative weights on each `column` (`width`, default 1) and drive `grid-template-columns`
 * through a CSS variable, so the stacked layout below 640px (editor.css, container query) can override it.
 * Direction: the grid inherits the block direction, so the first column is on the right in RTL and the
 * resize handles are positioned with `inset-inline-start` (logical), which mirrors for free; only the
 * pointer/keyboard arithmetic needs the direction.
 */
const MIN_WEIGHT = 0.3;
const KEY_STEP = 0.05;

function weightsOf(node: PMNode): number[] {
  const out: number[] = [];
  node.forEach((child) => {
    const w = child.attrs['width'];
    out.push(typeof w === 'number' && w > 0 ? w : 1);
  });
  return out;
}

export function columnsContent(count: number): JSONContent {
  return {
    type: 'columns',
    content: Array.from({ length: count }, () => ({ type: 'column', content: [{ type: 'paragraph' }] })),
  };
}

function ColumnsView({ node, editor, getPos }: NodeViewProps) {
  const t = useT();
  const gridRef = useRef<HTMLDivElement>(null);
  const liveRef = useRef<number[] | null>(null);
  const [live, setLive] = useState<number[] | null>(null);
  const base = weightsOf(node);
  const weights = live ?? base;
  const total = weights.reduce((a, b) => a + b, 0);

  const commit = (next: number[]): void => {
    const pos = getPos();
    if (typeof pos !== 'number') return;
    editor
      .chain()
      .command(({ tr }) => {
        node.forEach((child, offset, index) => {
          const w = next[index];
          if (w !== undefined && w !== child.attrs['width']) {
            tr.setNodeMarkup(pos + 1 + offset, undefined, { ...child.attrs, width: Number(w.toFixed(3)) });
          }
        });
        return true;
      })
      .run();
    liveRef.current = null;
    setLive(null);
  };

  const resized = (from: number[], index: number, delta: number): number[] => {
    const a = from[index] ?? 1;
    const b = from[index + 1] ?? 1;
    const pair = a + b;
    const next = Math.min(pair - MIN_WEIGHT, Math.max(MIN_WEIGHT, a + delta));
    const out = [...from];
    out[index] = next;
    out[index + 1] = pair - next;
    return out;
  };

  const onPointerDown = (index: number) => (event: PointerEvent<HTMLDivElement>) => {
    const grid = gridRef.current;
    if (!grid || event.button !== 0) return;
    event.preventDefault();
    const rect = grid.getBoundingClientRect();
    const rtl = getComputedStyle(grid).direction === 'rtl';
    const startX = event.clientX;
    const start = base;
    const startTotal = total;
    const move = (e: globalThis.PointerEvent): void => {
      const dx = (e.clientX - startX) * (rtl ? -1 : 1);
      const next = resized(start, index, (dx / rect.width) * startTotal);
      liveRef.current = next;
      setLive(next);
    };
    const up = (): void => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      if (liveRef.current) commit(liveRef.current);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  };

  const onKeyDown = (index: number) => (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    event.preventDefault();
    const rtl = gridRef.current ? getComputedStyle(gridRef.current).direction === 'rtl' : false;
    // ArrowRight moves the divider visually right: that grows the first column in LTR and shrinks it in RTL.
    const sign = (event.key === 'ArrowRight' ? 1 : -1) * (rtl ? -1 : 1);
    commit(resized(base, index, sign * KEY_STEP * total));
  };

  let acc = 0;
  const handles = weights.slice(0, -1).map((w, index) => {
    acc += w;
    const pair = w + (weights[index + 1] ?? 0);
    return (
      // WAI-ARIA "window splitter": a separator that is focusable and operated with the arrow keys.
      // eslint-disable-next-line jsx-a11y/no-noninteractive-element-interactions
      <div
        key={index}
        role="separator"
        aria-orientation="vertical"
        // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex
        tabIndex={0}
        aria-label={t('ed.columns.resize', { n: index + 1, m: index + 2 })}
        aria-valuemin={Math.round((MIN_WEIGHT / pair) * 100)}
        aria-valuemax={Math.round(((pair - MIN_WEIGHT) / pair) * 100)}
        aria-valuenow={Math.round((w / pair) * 100)}
        className="dc-col-handle"
        contentEditable={false}
        style={{ insetInlineStart: `${(acc / total) * 100}%` }}
        onPointerDown={onPointerDown(index)}
        onKeyDown={onKeyDown(index)}
      />
    );
  });

  return (
    <NodeViewWrapper className="dc-columns" data-count={weights.length}>
      <NodeViewContent
        ref={gridRef}
        className="dc-columns-grid"
        style={{ '--cols': weights.map((w) => `${w}fr`).join(' ') } as CSSProperties}
      />
      {handles}
    </NodeViewWrapper>
  );
}

export const Column = Node.create({
  name: 'column',
  content: 'block+',
  isolating: true,
  defining: true,

  addAttributes() {
    return {
      width: {
        default: 1,
        parseHTML: (el: HTMLElement) => Number(el.getAttribute('data-width')) || 1,
        renderHTML: (attrs: Record<string, unknown>) => ({ 'data-width': String(attrs['width'] ?? 1) }),
      },
    };
  },
  parseHTML() {
    return [{ tag: 'div[data-type="column"]' }];
  },
  renderHTML({ HTMLAttributes }) {
    return ['div', mergeAttributes(HTMLAttributes, { 'data-type': 'column', class: 'dc-column' }), 0];
  },
});

export const Columns = Node.create({
  name: 'columns',
  group: 'block',
  content: 'column{2,4}',
  isolating: true,
  defining: true,

  parseHTML() {
    return [{ tag: 'div[data-type="columns"]' }];
  },
  renderHTML({ HTMLAttributes }) {
    return ['div', mergeAttributes(HTMLAttributes, { 'data-type': 'columns', class: 'dc-columns-grid' }), 0];
  },
  addNodeView() {
    return ReactNodeViewRenderer(ColumnsView);
  },
});
