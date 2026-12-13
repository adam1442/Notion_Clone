import {
  DndContext,
  DragOverlay,
  PointerSensor,
  pointerWithin,
  useSensor,
  useSensors,
  type Announcements,
  type DragEndEvent,
  type DragMoveEvent,
  type DragStartEvent,
} from '@dnd-kit/core';
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
} from 'react';
import { useMatch } from 'react-router-dom';
import { flattenVisible, getChildren, wouldCreateCycle, type FlatNode } from '@/core/lib/tree';
import type { ID, Page } from '@/core/model/types';
import { useT, useDirection, useFormat } from '@/i18n/useT';
import { useSidebarIndex } from '@/store/selectors';
import { useUiStore } from '@/store/uiStore';
import { useWorkspaceStore } from '@/store/workspaceStore';
import { PageTreeItem } from './PageTreeItem';
import styles from './PageTree.module.css';
import {
  TreeContext,
  type DropPosition,
  type DropTarget,
  type TreeContextValue,
} from './treeContext';
import { usePageActions } from './usePageActions';

type MoveIntent = 'up' | 'down' | 'outdent' | 'indent';

const TYPEAHEAD_RESET_MS = 600;
const AUTO_EXPAND_MS = 700;

// dnd-kit's default announcements ("Picked up draggable item …") are not meaningful here;
// the outcome of every move is announced through the app's own aria-live region instead.
const silentAnnouncements: Announcements = {
  onDragStart: () => undefined,
  onDragMove: () => undefined,
  onDragOver: () => undefined,
  onDragEnd: () => undefined,
  onDragCancel: () => undefined,
};

