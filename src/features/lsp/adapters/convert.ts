import type * as M from 'monaco-editor';
import type { CancellationToken } from '@/core/async';
import { createLogger } from '@/core/log';
import { isCancellation } from '../rpc/jsonrpc';
import { normalize, toFileUri } from '@/platform/path';
import type { MarkedString, MarkupContent, Position, Range } from '../types';

const log = createLogger('lsp.adapt');

// LSP: 0-based line / UTF-16 character. Monaco: 1-based line / 1-based UTF-16 column. Both count UTF-16 code units,
// so a conversion is only ±1 — surrogate pairs (emoji) and Persian text need no special handling.
export const toLspPos = (p: M.IPosition): Position => ({ line: p.lineNumber - 1, character: p.column - 1 });
export const toLspRange = (r: M.IRange): Range => ({
  start: { line: r.startLineNumber - 1, character: r.startColumn - 1 },
  end: { line: r.endLineNumber - 1, character: r.endColumn - 1 },
});
export const fromLspPos = (p: Position): M.IPosition => ({ lineNumber: p.line + 1, column: p.character + 1 });
export const fromLspRange = (r: Range): M.IRange => ({
  startLineNumber: r.start.line + 1,
  startColumn: r.start.character + 1,
  endLineNumber: r.end.line + 1,
  endColumn: r.end.character + 1,
});
export function fromLspRangeIn(model: M.editor.ITextModel, r: Range): M.IRange {
  return model.validateRange(fromLspRange(r));
}

/** Model URI → platform path (`/C:/x/y.cs` → `C:/x/y.cs`). */
export function modelPath(model: M.editor.ITextModel): string {
  return normalize(model.uri.path.replace(/^\/([A-Za-z]:)/, '$1'));
}
/** The URI that goes on the wire (same encoding as `toFileUri`, which agent 2 used to create the model). */
export const wireUri = (model: M.editor.ITextModel): string => toFileUri(modelPath(model));
export const monacoUriOf = (monaco: typeof M, wire: string): M.Uri => monaco.Uri.parse(wire.startsWith('file:') ? normalizeWire(wire) : wire);
function normalizeWire(wire: string): string {
  // Re-encode through the platform helper so equal files always produce the same Monaco URI.
  try {
    const u = new URL(wire);
    return toFileUri(normalize(decodeURIComponent(u.pathname).replace(/^\/([A-Za-z]:)/, '$1')));
  } catch {
    return wire;
  }
}
export const textDocument = (model: M.editor.ITextModel): { uri: string } => ({ uri: wireUri(model) });

/** Bridges a Monaco token to our core token (so `JsonRpcConnection` can send `$/cancelRequest`). */
export function coreToken(t: M.CancellationToken): CancellationToken {
  return {
    get isCancellationRequested() {
      return t.isCancellationRequested;
    },
    onCancellationRequested(cb) {
      const d = t.onCancellationRequested(cb);
      return () => d.dispose();
    },
  };
}

/** Runs an LSP call; cancellations/stale results become `fallback`, real failures are logged and also become `fallback`. */
export async function guard<T, F = null>(work: Promise<T>, fallback: F, what = 'request'): Promise<T | F> {
  try {
    return await work;
  } catch (e) {
    if (!isCancellation(e)) {
      // Roslyn answers these while a solution is still loading / for files outside every project: expected, retried on the next edit/refresh.
      const msg = e instanceof Error ? e.message : String(e);
      if (/Document is null|Failed to get (language|document)/i.test(msg)) log.debug(`${what}: server does not know the document yet`);
      else log.warn(`${what} failed`, e);
    }
    return fallback;
  }
}

type MdInput = string | MarkupContent | MarkedString | (string | MarkupContent | MarkedString)[] | null | undefined;
export function toMarkdown(content: MdInput): M.IMarkdownString[] {
  if (content == null) return [];
  if (Array.isArray(content)) return content.flatMap((c) => toMarkdown(c));
  if (typeof content === 'string') return content ? [{ value: content, isTrusted: false, supportThemeIcons: false }] : [];
  if ('kind' in content) {
    const v = content.kind === 'plaintext' ? content.value.replace(/[\\`*_{}[\]()#+\-.!<>|]/g, '\\$&') : content.value;
    return v ? [{ value: v, isTrusted: false, supportThemeIcons: false }] : [];
  }
  return [{ value: `\`\`\`${content.language}\n${content.value}\n\`\`\``, isTrusted: false }];
}
export function toSingleMarkdown(content: MdInput): M.IMarkdownString | string | undefined {
  const parts = toMarkdown(content);
  return parts.length ? { value: parts.map((p) => p.value).join('\n\n'), isTrusted: false, supportThemeIcons: false } : undefined;
}

/** Conversion self-checks shown on `#/dev/lsp` (Persian text, surrogate pairs). */
export function conversionSelfTest(): { name: string; ok: boolean; detail?: string }[] {
  const out: { name: string; ok: boolean; detail?: string }[] = [];
  const t = (name: string, fn: () => boolean | string): void => {
    try {
      const r = fn();
      out.push({ name, ok: r === true, detail: r === true ? undefined : String(r) });
    } catch (e) {
      out.push({ name, ok: false, detail: String(e) });
    }
  };
  t('position round trip', () => {
    const p = { line: 41, character: 7 };
    const q = toLspPos(fromLspPos(p));
    return q.line === p.line && q.character === p.character || JSON.stringify(q);
  });
  t('range round trip', () => {
    const r = { start: { line: 0, character: 0 }, end: { line: 3, character: 12 } };
    return JSON.stringify(toLspRange(fromLspRange(r))) === JSON.stringify(r);
  });
  const line = 'var نام = "😀سلام"; // ZWNJ:می\u200cخواهم';
  t('Persian identifier offsets are UTF-16 units', () => {
    const idx = line.indexOf('نام');
    const lsp = toLspPos({ lineNumber: 1, column: idx + 1 });
    return line.slice(lsp.character, lsp.character + 3) === 'نام' || `char=${lsp.character}`;
  });
  t('emoji (surrogate pair) takes 2 units', () => {
    const idx = line.indexOf('😀');
    const after = line.indexOf('سلام');
    return after - idx === 2 || `delta=${after - idx}`;
  });
  t('range over emoji slices the right text', () => {
    const s = line.indexOf('😀');
    const r = toLspRange({ startLineNumber: 1, startColumn: s + 1, endLineNumber: 1, endColumn: s + 3 });
    return line.slice(r.start.character, r.end.character) === '😀';
  });
  t('toFileUri/modelPath round trip with Persian + ZWNJ path', () => {
    const p = 'C:/Demo/SampleSolution/src/App/Samples/سلام\u200cدنیا.cs';
    const uri = toFileUri(p);
    const back = normalize(decodeURIComponent(new URL(uri).pathname).replace(/^\/([A-Za-z]:)/, '$1'));
    return back === p || back;
  });
  return out;
}
