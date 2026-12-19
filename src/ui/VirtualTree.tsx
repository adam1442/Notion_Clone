import {
  memo, useCallback, useId, useImperativeHandle, useMemo, useRef, useState,
  type DragEvent as ReactDragEvent, type KeyboardEvent as ReactKeyboardEvent, type MouseEvent as ReactMouseEvent, type ReactNode, type Ref,
} from 'react';
import { UiIcon } from './icons/UiIcon';
import { useVirtualWindow } from './useVirtualWindow';

/** Default tree row height from `ui.density` (compact 22 / default 24 / comfortable 28). */
const densityRowHeight = (): number => ({ compact: 22, comfortable: 28 })[document.documentElement.dataset.density as 'compact' | 'comfortable'] ?? 24;

export interface TreeRowContext<T> {
  node: T;
  id: string;
  depth: number;
  expanded: boolean;
  expandable: boolean;
  selected: boolean;
  focused: boolean;
  index: number;
}

export interface VirtualTreeHandle {
  scrollToId(id: string): void;
  focusId(id: string): void;
  expand(id: string): void;
  collapse(id: string): void;
  setExpanded(ids: Iterable<string>): void;
  collapseAll(): void;
  getExpanded(): ReadonlySet<string>;
  focus(): void;
}

export interface VirtualTreeProps<T> {
  roots: readonly T[];
  /** `getId` and `getChildren` must be referentially stable (module functions or useCallback). */
  getId(node: T): string;
  /** `undefined` = leaf. An empty array = expandable but (currently) empty / not loaded yet. */
  getChildren(node: T): readonly T[] | undefined;
  /** Row content (icon + label). Wrap in useCallback: rows are memoized on the renderer identity. */
  renderRow(ctx: TreeRowContext<T>): ReactNode;
  /** Inline-edit slot: rendered instead of `renderRow` for the row whose id === `editingId`. */
  renderEditor?(ctx: TreeRowContext<T>): ReactNode;
  editingId?: string | null;
  /** Right-aligned row decorations (badges, "Active", counters). */
  renderDecorations?(ctx: TreeRowContext<T>): ReactNode;
  /** Bump when the data behind `roots`/`getChildren` was mutated in place to force re-flattening. */
  version?: number;
  rowHeight?: number;
  indent?: number;
  defaultExpandedIds?: Iterable<string>;
  selectedIds?: ReadonlySet<string>;
  onSelectionChange?(ids: ReadonlySet<string>, focusedId: string | null): void;
  /** Called after a node is expanded/collapsed — lazy loaders hook in here. */
  onExpandedChange?(node: T, expanded: boolean): void;
  /** Enter / double click. Double click additionally toggles expandable nodes. */
  onActivate?(node: T): void;
  /** `node === null` for the empty area. */
  onContextMenu?(node: T | null, e: ReactMouseEvent): void;
  getTypeAheadText?(node: T): string;
  onDragStart?(nodes: T[], e: ReactDragEvent): void;
  /** Call `e.preventDefault()` to accept the drop. */
  onDragOver?(node: T, e: ReactDragEvent): void;
  onDrop?(node: T, e: ReactDragEvent): void;
  ariaLabel: string;
  className?: string;
  ref?: Ref<VirtualTreeHandle>;
}

interface RowViewProps<T> {
  node: T;
  id: string;
  depth: number;
  index: number;
  expanded: boolean;
  expandable: boolean;
  selected: boolean;
  focused: boolean;
  editing: boolean;
  rowHeight: number;
  indent: number;
  domId: string;
  draggable: boolean;
  renderRow(ctx: TreeRowContext<T>): ReactNode;
  renderEditor?(ctx: TreeRowContext<T>): ReactNode;
  renderDecorations?(ctx: TreeRowContext<T>): ReactNode;
  onRowClick(e: ReactMouseEvent, index: number): void;
  onToggle(index: number): void;
  onRowDoubleClick(index: number): void;
  onRowContextMenu(e: ReactMouseEvent, index: number): void;
  onRowDragStart(e: ReactDragEvent, index: number): void;
  onRowDragOver(e: ReactDragEvent, index: number): void;
  onRowDrop(e: ReactDragEvent, index: number): void;
}

