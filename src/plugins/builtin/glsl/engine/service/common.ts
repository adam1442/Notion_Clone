// Shared helpers of the language service: raw tokens, caret context, symbol lookup and text edits.
import { walk } from '../ast';
import type { Node } from '../ast';
import { lex } from '../lexer';
import type { SemanticModel } from '../semantic';
import type { GlslSymbol } from '../symbols';
import type { Token } from '../tokens';
import { typeName } from '../types/model';
import type { GType } from '../types/model';

export interface TextEdit {
  start: number;
  end: number;
  text: string;
}

export interface Range {
  start: number;
  end: number;
}

const rawCache = new WeakMap<SemanticModel, Token[]>();

/** Unexpanded tokens of the document itself (directive lines are single tokens), without `eof`. */
export function rawTokens(model: SemanticModel): Token[] {
  let tokens = rawCache.get(model);
  if (!tokens) {
    tokens = lex(model.text).tokens.filter((token) => token.kind !== 'eof');
    rawCache.set(model, tokens);
  }
  return tokens;
}

/** Index of the last token that starts before `offset` (-1 when none). */
export function tokenIndexBefore(tokens: readonly Token[], offset: number): number {
  let low = 0;
  let high = tokens.length - 1;
  let found = -1;
  while (low <= high) {
    const mid = (low + high) >> 1;
    if (tokens[mid].start < offset) {
      found = mid;
      low = mid + 1;
    } else {
      high = mid - 1;
    }
  }
  return found;
}

export const isWord = (token: Token | undefined): boolean => !!token && /^[A-Za-z_]/.test(token.text);

/** The comment (from trivia) that contains `offset`, if any. */
export function commentAt(model: SemanticModel, offset: number): { text: string; start: number } | null {
  const pattern = /\/\/[^\n]*|\/\*[\s\S]*?(\*\/|$)/g;
  const tokens = rawTokens(model);
  // Look at the gap that contains the offset, and inside directive lines.
  const index = tokenIndexBefore(tokens, offset + 1);
  const candidates: Array<{ text: string; start: number }> = [];
  const current = tokens[index];
  if (current?.kind === 'directive' && offset <= current.end) {
    candidates.push({ text: current.text, start: current.start });
  }
  const gapStart = current ? current.end : 0;
  const next = tokens[index + 1];
  candidates.push({ text: model.text.slice(gapStart, next ? next.start : model.text.length), start: gapStart });
  for (const candidate of candidates) {
    for (const match of candidate.text.matchAll(pattern)) {
      const start = candidate.start + (match.index ?? 0);
      const end = start + match[0].length;
      const closedBlock = match[0].startsWith('/*') && match[0].endsWith('*/');
      if (offset > start && (closedBlock ? offset < end : offset <= end)) {
        return { text: match[0], start };
      }
    }
  }
  return null;
}

/** `///` or `/** … *\/` comment block immediately above a declaration, without the markers. */
export function docCommentBefore(text: string, declarationStart: number): string {
  const lineStart = text.lastIndexOf('\n', declarationStart - 1) + 1;
  const above = text.slice(0, lineStart).replace(/\s+$/, '');
  const block = /\/\*\*((?:(?!\*\/)[\s\S])*)\*\/$/.exec(above);
  if (block) {
    return block[1]
      .split('\n')
      .map((line) => line.replace(/^\s*\* ?/, ''))
      .join('\n')
      .trim();
  }
  const lines = above.split('\n');
  const collected: string[] = [];
  for (let i = lines.length - 1; i >= 0 && /^\s*\/\//.test(lines[i]); i--) {
    collected.unshift(lines[i].replace(/^\s*\/\/+ ?/, ''));
  }
  return collected.join('\n').trim();
}

/** Deepest node chain (outermost first) containing `offset` in the document. */
export function nodePath(model: SemanticModel, offset: number): Node[] {
  const path: Node[] = [];
  walk(model.analysis.ast, (node) => {
    if (node.kind !== 'TranslationUnit' && (node.fileId !== 0 || offset < node.range.start || offset > node.range.end)) {
      return false;
    }
    path.push(node);
    return undefined;
  });
  return path;
}

const typeSymbols = new WeakMap<SemanticModel, Map<number, GlslSymbol>>();

/** The struct / block symbol whose type is `type`. */
export function typeSymbol(model: SemanticModel, type: GType): GlslSymbol | null {
  if (type.kind !== 'struct') {
    return null;
  }
  let map = typeSymbols.get(model);
  if (!map) {
    map = new Map();
    for (const symbol of model.analysis.bind.symbols) {
      const own = symbol.kind === 'struct' || symbol.kind === 'interfaceBlock' ? model.semantic.symbolTypes.get(symbol.id) : undefined;
      if (own?.kind === 'struct') {
        map.set(own.id, symbol);
      }
    }
    typeSymbols.set(model, map);
  }
  return map.get(type.id) ?? null;
}

