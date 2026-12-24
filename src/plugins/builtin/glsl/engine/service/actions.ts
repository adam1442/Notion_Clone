// Code actions: quick fixes for the diagnostics in range plus refactorings and whole-file conversions.
import { walk } from '../ast';
import type { Expression, Node, Statement } from '../ast';
import type { SemanticModel } from '../semantic';
import { layoutOf, locationSlots } from '../types/memory';
import { typeName } from '../types/model';
import { blockRule } from '../checker/declarations';
import { nodePath, occurrenceAt, occurrences, rawTokens } from './common';
import type { Range, TextEdit } from './common';
import { nextBinding } from './completion';
import { freshName, globalInsertionPoint, indentAt, lineRange, lineStart, modernTextureName, quickFixes, replaceFragColor, replaceStorage } from './fixes';
import type { CodeAction } from './fixes';

export type { CodeAction } from './fixes';

const insert = (offset: number, text: string): TextEdit => ({ start: offset, end: offset, text });

function trimmed(model: SemanticModel, range: Range): Range {
  const slice = model.text.slice(range.start, range.end);
  return { start: range.start + (slice.length - slice.trimStart().length), end: range.end - (slice.length - slice.trimEnd().length) };
}

function selectedExpression(model: SemanticModel, range: Range): Expression | null {
  let found: Node | null = null;
  walk(model.analysis.ast, (node) => {
    if (node.fileId === 0 && node.range.start === range.start && node.range.end === range.end && model.semantic.expressions.has(node.id)) {
      found ??= node;
    }
    return undefined;
  });
  return found;
}

function enclosingStatement(model: SemanticModel, offset: number): { statement: Node; definition: Node } | null {
  const path = nodePath(model, offset);
  const definition = path.find((n) => n.kind === 'FunctionDefinition');
  const block = path.map((n) => n.kind).lastIndexOf('CompoundStatement');
  return definition && block >= 0 && path[block + 1] ? { statement: path[block + 1], definition } : null;
}

/** Locals and parameters declared outside `range` but used inside it. */
function captured(model: SemanticModel, range: Range): Array<{ name: string; type: string; written: boolean }> {
  const out = new Map<number, { name: string; type: string; written: boolean }>();
  for (const use of occurrences(model)) {
    const symbol = use.symbol;
    if (use.fileId !== 0 || use.declaration || use.start < range.start || use.end > range.end || symbol.scope.kind === 'global' || symbol.kind === 'macro' || symbol.kind === 'structMember') {
      continue;
    }
    if (symbol.nameRange.start >= range.start && symbol.nameRange.end <= range.end) {
      continue;
    }
    const type = model.semantic.symbolTypes.get(symbol.id);
    const entry = out.get(symbol.id) ?? { name: symbol.name, type: type ? typeName(type) : symbol.typeName, written: false };
    entry.written ||= use.write;
    out.set(symbol.id, entry);
  }
  return [...out.values()];
}

function extractActions(model: SemanticModel, range: Range): CodeAction[] {
  const out: CodeAction[] = [];
  const text = model.text;
  const expression = selectedExpression(model, range);
  const place = enclosingStatement(model, range.start);
  if (!place) {
    return out;
  }
  const functionStart = lineStart(text, place.definition.range.start);
  if (expression) {
    const type = model.semantic.expressions.get(expression.id)!.type;
    if (type.kind !== 'error' && type.kind !== 'void') {
      const source = text.slice(range.start, range.end);
      const name = freshName(model, 'value');
      out.push({ title: 'Extract to local variable', kind: 'refactor.extract', edits: [insert(lineStart(text, place.statement.range.start), `${indentAt(text, place.statement.range.start)}${typeName(type)} ${name} = ${source};\n`), { ...range, text: name }] });
      const fn = freshName(model, 'extracted');
      const params = captured(model, range);
      out.push({
        title: 'Extract to function',
        kind: 'refactor.extract',
        edits: [
          insert(functionStart, `${typeName(type)} ${fn}(${params.map((p) => `${p.type} ${p.name}`).join(', ')})\n{\n    return ${source};\n}\n\n`),
          { ...range, text: `${fn}(${params.map((p) => p.name).join(', ')})` },
        ],
      });
    }
    return out;
  }
  // A run of whole statements.
  const parent = place.statement.parent;
  if (parent?.kind !== 'CompoundStatement') {
    return out;
  }
  const selected = (parent.statements as Statement[]).filter((s) => s.range.start >= range.start && s.range.end <= range.end);
  if (selected.length === 0 || selected[0].range.start !== range.start || selected[selected.length - 1].range.end !== range.end) {
    return out;
  }
  let jumps = false;
  selected.forEach((s) => walk(s, (n) => void (jumps ||= n.kind === 'JumpStatement')));
  // Locals declared in the selection must not be needed after it.
  const escapes = occurrences(model).some((use) => !use.declaration && use.start > range.end && use.symbol.nameRange.start >= range.start && use.symbol.nameRange.end <= range.end);
  if (!jumps && !escapes) {
    const fn = freshName(model, 'extracted');
    const params = captured(model, range);
    const indent = indentAt(text, range.start);
    const body = text
      .slice(range.start, range.end)
      .split('\n')
      .map((line) => `    ${line.startsWith(indent) ? line.slice(indent.length) : line}`)
      .join('\n');
    out.push({
      title: 'Extract to function',
      kind: 'refactor.extract',
      edits: [
        insert(functionStart, `void ${fn}(${params.map((p) => `${p.written ? 'inout ' : ''}${p.type} ${p.name}`).join(', ')})\n{\n${body}\n}\n\n`),
        { ...range, text: `${fn}(${params.map((p) => p.name).join(', ')});` },
      ],
    });
  }
  return out;
}

