import { ChevronRight, MoreHorizontal, Smile, Star } from 'lucide-react';
import { useState, type KeyboardEvent, type RefObject } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { getAncestors } from '@/core/lib/tree';
import type { Page } from '@/core/model/types';
import { useFormat, useT } from '@/i18n/useT';
import { useAllIndex } from '@/store/selectors';
import { useWorkspaceStore } from '@/store/workspaceStore';
import { Button } from '@/ui/Button';
import { cx } from '@/ui/cx';
import { DropdownMenu } from '@/ui/DropdownMenu';
import { EmojiPicker } from '@/ui/EmojiPicker';
import { IconButton } from '@/ui/IconButton';
import { Popover } from '@/ui/Popover';
import styles from './PageView.module.css';

export function Breadcrumb({ page }: { page: Page }) {
  const t = useT();
  const navigate = useNavigate();
  const index = useAllIndex();
  const ancestors = getAncestors(index, page.id);
  const label = (p: Page): string => (p.title.trim() ? p.title : t('page.untitled'));

  // Long chains keep the first and last ancestor and fold the middle into a menu.
  const collapsed = ancestors.length > 2;
  const head = collapsed ? ancestors.slice(0, 1) : ancestors;
  const hidden = collapsed ? ancestors.slice(1, -1) : [];
  const tail = collapsed ? ancestors.slice(-1) : [];

  const crumb = (p: Page) => (
    <li key={p.id} className={styles['crumb']}>
      <Link to={`/p/${p.id}`} className={styles['crumbLink']}>
        <span aria-hidden="true">{p.icon ?? '📄'}</span>
        <span className={styles['crumbText']}>{label(p)}</span>
      </Link>
      <ChevronRight size={12} aria-hidden="true" className={styles['crumbSep']} />
    </li>
  );

  return (
    <nav aria-label={t('header.breadcrumb')} className={styles['breadcrumb']}>
      <ol className={styles['crumbList']}>
        {head.map(crumb)}
        {hidden.length > 0 ? (
          <li className={styles['crumb']}>
            <DropdownMenu.Root>
              <DropdownMenu.Trigger asChild>
                <IconButton label={t('header.breadcrumbMore')} size="sm" tooltip={false}>
                  <MoreHorizontal size={14} aria-hidden="true" />
                </IconButton>
              </DropdownMenu.Trigger>
              <DropdownMenu.Content>
                {hidden.map((p) => (
                  <DropdownMenu.Item key={p.id} onSelect={() => navigate(`/p/${p.id}`)}>
                    {label(p)}
                  </DropdownMenu.Item>
                ))}
              </DropdownMenu.Content>
            </DropdownMenu.Root>
            <ChevronRight size={12} aria-hidden="true" className={styles['crumbSep']} />
          </li>
        ) : null}
        {tail.map(crumb)}
        <li className={styles['crumb']} aria-current="page">
          <span className={cx(styles['crumbLink'], styles['crumbCurrent'])}>
            <span aria-hidden="true">{page.icon ?? '📄'}</span>
            <span className={styles['crumbText']}>{label(page)}</span>
          </span>
        </li>
      </ol>
    </nav>
  );
}

export interface PageHeaderProps {
  page: Page;
  titleRef: RefObject<HTMLInputElement | null>;
  onTitleEnter: () => void;
}

/** Icon, large single-line title, favorite toggle and "last edited" in the user's calendar. */
export function PageHeader({ page, titleRef, onTitleEnter }: PageHeaderProps) {
  const t = useT();
  const fmt = useFormat();
  const renamePage = useWorkspaceStore((s) => s.renamePage);
  const setIcon = useWorkspaceStore((s) => s.setIcon);
  const toggleFavorite = useWorkspaceStore((s) => s.toggleFavorite);
  const [pickerOpen, setPickerOpen] = useState(false);

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>): void => {
    // Enter moves into the body; ignore Enter that confirms an IME composition.
    if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
      event.preventDefault();
      onTitleEnter();
    }
  };

  return (
    <header className={styles['header']}>
      <Popover.Root open={pickerOpen} onOpenChange={setPickerOpen}>
        <Popover.Trigger asChild>
          {page.icon ? (
            <button
              type="button"
              disabled={page.locked === true}
              className={styles['iconButton']}
              aria-label={t('header.changeIcon')}
            >
              <span aria-hidden="true">{page.icon}</span>
            </button>
          ) : (
            <Button variant="ghost" size="sm" className={styles['addIcon']}>
              <Smile size={15} aria-hidden="true" />
              {t('header.addIcon')}
            </Button>
          )}
        </Popover.Trigger>
        <Popover.Content label={t('emoji.label')}>
          <EmojiPicker
            value={page.icon}
            onSelect={(emoji) => {
              setIcon(page.id, emoji);
              setPickerOpen(false);
            }}
          />
        </Popover.Content>
      </Popover.Root>

      {/* The editable title is the page's level-one heading (also names the document for AT). */}
      <h1 className={styles['titleHeading']}>
        <input
          ref={titleRef}
          className={styles['title']}
          aria-label={t('header.title')}
          placeholder={t('page.untitled')}
          value={page.title}
          readOnly={page.locked === true}
          onChange={(event) => renamePage(page.id, event.target.value)}
          onKeyDown={onKeyDown}
        />
      </h1>

      <div className={styles['meta']}>
        <span>{t('header.lastEdited', { date: fmt.dateTime(page.updatedAt) })}</span>
        <IconButton
          label={t('header.favorite')}
          size="sm"
          pressed={page.isFavorite}
          onClick={() => toggleFavorite(page.id)}
        >
          <Star size={15} aria-hidden="true" fill={page.isFavorite ? 'currentColor' : 'none'} />
        </IconButton>
      </div>
    </header>
  );
}
