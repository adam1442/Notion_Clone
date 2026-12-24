// Formatter. It only ever rewrites the white space between tokens, so the token sequence cannot change; the result is
// expressed as edits, which gives range and on-type formatting for free.
import { lex } from '../lexer';
import type { Token } from '../tokens';
import { applyEdits } from './common';
import type { Range, TextEdit } from './common';

export interface FormatOptions {
  indentSize: number;
  useTabs: boolean;
  braceStyle: 'allman' | 'kr' | 'stroustrup';
  maxBlankLines: number;
  /** 0 = never wrap. */
  wrapWidth: number;
  alignConsecutiveAssignments: boolean;
  spacesInLayoutParens: boolean;
  spaceAfterKeyword: boolean;
  spacesAroundOperators: boolean;
  indentDirectives: boolean;
  insertFinalNewline: boolean;
}

export const DEFAULT_FORMAT: FormatOptions = {
  indentSize: 4,
  useTabs: false,
  braceStyle: 'allman',
  maxBlankLines: 1,
  wrapWidth: 0,
  alignConsecutiveAssignments: false,
  spacesInLayoutParens: false,
  spaceAfterKeyword: true,
  spacesAroundOperators: true,
  indentDirectives: false,
  insertFinalNewline: true,
};

/** Maps the keys of an `.editorconfig` section onto formatter options. */
export function optionsFromEditorConfig(values: Readonly<Record<string, string>>): Partial<FormatOptions> {
  const out: Partial<FormatOptions> = {};
  if (values.indent_style) {
    out.useTabs = values.indent_style === 'tab';
  }
  const size = Number(values.indent_size ?? values.tab_width);
  if (size > 0) {
    out.indentSize = size;
  }
  if (values.insert_final_newline) {
    out.insertFinalNewline = values.insert_final_newline === 'true';
  }
  const width = Number(values.max_line_length);
  if (width > 0) {
    out.wrapWidth = width;
  }
  return out;
}

const WORD = /^[A-Za-z0-9_.]/;
const BINARY = new Set(['=', '+=', '-=', '*=', '/=', '%=', '<<=', '>>=', '&=', '^=', '|=', '==', '!=', '<', '>', '<=', '>=', '&&', '||', '^^', '+', '-', '*', '/', '%', '&', '|', '^', '<<', '>>', '?', ':']);
const CONTROL = new Set(['if', 'for', 'while', 'switch']);

interface Brace {
  /** `{ 1, 2 }` of an initializer: kept inline. */
  inline: boolean;
  isSwitch: boolean;
  inCase: boolean;
}

function isUnary(previous: Token | undefined): boolean {
  if (!previous) {
    return true;
  }
  return previous.text === 'return' || previous.text === 'case' || previous.text === '(' || previous.text === '[' || previous.text === '{' || previous.text === ',' || previous.text === ';' || previous.text === '}' || BINARY.has(previous.text);
}

/** Deeper nesting keeps this indentation: otherwise the output (and memory) grows with the square of the depth. */
const MAX_INDENT_DEPTH = 64;
const clampDepth = (depth: number): number => Math.min(MAX_INDENT_DEPTH, Math.max(0, depth));

