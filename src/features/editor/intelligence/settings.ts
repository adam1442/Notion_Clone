import { useSettings } from '@/state/settings.store';
import { resolveEditorSettings, type EditorSettings } from '../editorSettings';

export interface IntelSettings {
  autoParens: boolean;
  autoSemicolon: boolean;
  autoGenerics: boolean;
  smartEnter: boolean;
  autoBraceCompletion: boolean;
  formatOnSemicolon: boolean;
  smartIndent: boolean;
  smartSemicolon: boolean;
  tabOut: boolean;
}

let lastValues: unknown;
let cached: EditorSettings | null = null;

/** Current editing-intelligence settings; re-resolved only when the settings store's `values` object changes (live, no restart). */
export function intel(): IntelSettings {
  const values = useSettings.getState().values;
  if (!cached || values !== lastValues) {
    cached = resolveEditorSettings(values);
    lastValues = values;
  }
  return cached;
}

export const ALL_ON: IntelSettings = { autoParens: true, autoSemicolon: true, autoGenerics: true, smartEnter: true, autoBraceCompletion: true, formatOnSemicolon: true, smartIndent: true, smartSemicolon: true, tabOut: true };
