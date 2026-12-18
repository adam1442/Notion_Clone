import type * as M from 'monaco-editor';
import { Emitter } from '@/core/events';
import { parseCs } from '@/features/xaml/project/csindex/parser';
import { getInlaySettings, inlayGate, onInlayChanged } from './settings';
import { setProvider } from '@/features/lsp/featureTelemetry';

/**
 * “Basic hints (built-in)”: parameter-name hints for calls to methods/constructors declared in OPEN documents
 * (declarations come from the CsIndex parser). No type hints — they need real type inference.
 * Visible range only, cached per document version, capped at 150 hints per request.
 */
const MAX_HINTS = 150;
const MAX_DOCS = 60;
const MAX_DOC_CHARS = 400_000;
const NOT_CALLS = new Set(['if', 'for', 'foreach', 'while', 'switch', 'catch', 'using', 'lock', 'fixed', 'nameof', 'typeof', 'sizeof', 'default', 'checked', 'unchecked', 'when', 'return', 'await', 'new', 'base', 'this', 'stackalloc', 'nint', 'and', 'or', 'not']);
const CALL_PREFIX = new Set(['new', 'return', 'await', 'throw', 'yield', 'in', 'is', 'as', 'else', 'case', 'when', 'and', 'or', 'not', 'out', 'ref']);

interface Sig { params: string[] }
const sigCache = new WeakMap<M.editor.ITextModel, { v: number; sigs: Map<string, Sig[]> }>();

function sigsOf(model: M.editor.ITextModel): Map<string, Sig[]> {
  const v = model.getVersionId();
  const hit = sigCache.get(model);
  if (hit && hit.v === v) return hit.sigs;
  const out = new Map<string, Sig[]>();
  if (model.getValueLength() <= MAX_DOC_CHARS) {
    const info = parseCs(model.uri.path, model.getValue());
    for (const t of info.types) {
      for (const m of t.members) {
        if ((m.kind !== 'method' && m.kind !== 'ctor') || m.params.length === 0) continue;
        const name = m.kind === 'ctor' ? t.name : m.name;
        const list = out.get(name) ?? [];
        list.push({ params: m.params.map((p) => p.name) });
        out.set(name, list);
      }
    }
  }
  sigCache.set(model, { v, sigs: out });
  return out;
}

function allSigs(monaco: typeof M): Map<string, Sig[]> {
  const merged = new Map<string, Sig[]>();
  for (const m of monaco.editor.getModels().slice(0, MAX_DOCS)) {
    if (m.getLanguageId() !== 'csharp' || m.uri.scheme !== 'file') continue;
    for (const [k, v] of sigsOf(m)) merged.set(k, [...(merged.get(k) ?? []), ...v]);
  }
  return merged;
}

/** Replaces comment and string contents with spaces (same length) so scanning never trips over them. */
export function maskCs(src: string): string {
  const out = src.split('');
  let i = 0;
  const blank = (a: number, b: number): void => { for (let k = a; k < b; k++) if (out[k] !== '\n' && out[k] !== '\r') out[k] = ' '; };
  while (i < src.length) {
    const c = src[i];
    const n = src[i + 1];
    if (c === '/' && n === '/') { let j = i; while (j < src.length && src[j] !== '\n') j++; blank(i, j); i = j; }
    else if (c === '/' && n === '*') { const j = src.indexOf('*/', i + 2); const e = j < 0 ? src.length : j + 2; blank(i, e); i = e; }
    else if (c === '"' || c === "'") {
      const verbatim = c === '"' && (src[i - 1] === '@' || (src[i - 1] === '$' && src[i - 2] === '@') || (src[i - 1] === '@' && src[i - 2] === '$'));
      let j = i + 1;
      while (j < src.length) {
        if (!verbatim && src[j] === '\\') { j += 2; continue; }
        if (src[j] === c) { if (verbatim && src[j + 1] === '"') { j += 2; continue; } break; }
        if (!verbatim && src[j] === '\n') break;
        j++;
      }
      blank(i + 1, Math.min(j, src.length));
      i = j + 1;
    } else i++;
  }
  return out.join('');
}

