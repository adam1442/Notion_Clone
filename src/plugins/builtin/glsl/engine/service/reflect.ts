// Interface of a shader as the built-in engine sees it: the fallback reflection table when spirv-cross is absent.
import type { AnyQualifier } from '../ast';
import { blockRule } from '../checker/declarations';
import type { SemanticModel } from '../semantic';
import { layoutOf } from '../types/memory';
import { typeName } from '../types/model';

export interface EngineReflectionRow {
  category: string;
  name: string;
  type: string;
  layout: string;
}

function describe(qualifiers: AnyQualifier[], text: string): { words: string[]; layout: string[] } {
  const words: string[] = [];
  const layout: string[] = [];
  for (const q of qualifiers) {
    if (q.kind === 'Qualifier') words.push(q.name);
    else for (const id of q.ids) layout.push(id.value ? `${id.name}=${text.slice(id.value.range.start, id.value.range.end)}` : id.name);
  }
  return { words, layout };
}

export function reflectShader(model: SemanticModel): EngineReflectionRow[] {
  const rows: EngineReflectionRow[] = [];
  const { text, semantic } = model;
  for (const node of model.analysis.ast.declarations) {
    if (node.kind === 'InterfaceBlock') {
      const { words, layout } = describe(node.qualifiers, text);
      const category = layout.includes('push_constant')
        ? 'Push constants'
        : words.includes('buffer')
          ? 'Storage block'
          : words.includes('uniform')
            ? 'Uniform block'
            : words.includes('in')
              ? 'Input'
              : words.includes('out')
                ? 'Output'
                : null;
      const type = semantic.nodeTypes.get(node.id);
      const struct = type?.kind === 'array' ? type.of : type;
      if (!category || struct?.kind !== 'struct') continue;
      const name = node.name.name;
      const isBuffer = category === 'Uniform block' || category === 'Storage block' || category === 'Push constants';
      const memory = isBuffer ? layoutOf(struct.fields, blockRule(node.qualifiers, words.includes('buffer'))) : null;
      rows.push({ category, name, type: name, layout: [...layout, memory ? `${memory.size} bytes (${memory.rule})` : ''].filter(Boolean).join(' ') });
      if (memory) {
        for (const m of memory.members) rows.push({ category, name: `${name}.${m.name}`, type: typeName(m.type), layout: `offset ${m.offset}` });
      } else {
        for (const field of struct.fields) rows.push({ category, name: `${name}.${field.name}`, type: typeName(field.type), layout: '' });
      }
    } else if (node.kind === 'VariableDeclaration') {
      const { words, layout } = describe(node.qualifiers, text);
      const spec = layout.some((l) => l.startsWith('constant_id'));
      const category = spec ? 'Specialization constant' : words.includes('uniform') ? 'Uniform' : words.includes('in') ? 'Input' : words.includes('out') ? 'Output' : null;
      if (!category) continue;
      for (const d of node.declarators) {
        const type = semantic.nodeTypes.get(d.id);
        rows.push({ category, name: d.name.name, type: type ? typeName(type) : (node.typeSpec?.name ?? '?'), layout: layout.join(' ') });
      }
    }
  }
  return rows;
}
