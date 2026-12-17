import { Emitter } from '@/core/events';

type Value = string | number | boolean | undefined;

type Node =
  | { t: 'key'; name: string }
  | { t: 'lit'; v: string | number | boolean }
  | { t: 'not'; e: Node }
  | { t: 'and' | 'or'; l: Node; r: Node }
  | { t: 'eq'; l: Node; r: Node; neg: boolean };

const TOKEN = /\s*(&&|\|\||==|!=|!|\(|\)|'[^']*'|"[^"]*"|[A-Za-z0-9_.:\-]+)/y;

function tokenize(expr: string): string[] {
  const out: string[] = [];
  TOKEN.lastIndex = 0;
  let m: RegExpExecArray | null;
  while (TOKEN.lastIndex < expr.length && (m = TOKEN.exec(expr))) out.push(m[1]);
  return out;
}

function parse(expr: string): Node {
  const toks = tokenize(expr);
  let i = 0;
  const peek = (): string | undefined => toks[i];
  const primary = (): Node => {
    const t = toks[i++];
    if (t === undefined) throw new Error(`Unexpected end of expression: ${expr}`);
    if (t === '(') {
      const e = or();
      if (toks[i++] !== ')') throw new Error(`Missing ) in: ${expr}`);
      return e;
    }
    if (t === 'true') return { t: 'lit', v: true };
    if (t === 'false') return { t: 'lit', v: false };
    if (t.startsWith("'") || t.startsWith('"')) return { t: 'lit', v: t.slice(1, -1) };
    if (/^\d+$/.test(t)) return { t: 'lit', v: Number(t) };
    return { t: 'key', name: t };
  };
  const cmp = (): Node => {
    const l = primary();
    const op = peek();
    if (op === '==' || op === '!=') {
      i++;
      const rt = toks[i];
      const r = primary();
      // `a == .cs`: a bare word on the right side is a string literal.
      return { t: 'eq', l, r: r.t === 'key' && rt !== undefined ? { t: 'lit', v: rt } : r, neg: op === '!=' };
    }
    return l;
  };
  const unary = (): Node => {
    if (peek() === '!') {
      i++;
      return { t: 'not', e: unary() };
    }
    return cmp();
  };
  const and = (): Node => {
    let l = unary();
    while (peek() === '&&') {
      i++;
      l = { t: 'and', l, r: unary() };
    }
    return l;
  };
  const or = (): Node => {
    let l = and();
    while (peek() === '||') {
      i++;
      l = { t: 'or', l, r: and() };
    }
    return l;
  };
  const ast = or();
  if (i < toks.length) throw new Error(`Unexpected token "${toks[i]}" in: ${expr}`);
  return ast;
}

export class ContextKeyService {
  private readonly values = new Map<string, Value>();
  private readonly cache = new Map<string, Node>();
  private readonly changed = new Emitter<string>();
  readonly onDidChange = this.changed.event;

  set(key: string, value: Value): void {
    if (this.values.get(key) === value) return;
    this.values.set(key, value);
    this.changed.fire(key);
  }

  get(key: string): Value {
    return this.values.get(key);
  }

  /** Empty / undefined expression is always true. Malformed expressions evaluate to false. */
  evaluate(expr: string | undefined): boolean {
    if (!expr || !expr.trim()) return true;
    let ast = this.cache.get(expr);
    if (!ast) {
      try {
        ast = parse(expr);
      } catch {
        return false;
      }
      this.cache.set(expr, ast);
    }
    return !!this.eval(ast);
  }

  private eval(n: Node): Value {
    switch (n.t) {
      case 'key':
        return this.values.get(n.name);
      case 'lit':
        return n.v;
      case 'not':
        return !this.eval(n.e);
      case 'and':
        return this.eval(n.l) && this.eval(n.r);
      case 'or':
        return this.eval(n.l) || this.eval(n.r);
      case 'eq': {
        const same = String(this.eval(n.l)) === String(this.eval(n.r));
        return n.neg ? !same : same;
      }
    }
  }
}

export const contextKeys = new ContextKeyService();
