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
  /** `void` calls cannot be chained, so they can be terminated with `;`. */
  returnsVoid: boolean;
  /** Non-generic `Task` / `ValueTask`: nothing to chain once awaited. */
  returnsTask: boolean;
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

/** Roslyn escapes Markdown punctuation and spaces outside code blocks (`\(\+&nbsp;19&nbsp;overloads\)`). */
export const unescapeMarkdown = (src: string): string =>
  src.split(/(```[\s\S]*?```)/).map((part, i) => (i % 2 ? part : part.replace(/&nbsp;/g, ' ').replace(/\\([\\`*_{}[\]()#+\-.!<> ])/g, '$1'))).join('');

/** Return type written before the symbol (`void Foo.Bar(`) or after the parameter list (`bar(): void`). */
function returnType(before: string, after: string): string {
  const head = before.replace(/^(?:\([a-z]+(?: [a-z]+)?\)\s*)+/, '');
  let depth = 0;
  for (let i = 0; i < head.length; i++) {
    if ('<(['.includes(head[i])) depth++;
    else if ('>)]'.includes(head[i])) depth--;
    else if (head[i] === ' ' && depth === 0) return head.slice(0, i);
  }
  return /^\s*:\s*([\w.]+)/.exec(after)?.[1] ?? '';
}

/** Extension methods show the receiver's concrete type arguments (`IEnumerable<int>.Count<int>()`): those are inferred. */
function inferredFromReceiver(line: string, before: string, typeParam: string): boolean {
  if (!line.startsWith('(extension)') || !before.endsWith('.')) return false;
  let depth = 0;
  let from = 0;
  for (let i = before.length - 2; i >= 0; i--) {
    if (before[i] === '>') depth++;
    else if (before[i] === '<') depth--;
    else if (before[i] === ' ' && depth === 0) { from = i + 1; break; }
  }
  const receiver = before.slice(from, -1);
  const esc = typeParam.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`(?:^|[^\\p{L}\\p{N}_])${esc}(?![\\p{L}\\p{N}_])`, 'u').test(receiver);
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
  for (const raw of sources) {
    if (!raw) continue;
    const src = unescapeMarkdown(raw);
    const overloads = Number(/\(\+\s*(\d+)\s+(?:generic\s+)?overloads?\)/i.exec(src)?.[1] ?? 0);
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
      const nameAt = m.index + m[0].indexOf(name);
      const before = line.slice(0, nameAt);
      const explicit = typeParams.some((t) => {
        const e = t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        return !new RegExp(`(?:^|[^\\p{L}\\p{N}_])${e}(?![\\p{L}\\p{N}_])`, 'u').test(paramText) && !inferredFromReceiver(line, before, t);
      });
      const result = returnType(before, line.slice(openAt + inner.length + 2));
      return { params: params.length, required: params.length - optional, overloads, typeParams, explicitTypeArgs: explicit, returnsVoid: result === 'void', returnsTask: result === 'Task' || result === 'ValueTask', known: true };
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
const afterNew = (prefix: string): boolean => /(?:^|[^\p{L}\p{N}_.])new\s+(?:[\p{L}\p{N}_]+(?:\.|::))*$/u.test(prefix);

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

  if (/(?:^|[^\p{L}\p{N}_])nameof\s*\(\s*(?:[\p{L}\p{N}_]+\.)*$/u.test(ctx.prefix)) return null;
  const statementEnd = settings.autoSemicolon && (ctx.scope === 'block' || ctx.scope === 'lambda' || ctx.scope === 'top') && /^\s*(?:\}\s*)?$/.test(after);

  if (i.cls === 'type') {
    const generic = i.genericHint || i.typeParams.length > 0;
    const wantGen = generic && settings.autoGenerics && !hasAngle;
    const wantParen = isNew && settings.autoParens && !hasParen;
    if (!wantGen && !wantParen) return null;
    const thrown = wantParen && statementEnd && /^\s*throw\s+new\s+(?:\w+(?:\.|::))*$/.test(ctx.prefix) ? ';' : '';
    return { suffix: `${wantGen ? '<$1>' : ''}${wantParen ? '($0)' : ''}${thrown}`, insideParens: wantParen && !wantGen };
  }

  // callable
  const declScope = ctx.scope === 'type' || ctx.scope === 'namespace';
  if (declScope && !/(?:=|=>)/.test(ctx.prefix)) return null; // method name in a declaration position
  // A `void` method where a value is expected (`ForEach(Console.WriteLine)`, `Click += OnClick`) is a method group.
  if (info?.returnsVoid && /(?:[(,]|(?:^|[^=!<>])=|[+-]=)\s*(?:[\p{L}\p{N}_]+\??\.)*$/u.test(ctx.prefix)) return null;
  const generic = settings.autoGenerics && !hasAngle && !!info?.explicitTypeArgs;
  const wantParen = settings.autoParens && !hasParen;
  if (!generic && !wantParen) return null;
  if (!wantParen) return { suffix: '<$1>', insideParens: false };
  const needsArgs = !info || !info.known || info.required > 0 || info.overloads > 0;
  // `;` only when nothing can be chained onto the call: a `void` result, or an awaited non-generic task.
  const awaited = /^(?:\s*(?:else|do)\b)*\s*await\s/.test(ctx.prefix);
  const statement = statementEnd && isChainPrefix(ctx.prefix) && !!info && (info.returnsVoid || (awaited && info.returnsTask));
  const semi = statement ? ';' : '';
  const gen = generic ? '<$1>' : '';
  // Optional-only / parameterless: caret after `()` (never force optional arguments). With arguments: caret inside.
  if (needsArgs) return { suffix: `${gen}($0)${semi}`, insideParens: true };
  return { suffix: `${gen}()${semi}$0`, insideParens: false };
}

/** Escapes plain text for snippet syntax (`\`, `$`, `}`). */
export const escapeSnippet = (t: string): string => t.replace(/[\\$}]/g, '\\$&');

/**
 * Commit characters for one item. Space never accepts (it silently replaced names being typed), and items that get
 * parentheses / `<>` added accept with Enter / Tab only, so a typed `.`, `{` or `(` can not land inside them.
 */
export function commitCharsFor(chars: string[] | undefined, finishes: boolean): string[] | undefined {
  if (!chars) return chars;
  return finishes ? [] : chars.filter((c) => c !== ' ');
}
