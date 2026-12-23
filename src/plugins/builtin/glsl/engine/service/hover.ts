// Hover cards and signature help.
import { availabilityStatus, describeAvailability, isDeprecated } from '../catalog/availability';
import { builtinFunctions, signatureText } from '../catalog/builtins';
import type { BuiltinOverload } from '../catalog/builtins';
import { extensionDatabase } from '../catalog/extensions';
import { layoutEntries } from '../catalog/layouts';
import { builtinVariables } from '../catalog/variables';
import { explain } from '../checker/catalog';
import { blockRule } from '../checker/declarations';
import { keywordStatus } from '../keywords';
import type { SemanticModel } from '../semantic';
import { layoutOf } from '../types/memory';
import type { LayoutRule } from '../types/memory';
import { builtinType, typeName } from '../types/model';
import type { GType } from '../types/model';
import { conversionRank } from '../types/rules';
import { commentAt, describeSymbol, docCommentBefore, isWord, nodePath, occurrenceAt, rawTokens, tokenIndexBefore, typeSymbol } from './common';
import type { Range } from './common';

export interface Hover {
  range: Range;
  /** Markdown sections. */
  contents: string[];
}

const code = (text: string): string => `\`\`\`glsl\n${text}\n\`\`\``;

export function layoutTable(model: SemanticModel, type: GType, rule: LayoutRule): string {
  if (type.kind !== 'struct') {
    return '';
  }
  const layout = layoutOf(type.fields, rule);
  const rows = layout.members.map((m) => `| ${m.name} | ${typeName(m.type)} | ${m.offset} | ${m.size}${m.arrayStride ? ` (stride ${m.arrayStride})` : ''} |`);
  return [`**${rule} layout** — size ${layout.size} bytes, alignment ${layout.align}`, '', '| member | type | offset | size |', '|---|---|---|---|', ...rows].join('\n');
}

function ruleOf(model: SemanticModel, blockName: string): LayoutRule | null {
  const block = model.analysis.ast.declarations.find((d) => d.kind === 'InterfaceBlock' && d.name.name === blockName);
  if (block?.kind !== 'InterfaceBlock') {
    return null;
  }
  const names = block.qualifiers.flatMap((q) => (q.kind === 'Qualifier' ? [q.name] : []));
  return names.includes('uniform') || names.includes('buffer') ? blockRule(block.qualifiers, names.includes('buffer')) : null;
}

function builtinHover(model: SemanticModel, name: string, overloads: readonly BuiltinOverload[], chosen?: BuiltinOverload): string[] {
  const target = model.analysis.target;
  const usable = overloads.filter((o) => availabilityStatus(o.availability, target) === 'ok');
  const first = chosen ?? usable[0] ?? overloads[0];
  const list = [first, ...(usable.length ? usable : overloads).filter((o) => o !== first)];
  const shown = list.slice(0, 8).map(signatureText).join('\n') + (list.length > 8 ? `\n// … ${list.length - 8} more overloads` : '');
  const out = [code(shown), first.doc, `**Available in** ${describeAvailability(first.availability)}`];
  if (isDeprecated(first.availability, target)) {
    out.push('⚠ Deprecated');
  }
  if (usable.length === 0) {
    out.push(`⚠ Not available in this ${target.stage} shader (version ${target.version})`);
  }
  out.push(`[Reference page for ${name}](${first.url})`);
  return out;
}

function numberHover(text: string): string | null {
  const integer = /^(0x[0-9a-f]+|0[0-7]+|\d+)(u?)$/i.exec(text);
  if (integer) {
    const value = integer[1].startsWith('0') && !/^0x/i.test(integer[1]) && integer[1].length > 1 ? parseInt(integer[1], 8) : Number(integer[1]);
    return `${integer[2] ? 'uint' : 'int'} — ${value} = 0x${value.toString(16).toUpperCase()} = 0b${value.toString(2)}`;
  }
  if (/^(\d+\.\d*|\.\d+|\d+(\.\d*)?e[-+]?\d+)(f|lf|hf)?$/i.test(text)) {
    return `${/lf$/i.test(text) ? 'double' : /hf$/i.test(text) ? 'float16_t' : 'float'} — ${parseFloat(text)}`;
  }
  return null;
}

