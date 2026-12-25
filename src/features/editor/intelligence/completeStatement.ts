import { scan } from './csScan';
import { indentAt, type EnterEdit, type EnterInput } from './smartEnter';

const BLOCK_HEAD = /^(?:\}\s*)?(?:(?:else\s+)?if\b|else\b|for(?:each)?\b|while\b|switch\b|lock\b|fixed\b|catch\b|finally\b|try\b|do\b|unsafe$|await\s+foreach\b|(?:await\s+)?using\s*\()/;
const TYPE_HEAD = /^(?:(?:public|private|protected|internal|static|abstract|sealed|partial|readonly|ref|unsafe|file)\s+)*(?:class|struct|interface|enum|record|namespace)\b/;
const CONTINUES = /(?:[.,+\-*/%&|^?:=<]|=>)$/;

/**
 * Ctrl+Shift+Enter ("Complete Current Statement"): closes open brackets on the caret line, then either opens a body
 * (`if (x` → `if (x)⏎{⏎    |⏎}`) or terminates the statement with `;` and starts a new line.
 */
export function completeStatement({ text, offset, indent, eol, braceStyle = 'allman' }: EnterInput): EnterEdit | null {
  const ls = text.lastIndexOf('\n', offset - 1) + 1;
  let le = text.indexOf('\n', offset);
  if (le < 0) le = text.length;
  if (le > ls && text[le - 1] === '\r') le--;
  const s = scan(text, le);
  if (s.state !== 'code' && s.state !== 'line') return null;
  // Code part of the line (a trailing `// comment` stays where it is).
  const maskedLine = s.masked.slice(ls, le);
  const commentAt = maskedLine.trimEnd().length;
  const code = text.slice(ls, ls + commentAt);
  const rest = text.slice(ls + commentAt, le);
  const base = indentAt(text, ls);
  const newLine = (head: string, extra: string): EnterEdit => {
    const t = `${head}${rest}${eol}${extra}`;
    return { start: ls, end: le, text: t, caret: ls + t.length };
  };
  if (!code.trim()) return null;
  const closers: string[] = [];
  for (let i = s.stack.length - 1; i >= 0 && s.stack[i].ch !== '{'; i--) {
    if (s.stack[i].at >= ls) closers.push(s.stack[i].ch === '(' ? ')' : ']');
    else if (closers.length === 0) return newLine(code, base); // inside a wrapped argument list
  }
  let head = code.replace(/[ \t]+$/, '') + closers.join('');
  const top = [...s.stack].reverse().find((d) => d.ch === '{');
  const trimmed = head.trim();
  const masked = (s.masked.slice(ls, ls + commentAt).trimEnd() + closers.join('')).trim();
  if (/\{$/.test(masked)) return newLine(head, base + indent);
  if (/[;}]$/.test(masked) || /^(?:\[.*\]|#.*)$/.test(masked) || (top?.kind === 'initializer')) return newLine(head, base);
  if (/^case\b|^default\s*:/.test(masked) && /:$/.test(masked)) return newLine(head, base + indent);

  const inType = !top || top.kind === 'type' || top.kind === 'namespace';
  const method = inType && /\)\s*(?:where\b.*)?$/.test(masked) && !/(?:=|=>)/.test(masked) && /^[\w<>[\],.?]+(?:\s+[\w<>[\],.?]+)*\s*\(/.test(masked);
  const needsBody = BLOCK_HEAD.test(masked) || (TYPE_HEAD.test(masked) && !/;$/.test(masked)) || method;
  const isDoWhile = /^while\b/.test(masked) && /\}\s*$/.test(s.masked.slice(0, ls));
  if (needsBody && !isDoWhile) {
    // `if (x) Foo()` already has its statement on the same line.
    const inlineBody = /^(?:(?:else\s+)?if|for|foreach|while)\s*\(/.test(masked) && !endsWithHeaderParen(masked);
    if (!inlineBody) {
      const next = /^\s*\{/.exec(text.slice(le));
      if (next) {
        const braceAt = le + next[0].length - 1;
        const caretLine = `${eol}${base}${indent}`;
        const t = `${head}${rest}${text.slice(le, braceAt + 1)}${caretLine}`;
        return { start: ls, end: braceAt + 1, text: t, caret: ls + t.length };
      }
      const open = braceStyle === 'keep' ? `${head} {` : `${head}${rest}${eol}${base}{`;
      const inner = `${open}${braceStyle === 'keep' ? rest : ''}${eol}${base}${indent}`;
      const t = `${inner}${eol}${base}}`;
      return { start: ls, end: le, text: t, caret: ls + inner.length };
    }
  }
  if (CONTINUES.test(trimmed) && !/(?:\+\+|--|>)$/.test(trimmed)) return newLine(head, base + indent);
  head += ';';
  return newLine(head, base);
}

/** True when the line ends with the `)` of its control header (nothing follows the condition). */
function endsWithHeaderParen(masked: string): boolean {
  let depth = 0;
  for (let i = masked.indexOf('('); i >= 0 && i < masked.length; i++) {
    if (masked[i] === '(') depth++;
    else if (masked[i] === ')' && --depth === 0) return masked.slice(i + 1).trim() === '';
  }
  return true;
}
