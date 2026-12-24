// Definition, references, rename, highlights, call hierarchy, outline, folding and selection ranges.
import type { Node } from '../ast';
import { builtinFunctions } from '../catalog/builtins';
import { builtinVariables } from '../catalog/variables';
import { keywordStatus } from '../keywords';
import type { SemanticModel } from '../semantic';
import type { GlslSymbol } from '../symbols';
import { builtinType, typeName } from '../types/model';
import { nodePath, occurrenceAt, occurrences, rawTokens, symbolType, typeSymbol } from './common';
import type { Range, TextEdit } from './common';

export interface Location extends Range {
  /** Document key (the document itself or an included file). */
  file: string;
}

const fileKey = (model: SemanticModel, fileId: number): string => (fileId === 0 ? model.analysis.documentKey : (model.analysis.sourceMap.files[fileId]?.key ?? String(fileId)));

const locate = (model: SemanticModel, fileId: number, start: number, end: number): Location => ({ file: fileKey(model, fileId), start, end });

function symbolLocation(model: SemanticModel, symbol: GlslSymbol): Location {
  return locate(model, symbol.fileId, symbol.nameRange.start, symbol.nameRange.end);
}

/** Jumps to the body of a function (the overload of the call), else to the declaration. */
export function definitionAt(model: SemanticModel, offset: number): Location | null {
  const include = model.analysis.pre.includes.find((i) => i.fileId === 0 && offset >= i.range.start && offset <= i.range.end);
  if (include?.resolvedKey) {
    return { file: include.resolvedKey, start: 0, end: 0 };
  }
  const occurrence = occurrenceAt(model, offset);
  if (!occurrence) {
    return null;
  }
  const symbol = occurrence.symbol;
  if (symbol.kind === 'function') {
    const call = [...nodePath(model, offset)].reverse().find((n) => n.kind === 'CallExpression');
    const signature = call ? model.semantic.calls.get(call.id)?.signature : undefined;
    const matching = symbol.overloads.find((o) => o.definition && signature && (o.prototype === signature.node || o.definition.prototype === signature.node));
    const overload = matching ?? symbol.overloads.find((o) => o.definition);
    const name = overload?.definition?.prototype.name;
    if (name) {
      return locate(model, name.fileId, name.range.start, name.range.end);
    }
  }
  return symbolLocation(model, symbol);
}

export function declarationAt(model: SemanticModel, offset: number): Location | null {
  const occurrence = occurrenceAt(model, offset);
  return occurrence ? symbolLocation(model, occurrence.symbol) : null;
}

export function typeDefinitionAt(model: SemanticModel, offset: number): Location | null {
  const occurrence = occurrenceAt(model, offset);
  let type = occurrence ? model.semantic.symbolTypes.get(occurrence.symbol.id) : undefined;
  while (type?.kind === 'array') {
    type = type.of;
  }
  const symbol = type ? typeSymbol(model, type) : null;
  return symbol ? symbolLocation(model, symbol) : null;
}

export function referencesAt(model: SemanticModel, offset: number, includeDeclaration = true): Location[] {
  const occurrence = occurrenceAt(model, offset);
  if (!occurrence) {
    return [];
  }
  const seen = new Set<string>();
  return occurrences(model)
    .filter((o) => o.symbol === occurrence.symbol && (includeDeclaration || !o.declaration))
    .sort((a, b) => a.fileId - b.fileId || a.start - b.start)
    .filter((o) => {
      const key = `${o.fileId}:${o.start}`;
      return !seen.has(key) && !!seen.add(key);
    })
    .map((o) => locate(model, o.fileId, o.start, o.end));
}

export interface Highlight extends Range {
  kind: 'read' | 'write';
}

export function documentHighlights(model: SemanticModel, offset: number): Highlight[] {
  const occurrence = occurrenceAt(model, offset);
  if (!occurrence) {
    return [];
  }
  return occurrences(model)
    .filter((o) => o.symbol === occurrence.symbol && o.fileId === 0)
    .sort((a, b) => a.start - b.start)
    .map((o) => ({ start: o.start, end: o.end, kind: o.write || (o.declaration && o.symbol.writes > 0) ? 'write' : 'read' }));
}

export type PrepareRename = { ok: true; range: Range; name: string } | { ok: false; reason: string };

