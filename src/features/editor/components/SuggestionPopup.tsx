import {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from 'react';

export interface PopupEntry {
  id: string;
  title: string;
  description?: string;
  icon: ReactNode;
  /** Already-translated group heading; consecutive entries with the same value share a group. */
  group?: string;
}

export interface PopupProps {
  entries: PopupEntry[];
  /** Viewport rect of the trigger text; the popup is placed under (or above) it. */
  anchor: DOMRect | null;
  listboxId: string;
  label: string;
  emptyText: string;
  onSelect: (id: string) => void;
  /** Reports the active option id so the editor can expose `aria-activedescendant`. */
  onActiveChange: (optionId: string | null) => void;
}

export interface PopupHandle {
  onKeyDown: (event: KeyboardEvent) => boolean;
}

const optionId = (listboxId: string, entryId: string): string => `${listboxId}-${entryId}`;

/**
 * ARIA 1.2 combobox popup. DOM focus never leaves the editor (the caret must keep typing);
 * the editor element is the combobox (see suggestionRender) and points at the active option via
 * `aria-activedescendant`. Mouse selection uses `mousedown.preventDefault` to keep that focus.
 */
export const SuggestionPopup = forwardRef<PopupHandle, PopupProps>(function SuggestionPopup(
  { entries, anchor, listboxId, label, emptyText, onSelect, onActiveChange },
  ref,
) {
  const [active, setActive] = useState(0);
  const [style, setStyle] = useState<CSSProperties>({ visibility: 'hidden' });
  const rootRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  // A new result list starts at the top.
  useEffect(() => setActive(0), [entries]);

  const current = entries[active];
  useEffect(() => {
    onActiveChange(current ? optionId(listboxId, current.id) : null);
  }, [current, listboxId, onActiveChange]);

  useEffect(() => {
    if (!current) return;
    document.getElementById(optionId(listboxId, current.id))?.scrollIntoView({ block: 'nearest' });
  }, [current, listboxId]);

  // Physical viewport coordinates (from getBoundingClientRect) are positioned with left/top.
  useLayoutEffect(() => {
    const root = rootRef.current;
    if (!root || !anchor) return;
    const { width, height } = root.getBoundingClientRect();
    const margin = 8;
    const below = anchor.bottom + 6;
    const fitsBelow = below + height <= window.innerHeight - margin;
    const top = fitsBelow ? below : Math.max(margin, anchor.top - height - 6);
    const left = Math.min(Math.max(margin, anchor.left), window.innerWidth - width - margin);
    setStyle({ top, left, visibility: 'visible' });
  }, [anchor, entries]);

  useImperativeHandle(
    ref,
    () => ({
      onKeyDown: (event) => {
        if (entries.length === 0) return false;
        switch (event.key) {
          case 'ArrowDown':
            setActive((i) => (i + 1) % entries.length);
            return true;
          case 'ArrowUp':
            setActive((i) => (i - 1 + entries.length) % entries.length);
            return true;
          case 'Home':
            setActive(0);
            return true;
          case 'End':
            setActive(entries.length - 1);
            return true;
          case 'Enter':
          case 'Tab': {
            const entry = entries[active];
            if (!entry) return false;
            onSelect(entry.id);
            return true;
          }
          default:
            return false;
        }
      },
    }),
    [entries, active, onSelect],
  );

  const groups: Array<{ name: string | undefined; items: PopupEntry[] }> = [];
  for (const entry of entries) {
    const last = groups[groups.length - 1];
    if (last && last.name === entry.group) last.items.push(entry);
    else groups.push({ name: entry.group, items: [entry] });
  }

  return (
    <div ref={rootRef} className="dc-popup glass glass-strong glass-e2" style={style}>
      {entries.length === 0 ? (
        <div className="dc-popup-empty" role="status">
          {emptyText}
        </div>
      ) : null}
      <div
        ref={listRef}
        id={listboxId}
        role="listbox"
        aria-label={label}
        className="dc-popup-list"
        hidden={entries.length === 0}
      >
        {groups.map((group, gi) => (
          <div key={`${group.name ?? ''}-${gi}`} role="group" aria-label={group.name}>
            {group.name ? (
              <div className="dc-popup-group" aria-hidden="true">
                {group.name}
              </div>
            ) : null}
            {group.items.map((entry) => {
              const selected = current?.id === entry.id;
              return (
                // Options are driven by the editor's keyboard handler (aria-activedescendant);
                // they are not tab stops, so no key handlers belong on them.
                // eslint-disable-next-line jsx-a11y/click-events-have-key-events
                <div
                  key={entry.id}
                  id={optionId(listboxId, entry.id)}
                  role="option"
                  tabIndex={-1}
                  aria-selected={selected}
                  className="dc-popup-option"
                  data-active={selected ? 'true' : undefined}
                  onMouseDown={(event) => event.preventDefault()}
                  onMouseMove={() => setActive(entries.indexOf(entry))}
                  onClick={() => onSelect(entry.id)}
                >
                  <span className="dc-popup-icon" aria-hidden="true">
                    {entry.icon}
                  </span>
                  <span className="dc-popup-text">
                    <span className="dc-popup-title">{entry.title}</span>
                    {entry.description ? (
                      <span className="dc-popup-desc">{entry.description}</span>
                    ) : null}
                  </span>
                </div>
              );
            })}
          </div>
        ))}
      </div>
    </div>
  );
});