interface Arg { start: number; text: string }
function parseArgs(masked: string, open: number): Arg[] | null {
  const args: Arg[] = [];
  let depth = 0;
  let start = open + 1;
  for (let i = open; i < Math.min(masked.length, open + 700); i++) {
    const c = masked[i];
    if (c === '(' || c === '[' || c === '{') depth++;
    else if (c === ')' || c === ']' || c === '}') {
      depth--;
      if (depth === 0) {
        const last = masked.slice(start, i);
        if (last.trim()) args.push({ start, text: last });
        return args;
      }
    } else if (c === ',' && depth === 1) {
      args.push({ start, text: masked.slice(start, i) });
      start = i + 1;
    }
  }
  return null;
}

const LITERAL = /^(?:-?\d[\w.]*|"|'|true$|false$|null$|default\b)/;
const IDENT = /^[A-Za-z_]\w*$/;

export function registerBasicHints(monaco: typeof M, languages: readonly string[]): M.IDisposable {
  const changed = new Emitter<void>();
  setProvider('inlayHints', { registered: true, languages: [...languages], note: 'basic hints (built-in) — server has no inlayHintProvider' });
  const off = onInlayChanged(() => changed.fire());
  const reg = monaco.languages.registerInlayHintsProvider([...languages], {
    onDidChangeInlayHints: (cb) => ({ dispose: changed.event(() => cb()) }),
    provideInlayHints(model, range) {
      const s = getInlaySettings();
      if (!s.basicFallback || !s.paramNames || model.uri.scheme !== 'file' || !inlayGate(s, model.getValueLength()).on) return { hints: [], dispose() {} };
      const sigs = allSigs(monaco);
      if (sigs.size === 0) return { hints: [], dispose() {} };
      const from = model.getOffsetAt({ lineNumber: range.startLineNumber, column: 1 });
      const to = model.getOffsetAt({ lineNumber: range.endLineNumber, column: model.getLineMaxColumn(range.endLineNumber) });
      const winEnd = Math.min(model.getValueLength(), to + 700);
      const text = model.getValueInRange({ startLineNumber: range.startLineNumber, startColumn: 1, endLineNumber: model.getPositionAt(winEnd).lineNumber, endColumn: model.getPositionAt(winEnd).column });
      const masked = maskCs(text);
      const hints: M.languages.InlayHint[] = [];
      const re = /\b([A-Za-z_]\w*)\s*\(/g;
      let m: RegExpExecArray | null;
      while ((m = re.exec(masked)) && hints.length < MAX_HINTS) {
        if (from + m.index > to) break;
        const name = m[1];
        const cands = sigs.get(name);
        if (!cands || NOT_CALLS.has(name)) continue;
        const prefix = masked.slice(Math.max(0, m.index - 60), m.index).replace(/[ \t]+$/, '');
        const word = /([A-Za-z_]\w*)$/.exec(prefix)?.[1];
        const declLike = (word !== undefined && !CALL_PREFIX.has(word)) || /[>\]?]$/.test(prefix);
        if (declLike) continue;
        const args = parseArgs(masked, m.index + m[0].length - 1);
        if (!args || args.length === 0) continue;
        const exact = cands.filter((c) => c.params.length === args.length);
        const pool = exact.length ? exact : cands.filter((c) => c.params.length > args.length);
        if (pool.length === 0) continue;
        args.forEach((a, idx) => {
          const t = a.text.trim();
          if (!t || /^[A-Za-z_]\w*\s*:(?!:)/.test(t)) return; // already named
          const names = new Set(pool.map((c) => c.params[idx]));
          if (names.size !== 1) return;
          const p = [...names][0];
          if (!p) return;
          const isIdent = IDENT.test(t);
          if (isIdent && (s.suppressSameName && t.toLowerCase() === p.toLowerCase())) return;
          if (isIdent && s.suppressSuffix && (t.toLowerCase().startsWith(p.toLowerCase()) || p.toLowerCase().startsWith(t.toLowerCase()))) return;
          const literal = LITERAL.test(t);
          const creation = t.startsWith('new ') || t.startsWith('new(');
          if (!(literal ? s.paramLiterals : creation ? s.paramObjectCreation : s.paramOther)) return;
          const offset = from + a.start + (a.text.length - a.text.trimStart().length);
          const pos = model.getPositionAt(offset);
          hints.push({ label: `${p}:`, position: pos, kind: monaco.languages.InlayHintKind.Parameter, paddingRight: true });
        });
      }
      return { hints: hints.slice(0, MAX_HINTS), dispose() {} };
    },
  });
  return { dispose: () => { off(); reg.dispose(); changed.dispose(); setProvider('inlayHints', { registered: false, languages: [] }); } };
}
