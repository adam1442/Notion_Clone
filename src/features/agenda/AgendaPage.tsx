import { useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { todayIso } from '@/core/lib/calendar';
import { formatIsoDate } from '@/core/lib/date';
import { planSetCells } from '@/core/database/ops';
import { BUCKETS, collectAgenda, groupAgenda, setTaskChecked, type AgendaItem } from '@/core/tasks/agenda';
import { applyPageContent } from '@/features/editor/liveEditors';
import { TopBar } from '@/features/page/TopBar';
import styles from '@/features/workflow/workflow.module.css';
import type { MessageKey } from '@/i18n';
import { useT } from '@/i18n/useT';
import { useDatabaseStore } from '@/store/databaseStore';
import { useSettingsStore } from '@/store/settingsStore';
import { useUiStore } from '@/store/uiStore';
import { useWorkspaceStore } from '@/store/workspaceStore';

/**
 * "My Day / Upcoming": every open dated to-do and every not-done database row with a date, grouped Overdue /
 * Today / Next 7 days / Later. The list is derived (core/tasks/agenda), never stored. Checking an item off
 * edits the source in place: to-dos through the mounted editor (or the store), rows through the database
 * planners, so the change is undoable from the database's own history.
 */
export default function AgendaPage() {
  const t = useT();
  const navigate = useNavigate();
  const pages = useWorkspaceStore((s) => s.pages);
  const metas = useDatabaseStore((s) => s.metas);
  const language = useSettingsStore((s) => s.language);
  const calendar = useSettingsStore((s) => s.calendar);
  const digits = useSettingsStore((s) => s.digits);
  const today = todayIso();
  const groups = useMemo(() => groupAgenda(collectAgenda(pages, metas), today), [pages, metas, today]);
  const total = BUCKETS.reduce((n, b) => n + groups[b].length, 0);
  const announce = useUiStore.getState().announce;

  const complete = async (item: AgendaItem): Promise<void> => {
    const title = item.title || t('agenda.untitled');
    if (item.kind === 'todo' && item.path) {
      const page = pages[item.pageId];
      const next = page ? setTaskChecked(page.content, item.path, item.title, true) : null;
      if (!next) {
        announce(t('agenda.stale'));
        return;
      }
      await applyPageContent(item.pageId, next);
    } else if (item.databaseId) {
      const meta = metas[item.databaseId];
      const status = meta?.properties.find((p) => p.type === 'status' && (p.options?.length ?? 0) > 0);
      const done = status?.options?.[status.options.length - 1];
      if (!meta || !status || !done) return;
      const change = planSetCells(meta, (id) => pages[id], [{ rowId: item.pageId, propId: status.id, value: done.id }], Date.now());
      useDatabaseStore.getState().apply(item.databaseId, t('agenda.done', { title }), change);
    }
    announce(t('agenda.marked', { title }));
  };

  return (
    <div>
      <TopBar />
      <div className={styles['agenda']}>
        <h1 className={styles['agendaTitle']}>{t('agenda.title')}</h1>
        <p className={styles['muted']}>{t('agenda.intro')}</p>
        {total === 0 ? <p className={styles['muted']}>{t('agenda.empty')}</p> : null}
        {BUCKETS.filter((b) => groups[b].length > 0).map((bucket) => (
          <section key={bucket} className={styles['bucket']} data-bucket={bucket} aria-labelledby={`agenda-${bucket}`}>
            <h2 id={`agenda-${bucket}`} className={styles['bucketTitle']}>
              {t(`agenda.bucket.${bucket}` as MessageKey)}
              <span className={styles['count']}>{groups[bucket].length}</span>
            </h2>
            <ul className={styles['items']}>
              {groups[bucket].map((item) => {
                const title = item.title || t('agenda.untitled');
                return (
                  <li key={item.key} className={styles['item']}>
                    <input
                      type="checkbox"
                      checked={false}
                      aria-label={t('agenda.done', { title })}
                      onChange={() => void complete(item)}
                    />
                    <button type="button" className={styles['itemLink']} onClick={() => navigate(`/p/${item.pageId}`)}>
                      <span dir="auto">{title}</span>
                      {item.pageTitle ? (
                        <span className={styles['itemMeta']} dir="auto">
                          {t('agenda.from', { page: item.pageTitle })}
                        </span>
                      ) : null}
                    </button>
                    <span className={styles['itemDate']}>
                      {formatIsoDate(item.date, { language, calendar, digits })}
                      {item.time ? ` ${item.time}` : ''}
                    </span>
                  </li>
                );
              })}
            </ul>
          </section>
        ))}
      </div>
    </div>
  );
}
