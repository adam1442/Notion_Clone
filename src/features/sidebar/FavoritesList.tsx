import { NavLink } from 'react-router-dom';
import type { Page } from '@/core/model/types';
import { useT } from '@/i18n/useT';
import { ContextMenu } from '@/ui/ContextMenu';
import { PageMenuItems } from './PageMenu';
import styles from './Sidebar.module.css';
import type { PageActions } from './usePageActions';

export function FavoritesList({
  pages,
  actions,
}: {
  pages: readonly Page[];
  actions: PageActions;
}) {
  const t = useT();
  return (
    <ul className={styles['linkList']}>
      {pages.map((page) => {
        const label = page.title.trim() ? page.title : t('page.untitled');
        return (
          <li key={page.id}>
            <ContextMenu.Root>
              <ContextMenu.Trigger asChild>
                <NavLink to={`/p/${page.id}`} className={styles['navLink']}>
                  <span className={styles['navIcon']} aria-hidden="true">
                    {page.icon ?? '📄'}
                  </span>
                  <span className={styles['navLabel']}>{label}</span>
                </NavLink>
              </ContextMenu.Trigger>
              <ContextMenu.Content label={label}>
                <PageMenuItems page={page} kit={ContextMenu} actions={actions} />
              </ContextMenu.Content>
            </ContextMenu.Root>
          </li>
        );
      })}
    </ul>
  );
}
