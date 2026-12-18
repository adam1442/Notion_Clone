import type { editor } from 'monaco-editor';
import { getInlaySettings, inlayGate } from './settings';

type InlayOption = NonNullable<editor.IEditorOptions['inlayHints']>;

/** Monaco `inlayHints` option for the current settings (applied by buildEditorOptions on every settings change). */
export function inlayEditorOption(editorFontSize: number, large: boolean): InlayOption {
  const s = getInlaySettings();
  const gate = inlayGate(s, 0);
  return {
    enabled: large || !gate.on ? 'off' : s.displayMode,
    fontSize: s.fontScale > 0 ? Math.max(8, Math.round((editorFontSize * s.fontScale) / 100)) : 0,
    fontFamily: s.fontFamily,
    padding: s.padding,
    maximumLength: s.maxLength > 0 ? s.maxLength : 10_000,
  };
}
