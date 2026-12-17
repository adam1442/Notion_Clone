import type { ComponentType } from 'react';

export type SettingType = 'boolean' | 'number' | 'string' | 'enum' | 'path' | 'string[]' | 'keybinding' | 'color' | 'custom';
export type SettingScope = 'app' | 'workspace';

/** Declarative description of one setting. The Settings dialog, search, reset, import/export are all generated from these. */
export interface SettingDefinition {
  key: string;
  type: SettingType;
  default: unknown;
  title: string;
  description?: string;
  /** Tree path, e.g. `['Editor', 'Font']`. The last element is the page the setting is rendered on. */
  category: string[];
  /** `workspace` settings may be overridden per workspace (the dialog offers a “for this workspace” switch). */
  scope: SettingScope;
  enum?: readonly string[];
  enumLabels?: Record<string, string>;
  min?: number;
  max?: number;
  step?: number;
  unit?: string;
  multiline?: boolean;
  restartRequired?: boolean;
  experimental?: boolean;
  /** Hidden while it returns false (receives a reader for other effective values). */
  visibleWhen?(get: (key: string) => unknown): boolean;
  /** Returns an error message or null. */
  validate?(value: unknown): string | null;
  /** Section header inside the page (rows with the same group are rendered together). */
  group?: string;
  order?: number;
}

export interface SettingsPageDefinition {
  /** Tree path, e.g. `['Keymap']`. */
  path: string[];
  title: string;
  /** Extra search terms. */
  keywords?: string[];
  /** Lazy custom panel rendered before (or instead of) the generated form. */
  load?: () => Promise<{ default: ComponentType }>;
  /** Render generated rows of this page too (default true). */
  showForm?: boolean;
}

export const pathKey = (p: readonly string[]): string => p.join(' ▸ ');
