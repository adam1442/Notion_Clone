import { Link } from 'react-router-dom';
import { useMemo } from 'react';
import type { ID } from '@/core/model/types';
import { useT } from '@/i18n/useT';
import { backlinksOf, useLinkStore } from '@/store/linkStore';
import { useWorkspaceStore } from '@/store/workspaceStore';
import styles from './BacklinksFooter.module.css';

/** "Linked from": pages whose content mentions this page (from the derived `links` index). */
export function BacklinksFooter({ pageId }: { pageId: ID }) {
  const t = useT();
  const outgoing = useLinkStore((s) => s.outgoing);
  const pages = useWorkspaceStore((s) => s.pages);
  const sources = useMemo(
    () =>
      backlinksOf(outgoing, pageId)
        .map((id) => pages[id])
        .filter((p): p is NonNullable<typeof p> => p !== undefined && p.archivedAt === null),
    [outgoing, pages, pageId],
  );
  if (sources.length === 0) return null;
  return (
    <section className={styles['root']} aria-labelledby="backlinks-title">
      <h2 id="backlinks-title" className={styles['title']}>
        {t('ed.backlinks.title')}
      </h2>
      <ul className={styles['list']}>
        {sources.map((p) => (
          <li key={p.id}>
            <Link to={`/p/${p.id}`} className={styles['link']}>
              <span aria-hidden="true">{p.icon ?? '📄'}</span>
              <span className={styles['text']}>
                {p.title.trim() ? p.title : t('page.untitled')}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
