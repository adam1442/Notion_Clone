/**
 * Tiny C# lexical pass shared by postfix templates and MVVM refactorings.
 * It only distinguishes code from comments / strings / chars (regular, verbatim `@""`, raw `"""`); interpolation holes are
 * treated as string content (documented limitation: a string literal nested inside an interpolation hole is not understood).
 */
export type LexState = 'code' | 'line' | 'block' | 'str' | 'verb' | 'chr' | 'raw';

export interface LexResult {
  /** Same length as `text.slice(from, end)`: comment and string *contents* replaced by spaces (newlines and quotes kept). Empty when `wantMask` is false. */
  masked: string;
  /** State at `end`. */
  state: LexState;
}

export function lex(text: string, end = text.length, wantMask = true, from = 0): LexResult {
  const n = Math.min(end, text.length);
  const codes = wantMask ? new Uint16Array(Math.max(0, n - from)) : null;
  let st: LexState = 'code';
  let rawQ = 0;
  const put = (i: number, blank: boolean): void => {
    if (!codes || i >= n || i < from) return;
    const ch = text.charCodeAt(i);
    codes[i - from] = blank && ch !== 10 && ch !== 13 ? 32 : ch;
  };
  for (let i = from; i < n; i++) {
    const c = text[i];
    const nx = text[i + 1];
    switch (st) {
      case 'code':
        if (c === '/' && nx === '/') { st = 'line'; put(i, true); put(i + 1, true); i++; }
        else if (c === '/' && nx === '*') { st = 'block'; put(i, true); put(i + 1, true); i++; }
        else if (c === '"') {
          put(i, false);
          if (text.startsWith('"""', i)) {
            let q = 0;
            while (text[i + q] === '"') q++;
            rawQ = q;
            for (let k = 1; k < q; k++) put(i + k, false);
            i += q - 1;
            st = 'raw';
          } else st = text[i - 1] === '@' || (text[i - 1] === '$' && text[i - 2] === '@') ? 'verb' : 'str';
        } else if (c === "'") { put(i, false); st = 'chr'; }
        else put(i, false);
        break;
      case 'line':
        if (c === '\n') { st = 'code'; put(i, false); } else put(i, true);
        break;
      case 'block':
        if (c === '*' && nx === '/') { put(i, true); put(i + 1, true); i++; st = 'code'; } else put(i, true);
        break;
      case 'str':
      case 'chr': {
        const q = st === 'str' ? '"' : "'";
        if (c === '\\') { put(i, true); put(i + 1, true); i++; }
        else if (c === q || c === '\n') { st = 'code'; put(i, false); }
        else put(i, true);
        break;
      }
      case 'verb':
        if (c === '"') {
          if (nx === '"') { put(i, true); put(i + 1, true); i++; } else { st = 'code'; put(i, false); }
        } else put(i, true);
        break;
      case 'raw':
        if (c === '"' && text.startsWith('"'.repeat(rawQ), i)) {
          for (let k = 0; k < rawQ; k++) put(i + k, false);
          i += rawQ - 1;
          st = 'code';
        } else put(i, true);
        break;
    }
  }
  let masked = '';
  if (codes) {
    const parts: string[] = [];
    for (let i = 0; i < codes.length; i += 8192) parts.push(String.fromCharCode(...codes.subarray(i, i + 8192)));
    masked = parts.join('');
  }
  return { masked, state: st };
}

/** True when `offset` is inside a comment, string or char literal. Huge files are scanned from the previous line start only. */
export function inNonCode(text: string, offset: number): boolean {
  const from = text.length > 600_000 ? text.lastIndexOf('\n', offset - 1) + 1 : 0;
  const s = lex(text, offset, false, from).state;
  return s !== 'code';
}