export interface Occurrence {
  fileId: number;
  start: number;
  end: number;
  symbol: GlslSymbol;
  declaration: boolean;
  write: boolean;
}

const occurrenceCache = new WeakMap<SemanticModel, Occurrence[]>();

/** Every declaration and use, including struct member accesses (which need types to resolve). */
export function occurrences(model: SemanticModel): Occurrence[] {
  let list = occurrenceCache.get(model);
  if (list) {
    return list;
  }
  list = model.analysis.bind.index.map((entry) => ({
    fileId: entry.fileId,
    start: entry.start,
    end: entry.end,
    symbol: entry.symbol,
    declaration: entry.isDeclaration,
    write: entry.reference ? entry.reference.access === 'write' || entry.reference.access === 'readwrite' : false,
  }));
  const members = list;
  walk(model.analysis.ast, (node) => {
    if (node.kind !== 'MemberExpression' || node.property.missing) {
      return undefined;
    }
    const type = model.semantic.expressions.get(node.object.id)?.type;
    const owner = type ? typeSymbol(model, type) : null;
    const symbol = owner?.members.get(node.property.name);
    if (symbol) {
      const parent = node.parent;
      const write = parent?.kind === 'AssignmentExpression' && parent.left === node;
      members.push({ fileId: node.property.fileId, start: node.property.range.start, end: node.property.range.end, symbol, declaration: false, write });
    }
    return undefined;
  });
  occurrenceCache.set(model, members);
  return members;
}

export function occurrenceAt(model: SemanticModel, offset: number, fileId = 0): Occurrence | null {
  const matches = occurrences(model).filter((o) => o.fileId === fileId && offset >= o.start && offset <= o.end);
  // A macro use and the names it expands to share a range: prefer what is written in the source.
  return matches.find((o) => o.symbol.kind === 'macro') ?? matches.find((o) => o.declaration) ?? matches[0] ?? null;
}

/** Source-like text of a declaration, e.g. `uniform vec3 uColor[4]`. */
export function describeSymbol(model: SemanticModel, symbol: GlslSymbol): string {
  if (symbol.kind === 'macro') {
    const macro = symbol.macro;
    const params = macro?.params ? `(${macro.params.join(', ')})` : '';
    return `#define ${symbol.name}${params} ${macro?.body.map((t) => t.text).join(' ') ?? ''}`.trim();
  }
  if (symbol.kind === 'function') {
    return (model.semantic.functions.get(symbol.id) ?? [])
      .map((f) => `${typeName(f.returnType)} ${symbol.name}(${f.params.map((p, i) => [f.qualifiers[i], typeName(p), f.paramNames[i]].filter(Boolean).join(' ')).join(', ')})`)
      .join('\n');
  }
  if (symbol.kind === 'struct') {
    const type = model.semantic.symbolTypes.get(symbol.id);
    const fields = type?.kind === 'struct' ? type.fields.map((f) => `  ${typeName(f.type)} ${f.name};`).join('\n') : '';
    return `struct ${symbol.name} {\n${fields}\n}`;
  }
  const type = model.semantic.symbolTypes.get(symbol.id);
  const qualifiers = [...new Set(symbol.qualifiers.filter((q) => q !== 'layout'))];
  if (symbol.kind === 'interfaceBlock') {
    return `${qualifiers.join(' ')} ${symbol.name} { … }`;
  }
  let text = type ? typeName(type) : symbol.typeName;
  const array = /^([^[]*)(\[.*\])$/.exec(text);
  text = array ? `${array[1]} ${symbol.name}${array[2]}` : `${text} ${symbol.name}`;
  return [...qualifiers, text].join(' ');
}

export function symbolType(model: SemanticModel, symbol: GlslSymbol): string {
  const type = model.semantic.symbolTypes.get(symbol.id);
  return type ? typeName(type) : symbol.typeName;
}

export function applyEdits(text: string, edits: readonly TextEdit[]): string {
  const pieces: string[] = [];
  let cursor = 0;
  // Stable: several insertions at one offset appear in the order given.
  for (const edit of [...edits].sort((a, b) => a.start - b.start || a.end - b.end)) {
    pieces.push(text.slice(cursor, edit.start), edit.text);
    cursor = Math.max(cursor, edit.end);
  }
  pieces.push(text.slice(cursor));
  return pieces.join('');
}
