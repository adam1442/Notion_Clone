// Declarations: resolving types, qualifiers, layout identifiers, locations, bindings and block sizes.
import type { AnyQualifier, ArrayDim, Declarator, FieldDeclaration, FunctionPrototype, Identifier, InterfaceBlock, LayoutId, StructSpecifier, TypeSpecifier, VariableDeclaration } from '../ast';
import { availabilityStatus, enabledExtension } from '../catalog/availability';
import { layoutEntries } from '../catalog/layouts';
import type { LayoutTarget } from '../catalog/layouts';
import { LIMITS } from '../catalog/variables';
import { supports } from '../targets';
import { layoutOf, locationSlots } from '../types/memory';
import type { LayoutRule } from '../types/memory';
import { arrayOf, builtinType, containsOpaque, ERROR, INT, isError, isFloatKind, scalarOf, typeName, typesEqual } from '../types/model';
import type { GType, StructField } from '../types/model';
import type { CheckContext, FunctionSignature, ResourceUse } from './context';
import { reportAvailability, requireConversion } from './expressions';

export const STORAGE = ['const', 'in', 'out', 'inout', 'uniform', 'buffer', 'shared', 'attribute', 'varying'];

export function qualifierNames(qualifiers: readonly AnyQualifier[]): string[] {
  return qualifiers.flatMap((q) => (q.kind === 'Qualifier' ? [q.name] : []));
}

export function layoutIds(qualifiers: readonly AnyQualifier[]): LayoutId[] {
  return qualifiers.flatMap((q) => (q.kind === 'LayoutQualifier' ? q.ids : []));
}

export function layoutValue(ctx: CheckContext, qualifiers: readonly AnyQualifier[], name: string): number | null {
  const id = layoutIds(qualifiers).filter((entry) => entry.name === name).pop();
  if (!id?.value) {
    return null;
  }
  const value = ctx.expr(id.value).value;
  return typeof value === 'number' ? value : null;
}

function dimension(ctx: CheckContext, dim: ArrayDim): number | null {
  if (!dim.size) {
    return null;
  }
  const size = ctx.expr(dim.size, INT);
  if (isError(size.type)) {
    return null;
  }
  const kind = scalarOf(size.type);
  if (size.type.kind !== 'scalar' || (kind !== 'int' && kind !== 'uint') || !size.constant) {
    ctx.report('GLSL2028', 'Array size must be a constant integer expression', dim.size);
    return null;
  }
  if (typeof size.value === 'number' && size.value <= 0) {
    ctx.report('GLSL2028', `Array size must be positive, not ${size.value}`, dim.size);
    return null;
  }
  return typeof size.value === 'number' ? size.value : null;
}

/** `float[3] a[2]` is an array of 2 arrays of 3: declarator dimensions are the outer ones. */
export function withDimensions(ctx: CheckContext, base: GType, spec: TypeSpecifier | null, extra: readonly ArrayDim[]): GType {
  const dims = [...extra, ...(spec?.arraySizes ?? [])];
  if (dims.length > 1 && !supports(ctx.target, 'arrays-of-arrays')) {
    ctx.report('GLSL5001', 'Arrays of arrays require GLSL 4.30, GLSL ES 3.10 or GL_ARB_arrays_of_arrays', dims[1]);
  }
  let type = base;
  for (let i = dims.length - 1; i >= 0; i--) {
    type = arrayOf(type, dimension(ctx, dims[i]));
  }
  return type;
}

function fieldsOf(ctx: CheckContext, members: readonly FieldDeclaration[], inherited: readonly string[] = []): StructField[] {
  const fields: StructField[] = [];
  for (const member of members) {
    const base = baseType(ctx, member.typeSpec);
    const qualifiers = [...inherited, ...qualifierNames(member.qualifiers), ...layoutIds(member.qualifiers).map((id) => id.name)];
    for (const declarator of member.declarators) {
      const type = withDimensions(ctx, base, member.typeSpec, declarator.arraySizes);
      const offset = layoutValue(ctx, member.qualifiers, 'offset') ?? undefined;
      const align = layoutValue(ctx, member.qualifiers, 'align') ?? undefined;
      fields.push({ name: declarator.name.name, type, qualifiers, offset, align });
      const symbol = ctx.bind.symbolOfDeclaration.get(declarator.name.id);
      if (symbol) {
        ctx.symbolTypes.set(symbol.id, type);
        ctx.symbolQualifiers.set(symbol.id, new Set([...qualifiers, ...symbol.qualifiers]));
      }
      ctx.nodeTypes.set(declarator.id, type);
    }
  }
  return fields;
}

