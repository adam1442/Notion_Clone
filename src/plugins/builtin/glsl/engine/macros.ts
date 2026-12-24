// Macro table and expander for the GLSL preprocessor.
//
// Expansion follows the classic "context stack" algorithm: a macro's replacement list is pushed as a context,
// the macro stays disabled while its context is on the stack (recursion guard), and a function-like macro name at
// the end of a context may take its arguments from the tokens that follow. GLSL has no `#` stringizing; `##` pastes.
import { Codes } from './diagnostics';
import type { Severity } from './diagnostics';
import { lexFragment } from './lexer';
import type { TextRange, ExpansionOrigin } from './source';
import { Token } from './tokens';

export interface MacroDef {
  readonly name: string;
  /** `null` for object-like macros. */
  readonly params: readonly string[] | null;
  readonly body: readonly Token[];
  readonly fileId: number;
  readonly nameRange: TextRange;
  /** Range of the whole `#define` line (empty for predefined macros). */
  readonly range: TextRange;
  readonly predefined: boolean;
}

export function macrosEquivalent(a: MacroDef, b: MacroDef): boolean {
  if ((a.params === null) !== (b.params === null)) {
    return false;
  }
  if (a.params && b.params && a.params.join(',') !== b.params.join(',')) {
    return false;
  }
  if (a.body.length !== b.body.length) {
    return false;
  }
  return a.body.every((token, index) => token.text === b.body[index].text);
}

export interface ExpanderHost {
  /** Next token of the underlying stream (after directive handling), or `null` at the end. */
  pull(): Token | null;
  lookup(name: string): MacroDef | undefined;
  /** `__LINE__` / `__FILE__`. */
  builtin(token: Token): Token | null;
  report(code: string, severity: Severity, message: string, token: Token): void;
  onUse(token: Token, definition: MacroDef): void;
}

const MAX_CONTEXTS = 200;
const MAX_NESTED_EXPANDERS = 24;
const PLACEMARKER = new Token('eof', '', 0, 0, 0, '', 0);

interface Context {
  tokens: readonly Token[];
  position: number;
  macro: MacroDef | null;
}

interface Budget {
  remaining: number;
}

export class MacroExpander {
  private readonly contexts: Context[] = [];
  private readonly active = new Set<MacroDef>();

  constructor(
    private readonly host: ExpanderHost,
    private readonly depth = 0,
    private readonly budget: Budget = { remaining: 2_000_000 },
  ) {}

  /** Fully expands a token list in isolation (used for `#if` expressions and macro arguments). */
  expandAll(tokens: readonly Token[]): Token[] {
    if (this.depth >= MAX_NESTED_EXPANDERS) {
      return [...tokens];
    }
    let index = 0;
    const sub = new MacroExpander({ ...this.host, pull: () => (index < tokens.length ? tokens[index++] : null) }, this.depth + 1, this.budget);
    const out: Token[] = [];
    for (let token = sub.next(); token !== null; token = sub.next()) {
      out.push(token);
    }
    return out;
  }

  next(): Token | null {
    for (;;) {
      const token = this.raw();
      if (token === null) {
        return null;
      }
      if (token.kind !== 'identifier' || token.noExpand) {
        return token;
      }
      const builtin = this.host.builtin(token);
      if (builtin !== null) {
        return builtin;
      }
      const definition = this.host.lookup(token.text);
      if (definition === undefined) {
        return token;
      }
      if (this.active.has(definition)) {
        const painted = token.clone();
        painted.noExpand = true;
        return painted;
      }
      if (this.contexts.length >= MAX_CONTEXTS || this.budget.remaining <= 0) {
        this.host.report(Codes.MacroDepth, 'error', `Macro expansion of '${token.text}' is too deep or too large`, token);
        const painted = token.clone();
        painted.noExpand = true;
        return painted;
      }
      if (definition.params === null) {
        this.host.onUse(token, definition);
        this.push(this.instantiate(definition, token, null, []), definition);
        continue;
      }
      const call = this.collectArguments(token, definition);
      if (call === null) {
        return token;
      }
      this.host.onUse(token, definition);
      this.push(this.instantiate(definition, token, call.close, call.args), definition);
    }
  }

  private push(tokens: Token[], macro: MacroDef | null): void {
    this.budget.remaining -= tokens.length + 1;
    this.contexts.push({ tokens, position: 0, macro });
    if (macro) {
      this.active.add(macro);
    }
  }

  private raw(): Token | null {
    for (;;) {
      const context = this.contexts[this.contexts.length - 1];
      if (context === undefined) {
        return this.host.pull();
      }
      if (context.position < context.tokens.length) {
        return context.tokens[context.position++];
      }
      this.contexts.pop();
      if (context.macro) {
        this.active.delete(context.macro);
      }
    }
  }

