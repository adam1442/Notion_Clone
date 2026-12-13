import { useMemo } from 'react';
import type { ID } from '@/core/model/types';
import { useT } from '@/i18n/useT';
import { useWorkspaceStore } from '@/store/workspaceStore';
import power from './power.module.css';

const SEP = '\u0000';

/** Linked rows of a relation cell as chips. Archived or missing rows are not shown. */
export function RelationChips({ ids, wrap }: { ids: readonly ID[]; wrap?: boolean }) {
  const t = useT();
  // One primitive string keeps the selector referentially stable (re-renders only on title change).
  const packed = useWorkspaceStore((s) =>
    ids
      .map((id) => {
        const page = s.pages[id];
        return page && page.archivedAt === null ? page.title : null;
      })
      .map((title) => (title === null ? '\u0001' : title))
      .join(SEP),
  );
  const titles = useMemo(
    () =>
      ids.flatMap((id, i) => {
        const title = packed.split(SEP)[i];
        return title === undefined || title === '\u0001' ? [] : [{ id, title }];
      }),
    [ids, packed],
  );
  if (titles.length === 0) return null;
  return (
    <span className={power['chips']} data-wrap={wrap || undefined}>
      {titles.map(({ id, title }) => (
        <span key={id} className={power['chip']} dir="auto">
          {title.trim() === '' ? t('rel.untitled') : title}
        </span>
      ))}
    </span>
  );
}
