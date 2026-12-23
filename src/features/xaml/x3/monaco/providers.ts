import type * as Monaco from 'monaco-editor';
import { registerFormatter } from '@/features/editor/service/saveService';
import { notify } from '@/state/notifications.store';
import { nodeAt } from '../../parser/queries';
import type { XamlLanguageServiceLike } from '../../adapterTypes';
import { findCsColors, formatCsColor } from '../colors/csColors';
import { colorPresentations, findXamlColors, fromMonacoColor, parseWpfColor, toMonacoColor } from '../colors/model';
import { formatXaml, formatXamlRange, type FormatOptions } from '../format';
import { availableActions } from '../refactor/registry';
import { colorsEnabled, csharpColorsEnabled, formatOnSave, getFormatSettings } from '../settings';
import { snippetBody, XAML_SNIPPETS } from '../snippets/xamlSnippets';
import { getXamlSettings } from '../../settings';
import { resolveWpfMajorFor } from '../../service/wpfVersion';
import { buildCtx, type RunEnv } from './runner';

type M = typeof Monaco;
type Model = Monaco.editor.ITextModel;
const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

function rangeOf(m: M, model: Model, start: number, end: number): Monaco.Range {
  const a = model.getPositionAt(start);
  const b = model.getPositionAt(end);
  return new m.Range(a.lineNumber, a.column, b.lineNumber, b.column);
}

/** Color swatches/pickers (XAML always, C# opt-in). Recomputation is throttled to one run per 300 ms per model. */
function colorProviders(env: RunEnv): Monaco.IDisposable[] {
  const m = env.monaco;
  const lastRun = new Map<string, number>();
  const throttle = async (model: Model, token: Monaco.CancellationToken): Promise<boolean> => {
    const k = model.uri.toString();
    const wait = 300 - (Date.now() - (lastRun.get(k) ?? 0));
    if (wait > 0) await sleep(wait);
    lastRun.set(k, Date.now());
    return !token.isCancellationRequested;
  };
  const xaml: Monaco.languages.DocumentColorProvider = {
    async provideDocumentColors(model, token) {
      if (!colorsEnabled() || !env.featuresOn(model)) return [];
      if (!(await throttle(model, token))) return [];
      const doc = env.service.parse(model.getValue(), model.getVersionId(), model.uri.toString());
      return findXamlColors(doc).map((h) => ({ color: toMonacoColor(h.parsed.rgba), range: rangeOf(m, model, h.range.start, h.range.end) }));
    },
    provideColorPresentations(model, info) {
      const prev = parseWpfColor(model.getValueInRange(info.range));
      return colorPresentations(fromMonacoColor(info.color), prev).map((label) => ({ label, textEdit: { range: info.range, text: label } }));
    },
  };
  const cs: Monaco.languages.DocumentColorProvider = {
    async provideDocumentColors(model, token) {
      if (!csharpColorsEnabled() || model.getValueLength() > 400_000) return [];
      if (!(await throttle(model, token))) return [];
      return findCsColors(model.getValue()).map((h) => ({ color: toMonacoColor(h.rgba), range: rangeOf(m, model, h.range.start, h.range.end) }));
    },
    provideColorPresentations(model, info) {
      const off = model.getOffsetAt({ lineNumber: info.range.startLineNumber, column: info.range.startColumn });
      const hit = findCsColors(model.getValue()).find((h) => h.range.start === off);
      if (!hit) return [];
      const c = fromMonacoColor(info.color);
      const label = formatCsColor(hit, c);
      return [{ label, textEdit: { range: info.range, text: label } }];
    },
  };
  return [m.languages.registerColorProvider('xaml', xaml), m.languages.registerColorProvider('csharp', cs)];
}

function formatOptions(model: Model, tabSize: number, insertSpaces: boolean): Partial<FormatOptions> {
  return { ...getFormatSettings(), indentSize: tabSize, useTabs: !insertSpaces, eol: model.getEOL() === '\r\n' ? '\r\n' : '\n' };
}

function minimalEdit(m: M, model: Model, text: string): Monaco.languages.TextEdit[] {
  const old = model.getValue();
  if (old === text) return [];
  let a = 0;
  const max = Math.min(old.length, text.length);
  while (a < max && old[a] === text[a]) a++;
  let b = 0;
  while (b < max - a && old[old.length - 1 - b] === text[text.length - 1 - b]) b++;
  return [{ range: rangeOf(m, model, a, old.length - b), text: text.slice(a, text.length - b) }];
}

