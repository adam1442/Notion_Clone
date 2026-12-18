import { useSettings } from '@/state/settings.store';
import { getInlaySettings, inlayColor, type InlayColorSlot } from './settings';

const STYLE_ID = 'kk-inlay-css';
const mix = (c: string, opacity: number): string => (opacity >= 100 ? c : `color-mix(in srgb, ${c} ${opacity}%, transparent)`);

/** CSS variables Monaco reads for inlay hints (per theme family), with the user's opacity folded in. */
export function inlayCss(values: Record<string, unknown>): string {
  const o = getInlaySettings().opacity;
  const block = (theme: 'dark' | 'light'): string => {
    const c = (slot: InlayColorSlot): string => mix(inlayColor(values, theme, slot), o);
    return `--vscode-editorInlayHint-typeForeground:${c('typeFg')};--vscode-editorInlayHint-typeBackground:${c('typeBg')};--vscode-editorInlayHint-parameterForeground:${c('paramFg')};--vscode-editorInlayHint-parameterBackground:${c('paramBg')};--vscode-editorInlayHint-foreground:${c('paramFg')};--vscode-editorInlayHint-background:${c('paramBg')};`;
  };
  return `body .monaco-editor.vs-dark,body .monaco-editor.hc-black{${block('dark')}}\nbody .monaco-editor.vs,body .monaco-editor.hc-light{${block('light')}}`;
}

let started = false;
/** Keeps a single <style> element in sync with the inlay appearance settings (colors, opacity). */
export function startInlayAppearance(): void {
  if (started) return;
  started = true;
  const el = document.createElement('style');
  el.id = STYLE_ID;
  document.head.appendChild(el);
  const apply = (): void => { el.textContent = inlayCss(useSettings.getState().values); };
  apply();
  let prev = useSettings.getState().values;
  useSettings.subscribe((s) => {
    if (s.values === prev) return;
    prev = s.values;
    apply();
  });
}
