import type { editor } from 'monaco-editor';
import { codeLensGate, getCodeLensSettings } from './settings';

/** Monaco code-lens options for the current settings (merged into buildEditorOptions). */
export function codeLensEditorOptions(editorFontSize: number, large: boolean): Pick<editor.IEditorOptions, 'codeLens' | 'codeLensFontFamily' | 'codeLensFontSize'> {
  const s = getCodeLensSettings();
  const scale = s.compact ? Math.min(s.fontScale, 75) : s.fontScale;
  return {
    codeLens: !large && codeLensGate(s, 0).on,
    codeLensFontFamily: s.fontFamily,
    codeLensFontSize: Math.max(8, Math.round((editorFontSize * scale) / 100)),
  };
}