function formatProviders(env: RunEnv): Monaco.IDisposable[] {
  const m = env.monaco;
  const fail = (reason: string): void => void notify({ kind: 'warning', title: 'XAML formatter', message: reason, timeoutMs: 6000 });
  const full = (model: Model, o: Monaco.languages.FormattingOptions): Monaco.languages.TextEdit[] => {
    if (!env.featuresOn(model)) return [];
    const r = formatXaml(model.getValue(), formatOptions(model, o.tabSize, o.insertSpaces));
    if (!r.ok) {
      fail(r.reason);
      return [];
    }
    return minimalEdit(m, model, r.text);
  };
  const doc: Monaco.languages.DocumentFormattingEditProvider = { displayName: 'XAML (Kekenik)', provideDocumentFormattingEdits: (model, o) => full(model, o) };
  const range: Monaco.languages.DocumentRangeFormattingEditProvider = {
    displayName: 'XAML (Kekenik)',
    provideDocumentRangeFormattingEdits(model, r, o) {
      if (!env.featuresOn(model)) return [];
      const res = formatXamlRange(model.getValue(), model.getOffsetAt({ lineNumber: r.startLineNumber, column: r.startColumn }), model.getOffsetAt({ lineNumber: r.endLineNumber, column: r.endColumn }), formatOptions(model, o.tabSize, o.insertSpaces));
      if (!res.ok) {
        fail(res.reason);
        return [];
      }
      return res.edits.map((e) => ({ range: rangeOf(m, model, e.start, e.end), text: e.text }));
    },
  };
  const save = registerFormatter(({ model }) => {
    if (!formatOnSave() || model.getLanguageId() !== 'xaml') return;
    const edits = full(model, { tabSize: model.getOptions().tabSize, insertSpaces: model.getOptions().insertSpaces });
    if (edits.length) model.pushEditOperations([], edits, () => null);
  });
  return [m.languages.registerDocumentFormattingEditProvider('xaml', doc), m.languages.registerDocumentRangeFormattingEditProvider('xaml', range), save];
}

/** Lightbulb / Refactor menu entries; the work happens in `xaml.x3.run`. */
function codeActionProvider(env: RunEnv): Monaco.IDisposable[] {
  const m = env.monaco;
  const provider: Monaco.languages.CodeActionProvider = {
    provideCodeActions(model, range, context) {
      if (!env.featuresOn(model)) return { actions: [], dispose() {} };
      const start = model.getOffsetAt({ lineNumber: range.startLineNumber, column: range.startColumn });
      const end = model.getOffsetAt({ lineNumber: range.endLineNumber, column: range.endColumn });
      const only = context.only;
      const ctx = buildCtx(env, model, start, end);
      const actions = availableActions(ctx)
        .filter((a) => !only || a.kind.startsWith(only) || only.startsWith(a.kind))
        .map((a): Monaco.languages.CodeAction => ({ title: a.title, kind: a.kind, command: { id: 'xaml.x3.run', title: a.title, arguments: [a.id, model.uri.toString(), start, end] } }));
      return { actions, dispose() {} };
    },
  };
  return [m.languages.registerCodeActionProvider('xaml', provider, { providedCodeActionKinds: ['quickfix', 'refactor.rewrite', 'refactor.extract', 'refactor.inline'] })];
}

/** XAML snippets, offered only where an element may start (or at the root of an empty document). */
function snippetProvider(env: RunEnv): Monaco.IDisposable[] {
  const m = env.monaco;
  const provider: Monaco.languages.CompletionItemProvider = {
    triggerCharacters: ['<'],
    provideCompletionItems(model, position) {
      if (!env.featuresOn(model)) return { suggestions: [] };
      const line = model.getLineContent(position.lineNumber).slice(0, position.column - 1);
      const typed = /<?([A-Za-z][\w]*)?$/.exec(line);
      if (!typed) return { suggestions: [] };
      const offset = model.getOffsetAt(position);
      const doc = env.service.parse(model.getValue(), model.getVersionId(), model.uri.toString());
      const at = nodeAt(doc, offset - typed[0].length);
      const rootOk = !doc.root && at.location === 'outside';
      const elementOk = at.location === 'content' && !!at.element;
      if (!rootOk && !elementOk) return { suggestions: [] };
      const pref = getXamlSettings().preferGridShorthand;
      const major = resolveWpfMajorFor(model.uri.toString());
      const shorthand = pref === 'always' || (pref === 'auto' && major !== undefined && major >= 10);
      const lt = typed[0].startsWith('<');
      const range = new m.Range(position.lineNumber, position.column - typed[0].length, position.lineNumber, position.column);
      return {
        suggestions: XAML_SNIPPETS.filter((s) => (s.kind === 'root') === rootOk).map((s) => ({
          label: { label: s.prefix, description: s.name },
          kind: m.languages.CompletionItemKind.Snippet,
          insertText: snippetBody(s, shorthand),
          insertTextRules: m.languages.CompletionItemInsertTextRule.InsertAsSnippet,
          documentation: s.description,
          detail: `${s.name} (XAML snippet)`,
          filterText: lt ? `<${s.prefix}` : s.prefix,
          sortText: `~${s.prefix}`,
          range,
        })),
      };
    },
  };
  return [m.languages.registerCompletionItemProvider('xaml', provider)];
}

export function installX3Providers(env: RunEnv): Monaco.IDisposable[] {
  return [...colorProviders(env), ...formatProviders(env), ...codeActionProvider(env), ...snippetProvider(env)];
}