export function prepareRename(model: SemanticModel, offset: number): PrepareRename {
  const occurrence = occurrenceAt(model, offset);
  if (!occurrence) {
    return { ok: false, reason: 'Built-ins, keywords and unknown names cannot be renamed.' };
  }
  const symbol = occurrence.symbol;
  if (symbol.name.startsWith('gl_') || symbol.name === 'main') {
    return { ok: false, reason: `'${symbol.name}' is defined by the language.` };
  }
  const bodies = [...model.analysis.pre.macroDefinitions].filter((m) => m !== symbol.macro && m.body.some((t) => t.text === symbol.name));
  if (bodies.length > 0) {
    return { ok: false, reason: `'${symbol.name}' is used inside the macro '${bodies[0].name}', so a safe rename is not possible.` };
  }
  return { ok: true, range: { start: occurrence.start, end: occurrence.end }, name: symbol.name };
}

export type RenameResult = { ok: true; edits: Record<string, TextEdit[]> } | { ok: false; reason: string };

export function renameAt(model: SemanticModel, offset: number, newName: string): RenameResult {
  const prepared = prepareRename(model, offset);
  if (!prepared.ok) {
    return prepared;
  }
  const occurrence = occurrenceAt(model, offset)!;
  const symbol = occurrence.symbol;
  if (!/^[A-Za-z_]\w*$/.test(newName)) {
    return { ok: false, reason: `'${newName}' is not a valid identifier.` };
  }
  if (keywordStatus(newName, model.analysis.target) !== 'identifier' || builtinType(newName)) {
    return { ok: false, reason: `'${newName}' is a keyword or reserved word.` };
  }
  if (newName.startsWith('gl_') || newName.includes('__')) {
    return { ok: false, reason: `Names starting with 'gl_' or containing '__' are reserved.` };
  }
  if (builtinFunctions().has(newName) || builtinVariables().has(newName)) {
    return { ok: false, reason: `'${newName}' is a built-in.` };
  }
  const uses = occurrences(model).filter((o) => o.symbol === symbol);
  const members = symbol.parent && (symbol.kind === 'structMember' || symbol.scope.kind === 'struct');
  if (members) {
    if (symbol.parent!.members.has(newName)) {
      return { ok: false, reason: `'${symbol.parent!.name}' already has a member '${newName}'.` };
    }
  } else if (newName !== symbol.name) {
    // The new name must not collide in the declaring scope, nor capture / be captured at any use.
    const clash =
      symbol.scope.symbols.has(newName) ||
      (symbol.kind === 'macro' && model.analysis.bind.symbols.some((s) => s.name === newName)) ||
      uses.some((use) => {
        for (let scope = model.analysis.bind.scopeAt(use.start, use.fileId) as GlslSymbol['scope'] | null; scope && scope !== symbol.scope; scope = scope.parent) {
          if (scope.symbols.has(newName)) {
            return true;
          }
        }
        return false;
      }) ||
      model.analysis.bind.references.some((r) => r.name === newName && r.symbol && symbol.scope.kind !== 'global' && r.range.start >= (symbol.scope.node?.range.start ?? 0) && r.range.end <= (symbol.scope.node?.range.end ?? 0));
    if (clash) {
      return { ok: false, reason: `'${newName}' already names something visible here.` };
    }
  }
  const edits: Record<string, TextEdit[]> = {};
  const seen = new Set<string>();
  for (const use of uses) {
    const key = `${use.fileId}:${use.start}`;
    const file = fileKey(model, use.fileId);
    const source = use.fileId === 0 ? model.text : model.analysis.sourceMap.files[use.fileId]?.source.text;
    // Uses produced by macro expansion are ranges of the call, not of the name.
    if (seen.has(key) || (source !== undefined && source.slice(use.start, use.end) !== symbol.name)) {
      continue;
    }
    seen.add(key);
    (edits[file] ??= []).push({ start: use.start, end: use.end, text: newName });
  }
  Object.values(edits).forEach((list) => list.sort((a, b) => a.start - b.start));
  return { ok: true, edits };
}

export interface CallHierarchyItem {
  name: string;
  location: Location;
}

