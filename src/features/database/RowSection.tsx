import type { Page } from '@/core/model/types';
import { RowProperties } from './RowProperties';
import { useDatabase } from './useDatabase';

/** Properties block shown above the body of a row opened as a full page (lazy chunk). */
export default function RowSection({ row }: { row: Page }) {
  const ctrl = useDatabase(row.parentId ?? '');
  return ctrl ? <RowProperties ctrl={ctrl} row={row} /> : null;
}
