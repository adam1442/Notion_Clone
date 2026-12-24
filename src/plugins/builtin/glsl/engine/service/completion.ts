// Context-aware completion. The context is decided from raw tokens (so it works in broken code) and the types
// come from the semantic model.
import { walk } from '../ast';
import type { Node } from '../ast';
import { availabilityStatus, describeAvailability, isDeprecated } from '../catalog/availability';
import { builtinFunctions, signatureText } from '../catalog/builtins';
import type { BuiltinOverload } from '../catalog/builtins';
import { extensionDatabase } from '../catalog/extensions';
import { layoutEntries } from '../catalog/layouts';
import type { LayoutTarget } from '../catalog/layouts';
import { snippetsFor } from '../catalog/snippets';
import { builtinVariables } from '../catalog/variables';
import { KEYWORDS, keywordStatus } from '../keywords';
import type { SemanticModel } from '../semantic';
import type { GlslSymbol, Scope } from '../symbols';
import type { Token } from '../tokens';
import { locationSlots } from '../types/memory';
import { builtinType, typeName, typesEqual } from '../types/model';
import type { GType } from '../types/model';
import { canConvert } from '../types/rules';
import { commentAt, isWord, rawTokens, symbolType, tokenIndexBefore } from './common';

export type CompletionKind = 'variable' | 'parameter' | 'constant' | 'function' | 'field' | 'struct' | 'type' | 'keyword' | 'macro' | 'snippet' | 'swizzle' | 'layout' | 'directive' | 'extension' | 'file' | 'value';

export interface CompletionItem {
  label: string;
  kind: CompletionKind;
  detail?: string;
  documentation?: string;
  insertText: string;
  isSnippet: boolean;
  sortText: string;
  deprecated: boolean;
}

export interface CompletionResult {
  /** Range the accepted item replaces. */
  replaceStart: number;
  replaceEnd: number;
  items: CompletionItem[];
}

export interface CompletionOptions {
  /** Lists files for `#include` paths, relative to the including document. */
  listIncludes?: (prefix: string) => string[];
  /** Higher for recently accepted labels. */
  recency?: (label: string) => number;
}

interface Request {
  model: SemanticModel;
  offset: number;
  prefix: string;
  tokens: Token[];
  /** Index of the last token before the identifier being typed. */
  previous: number;
  items: CompletionItem[];
  options: CompletionOptions;
}

function push(request: Request, label: string, kind: CompletionKind, extra: Partial<CompletionItem> = {}): void {
  const recent = request.options.recency?.(label) ?? 0;
  request.items.push({ label, kind, insertText: label, isSnippet: false, deprecated: false, ...extra, sortText: `${extra.sortText ?? '5'}${recent > 0 ? '0' : '1'}${label}` });
}

// --- directives ------------------------------------------------------------------------------------------------------

const DIRECTIVES = ['version', 'extension', 'define', 'undef', 'if', 'ifdef', 'ifndef', 'elif', 'else', 'endif', 'include', 'pragma', 'line', 'error'];