function symbolActions(model: SemanticModel, offset: number): CodeAction[] {
  const out: CodeAction[] = [];
  const text = model.text;
  const occurrence = occurrenceAt(model, offset);
  const symbol = occurrence?.symbol;
  if (symbol && (symbol.kind === 'variable' || symbol.kind === 'constant') && symbol.scope.kind !== 'global' && symbol.declaration?.kind === 'Declarator') {
    const declarator = symbol.declaration;
    const declaration = declarator.parent;
    const uses = symbol.references.filter((r) => r.fileId === 0);
    if (declarator.initializer && declaration?.kind === 'VariableDeclaration' && declaration.declarators.length === 1 && symbol.writes <= 1 && uses.length > 0 && uses.every((u) => u.access === 'read')) {
      const source = text.slice(declarator.initializer.range.start, declarator.initializer.range.end);
      const simple = ['Identifier', 'Literal', 'CallExpression', 'MemberExpression', 'IndexExpression', 'ParenExpression'].includes(declarator.initializer.kind);
      const whole = lineRange(text, declaration.range.start, declaration.range.end);
      out.push({ title: `Inline variable '${symbol.name}'`, kind: 'refactor.inline', edits: [{ ...whole, text: '' }, ...uses.map((u) => ({ start: u.range.start, end: u.range.end, text: simple ? source : `(${source})` }))] });
    }
  }
  const line = lineRange(text, offset, offset);
  const current = text.slice(line.start, line.end);
  const define = /^([ \t]*)#[ \t]*define[ \t]+(\w+)[ \t]+([-+]?[\d.]+(?:e[-+]?\d+)?u?|true|false)[ \t]*(\r?\n)?$/.exec(current);
  if (define) {
    const value = define[3];
    const type = /true|false/.test(value) ? 'bool' : /u$/.test(value) ? 'uint' : /[.e]/.test(value) ? 'float' : 'int';
    out.push({ title: `Convert '${define[2]}' to a const`, kind: 'refactor.rewrite', edits: [{ ...line, text: `${define[1]}const ${type} ${define[2]} = ${value};${define[4] ?? ''}` }] });
  }
  const constant = /^([ \t]*)const[ \t]+(?:float|int|uint|bool)[ \t]+(\w+)[ \t]*=[ \t]*([-+]?[\w.]+)[ \t]*;[ \t]*(\r?\n)?$/.exec(current);
  if (constant && !nodePath(model, offset).some((n) => n.kind === 'FunctionDefinition')) {
    out.push({ title: `Convert '${constant[2]}' to #define`, kind: 'refactor.rewrite', edits: [{ ...line, text: `${constant[1]}#define ${constant[2]} ${constant[3]}${constant[4] ?? ''}` }] });
  }
  const block = nodePath(model, offset).find((n) => n.kind === 'InterfaceBlock');
  if (block?.kind === 'InterfaceBlock') {
    const names = block.qualifiers.flatMap((q) => (q.kind === 'Qualifier' ? [q.name] : []));
    const type = model.semantic.nodeTypes.get(block.id);
    if (type?.kind === 'struct' && (names.includes('uniform') || names.includes('buffer'))) {
      const layout = layoutOf(type.fields, blockRule(block.qualifiers, names.includes('buffer')));
      const rows = layout.members.map((m) => `// offset ${String(m.offset).padStart(4)}  size ${String(m.size).padStart(4)}  ${typeName(m.type)} ${m.name}`);
      out.push({ title: 'Document the memory layout for host code', kind: 'refactor.rewrite', edits: [insert(lineStart(text, block.range.start), `// ${block.name.name} (${layout.rule}), ${layout.size} bytes\n${rows.join('\n')}\n`)] });
    }
  }
  return out;
}