export function hoverAt(model: SemanticModel, offset: number): Hover | null {
  const tokens = rawTokens(model);
  const index = tokenIndexBefore(tokens, offset + 1);
  let token = tokens[index];
  if (token && offset === token.start && !isWord(token) && tokens[index - 1]?.end === offset) {
    token = tokens[index - 1];
  }
  if (!token || offset > token.end || commentAt(model, offset)) {
    return null;
  }
  const diagnostics = model.diagnostics.filter((d) => d.fileId === 0 && offset >= d.range.start && offset <= d.range.end && d.range.end > d.range.start);
  const explanations = [...new Set(diagnostics.map((d) => d.code))].flatMap((c) => explain(c) ?? []);
  const make = (range: Range, contents: string[]): Hover => ({ range, contents: [...contents.filter(Boolean), ...explanations] });
  const range = { start: token.start, end: token.end };
  const target = model.analysis.target;

  if (token.kind === 'directive') {
    const extension = /#\s*extension\s+(GL_\w+)/.exec(token.text);
    if (extension) {
      const info = extensionDatabase().get(extension[1]);
      if (!info) {
        return make(range, [`**${extension[1]}** — not in the extension catalog`]);
      }
      const enables = [...info.functions, ...info.variables, ...info.layouts];
      return make(range, [`**${info.name}** (${info.vendor})`, info.doc, enables.length ? `Enables: ${enables.slice(0, 20).join(', ')}${enables.length > 20 ? ` and ${enables.length - 20} more` : ''}` : '', `[Specification](${info.url})`]);
    }
    if (/#\s*version/.test(token.text)) {
      return make(range, [`**#version** — this shader is compiled as ${target.api === 'opengles' ? 'GLSL ES' : target.api === 'vulkan' ? 'Vulkan GLSL' : 'GLSL'} ${target.version} ${target.profile}`]);
    }
  }

  const word = /[A-Za-z_]\w*/g;
  // Inside directive lines, hover the word under the caret.
  const local = token.kind === 'directive' ? [...token.text.matchAll(word)].find((m) => offset >= token.start + (m.index ?? 0) && offset <= token.start + (m.index ?? 0) + m[0].length) : null;
  const name = local ? local[0] : token.text;
  const nameRange = local ? { start: token.start + (local.index ?? 0), end: token.start + (local.index ?? 0) + name.length } : range;

  const occurrence = occurrenceAt(model, offset);
  if (occurrence) {
    const symbol = occurrence.symbol;
    const contents = [code(describeSymbol(model, symbol))];
    const value = model.semantic.constValues.get(symbol.id);
    if (value !== undefined) {
      contents.push(`Value: \`${Array.isArray(value) ? value.join(', ') : value}\``);
    }
    if (symbol.fileId === 0 && symbol.declaration) {
      contents.push(docCommentBefore(model.text, symbol.declaration.range.start));
    }
    if (symbol.kind === 'macro') {
      const use = model.analysis.pre.macroUses.find((u) => u.fileId === 0 && offset >= u.range.start && offset <= u.range.end);
      if (use) {
        const expansion = model.analysis.pre.tokens.filter((t) => t.fileId === 0 && t.origin && t.start === use.range.start).map((t) => t.text);
        contents.push(expansion.length ? `Expands to:\n${code(expansion.join(' '))}` : '');
      }
    }
    const type = model.semantic.symbolTypes.get(symbol.id);
    const element = type?.kind === 'array' ? type.of : type;
    if (element?.kind === 'struct') {
      const owner = typeSymbol(model, element);
      const rule = owner?.kind === 'interfaceBlock' ? ruleOf(model, owner.name) : symbol.kind === 'struct' ? 'std140' : null;
      if (rule) {
        contents.push(layoutTable(model, element, rule));
      }
    }
    if (symbol.parent) {
      const owner = model.semantic.symbolTypes.get(symbol.parent.id);
      const rule = symbol.parent.kind === 'interfaceBlock' ? ruleOf(model, symbol.parent.name) : null;
      if (owner?.kind === 'struct' && rule) {
        const member = layoutOf(owner.fields, rule).members.find((m) => m.name === symbol.name);
        contents.push(member ? `${rule}: offset ${member.offset}, size ${member.size}` : '');
      }
    }
    return make({ start: occurrence.start, end: occurrence.end }, contents);
  }

  const path = nodePath(model, offset);
  const node = path[path.length - 1];
  if (node?.kind === 'Identifier' && node.parent?.kind === 'MemberExpression' && node.parent.property === node) {
    const info = model.semantic.expressions.get(node.parent.id);
    if (info?.swizzle) {
      return make(nameRange, [code(`.${name} → ${typeName(info.type)}`), 'Swizzle']);
    }
  }
  const layout = path.find((n) => n.kind === 'LayoutId' && n.name === name);
  const entry = layout ? layoutEntries().get(name) : undefined;
  if (entry) {
    return make(nameRange, [code(`layout(${name}${entry.value === 'int' ? ' = N' : ''})`), entry.doc, `**Available in** ${describeAvailability(entry.availability)}`]);
  }
  const overloads = builtinFunctions().get(name);
  const followedByParen = tokens[index + 1]?.text === '(';
  if (overloads && (followedByParen || token.kind === 'directive')) {
    const call = [...path].reverse().find((n) => n.kind === 'CallExpression');
    return make(nameRange, builtinHover(model, name, overloads, call ? model.semantic.calls.get(call.id)?.builtin : undefined));
  }
  const variants = builtinVariables().get(name);
  if (variants) {
    const variable = variants.find((v) => availabilityStatus(v.availability, target) === 'ok') ?? variants[0];
    return make(nameRange, [code(`${variable.qualifier} ${variable.typeName} ${name}${variable.value !== undefined ? ` = ${variable.value}` : ''}`), variable.doc, `**Available in** ${describeAvailability(variable.availability)}`, `[Reference](${variable.url})`]);
  }
  const number = numberHover(name);
  if (number) {
    return make(nameRange, [number]);
  }
  if (builtinType(name)) {
    return make(nameRange, [code(name), 'Built-in type']);
  }
  if (keywordStatus(name, target) === 'keyword') {
    return make(nameRange, [`\`${name}\` — keyword`]);
  }
  return explanations.length ? make(range, []) : null;
}