function directiveCompletions(request: Request, line: string): void {
  const { model } = request;
  const name = /^\s*#\s*(\w*)$/.exec(line);
  if (name) {
    const before = model.text.slice(0, request.offset - line.length);
    const open = (before.match(/^\s*#\s*if/gm)?.length ?? 0) - (before.match(/^\s*#\s*endif/gm)?.length ?? 0);
    const first = before.replace(/\/\/.*|\/\*[\s\S]*?\*\//g, '').trim() === '';
    for (const directive of DIRECTIVES) {
      if ((directive === 'version' && !first) || (['elif', 'else', 'endif'].includes(directive) && open <= 0)) {
        continue;
      }
      push(request, directive, 'directive');
    }
    return;
  }
  const version = /^\s*#\s*version\s+(\d*\s*\w*)$/.exec(line);
  if (version) {
    const vulkan = model.analysis.target.api === 'vulkan';
    const values = vulkan ? ['450', '460'] : ['460 core', '450 core', '430 core', '410 core', '330 core', '330 compatibility', '150 core', '130', '120', '110', '320 es', '310 es', '300 es', '100'];
    values.forEach((value, i) => push(request, value, 'value', { sortText: String.fromCharCode(65 + i) }));
    return;
  }
  const extensionName = /^\s*#\s*extension\s+(\w*)$/.exec(line);
  if (extensionName) {
    const api = model.analysis.target.api;
    for (const info of extensionDatabase().values()) {
      if (info.apis.includes(api)) {
        push(request, info.name, 'extension', { detail: info.vendor, documentation: info.doc, insertText: `${info.name} : \${1|require,enable,warn,disable|}`, isSnippet: true });
      }
    }
    push(request, 'all', 'extension', { insertText: 'all : ${1|warn,disable|}', isSnippet: true });
    return;
  }
  if (/^\s*#\s*extension\s+\w+\s*:\s*\w*$/.test(line)) {
    for (const behaviour of /\ball\b/.test(line) ? ['warn', 'disable'] : ['require', 'enable', 'warn', 'disable']) {
      push(request, behaviour, 'keyword');
    }
    return;
  }
  if (/^\s*#\s*pragma\s+\w*$/.test(line)) {
    for (const [label, insert] of [
      ['optimize(on)', 'optimize(on)'],
      ['optimize(off)', 'optimize(off)'],
      ['debug(on)', 'debug(on)'],
      ['once', 'once'],
      ['STDGL invariant(all)', 'STDGL invariant(all)'],
      ['shader_stage', 'shader_stage(${1|vertex,fragment,compute,geometry,tesscontrol,tesseval,mesh,task|})'],
    ]) {
      push(request, label, 'directive', { insertText: insert, isSnippet: insert.includes('$') });
    }
    return;
  }
  const include = /^\s*#\s*include\s+["<]([^">]*)$/.exec(line);
  if (include) {
    for (const file of request.options.listIncludes?.(include[1]) ?? []) {
      push(request, file, 'file');
    }
    return;
  }
  // #if / #ifdef / #define bodies: macros only.
  if (/^\s*#\s*(if|ifdef|ifndef|elif|undef)\b/.test(line) || /^\s*#\s*define\s+\w+(\([^)]*\))?\s+/.test(line)) {
    for (const macro of model.analysis.pre.macros.values()) {
      push(request, macro.name, 'macro');
    }
    if (/^\s*#\s*(if|elif)\b/.test(line)) {
      push(request, 'defined', 'keyword', { insertText: 'defined(${1:NAME})', isSnippet: true });
    }
  }
}

// --- members ---------------------------------------------------------------------------------------------------------

function objectBefore(model: SemanticModel, dot: number): Node | null {
  let best: Node | null = null;
  const trimmed = model.text.slice(0, dot).replace(/\s+$/, '').length;
  walk(model.analysis.ast, (node) => {
    if (node.fileId === 0 && node.range.end === trimmed && ['Identifier', 'CallExpression', 'MemberExpression', 'IndexExpression', 'ParenExpression'].includes(node.kind)) {
      if (!best || node.range.start < best.range.start) {
        best = node;
      }
    }
    return undefined;
  });
  return best;
}

function memberCompletions(request: Request, dot: Token): void {
  const { model } = request;
  const object = objectBefore(model, dot.start);
  if (!object) {
    return;
  }
  let type: GType | undefined = model.semantic.expressions.get(object.id)?.type;
  // A parameter list or declaration may not have been typed (broken code): fall back to the symbol.
  if (!type || type.kind === 'error') {
    const reference = model.analysis.bind.referenceOfNode.get(object.id);
    type = reference?.symbol ? model.semantic.symbolTypes.get(reference.symbol.id) : undefined;
  }
  if (!type) {
    return;
  }
  const length = (): void => push(request, 'length', 'function', { insertText: 'length()', detail: 'int length()', sortText: '8' });
  if (type.kind === 'struct') {
    type.fields.forEach((field, i) => push(request, field.name, 'field', { detail: `${typeName(field.type)} ${field.name}`, sortText: `1${String(i).padStart(3, '0')}` }));
  } else if (type.kind === 'array') {
    length();
  } else if (type.kind === 'matrix') {
    length();
  } else if (type.kind === 'vector' || (type.kind === 'scalar' && model.analysis.target.api !== 'opengles' && model.analysis.target.version >= 420)) {
    const size = type.kind === 'vector' ? type.size : 1;
    const kind = type.scalar;
    const sets = ['xyzw', 'rgba', 'stpq'].filter((set) => [...request.prefix].every((c) => set.includes(c)));
    let order = 0;
    for (const set of sets) {
      const letters = set.slice(0, size);
      if (![...request.prefix].every((c) => letters.includes(c)) || request.prefix.length >= 4) {
        continue;
      }
      // An assignment target cannot select a component twice.
      const target = /^\s*([-+*/]?=)(?!=)/.test(model.text.slice(request.offset));
      const options = request.prefix
        ? [request.prefix, ...[...letters].filter((c) => !target || !request.prefix.includes(c)).map((c) => request.prefix + c)]
        : [...letters, ...(size > 1 ? [letters.slice(0, 2)] : []), ...(size > 2 ? [letters.slice(0, 3)] : []), ...(size > 3 ? [letters] : [])];
      for (const swizzle of new Set(options)) {
        const result = swizzle.length === 1 ? typeName({ kind: 'scalar', scalar: kind }) : typeName({ kind: 'vector', scalar: kind, size: swizzle.length });
        push(request, swizzle, 'swizzle', { detail: result, sortText: `${set === 'xyzw' ? '1' : set === 'rgba' ? '2' : '3'}${String(order++).padStart(2, '0')}` });
      }
    }
    if (kind && size > 1) {
      length();
    }
  }
}

// --- layout(...) -----------------------------------------------------------------------------------------------------

/** Index of the `(` of an unclosed `layout(` before the caret, or -1. */
function openLayout(tokens: readonly Token[], previous: number): number {
  let depth = 0;
  for (let i = previous; i >= 0 && i > previous - 200; i--) {
    const text = tokens[i].text;
    if (text === ')') {
      depth++;
    } else if (text === '(') {
      if (depth === 0) {
        return tokens[i - 1]?.text === 'layout' ? i : -1;
      }
      depth--;
    } else if (text === ';' || text === '{' || text === '}') {
      return -1;
    }
  }
  return -1;
}

function nextFree(used: Array<[number, number]>): number {
  let candidate = 0;
  for (const [start, count] of [...used].sort((a, b) => a[0] - b[0])) {
    if (start <= candidate) {
      candidate = Math.max(candidate, start + count);
    }
  }
  return candidate;
}

export function nextLocation(model: SemanticModel, direction: 'in' | 'out' | 'uniform'): number {
  const used: Array<[number, number]> = [];
  for (const node of model.analysis.ast.declarations) {
    if (node.kind !== 'VariableDeclaration' || !node.qualifiers.some((q) => q.kind === 'Qualifier' && q.name === direction)) {
      continue;
    }
    const location = node.qualifiers
      .flatMap((q) => (q.kind === 'LayoutQualifier' ? q.ids : []))
      .filter((id) => id.name === 'location' && id.value)
      .map((id) => model.semantic.expressions.get(id.value!.id)?.value)[0];
    if (typeof location === 'number') {
      const slots = node.declarators.reduce((sum, d) => sum + locationSlots(model.semantic.nodeTypes.get(d.id) ?? { kind: 'error' }), 0);
      used.push([location, Math.max(1, slots)]);
    }
  }
  return nextFree(used);
}

export const nextBinding = (model: SemanticModel): number => nextFree(model.semantic.resources.map((r) => [r.binding, r.count]));

function layoutCompletions(request: Request, open: number): void {
  const { model, tokens, previous } = request;
  const target = model.analysis.target;
  // What follows the parenthesis decides which identifiers make sense.
  let close = -1;
  for (let i = open + 1, depth = 0; i < tokens.length && i < open + 100; i++) {
    if (tokens[i].text === '(') {
      depth++;
    } else if (tokens[i].text === ')') {
      if (depth === 0) {
        close = i;
        break;
      }
      depth--;
    } else if (tokens[i].text === ';') {
      break;
    }
  }
  const after: string[] = [];
  for (let i = close < 0 ? tokens.length : close + 1; i < tokens.length && i < close + 12; i++) {
    after.push(tokens[i].text);
    if (tokens[i].text === ';' || tokens[i].text === '{') {
      break;
    }
  }
  const storage = after.find((t) => ['in', 'out', 'uniform', 'buffer', 'const'].includes(t));
  const block = after.includes('{');
  const image = after.some((t) => /^[iu]?image/.test(t));
  const opaque = after.some((t) => /^([iu]?(sampler|image|texture|subpassInput)|atomic_uint|accelerationStructure)/.test(t));
  const global = after[1] === ';';

  const allowed = new Set<LayoutTarget>();
  if (!storage) {
    ['in', 'out', 'uniform', 'buffer', 'block', 'member', 'global-in', 'global-out', 'image', 'const', 'fragcoord', 'depth', 'payload'].forEach((t) => allowed.add(t as LayoutTarget));
  } else if (global) {
    allowed.add(storage === 'in' ? 'global-in' : storage === 'out' ? 'global-out' : 'uniform');
    if (storage === 'uniform' || storage === 'buffer') {
      allowed.add('block');
    }
  } else if (block) {
    allowed.add('block');
    allowed.add(storage as LayoutTarget);
  } else {
    if (storage === 'in') {
      allowed.add('in');
      if (after.includes('gl_FragCoord')) {
        allowed.add('fragcoord');
      }
    }
    if (storage === 'out') {
      allowed.add(after.includes('gl_FragDepth') ? 'depth' : 'out');
    }
    if (storage === 'uniform') {
      allowed.add('uniform');
      if (image) {
        allowed.add('image');
      }
    }
    if (storage === 'const') {
      allowed.add('const');
    }
  }

  const before = tokens[previous]?.text;
  if (before === '=') {
    const id = tokens[previous - 1]?.text;
    const value = id === 'location' ? nextLocation(model, (storage as 'in' | 'out' | 'uniform') ?? 'in') : id === 'binding' ? nextBinding(model) : id === 'set' ? 0 : id?.startsWith('local_size') ? 8 : null;
    if (value !== null) {
      push(request, String(value), 'value', { detail: id === 'location' || id === 'binding' ? `next free ${id}` : id, sortText: '0' });
    }
    for (const symbol of model.analysis.bind.globalScope.symbols.values()) {
      if (symbol.kind === 'constant' || (symbol.kind === 'macro' && !symbol.macro?.params)) {
        push(request, symbol.name, 'constant');
      }
    }
    return;
  }

  const used = new Set<string>();
  for (let i = open + 1; i <= previous; i++) {
    used.add(tokens[i].text);
  }
  const sampled = after.find((t) => /^[iu]?image/.test(t));
  const formatClass = sampled ? (sampled.startsWith('i') && !sampled.startsWith('image') ? 'int' : sampled.startsWith('u') ? 'uint' : 'float') : null;
  for (const entry of layoutEntries().values()) {
    if (used.has(entry.name) || !entry.targets.some((t) => allowed.has(t))) {
      continue;
    }
    if (availabilityStatus(entry.availability, target) !== 'ok') {
      continue;
    }
    if (entry.format && entry.format !== formatClass) {
      continue;
    }
    if ((entry.name === 'binding' || entry.name === 'set') && storage === 'uniform' && !block && !opaque && !global) {
      continue;
    }
    if (entry.name === 'push_constant' && storage === 'buffer') {
      continue;
    }
    const withValue = entry.value === 'int';
    push(request, entry.name, 'layout', {
      documentation: entry.doc,
      detail: describeAvailability(entry.availability),
      insertText: withValue ? `${entry.name} = \${0}` : entry.name,
      isSnippet: withValue,
      sortText: entry.name === 'location' || entry.name === 'binding' || entry.name === 'set' ? '1' : entry.format ? '2' : '3',
    });
  }
}

// --- general ---------------------------------------------------------------------------------------------------------

/** The scope at the caret; a truncated construct may end before it, so the previous token is probed too. */
function scopeForCaret(request: Request): Scope {
  const { model, offset, tokens, previous } = request;
  const depth = (scope: Scope): number => (scope.parent ? 1 + depth(scope.parent) : 0);
  const here = model.analysis.bind.scopeAt(offset, 0);
  const token = tokens[previous];
  if (!token || token.text === '}' || token.text === ';') {
    return here;
  }
  const before = model.analysis.bind.scopeAt(token.start, 0);
  return depth(before) > depth(here) ? before : here;
}

function visibleSymbols(request: Request): Array<{ symbol: GlslSymbol; distance: number }> {
  const out: Array<{ symbol: GlslSymbol; distance: number }> = [];
  const seen = new Set<string>();
  const { offset } = request;
  let scope: Scope | null = scopeForCaret(request);
  for (let distance = 0; scope; scope = scope.parent, distance++) {
    if (scope.kind === 'struct') {
      continue;
    }
    for (const symbol of scope.symbols.values()) {
      if (!seen.has(symbol.name) && symbol.kind !== 'macro' && (symbol.fileId !== 0 || symbol.nameRange.end < offset)) {
        seen.add(symbol.name);
        out.push({ symbol, distance });
      }
    }
  }
  return out;
}

/** Types the expression at the caret is expected to have. */
function expectedTypes(request: Request): GType[] {
  const { model, tokens, previous } = request;
  const text = tokens[previous]?.text;
  const typeOfNodeEndingAt = (end: number): GType[] => {
    let found: GType | undefined;
    walk(model.analysis.ast, (node) => {
      if (!found && node.fileId === 0 && node.range.end === end) {
        found = node.kind === 'Declarator' ? model.semantic.nodeTypes.get(node.id) : model.semantic.expressions.get(node.id)?.type;
        if (node.kind === 'Identifier' && !found) {
          const symbol = model.semantic.symbolOf(node.id);
          found = symbol ? model.semantic.symbolTypes.get(symbol.id) : undefined;
        }
      }
      return undefined;
    });
    return found && found.kind !== 'error' ? [found] : [];
  };
  if (!text) {
    return [];
  }
  if (/^([-+*/]?=|==|!=)$/.test(text) && tokens[previous - 1]) {
    return typeOfNodeEndingAt(tokens[previous - 1].end);
  }
  if (text === '[') {
    return [builtinType('int') as GType];
  }
  if (text === '?' || ((text === '(' || text === '!') && ['if', 'while'].includes(tokens[previous - 1]?.text ?? '')) || text === '&&' || text === '||') {
    return [builtinType('bool') as GType];
  }
  if (text === 'return') {
    const definition = model.analysis.ast.declarations.find((d) => d.kind === 'FunctionDefinition' && d.range.start <= request.offset && request.offset <= d.range.end);
    if (definition?.kind === 'FunctionDefinition') {
      const type = model.semantic.nodeTypes.get(definition.prototype.returnType.id);
      return type ? [type] : [];
    }
  }
  // Argument slot of the enclosing call, narrowed by the number of commas before the caret.
  let depth = 0;
  let commas = 0;
  for (let i = previous; i > 0; i--) {
    const t = tokens[i].text;
    if (t === ')' || t === ']') {
      depth++;
    } else if ((t === '(' || t === '[') && depth > 0) {
      depth--;
    } else if (t === ',' && depth === 0) {
      commas++;
    } else if (t === '(' && depth === 0) {
      const callee = tokens[i - 1]?.text ?? '';
      const symbol = model.analysis.bind.globalScope.symbols.get(callee);
      const user = symbol ? (model.semantic.functions.get(symbol.id) ?? []).map((f) => f.params[commas]) : [];
      const builtins = (builtinFunctions().get(callee) ?? []).filter((o) => availabilityStatus(o.availability, model.analysis.target) === 'ok').map((o) => o.params[commas]?.type);
      return [...user, ...builtins].filter((type): type is GType => !!type);
    } else if (t === ';' || t === '{' || t === '}') {
      break;
    }
  }
  return [];
}

function callSnippet(name: string, params: Array<{ label: string }>): string {
  return `${name}(${params.map((p, i) => `\${${i + 1}:${p.label}}`).join(', ')})`;
}

function typeCompletions(request: Request, rank: string): void {
  const target = request.model.analysis.target;
  for (const info of KEYWORDS.values()) {
    if (info.category === 'type' && keywordStatus(info.name, target) === 'keyword') {
      const common = /^(void|bool|int|uint|float|[iu]?vec[234]|mat[234]|sampler2D)$/.test(info.name);
      push(request, info.name, 'type', { sortText: common ? rank : `${rank}z` });
    }
  }
  for (const symbol of request.model.analysis.bind.globalScope.symbols.values()) {
    if (symbol.kind === 'struct') {
      push(request, symbol.name, 'struct', { sortText: rank });
    }
  }
  for (const [name, type] of request.model.semantic.namedTypes) {
    if (type.kind === 'struct' && type.reference) {
      push(request, name, 'struct', { sortText: rank });
    }
  }
}

function keywordCompletions(request: Request, categories: readonly string[], rank = '6'): void {
  const target = request.model.analysis.target;
  for (const info of KEYWORDS.values()) {
    if (categories.includes(info.category) && keywordStatus(info.name, target) === 'keyword') {
      push(request, info.name, 'keyword', { sortText: rank });
    }
  }
}

function globalCompletions(request: Request): void {
  const target = request.model.analysis.target;
  const stage = target.stage;
  typeCompletions(request, '2');
  const storage = ['const', 'uniform', 'struct', 'precision', 'layout', 'flat', 'smooth', 'noperspective', 'centroid', 'sample', 'patch', 'invariant', 'precise', 'highp', 'mediump', 'lowp', 'coherent', 'volatile', 'restrict', 'readonly', 'writeonly', 'buffer', 'shared', 'subroutine', 'rayPayloadEXT', 'rayPayloadInEXT', 'hitAttributeEXT', 'callableDataEXT', 'callableDataInEXT', 'taskPayloadSharedEXT'];
  if (stage !== 'compute') {
    storage.push('in', 'out');
  }
  const legacy = target.api === 'opengles' ? target.version < 300 : target.api !== 'vulkan' && (target.version < 140 || target.profile === 'compatibility');
  if (legacy) {
    storage.push('varying', ...(stage === 'vertex' || stage === 'unknown' ? ['attribute'] : []));
  }
  for (const word of storage) {
    const restricted = (word === 'shared' && !['compute', 'mesh', 'task', 'unknown'].includes(stage)) || (word === 'patch' && !stage.startsWith('tess'));
    if (!restricted && keywordStatus(word, target) === 'keyword') {
      push(request, word, 'keyword', { sortText: '1' });
    }
  }
  for (const snippet of snippetsFor(target, 'global')) {
    push(request, snippet.prefix, 'snippet', { detail: snippet.label, insertText: snippet.body, isSnippet: true, sortText: '7' });
  }
}

function functionItem(request: Request, name: string, overloads: readonly BuiltinOverload[], expected: readonly GType[], afterParen: boolean): void {
  const target = request.model.analysis.target;
  const fits = (type: GType): boolean => expected.some((e) => typesEqual(type, e));
  const best = overloads.find((o) => fits(o.returnType)) ?? overloads[0];
  const deprecated = isDeprecated(best.availability, target);
  push(request, name, 'function', {
    detail: `${signatureText(best)}${overloads.length > 1 ? ` (+${overloads.length - 1})` : ''}`,
    documentation: best.doc,
    insertText: afterParen ? name : callSnippet(name, best.params.map((p) => ({ label: p.name }))),
    isSnippet: !afterParen,
    deprecated,
    sortText: deprecated ? '9' : overloads.some((o) => fits(o.returnType)) ? '24' : '44',
  });
}

function expressionCompletions(request: Request, statementStart: boolean): void {
  const { model, offset } = request;
  const target = model.analysis.target;
  const expected = expectedTypes(request);
  const matches = (type: GType | undefined): boolean => !!type && expected.some((e) => typesEqual(type, e));
  const converts = (type: GType | undefined): boolean => !!type && expected.some((e) => canConvert(type, e, target));
  const afterParen = /^\s*\(/.test(model.text.slice(offset));
  const names = new Set<string>();

  for (const { symbol, distance } of visibleSymbols(request)) {
    names.add(symbol.name);
    if (symbol.name === 'main') {
      continue;
    }
    if (symbol.kind === 'function') {
      const overloads = model.semantic.functions.get(symbol.id) ?? [];
      const first = overloads.find((o) => matches(o.returnType)) ?? overloads[0];
      if (first) {
        push(request, symbol.name, 'function', {
          detail: `${typeName(first.returnType)} ${symbol.name}(${first.params.map(typeName).join(', ')})`,
          insertText: afterParen ? symbol.name : callSnippet(symbol.name, first.paramNames.map((label, i) => ({ label: label || typeName(first.params[i]) }))),
          isSnippet: !afterParen,
          sortText: matches(first.returnType) ? '12' : '32',
        });
      }
      continue;
    }
    if (symbol.kind === 'struct') {
      const type = model.semantic.symbolTypes.get(symbol.id);
      if (type?.kind === 'struct') {
        push(request, symbol.name, 'struct', {
          detail: `${symbol.name} constructor`,
          insertText: statementStart || afterParen ? symbol.name : callSnippet(symbol.name, type.fields.map((f) => ({ label: f.name }))),
          isSnippet: !statementStart && !afterParen,
          sortText: matches(type) ? '13' : statementStart ? '22' : '35',
        });
      }
      continue;
    }
    if (symbol.kind === 'interfaceBlock') {
      continue;
    }
    const type = model.semantic.symbolTypes.get(symbol.id);
    const rank = matches(type) ? '1' : converts(type) ? '2' : '3';
    const kind: CompletionKind = symbol.kind === 'parameter' ? 'parameter' : symbol.kind === 'constant' ? 'constant' : symbol.kind === 'blockMember' ? 'field' : 'variable';
    push(request, symbol.name, kind, { detail: symbolType(model, symbol), sortText: `${rank}${Math.min(distance, 9)}` });
  }

  for (const macro of model.analysis.pre.macros.values()) {
    if (!macro.name.startsWith('GL_') && !macro.name.startsWith('__')) {
      names.add(macro.name);
      push(request, macro.name, 'macro', {
        detail: macro.params ? `macro(${macro.params.join(', ')})` : 'macro',
        insertText: macro.params && !afterParen ? callSnippet(macro.name, macro.params.map((label) => ({ label }))) : macro.name,
        isSnippet: !!macro.params && !afterParen,
        sortText: '39',
      });
    }
  }

  for (const [name, variants] of builtinVariables()) {
    const variable = variants.find((v) => availabilityStatus(v.availability, target) === 'ok');
    if (variable && !names.has(name)) {
      const constant = variable.qualifier === 'const' && name !== 'gl_WorkGroupSize';
      const deprecated = isDeprecated(variable.availability, target);
      push(request, name, constant ? 'constant' : 'variable', {
        detail: variable.typeName,
        documentation: variable.doc,
        deprecated,
        sortText: deprecated ? '9' : constant ? '6' : matches(variable.type) ? '14' : '34',
      });
    }
  }

  for (const [name, overloads] of builtinFunctions()) {
    if (names.has(name)) {
      continue;
    }
    const usable = overloads.filter((o) => availabilityStatus(o.availability, target) === 'ok');
    // Statements that are bare calls are void or have side effects; everything is still offered.
    if (usable.length > 0) {
      functionItem(request, name, usable, expected, afterParen);
    }
  }

  // Constructors of the expected type first, then the common ones.
  for (const info of KEYWORDS.values()) {
    if (info.category === 'type' && keywordStatus(info.name, target) === 'keyword' && !/sampler|image|texture|subpass|atomic|void|acceleration|rayQuery/.test(info.name)) {
      push(request, info.name, 'type', { sortText: expected.some((e) => typeName(e) === info.name) ? '15' : statementStart ? '23' : '55' });
    }
  }
  if (expected.some((e) => e.kind === 'scalar' && e.scalar === 'bool')) {
    push(request, 'true', 'keyword', { sortText: '16' });
    push(request, 'false', 'keyword', { sortText: '16' });
  } else {
    push(request, 'true', 'keyword', { sortText: '66' });
    push(request, 'false', 'keyword', { sortText: '66' });
  }
}

function statementKeywords(request: Request): void {
  const { model, offset } = request;
  const path: Node[] = [];
  walk(model.analysis.ast, (node) => {
    if (node.fileId === 0 && node.range.start < offset && offset <= node.range.end) {
      path.push(node);
    }
    return undefined;
  });
  const loop = path.some((n) => n.kind === 'ForStatement' || n.kind === 'WhileStatement' || n.kind === 'DoWhileStatement');
  const inSwitch = path.some((n) => n.kind === 'SwitchStatement');
  const words = ['if', 'for', 'while', 'do', 'return', 'const', 'struct', 'highp', 'mediump', 'lowp', 'precision'];
  words.push(...(loop ? ['break', 'continue'] : []), ...(inSwitch ? ['case', 'default', 'break'] : []));
  if (model.analysis.target.stage === 'fragment' || model.analysis.target.stage === 'unknown') {
    words.push('discard');
  }
  if (request.tokens[request.previous]?.text === '}') {
    const before = model.text.slice(0, offset - request.prefix.length);
    if (/\bif\s*\(/.test(before)) {
      words.push('else');
    }
  }
  words.push('switch');
  for (const word of new Set(words)) {
    if (keywordStatus(word, model.analysis.target) === 'keyword') {
      push(request, word, 'keyword', { sortText: '5' });
    }
  }
  for (const snippet of snippetsFor(model.analysis.target, 'statement')) {
    push(request, snippet.prefix, 'snippet', { detail: snippet.label, insertText: snippet.body, isSnippet: true, sortText: '7' });
  }
}

function caseCompletions(request: Request): void {
  for (const symbol of request.model.analysis.bind.globalScope.symbols.values()) {
    const value = request.model.semantic.constValues.get(symbol.id);
    if (symbol.kind === 'constant' && typeof value === 'number' && Number.isInteger(value)) {
      push(request, symbol.name, 'constant', { detail: `${symbolType(request.model, symbol)} = ${value}`, sortText: '1' });
    }
  }
  for (const macro of request.model.analysis.pre.macros.values()) {
    if (!macro.params && macro.body.length === 1 && macro.body[0].kind === 'int' && !macro.name.startsWith('GL_') && !macro.name.startsWith('__')) {
      push(request, macro.name, 'macro', { detail: macro.body[0].text, sortText: '2' });
    }
  }
}

/** Innermost unclosed `{` before the caret: `global`, `struct`/`block` members, or `code`. */
function braceContext(tokens: readonly Token[], previous: number): 'global' | 'members' | 'code' {
  let depth = 0;
  for (let i = previous; i >= 0; i--) {
    const text = tokens[i].text;
    if (text === '}') {
      depth++;
    } else if (text === '{') {
      if (depth > 0) {
        depth--;
        continue;
      }
      const before = tokens[i - 1]?.text;
      if (before === 'struct' || tokens[i - 2]?.text === 'struct') {
        return 'members';
      }
      for (let j = i - 1; j >= 0 && j > i - 40; j--) {
        const t = tokens[j].text;
        if (t === ';' || t === '{' || t === '}') {
          break;
        }
        if ((t === 'uniform' || t === 'buffer' || t === 'in' || t === 'out') && isWord(tokens[i - 1])) {
          return 'members';
        }
      }
      return 'code';
    }
  }
  return 'global';
}

export function completionsAt(model: SemanticModel, offset: number, options: CompletionOptions = {}): CompletionResult {
  const text = model.text;
  let start = offset;
  while (start > 0 && /[A-Za-z0-9_]/.test(text[start - 1])) {
    start--;
  }
  let end = offset;
  while (end < text.length && /[A-Za-z0-9_]/.test(text[end])) {
    end++;
  }
  const tokens = rawTokens(model);
  const request: Request = { model, offset, prefix: text.slice(start, offset), tokens, previous: tokenIndexBefore(tokens, start), items: [], options };
  const result = (): CompletionResult => ({ replaceStart: start, replaceEnd: end, items: request.items.sort((a, b) => (a.sortText < b.sortText ? -1 : a.sortText > b.sortText ? 1 : 0)) });

  const comment = commentAt(model, offset);
  if (comment) {
    if (comment.text.startsWith('/**') || comment.text.startsWith('///')) {
      if (/@\w*$/.test(text.slice(0, offset))) {
        ['param', 'return', 'brief', 'see'].forEach((tag) => push(request, tag, 'keyword'));
      }
    }
    return result();
  }
  const lineStart = text.lastIndexOf('\n', offset - 1) + 1;
  const line = text.slice(lineStart, offset);
  if (/^\s*#/.test(line)) {
    directiveCompletions(request, line);
    return result();
  }
  if ((line.match(/"/g)?.length ?? 0) % 2 === 1) {
    return result();
  }
  const previous = tokens[request.previous];
  // A number literal is not an identifier prefix.
  if ((previous && previous.end === offset && /^\.?\d/.test(previous.text)) || /^\d/.test(request.prefix) || (previous?.text === '.' && /^\d/.test(tokens[request.previous - 1]?.text ?? ''))) {
    return result();
  }
  if (previous?.text === '.') {
    memberCompletions(request, previous);
    return result();
  }
  const layout = openLayout(tokens, request.previous);
  if (layout >= 0) {
    layoutCompletions(request, layout);
    return result();
  }
  const context = braceContext(tokens, request.previous);
  const before = previous?.text;
  const storageWords = /^(uniform|in|out|inout|const|buffer|flat|smooth|highp|mediump|lowp|shared|varying|attribute|readonly|writeonly|coherent|restrict|centroid|patch|sample|invariant|precise|noperspective|volatile)$/;
  const afterLayout = before === ')' && /layout\s*\([^)]*\)\s*$/.test(text.slice(0, start));
  if (before === 'case') {
    caseCompletions(request);
    return result();
  }
  // A new name is being declared: nothing to suggest.
  if (previous && (before === 'struct' || (KEYWORDS.get(before ?? '')?.category === 'type' && !['(', ','].includes(tokens[request.previous - 1]?.text ?? '')) || model.analysis.bind.globalScope.symbols.get(before ?? '')?.kind === 'struct')) {
    return result();
  }
  if (storageWords.test(before ?? '') || afterLayout) {
    typeCompletions(request, '1');
    keywordCompletions(request, ['precision-qualifier', 'memory', 'interpolation', 'auxiliary']);
    if (afterLayout) {
      keywordCompletions(request, ['storage'], '2');
    }
    return result();
  }
  if (context === 'members') {
    typeCompletions(request, '1');
    keywordCompletions(request, ['precision-qualifier', 'memory', 'layout']);
    return result();
  }
  if (context === 'global') {
    // Initializers and array sizes at global scope are expressions.
    if (before === '=' || before === '[' || before === '(' || before === ',' || /^[-+*/?:]$/.test(before ?? '')) {
      expressionCompletions(request, false);
    } else {
      globalCompletions(request);
    }
    return result();
  }
  const statementStart = before === ';' || before === '{' || before === '}' || before === ':' || before === 'else' || before === 'do' || (before === ')' && /\b(if|for|while)\s*\([\s\S]*\)\s*$/.test(line));
  expressionCompletions(request, statementStart);
  if (statementStart) {
    statementKeywords(request);
  }
  return result();
}
