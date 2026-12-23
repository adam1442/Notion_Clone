// Checks across the shaders that are linked into one program or pipeline.
import { LIMITS } from '../catalog/variables';
import { interfaceType, layoutValue } from '../checker/declarations';
import type { Diagnostic } from '../diagnostics';
import type { SemanticModel } from '../semantic';
import type { TextRange } from '../source';
import type { ShaderStage } from '../targets';
import { layoutOf } from '../types/memory';
import { typeName } from '../types/model';
import type { GType } from '../types/model';

export interface ProgramDiagnostic extends Diagnostic {
  /** Document key the diagnostic belongs to. */
  file: string;
}

interface Variable {
  name: string;
  type: GType;
  location: number | null;
  range: TextRange;
  signature: string;
}

const PIPELINE: ShaderStage[] = ['vertex', 'tess_control', 'tess_evaluation', 'geometry', 'fragment'];

/** Structural description, so identical declarations in two files compare equal. */
function shape(type: GType): string {
  if (type.kind === 'struct') {
    // Buffer references may point back to themselves.
    if (type.reference) {
      return type.name;
    }
    return `{${type.fields.map((f) => `${f.name}:${shape(f.type)}`).join(';')}}`;
  }
  return type.kind === 'array' ? `${shape(type.of)}[${type.size ?? ''}]` : typeName(type);
}

function collect(model: SemanticModel, storage: 'in' | 'out' | 'uniform'): Variable[] {
  const out: Variable[] = [];
  for (const node of model.analysis.ast.declarations) {
    if ((node.kind !== 'VariableDeclaration' && node.kind !== 'InterfaceBlock') || node.fileId !== 0) {
      continue;
    }
    const names = node.qualifiers.flatMap((q) => (q.kind === 'Qualifier' ? [q.name] : []));
    const matches = names.includes(storage) || (storage === 'uniform' ? names.includes('buffer') : names.includes('varying') && (storage === 'in') === (model.analysis.target.stage === 'fragment'));
    if (!matches) {
      continue;
    }
    const location = layoutValue(model.semantic, node.qualifiers, 'location');
    const strip = (type: GType): GType => (storage === 'uniform' ? type : interfaceType(model.semantic, type, storage, names.includes('patch')));
    if (node.kind === 'InterfaceBlock') {
      const type = model.semantic.nodeTypes.get(node.id) ?? { kind: 'error' as const };
      out.push({ name: node.name.name, type, location, range: node.name.range, signature: shape(type) });
    } else {
      for (const d of node.declarators) {
        const type = strip(model.semantic.nodeTypes.get(d.id) ?? { kind: 'error' });
        out.push({ name: d.name.name, type, location, range: d.name.range, signature: shape(type) });
      }
    }
  }
  return out.filter((v) => !v.name.startsWith('gl_'));
}

export function analyzeProgram(models: readonly SemanticModel[]): ProgramDiagnostic[] {
  const out: ProgramDiagnostic[] = [];
  const report = (model: SemanticModel, code: string, message: string, range: TextRange, severity: Diagnostic['severity'] = 'error'): void => {
    out.push({ file: model.analysis.documentKey, code, message, range, fileId: 0, severity });
  };
  const ordered = models.filter((m) => PIPELINE.includes(m.analysis.target.stage)).sort((a, b) => PIPELINE.indexOf(a.analysis.target.stage) - PIPELINE.indexOf(b.analysis.target.stage));
  for (let i = 1; i < ordered.length; i++) {
    const producer = ordered[i - 1];
    const consumer = ordered[i];
    const outputs = collect(producer, 'out');
    for (const input of collect(consumer, 'in')) {
      const match = input.location !== null ? outputs.find((o) => o.location === input.location) : outputs.find((o) => o.name === input.name);
      const from = producer.analysis.target.stage;
      if (!match) {
        report(consumer, 'GLSL4011', `Input '${input.name}' has no matching output in the ${from} shader`, input.range);
      } else if (match.signature !== input.signature) {
        report(consumer, 'GLSL4011', `Input '${input.name}' is '${typeName(input.type)}' but the ${from} shader writes '${typeName(match.type)}'`, input.range);
      }
    }
  }

  const uniforms = new Map<string, { variable: Variable; model: SemanticModel }>();
  const bindings = new Map<string, { name: string; file: string }>();
  for (const model of models) {
    for (const variable of collect(model, 'uniform')) {
      const earlier = uniforms.get(variable.name);
      if (!earlier) {
        uniforms.set(variable.name, { variable, model });
      } else if (earlier.variable.signature !== variable.signature) {
        report(model, 'GLSL4012', `'${variable.name}' is declared differently in '${earlier.model.analysis.documentKey}'`, variable.range);
      }
    }
    for (const resource of model.semantic.resources) {
      const key = `${resource.set}:${resource.binding}:${model.analysis.target.api === 'vulkan' ? '' : resource.kind}`;
      const earlier = bindings.get(key);
      if (!earlier) {
        bindings.set(key, { name: resource.name, file: model.analysis.documentKey });
      } else if (earlier.name !== resource.name && earlier.file !== model.analysis.documentKey) {
        report(model, 'GLSL4007', `Binding ${resource.binding} (set ${resource.set}) of '${resource.name}' is used by '${earlier.name}' in '${earlier.file}'`, resource.range, 'warning');
      }
    }
    for (const node of model.analysis.ast.declarations) {
      if (node.kind === 'InterfaceBlock' && node.qualifiers.some((q) => q.kind === 'LayoutQualifier' && q.ids.some((id) => id.name === 'push_constant'))) {
        const type = model.semantic.nodeTypes.get(node.id);
        const size = type?.kind === 'struct' ? layoutOf(type.fields, 'std430').size : 0;
        if (size > LIMITS.pushConstantSize) {
          report(model, 'GLSL4013', `Push constants are ${size} bytes; only ${LIMITS.pushConstantSize} are guaranteed`, node.name.range, 'warning');
        }
      }
    }
  }
  return out;
}
