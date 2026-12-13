import { ChevronRight, RotateCcw, Trash2, XCircle } from 'lucide-react';
import { useState } from 'react';
import type { Page } from '@/core/model/types';
import { useFormat, useT } from '@/i18n/useT';
import { Button } from '@/ui/Button';
import { Dialog } from '@/ui/Dialog';
import { IconButton } from '@/ui/IconButton';
import styles from './Sidebar.module.css';
import type { PageActions } from './usePageActions';

export function TrashSection({ items, actions }: { items: readonly Page[]; actions: PageActions }) {
  const t = useT();
  const fmt = useFormat();
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState<Page | null>(null);
  const labelOf = (page: Page): string => (page.title.trim() ? page.title : t('page.untitled'));

  return (
    <section aria-labelledby="sidebar-trash-title">
      <h2 id="sidebar-trash-title" className={styles['sectionTitleButtonWrap']}>
        <button
          type="button"
          className={styles['sectionToggle']}
          aria-expanded={open}
          aria-controls="sidebar-trash-list"
          onClick={() => setOpen((value) => !value)}
        >
          <ChevronRight
            size={14}
            aria-hidden="true"
            className={styles['sectionChevron']}
            data-open={open}
          />
          <Trash2 size={14} aria-hidden="true" />
          <span className={styles['sectionToggleLabel']}>{t('sidebar.trash')}</span>
          {items.length > 0 ? (
            <span className={styles['count']}>{fmt.number(items.length)}</span>
          ) : null}
        </button>
      </h2>
      {open ? (
        <ul id="sidebar-trash-list" className={styles['linkList']}>
          {items.length === 0 ? (
            <li className={styles['emptyHint']}>{t('sidebar.emptyTrash')}</li>
          ) : (
            items.map((page) => (
              <li key={page.id} className={styles['trashRow']}>
                <span className={styles['navIcon']} aria-hidden="true">
                  {page.icon ?? '📄'}
                </span>
                <span className={styles['navLabel']}>{labelOf(page)}</span>
                <span
                  role="group"
                  aria-label={t('trash.itemActions', { title: labelOf(page) })}
                  className={styles['trashActions']}
                >
                  <IconButton
                    label={t('trash.restore')}
                    size="sm"
                    onClick={() => actions.restore(page.id)}
                  >
                    <RotateCcw size={14} aria-hidden="true" />
                  </IconButton>
                  <IconButton
                    label={t('trash.deleteForever')}
                    size="sm"
                    onClick={() => setPending(page)}
                  >
                    <XCircle size={14} aria-hidden="true" />
                  </IconButton>
                </span>
              </li>
            ))
          )}
        </ul>
      ) : null}

      <Dialog.Root open={pending !== null} onOpenChange={(next) => !next && setPending(null)}>
        <Dialog.Content
          size="sm"
          title={t('trash.confirmTitle')}
          description={pending ? t('trash.confirmBody', { title: labelOf(pending) }) : ''}
          closeLabel={t('common.close')}
        >
          <div className={styles['dialogActions']}>
            <Dialog.Close asChild>
              <Button variant="ghost">{t('common.cancel')}</Button>
            </Dialog.Close>
            <Button
              variant="danger"
              onClick={() => {
                if (pending) actions.deleteForever(pending.id);
                setPending(null);
              }}
            >
              {t('trash.deleteForever')}
            </Button>
          </div>
        </Dialog.Content>
      </Dialog.Root>
    </section>
  );
}