export function callHierarchy(model: SemanticModel, offset: number): { item: CallHierarchyItem; callers: CallHierarchyItem[]; callees: CallHierarchyItem[] } | null {
  const symbol = occurrenceAt(model, offset)?.symbol;
  if (!symbol || symbol.kind !== 'function') {
    return null;
  }
  const item = (s: GlslSymbol): CallHierarchyItem => ({ name: s.name, location: symbolLocation(model, s) });
  const byId = (id: number) => model.analysis.bind.symbols.find((s) => s.id === id)!;
  const graph = model.semantic.callGraph;
  return {
    item: item(symbol),
    callers: [...graph].filter(([, callees]) => callees.has(symbol.id)).map(([id]) => item(byId(id))),
    callees: [...(graph.get(symbol.id) ?? [])].map((id) => item(byId(id))),
  };
}

export type OutlineKind = 'function' | 'struct' | 'field' | 'block' | 'uniform' | 'input' | 'output' | 'variable' | 'constant' | 'macro';

export interface DocumentSymbol {
  name: string;
  kind: OutlineKind;
  detail: string;
  range: Range;
  selectionRange: Range;
  children: DocumentSymbol[];
  /** The entry point. */
  entry?: boolean;
}

export function documentSymbols(model: SemanticModel): DocumentSymbol[] {
  const out: DocumentSymbol[] = [];
  const bind = model.analysis.bind;
  const make = (name: string, kind: OutlineKind, detail: string, range: Range, selection: Range, children: DocumentSymbol[] = []): DocumentSymbol => ({
    name,
    kind,
    detail,
    range: { start: Math.min(range.start, selection.start), end: Math.max(range.end, selection.end) },
    selectionRange: { start: selection.start, end: selection.end },
    children,
  });
  const fields = (owner: GlslSymbol | null | undefined): DocumentSymbol[] =>
    owner ? [...owner.members.values()].map((m) => make(m.name, 'field', symbolType(model, m), m.declaration?.range ?? m.nameRange, m.nameRange)) : [];
  for (const node of model.analysis.ast.declarations) {
    if (node.fileId !== 0) {
      continue;
    }
    if (node.kind === 'FunctionDefinition') {
      const { name, params, returnType } = node.prototype;
      const types = params.map((p) => typeName(model.semantic.nodeTypes.get(p.id) ?? { kind: 'void' })).filter((t) => t !== 'void');
      const symbol = make(name.name, 'function', `${returnType.name}(${types.join(', ')})`, node.range, name.range);
      symbol.entry = name.name === 'main';
      out.push(symbol);
    } else if (node.kind === 'InterfaceBlock') {
      const symbol = bind.symbolOfDeclaration.get(node.name.id);
      const members = node.members.flatMap((m) => m.declarators.map((d) => make(d.name.name, 'field', typeName(model.semantic.nodeTypes.get(d.id) ?? { kind: 'error' }), d.range, d.name.range)));
      out.push(make(node.name.name, 'block', node.instance?.name.name ?? (symbol?.qualifiers.filter((q) => q !== 'layout').join(' ') ?? ''), node.range, node.name.range, members));
    } else if (node.kind === 'VariableDeclaration' && node.typeSpec) {
      if (node.typeSpec.struct?.name) {
        const name = node.typeSpec.struct.name;
        out.push(make(name.name, 'struct', 'struct', node.range, name.range, fields(bind.symbolOfDeclaration.get(name.id))));
      }
      const names = node.qualifiers.flatMap((q) => (q.kind === 'Qualifier' ? [q.name] : []));
      const kind: OutlineKind = names.includes('uniform') ? 'uniform' : names.includes('in') || names.includes('attribute') ? 'input' : names.includes('out') || names.includes('varying') ? 'output' : names.includes('const') ? 'constant' : 'variable';
      for (const d of node.declarators) {
        out.push(make(d.name.name, kind, typeName(model.semantic.nodeTypes.get(d.id) ?? { kind: 'error' }), node.range, d.name.range));
      }
    }
  }
  for (const macro of model.analysis.pre.macroDefinitions) {
    if (macro.fileId === 0 && macro.nameRange.end > 0 && !macro.name.startsWith('GL_') && !macro.name.startsWith('__')) {
      out.push(make(macro.name, 'macro', macro.params ? `(${macro.params.join(', ')})` : '', macro.nameRange, macro.nameRange));
    }
  }
  return out.filter((s) => s.name).sort((a, b) => a.selectionRange.start - b.selectionRange.start);
}

export interface WorkspaceSymbol {
  name: string;
  kind: OutlineKind;
  detail: string;
  location: Location;
  container: string;
}

