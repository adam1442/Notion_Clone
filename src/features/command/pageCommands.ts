import { Copy, Link2, Lock, MoveHorizontal, Printer, FileDown, type LucideIcon } from 'lucide-react';
import { useMemo } from 'react';
import { useT } from '@/i18n/useT';
import type { ID } from '@/core/model/types';
import { usePageActions } from '@/features/sidebar/usePageActions';
import { useWorkspaceStore } from '@/store/workspaceStore';
import { copyPageLink, togglePageOption } from '@/features/page/pageOptions';

export interface PageCommand {
  id: string;
  label: string;
  keywords: string;
  icon: LucideIcon;
  run: () => void;
}

/** Palette actions that act on the page that is currently open (none on the home screen). */
export function usePageCommands(pageId: ID | null): PageCommand[] {
  const t = useT();
  const actions = usePageActions();
  const page = useWorkspaceStore((s) => (pageId ? s.pages[pageId] : undefined));
  return useMemo(() => {
    if (!page) return [];
    return [
      { id: 'page-duplicate', label: t('act.duplicate'), keywords: 'duplicate copy clone', icon: Copy, run: () => actions.duplicate(page.id) },
      { id: 'page-link', label: t('act.copyLink'), keywords: 'copy link url share', icon: Link2, run: () => void copyPageLink(page.id) },
      { id: 'page-width', label: t('act.fullWidth'), keywords: 'full width wide', icon: MoveHorizontal, run: () => togglePageOption(page.id, 'fullWidth') },
      { id: 'page-lock', label: page.locked ? t('act.unlock') : t('act.lock'), keywords: 'lock readonly protect قفل', icon: Lock, run: () => togglePageOption(page.id, 'locked') },
      {
        id: 'page-export',
        label: t('act.exportPage'),
        keywords: 'export markdown download',
        icon: FileDown,
        run: () => void import('@/features/io/exporters').then((m) => m.exportPagesMarkdown([page.id])),
      },
      { id: 'page-print', label: t('act.print'), keywords: 'print pdf', icon: Printer, run: () => window.print() },
    ];
  }, [page, t, actions]);
}
