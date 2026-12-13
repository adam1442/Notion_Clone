import type { ComponentType, ReactNode } from 'react';

export interface MenuItemProps {
  icon?: ReactNode;
  shortcut?: string;
  tone?: 'default' | 'danger';
  disabled?: boolean;
  onSelect: () => void;
  children: ReactNode;
}

/**
 * The part of DropdownMenu / ContextMenu that feature code needs. Both primitives satisfy it,
 * so a single menu definition (e.g. the page actions) renders in either surface.
 */
export interface MenuKit {
  Item: ComponentType<MenuItemProps>;
  Separator: ComponentType;
}
