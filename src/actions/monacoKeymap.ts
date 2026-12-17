import type { IDisposable } from 'monaco-editor';
import type { MonacoNS } from '@/features/editor/monaco/loader';
import { useKeymap } from './keymap/keymap';
import type { KeymapScheme } from './types';

/**
 * Monaco keeps its own default keybindings. Our dispatcher runs first (capture phase), so registered actions already win;
 * this additionally *removes* the Monaco defaults that would otherwise fire for keys our scheme gives another meaning
 * (e.g. Ctrl+D = add selection to next match in Monaco, Duplicate Line in Rider), so nothing leaks through when a shortcut is
 * unbound by the user. Re-applied when the scheme changes.
 */
const REMOVE: Record<KeymapScheme, Array<[string, string]>> = {
  rider: [['Ctrl+D', 'editor.action.addSelectionToNextFindMatch'], ['Ctrl+Shift+K', 'editor.action.deleteLines'], ['Ctrl+Shift+L', 'editor.action.selectHighlights'], ['F1', 'editor.action.quickCommand']],
  vs: [['Ctrl+D', 'editor.action.addSelectionToNextFindMatch'], ['Ctrl+Shift+K', 'editor.action.deleteLines'], ['F1', 'editor.action.quickCommand']],
  vscode: [],
};

function toKeybinding(m: MonacoNS, binding: string): number | null {
  const parts = binding.split('+');
  const key = parts.pop() ?? '';
  let code: number | undefined;
  if (/^[A-Z]$/.test(key)) code = (m.KeyCode as unknown as Record<string, number>)[`Key${key}`];
  else if (/^F\d{1,2}$/.test(key)) code = (m.KeyCode as unknown as Record<string, number>)[key];
  if (code === undefined) return null;
  let mods = 0;
  if (parts.includes('Ctrl')) mods |= m.KeyMod.CtrlCmd;
  if (parts.includes('Alt')) mods |= m.KeyMod.Alt;
  if (parts.includes('Shift')) mods |= m.KeyMod.Shift;
  return mods | code;
}

let disposable: IDisposable | null = null;
let unsub: (() => void) | null = null;

export function installMonacoKeymap(monaco: MonacoNS): void {
  const apply = (): void => {
    disposable?.dispose();
    const rules = REMOVE[useKeymap.getState().scheme]
      .map(([b, cmd]) => ({ keybinding: toKeybinding(monaco, b), command: `-${cmd}` }))
      .filter((r): r is { keybinding: number; command: string } => r.keybinding !== null);
    const fn = (monaco.editor as unknown as { addKeybindingRules?: (r: unknown[]) => IDisposable }).addKeybindingRules;
    disposable = fn ? fn.call(monaco.editor, rules) : null;
  };
  apply();
  unsub?.();
  unsub = useKeymap.subscribe((s, p) => { if (s.scheme !== p.scheme) apply(); });
}
