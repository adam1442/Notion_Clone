// Semantic highlighting from the resolved model (never from name guessing).
import { walk } from '../ast';
import { availabilityStatus, isDeprecated } from '../catalog/availability';
import { builtinFunctions } from '../catalog/builtins';
import { builtinVariables } from '../catalog/variables';
import { KEYWORDS, keywordStatus } from '../keywords';
import type { SemanticModel } from '../semantic';
import type { GlslSymbol } from '../symbols';
import { occurrences, rawTokens } from './common';
import type { Occurrence, Range } from './common';

export const TOKEN_TYPES = [
  'type', 'struct', 'function', 'builtinFunction', 'parameter', 'variable', 'uniform', 'inputVar', 'outputVar', 'sharedVar', 'constant', 'field', 'macro',
  'keyword', 'controlKeyword', 'storageQualifier', 'layoutQualifier', 'layoutId', 'precisionQualifier', 'interpolationQualifier', 'swizzle', 'number', 'string',
  'comment', 'docComment', 'directive', 'extensionName', 'label', 'operator', 'builtinVariable',
] as const;
export const TOKEN_MODIFIERS = ['declaration', 'readonly', 'defaultLibrary', 'deprecated', 'modification', 'static', 'unused', 'inactive'] as const;

export type TokenType = (typeof TOKEN_TYPES)[number];
export type TokenModifier = (typeof TOKEN_MODIFIERS)[number];

export interface SemanticToken {
  start: number;
  length: number;
  line: number;
  column: number;
  type: TokenType;
  modifiers: TokenModifier[];
}

export interface SemanticTokens {
  tokens: SemanticToken[];
  /** LSP encoding: deltaLine, deltaColumn, length, type index, modifier bits. */
  data: Uint32Array;
}

const CONTROL = new Set(['if', 'else', 'for', 'while', 'do', 'switch', 'case', 'default', 'break', 'continue', 'return', 'discard', 'demote', 'ignoreIntersectionEXT', 'terminateRayEXT']);

function classifySymbol(symbol: GlslSymbol, occurrence: Occurrence): [TokenType, TokenModifier[]] {
  const modifiers: TokenModifier[] = [];
  if (occurrence.declaration) {
    modifiers.push('declaration');
    if (symbol.references.length === 0 && ['variable', 'constant', 'function', 'parameter'].includes(symbol.kind) && symbol.name !== 'main' && !symbol.externallyWritten) {
      modifiers.push('unused');
    }
  }
  if (occurrence.write) {
    modifiers.push('modification');
  }
  const q = symbol.qualifiers;
  switch (symbol.kind) {
    case 'function':
      return ['function', modifiers];
    case 'struct':
    case 'interfaceBlock':
      return ['struct', modifiers];
    case 'parameter':
      return ['parameter', q.includes('const') ? [...modifiers, 'readonly'] : modifiers];
    case 'constant':
      return ['constant', [...modifiers, 'readonly', 'static']];
    case 'structMember':
      return ['field', modifiers];
    case 'macro':
      return ['macro', modifiers];
    default:
      if (q.includes('uniform')) {
        return ['uniform', [...modifiers, 'readonly']];
      }
      if (q.includes('buffer')) {
        return ['uniform', q.includes('readonly') ? [...modifiers, 'readonly'] : modifiers];
      }
      if (q.includes('in') || q.includes('attribute')) {
        return ['inputVar', [...modifiers, 'readonly']];
      }
      if (q.includes('out') || q.includes('varying')) {
        return ['outputVar', modifiers];
      }
      if (q.includes('shared')) {
        return ['sharedVar', modifiers];
      }
      return [symbol.kind === 'blockMember' ? 'field' : 'variable', modifiers];
  }
}