export function PageTree() {
  const t = useT();
  const fmt = useFormat();
  const dir = useDirection();
  const index = useSidebarIndex();
  const expanded = useUiStore((s) => s.expanded);
  const renamingId = useUiStore((s) => s.renamingId);
  const activeId = useMatch('/p/:id')?.params['id'] ?? null;
  const actions = usePageActions();
  const movePage = useWorkspaceStore((s) => s.movePage);
  const renamePage = useWorkspaceStore((s) => s.renamePage);

  const [tabStop, setTabStop] = useState<ID | null>(null);
  const [drop, setDrop] = useState<DropTarget | null>(null);
  const [dragId, setDragId] = useState<ID | null>(null);
  const treeRef = useRef<HTMLDivElement>(null);
  const pendingFocus = useRef<ID | null>(null);
  const typeahead = useRef<{ buffer: string; timer: ReturnType<typeof setTimeout> | null }>({
    buffer: '',
    timer: null,
  });

  const roots = getChildren(index, null);
  const flat = useMemo(
    () => flattenVisible(index, (id) => Boolean(expanded[id])),
    [index, expanded],
  );
  const tabStopId =
    (tabStop !== null && flat.some((n) => n.page.id === tabStop) ? tabStop : null) ??
    flat.find((n) => n.page.id === activeId)?.page.id ??
    flat[0]?.page.id ??
    null;

  const labelOf = useCallback(
    (page: Page): string => (page.title.trim() ? page.title : t('page.untitled')),
    [t],
  );

  // A target can be mounted one frame later (e.g. a child of a just-expanded parent), so retry.
  const focusItem = useCallback((id: ID, attemptsLeft = 12) => {
    setTabStop(id);
    const el = treeRef.current?.querySelector<HTMLElement>(`[data-page-id="${id}"]`);
    if (el) el.focus();
    else if (attemptsLeft > 0) requestAnimationFrame(() => focusItem(id, attemptsLeft - 1));
  }, []);

  // After a keyboard move or rename the focused element may have been re-created: restore focus.
  useLayoutEffect(() => {
    const id = pendingFocus.current;
    if (id && renamingId === null) {
      pendingFocus.current = null;
      focusItem(id);
    }
  }, [flat, renamingId, focusItem]);

  const toggle = useCallback((id: ID) => {
    const ui = useUiStore.getState();
    ui.setExpanded(id, !ui.expanded[id]);
  }, []);

  const commitRename = useCallback(
    (id: ID, title: string | null, refocus: boolean) => {
      if (title !== null) renamePage(id, title.trim());
      if (refocus) pendingFocus.current = id;
      useUiStore.getState().setRenaming(null);
    },
    [renamePage],
  );

  const ctx = useMemo<TreeContextValue>(
    () => ({
      activeId,
      tabStopId,
      renamingId,
      drop,
      dragId,
      isExpanded: (id) => Boolean(expanded[id]),
      childrenOf: (id) => getChildren(index, id),
      toggle,
      setTabStop,
      commitRename,
    }),
    [activeId, tabStopId, renamingId, drop, dragId, expanded, index, toggle, commitRename],
  );

  // ---- Keyboard move (Alt+Shift+Arrows): the accessible alternative to drag & drop ----
  const moveByKeyboard = (id: ID, intent: MoveIntent): void => {
    const page = index.byId.get(id);
    if (!page) return;
    const announce = useUiStore.getState().announce;
    const blocked = (): void => announce(t('announce.moveBlocked', { title: labelOf(page) }));
    const siblings = getChildren(index, page.parentId);
    const at = siblings.findIndex((p) => p.id === id);
    let parentId = page.parentId;
    let position = at;
    let message = '';

    if (intent === 'up' || intent === 'down') {
      position = intent === 'up' ? at - 1 : at + 1;
      if (position < 0 || position >= siblings.length) return blocked();
      message = t('announce.movedPosition', {
        title: labelOf(page),
        position: fmt.number(position + 1),
        total: fmt.number(siblings.length),
      });
    } else if (intent === 'outdent') {
      const parent = page.parentId !== null ? index.byId.get(page.parentId) : undefined;
      if (!parent) return blocked();
      parentId = parent.parentId;
      const uncles = getChildren(index, parentId).filter((p) => p.id !== id);
      position = uncles.findIndex((p) => p.id === parent.id) + 1;
      const grandparent = parentId !== null ? index.byId.get(parentId) : undefined;
      message = grandparent
        ? t('announce.movedInto', { title: labelOf(page), parent: labelOf(grandparent) })
        : t('announce.movedRoot', { title: labelOf(page) });
    } else {
      const previous = siblings[at - 1];
      if (!previous) return blocked();
      parentId = previous.id;
      position = getChildren(index, previous.id).length;
      message = t('announce.movedInto', { title: labelOf(page), parent: labelOf(previous) });
    }

    if (movePage(id, parentId, position)) {
      pendingFocus.current = id;
      announce(message);
    }
  };

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>): void => {
    const target = event.target as HTMLElement;
    // Ignore keys typed into the rename input, buttons inside rows and portalled menus.
    if (target instanceof HTMLInputElement || target.closest('button')) return;
    const itemEl = target.closest<HTMLElement>('[role="treeitem"]');
    const id = itemEl?.dataset['pageId'];
    if (!id) return;
    const at = flat.findIndex((n) => n.page.id === id);
    const node: FlatNode | undefined = flat[at];
    if (!node) return;

    // "Toward the start of the line" is Left in LTR and Right in RTL.
    const startKey = dir === 'rtl' ? 'ArrowRight' : 'ArrowLeft';
    const endKey = dir === 'rtl' ? 'ArrowLeft' : 'ArrowRight';

    if (event.altKey && event.shiftKey) {
      const intent: MoveIntent | null =
        event.key === 'ArrowUp'
          ? 'up'
          : event.key === 'ArrowDown'
            ? 'down'
            : event.key === startKey
              ? 'outdent'
              : event.key === endKey
                ? 'indent'
                : null;
      if (intent) {
        event.preventDefault();
        moveByKeyboard(id, intent);
      }
      return;
    }
    if (event.ctrlKey || event.metaKey || event.altKey) return;

    switch (event.key) {
      case 'ArrowDown':
        event.preventDefault();
        if (flat[at + 1]) focusItem(flat[at + 1]!.page.id);
        return;
      case 'ArrowUp':
        event.preventDefault();
        if (flat[at - 1]) focusItem(flat[at - 1]!.page.id);
        return;
      case 'Home':
        event.preventDefault();
        if (flat[0]) focusItem(flat[0].page.id);
        return;
      case 'End':
        event.preventDefault();
        if (flat.length > 0) focusItem(flat[flat.length - 1]!.page.id);
        return;
      case endKey:
        event.preventDefault();
        if (node.hasChildren && !node.expanded) toggle(id);
        else if (node.expanded && flat[at + 1]) focusItem(flat[at + 1]!.page.id);
        return;
      case startKey:
        event.preventDefault();
        if (node.expanded) toggle(id);
        else if (node.parentId !== null) focusItem(node.parentId);
        return;
      case 'Enter':
      case ' ':
        event.preventDefault();
        actions.open(id);
        return;
      case 'F2':
        event.preventDefault();
        actions.rename(id);
        return;
      case 'Delete':
        event.preventDefault();
        actions.trash(id);
        return;
      case '*': {
        event.preventDefault();
        const siblingIds = getChildren(index, node.parentId)
          .filter((p) => getChildren(index, p.id).length > 0)
          .map((p) => p.id);
        useUiStore.getState().expandMany(siblingIds);
        return;
      }
      default:
        break;
    }

    // Type-ahead: jump to the next visible item whose title starts with the typed prefix.
    if (event.key.length === 1 && event.key.trim() !== '') {
      const state = typeahead.current;
      if (state.timer) clearTimeout(state.timer);
      state.buffer += event.key.toLocaleLowerCase();
      state.timer = setTimeout(() => {
        state.buffer = '';
      }, TYPEAHEAD_RESET_MS);
      const startAt = state.buffer.length === 1 ? at + 1 : at;
      const ordered = [...flat.slice(startAt), ...flat.slice(0, startAt)];
      const match = ordered.find((n) =>
        labelOf(n.page).toLocaleLowerCase().startsWith(state.buffer),
      );
      if (match) focusItem(match.page.id);
    }
  };

  // ---- Pointer drag & drop ----
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }));

  const computeDrop = (event: DragMoveEvent | DragEndEvent): DropTarget | null => {
    const { active, over, activatorEvent, delta } = event;
    if (!over || over.id === active.id) return null;
    const overPage = index.byId.get(String(over.id));
    if (!overPage) return null;
    const startY = 'clientY' in activatorEvent ? (activatorEvent as MouseEvent).clientY : 0;
    const ratio = (startY + delta.y - over.rect.top) / Math.max(1, over.rect.height);
    const position: DropPosition = ratio < 0.28 ? 'before' : ratio > 0.72 ? 'after' : 'inside';
    const parentId = position === 'inside' ? overPage.id : overPage.parentId;
    return {
      id: overPage.id,
      position,
      valid: !wouldCreateCycle(index, String(active.id), parentId),
    };
  };

  const onDragStart = (event: DragStartEvent): void => setDragId(String(event.active.id));

  const onDragMove = (event: DragMoveEvent): void => {
    const next = computeDrop(event);
    setDrop((prev) =>
      prev?.id === next?.id && prev?.position === next?.position && prev?.valid === next?.valid
        ? prev
        : next,
    );
  };

  const onDragEnd = (event: DragEndEvent): void => {
    const target = computeDrop(event);
    setDrop(null);
    setDragId(null);
    if (!target) return;
    const movingId = String(event.active.id);
    const moving = index.byId.get(movingId);
    const over = index.byId.get(target.id);
    if (!moving || !over) return;

    let parentId: ID | null;
    let position: number;
    if (target.position === 'inside') {
      parentId = over.id;
      position = getChildren(index, over.id).filter((p) => p.id !== movingId).length;
    } else {
      parentId = over.parentId;
      const siblings = getChildren(index, parentId).filter((p) => p.id !== movingId);
      const at = siblings.findIndex((p) => p.id === over.id);
      position = target.position === 'before' ? at : at + 1;
    }
    if (!movePage(movingId, parentId, position)) return;

    const announce = useUiStore.getState().announce;
    const parent = parentId !== null ? index.byId.get(parentId) : undefined;
    announce(
      parent
        ? t('announce.movedInto', { title: labelOf(moving), parent: labelOf(parent) })
        : t('announce.movedRoot', { title: labelOf(moving) }),
    );
  };

  const clearDrag = (): void => {
    setDrop(null);
    setDragId(null);
  };

  // Hovering a collapsed parent while dragging opens it so deep targets are reachable.
  useEffect(() => {
    if (drop?.position !== 'inside' || !drop.valid) return;
    const id = drop.id;
    if (getChildren(index, id).length === 0 || expanded[id]) return;
    const timer = setTimeout(() => useUiStore.getState().setExpanded(id, true), AUTO_EXPAND_MS);
    return () => clearTimeout(timer);
  }, [drop, index, expanded]);

  const dragged = dragId ? index.byId.get(dragId) : undefined;

  if (roots.length === 0) return null;

  return (
    <TreeContext.Provider value={ctx}>
      <DndContext
        sensors={sensors}
        collisionDetection={pointerWithin}
        accessibility={{
          announcements: silentAnnouncements,
          screenReaderInstructions: { draggable: t('tree.moveHint') },
        }}
        onDragStart={onDragStart}
        onDragMove={onDragMove}
        onDragEnd={onDragEnd}
        onDragCancel={clearDrag}
      >
        {/* Roving tabindex: the tree items hold the single tab stop, not the container. */}
        {/* eslint-disable-next-line jsx-a11y/interactive-supports-focus */}
        <div
          ref={treeRef}
          role="tree"
          aria-label={t('tree.label')}
          aria-describedby="page-tree-hint"
          className={styles['tree']}
          onKeyDown={onKeyDown}
        >
          {roots.map((page, i) => (
            <PageTreeItem
              key={page.id}
              page={page}
              level={1}
              posInSet={i + 1}
              setSize={roots.length}
              actions={actions}
            />
          ))}
        </div>
        <span id="page-tree-hint" className="sr-only">
          {t('tree.moveHint')}
        </span>
        <DragOverlay dropAnimation={null}>
          {dragged ? (
            <div className={styles['overlay']}>
              <span aria-hidden="true">{dragged.icon ?? '📄'}</span>
              <span>{labelOf(dragged)}</span>
            </div>
          ) : null}
        </DragOverlay>
      </DndContext>
    </TreeContext.Provider>
  );
}
