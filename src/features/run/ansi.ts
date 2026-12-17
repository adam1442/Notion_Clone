/** ANSI SGR parser (pure): colours (16/256/truecolor), bold, dim, italic, underline, inverse. Other escape sequences are stripped. */
export interface AnsiStyle {
  /** 0–15 palette index or `#rrggbb`. */
  fg?: number | string;
  bg?: number | string;
  bold?: boolean;
  dim?: boolean;
  italic?: boolean;
  underline?: boolean;
  inverse?: boolean;
}

export interface AnsiSpan extends AnsiStyle {
  text: string;
}

const ESC = '\u001b';
// CSI sequences (incl. non-SGR), OSC (BEL or ST terminated), other 2-char escapes.
const ESCAPES = /\u001b(?:\[([0-9;:?]*)([@-~])|\]([^\u0007\u001b]*)(?:\u0007|\u001b\\)|[@-Z\\-_])/g;

const xterm256 = (n: number): number | string => {
  if (n < 16) return n;
  if (n >= 232) {
    const v = 8 + (n - 232) * 10;
    return `#${[v, v, v].map((x) => x.toString(16).padStart(2, '0')).join('')}`;
  }
  const c = n - 16;
  const lv = (x: number): number => (x === 0 ? 0 : 55 + x * 40);
  return `#${[lv(Math.floor(c / 36)), lv(Math.floor((c % 36) / 6)), lv(c % 6)].map((x) => x.toString(16).padStart(2, '0')).join('')}`;
};

export function applySgr(style: AnsiStyle, params: string): AnsiStyle {
  const s: AnsiStyle = { ...style };
  const p = params === '' ? [0] : params.split(/[;:]/).map((x) => (x === '' ? 0 : Number(x)));
  for (let i = 0; i < p.length; i++) {
    const c = p[i];
    if (c === 0) {
      delete s.fg; delete s.bg; delete s.bold; delete s.dim; delete s.italic; delete s.underline; delete s.inverse;
    } else if (c === 1) s.bold = true;
    else if (c === 2) s.dim = true;
    else if (c === 3) s.italic = true;
    else if (c === 4) s.underline = true;
    else if (c === 7) s.inverse = true;
    else if (c === 22) { delete s.bold; delete s.dim; }
    else if (c === 23) delete s.italic;
    else if (c === 24) delete s.underline;
    else if (c === 27) delete s.inverse;
    else if (c >= 30 && c <= 37) s.fg = c - 30;
    else if (c >= 90 && c <= 97) s.fg = c - 90 + 8;
    else if (c >= 40 && c <= 47) s.bg = c - 40;
    else if (c >= 100 && c <= 107) s.bg = c - 100 + 8;
    else if (c === 39) delete s.fg;
    else if (c === 49) delete s.bg;
    else if ((c === 38 || c === 48) && (p[i + 1] === 5 || p[i + 1] === 2)) {
      let val: number | string | undefined;
      if (p[i + 1] === 5) {
        val = xterm256(p[i + 2] ?? 0);
        i += 2;
      } else {
        const [r, g, b] = [p[i + 2] ?? 0, p[i + 3] ?? 0, p[i + 4] ?? 0].map((x) => Math.max(0, Math.min(255, x)));
        val = `#${[r, g, b].map((x) => x.toString(16).padStart(2, '0')).join('')}`;
        i += 4;
      }
      if (c === 38) s.fg = val;
      else s.bg = val;
    }
  }
  return s;
}

export const hasAnsi = (line: string): boolean => line.includes(ESC);

/** Strips every escape sequence. */
export const stripAnsi = (line: string): string => (line.includes(ESC) ? line.replace(ESCAPES, '') : line);

/** Parses one line. Style state does not carry across lines (apps reset at end of line); pass `base` to override. */
export function parseAnsi(line: string, base: AnsiStyle = {}): AnsiSpan[] {
  if (!line.includes(ESC)) return [{ ...base, text: line }];
  const spans: AnsiSpan[] = [];
  let style = base;
  let last = 0;
  ESCAPES.lastIndex = 0;
  let m: RegExpExecArray | null;
  const push = (text: string): void => {
    if (text) spans.push({ ...style, text });
  };
  while ((m = ESCAPES.exec(line))) {
    push(line.slice(last, m.index));
    if (m[2] === 'm') style = applySgr(style, m[1] ?? '');
    last = m.index + m[0].length;
  }
  push(line.slice(last));
  return spans.length ? spans : [{ text: '' }];
}