function structType(ctx: CheckContext, spec: StructSpecifier): GType {
  const type: GType = { kind: 'struct', name: spec.name?.name ?? '', fields: [], id: ctx.structId() };
  type.fields = fieldsOf(ctx, spec.members);
  if (spec.name) {
    const symbol = ctx.bind.symbolOfDeclaration.get(spec.name.id);
    if (symbol) {
      ctx.symbolTypes.set(symbol.id, type);
    }
  }
  return type;
}

/** The element type named by a specifier, without its array dimensions. */
export function baseType(ctx: CheckContext, spec: TypeSpecifier): GType {
  const known = ctx.nodeTypes.get(spec.id);
  if (known) {
    return known;
  }
  let type: GType;
  if (spec.struct) {
    type = structType(ctx, spec.struct);
  } else {
    const named = ctx.symbolOf(spec.id);
    const user = named?.kind === 'struct' ? ctx.symbolTypes.get(named.id) : ctx.namedTypes.get(spec.name);
    type = user ?? builtinType(spec.name) ?? ERROR;
    if (type === ERROR && spec.name) {
      ctx.report('GLSL2023', `Unknown type '${spec.name}'`, spec, { severity: ctx.lenient ? 'warning' : 'error' });
    }
  }
  ctx.nodeTypes.set(spec.id, type);
  return type;
}

// --- layout identifiers -----------------------------------------------------------------------------------------------

const EXCLUSIVE = [
  ['std140', 'std430', 'shared', 'packed', 'scalar'],
  ['row_major', 'column_major'],
  ['depth_any', 'depth_greater', 'depth_less', 'depth_unchanged'],
];

export function checkLayout(ctx: CheckContext, qualifiers: readonly AnyQualifier[], targets: readonly LayoutTarget[]): void {
  const seen = new Map<string, LayoutId>();
  for (const id of layoutIds(qualifiers)) {
    const entry = layoutEntries().get(id.name);
    if (!entry) {
      ctx.report('GLSL4003', `Unknown layout qualifier '${id.name}'`, id);
      continue;
    }
    if (!entry.targets.some((t) => targets.includes(t))) {
      ctx.report('GLSL4004', `Layout qualifier '${id.name}' cannot be used on this declaration`, id);
    } else if (!(id.name === 'set' && ctx.target.api !== 'vulkan' && id.value && ctx.expr(id.value).value === 0)) {
      const status = availabilityStatus(entry.availability, ctx.target);
      if (status === 'stage') {
        ctx.report('GLSL4004', `Layout qualifier '${id.name}' is not allowed in a ${ctx.target.stage} shader`, id);
      } else if (status !== 'ok') {
        reportAvailability(ctx, id.name, entry.availability, id);
      }
    }
    if (entry.value === 'int' && !id.value) {
      ctx.report('GLSL4005', `'${id.name}' requires a value`, id);
    } else if (entry.value === 'none' && id.value) {
      ctx.report('GLSL4005', `'${id.name}' does not take a value`, id);
    } else if (id.value) {
      const value = ctx.expr(id.value, INT);
      if (!isError(value.type) && (!value.constant || (typeof value.value === 'number' && value.value < 0))) {
        ctx.report('GLSL4005', `'${id.name}' requires a non-negative constant integer`, id.value);
      }
    }
    for (const group of EXCLUSIVE) {
      if (group.includes(id.name)) {
        const other = group.find((name) => name !== id.name && seen.has(name));
        if (other) {
          ctx.report('GLSL4008', `'${id.name}' conflicts with '${other}'`, id);
        }
      }
    }
    seen.set(id.name, id);
  }
}

// --- interface bookkeeping ---------------------------------------------------------------------------------------------