function setVersion(model: SemanticModel, version: string): TextEdit {
  const line = /^[ \t]*#[ \t]*version[^\n\r]*/m.exec(model.text);
  return line ? { start: line.index, end: line.index + line[0].length, text: `#version ${version}` } : insert(0, `#version ${version}\n`);
}

export function convertToModern(model: SemanticModel): TextEdit[] {
  const tokens = rawTokens(model);
  const edits: TextEdit[] = [setVersion(model, model.analysis.target.api === 'opengles' ? '300 es' : '330 core'), ...replaceStorage(model)];
  tokens.forEach((token, i) => {
    const modern = tokens[i + 1]?.text === '(' ? modernTextureName(token.text) : null;
    if (modern) {
      edits.push({ start: token.start, end: token.end, text: modern });
    }
  });
  if (tokens.some((t) => t.text === 'gl_FragColor')) {
    edits.push(...replaceFragColor(model));
  }
  return edits;
}

export function portToVulkan(model: SemanticModel): TextEdit[] {
  const edits: TextEdit[] = [setVersion(model, '450')];
  const text = model.text;
  const loose: string[] = [];
  let binding = nextBinding(model);
  const next = { in: 0, out: 0 };
  for (const node of model.analysis.ast.declarations) {
    if (node.kind !== 'VariableDeclaration' || !node.typeSpec || node.fileId !== 0) {
      continue;
    }
    const names = node.qualifiers.flatMap((q) => (q.kind === 'Qualifier' ? [q.name] : []));
    const ids = node.qualifiers.flatMap((q) => (q.kind === 'LayoutQualifier' ? q.ids.map((id) => id.name) : []));
    const types = node.declarators.map((d) => model.semantic.nodeTypes.get(d.id));
    const opaque = types.some((t) => t && (t.kind === 'opaque' || (t.kind === 'array' && t.of.kind === 'opaque')));
    const end = text[node.range.end] === ';' ? node.range.end + 1 : node.range.end;
    if (names.includes('uniform') && !opaque) {
      node.declarators.forEach((d, i) => {
        const type = types[i];
        const array = type?.kind === 'array';
        loose.push(`    ${type ? typeName(array ? type.of : type) : node.typeSpec!.name} ${d.name.name}${array ? `[${type.size ?? ''}]` : ''};`);
      });
      edits.push({ start: lineStart(text, node.range.start), end: end + (text[end] === '\n' ? 1 : 0), text: '' });
    } else if (names.includes('uniform') && !ids.includes('binding')) {
      edits.push(insert(node.range.start, `layout(set = 0, binding = ${binding++}) `));
    } else if ((names.includes('in') || names.includes('out')) && !ids.includes('location')) {
      const direction = names.includes('in') ? 'in' : 'out';
      edits.push(insert(node.range.start, `layout(location = ${next[direction]}) `));
      next[direction] += types.reduce((sum, t) => sum + (t ? locationSlots(t) : 1), 0);
    }
  }
  if (loose.length > 0) {
    edits.push(insert(globalInsertionPoint(model), `layout(set = 0, binding = ${binding}, std140) uniform Globals {\n${loose.join('\n')}\n};\n\n`));
  }
  for (const token of rawTokens(model)) {
    const replacement = token.text === 'gl_VertexID' ? 'gl_VertexIndex' : token.text === 'gl_InstanceID' ? 'gl_InstanceIndex' : null;
    if (replacement) {
      edits.push({ start: token.start, end: token.end, text: replacement });
    }
  }
  return edits;
}

