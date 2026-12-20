import type { Command, Range } from '@/features/lsp/types';
import { escapeSnippet } from './completionPlan';

/**
 * Roslyn "complex text edits" (override / partial-method completion, unimported types): the item the server lists carries a
 * *no-op* textEdit (it replaces the typed word with itself). The real change is only computed by `completionItem/resolve`
 * and handed back as a client command `roslyn.client.completionComplexEdit` with arguments
 * `[TextDocumentIdentifier, TextEdit, isSnippetString, newPositionOffset | -1]`
 * (Roslyn: LanguageServer/Protocol/Handler/Completion/CompletionResultFactory.cs). A client that forwards that command back
 * to the server does nothing — which is the "selecting OnStartup inserts nothing / eats characters" bug.
 */
export const COMPLEX_EDIT_COMMAND = 'roslyn.client.completionComplexEdit';

export interface ComplexEdit { range: Range; newText: string; isSnippet: boolean; caret: number }

export function parseComplexEdit(cmd: Command | undefined): ComplexEdit | null {
  if (!cmd || cmd.command !== COMPLEX_EDIT_COMMAND) return null;
  const a = (cmd.arguments ?? []) as unknown[];
  const te = a[1] as { range?: Range; newText?: unknown } | undefined;
  if (!te || typeof te.newText !== 'string' || !te.range) return null;
  return { range: te.range, newText: te.newText, isSnippet: a[2] === true, caret: typeof a[3] === 'number' ? a[3] : -1 };
}

/** Rider-style shaping of a generated `override` body: blank line after `base.X(...);`, caret on it. */
export function shapeOverride(text: string, caret: number): { text: string; caret: number } {
  const first = text.split('\n', 1)[0];
  if (!/\boverride\b/.test(first) || !/\bvoid\b/.test(first)) return { text, caret };
  const m = /^([\s\S]*\n([ \t]*)base\.[A-Za-z_]\w*\([^\n]*\);)\n([ \t]*)\}[ \t]*$/.exec(text);
  if (!m) return { text, caret };
  return { text: `${m[1]}\n${m[2]}\n${m[3]}}`, caret: m[1].length + 1 + m[2].length };
}

export interface Shaped { text: string; /** Caret index inside `text`, or -1 when the server gave none. */ caret: number; snippet: boolean }

/**
 * Normalises EOLs, maps the server's absolute caret offset (relative to the new document) into the text and applies
 * Rider-style shaping. `startOffset` is the document offset of `edit.range.start`.
 */
export function shapeComplex(ce: ComplexEdit, startOffset: number): Shaped {
  if (ce.isSnippet) return { text: ce.newText.replace(/\r\n?/g, '\n'), caret: -1, snippet: true };
  const raw = ce.newText;
  let rel = ce.caret >= 0 ? ce.caret - startOffset : -1;
  if (rel < 0 || rel > raw.length) rel = -1;
  const norm = raw.replace(/\r\n?/g, '\n');
  const relNorm = rel < 0 ? -1 : raw.slice(0, rel).replace(/\r\n?/g, '\n').length;
  return { ...shapeOverride(norm, relNorm), snippet: false };
}

/** Monaco snippet syntax for a shaped edit (plain text is escaped; the caret becomes `$0`). */
export function toSnippet(sh: Shaped): string {
  if (sh.snippet) return sh.text;
  const at = sh.caret >= 0 ? sh.caret : sh.text.length;
  return `${escapeSnippet(sh.text.slice(0, at))}$0${escapeSnippet(sh.text.slice(at))}`;
}

const USING = /^\s*(?:global\s+)?using\s+(?:static\s+)?([\w.]+)\s*;\s*$/;

/** `using X;` lines already present near the top of the document (cheap: bounded to the first 400 lines). */
export function existingUsings(lines: (n: number) => string, lineCount: number): Set<string> {
  const out = new Set<string>();
  for (let i = 1; i <= Math.min(lineCount, 400); i++) {
    const m = USING.exec(lines(i));
    if (m) out.add(m[1]);
  }
  return out;
}

/** Drops import edits that would add a `using` the document already has. */
export function dropDuplicateUsings<T extends { text: string }>(edits: T[] | undefined, have: Set<string>): T[] | undefined {
  if (!edits) return edits;
  const seen = new Set<string>();
  return edits.filter((e) => {
    const lines = e.text.split(/\r?\n/).filter((l) => l.trim());
    if (!lines.length || !lines.every((l) => USING.test(l))) return true;
    const names = lines.map((l) => (USING.exec(l) as RegExpExecArray)[1]);
    if (names.every((n) => have.has(n) || seen.has(n))) return false;
    names.forEach((n) => seen.add(n));
    return true;
  });
}