export interface LocationUse {
  direction: 'in' | 'out' | 'uniform';
  start: number;
  count: number;
  component: number;
  width: number;
  index: number;
  name: string;
  node: Identifier;
}

export interface InterfaceState {
  locations: LocationUse[];
}

/** Arrayed stage interfaces (geometry inputs, ...) do not consume one location per outer element. */
export function interfaceType(ctx: CheckContext, type: GType, direction: 'in' | 'out', patch: boolean): GType {
  const stage = ctx.target.stage;
  const arrayed =
    !patch &&
    ((direction === 'in' && (stage === 'geometry' || stage === 'tess_control' || stage === 'tess_evaluation')) || (direction === 'out' && (stage === 'tess_control' || stage === 'mesh')));
  return arrayed && type.kind === 'array' ? type.of : type;
}

function addLocation(ctx: CheckContext, state: InterfaceState, use: LocationUse): void {
  // OpenGL allows vertex attributes to alias; everywhere else an overlap is an error.
  const severity = use.direction === 'in' && ctx.target.stage === 'vertex' && ctx.target.api !== 'vulkan' ? 'warning' : 'error';
  const clash = state.locations.find(
    (other) =>
      other.direction === use.direction &&
      other.index === use.index &&
      use.start < other.start + other.count &&
      other.start < use.start + use.count &&
      use.component < other.component + other.width &&
      other.component < use.component + use.width,
  );
  if (clash) {
    ctx.report('GLSL4006', `Location ${Math.max(use.start, clash.start)} of '${use.name}' overlaps '${clash.name}'`, use.node, {
      severity,
      related: [{ fileId: clash.node.fileId, range: clash.node.range, message: `'${clash.name}' is here` }],
    });
  }
  state.locations.push(use);
}

export function addResource(ctx: CheckContext, use: ResourceUse): void {
  const clash = ctx.resources.find(
    (other) =>
      other.set === use.set &&
      (ctx.target.api === 'vulkan' || other.kind === use.kind) &&
      use.binding < other.binding + other.count &&
      other.binding < use.binding + use.count,
  );
  if (clash) {
    ctx.report('GLSL4007', `Binding ${use.binding} of '${use.name}' is already used by '${clash.name}'`, use, {
      related: [{ fileId: clash.fileId, range: clash.range, message: `'${clash.name}' is here` }],
    });
  }
  ctx.resources.push(use);
}

const arrayCount = (type: GType): number => (type.kind === 'array' ? (type.size ?? 1) * arrayCount(type.of) : 1);
const elementOf = (type: GType): GType => (type.kind === 'array' ? elementOf(type.of) : type);

function checkStorage(ctx: CheckContext, names: readonly string[], node: VariableDeclaration | InterfaceBlock, local: boolean): void {
  const stage = ctx.target.stage;
  const at = node.qualifiers.find((q) => q.kind === 'Qualifier' && STORAGE.includes(q.name)) ?? node;
  for (const name of names) {
    if (local && ['in', 'out', 'inout', 'uniform', 'buffer', 'shared', 'attribute', 'varying'].includes(name)) {
      ctx.report('GLSL4010', `'${name}' is only allowed at global scope`, at);
    }
    if (name === 'shared' && stage !== 'unknown' && !['compute', 'mesh', 'task'].includes(stage)) {
      ctx.report('GLSL4001', `'shared' is only allowed in compute, mesh and task shaders`, at);
    }
    if (stage === 'compute' && (name === 'in' || name === 'out') && node.kind === 'VariableDeclaration' && node.typeSpec) {
      ctx.report('GLSL4001', `Compute shaders have no user-defined '${name}' variables`, at);
    }
    if (name === 'attribute' || name === 'varying') {
      reportAvailability(ctx, name, name === 'attribute' ? '110 es100 until=420 esuntil=300 dep=130 stage=vert vk=never' : '110 es100 until=420 esuntil=300 dep=130 vk=never', at);
    }
  }
}

/** ES fragment shaders have no default float precision. */
export function needsPrecision(ctx: CheckContext, type: GType): boolean {
  const element = elementOf(type);
  return ctx.target.api === 'opengles' && ctx.target.stage === 'fragment' && (element.kind === 'scalar' || element.kind === 'vector' || element.kind === 'matrix') && element.scalar === 'float';
}