  private unget(token: Token): void {
    this.contexts.push({ tokens: [token], position: 0, macro: null });
  }

  private collectArguments(name: Token, definition: MacroDef): { args: Token[][]; close: Token } | null {
    const open = this.raw();
    if (open === null) {
      return null;
    }
    if (!open.isPunct('(')) {
      this.unget(open);
      return null;
    }
    const args: Token[][] = [[]];
    let depth = 1;
    let last: Token = open;
    for (;;) {
      const token = this.raw();
      if (token === null) {
        this.host.report(Codes.UnterminatedMacroCall, 'error', `Unterminated argument list for macro '${name.text}'`, name);
        return null;
      }
      last = token;
      if (token.kind === 'punct') {
        if (token.text === '(') {
          depth++;
        } else if (token.text === ')') {
          depth--;
          if (depth === 0) {
            break;
          }
        } else if (token.text === ',' && depth === 1) {
          args.push([]);
          continue;
        }
      }
      args[args.length - 1].push(token);
    }
    const expected = definition.params?.length ?? 0;
    if (expected === 0 && args.length === 1 && args[0].length === 0) {
      args.length = 0;
    }
    if (args.length !== expected) {
      this.host.report(Codes.MacroArgumentCount, 'error', `Macro '${name.text}' expects ${expected} argument(s) but ${args.length} were given`, name);
      while (args.length < expected) {
        args.push([]);
      }
      args.length = expected;
    }
    return { args, close: last };
  }

  private instantiate(definition: MacroDef, name: Token, close: Token | null, args: Token[][]): Token[] {
    const site =
      name.origin !== null || close === null || close.fileId !== name.fileId || close.origin !== null
        ? { fileId: name.fileId, start: name.start, end: name.end }
        : { fileId: name.fileId, start: name.start, end: close.end };
    const origin: ExpansionOrigin = {
      macro: definition.name,
      invocation: { fileId: site.fileId, range: { start: site.start, end: site.end } },
      definition: { fileId: definition.fileId, range: definition.nameRange },
      parent: name.origin,
    };
    const paramIndex = new Map<string, number>();
    definition.params?.forEach((param, index) => paramIndex.set(param, index));
    const expandedArgs: Array<Token[] | undefined> = [];
    const expandedArg = (index: number): Token[] => (expandedArgs[index] ??= this.expandAll(args[index]));

    const copyBody = (bodyToken: Token): Token => {
      const copy = new Token(bodyToken.kind, bodyToken.text, site.start, site.end, site.fileId, '', site.start);
      copy.value = bodyToken.value;
      copy.suffix = bodyToken.suffix;
      copy.category = bodyToken.category;
      copy.noExpand = bodyToken.noExpand;
      copy.origin = origin;
      return copy;
    };

    const out: Token[] = [];
    let pasting = false;
    const body = definition.body;
    for (let i = 0; i < body.length; i++) {
      const bodyToken = body[i];
      if (bodyToken.kind === 'punct' && bodyToken.text === '##') {
        pasting = true;
        continue;
      }
      const index = bodyToken.kind === 'identifier' ? paramIndex.get(bodyToken.text) : undefined;
      let produced: Token[];
      if (index !== undefined) {
        const nextIsPaste = i + 1 < body.length && body[i + 1].kind === 'punct' && body[i + 1].text === '##';
        if (pasting || nextIsPaste) {
          produced = args[index].length > 0 ? args[index] : [PLACEMARKER];
        } else {
          produced = expandedArg(index);
        }
      } else {
        produced = [copyBody(bodyToken)];
      }
      if (pasting) {
        pasting = false;
        const left = out.pop() ?? PLACEMARKER;
        out.push(...this.paste(left, produced[0], site, origin, name), ...produced.slice(1));
      } else {
        out.push(...produced);
      }
    }
    return out.filter((token) => token !== PLACEMARKER);
  }

  private paste(left: Token, right: Token, site: { fileId: number; start: number; end: number }, origin: ExpansionOrigin, anchor: Token): Token[] {
    if (left === PLACEMARKER) {
      return [right];
    }
    if (right === PLACEMARKER) {
      return [left];
    }
    const joined = left.text + right.text;
    const fragment = lexFragment(joined, site.fileId);
    if (!fragment.clean || fragment.tokens.length !== 1) {
      this.host.report(Codes.InvalidPaste, 'error', `Pasting '${left.text}' and '${right.text}' does not give a valid token`, anchor);
      return [left, right];
    }
    const lexed = fragment.tokens[0];
    const token = new Token(lexed.kind, lexed.text, site.start, site.end, site.fileId, '', site.start);
    token.value = lexed.value;
    token.suffix = lexed.suffix;
    token.origin = origin;
    return [token];
  }
}