export function formatEdits(text: string, partial: Partial<FormatOptions> = {}): TextEdit[] {
  const options = { ...DEFAULT_FORMAT, ...partial };
  const tokens = lex(text).tokens.filter((t) => t.kind !== 'eof');
  // An unterminated comment swallows the rest of the file: leave it alone.
  if (/\/\*(?![\s\S]*?\*\/)/.test(text.replace(/\/\/.*|\/\*[\s\S]*?\*\//g, ''))) {
    return [];
  }
  const newline = text.includes('\r\n') ? '\r\n' : '\n';
  const unit = options.useTabs ? '\t' : ' '.repeat(options.indentSize);
  const edits: TextEdit[] = [];
  const braces: Brace[] = [];
  const parens: string[] = [];
  let previousEnd = 0;
  let previous: Token | undefined;
  let lastClosed: { brace?: Brace; paren?: string } = {};
  let column = 0;
  let ternary = 0;
  /** The previous token was a prefix operator. */
  let previousUnary = false;

  for (let i = 0; i <= tokens.length; i++) {
    const token: Token | undefined = tokens[i];
    const end = token ? token.start : text.length;
    const gap = text.slice(previousEnd, end);
    const comments = [...gap.matchAll(/\/\/[^\n\r]*|\/\*[\s\S]*?(\*\/|$)/g)];
    const value = token?.text ?? '';
    const directive = token?.kind === 'directive';
    const inParens = parens.length > 0;
    const top = braces[braces.length - 1];
    let closing: Brace | undefined;
    if (value === '}') {
      closing = top;
    }

    // --- should the token start a new line? ----------------------------------------------------------------------
    const originalNewlines = (comments.length ? gap.slice((comments[comments.length - 1].index ?? 0) + comments[comments.length - 1][0].length) : gap).split('\n').length - 1;
    let breaks = originalNewlines > 0;
    const braceInline = value === '{' && (previous?.text === '=' || (top?.inline ?? false));
    if (previous && token) {
      if (directive || previous.kind === 'directive') {
        breaks = true;
      } else if (braceInline) {
        breaks = false;
      } else if (value === '{') {
        // Stroustrup puts the brace of a function body on its own line.
        const functionBody = options.braceStyle === 'stroustrup' && braces.length === 0 && previous.text === ')' && lastClosed.paren !== 'layout';
        breaks = options.braceStyle === 'allman' || functionBody || previous.text === '{' || previous.text === ';' || previous.text === '}';
      } else if (previous.text === '{' && !top?.inline) {
        breaks = !(value === '}' && !gap.includes('\n'));
      } else if (value === '}' && !closing?.inline) {
        breaks = previous.text !== '{' || breaks;
      } else if (previous.text === ';' && !inParens) {
        breaks = true;
      } else if (previous.text === '}' && !lastClosed.brace?.inline) {
        if (value === 'else') {
          breaks = options.braceStyle !== 'kr';
        } else if (value === ';' || value === ',' || value === ')') {
          breaks = false;
        } else if (value !== 'while' && !WORD.test(value)) {
          breaks = true;
        } else if (value !== 'while') {
          // `} instance;` stays on the line; anything else starts a new one.
          breaks = tokens[i + 1]?.text !== ';' && tokens[i + 1]?.text !== '[' ? true : breaks;
        }
      }
      if (value === ';' || value === ',') {
        breaks = false;
      }
    }

    // --- indentation ---------------------------------------------------------------------------------------------
    let depth = braces.filter((b) => !b.inline).length;
    for (const brace of braces) {
      if (brace.isSwitch && brace.inCase) {
        depth++;
      }
    }
    if (value === '}' && closing && !closing.inline) {
      depth -= closing.isSwitch && closing.inCase ? 2 : 1;
    }
    if ((value === 'case' || value === 'default') && top?.isSwitch && top.inCase) {
      depth--;
    }
    const statementBoundary = !previous || previous.kind === 'directive' || [';', '{', '}'].includes(previous.text) || (previous.text === ':' && ternary === 0) || (previous.text === ')' && lastClosed.paren === 'layout') || previous.text === ']';
    const initializer = top?.inline ?? false;
    if (token && !directive && (inParens || initializer || (!statementBoundary && value !== '{' && value !== '}' && value !== 'else'))) {
      depth += value === ')' && parens.length === 1 ? 0 : 1;
    }
    let indent = unit.repeat(clampDepth(depth));
    if (directive && !options.indentDirectives) {
      indent = '';
    }

    // --- spacing on the same line --------------------------------------------------------------------------------
    let space = ' ';
    const unary = (value === '-' || value === '+' || value === '!' || value === '~' || value === '++' || value === '--') && isUnary(previous);
    if (!previous || !token) {
      space = '';
    } else {
      const p = previous.text;
      const layoutParen = (p === '(' && parens[parens.length - 1] === 'layout') || (value === ')' && parens[parens.length - 1] === 'layout');
      if ([';', ',', ')', ']', '.'].includes(value) || ['(', '[', '.'].includes(p)) {
        space = layoutParen && options.spacesInLayoutParens ? ' ' : '';
      } else if (value === '[') {
        // `[[unroll]]` attributes keep their distance from what precedes them.
        space = tokens[i + 1]?.text === '[' && /[)};{]$/.test(p) ? ' ' : '';
      } else if (value === '(') {
        const keyword = CONTROL.has(p);
        space = keyword ? (options.spaceAfterKeyword ? ' ' : '') : /^[A-Za-z_\])]/.test(p) && p !== 'return' ? '' : ' ';
      } else if (value === '++' || value === '--') {
        space = /^[A-Za-z0-9_\])]/.test(p) && p !== 'return' ? '' : ' ';
      } else if (previousUnary) {
        space = '';
      } else if (value === ':' && ternary === 0) {
        space = '';
      } else if ((BINARY.has(value) && !unary) || BINARY.has(p)) {
        space = options.spacesAroundOperators || value === '?' || value === ':' ? ' ' : /^[,;]$/.test(p) ? ' ' : '';
      } else if (value === '{' && p === '(') {
        space = '';
      }
      // Never let two tokens merge into one.
      if (space === '' && ((WORD.test(value) && /[A-Za-z0-9_]$/.test(p) && value !== '.' && !value.startsWith('.')) || (/[-+&|<>=!*/^%]$/.test(p) && /^[-+&|<>=*/]/.test(value)))) {
        space = ' ';
      }
    }

    // --- assemble the gap -----------------------------------------------------------------------------------------
    let replacement: string;
    if (comments.length > 0) {
      replacement = '';
      let cursor = 0;
      let lineComment = false;
      comments.forEach((comment, k) => {
        const between = gap.slice(cursor, comment.index);
        const lines = between.split('\n').length - 1;
        if (lines === 0) {
          replacement += previous || k > 0 ? ' ' : '';
        } else {
          replacement += newline.repeat(Math.min(lines, options.maxBlankLines + 1)) + unit.repeat(clampDepth(value === '}' ? depth + 1 : depth));
        }
        replacement += comment[0];
        cursor = (comment.index ?? 0) + comment[0].length;
        lineComment = comment[0].startsWith('//');
      });
      if (token) {
        const after = gap.slice(cursor);
        if (originalNewlines > 0 || lineComment || breaks) {
          replacement += newline.repeat(Math.max(1, Math.min(after.split('\n').length - 1, options.maxBlankLines + 1))) + indent;
        } else {
          replacement += after.length > 0 || WORD.test(value) ? ' ' : '';
        }
      } else {
        replacement += options.insertFinalNewline ? newline : '';
      }
    } else if (!token) {
      replacement = previous && options.insertFinalNewline ? newline : '';
    } else if (!previous) {
      replacement = indent;
    } else {
      const wrap = options.wrapWidth > 0 && !breaks && previous.text === ',' && inParens && column + 1 + wrappedWidth(tokens, i) > options.wrapWidth;
      if (breaks || wrap) {
        const blank = value === '}' || previous.text === '{' ? 0 : Math.min(Math.max(0, originalNewlines - 1), options.maxBlankLines);
        replacement = newline.repeat(1 + blank) + indent;
      } else {
        replacement = space;
      }
    }
    if (replacement !== gap) {
      edits.push({ start: previousEnd, end, text: replacement });
    }
    const lastBreak = replacement.lastIndexOf('\n');
    column = lastBreak >= 0 ? replacement.length - lastBreak - 1 : column + replacement.length;
    if (!token) {
      break;
    }
    column += value.length;

    // --- state ----------------------------------------------------------------------------------------------------
    if (value === '{') {
      braces.push({ inline: braceInline, isSwitch: previous?.text === ')' && lastClosed.paren === 'switch', inCase: false });
    } else if (value === '}') {
      lastClosed = { brace: braces.pop() };
    } else if (value === '(') {
      parens.push(previous?.text ?? '');
    } else if (value === ')') {
      lastClosed = { paren: parens.pop() };
    } else if (value === '?') {
      ternary++;
    } else if (value === ':') {
      if (ternary > 0) {
        ternary--;
      }
    } else if ((value === 'case' || value === 'default') && top?.isSwitch) {
      top.inCase = true;
    }
    previousUnary = unary && value !== '++' && value !== '--' ? true : (value === '++' || value === '--') && !/^[A-Za-z0-9_\])]/.test(previous?.text ?? '');
    previous = token;
    previousEnd = token.end;
  }
  return options.alignConsecutiveAssignments ? align(text, edits) : edits;
}

