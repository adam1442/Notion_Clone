import type { UiIconName } from '@/ui/icons/UiIcon';

export type KeymapScheme = 'rider' | 'vs' | 'vscode';
export const KEYMAP_SCHEMES: readonly KeymapScheme[] = ['rider', 'vs', 'vscode'];

export interface ActionContext {
  source: 'keyboard' | 'menu' | 'palette' | 'toolbar' | 'api';
  args?: unknown;
}

export interface ActionMenuContribution {
  /** Folder path in the main menu, e.g. `['File']` or `['View', 'Appearance']`. */
  path: string[];
  order: number;
  /** A change of group between two neighbours inserts a separator. */
  group?: string;
}

export interface ActionDescriptor {
  id: string;
  title: string;
  icon?: UiIconName;
  category: string;
  /** Legacy single-scheme keys (Rider flavour). Chords are space separated: `Ctrl+K Ctrl+C`. Layout independent (KeyboardEvent.code based). */
  defaultKeys?: string[];
  /** Per-scheme keys. Scheme tables in `actions/keymap/schemes*.ts` win over these, user overrides win over everything. */
  keys?: Partial<Record<KeymapScheme, string[]>>;
  /** Context-key expression, e.g. `editorFocus && !editorReadonly`. */
  when?: string;
  enabled?(ctx: ActionContext): boolean;
  checked?(ctx: ActionContext): boolean;
  /** Extra search terms for Find Action. */
  aliases?: string[];
  menu?: ActionMenuContribution;
  run(ctx: ActionContext, args?: unknown): void | Promise<void>;
}