export function portToEs(model: SemanticModel): TextEdit[] {
  const fragment = model.analysis.target.stage === 'fragment';
  const version = /^[ \t]*#[ \t]*version[^\n\r]*/m.exec(model.text);
  const header = `#version 310 es${fragment ? '\nprecision highp float;\nprecision highp int;' : ''}`;
  return [version ? { start: version.index, end: version.index + version[0].length, text: header } : insert(0, `${header}\n`)];
}

export function portFromEs(model: SemanticModel): TextEdit[] {
  const edits = [setVersion(model, '460 core')];
  for (const match of model.text.matchAll(/^[ \t]*precision\s+\w+\s+\w+\s*;[ \t]*(\r?\n)?/gm)) {
    edits.push({ start: match.index ?? 0, end: (match.index ?? 0) + match[0].length, text: '' });
  }
  return edits;
}

/** Numbers `layout(location = N)` of one direction consecutively in declaration order. */
export function renumberLocations(model: SemanticModel): TextEdit[] {
  const edits: TextEdit[] = [];
  const next = { in: 0, out: 0 };
  for (const node of model.analysis.ast.declarations) {
    if (node.kind !== 'VariableDeclaration' || node.fileId !== 0) {
      continue;
    }
    const names = node.qualifiers.flatMap((q) => (q.kind === 'Qualifier' ? [q.name] : []));
    const direction = names.includes('in') ? 'in' : names.includes('out') ? 'out' : null;
    const id = node.qualifiers.flatMap((q) => (q.kind === 'LayoutQualifier' ? q.ids : [])).find((i) => i.name === 'location');
    if (direction && id?.value) {
      if (model.text.slice(id.value.range.start, id.value.range.end) !== String(next[direction])) {
        edits.push({ ...id.value.range, text: String(next[direction]) });
      }
      next[direction] += node.declarators.reduce((sum, d) => sum + locationSlots(model.semantic.nodeTypes.get(d.id) ?? { kind: 'error' }), 0) || 1;
    }
  }
  return edits;
}

/** Sorts each run of adjacent single-line `uniform` declarations by name. */
export function sortUniforms(model: SemanticModel): TextEdit[] {
  const edits: TextEdit[] = [];
  for (const match of model.text.matchAll(/(^[ \t]*(layout\s*\([^)]*\)\s*)?uniform[ \t]+[^;{}\n]+;[^\n]*\n){2,}/gm)) {
    const lines = match[0].slice(0, -1).split('\n');
    const name = (line: string): string => /(\w+)\s*(\[[^\]]*\])?\s*(=[^;]*)?;/.exec(line)?.[1] ?? line;
    const sorted = [...lines].sort((a, b) => name(a).localeCompare(name(b), 'en'));
    if (sorted.join('\n') !== lines.join('\n')) {
      edits.push({ start: match.index ?? 0, end: (match.index ?? 0) + match[0].length, text: `${sorted.join('\n')}\n` });
    }
  }
  return edits;
}

function sourceActions(model: SemanticModel): CodeAction[] {
  const out: CodeAction[] = [];
  const target = model.analysis.target;
  const add = (title: string, edits: TextEdit[]): void => {
    if (edits.length > 0) {
      out.push({ title, kind: 'source', edits });
    }
  };
  const legacy = rawTokens(model).some((t) => /^(attribute|varying|gl_FragColor|texture(1D|2D|3D|Cube)(Proj)?(Lod)?)$/.test(t.text));
  if (legacy && target.api !== 'vulkan') {
    add('Convert legacy GLSL to modern GLSL', convertToModern(model));
  }
  if (target.api === 'opengl') {
    add('Port to Vulkan GLSL', portToVulkan(model));
    add('Port to GLSL ES 3.10', portToEs(model));
  }
  if (target.api === 'opengles') {
    add('Port to desktop GLSL', portFromEs(model));
  }
  add('Renumber layout locations', renumberLocations(model));
  add('Sort uniforms', sortUniforms(model));
  return out;
}

export function codeActions(model: SemanticModel, range: Range): CodeAction[] {
  const fixes = model.diagnostics.filter((d) => d.fileId === 0 && d.range.start <= range.end && d.range.end >= range.start).flatMap((d) => quickFixes(model, d));
  const unique = fixes.filter((fix, i) => fixes.findIndex((other) => other.title === fix.title && JSON.stringify(other.edits) === JSON.stringify(fix.edits)) === i);
  const selection = trimmed(model, range);
  return [...unique, ...(selection.end > selection.start ? extractActions(model, selection) : []), ...symbolActions(model, range.start), ...sourceActions(model)];
}
