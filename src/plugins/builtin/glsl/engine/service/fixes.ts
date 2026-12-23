// Quick fixes: editor-neutral edits derived from a diagnostic.
import { walk } from '../ast';
import type { Node } from '../ast';
import type { Diagnostic } from '../diagnostics';
import type { SemanticModel } from '../semantic';
import { builtinType, scalarOf, typeName } from '../types/model';
import type { GType } from '../types/model';
import { nodePath, rawTokens, tokenIndexBefore } from './common';
import type { TextEdit } from './common';
import { nextBinding, nextLocation } from './completion';

export interface CodeAction {
  title: string;
  kind: 'quickfix' | 'refactor.extract' | 'refactor.inline' | 'refactor.rewrite' | 'source';
  edits: TextEdit[];
  diagnosticCode?: string;
  preferred?: boolean;
}

const insert = (offset: number, text: string): TextEdit => ({ start: offset, end: offset, text });

export const lineStart = (text: string, offset: number): number => text.lastIndexOf('\n', offset - 1) + 1;
export const indentAt = (text: string, offset: number): string => /^[ \t]*/.exec(text.slice(lineStart(text, offset)))![0];

export function lineRange(text: string, start: number, end: number): { start: number; end: number } {
  const next = text.indexOf('\n', end);
  return { start: lineStart(text, start), end: next < 0 ? text.length : next + 1 };
}

