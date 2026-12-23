import type { XamlDocument } from '../../parser/types';
import type { ProjEnv, WpfProject } from '../../project/core/project';

/** Offset change in one file (UTF-16 offsets into that file's current text). */
export interface Change {
  path: string;
  start: number;
  end: number;
  text: string;
}

export interface TargetDoc {
  path: string;
  text: string;
  doc: XamlDocument;
}

export interface RefSettings {
  /** Attributes that “Extract Style” moves into setters. */
  styleProperties: string[];
  resourceReference: 'static' | 'dynamic' | 'ask';
  extractDestination: 'ask' | 'element' | 'root' | 'app';
  /** Height/Width written for rows/columns added by the Grid helpers. */
  gridDefaultLength: string;
  /** `auto` = shorthand (`ColumnDefinitions="*,Auto"`, .NET 10) only when the owning project targets net10.0+. */
  preferGridShorthand?: 'auto' | 'always' | 'never';
}

export const DEFAULT_REF_SETTINGS: RefSettings = {
  styleProperties: ['Background', 'Foreground', 'BorderBrush', 'BorderThickness', 'FontSize', 'FontFamily', 'FontWeight', 'FontStyle', 'Padding', 'Margin', 'Opacity', 'Cursor', 'HorizontalAlignment', 'VerticalAlignment', 'HorizontalContentAlignment', 'VerticalContentAlignment', 'MinWidth', 'MinHeight', 'MaxWidth', 'MaxHeight', 'Width', 'Height', 'Visibility', 'TextWrapping', 'TextAlignment'],
  resourceReference: 'static',
  extractDestination: 'ask',
  gridDefaultLength: '*',
  preferGridShorthand: 'auto',
};

export interface RefCtx {
  path: string;
  text: string;
  doc: XamlDocument;
  /** Selection (equal when only a caret). */
  start: number;
  end: number;
  eol: string;
  unit: string;
  settings: RefSettings;
  project?: WpfProject;
  env?: ProjEnv;
  /** Parsed text of another XAML file of the project (the active file resolves to the live text). */
  loadTarget?(path: string): Promise<TargetDoc | undefined>;
  /** Raw text of any project file (C# for view-model fixes). */
  readText?(path: string): Promise<string | undefined>;
}

export interface PickItem<T> {
  label: string;
  detail?: string;
  value: T;
}

/** User interaction, injected so that every refactoring can run headless (checks) or behind dialogs (IDE). */
export interface RefIO {
  ask(o: { title: string; label: string; initial: string; validate?(v: string): string | null }): Promise<string | null>;
  pick<T>(title: string, items: PickItem<T>[]): Promise<T | null>;
}

export interface Plan {
  changes: Change[];
  message?: string;
  warnings?: string[];
}

export interface RefactorAction {
  id: string;
  title: string;
  /** Monaco code-action kind. */
  kind: 'refactor.rewrite' | 'refactor.extract' | 'refactor.inline' | 'quickfix' | 'source';
  /** Cheap, synchronous test (runs on every lightbulb request). */
  available(ctx: RefCtx): boolean;
  plan(ctx: RefCtx, io: RefIO): Promise<Plan | null> | Plan | null;
  /** When `available` is false but the action nearly applies: the reason to show in a disabled menu entry. */
  explain?(ctx: RefCtx): string | null;
}

/** Applies the changes of one file (ties at one offset keep the listed order). */
export function applyChanges(text: string, changes: { start: number; end: number; text: string }[]): string {
  const sorted = changes.map((c, i) => ({ c, i })).sort((a, b) => b.c.start - a.c.start || b.i - a.i);
  let out = text;
  for (const { c } of sorted) out = out.slice(0, c.start) + c.text + out.slice(c.end);
  return out;
}
