import { create } from 'zustand';
import type { ThemeFile, ThemeType } from './model';

export interface ThemeInfo {
  id: string;
  name: string;
  type: ThemeType;
  author?: string;
  description?: string;
  /** Absolute path of the theme folder (`null` for the in-memory fallback copies of the built-in themes). */
  dir: string | null;
  file: ThemeFile;
}
export interface ThemeProblem { folder: string; message: string }

interface RegistryState { themes: ThemeInfo[]; problems: ThemeProblem[]; dir: string; loaded: boolean }

/** Installed themes (the contents of `data/themes`). */
export const useThemes = create<RegistryState>(() => ({ themes: [], problems: [], dir: '', loaded: false }));
