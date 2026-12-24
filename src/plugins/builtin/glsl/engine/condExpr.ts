// Constant-expression evaluator for `#if` / `#elif` (GLSL preprocessor subset of C: integers only, no `?:`, no comma).
// Arithmetic is 32-bit two's complement; an operand is unsigned when it has a `u` suffix.
import { Codes } from './diagnostics';
import type { Token } from './tokens';

export interface CondError {
  readonly code: string;
  readonly message: string;
  readonly token: Token | null;
}

export interface CondHooks {
  /** An identifier that survived macro expansion: evaluates to 0 (C rule). */
  onUnknownIdentifier(token: Token): void;
}

export interface CondResult {
  readonly value: number;
  readonly error: CondError | null;
}

interface Val {
  v: number;
  u: boolean;
}

class CondFailure extends Error {
  constructor(readonly detail: CondError) {
    super(detail.message);
  }
}

const BINARY_PRECEDENCE: Record<string, number> = {
  '||': 1,
  '&&': 2,
  '|': 3,
  '^': 4,
  '&': 5,
  '==': 6,
  '!=': 6,
  '<': 7,
  '>': 7,
  '<=': 7,
  '>=': 7,
  '<<': 8,
  '>>': 8,
  '+': 9,
  '-': 9,
  '*': 10,
  '/': 10,
  '%': 10,
};

const MAX_CONDITION_DEPTH = 256;

class CondParser {
  private index = 0;
  private depth = 0;

  constructor(
    private readonly tokens: readonly Token[],
    private readonly hooks: CondHooks,
  ) {}

  evaluate(): Val {
    if (this.tokens.length === 0) {
      throw new CondFailure({ code: Codes.InvalidCondition, message: 'Missing expression in conditional directive', token: null });
    }
    const value = this.binary(1, true);
    const rest = this.tokens[this.index];
    if (rest) {
      throw new CondFailure({ code: Codes.InvalidCondition, message: `Unexpected '${rest.text}' in conditional expression`, token: rest });
    }
    return value;
  }

  private binary(minPrecedence: number, live: boolean): Val {
    let left = this.unary(live);
    for (;;) {
      const token = this.tokens[this.index];
      if (!token || token.kind !== 'punct') {
        return left;
      }
      const precedence = BINARY_PRECEDENCE[token.text];
      if (precedence === undefined || precedence < minPrecedence) {
        return left;
      }
      this.index++;
      if (token.text === '&&' || token.text === '||') {
        const leftTrue = left.v !== 0;
        const skipRight = token.text === '&&' ? !leftTrue : leftTrue;
        const right = this.binary(precedence + 1, live && !skipRight);
        const result = token.text === '&&' ? leftTrue && right.v !== 0 : leftTrue || right.v !== 0;
        left = { v: result ? 1 : 0, u: false };
      } else {
        const right = this.binary(precedence + 1, live);
        left = this.apply(token, left, right, live);
      }
    }
  }

  private apply(operator: Token, a: Val, b: Val, live: boolean): Val {
    const unsigned = a.u || b.u;
    const x = a.v;
    const y = b.v;
    switch (operator.text) {
      case '+':
        return { v: (x + y) | 0, u: unsigned };
      case '-':
        return { v: (x - y) | 0, u: unsigned };
      case '*':
        return { v: Math.imul(x, y), u: unsigned };
      case '/':
      case '%': {
        if (y === 0) {
          if (!live) {
            return { v: 0, u: unsigned };
          }
          throw new CondFailure({ code: Codes.DivisionByZero, message: 'Division by zero in conditional expression', token: operator });
        }
        if (operator.text === '/') {
          return { v: unsigned ? Math.floor((x >>> 0) / (y >>> 0)) | 0 : Math.trunc(x / y) | 0, u: unsigned };
        }
        return { v: unsigned ? ((x >>> 0) % (y >>> 0)) | 0 : x % y | 0, u: unsigned };
      }
      case '<<':
        return { v: x << (y & 31), u: a.u };
      case '>>':
        return { v: a.u ? (x >>> (y & 31)) | 0 : x >> (y & 31), u: a.u };
      case '<':
        return { v: (unsigned ? x >>> 0 < y >>> 0 : x < y) ? 1 : 0, u: false };
      case '>':
        return { v: (unsigned ? x >>> 0 > y >>> 0 : x > y) ? 1 : 0, u: false };
      case '<=':
        return { v: (unsigned ? x >>> 0 <= y >>> 0 : x <= y) ? 1 : 0, u: false };
      case '>=':
        return { v: (unsigned ? x >>> 0 >= y >>> 0 : x >= y) ? 1 : 0, u: false };
      case '==':
        return { v: x === y ? 1 : 0, u: false };
      case '!=':
        return { v: x !== y ? 1 : 0, u: false };
      case '&':
        return { v: x & y, u: unsigned };
      case '|':
        return { v: x | y, u: unsigned };
      default:
        return { v: x ^ y, u: unsigned };
    }
  }

  private unary(live: boolean): Val {
    // Parentheses and prefix operators recurse: bound it so a hostile `#if` cannot overflow the stack.
    if (++this.depth > MAX_CONDITION_DEPTH) {
      throw new CondFailure({ code: Codes.InvalidCondition, message: 'Conditional expression is nested too deeply', token: this.tokens[this.index] ?? null });
    }
    const value = this.operand(live);
    this.depth--;
    return value;
  }

  private operand(live: boolean): Val {
    const token = this.tokens[this.index];
    if (!token) {
      throw new CondFailure({ code: Codes.InvalidCondition, message: 'Unexpected end of conditional expression', token: this.tokens[this.index - 1] ?? null });
    }
    if (token.kind === 'punct') {
      if (token.text === '+' || token.text === '-' || token.text === '!' || token.text === '~') {
        this.index++;
        const operand = this.unary(live);
        if (token.text === '+') {
          return operand;
        }
        if (token.text === '-') {
          return { v: -operand.v | 0, u: operand.u };
        }
        if (token.text === '!') {
          return { v: operand.v === 0 ? 1 : 0, u: false };
        }
        return { v: ~operand.v, u: operand.u };
      }
      if (token.text === '(') {
        this.index++;
        const inner = this.binary(1, live);
        const close = this.tokens[this.index];
        if (!close || !close.isPunct(')')) {
          throw new CondFailure({ code: Codes.InvalidCondition, message: "Expected ')' in conditional expression", token: close ?? token });
        }
        this.index++;
        return inner;
      }
    }
    if (token.kind === 'int') {
      this.index++;
      const raw = token.value;
      const bits = typeof raw === 'bigint' ? Number(BigInt.asIntN(32, raw)) : (raw ?? 0) | 0;
      return { v: bits, u: token.suffix.toLowerCase().includes('u') };
    }
    if (token.kind === 'identifier' || token.kind === 'keyword') {
      this.index++;
      this.hooks.onUnknownIdentifier(token);
      return { v: 0, u: false };
    }
    throw new CondFailure({ code: Codes.InvalidCondition, message: `Unexpected '${token.text || 'end of line'}' in conditional expression`, token });
  }
}

/** Evaluates an already macro-expanded `#if` expression. Errors yield value 0 plus the error. */
export function evaluateCondition(tokens: readonly Token[], hooks: CondHooks): CondResult {
  try {
    const result = new CondParser(tokens, hooks).evaluate();
    return { value: result.v, error: null };
  } catch (failure) {
    if (failure instanceof CondFailure) {
      return { value: 0, error: failure.detail };
    }
    throw failure;
  }
}
