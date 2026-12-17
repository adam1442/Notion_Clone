import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { VirtualList, type VirtualListHandle } from '@/ui/VirtualList';
import { FileIcon } from '@/ui/icons/FileIcon';
import { UiIcon } from '@/ui/icons/UiIcon';
import type { SymbolId } from '@/ui/icons/sprite';
import { MISS, TopK, extractPositions, prepareQuery, scoreText, toRanges } from './fuzzy';
import { Hl } from './Highlight';
import { closePopup, type ListPopupItem, type ListPopupSpec } from './popupStore';

/** Generic island popup: Recent Files, Recent Locations, File Structure, Refactor This, Generate, Context Actions. */
export default function ListPopup({ spec }: { spec: ListPopupSpec }) {
  const [items, setItems] = useState<ListPopupItem[] | null>(typeof spec.items === 'function' ? null : spec.items);
  const [toggle, setToggle] = useState(spec.toggle?.value ?? false);
  const [filter, setFilter] = useState('');
  const [active, setActive] = useState(0);
  const listRef = useRef<VirtualListHandle>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let dead = false;
    const src = spec.toggle && toggle !== spec.toggle.value ? spec.toggle.reload(toggle) : typeof spec.items === 'function' ? spec.items() : spec.items;
    void Promise.resolve(src).then((r) => !dead && setItems(r)).catch(() => !dead && setItems([]));
    return () => { dead = true; };
  }, [spec, toggle]);
  useEffect(() => inputRef.current?.focus(), []);

  const shown = useMemo(() => {
    if (!items) return [];
    const q = prepareQuery(filter);
    if (q.length === 0 || spec.filter === false) return items.map((it) => ({ it, ranges: undefined as [number, number][] | undefined }));
    const top = new TopK(500);
    items.forEach((it, i) => { const s = scoreText(q, it.label); if (s !== MISS) top.push(i, s, i); });
    return top.idx.map((i) => ({ it: items[i], ranges: toRanges(extractPositions(q, items[i].label)) }));
  }, [items, filter, spec.filter]);
  useEffect(() => setActive(0), [filter]);

  const run = useCallback((i: number): void => { const s = shown[i]; if (s && !s.it.disabled) { closePopup(); s.it.run(); } }, [shown]);
  const move = (to: number): void => { const i = Math.max(0, Math.min(shown.length - 1, to)); setActive(i); listRef.current?.scrollToIndex(i); };
  const onKeyDown = (e: React.KeyboardEvent): void => {
    if (e.key === 'Escape') { e.preventDefault(); closePopup(); }
    else if (e.key === 'ArrowDown') { e.preventDefault(); move(active + 1); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); move(active - 1); }
    else if (e.key === 'PageDown') { e.preventDefault(); move(active + 8); }
    else if (e.key === 'PageUp') { e.preventDefault(); move(active - 8); }
    else if (e.key === 'Enter') { e.preventDefault(); run(active); }
    else if (/^[1-9]$/.test(e.key) && e.altKey) { e.preventDefault(); run(Number(e.key) - 1); }
  };

  const renderRow = useCallback((i: number) => {
    const s = shown[i];
    if (!s) return null;
    const { it, ranges } = s;
    return (
      <div className={`se-row${it.disabled ? ' dim' : ''}`} style={{ paddingLeft: (it.indent ?? 0) * 14 }} onMouseDown={(e) => { e.preventDefault(); run(i); }}>
        {it.fileName ? <FileIcon name={it.fileName} /> : it.symbol ? <FileIcon symbol={it.symbol as SymbolId} /> : it.icon ? <UiIcon name={it.icon} size={16} /> : <span style={{ width: 16 }} />}
        <span className="se-title" dir="auto"><Hl text={it.label} ranges={ranges} /></span>
        {it.detail ? <span className="se-detail" dir="auto">{it.detail}</span> : null}
        <span className="se-spacer" />
        {it.shortcut ? <kbd className="se-kbd">{it.shortcut}</kbd> : null}
      </div>
    );
  }, [shown, run]);

  return createPortal(
    <div className="se-backdrop" onMouseDown={closePopup}>
      <div className="se lp" role="dialog" aria-label={spec.title} onMouseDown={(e) => e.stopPropagation()}>
        <div className="se-head">
          <span className="lp-title">{spec.title}</span>
          {spec.toggle ? <label className="se-np"><input type="checkbox" checked={toggle} onChange={(e) => setToggle(e.target.checked)} /> {spec.toggle.label}</label> : null}
        </div>
        <input ref={inputRef} className="se-input" dir="auto" spellCheck={false} placeholder={spec.hint ?? 'Type to filter'} value={filter} onChange={(e) => setFilter(e.target.value)} onKeyDown={onKeyDown} aria-label={spec.title} />
        <div className="se-body"><div className="se-list">
          {shown.length > 0 ? <VirtualList ref={listRef} count={shown.length} rowHeight={28} ariaLabel={spec.title} renderRow={renderRow} activeIndex={active} onActiveIndexChange={setActive} onActivate={run} /> : <div className="se-empty">{items === null ? 'Loading…' : spec.empty ?? 'Nothing to show'}</div>}
        </div></div>
        <div className="se-foot"><span>↑↓ navigate</span><span>Enter select</span><span>Esc close</span></div>
      </div>
    </div>,
    document.body,
  );
}