/** Case-insensitive subsequence search over several analysed documents. */
export function workspaceSymbols(models: readonly SemanticModel[], query: string): WorkspaceSymbol[] {
  const pattern = new RegExp([...query].map((c) => c.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('.*'), 'i');
  const out: WorkspaceSymbol[] = [];
  for (const model of models) {
    const visit = (symbol: DocumentSymbol, container: string): void => {
      if (pattern.test(symbol.name)) {
        out.push({ name: symbol.name, kind: symbol.kind, detail: symbol.detail, container, location: { file: model.analysis.documentKey, ...symbol.selectionRange } });
      }
      symbol.children.forEach((child) => visit(child, symbol.name));
    };
    documentSymbols(model).forEach((symbol) => visit(symbol, ''));
  }
  return out;
}

export interface FoldingRange extends Range {
  kind: 'block' | 'comment' | 'conditional' | 'region' | 'macro' | 'arguments';
}

export function foldingRanges(model: SemanticModel): FoldingRange[] {
  const out: FoldingRange[] = [];
  const text = model.text;
  const spansLines = (start: number, end: number): boolean => text.slice(start, end).includes('\n');
  const add = (start: number, end: number, kind: FoldingRange['kind']): void => {
    if (spansLines(start, end)) {
      out.push({ start, end, kind });
    }
  };
  const braces: number[] = [];
  const parens: number[] = [];
  const conditionals: number[] = [];
  for (const token of rawTokens(model)) {
    if (token.text === '{') {
      braces.push(token.start);
    } else if (token.text === '}' && braces.length) {
      add(braces.pop()!, token.end, 'block');
    } else if (token.text === '(') {
      parens.push(token.start);
    } else if (token.text === ')' && parens.length) {
      add(parens.pop()!, token.end, 'arguments');
    } else if (token.kind === 'directive') {
      const name = /^#\s*(\w+)/.exec(token.text)?.[1] ?? '';
      if (name.startsWith('if')) {
        conditionals.push(token.start);
      } else if ((name === 'endif' || name === 'else' || name === 'elif') && conditionals.length) {
        add(conditionals.pop()!, token.start - 1, 'conditional');
        if (name !== 'endif') {
          conditionals.push(token.start);
        }
      } else if (name === 'define') {
        add(token.start, token.end, 'macro');
      }
    }
  }
  for (const match of text.matchAll(/\/\*[\s\S]*?\*\/|(^[ \t]*\/\/[^\n]*(\n[ \t]*\/\/[^\n]*)+)/gm)) {
    if (!/#(end)?region/.test(match[0])) {
      add(match.index ?? 0, (match.index ?? 0) + match[0].length, 'comment');
    }
  }
  const regions: number[] = [];
  for (const match of text.matchAll(/^[ \t]*(\/\/\s*#(region|endregion)|#pragma\s+(region|endregion))/gm)) {
    if (match[0].includes('endregion')) {
      const start = regions.pop();
      if (start !== undefined) {
        add(start, (match.index ?? 0) + match[0].length, 'region');
      }
    } else {
      regions.push(match.index ?? 0);
    }
  }
  return out.sort((a, b) => a.start - b.start || a.end - b.end);
}

/** Nested ranges around the caret, innermost first. */
export function selectionRanges(model: SemanticModel, offset: number): Range[] {
  const ranges: Range[] = [];
  const word = rawTokens(model).find((t) => t.kind !== 'directive' && offset >= t.start && offset <= t.end && /\w/.test(t.text));
  if (word) {
    ranges.push({ start: word.start, end: word.end });
  }
  const path: Node[] = nodePath(model, offset);
  for (const node of path.reverse()) {
    if (node.kind !== 'TranslationUnit') {
      ranges.push({ start: node.range.start, end: node.range.end });
    }
  }
  ranges.push({ start: 0, end: model.text.length });
  return ranges.filter((range, i) => i === 0 || (range.start <= ranges[i - 1].start && range.end >= ranges[i - 1].end && range.end - range.start > ranges[i - 1].end - ranges[i - 1].start));
}

export function inactiveRanges(model: SemanticModel): Range[] {
  return model.analysis.pre.inactiveRanges.filter((r) => r.fileId === 0).map((r) => ({ start: r.start, end: r.end }));
}
