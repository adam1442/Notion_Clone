import { useEffect, useRef, useState } from 'react';
import type * as Monaco from 'monaco-editor';
import { loadMonaco } from '@/features/editor/monaco/loader';
import { installLinkedEditingOption, installProviders, watchTyping, type AdapterHost } from '../../monacoAdapter';
import { xamlConfiguration, xamlMonarch } from '../../highlight/monarch';
import { DEFAULT_SETTINGS, type XamlSettings } from '../../service/types';
import { makeService } from '../selfChecksService';
import { REAL_CASES, type RealCase } from './realCases';

/**
 * `#/dev/xaml-typing` — replays scripted keystrokes against a REAL Monaco editor (language id `xaml-typing-dev`: same Monarch
 * grammar, language configuration, providers, `watchTyping` and linked-editing option as production, isolated from the app's
 * own XAML host) and prints PASS/FAIL per case. The same cases run in the headless simulator (scripts/xaml-typing-checks.ts).
 * Results are also published on `window.__xamlTypingResults` and `document.body.dataset.typingDone`.
 */
const LANG = 'xaml-typing-dev';
const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

interface Row {
  name: string;
  ok: boolean;
  detail: string;
}

async function runAll(monaco: typeof Monaco, host: AdapterHost, live: { s: XamlSettings }, mount: HTMLElement, onRow: (r: Row) => void): Promise<Row[]> {
  const rows: Row[] = [];
  const push = (r: Row): void => {
    rows.push(r);
    onRow(r);
  };
  const ed = monaco.editor.create(mount, { language: LANG, value: '', automaticLayout: true, minimap: { enabled: false }, tabSize: 4, insertSpaces: true, autoIndent: 'full', autoClosingBrackets: 'languageDefined', autoClosingQuotes: 'languageDefined', autoClosingOvertype: 'always', autoClosingDelete: 'always', formatOnType: false, quickSuggestions: false, suggestOnTriggerCharacters: false, theme: 'vs-dark' });
  const settle = async (): Promise<void> => {
    await Promise.resolve();
    await sleep(5);
  };
  const mark = (): string => {
    const m = ed.getModel() as Monaco.editor.ITextModel;
    const v = m.getValue();
    const sel = ed.getSelection() as Monaco.Selection;
    const a = m.getOffsetAt(sel.getStartPosition());
    const b = m.getOffsetAt(sel.getEndPosition());
    return a === b ? `${v.slice(0, a)}|${v.slice(a)}` : `${v.slice(0, a)}⟦${v.slice(a, b)}⟧${v.slice(b)}`;
  };
  const place = (src: string): void => {
    const a = src.indexOf('⟦');
    let text = src;
    let from: number;
    let to: number;
    if (a >= 0) {
      text = src.replace('⟦', '');
      to = text.indexOf('⟧');
      text = text.replace('⟧', '');
      from = a;
    } else {
      from = to = src.indexOf('|');
      text = src.replace('|', '');
    }
    const m = ed.getModel() as Monaco.editor.ITextModel;
    m.setValue(text);
    m.pushStackElement();
    const p = m.getPositionAt(from);
    const q = m.getPositionAt(to);
    ed.setSelection(new monaco.Selection(p.lineNumber, p.column, q.lineNumber, q.column));
  };
  const play = async (keys: string): Promise<void> => {
    for (const ch of keys) {
      if (ch === '\b') ed.trigger('test', 'deleteLeft', {});
      else if (ch === '\x7f') ed.trigger('test', 'deleteRight', {});
      else if (ch === '\x1a') ed.trigger('test', 'undo', {});
      else ed.trigger('keyboard', 'type', { text: ch });
      await settle();
    }
  };
  ed.focus();
  for (const c of REAL_CASES as RealCase[]) {
    try {
      live.s = { ...DEFAULT_SETTINGS, tagPairSync: c.tagPairSync ?? true, linkedEditing: c.linkedEditing ?? true };
      host.monaco.editor.getEditors().forEach(() => undefined);
      place(c.src);
      // let native linked editing (re)apply its option and query the provider for the caret position
      await sleep(c.waitMs ?? 30);
      await play(c.keys);
      await sleep(c.waitMs ? 100 : 20);
      const got = mark();
      push({ name: c.name, ok: got === c.want, detail: got === c.want ? '' : `got ${JSON.stringify(got)} want ${JSON.stringify(c.want)}` });
    } catch (e) {
      push({ name: c.name, ok: false, detail: `threw ${String(e)}` });
    }
  }
  // Ctrl+/ on XAML: informational (documents what Monaco does without a lineComment token)
  try {
    live.s = { ...DEFAULT_SETTINGS };
    place('<Grid>\n  ⟦<A/>\n  <B/>⟧\n</Grid>');
    await sleep(20);
    ed.trigger('test', 'editor.action.commentLine', {});
    await settle();
    const got = mark();
    push({ name: 'Ctrl+/ on a 2-line selection (info)', ok: true, detail: JSON.stringify(got) });
    ed.trigger('test', 'editor.action.commentLine', {});
    await settle();
    push({ name: 'Ctrl+/ twice toggles back (info)', ok: true, detail: JSON.stringify(mark()) });
  } catch (e) {
    push({ name: 'Ctrl+/ (info)', ok: true, detail: `threw ${String(e)}` });
  }
  // Native option really is on for XAML and off elsewhere
  push({ name: 'linkedEditing option is on for the XAML model', ok: ed.getOption(monaco.editor.EditorOption.linkedEditing) === true, detail: '' });
  const other = monaco.editor.create(document.createElement('div'), { language: 'plaintext', value: '' });
  push({ name: 'linkedEditing option stays off for other languages', ok: other.getOption(monaco.editor.EditorOption.linkedEditing) === false, detail: '' });
  other.dispose();
  return rows;
}