// --- signature help ---------------------------------------------------------------------------------------------------

export interface SignatureInformation {
  label: string;
  /** `[start, end]` offsets of each parameter inside `label`. */
  parameters: Array<[number, number]>;
  documentation: string;
}

export interface SignatureHelp {
  signatures: SignatureInformation[];
  activeSignature: number;
  activeParameter: number;
}

function signature(name: string, params: string[], returnType: string, documentation: string): SignatureInformation {
  let label = `${returnType ? `${returnType} ` : ''}${name}(`;
  const parameters: Array<[number, number]> = [];
  params.forEach((param, i) => {
    label += i ? ', ' : '';
    parameters.push([label.length, label.length + param.length]);
    label += param;
  });
  return { label: `${label})`, parameters, documentation };
}

export function signatureAt(model: SemanticModel, offset: number): SignatureHelp | null {
  if (commentAt(model, offset)) {
    return null;
  }
  const tokens = rawTokens(model);
  let depth = 0;
  const commas: number[] = [];
  let open = -1;
  for (let i = tokenIndexBefore(tokens, offset); i >= 0; i--) {
    const t = tokens[i].text;
    if (t === ')' || t === ']' || (t === '}' && depth >= 0)) {
      depth++;
    } else if (t === '(' || t === '[' || t === '{') {
      if (depth === 0) {
        if (t !== '(') {
          if (t === '{') {
            return null;
          }
          commas.length = 0;
          continue;
        }
        open = i;
        break;
      }
      depth--;
    } else if (t === ',' && depth === 0) {
      commas.push(tokens[i].start);
    } else if (t === ';' && depth === 0) {
      return null;
    }
  }
  if (open < 1) {
    return null;
  }
  let nameIndex = open - 1;
  // `float[3](...)`
  while (tokens[nameIndex]?.text === ']') {
    while (nameIndex > 0 && tokens[nameIndex].text !== '[') {
      nameIndex--;
    }
    nameIndex--;
  }
  const name = tokens[nameIndex]?.text ?? '';
  if (!isWord(tokens[nameIndex]) || ['if', 'for', 'while', 'switch', 'return', 'layout'].includes(name)) {
    return null;
  }
  // Types of the arguments already written, from the semantic model.
  const typed: Array<GType | null> = [];
  const boundaries = [tokens[open].end, ...commas.reverse()];
  const call = [...nodePath(model, offset)].reverse().find((n) => n.kind === 'CallExpression' && n.range.start <= tokens[nameIndex].start);
  if (call?.kind === 'CallExpression') {
    for (const arg of call.args.slice(0, commas.length)) {
      typed.push(model.semantic.expressions.get(arg.id)?.type ?? null);
    }
  }
  const activeParameter = boundaries.length - 1;
  const signatures: SignatureInformation[] = [];
  const params: GType[][] = [];
  const symbol = model.analysis.bind.globalScope.symbols.get(name);
  if (symbol?.kind === 'function') {
    for (const f of model.semantic.functions.get(symbol.id) ?? []) {
      signatures.push(signature(name, f.params.map((p, i) => [f.qualifiers[i], typeName(p), f.paramNames[i]].filter(Boolean).join(' ')), typeName(f.returnType), ''));
      params.push(f.params);
    }
  }
  if (symbol?.kind === 'struct') {
    const type = model.semantic.symbolTypes.get(symbol.id);
    if (type?.kind === 'struct') {
      signatures.push(signature(name, type.fields.map((f) => `${typeName(f.type)} ${f.name}`), '', 'Struct constructor'));
      params.push(type.fields.map((f) => f.type));
    }
  }
  const constructed = builtinType(name);
  if (constructed && constructed.kind === 'vector') {
    const scalarName = typeName({ kind: 'scalar', scalar: constructed.scalar });
    const forms = [[`${scalarName} value`], Array.from({ length: constructed.size }, (_, i) => `${scalarName} ${'xyzw'[i]}`)];
    if (constructed.size > 2) {
      forms.push([`${typeName({ ...constructed, size: constructed.size - 1 })} v`, `${scalarName} last`]);
    }
    forms.forEach((form) => signatures.push(signature(name, form, '', 'Constructor')));
  } else if (constructed && constructed.kind === 'matrix') {
    const column = typeName({ kind: 'vector', scalar: constructed.scalar, size: constructed.rows });
    signatures.push(signature(name, ['float diagonal'], '', 'Constructor'), signature(name, Array.from({ length: constructed.cols }, (_, i) => `${column} column${i}`), '', 'Constructor'));
  } else if (constructed && constructed.kind === 'scalar') {
    signatures.push(signature(name, ['value'], '', 'Conversion'));
  }
  if (!symbol) {
    for (const overload of builtinFunctions().get(name) ?? []) {
      if (availabilityStatus(overload.availability, model.analysis.target) === 'ok') {
        signatures.push(signature(name, overload.params.map((p) => `${p.qualifier === 'in' ? '' : `${p.qualifier} `}${p.typeName} ${p.name}`), overload.returnTypeName, overload.doc));
        params.push(overload.params.map((p) => p.type));
      }
    }
  }
  if (signatures.length === 0) {
    return null;
  }
  let activeSignature = 0;
  let bestScore = -Infinity;
  signatures.forEach((s, i) => {
    let score = s.parameters.length > activeParameter ? 0 : -1000;
    typed.forEach((type, k) => {
      const param = params[i]?.[k];
      if (type && param) {
        const rank = conversionRank(type, param, model.analysis.target);
        score += rank === null ? -100 : 10 - rank;
      }
    });
    if (score > bestScore) {
      bestScore = score;
      activeSignature = i;
    }
  });
  return { signatures, activeSignature, activeParameter };
}
