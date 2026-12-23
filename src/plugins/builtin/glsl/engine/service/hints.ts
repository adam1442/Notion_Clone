// Inlay hints and color decorators.
import { walk } from '../ast';
import { blockRule } from '../checker/declarations';
import type { SemanticModel } from '../semantic';
import { layoutOf } from '../types/memory';
import { typeName } from '../types/model';
import type { Range, TextEdit } from './common';

export interface InlayHint {
  offset: number;
  label: string;
  kind: 'parameter' | 'conversion' | 'layout' | 'localSize' | 'define' | 'arrayLength';
  /** Hint goes before the text at `offset` (true) or after it. */
  before: boolean;
}

export type InlayOptions = Partial<Record<InlayHint['kind'], boolean>>;

export function inlayHints(model: SemanticModel, range?: Range, options: InlayOptions = {}): InlayHint[] {
  const out: InlayHint[] = [];
  const add = (offset: number, label: string, kind: InlayHint['kind'], before: boolean): void => {
    if (options[kind] !== false && (!range || (offset >= range.start && offset <= range.end))) {
      out.push({ offset, label, kind, before });
    }
  };
  const { semantic, analysis } = model;
  walk(analysis.ast, (node) => {
    if (node.fileId !== 0) {
      return undefined;
    }
    if (node.kind === 'CallExpression') {
      const call = semantic.calls.get(node.id);
      if (call && (call.kind === 'builtin' || call.kind === 'user') && node.args.length > 0) {
        node.args.forEach((arg, i) => {
          const name = call.paramNames[i];
          const written = arg.kind === 'Identifier' ? arg.name : arg.kind === 'MemberExpression' ? arg.property.name : '';
          // Single-letter parameter names of math built-ins carry no information.
          const trivial = !name || (call.kind === 'builtin' && name.length === 1) || (node.args.length === 1 && call.kind === 'builtin');
          if (!trivial && written.toLowerCase() !== name.toLowerCase()) {
            add(arg.range.start, `${name}:`, 'parameter', true);
          }
        });
      }
      if (node.callee.kind === 'MemberExpression' && typeof semantic.expressions.get(node.id)?.value === 'number') {
        add(node.range.end, `= ${semantic.expressions.get(node.id)!.value}`, 'arrayLength', false);
      }
    } else if (node.kind === 'InterfaceBlock') {
      const names = node.qualifiers.flatMap((q) => (q.kind === 'Qualifier' ? [q.name] : []));
      const type = semantic.nodeTypes.get(node.id);
      if (type?.kind === 'struct' && (names.includes('uniform') || names.includes('buffer'))) {
        const layout = layoutOf(type.fields, blockRule(node.qualifiers, names.includes('buffer')));
        const declarators = node.members.flatMap((m) => m.declarators);
        declarators.forEach((d, i) => {
          const member = layout.members[i];
          if (member) {
            add(d.range.end, `offset ${member.offset}, size ${member.size}`, 'layout', false);
          }
        });
      }
    } else if (node.kind === 'VariableDeclaration') {
      if (!node.typeSpec && semantic.localSize && node.qualifiers.some((q) => q.kind === 'LayoutQualifier' && q.ids.some((id) => id.name.startsWith('local_size')))) {
        const [x, y, z] = semantic.localSize;
        add(node.range.end, `${x * y * z} invocations`, 'localSize', false);
      }
      for (const d of node.declarators) {
        const type = semantic.nodeTypes.get(d.id);
        const unsized = d.arraySizes.some((a) => !a.size) || node.typeSpec?.arraySizes.some((a) => !a.size);
        if (d.initializer && unsized && type?.kind === 'array' && type.size !== null) {
          add(d.name.range.end, `${type.size}`, 'arrayLength', false);
        }
      }
    }
    return undefined;
  });
  for (const conversion of semantic.conversions) {
    const node = conversion.node;
    if (node.fileId === 0 && !(node.kind === 'Literal' && conversion.to.kind !== 'scalar')) {
      add(node.range.start, `${typeName(conversion.to)}⟵`, 'conversion', true);
    }
  }
  for (const use of analysis.pre.macroUses) {
    const macro = use.definition;
    if (use.fileId === 0 && !macro.params && macro.body.length === 1 && /^\d/.test(macro.body[0].text) && !macro.name.startsWith('GL_') && !macro.name.startsWith('__')) {
      add(use.range.end, `= ${macro.body[0].text}`, 'define', false);
    }
  }
  return out.sort((a, b) => a.offset - b.offset);
}

export interface ColorDecorator extends Range {
  red: number;
  green: number;
  blue: number;
  alpha: number;
}

const FLOAT = String.raw`\s*(\d+\.?\d*|\.\d+)f?\s*`;

export function colors(model: SemanticModel): ColorDecorator[] {
  const out: ColorDecorator[] = [];
  const text = model.text;
  // Blank out comments so constructors inside them are not decorated.
  const code = text.replace(/\/\/[^\n]*|\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' '));
  for (const match of code.matchAll(new RegExp(String.raw`\bvec([34])\s*\(${FLOAT},${FLOAT},${FLOAT}(?:,${FLOAT})?\)`, 'g'))) {
    const size = Number(match[1]);
    const values = match.slice(2, 2 + size).map((v) => (v === undefined ? NaN : Number(v)));
    if (values.every((v) => v >= 0 && v <= 1)) {
      const start = match.index ?? 0;
      out.push({ start, end: start + match[0].length, red: values[0], green: values[1], blue: values[2], alpha: size === 4 ? values[3] : 1 });
    }
  }
  for (const match of text.matchAll(/(\/\/[^\n]*|\/\*[\s\S]*?\*\/|"[^"\n]*")/g)) {
    for (const hex of match[0].matchAll(/#([0-9a-fA-F]{8}|[0-9a-fA-F]{6})\b/g)) {
      const start = (match.index ?? 0) + (hex.index ?? 0);
      const channel = (i: number): number => parseInt(hex[1].slice(i, i + 2), 16) / 255;
      out.push({ start, end: start + hex[0].length, red: channel(0), green: channel(2), blue: channel(4), alpha: hex[1].length === 8 ? channel(6) : 1 });
    }
  }
  return out.sort((a, b) => a.start - b.start);
}

/** Rewrites a decorated color in the literal style that was there (`0.5`, `.5`, `1.`). */
export function colorPresentations(model: SemanticModel, range: Range, color: { red: number; green: number; blue: number; alpha: number }): TextEdit[] {
  const original = model.text.slice(range.start, range.end);
  const channels = [color.red, color.green, color.blue, color.alpha];
  if (original.startsWith('#')) {
    const count = original.length === 9 || color.alpha < 1 ? 4 : 3;
    const hex = channels.slice(0, count).map((c) => Math.round(c * 255).toString(16).padStart(2, '0')).join('');
    return [{ ...range, text: `#${hex.toUpperCase()}` }];
  }
  const leadingZero = !/[(,]\s*\.\d/.test(original);
  const trailingDot = /\d\.\s*[,)]/.test(original);
  const number = (value: number): string => {
    let text = String(Math.round(value * 1000) / 1000);
    if (!text.includes('.')) {
      text += trailingDot ? '.' : '.0';
    } else if (!leadingZero) {
      text = text.replace(/^0\./, '.');
    }
    return text;
  };
  const four = original.startsWith('vec4') || color.alpha < 1;
  return [{ ...range, text: `${four ? 'vec4' : 'vec3'}(${channels.slice(0, four ? 4 : 3).map(number).join(', ')})` }];
}
