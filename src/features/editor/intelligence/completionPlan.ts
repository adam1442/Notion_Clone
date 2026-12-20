import { isChainPrefix, type CaretContext } from './csScan';
import type { IntelSettings } from './settings';

/** Everything we can learn about a callable / generic symbol from completion metadata (label, detail, resolved documentation). */
export interface SymbolInfo {
  params: number;
  required: number;
  overloads: number;
  typeParams: string[];
  /** Generic method whose type parameters cannot all be inferred from its parameter list. */
  explicitTypeArgs: boolean;
  /** True when a signature was actually found (otherwise counts are unknown). */
  known: boolean;
}

export type ItemClass = 'callable' | 'type' | 'other';
/** LSP CompletionItemKind: Method 2, Function 3, Constructor 4, Class 7, Interface 8, Struct 22. */
export function classifyKind(kind: number | undefined): ItemClass {
  if (kind === 2 || kind === 3 || kind === 4) return 'callable';
  if (kind === 7 || kind === 8 || kind === 22) return 'type';
  return 'other';
}

/** Strips Roslyn's display suffixes (`List<>`, `Foo(int x)`) down to the bare symbol name. */
export const bareName = (label: string): string => /^[@\p{L}\p{N}_]+/u.exec(label.trim())?.[0] ?? label;
export const labelIsGeneric = (label: string): boolean => /<[\s,]*>\s*$/.test(label) || /^[\p{L}\p{N}_]+<\w+(?:\s*,\s*\w+)*>/u.test(label);

function splitTop(s: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let cur = '';
  for (const c of s) {
    if ('(<[{'.includes(c)) depth++;
    else if (')>]}'.includes(c)) depth--;
    if (c === ',' && depth === 0) { out.push(cur); cur = ''; } else cur += c;
  }
  if (cur.trim()) out.push(cur);
  return out.map((x) => x.trim()).filter(Boolean);
}

function balancedAfter(text: string, open: number, o: string, c: string): string | null {
  let depth = 0;
  for (let i = open; i < text.length; i++) {
    if (text[i] === o) depth++;
    else if (text[i] === c && --depth === 0) return text.slice(open + 1, i);
  }
  return null;
}

/** First fenced code line (Roslyn resolve returns ```csharp blocks) or the plain text itself. */
function signatureLines(src: string): string[] {
  const fence = /```[a-z]*\r?\n([\s\S]*?)```/i.exec(src);
  return (fence ? fence[1] : src).split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
}

/**
 * Parses `ReturnType Owner.Name<T>(params)` style signatures out of documentation/detail text.
 * Returns null when no source contains a parameter list for `name`.
 */
