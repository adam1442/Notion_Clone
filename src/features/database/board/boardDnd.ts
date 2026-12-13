import {
  closestCenter,
  closestCorners,
  pointerWithin,
  rectIntersection,
  type CollisionDetection,
  type DroppableContainer,
} from '@dnd-kit/core';
import type { BoardItems, CardStep } from '@/core/database/board';
import type { ID } from '@/core/model/types';

/**
 * Sortable ids: a card uses its row id, a column uses `col:<key>`. Row ids are nanoids and never
 * contain a colon, so the two id spaces cannot collide.
 */
const COLUMN_PREFIX = 'col:';
export const columnDndId = (key: string): string => `${COLUMN_PREFIX}${key}`;
export const isColumnDndId = (id: string | number): boolean => String(id).startsWith(COLUMN_PREFIX);
export const columnKeyFromDndId = (id: string | number): string =>
  String(id).slice(COLUMN_PREFIX.length);

const ARROWS: Readonly<Record<string, 'up' | 'down' | 'left' | 'right'>> = {
  ArrowUp: 'up',
  ArrowDown: 'down',
  ArrowLeft: 'left',
  ArrowRight: 'right',
};

/**
 * Arrow key -> step. Left/Right are *visual*: in a right-to-left layout the column that is
 * visually to the right comes earlier in the DOM, so ArrowRight means "previous column" there.
 */
export function keyToStep(code: string, rtl: boolean): CardStep | null {
  const arrow = ARROWS[code];
  if (!arrow) return null;
  if (arrow === 'up') return 'up';
  if (arrow === 'down') return 'down';
  const towardEnd = (arrow === 'right') !== rtl;
  return towardEnd ? 'nextColumn' : 'prevColumn';
}

export interface CollisionContext {
  /** Live card ids per column (including a preview of the dragged card's current slot). */
  items: () => BoardItems;
  /** Keyboard moves are applied logically (never by hit-testing), so no collisions are reported. */
  keyboard: () => boolean;
}

/**
 * Collision strategy that "feels right" with many cards:
 *  - dragging a column: closest column centre (cards are not considered at all);
 *  - dragging a card with keyboard: none (the model moves, see `stepCard`);
 *  - dragging a card with a pointer: first find the column under the pointer, then the card in
 *    *that column* whose centre is closest. Candidates are limited to one column, so cost does not
 *    grow with the whole board and a card is never "captured" by a neighbouring column.
 */
export function createCollisionDetection(context: CollisionContext): CollisionDetection {
  return (args) => {
    const type = args.active.data.current?.['type'];
    const isColumn = (container: DroppableContainer): boolean =>
      container.data.current?.['type'] === 'column';

    if (type === 'column') {
      return closestCenter({
        ...args,
        droppableContainers: args.droppableContainers.filter(isColumn),
      });
    }
    if (context.keyboard()) return [];

    const hits = args.pointerCoordinates ? pointerWithin(args) : rectIntersection(args);
    const columnHit = hits.find((hit) => isColumnDndId(hit.id));
    const cardHit = hits.find((hit) => !isColumnDndId(hit.id));
    const items = context.items();
    let columnKey: string | null = columnHit ? columnKeyFromDndId(columnHit.id) : null;
    if (columnKey === null && cardHit) {
      columnKey =
        Object.entries(items).find(([, ids]) => ids.includes(String(cardHit.id)))?.[0] ?? null;
    }
    if (columnKey === null) return closestCorners(args);

    const ids: readonly ID[] = items[columnKey] ?? [];
    const inColumn = args.droppableContainers.filter((container) =>
      ids.includes(String(container.id)),
    );
    if (inColumn.length === 0) return [{ id: columnDndId(columnKey) }];
    return closestCenter({ ...args, droppableContainers: inColumn });
  };
}

export function sameIds(a: readonly ID[] | undefined, b: readonly ID[] | undefined): boolean {
  if (a === b) return true;
  if (!a || !b || a.length !== b.length) return false;
  return a.every((id, i) => id === b[i]);
}