function checkGlobalVariable(ctx: CheckContext, state: InterfaceState, node: VariableDeclaration, declarator: Declarator, type: GType, names: readonly string[]): void {
  const stage = ctx.target.stage;
  const vulkan = ctx.target.api === 'vulkan';
  const element = elementOf(type);
  const name = declarator.name.name;
  const builtinName = name.startsWith('gl_');
  const isIn = names.includes('in') || names.includes('attribute');
  const isOut = names.includes('out');
  const location = layoutValue(ctx, node.qualifiers, 'location');
  // `set = 0` is tolerated outside Vulkan (as glslang does) so shared shaders stay quiet.
  const binding = layoutValue(ctx, node.qualifiers, 'binding');
  const at = declarator.name;

  if (containsOpaque(type) && !names.includes('uniform') && !(enabledExtension(ctx.target, ['GL_ARB_bindless_texture']) && element.kind === 'opaque') && !(element.kind === 'opaque' && (element.family === 'rayQuery' || element.family === 'accel'))) {
    ctx.report('GLSL3019', `'${typeName(element)}' variables must be declared 'uniform'`, at);
  }
  const fragmentInput = stage === 'fragment' && (isIn || names.includes('varying'));
  const esVertexOutput = stage === 'vertex' && isOut && ctx.target.api === 'opengles';
  const kind = scalarOf(element);
  if ((fragmentInput || esVertexOutput) && !builtinName && kind !== null && (!isFloatKind(kind) || kind === 'double') && !names.includes('flat')) {
    ctx.report('GLSL4002', `'${name}' of type '${typeName(element)}' must be qualified 'flat'`, at, { data: { name } });
  }
  if ((stage === 'vertex' && isIn) || (stage === 'fragment' && isOut)) {
    if (element.kind === 'struct') {
      ctx.report('GLSL4001', `A ${stage} ${isIn ? 'input' : 'output'} cannot be a structure`, at);
    }
  }
  if (vulkan && !builtinName) {
    if ((isIn || isOut) && location === null && element.kind !== 'struct') {
      ctx.report('GLSL4015', `Vulkan requires 'layout(location = N)' on '${name}'`, at, { data: { name, need: 'location' } });
    }
    if (names.includes('uniform')) {
      if (element.kind !== 'opaque') {
        ctx.report('GLSL4016', `Vulkan does not allow the non-opaque uniform '${name}' outside a block`, at);
      } else if (binding === null) {
        ctx.report('GLSL4015', `Vulkan requires 'layout(set = S, binding = B)' on '${name}'`, at, { data: { name, need: 'binding' } });
      }
    }
  }
  if (location !== null && (isIn || isOut || names.includes('uniform'))) {
    const direction = names.includes('uniform') ? 'uniform' : isIn ? 'in' : 'out';
    const shaped = direction === 'uniform' ? type : interfaceType(ctx, type, direction, names.includes('patch'));
    const count = direction === 'uniform' ? arrayCount(type) : locationSlots(shaped, stage === 'vertex' && isIn && !vulkan);
    const component = layoutValue(ctx, node.qualifiers, 'component');
    const bare = elementOf(shaped);
    const width = component !== null && (bare.kind === 'scalar' || bare.kind === 'vector') ? (bare.kind === 'vector' ? bare.size : 1) : 4;
    addLocation(ctx, state, { direction, start: location, count, component: component ?? 0, width, index: layoutValue(ctx, node.qualifiers, 'index') ?? 0, name, node: at });
  }
  if (binding !== null && element.kind === 'opaque') {
    const resourceKind = element.family === 'image' ? 'image' : element.family === 'atomic' ? 'atomic' : 'sampler';
    // Atomic counters share a binding and differ by offset.
    if (resourceKind !== 'atomic') {
      const set = layoutValue(ctx, node.qualifiers, 'set') ?? 0;
      addResource(ctx, { name, set, binding, count: arrayCount(type), kind: resourceKind, range: at.range, fileId: at.fileId });
    }
  }
}