export default function TypingDev() {
  const mount = useRef<HTMLDivElement>(null);
  const [rows, setRows] = useState<Row[]>([]);
  const [done, setDone] = useState(false);
  const [err, setErr] = useState('');

  useEffect(() => {
    document.title = 'XAML typing (real Monaco)';
    let dead = false;
    void (async () => {
      try {
        const monaco = await loadMonaco();
        monaco.languages.register({ id: LANG });
        monaco.languages.setMonarchTokensProvider(LANG, xamlMonarch);
        monaco.languages.setLanguageConfiguration(LANG, xamlConfiguration);
        const live = { s: { ...DEFAULT_SETTINGS } as XamlSettings };
        const host: AdapterHost = { monaco, service: makeService(), settings: () => live.s, powerSave: () => false, featuresOn: () => true, filesFor: () => [] };
        installProviders(host, LANG);
        installLinkedEditingOption(host, (m) => m.getLanguageId() === LANG);
        monaco.editor.onDidCreateModel((m) => {
          if (m.getLanguageId() === LANG) watchTyping(host, m);
        });
        const all: Row[] = [];
        const res = await runAll(monaco, host, live, mount.current as HTMLElement, (r) => {
          all.push(r);
          if (!dead) setRows([...all]);
        });
        (window as unknown as { __xamlTypingResults: Row[] }).__xamlTypingResults = res;
        document.body.dataset.typingDone = res.every((r) => r.ok) ? 'pass' : 'fail';
        if (!dead) setDone(true);
      } catch (e) {
        setErr(String(e));
        document.body.dataset.typingDone = 'error';
      }
    })();
    return () => {
      dead = true;
    };
  }, []);

  const fails = rows.filter((r) => !r.ok).length;
  return (
    <div style={{ background: '#1E1F22', color: '#BCBEC4', minHeight: '100vh', padding: 12, fontFamily: 'JetBrains Mono, Consolas, monospace', fontSize: 12 }}>
      <h3 style={{ margin: '0 0 6px' }}>XAML typing — real Monaco {done ? (fails ? `— ${fails} FAILED` : '— ALL PASSED') : '— running…'}</h3>
      {err && <pre style={{ color: '#F75464' }}>{err}</pre>}
      <div ref={mount} style={{ height: 160, border: '1px solid #393B40', marginBottom: 8 }} />
      <table style={{ borderCollapse: 'collapse', width: '100%' }}>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i} style={{ borderBottom: '1px solid #2B2D30' }}>
              <td style={{ color: r.ok ? '#5FAD65' : '#F75464', width: 48 }}>{r.ok ? 'PASS' : 'FAIL'}</td>
              <td style={{ width: 380 }}>{r.name}</td>
              <td style={{ whiteSpace: 'pre-wrap', wordBreak: 'break-all' }}>{r.detail}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
