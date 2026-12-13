import {
  Copy,
  FileDown,
  Focus,
  Link2,
  Lock,
  LockOpen,
  MoreHorizontal,
  Printer,
  Table2,
  Type,
  MoveHorizontal,
} from 'lucide-react';
import { useMemo } from 'react';
import { countWords, extractDocText } from '@/core/search/extract';
import type { Page } from '@/core/model/types';
import { usePageActions } from '@/features/sidebar/usePageActions';
import { useFormat, useT } from '@/i18n/useT';
import { useUiStore } from '@/store/uiStore';
import { DropdownMenu } from '@/ui/DropdownMenu';
import { IconButton } from '@/ui/IconButton';
import { copyPageLink, togglePageOption } from './pageOptions';

/** The "⋯" menu of a page: layout toggles, lock, word count, copy link, duplicate, export, print, focus mode. */
export function PageOptions({ page }: { page: Page }) {
  const t = useT();
  const fmt = useFormat();
  const actions = usePageActions();
  const words = useMemo(() => countWords(`${page.title} ${extractDocText(page.content)}`), [page.title, page.content]);
  const locked = page.locked === true;
  const isDatabase = page.kind === 'database';
  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger asChild>
        <IconButton label={t('opt.menu')} className="topAction">
          <MoreHorizontal size={16} aria-hidden="true" />
        </IconButton>
      </DropdownMenu.Trigger>
      <DropdownMenu.Content>
        <DropdownMenu.CheckItem icon={<MoveHorizontal size={15} />} checked={page.fullWidth === true} onSelect={() => togglePageOption(page.id, 'fullWidth')}>
          {t('opt.fullWidth')}
        </DropdownMenu.CheckItem>
        <DropdownMenu.CheckItem icon={<Type size={15} />} checked={page.smallText === true} onSelect={() => togglePageOption(page.id, 'smallText')}>
          {t('opt.smallText')}
        </DropdownMenu.CheckItem>
        <DropdownMenu.Item icon={locked ? <LockOpen size={15} /> : <Lock size={15} />} onSelect={() => togglePageOption(page.id, 'locked')}>
          {locked ? t('opt.unlock') : t('opt.lock')}
        </DropdownMenu.Item>
        <DropdownMenu.Separator />
        <DropdownMenu.Label>{t('opt.words', { count: fmt.number(words) })}</DropdownMenu.Label>
        <DropdownMenu.Separator />
        <DropdownMenu.Item icon={<Link2 size={15} />} onSelect={() => void copyPageLink(page.id)}>
          {t('opt.copyLink')}
        </DropdownMenu.Item>
        <DropdownMenu.Item icon={<Copy size={15} />} onSelect={() => actions.duplicate(page.id)}>
          {t('opt.duplicate')}
        </DropdownMenu.Item>
        <DropdownMenu.Item icon={<FileDown size={15} />} onSelect={() => void import('@/features/io/exporters').then((m) => m.exportPagesMarkdown([page.id]))}>
          {t('opt.exportMd')}
        </DropdownMenu.Item>
        {isDatabase ? (
          <DropdownMenu.Item icon={<Table2 size={15} />} onSelect={() => void import('@/features/io/exporters').then((m) => m.exportDatabaseCsv(page.id))}>
            {t('opt.exportCsv')}
          </DropdownMenu.Item>
        ) : null}
        <DropdownMenu.Item icon={<Printer size={15} />} onSelect={() => window.print()}>
          {t('opt.print')}
        </DropdownMenu.Item>
        <DropdownMenu.Separator />
        <DropdownMenu.Item icon={<Focus size={15} />} onSelect={() => useUiStore.getState().setFocusMode(true)}>
          {t('opt.focus')}
        </DropdownMenu.Item>
      </DropdownMenu.Content>
    </DropdownMenu.Root>
  );
}