export function checkVariableDeclaration(ctx: CheckContext, state: InterfaceState, node: VariableDeclaration, local: boolean, defaultPrecision: boolean): void {
  const names = qualifierNames(node.qualifiers);
  checkStorage(ctx, names, node, local);
  if (!node.typeSpec) {
    if (names.includes('buffer') && layoutIds(node.qualifiers).some((id) => id.name === 'buffer_reference')) {
      // Forward declaration of a buffer reference type.
      checkLayout(ctx, node.qualifiers, ['block']);
      for (const declarator of node.declarators) {
        ctx.namedTypes.set(declarator.name.name, { kind: 'struct', name: declarator.name.name, fields: [], id: ctx.structId(), reference: true });
      }
      return;
    }
    const targets: LayoutTarget[] = names.includes('in') ? ['global-in'] : names.includes('out') ? ['global-out'] : ['uniform', 'buffer', 'block'];
    checkLayout(ctx, node.qualifiers, targets);
    for (const declarator of node.declarators) {
      ctx.expr(declarator.name);
    }
    return;
  }
  const base = baseType(ctx, node.typeSpec);
  const isConst = names.includes('const');
  for (const declarator of node.declarators) {
    let type = withDimensions(ctx, base, node.typeSpec, declarator.arraySizes);
    const symbol = ctx.bind.symbolOfDeclaration.get(declarator.name.id);
    if (base.kind === 'void') {
      ctx.report('GLSL3023', `'${declarator.name.name}' cannot have type void`, declarator.name);
    }
    if (declarator.initializer) {
      const value = ctx.expr(declarator.initializer, type);
      if (type.kind === 'array' && type.size === null && value.type.kind === 'array') {
        type = arrayOf(type.of, value.type.size);
      }
      if (value.type.kind === 'void') {
        ctx.report('GLSL3023', 'A void value cannot initialise a variable', declarator.initializer);
      } else {
        requireConversion(ctx, declarator.initializer, value.type, type, `Initializer of '${declarator.name.name}'`);
      }
      if (isConst && !value.constant && !isError(value.type) && (ctx.target.api === 'opengles' || ctx.target.version < 420 || !local)) {
        ctx.report('GLSL3016', `Initializer of constant '${declarator.name.name}' is not a constant expression`, declarator.initializer);
      }
      if (names.includes('in') || names.includes('buffer') || names.includes('shared')) {
        ctx.report('GLSL4001', `'${names.find((n) => STORAGE.includes(n))}' variables cannot have an initializer`, declarator.initializer);
      }
      if (symbol && isConst && value.constant && value.value !== undefined && !layoutIds(node.qualifiers).length) {
        ctx.constValues.set(symbol.id, value.value);
      } else if (symbol && isConst && value.value !== undefined) {
        ctx.constValues.set(symbol.id, value.value);
      }
    } else if (isConst) {
      ctx.report('GLSL2029', `Constant '${declarator.name.name}' needs an initializer`, declarator.name);
    }
    if (symbol) {
      ctx.symbolTypes.set(symbol.id, type);
      ctx.symbolQualifiers.set(symbol.id, new Set(names));
    }
    ctx.nodeTypes.set(declarator.id, type);
    if (!defaultPrecision && needsPrecision(ctx, type) && !names.some((n) => n === 'highp' || n === 'mediump' || n === 'lowp')) {
      ctx.report('GLSL4009', `No precision specified for '${declarator.name.name}' and there is no default float precision`, declarator.name);
    }
    if (local) {
      if (containsOpaque(type) && !(elementOf(type).kind === 'opaque' && (elementOf(type) as { family: string }).family === 'rayQuery') && !enabledExtension(ctx.target, ['GL_ARB_bindless_texture'])) {
        ctx.report('GLSL3019', `'${typeName(type)}' cannot be a local variable`, declarator.name);
      }
    } else {
      checkGlobalVariable(ctx, state, node, declarator, type, names);
    }
  }
  if (!local) {
    const targets: LayoutTarget[] = [];
    const element = elementOf(base);
    if (names.includes('in')) {
      targets.push('in', 'fragcoord');
    }
    if (names.includes('out')) {
      targets.push('out', 'depth');
    }
    if (names.includes('uniform')) {
      targets.push('uniform', ...(element.kind === 'opaque' && element.family === 'image' ? (['image'] as const) : []));
    }
    if (isConst) {
      targets.push('const');
    }
    if (['rayPayloadEXT', 'rayPayloadInEXT', 'callableDataEXT', 'callableDataInEXT', 'hitObjectAttributeNV'].some((q) => names.includes(q))) {
      targets.push('payload');
    }
    checkLayout(ctx, node.qualifiers, targets);
  }
}