function RowViewInner<T>(p: RowViewProps<T>) {
  const ctx: TreeRowContext<T> = { node: p.node, id: p.id, depth: p.depth, expanded: p.expanded, expandable: p.expandable, selected: p.selected, focused: p.focused, index: p.index };
  return (
    <div
      id={p.domId}
      className="vt-row"
      role="treeitem"
      aria-level={p.depth + 1}
      aria-expanded={p.expandable ? p.expanded : undefined}
      aria-selected={p.selected}
      data-selected={p.selected || undefined}
      data-focused={p.focused || undefined}
      draggable={p.draggable || undefined}
      style={{ top: p.index * p.rowHeight, height: p.rowHeight, paddingLeft: 4 + p.depth * p.indent }}
      onClick={(e) => p.onRowClick(e, p.index)}
      onDoubleClick={() => p.onRowDoubleClick(p.index)}
      onContextMenu={(e) => p.onRowContextMenu(e, p.index)}
      onDragStart={(e) => p.onRowDragStart(e, p.index)}
      onDragOver={(e) => p.onRowDragOver(e, p.index)}
      onDrop={(e) => p.onRowDrop(e, p.index)}
    >
      <span
        className="vt-twisty"
        data-visible={p.expandable || undefined}
        onClick={(e) => {
          e.stopPropagation();
          if (p.expandable) p.onToggle(p.index);
        }}
      >
        {p.expandable && <UiIcon name={p.expanded ? 'chevron-down' : 'chevron-right'} size={14} />}
      </span>
      <div className="vt-content">{p.editing && p.renderEditor ? p.renderEditor(ctx) : p.renderRow(ctx)}</div>
      {p.renderDecorations && <div className="vt-deco">{p.renderDecorations(ctx)}</div>}
    </div>
  );
}
const RowView = memo(RowViewInner) as typeof RowViewInner;

interface Flat<T> {
  nodes: T[];
  ids: string[];
  depths: number[];
}