/** Width of the argument starting at `index`, up to the next comma or closing parenthesis. */
function wrappedWidth(tokens: readonly Token[], index: number): number {
  let width = 0;
  for (let i = index, depth = 0; i < tokens.length; i++) {
    const value = tokens[i].text;
    if (value === '(') {
      depth++;
    } else if (value === ')' || (value === ',' && depth === 0)) {
      if (depth === 0) {
        return width + 1;
      }
      depth--;
    }
    width += value.length + 1;
  }
  return width;
}

/** Pads `=` of consecutive single-line assignments to one column; returns one whole-document edit. */
function align(text: string, edits: TextEdit[]): TextEdit[] {
  const lines = applyEdits(text, edits).split('\n');
  const pattern = /^(\s*[^=;]*[^=;+\-*/<>!&|^% ])\s+=(?!=)(.*;\s*(\/\/.*)?\r?)$/;
  for (let i = 0; i < lines.length; ) {
    let j = i;
    while (j < lines.length && pattern.test(lines[j]) && !/^\s*for\b/.test(lines[j])) {
      j++;
    }
    if (j - i > 1) {
      const matches = lines.slice(i, j).map((line) => pattern.exec(line)!);
      const width = Math.max(...matches.map((m) => m[1].length));
      matches.forEach((m, k) => (lines[i + k] = `${m[1].padEnd(width)} =${m[2]}`));
    }
    i = Math.max(j, i + 1);
  }
  const result = lines.join('\n');
  return result === text ? [] : [{ start: 0, end: text.length, text: result }];
}

