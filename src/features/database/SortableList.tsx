import {
  closestCenter,
  DndContext,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  type Announcements,
  type DragEndEvent,
} from '@dnd-kit/core';
import {
  arrayMove,
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { GripVertical } from 'lucide-react';
import { useMemo, type ReactNode } from 'react';
import { useT } from '@/i18n/useT';
import type { Translator } from '@/i18n';
import styles from './database.module.css';

/** Localised drag announcements (dnd-kit's defaults are English only). */
export function dndAccessibility(
  t: Translator,
  nameOf: (id: string) => string,
  positionOf: (id: string) => number,
) {
  const announcements: Announcements = {
    onDragStart: ({ active }) => t('db.dnd.picked', { name: nameOf(String(active.id)) }),
    onDragOver: ({ active, over }) =>
      over
        ? t('db.dnd.moved', {
            name: nameOf(String(active.id)),
            position: positionOf(String(over.id)),
          })
        : undefined,
    onDragEnd: ({ active, over }) =>
      t('db.dnd.dropped', {
        name: nameOf(String(active.id)),
        position: positionOf(String(over?.id ?? active.id)),
      }),
    onDragCancel: () => t('db.dnd.cancelled'),
  };
  return { announcements, screenReaderInstructions: { draggable: t('db.dnd.instructions') } };
}

interface RowProps {
  id: string;
  handleLabel: string;
  className?: string;
  children: ReactNode;
}

function SortableRow({ id, handleLabel, className, children }: RowProps) {
  const {
    attributes,
    listeners,
    setNodeRef,
    setActivatorNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id });
  return (
    <li
      ref={setNodeRef}
      className={className ?? styles['sortRow']}
      data-dragging={isDragging || undefined}
      style={{ transform: CSS.Transform.toString(transform), transition }}
    >
      <button
        type="button"
        ref={setActivatorNodeRef}
        className={styles['dragHandle']}
        aria-label={handleLabel}
        {...attributes}
        {...listeners}
      >
        <GripVertical size={14} aria-hidden="true" />
      </button>
      {children}
    </li>
  );
}

export interface SortableListProps<T> {
  items: readonly T[];
  getId: (item: T) => string;
  getName: (item: T) => string;
  /** Accessible name of the drag handle, e.g. "Reorder option Done". */
  handleLabel: (item: T) => string;
  onReorder: (next: T[]) => void;
  renderItem: (item: T, index: number) => ReactNode;
  label: string;
  rowClassName?: string;
}

/**
 * Vertical sortable list: pointer drag and the dnd-kit keyboard sensor (Space to lift, arrows to
 * move, Space to drop). Used for sort criteria, property order and select options.
 */
export function SortableList<T>({
  items,
  getId,
  getName,
  handleLabel,
  onReorder,
  renderItem,
  label,
  rowClassName,
}: SortableListProps<T>) {
  const t = useT();
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );
  const ids = useMemo(() => items.map(getId), [items, getId]);
  const accessibility = useMemo(
    () =>
      dndAccessibility(
        t,
        (id) => {
          const item = items.find((candidate) => getId(candidate) === id);
          return item ? getName(item) : id;
        },
        (id) => ids.indexOf(id) + 1,
      ),
    [t, items, ids, getId, getName],
  );

  const onDragEnd = ({ active, over }: DragEndEvent): void => {
    if (!over || active.id === over.id) return;
    const from = ids.indexOf(String(active.id));
    const to = ids.indexOf(String(over.id));
    if (from < 0 || to < 0) return;
    onReorder(arrayMove([...items], from, to));
  };

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={closestCenter}
      onDragEnd={onDragEnd}
      accessibility={accessibility}
    >
      <SortableContext items={ids} strategy={verticalListSortingStrategy}>
        <ul className={styles['sortList']} aria-label={label}>
          {items.map((item, index) => (
            <SortableRow
              key={getId(item)}
              id={getId(item)}
              handleLabel={handleLabel(item)}
              className={rowClassName}
            >
              {renderItem(item, index)}
            </SortableRow>
          ))}
        </ul>
      </SortableContext>
    </DndContext>
  );
}
