import { useSettings } from '@/state/settings.store';
import { getCodeLensSettings, type CodeLensSettings } from './settings';

const STYLE_ID = 'kk-codelens-css';

/** Color/opacity/separator overrides for Monaco's code-lens widget (class names verified in monaco-editor 0.58 codelensWidget.css). */
export function codeLensCss(s: CodeLensSettings): string {
  const rules: string[] = [];
  const opacity = s.opacity / 100;
  rules.push(`body .monaco-editor .codelens-decoration{opacity:${opacity};}`);
  if (s.color) rules.push(`body .monaco-editor .codelens-decoration,body .monaco-editor .codelens-decoration>a{color:${s.color} !important;}`);
  if (s.hoverColor) rules.push(`body .monaco-editor .codelens-decoration>a:hover{color:${s.hoverColor} !important;}`);
  if (s.separator !== '|') {
    const sep = JSON.stringify(` ${s.separator} `).replace(/\\u00a0/g, ' ');
    // Monaco renders the separator as a plain <span>&nbsp;|&nbsp;</span>: hide its text and draw ours.
    rules.push(`body .monaco-editor .codelens-decoration>span{font-size:0 !important;}body .monaco-editor .codelens-decoration>span::before{content:${sep};font-size:var(--vscode-editorCodeLens-fontSize);white-space:pre;}`);
  }
  if (s.compact) rules.push('body .monaco-editor .codelens-decoration{line-height:1.1 !important;}');
  return rules.join('\n');
}

let started = false;
export function startCodeLensAppearance(): void {
  if (started) return;
  started = true;
  const el = document.createElement('style');
  el.id = STYLE_ID;
  document.head.appendChild(el);
  const apply = (): void => { el.textContent = codeLensCss(getCodeLensSettings()); };
  apply();
  let prev = useSettings.getState().values;
  useSettings.subscribe((st) => {
    if (st.values === prev) return;
    prev = st.values;
    apply();
  });
}