export function parseSignature(name: string, ...sources: Array<string | undefined>): SymbolInfo | null {
  const esc = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const re = new RegExp(`(?:^|[^\\p{L}\\p{N}_])${esc}\\s*(<[^()]*?>)?\\s*\\(`, 'u');
  for (const src of sources) {
    if (!src) continue;
    const overloads = Number(/\(\+\s*(\d+)\s+overloads?\)/i.exec(src)?.[1] ?? 0);
    for (const line of signatureLines(src)) {
      const m = re.exec(line);
      if (!m) continue;
      const openAt = m.index + m[0].length - 1;
      const inner = balancedAfter(line, openAt, '(', ')');
      if (inner === null) continue;
      const all = splitTop(inner);
      // `this T source` is the receiver of an extension method, not an argument the user types.
      const params = (all[0]?.startsWith('this ') ? all.slice(1) : all).map((p) => p.replace(/^\s*(?:params|ref|out|in|scoped)\s+/, ''));
      const optional = params.filter((p) => /(?:^|[^=!<>])=(?!=)/.test(p) || /^\[Optional/.test(p)).length;
      const typeParams = m[1] ? splitTop(m[1].slice(1, -1)).map((t) => t.replace(/^(?:in|out)\s+/, '')) : [];
      const paramText = all.join(' ');
      const explicit = typeParams.length > 0 && typeParams.some((t) => !new RegExp(`(?:^|[^\\p{L}\\p{N}_])${t}(?![\\p{L}\\p{N}_])`, 'u').test(paramText));
      return { params: params.length, required: params.length - optional, overloads, typeParams, explicitTypeArgs: explicit, known: true };
    }
  }
  return null;
}

/** Type-parameter list of a generic *type* from `class System.Collections.Generic.List<T>` style text. */
export function parseTypeParams(name: string, ...sources: Array<string | undefined>): string[] {
  const esc = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const re = new RegExp(`(?:class|struct|interface|record|delegate)\\s+[\\w.]*?${esc}\\s*<([^<>]*(?:<[^<>]*>[^<>]*)*)>`, 'u');
  for (const src of sources) {
    if (!src) continue;
    for (const line of signatureLines(src)) {
      const m = re.exec(line);
      if (m) return splitTop(m[1]);
    }
  }
  return [];
}

export interface PlanInput {
  cls: ItemClass;
  name: string;
  /** Item/label advertises generics (`List<>`). */
  genericHint: boolean;
  info: SymbolInfo | null;
  typeParams: string[];
  ctx: CaretContext;
  /** Rest of the caret line after the word end. */
  after: string;
  settings: IntelSettings;
}

export interface Plan {
  /** Snippet-syntax suffix appended to the (escaped) inserted name: e.g. `<$1>($0)`, `($0)`, `()$0;`. */
  suffix: string;
  /** The caret ends inside `(...)` — signature help should open. */
  insideParens: boolean;
}

const wordAfterCaret = /^[\p{L}\p{N}_]/u;
const afterNew = (prefix: string): boolean => /(?:^|[^\p{L}\p{N}_.])new\s+$/u.test(prefix);

/**
 * Decides what to append after an accepted completion. Pure: depends only on metadata + caret context.
 * Returns null → insert the plain name.
 */
export function planFinish(i: PlanInput): Plan | null {
  const { ctx, after, settings, info } = i;
  if (!ctx.inCode || i.cls === 'other') return null;
  if (wordAfterCaret.test(after)) return null; // caret is in the middle of an identifier
  if (/(?:^|\s)(?:using|namespace)\s+[\p{L}\p{N}_.]*$/u.test(ctx.prefix)) return null;
  if (i.cls === 'type' && ctx.scope === 'expr' && ctx.scan.stack.at(-1)?.ch === '[') return null; // attribute list
  const hasParen = /^\(/.test(after);
  const hasAngle = /^</.test(after);
  const isNew = afterNew(ctx.prefix);

  if (i.cls === 'type') {
    const generic = i.genericHint || i.typeParams.length > 0;
    const wantGen = generic && settings.autoGenerics && !hasAngle;
    const wantParen = isNew && settings.autoParens && !hasParen;
    if (!wantGen && !wantParen) return null;
    return { suffix: `${wantGen ? '<$1>' : ''}${wantParen ? '($0)' : ''}`, insideParens: wantParen && !wantGen };
  }

  // callable
  const declScope = ctx.scope === 'type' || ctx.scope === 'namespace';
  if (declScope && !/(?:=|=>)/.test(ctx.prefix)) return null; // method name in a declaration position
  const generic = settings.autoGenerics && !hasAngle && !!info?.explicitTypeArgs;
  const wantParen = settings.autoParens && !hasParen;
  if (!generic && !wantParen) return null;
  if (!wantParen) return { suffix: '<$1>', insideParens: false };
  const needsArgs = !info || !info.known || info.required > 0 || info.overloads > 0;
  const statement = settings.autoSemicolon && (ctx.scope === 'block' || ctx.scope === 'lambda' || ctx.scope === 'top') && isChainPrefix(ctx.prefix) && /^\s*(?:\}\s*)?$/.test(after);
  const semi = statement ? ';' : '';
  const gen = generic ? '<$1>' : '';
  // Optional-only / parameterless: caret after `()` (never force optional arguments). With arguments: caret inside.
  if (needsArgs) return { suffix: `${gen}($0)${semi}`, insideParens: true };
  return { suffix: `${gen}()${semi}$0`, insideParens: false };
}

/** Escapes plain text for snippet syntax (`\`, `$`, `}`). */
export const escapeSnippet = (t: string): string => t.replace(/[\\$}]/g, '\\$&');

/** Commit characters that would duplicate characters we insert ourselves. */
export function trimCommitChars(chars: string[] | undefined, plan: boolean): string[] | undefined {
  if (!chars || !plan) return chars;
  return chars.filter((c) => !'(<;)['.includes(c));
}