/** Offset just after the `#version` / `#extension` header. */
export function headerEnd(model: SemanticModel): number {
  let end = 0;
  for (const match of model.text.matchAll(/^[ \t]*#[ \t]*(version|extension)\b[^\n]*(\n|$)/gm)) {
    end = (match.index ?? 0) + match[0].length;
  }
  return end;
}

export function addExtension(model: SemanticModel, name: string): TextEdit {
  const at = headerEnd(model);
  const prefix = at > 0 && model.text[at - 1] !== '\n' ? '\n' : '';
  return insert(at, `${prefix}#extension ${name} : require\n`);
}

/** Before the first function, where globals go. */
export function globalInsertionPoint(model: SemanticModel): number {
  const first = model.analysis.ast.declarations.find((d) => d.fileId === 0 && (d.kind === 'FunctionDefinition' || d.kind === 'FunctionPrototype'));
  return first ? lineStart(model.text, first.range.start) : model.text.length;
}

export function defaultValue(type: GType): string {
  if (type.kind === 'scalar') {
    return type.scalar === 'bool' ? 'false' : type.scalar === 'uint' ? '0u' : type.scalar.startsWith('float') || type.scalar === 'double' ? '0.0' : '0';
  }
  if (type.kind === 'vector' || type.kind === 'matrix') {
    return `${typeName(type)}(${defaultValue({ kind: 'scalar', scalar: type.scalar })})`;
  }
  if (type.kind === 'struct') {
    return `${type.name}(${type.fields.map((f) => defaultValue(f.type)).join(', ')})`;
  }
  if (type.kind === 'array') {
    return `${typeName(type)}(${Array.from({ length: type.size ?? 1 }, () => defaultValue(type.of)).join(', ')})`;
  }
  return '0';
}

function nodeAt(model: SemanticModel, d: Diagnostic, predicate: (node: Node) => boolean): Node | null {
  let found: Node | null = null;
  walk(model.analysis.ast, (node) => {
    if (node.fileId === 0 && node.range.start === d.range.start && node.range.end === d.range.end && predicate(node)) {
      found ??= node;
    }
    return undefined;
  });
  return found;
}

/** Name for a new symbol that nothing in the file uses yet. */
export function freshName(model: SemanticModel, base: string): string {
  let name = base;
  for (let i = 2; new RegExp(`\\b${name}\\b`).test(model.text); i++) {
    name = `${base}${i}`;
  }
  return name;
}

/** Replaces every use of a legacy colour output by a declared `out`. */
export function replaceFragColor(model: SemanticModel): TextEdit[] {
  const uses = rawTokens(model).filter((t) => t.text === 'gl_FragColor');
  const name = freshName(model, 'fragColor');
  return [insert(globalInsertionPoint(model), `out vec4 ${name};\n\n`), ...uses.map((t) => ({ start: t.start, end: t.end, text: name }))];
}

export function replaceStorage(model: SemanticModel): TextEdit[] {
  const stage = model.analysis.target.stage;
  return rawTokens(model)
    .filter((t) => t.text === 'attribute' || t.text === 'varying')
    .map((t) => ({ start: t.start, end: t.end, text: t.text === 'attribute' ? 'in' : stage === 'fragment' ? 'in' : 'out' }));
}

export function modernTextureName(name: string): string | null {
  const match = /^(texture|shadow)(1D|2D|3D|Cube|2DRect)(Proj)?(Lod)?$/.exec(name);
  return match ? `texture${match[3] ?? ''}${match[4] ?? ''}` : null;
}

export function quickFixes(model: SemanticModel, d: Diagnostic): CodeAction[] {
  if (d.fileId !== 0) {
    return [];
  }
  const text = model.text;
  const target = model.analysis.target;
  const written = text.slice(d.range.start, d.range.end);
  const out: CodeAction[] = [];
  const fix = (title: string, edits: TextEdit[], preferred = false): void => {
    out.push({ title, kind: 'quickfix', edits, diagnosticCode: d.code, preferred });
  };
  const data = d.data ?? {};

  switch (d.code) {
    case 'GLSL1100': {
      const version = target.api === 'opengles' ? '300 es' : target.api === 'vulkan' ? '450' : '460 core';
      fix(`Add '#version ${version}'`, [insert(0, `#version ${version}\n`)], true);
      break;
    }
    case 'GLSL1003': {
      const expected = /expected '([;)\]}])'/i.exec(d.message)?.[1];
      const tokens = rawTokens(model);
      const previous = tokens[tokenIndexBefore(tokens, d.range.start)];
      if (expected && previous) {
        fix(`Insert '${expected}'`, [insert(previous.end, expected)], true);
      }
      break;
    }
    case 'GLSL5002':
      if (data.extension) {
        fix(`Add '#extension ${data.extension} : require'`, [addExtension(model, String(data.extension))], true);
      }
      break;
    case 'GLSL5001':
      if (Number(data.version) > 0) {
        const version = model.analysis.pre.version.range;
        const line = /^[ \t]*#[ \t]*version[^\n\r]*/m.exec(text);
        const profile = target.api === 'opengles' ? ' es' : Number(data.version) >= 150 ? ' core' : '';
        if (version && line) {
          fix(`Change to '#version ${data.version}${profile}'`, [{ start: line.index, end: line.index + line[0].length, text: `#version ${data.version}${profile}` }]);
        }
      }
      break;
    case 'GLSL5003':
    case 'GLSL5004':
    case 'GLSL5006': {
      const modern = modernTextureName(written);
      if (modern) {
        fix(`Replace '${written}' with '${modern}'`, [{ ...d.range, text: modern }], true);
      } else if (written === 'gl_FragColor') {
        fix("Declare 'out vec4 fragColor' and use it", replaceFragColor(model), true);
      } else if (written === 'attribute' || written === 'varying') {
        fix("Replace 'attribute' / 'varying' with 'in' / 'out'", replaceStorage(model), true);
      } else if (written === 'gl_VertexID' && target.api === 'vulkan') {
        fix("Use 'gl_VertexIndex'", [{ ...d.range, text: 'gl_VertexIndex' }], true);
      } else if (written === 'gl_InstanceID' && target.api === 'vulkan') {
        fix("Use 'gl_InstanceIndex'", [{ ...d.range, text: 'gl_InstanceIndex' }], true);
      }
      break;
    }
    case 'GLSL4009':
      fix("Add 'precision highp float;'", [insert(headerEnd(model), 'precision highp float;\n')], true);
      break;
    case 'GLSL4002': {
      const declaration = nodePath(model, d.range.start).find((n) => n.kind === 'VariableDeclaration');
      const storage = declaration?.kind === 'VariableDeclaration' ? declaration.qualifiers.find((q) => q.kind === 'Qualifier' && ['in', 'out', 'varying'].includes(q.name)) : undefined;
      if (storage) {
        fix("Qualify with 'flat'", [insert(storage.range.start, 'flat ')], true);
      }
      break;
    }
    case 'GLSL4015': {
      const declaration = nodePath(model, d.range.start).find((n) => n.kind === 'VariableDeclaration' || n.kind === 'InterfaceBlock');
      if (declaration?.kind === 'VariableDeclaration' || declaration?.kind === 'InterfaceBlock') {
        const names = declaration.qualifiers.flatMap((q) => (q.kind === 'Qualifier' ? [q.name] : []));
        const layout = data.need === 'binding' ? `set = 0, binding = ${nextBinding(model)}` : `location = ${nextLocation(model, names.includes('out') ? 'out' : 'in')}`;
        const existing = declaration.qualifiers.find((q) => q.kind === 'LayoutQualifier');
        const open = existing ? text.indexOf('(', existing.range.start) + 1 : -1;
        fix(`Add 'layout(${layout})'`, [existing ? insert(open, `${layout}, `) : insert(declaration.range.start, `layout(${layout}) `)], true);
      }
      break;
    }
    case 'GLSL3001': {
      const node = nodeAt(model, d, () => true);
      const to = builtinType(String(data.to));
      if (node?.kind === 'Literal' && node.literalType === 'int' && to && scalarOf(to) === 'float' && to.kind === 'scalar') {
        fix(`Write '${written}.0'`, [{ ...d.range, text: `${written}.0` }], true);
      } else if (to && (to.kind === 'scalar' || to.kind === 'vector' || to.kind === 'matrix')) {
        fix(`Convert with '${data.to}(…)'`, [insert(d.range.start, `${data.to}(`), insert(d.range.end, ')')]);
      }
      break;
    }
    case 'GLSL3002': {
      const node = nodeAt(model, d, (n) => n.kind === 'BinaryExpression');
      if (node?.kind === 'BinaryExpression') {
        for (const operand of [node.left, node.right]) {
          if (operand.kind === 'Literal' && operand.literalType === 'int') {
            fix(`Write '${operand.raw}.0'`, [{ ...operand.range, text: `${operand.raw}.0` }], true);
          }
        }
      }
      break;
    }
    case 'GLSL6005':
      fix(`Make the conversion explicit: ${data.to}(…)`, [insert(d.range.start, `${data.to}(`), insert(d.range.end, ')')]);
      break;
    case 'GLSL2020': {
      const node = nodeAt(model, d, (n) => n.kind === 'Identifier');
      let type: GType | undefined;
      const parent = node?.parent;
      if (parent?.kind === 'AssignmentExpression') {
        type = model.semantic.expressions.get((parent.left === node ? parent.right : parent.left).id)?.type;
      } else if (parent?.kind === 'BinaryExpression') {
        type = model.semantic.expressions.get((parent.left === node ? parent.right : parent.left).id)?.type;
      } else if (parent?.kind === 'Declarator') {
        type = model.semantic.nodeTypes.get(parent.id);
      }
      const name = type && type.kind !== 'error' && type.kind !== 'void' ? typeName(type) : 'float';
      const path = nodePath(model, d.range.start);
      const block = path.map((n) => n.kind).lastIndexOf('CompoundStatement');
      const statement = block >= 0 ? path[block + 1] : undefined;
      if (statement) {
        const init = defaultValue(builtinType(name) ?? { kind: 'scalar', scalar: 'float' });
        fix(`Declare local '${name} ${written}'`, [insert(lineStart(text, statement.range.start), `${indentAt(text, statement.range.start)}${name} ${written} = ${init};\n`)], true);
      }
      fix(`Declare 'uniform ${name} ${written}'`, [insert(globalInsertionPoint(model), target.api === 'vulkan' ? `layout(set = 0, binding = ${nextBinding(model)}) uniform U_${written} { ${name} ${written}; };\n\n` : `uniform ${name} ${written};\n\n`)]);
      if (target.stage !== 'compute') {
        fix(`Declare 'in ${name} ${written}'`, [insert(globalInsertionPoint(model), `layout(location = ${nextLocation(model, 'in')}) in ${name} ${written};\n\n`)]);
      }
      break;
    }
    case 'GLSL2022': {
      const symbol = model.analysis.bind.globalScope.symbols.get(written);
      const definition = symbol?.overloads[0]?.definition;
      if (definition) {
        const head = text.slice(definition.prototype.range.start, definition.body.range.start).trim().replace(/;$/, '');
        fix(`Add a prototype for '${written}'`, [insert(globalInsertionPoint(model), `${head};\n`)], true);
      }
      break;
    }
    case 'GLSL3029':
    case 'GLSL6003': {
      const definition = model.analysis.ast.declarations.find((n) => n.kind === 'FunctionDefinition' && n.prototype.name.range.start === d.range.start);
      if (definition?.kind === 'FunctionDefinition') {
        const type = model.semantic.nodeTypes.get(definition.prototype.returnType.id);
        const close = definition.body.range.end - 1;
        const atLineStart = text.slice(lineStart(text, close), close).trim() === '';
        if (type) {
          const statement = `    return ${defaultValue(type)};\n`;
          fix("Add a final 'return'", [atLineStart ? insert(lineStart(text, close), statement) : insert(close, `\n${statement}`)], true);
        }
      }
      break;
    }
    case 'GLSL6001': {
      const symbol = model.semantic.symbolOf(nodeAt(model, d, (n) => n.kind === 'Identifier')?.id ?? -1);
      const type = symbol ? model.semantic.symbolTypes.get(symbol.id) : undefined;
      if (symbol && type) {
        fix(`Initialise '${symbol.name}'`, [insert(symbol.declaration!.range.end, ` = ${defaultValue(type)}`)], true);
      }
      break;
    }
    case 'GLSL6008': {
      const symbol = model.analysis.bind.symbols.find((s) => s.nameRange.start === d.range.start && s.fileId === 0);
      if (symbol) {
        const name = freshName(model, `${symbol.name}Local`);
        const ranges = [symbol.nameRange, ...symbol.references.filter((r) => r.fileId === 0).map((r) => r.range)];
        fix(`Rename to '${name}'`, ranges.map((r) => ({ start: r.start, end: r.end, text: name })), true);
      }
      break;
    }
    case 'GLSL2004': {
      const path = nodePath(model, d.range.start);
      const declaration = path.find((n) => n.kind === 'VariableDeclaration');
      if (declaration?.kind === 'VariableDeclaration' && declaration.declarators.length === 1) {
        const whole = lineRange(text, declaration.range.start, declaration.range.end);
        const alone = text.slice(whole.start, declaration.range.start).trim() === '' && text.slice(declaration.range.end, whole.end).trim().replace(/^;/, '').trim() === '';
        const end = text[declaration.range.end] === ';' ? declaration.range.end + 1 : declaration.range.end;
        fix(`Remove unused '${written}'`, [alone ? { ...whole, text: '' } : { start: declaration.range.start, end, text: '' }]);
      }
      break;
    }
  }
  return out;
}