export function format(text: string, options: Partial<FormatOptions> = {}): string {
  return applyEdits(text, formatEdits(text, options));
}

export function formatRange(text: string, range: Range, options: Partial<FormatOptions> = {}): TextEdit[] {
  const from = text.lastIndexOf('\n', range.start - 1) + 1;
  const newline = text.indexOf('\n', range.end);
  const to = newline < 0 ? text.length : newline;
  return formatEdits(text, { ...options, alignConsecutiveAssignments: false }).filter((e) => e.end >= from && e.start <= to && e.end <= to + 1);
}

/** After typing `}`, `;` or Enter: formats the block just closed or the finished line. */
export function formatOnType(text: string, offset: number, character: string, options: Partial<FormatOptions> = {}): TextEdit[] {
  let start = offset - 1;
  if (character === '}') {
    let depth = 0;
    for (; start >= 0; start--) {
      if (text[start] === '}') {
        depth++;
      } else if (text[start] === '{' && --depth === 0) {
        break;
      }
    }
    start = Math.max(0, start);
  } else if (character === '\n') {
    start = text.lastIndexOf('\n', offset - 2) + 1;
  }
  const end = character === '\n' ? Math.max(0, offset - 1) : offset;
  // The caret's own (still empty) line is left alone.
  return formatRange(text, { start: Math.max(0, start), end }, options).filter((e) => e.end <= end && !(e.start === text.length && e.end === text.length));
}
