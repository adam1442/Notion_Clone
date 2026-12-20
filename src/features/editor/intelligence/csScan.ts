import { lex, type LexState } from '@/features/postfix/csLex';

/**
 * Lightweight C# *context* scanner (not a parser, not a formatter). It answers the questions the editing features need:
 * "am I inside a string/comment?", "what kind of `{` encloses the caret?", "does the statement before the caret look like a
 * complete statement start?". It reuses the shared lexical pass (`postfix/csLex`) that blanks comments and string contents,
 * then walks the masked text once, keeping a stack of open delimiters.
 *
 * Limitation (documented in docs/EDITOR_INTELLIGENCE_PLAN.md): interpolation holes are treated as string content.
 */
export type BraceKind = 'type' | 'namespace' | 'block' | 'initializer' | 'lambda';
export interface OpenDelim { ch: '(' | '[' | '{'; at: number; kind?: BraceKind; ctrl?: boolean }
export interface Scan {
  state: LexState;
  masked: string;
  stack: OpenDelim[];
  /** Offset where the statement containing `end` starts (after the last `;` `{` `}` or control-header `)` at this depth). */
  stmtStart: number;
}

const CONTROL = new Set(['if', 'while', 'for', 'foreach', 'switch', 'using', 'lock', 'catch', 'fixed', 'when']);
const TYPE_KW = new Set(['class', 'struct', 'interface', 'enum', 'record']);
const TOKEN = /[A-Za-z_][\w]*|=>|[^\s\w]/g;

function headerTokens(masked: string, from: number, to: number): string[] {
  return masked.slice(from, to).match(TOKEN) ?? [];
}

export function classifyBrace(tokens: string[], parent: OpenDelim | undefined): BraceKind {
  const last = tokens[tokens.length - 1];
  if (last === '=>') return 'lambda';
  const parentIsInit = parent?.ch === '{' && parent.kind === 'initializer';
  if (tokens.length === 0) return parentIsInit ? 'initializer' : 'block';
  if (last === '=' || last === ',' || last === '(' || last === '{') return 'initializer';
  const ns = tokens.indexOf('namespace');
  if (ns >= 0) return 'namespace';
  const newAt = tokens.lastIndexOf('new');
  if (newAt >= 0 && !tokens.slice(newAt).some((t) => TYPE_KW.has(t))) return 'initializer';
  for (let i = 0; i < tokens.length; i++) {
    if (TYPE_KW.has(tokens[i]) && tokens[i - 1] !== ':' && tokens[i - 1] !== ',' && tokens[i - 1] !== 'new') return 'type';
  }
  return 'block';
}

export function scan(text: string, end: number): Scan {
  const { masked, state } = lex(text, end, true);
  const stack: OpenDelim[] = [];
  const starts: number[] = [0];
  let lastClosedCtrl = -1;
  for (let i = 0; i < masked.length; i++) {
    const c = masked[i];
    if (c === '{') {
      const from = starts[starts.length - 1];
      stack.push({ ch: '{', at: i, kind: classifyBrace(headerTokens(masked, from, i), [...stack].reverse().find((d) => d.ch === '{')) });
      starts.push(i + 1);
    } else if (c === '(' || c === '[') {
      let ctrl = false;
      if (c === '(') {
        const prev = /([A-Za-z_]\w*)\s*$/.exec(masked.slice(Math.max(0, i - 24), i));
        ctrl = !!prev && CONTROL.has(prev[1]);
      }
      stack.push({ ch: c, at: i, ctrl });
      starts.push(starts[starts.length - 1]);
    } else if (c === ')' || c === ']') {
      const open = c === ')' ? '(' : '[';
      for (let k = stack.length - 1; k >= 0; k--) {
        if (stack[k].ch === open) {
          const o = stack[k];
          stack.length = k;
          starts.length = k + 1;
          if (c === ')' && o.ctrl) { starts[starts.length - 1] = i + 1; lastClosedCtrl = i; }
          break;
        }
      }
    } else if (c === '}') {
      for (let k = stack.length - 1; k >= 0; k--) {
        if (stack[k].ch === '{') {
          stack.length = k;
          starts.length = k + 1;
          break;
        }
      }
      starts[starts.length - 1] = i + 1;
    } else if (c === ';') {
      // `;` inside a `for (...)` header or any open paren/bracket does not end the enclosing statement.
      if (!stack.length || stack[stack.length - 1].ch === '{') starts[starts.length - 1] = i + 1;
    }
  }
  void lastClosedCtrl;
  return { state, masked, stack, stmtStart: starts[starts.length - 1] };
}

/** Innermost enclosing `{` kind when the caret is directly in that block (no open `(`/`[` in between); `undefined` = top level. */
export function directScope(s: Scan): { kind: BraceKind | 'top' | 'expr' } {
  const top = s.stack[s.stack.length - 1];
  if (!top) return { kind: 'top' };
  if (top.ch !== '{') return { kind: 'expr' };
  return { kind: top.kind ?? 'block' };
}

/** `a.b<T>.c(x)[0]?.` style member-access chain (optionally preceded by `await`/`new`) ending in `.`/`?.`, or empty. */
export function isChainPrefix(prefix: string): boolean {
  let p = prefix.trim();
  p = p.replace(/^(?:(?:else|do)\b\s*)+/, '').replace(/^(?:case\b[^:]*|default)\s*:\s*/, '').replace(/^(?:await|new)\s+/, '').trim();
  if (!p) return true;
  if (!/(?:\?\.|\.)$/.test(p)) return false;
  let i = 0;
  const n = p.length;
  const skipGroup = (open: string, close: string): boolean => {
    let depth = 0;
    for (; i < n; i++) {
      if (p[i] === open) depth++;
      else if (p[i] === close && --depth === 0) { i++; return true; }
    }
    return false;
  };
  for (;;) {
    const m = /^[A-Za-z_@][\w]*/.exec(p.slice(i));
    if (!m) return false;
    i += m[0].length;
    for (;;) {
      while (p[i] === ' ' || p[i] === '\t') i++;
      if (p[i] === '<') { if (!skipGroup('<', '>')) return false; }
      else if (p[i] === '(') { if (!skipGroup('(', ')')) return false; }
      else if (p[i] === '[') { if (!skipGroup('[', ']')) return false; }
      else break;
    }
    if (p.startsWith('?.', i)) i += 2;
    else if (p[i] === '.') i += 1;
    else return false;
    while (p[i] === ' ' || p[i] === '\t') i++;
    if (i >= n) return true;
  }
}

export interface CaretContext {
  scan: Scan;
  /** Masked statement text from the statement start up to `wordStart`. */
  prefix: string;
  scope: BraceKind | 'top' | 'expr';
  inCode: boolean;
}

/** Context for a word that starts at `wordStart` (the caret is at its end or later). */
export function contextAt(text: string, wordStart: number): CaretContext {
  const s = scan(text, wordStart);
  return { scan: s, prefix: s.masked.slice(s.stmtStart, wordStart), scope: directScope(s).kind, inCode: s.state === 'code' };
}

/** True when the `{` at `open` has no matching `}` anywhere in `text` (used by Smart Enter to avoid duplicate closers). */
export function isUnbalancedOpen(text: string, open: number): boolean {
  const { masked } = lex(text, text.length, true);
  let depth = 0;
  for (let i = open; i < masked.length; i++) {
    if (masked[i] === '{') depth++;
    else if (masked[i] === '}' && --depth === 0) return false;
  }
  return true;
}
