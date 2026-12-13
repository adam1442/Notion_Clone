import { useMemo } from 'react';
import {
  buildColumns,
  groupPropertyOf,
  weekStartFor,
  type BoardColumn,
  type GroupOptions,
} from '@/core/database/board';
import type { BoardConfig, DateBucket, ListConfig, Property } from '@/core/model/database';
import { useSettingsStore } from '@/store/settingsStore';
import type { DatabaseController } from './useDatabase';

export interface GroupsModel {
  /** The grouping property, or undefined when the view has none (or its type cannot be grouped). */
  prop: Property | undefined;
  columns: BoardColumn[];
  bucket: DateBucket;
  collapsed: ReadonlySet<string>;
  config: BoardConfig | ListConfig | undefined;
}

/**
 * Splits the displayed rows into the columns of a board or the sections of a list. Both views use
 * this one derivation so grouping, hiding and bucket rules can never drift between them.
 */
export function useGroups(ctrl: DatabaseController): GroupsModel {
  const calendar = useSettingsStore((s) => s.calendar);
  const { meta, view, rows } = ctrl;
  const config = view.type === 'list' ? view.listConfig : view.boardConfig;
  const prop = useMemo(() => groupPropertyOf(meta, view), [meta, view]);
  const bucket = config?.dateBucket ?? 'month';
  return useMemo(() => {
    const options: GroupOptions = {
      calendar,
      weekStart: weekStartFor(calendar),
      dateBucket: bucket,
    };
    if (config?.hideNoValue !== undefined) options.hideNoValue = config.hideNoValue;
    if (view.boardConfig?.hideEmptyGroups && view.type === 'board') options.hideEmptyGroups = true;
    return {
      prop,
      columns: prop ? buildColumns(rows, prop, options) : [],
      bucket,
      collapsed: new Set(config?.collapsed ?? []),
      config,
    };
  }, [prop, rows, calendar, bucket, config, view.boardConfig, view.type]);
}