/** Windowed tree: only visible rows are mounted. Handles 50 000+ rows. See docs/ARCHITECTURE.md. */
export function VirtualTree<T>(props: VirtualTreeProps<T>) {
  const { roots, getId, getChildren, version = 0, rowHeight = densityRowHeight(), indent = 16, ref } = props;
  const base = useId();
  const [expanded, setExpandedState] = useState<ReadonlySet<string>>(() => new Set(props.defaultExpandedIds ?? []));
  const [innerSel, setInnerSel] = useState<ReadonlySet<string>>(() => new Set());
  const [focusedId, setFocusedId] = useState<string | null>(null);
  const anchorId = useRef<string | null>(null);
  const typed = useRef({ text: '', at: 0 });
  const selection = props.selectedIds ?? innerSel;

  const flat = useMemo<Flat<T>>(() => {
    const out: Flat<T> = { nodes: [], ids: [], depths: [] };
    const stack: { n: T; d: number }[] = [];
    for (let i = roots.length - 1; i >= 0; i--) stack.push({ n: roots[i], d: 0 });
    while (stack.length > 0) {
      const { n, d } = stack.pop() as { n: T; d: number };
      const id = getId(n);
      out.nodes.push(n);
      out.ids.push(id);
      out.depths.push(d);
      if (expanded.has(id)) {
        const kids = getChildren(n);
        if (kids) for (let i = kids.length - 1; i >= 0; i--) stack.push({ n: kids[i], d: d + 1 });
      }
    }
    return out;
    // `version` intentionally invalidates the memo when data is mutated in place.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [roots, expanded, version, getId, getChildren]);

  const win = useVirtualWindow(flat.nodes.length, rowHeight);
  const live = useRef({ flat, expanded, selection, focusedId, props, win });
  live.current = { flat, expanded, selection, focusedId, props, win };

  const setSelection = useCallback((next: ReadonlySet<string>, focus: string | null) => {
    setInnerSel(next);
    live.current.props.onSelectionChange?.(next, focus);
  }, []);

  const setNodeExpanded = useCallback((index: number, value: boolean) => {
    const { flat: f, expanded: ex, props: pr } = live.current;
    const id = f.ids[index];
    if (ex.has(id) === value) return;
    const next = new Set(ex);
    if (value) next.add(id);
    else next.delete(id);
    setExpandedState(next);
    pr.onExpandedChange?.(f.nodes[index], value);
  }, []);

  const focusIndex = useCallback(
    (index: number, mode: 'select' | 'extend' | 'focus') => {
      const { flat: f, win: w } = live.current;
      const i = Math.max(0, Math.min(f.ids.length - 1, index));
      const id = f.ids[i];
      if (id === undefined) return;
      setFocusedId(id);
      w.scrollToIndex(i);
      if (mode === 'select') {
        anchorId.current = id;
        setSelection(new Set([id]), id);
      } else if (mode === 'extend') {
        const a = anchorId.current === null ? i : Math.max(0, f.ids.indexOf(anchorId.current));
        setSelection(new Set(f.ids.slice(Math.min(a, i), Math.max(a, i) + 1)), id);
      }
    },
    [setSelection],
  );

  const onRowClick = useCallback(
    (e: ReactMouseEvent, index: number) => {
      const { flat: f, selection: sel } = live.current;
      const id = f.ids[index];
      setFocusedId(id);
      if (e.ctrlKey || e.metaKey) {
        const next = new Set(sel);
        if (next.has(id)) next.delete(id);
        else next.add(id);
        anchorId.current = id;
        setSelection(next, id);
      } else if (e.shiftKey && anchorId.current !== null) {
        const a = Math.max(0, f.ids.indexOf(anchorId.current));
        setSelection(new Set(f.ids.slice(Math.min(a, index), Math.max(a, index) + 1)), id);
      } else {
        anchorId.current = id;
        setSelection(new Set([id]), id);
      }
    },
    [setSelection],
  );

  const isExpandable = useCallback((index: number): boolean => live.current.props.getChildren(live.current.flat.nodes[index]) !== undefined, []);
  const onToggle = useCallback((index: number) => setNodeExpanded(index, !live.current.expanded.has(live.current.flat.ids[index])), [setNodeExpanded]);
  const onRowDoubleClick = useCallback(
    (index: number) => {
      const { flat: f, props: pr } = live.current;
      if (isExpandable(index)) onToggle(index);
      pr.onActivate?.(f.nodes[index]);
    },
    [isExpandable, onToggle],
  );
  const onRowContextMenu = useCallback(
    (e: ReactMouseEvent, index: number) => {
      const { flat: f, selection: sel, props: pr } = live.current;
      if (!pr.onContextMenu) return;
      e.stopPropagation();
      const id = f.ids[index];
      setFocusedId(id);
      if (!sel.has(id)) {
        anchorId.current = id;
        setSelection(new Set([id]), id);
      }
      pr.onContextMenu(f.nodes[index], e);
    },
    [setSelection],
  );
  const onRowDragStart = useCallback((e: ReactDragEvent, index: number) => {
    const { flat: f, selection: sel, props: pr } = live.current;
    const id = f.ids[index];
    const nodes = sel.has(id) ? f.nodes.filter((_, i) => sel.has(f.ids[i])) : [f.nodes[index]];
    pr.onDragStart?.(nodes, e);
  }, []);
  const onRowDragOver = useCallback((e: ReactDragEvent, index: number) => live.current.props.onDragOver?.(live.current.flat.nodes[index], e), []);
  const onRowDrop = useCallback((e: ReactDragEvent, index: number) => live.current.props.onDrop?.(live.current.flat.nodes[index], e), []);

  useImperativeHandle(
    ref,
    () => ({
      scrollToId: (id) => {
        const i = live.current.flat.ids.indexOf(id);
        if (i >= 0) live.current.win.scrollToIndex(i);
      },
      focusId: (id) => {
        const i = live.current.flat.ids.indexOf(id);
        if (i >= 0) focusIndex(i, 'select');
      },
      expand: (id) => {
        const i = live.current.flat.ids.indexOf(id);
        if (i >= 0) setNodeExpanded(i, true);
        else setExpandedState((s) => new Set(s).add(id));
      },
      collapse: (id) => {
        const i = live.current.flat.ids.indexOf(id);
        if (i >= 0) setNodeExpanded(i, false);
      },
      setExpanded: (ids) => setExpandedState(new Set(ids)),
      collapseAll: () => setExpandedState(new Set()),
      getExpanded: () => live.current.expanded,
      focus: () => live.current.win.ref.current?.focus(),
    }),
    [focusIndex, setNodeExpanded],
  );

  const onKeyDown = (e: ReactKeyboardEvent): void => {
    if (props.editingId) return; // the inline editor owns the keyboard
    const f = flat;
    const n = f.ids.length;
    if (n === 0) return;
    const cur = focusedId === null ? -1 : f.ids.indexOf(focusedId);
    const at = cur < 0 ? 0 : cur;
    const mode = e.shiftKey ? 'extend' : e.ctrlKey || e.metaKey ? 'focus' : 'select';
    switch (e.key) {
      case 'ArrowDown': focusIndex(cur < 0 ? 0 : at + 1, mode); break;
      case 'ArrowUp': focusIndex(cur < 0 ? 0 : at - 1, mode); break;
      case 'Home': focusIndex(0, mode); break;
      case 'End': focusIndex(n - 1, mode); break;
      case 'PageDown': focusIndex(at + win.pageSize, mode); break;
      case 'PageUp': focusIndex(at - win.pageSize, mode); break;
      case 'ArrowRight':
        if (cur >= 0 && isExpandable(cur)) {
          if (!expanded.has(f.ids[cur])) setNodeExpanded(cur, true);
          else if (cur + 1 < n && f.depths[cur + 1] > f.depths[cur]) focusIndex(cur + 1, 'select');
        }
        break;
      case 'ArrowLeft':
        if (cur >= 0) {
          if (isExpandable(cur) && expanded.has(f.ids[cur])) setNodeExpanded(cur, false);
          else {
            let p = cur - 1;
            while (p >= 0 && f.depths[p] >= f.depths[cur]) p--;
            if (p >= 0) focusIndex(p, 'select');
          }
        }
        break;
      case 'Enter':
        if (cur >= 0) props.onActivate?.(f.nodes[cur]);
        break;
      case ' ':
        if (cur >= 0) {
          const next = new Set(selection);
          if (next.has(f.ids[cur])) next.delete(f.ids[cur]);
          else next.add(f.ids[cur]);
          anchorId.current = f.ids[cur];
          setSelection(next, f.ids[cur]);
        }
        break;
      case 'a':
      case 'A':
        if (!(e.ctrlKey || e.metaKey)) return typeAhead(e);
        setSelection(new Set(f.ids), focusedId);
        break;
      default:
        return typeAhead(e);
    }
    e.preventDefault();
  };

  const typeAhead = (e: ReactKeyboardEvent): void => {
    if (e.key.length !== 1 || e.ctrlKey || e.altKey || e.metaKey) return;
    const t = typed.current;
    const now = Date.now();
    t.text = now - t.at > 700 ? e.key : t.text + e.key;
    t.at = now;
    const q = t.text.toLowerCase();
    const n = flat.ids.length;
    const cur = focusedId === null ? -1 : flat.ids.indexOf(focusedId);
    for (let k = 0; k < n; k++) {
      const i = (cur + (t.text.length > 1 ? 0 : 1) + k + n) % n;
      const text = props.getTypeAheadText ? props.getTypeAheadText(flat.nodes[i]) : flat.ids[i];
      if (text.toLowerCase().startsWith(q)) {
        focusIndex(i, 'select');
        break;
      }
    }
    e.preventDefault();
  };

  const rows: ReactNode[] = [];
  for (let i = win.start; i < win.end; i++) {
    const node = flat.nodes[i];
    const id = flat.ids[i];
    rows.push(
      <RowView<T>
        key={id}
        node={node}
        id={id}
        depth={flat.depths[i]}
        index={i}
        expanded={expanded.has(id)}
        expandable={getChildren(node) !== undefined}
        selected={selection.has(id)}
        focused={focusedId === id}
        editing={props.editingId === id}
        rowHeight={rowHeight}
        indent={indent}
        domId={`${base}-${i}`}
        draggable={!!props.onDragStart}
        renderRow={props.renderRow}
        renderEditor={props.renderEditor}
        renderDecorations={props.renderDecorations}
        onRowClick={onRowClick}
        onToggle={onToggle}
        onRowDoubleClick={onRowDoubleClick}
        onRowContextMenu={onRowContextMenu}
        onRowDragStart={onRowDragStart}
        onRowDragOver={onRowDragOver}
        onRowDrop={onRowDrop}
      />,
    );
  }

  const focusedIndex = focusedId === null ? -1 : flat.ids.indexOf(focusedId);
  return (
    <div
      ref={win.ref}
      className={`vt${props.className ? ` ${props.className}` : ''}`}
      role="tree"
      aria-label={props.ariaLabel}
      aria-multiselectable="true"
      aria-activedescendant={focusedIndex >= 0 ? `${base}-${focusedIndex}` : undefined}
      tabIndex={0}
      onScroll={win.onScroll}
      onKeyDown={onKeyDown}
      onContextMenu={(e) => props.onContextMenu?.(null, e)}
    >
      <div style={{ height: win.totalHeight, position: 'relative' }}>{rows}</div>
    </div>
  );
}