export function checkBlock(ctx: CheckContext, state: InterfaceState, node: InterfaceBlock): void {
  const names = qualifierNames(node.qualifiers);
  checkStorage(ctx, names, node, false);
  const ids = layoutIds(node.qualifiers).map((id) => id.name);
  const reference = ids.includes('buffer_reference');
  const push = ids.includes('push_constant');
  const declared = ctx.namedTypes.get(node.name.name);
  const type: GType = reference && declared?.kind === 'struct' ? declared : { kind: 'struct', name: node.name.name, fields: [], id: ctx.structId(), reference };
  if (reference) {
    // Visible to its own members, so linked lists can be declared.
    ctx.namedTypes.set(node.name.name, type);
  }
  type.fields = fieldsOf(ctx, node.members, names.filter((n) => ['readonly', 'writeonly', 'coherent', 'volatile', 'restrict'].includes(n)));
  const symbols = ctx.bind.symbols.filter((s) => s.declaration === node && s.kind === 'interfaceBlock');
  symbols.forEach((s) => ctx.symbolTypes.set(s.id, type));
  ctx.nodeTypes.set(node.id, type);

  let instanceType: GType = type;
  if (node.instance) {
    instanceType = withDimensions(ctx, type, null, node.instance.arraySizes);
    const symbol = ctx.bind.symbolOfDeclaration.get(node.instance.name.id);
    if (symbol) {
      ctx.symbolTypes.set(symbol.id, instanceType);
      ctx.symbolQualifiers.set(symbol.id, new Set(names));
    }
    ctx.nodeTypes.set(node.instance.id, instanceType);
  }

  const isUniform = names.includes('uniform');
  const isBuffer = names.includes('buffer');
  type.fields.forEach((field, i) => {
    if (containsOpaque(field.type) && !enabledExtension(ctx.target, ['GL_ARB_bindless_texture'])) {
      ctx.report('GLSL3019', `Block member '${field.name}' cannot be an opaque type`, node.name);
    }
    if (field.type.kind === 'array' && field.type.size === null && isUniform && !enabledExtension(ctx.target, ['GL_EXT_nonuniform_qualifier']) && i === type.fields.length - 1) {
      ctx.report('GLSL2028', `Uniform block member '${field.name}' needs an array size`, node.name);
    }
  });
  for (const member of node.members) {
    checkLayout(ctx, member.qualifiers, ['member']);
  }
  const targets: LayoutTarget[] = ['block'];
  if (isUniform) {
    targets.push('uniform');
  }
  if (isBuffer) {
    targets.push('buffer');
  }
  checkLayout(ctx, node.qualifiers, targets);

  if (isBuffer && !supports(ctx.target, 'storage-buffers')) {
    ctx.report('GLSL5001', 'Storage blocks require GLSL 4.30, GLSL ES 3.10 or GL_ARB_shader_storage_buffer_object', node.name);
  }
  const binding = layoutValue(ctx, node.qualifiers, 'binding');
  if (ctx.target.api === 'vulkan') {
    if (push && binding !== null) {
      ctx.report('GLSL4004', 'A push constant block has no binding', node.name);
    }
    if ((isUniform || isBuffer) && !push && !reference && !ids.includes('shaderRecordEXT') && binding === null) {
      ctx.report('GLSL4015', `Vulkan requires 'layout(set = S, binding = B)' on block '${node.name.name}'`, node.name, { data: { name: node.name.name, need: 'binding' } });
    }
    if ((names.includes('in') || names.includes('out')) && !node.name.name.startsWith('gl_') && layoutValue(ctx, node.qualifiers, 'location') === null && node.members.some((m) => layoutValue(ctx, m.qualifiers, 'location') === null)) {
      ctx.report('GLSL4015', `Vulkan requires 'layout(location = N)' on block '${node.name.name}'`, node.name, { data: { name: node.name.name, need: 'location' } });
    }
  }
  if (binding !== null && (isUniform || isBuffer)) {
    const set = layoutValue(ctx, node.qualifiers, 'set') ?? 0;
    addResource(ctx, { name: node.name.name, set, binding, count: arrayCount(instanceType), kind: isBuffer ? 'buffer-block' : 'uniform-block', range: node.name.range, fileId: node.name.fileId });
  }
  const location = layoutValue(ctx, node.qualifiers, 'location');
  if (location !== null && (names.includes('in') || names.includes('out'))) {
    const direction = names.includes('in') ? 'in' : 'out';
    addLocation(ctx, state, { direction, start: location, count: locationSlots(interfaceType(ctx, instanceType, direction, false)), component: 0, width: 4, index: 0, name: node.name.name, node: node.name });
  }
  if (isUniform || isBuffer) {
    const size = layoutOf(type.fields, blockRule(node.qualifiers, isBuffer)).size;
    if (push && size > LIMITS.pushConstantSize) {
      ctx.report('GLSL4013', `Push constant block is ${size} bytes; only ${LIMITS.pushConstantSize} are guaranteed`, node.name);
    } else if (isUniform && !push && size > LIMITS.uniformBlockSize) {
      ctx.report('GLSL4018', `Uniform block is ${size} bytes; only ${LIMITS.uniformBlockSize} are guaranteed`, node.name);
    }
  }
}