export function semanticTokens(model: SemanticModel, range?: Range): SemanticTokens {
  const { analysis, text } = model;
  const target = analysis.target;
  const found: Array<{ start: number; end: number; type: TokenType; modifiers: TokenModifier[] }> = [];
  const add = (start: number, end: number, type: TokenType, modifiers: TokenModifier[] = []): void => {
    if (end > start && (!range || (end > range.start && start < range.end))) {
      found.push({ start, end, type, modifiers });
    }
  };

  const bySource = new Map<number, Occurrence>();
  for (const occurrence of occurrences(model)) {
    if (occurrence.fileId === 0) {
      const current = bySource.get(occurrence.start);
      if (!current || occurrence.symbol.kind === 'macro') {
        bySource.set(occurrence.start, occurrence);
      }
    }
  }
  const swizzles = new Set<number>();
  const fields = new Set<number>();
  const layoutIds = new Set<number>();
  walk(analysis.ast, (node) => {
    if (node.fileId !== 0) {
      return undefined;
    }
    if (node.kind === 'MemberExpression') {
      (model.semantic.expressions.get(node.id)?.swizzle ? swizzles : fields).add(node.property.range.start);
    } else if (node.kind === 'LayoutId') {
      layoutIds.add(node.range.start);
    }
    return undefined;
  });

  const comments = (from: number, to: number): void => {
    for (const match of text.slice(from, to).matchAll(/\/\/[^\n\r]*|\/\*[\s\S]*?(\*\/|$)/g)) {
      const start = from + (match.index ?? 0);
      add(start, start + match[0].length, /^(\/\/\/|\/\*\*)/.test(match[0]) ? 'docComment' : 'comment');
    }
  };

  const word = (start: number, value: string, previous: string, next: string): void => {
    const end = start + value.length;
    if (swizzles.has(start)) {
      return add(start, end, 'swizzle');
    }
    if (layoutIds.has(start)) {
      return add(start, end, 'layoutId');
    }
    const occurrence = bySource.get(start);
    if (occurrence && occurrence.end === end) {
      return add(start, end, ...classifySymbol(occurrence.symbol, occurrence));
    }
    if (fields.has(start)) {
      return add(start, end, value === 'length' && next === '(' ? 'builtinFunction' : 'field');
    }
    const keyword = KEYWORDS.get(value);
    if (keyword && keywordStatus(value, target) === 'keyword') {
      if (keyword.category === 'type') {
        return add(start, end, 'type', ['defaultLibrary']);
      }
      if (CONTROL.has(value)) {
        return add(start, end, 'controlKeyword');
      }
      const map: Record<string, TokenType> = { storage: 'storageQualifier', 'precision-qualifier': 'precisionQualifier', interpolation: 'interpolationQualifier', auxiliary: 'storageQualifier', memory: 'storageQualifier', layout: 'layoutQualifier' };
      return add(start, end, map[keyword.category] ?? 'keyword');
    }
    const overloads = builtinFunctions().get(value);
    if (overloads && next === '(' && previous !== '.') {
      const usable = overloads.find((o) => availabilityStatus(o.availability, target) === 'ok') ?? overloads[0];
      return add(start, end, 'builtinFunction', isDeprecated(usable.availability, target) ? ['defaultLibrary', 'deprecated'] : ['defaultLibrary']);
    }
    const variables = builtinVariables().get(value);
    if (variables) {
      const variable = variables.find((v) => availabilityStatus(v.availability, target) === 'ok') ?? variables[0];
      const modifiers: TokenModifier[] = ['defaultLibrary'];
      if (variable.qualifier === 'in' || variable.qualifier === 'const' || variable.qualifier === 'uniform') {
        modifiers.push('readonly');
      }
      if (isDeprecated(variable.availability, target)) {
        modifiers.push('deprecated');
      }
      return add(start, end, 'builtinVariable', modifiers);
    }
    if (analysis.pre.macros.has(value)) {
      add(start, end, 'macro');
    }
  };

  const inactive = analysis.pre.inactiveRanges.filter((r) => r.fileId === 0);
  const isInactive = (offset: number): boolean => inactive.some((r) => offset >= r.start && offset < r.end);
  let cursor = 0;
  const tokens = rawTokens(model);
  tokens.forEach((token, i) => {
    comments(cursor, token.start);
    cursor = token.end;
    if (token.kind === 'directive') {
      const head = /^#\s*\w*/.exec(token.text)![0];
      add(token.start, token.start + head.length, 'directive');
      if (isInactive(token.start)) {
        return;
      }
      const rest = token.text.slice(head.length);
      for (const match of rest.matchAll(/\/\/.*$|\/\*[\s\S]*?\*\/|"[^"]*"|<[\w./-]+>|\d[\w.]*|[A-Za-z_]\w*/g)) {
        const start = token.start + head.length + (match.index ?? 0);
        const value = match[0];
        if (value.startsWith('/')) {
          add(start, start + value.length, 'comment');
        } else if (value.startsWith('"') || value.startsWith('<')) {
          add(start, start + value.length, 'string');
        } else if (/^\d/.test(value)) {
          add(start, start + value.length, 'number');
        } else if (value.startsWith('GL_') && /extension/.test(head)) {
          add(start, start + value.length, 'extensionName');
        } else if (/define|ifdef|ifndef|undef/.test(head) && analysis.pre.macroDefinitions.some((m) => m.name === value)) {
          add(start, start + value.length, 'macro', analysis.pre.macroDefinitions.some((m) => m.nameRange.start === start) ? ['declaration'] : []);
        } else if (/extension|version/.test(head) || value === 'defined') {
          add(start, start + value.length, 'keyword');
        } else {
          word(start, value, '', rest[(match.index ?? 0) + value.length] ?? '');
        }
      }
      return;
    }
    if (isInactive(token.start)) {
      add(token.start, token.end, 'comment', ['inactive']);
    } else if (token.kind === 'string') {
      add(token.start, token.end, 'string');
    } else if (/^\.?\d/.test(token.text)) {
      add(token.start, token.end, 'number');
    } else if (/^[A-Za-z_]/.test(token.text)) {
      word(token.start, token.text, tokens[i - 1]?.text ?? '', tokens[i + 1]?.text ?? '');
    } else if (/^[-+*/%=<>!&|^~?:]+$/.test(token.text)) {
      add(token.start, token.end, 'operator');
    }
  });
  comments(cursor, text.length);

  // Multi-line tokens (block comments) are split: the encoding is per line.
  const source = analysis.source;
  const out: SemanticToken[] = [];
  for (const token of found.sort((a, b) => a.start - b.start)) {
    let start = token.start;
    for (const part of text.slice(token.start, token.end).split('\n')) {
      const length = part.replace(/\r$/, '').length;
      if (length > 0) {
        const position = source.positionAt(start);
        out.push({ start, length, line: position.line, column: position.column, type: token.type, modifiers: token.modifiers });
      }
      start += part.length + 1;
    }
  }
  const data = new Uint32Array(out.length * 5);
  let line = 0;
  let column = 0;
  out.forEach((token, i) => {
    data[i * 5] = token.line - line;
    data[i * 5 + 1] = token.line === line ? token.column - column : token.column;
    data[i * 5 + 2] = token.length;
    data[i * 5 + 3] = TOKEN_TYPES.indexOf(token.type);
    data[i * 5 + 4] = token.modifiers.reduce((bits, m) => bits | (1 << TOKEN_MODIFIERS.indexOf(m)), 0);
    line = token.line;
    column = token.column;
  });
  return { tokens: out, data };
}
