import type * as Monaco from 'monaco-editor';
import { fromFileUri } from '@/platform/path';
import type { Color, Position, Range, TextDocument, TextEdit } from '../api/types';

/**
 * Conversions between the editor-neutral plugin DTOs (1-based line/column, exclusive end — identical to Monaco's
 * own convention) and Monaco's types. Pure functions parameterised by the Monaco namespace so they can be tested
 * with a tiny fake.
 */
type M = typeof Monaco;

export const toMonacoRange = (r: Range): Monaco.IRange => ({
  startLineNumber: r.start.line,
  startColumn: r.start.column,
  endLineNumber: r.end.line,
  endColumn: r.end.column,
});

export const fromMonacoRange = (r: Monaco.IRange): Range => ({
  start: { line: r.startLineNumber, column: r.startColumn },
  end: { line: r.endLineNumber, column: r.endColumn },
});

export const fromMonacoPosition = (p: Monaco.IPosition): Position => ({ line: p.lineNumber, column: p.column });

export function toMonacoEdit(e: TextEdit): Monaco.languages.TextEdit {
  return { range: toMonacoRange(e.range), text: e.newText };
}

/** Immutable DTO snapshot of a Monaco model (what providers receive). */
export function toDocumentDto(model: Monaco.editor.ITextModel): TextDocument {
  const text = model.getValue();
  return {
    uri: model.uri.toString(),
    path: model.uri.scheme === 'file' ? fromFileUri(model.uri.toString()) : model.uri.path,
    languageId: model.getLanguageId(),
    version: model.getVersionId(),
    lineCount: model.getLineCount(),
    getText: () => text,
    lineAt: (line) => (line >= 1 && line <= model.getLineCount() ? model.getLineContent(line) : ''),
  };
}

const pascal = (name: string): string => name.charAt(0).toUpperCase() + name.slice(1);

/** `enumMember` → `Monaco.languages.CompletionItemKind.EnumMember`; unknown names fall back to `fallback`. */
export function completionKind(m: M, kind: string | undefined): Monaco.languages.CompletionItemKind {
  const table = m.languages.CompletionItemKind as unknown as Record<string, Monaco.languages.CompletionItemKind>;
  return table[pascal(kind ?? 'text')] ?? m.languages.CompletionItemKind.Text;
}

export function symbolKind(m: M, kind: string): Monaco.languages.SymbolKind {
  const table = m.languages.SymbolKind as unknown as Record<string, Monaco.languages.SymbolKind>;
  return table[pascal(kind)] ?? m.languages.SymbolKind.Variable;
}

export function markerSeverity(m: M, severity: string): Monaco.MarkerSeverity {
  switch (severity) {
    case 'error': return m.MarkerSeverity.Error;
    case 'warning': return m.MarkerSeverity.Warning;
    case 'hint': return m.MarkerSeverity.Hint;
    default: return m.MarkerSeverity.Info;
  }
}

export const toMonacoColor = (c: Color): Monaco.languages.IColor => ({ red: c.r, green: c.g, blue: c.b, alpha: c.a });
export const fromMonacoColor = (c: Monaco.languages.IColor): Color => ({ r: c.red, g: c.green, b: c.blue, a: c.alpha });

export function toDocumentSymbol(m: M, s: import('../api/types').DocumentSymbol): Monaco.languages.DocumentSymbol {
  return {
    name: s.name,
    detail: s.detail ?? '',
    kind: symbolKind(m, s.kind),
    tags: [],
    range: toMonacoRange(s.range),
    selectionRange: toMonacoRange(s.selectionRange),
    children: s.children?.map((c) => toDocumentSymbol(m, c)),
  };
}

/** `{ "wordPattern": "..." }` style JSON → Monaco `LanguageConfiguration` (strings become RegExp; already vetted by `checkRegexSource`). */
export function toLanguageConfiguration(json: Record<string, unknown>): Monaco.languages.LanguageConfiguration {
  const re = (v: unknown): RegExp | undefined => (typeof v === 'string' ? new RegExp(v) : undefined);
  const config: Monaco.languages.LanguageConfiguration = {};
  if (json.comments) config.comments = json.comments as Monaco.languages.CommentRule;
  if (json.brackets) config.brackets = json.brackets as Monaco.languages.CharacterPair[];
  if (json.autoClosingPairs) config.autoClosingPairs = json.autoClosingPairs as Monaco.languages.IAutoClosingPairConditional[];
  if (json.surroundingPairs) config.surroundingPairs = json.surroundingPairs as Monaco.languages.IAutoClosingPair[];
  const word = re(json.wordPattern);
  if (word) config.wordPattern = word;
  const folding = json.folding as { markers?: { start?: string; end?: string } } | undefined;
  if (folding?.markers?.start && folding.markers.end) config.folding = { markers: { start: new RegExp(folding.markers.start), end: new RegExp(folding.markers.end) } };
  const rules = json.indentationRules as Record<string, string> | undefined;
  if (rules?.increaseIndentPattern && rules.decreaseIndentPattern) {
    config.indentationRules = {
      increaseIndentPattern: new RegExp(rules.increaseIndentPattern),
      decreaseIndentPattern: new RegExp(rules.decreaseIndentPattern),
    };
  }
  return config;
}
