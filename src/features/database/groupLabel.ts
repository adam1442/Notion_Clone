import type { BoardColumn } from '@/core/database/board';
import type { DateBucket } from '@/core/model/database';
import type { Translator } from '@/i18n';
import type { DbFormat } from './format';

/** Human name of a column / section: option name, "No value", checkbox state or the date bucket. */
export function columnLabel(
  column: Pick<BoardColumn, 'kind' | 'key' | 'name' | 'bucketStart'>,
  bucket: DateBucket,
  t: Translator,
  fmt: DbFormat,
): string {
  switch (column.kind) {
    case 'none':
      return t('db.board.noValue');
    case 'checkbox':
      return t(column.key === 'checked' ? 'db.board.checked' : 'db.board.unchecked');
    case 'date': {
      const start = column.bucketStart ?? '';
      if (bucket === 'month') return fmt.month(start);
      if (bucket === 'week') return t('db.board.weekOf', { date: fmt.date(start) });
      return fmt.date(start);
    }
    case 'option':
      return column.name ?? '';
  }
}
