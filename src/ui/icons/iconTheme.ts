import { create } from 'zustand';
import type { IconVariant } from './iconRegistry';

/** Which variant of the icon set is drawn and how its colors are remapped. Written by the theme manager. */
export const useIconTheme = create<{ variant: IconVariant; colorMap: Record<string, string> }>(() => ({ variant: 'dark', colorMap: {} }));
