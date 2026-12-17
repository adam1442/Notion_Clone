import type * as M from 'monaco-editor';
import { notify } from '@/state/notifications.store';
import { openSettings } from '@/features/settings/dialogStore';
import { patchBlob } from './config';
import { useCodeRequest } from './requests';
import { OVERRIDE_LABELS, SETTING_KEYS, type Override } from './types';

export const CODES_PAGE = 'Inspections & Diagnostics ▸ Severity by Code & Groups';
const CMD_SET = 'kk.diagnostics.setOverride';
const CMD_OPEN = 'kk.diagnostics.openCode';

const codeOf = (m: M.editor.IMarkerData): string => (typeof m.code === 'string' ? m.code : m.code?.value ?? '');

/** Client-side presentation override (instant, reversible). */
export function setCodeOverride(code: string, value: Override, layer: 'app' | 'workspace' = 'app'): void {
  patchBlob(SETTING_KEYS.overrides, code.toUpperCase(), value === 'default' ? undefined : value, layer);
}

/**
 * Extra CodeActionProvider: “Configure ‘CSxxxx’ …” entries after the server's quick fixes for the diagnostics at the cursor.
 * It never replaces or filters server actions (separate provider; Monaco merges the lists).
 */
export function registerConfigureActions(monaco: typeof M): M.IDisposable {
  const subs: M.IDisposable[] = [
    monaco.editor.registerCommand(CMD_SET, (_a, code: string, value: Override) => {
      setCodeOverride(code, value);
      notify({ kind: 'info', title: `${code}: ${value === 'default' ? 'default severity restored' : `shown as ${OVERRIDE_LABELS[value]}`}`, message: 'Presentation only — the compiler is unchanged.', timeoutMs: 3500, actions: [{ label: 'Undo', run: () => setCodeOverride(code, 'default') }] });
    }),
    monaco.editor.registerCommand(CMD_OPEN, (_a, code: string, editorconfig: Override | null) => {
      useCodeRequest.getState().set(code, editorconfig);
      openSettings(CODES_PAGE);
    }),
  ];
  subs.push(
    monaco.languages.registerCodeActionProvider('*', {
      provideCodeActions(_model, _range, context) {
        const codes = [...new Set(context.markers.map(codeOf).filter(Boolean))].slice(0, 2);
        const actions: M.languages.CodeAction[] = [];
        const add = (title: string, id: string, args: unknown[]): void => void actions.push({ title, kind: 'quickfix', command: { id, title, arguments: args } });
        for (const code of codes) {
          const q = `Configure ‘${code}’: `;
          add(`${q}Hide in editor`, CMD_SET, [code, 'hidden']);
          add(`${q}Show as Hint`, CMD_SET, [code, 'hint']);
          add(`${q}Show as Warning`, CMD_SET, [code, 'warning']);
          add(`${q}Show as Error`, CMD_SET, [code, 'error']);
          add(`${q}Edit in settings…`, CMD_OPEN, [code, null]);
          add(`${q}Write severity to .editorconfig…`, CMD_OPEN, [code, 'warning']);
        }
        return { actions, dispose() {} };
      },
    }),
  );
  return { dispose: () => subs.forEach((s) => s.dispose()) };
}
