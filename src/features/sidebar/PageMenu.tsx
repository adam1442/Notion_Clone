import { Copy, Pencil, Plus, Star, StarOff, Trash2 } from 'lucide-react';
import type { Page } from '@/core/model/types';
import { useT } from '@/i18n/useT';
import type { MenuKit } from '@/ui/menuTypes';
import type { PageActions } from './usePageActions';

export interface PageMenuItemsProps {
  page: Page;
  kit: MenuKit;
  actions: PageActions;
}

/** The page action menu, rendered into either a ContextMenu or a DropdownMenu via `kit`. */
export function PageMenuItems({ page, kit, actions }: PageMenuItemsProps) {
  const t = useT();
  const { Item, Separator } = kit;
  return (
    <>
      <Item
        icon={<Pencil size={15} aria-hidden="true" />}
        shortcut="F2"
        onSelect={() => actions.rename(page.id)}
      >
        {t('menu.rename')}
      </Item>
      <Item icon={<Plus size={15} aria-hidden="true" />} onSelect={() => actions.create(page.id)}>
        {t('menu.addChild')}
      </Item>
      <Item
        icon={<Copy size={15} aria-hidden="true" />}
        onSelect={() => actions.duplicate(page.id)}
      >
        {t('menu.duplicate')}
      </Item>
      <Item
        icon={
          page.isFavorite ? (
            <StarOff size={15} aria-hidden="true" />
          ) : (
            <Star size={15} aria-hidden="true" />
          )
        }
        onSelect={() => actions.toggleFavorite(page.id)}
      >
        {page.isFavorite ? t('menu.unfavorite') : t('menu.favorite')}
      </Item>
      <Separator />
      <Item
        tone="danger"
        icon={<Trash2 size={15} aria-hidden="true" />}
        onSelect={() => actions.trash(page.id)}
      >
        {t('menu.trash')}
      </Item>
    </>
  );
}