export function blockRule(qualifiers: readonly AnyQualifier[], buffer: boolean): LayoutRule {
  const ids = layoutIds(qualifiers).map((id) => id.name);
  if (ids.includes('scalar')) {
    return 'scalar';
  }
  if (ids.includes('std430') || (ids.includes('push_constant') && !ids.includes('std140')) || (ids.includes('buffer_reference') && !ids.includes('std140')) || (buffer && !ids.includes('std140'))) {
    return 'std430';
  }
  return 'std140';
}

export function declareSignature(ctx: CheckContext, prototype: FunctionPrototype): FunctionSignature {
  const returnType = withDimensions(ctx, baseType(ctx, prototype.returnType), prototype.returnType, []);
  const params: GType[] = [];
  const qualifiers: string[] = [];
  const paramNames: string[] = [];
  for (const param of prototype.params) {
    const type = withDimensions(ctx, baseType(ctx, param.typeSpec), param.typeSpec, param.arraySizes);
    // `f(void)`
    if (type.kind === 'void' && !param.name) {
      continue;
    }
    const names = qualifierNames(param.qualifiers);
    params.push(type);
    qualifiers.push(names.join(' '));
    paramNames.push(param.name?.name ?? '');
    if (param.name) {
      const symbol = ctx.bind.symbolOfDeclaration.get(param.name.id);
      if (symbol) {
        ctx.symbolTypes.set(symbol.id, type);
        ctx.symbolQualifiers.set(symbol.id, new Set(names));
      }
    }
    ctx.nodeTypes.set(param.id, type);
  }
  const signature: FunctionSignature = { params, qualifiers, paramNames, returnType, node: prototype };
  const head = prototype.qualifiers.find((q) => q.kind === 'Qualifier' && q.name === 'subroutine');
  if (head?.kind === 'Qualifier' && head.subroutineTypes.length === 0) {
    ctx.subroutines.set(prototype.name.name, signature);
    ctx.namedTypes.set(prototype.name.name, { kind: 'struct', name: prototype.name.name, fields: [], id: ctx.structId() });
  }
  const symbol = ctx.bind.symbolOfDeclaration.get(prototype.name.id) ?? ctx.bind.globalScope.symbols.get(prototype.name.name);
  if (symbol?.kind === 'function') {
    const list = ctx.functions.get(symbol.id) ?? [];
    const same = list.find((s) => s.params.length === params.length && s.params.every((p, i) => typesEqual(p, params[i])));
    if (!same) {
      list.push(signature);
    } else if (!typesEqual(same.returnType, returnType)) {
      ctx.report('GLSL3015', `'${prototype.name.name}' was declared with return type '${typeName(same.returnType)}'`, prototype.name);
    }
    ctx.functions.set(symbol.id, list);
  }
  return signature;
}
