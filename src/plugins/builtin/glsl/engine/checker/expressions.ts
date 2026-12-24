// Types every expression: operators, constructors, calls, members, indexing and constant folding.
import type { CallExpression, Expression, Identifier, MemberExpression, TypeSpecifier } from '../ast';
import { availabilityStatus, describeAvailability, enabledExtension, isDeprecated, parseAvailability } from '../catalog/availability';
import { builtinFunctions, signatureText } from '../catalog/builtins';
import type { BuiltinOverload } from '../catalog/builtins';
import { builtinVariables } from '../catalog/variables';
import { arrayOf, BOOL, componentCount, containsOpaque, ERROR, FLOAT, INT, isError, isIntegerKind, scalar, scalarOf, typeName, typesEqual, UINT, vector, VOID } from '../types/model';
import type { GType } from '../types/model';
import { binaryResult, canConvert, checkSwizzle, resolveOverload, unaryResult } from '../types/rules';
import type { CheckContext, ConstValue, ExprInfo } from './context';
import { fold, foldBinary, foldUnary } from './constants';

const info = (type: GType, extra: Partial<ExprInfo> = {}): ExprInfo => ({ type, lvalue: false, readonlyReason: null, constant: false, ...extra });
const ERRORED = (): ExprInfo => info(ERROR);

/** Reports why a built-in is unusable for the current target. Returns false when it is. */
export function reportAvailability(ctx: CheckContext, name: string, spec: string, node: { range: Expression['range']; fileId: number }): boolean {
  const status = availabilityStatus(spec, ctx.target);
  const a = parseAvailability(spec);
  const data = { name, extension: a.extensions[0] ?? '', version: (ctx.target.api === 'opengles' ? a.es : a.gl) ?? 0 };
  const needs = describeAvailability(spec);
  switch (status) {
    case 'stage':
      ctx.report('GLSL5005', `'${name}' is not available in a ${ctx.target.stage} shader (available: ${a.stages?.join(', ')})`, node, { data });
      return false;
    case 'version':
      ctx.report('GLSL5001', `'${name}' requires ${needs} (this shader is ${ctx.target.version})`, node, { data });
      return false;
    case 'extension':
      ctx.report('GLSL5002', `'${name}' requires ${needs}`, node, { data });
      return false;
    case 'removed':
      ctx.report('GLSL5003', `'${name}' was removed from the core profile`, node, { data, tags: ['deprecated'] });
      return false;
    case 'api':
      ctx.report('GLSL5006', `'${name}' is not available for ${ctx.target.api} (${needs})`, node, { data });
      return false;
    default:
      if (isDeprecated(spec, ctx.target)) {
        ctx.report('GLSL5004', `'${name}' is deprecated`, node, { data, tags: ['deprecated'] });
      }
      return true;
  }
}

export function requireConversion(ctx: CheckContext, node: Expression, from: GType, to: GType, what: string): boolean {
  if (isError(from) || isError(to) || typesEqual(from, to)) {
    return true;
  }
  if (canConvert(from, to, ctx.target)) {
    noteConversion(ctx, node, from, to);
    return true;
  }
  ctx.report('GLSL3001', `${what}: cannot convert '${typeName(from)}' to '${typeName(to)}'`, node, { data: { from: typeName(from), to: typeName(to) } });
  return false;
}

function noteConversion(ctx: CheckContext, node: Expression, from: GType, to: GType): void {
  const a = scalarOf(from);
  const b = scalarOf(to);
  if (a === null || b === null || a === b) {
    return;
  }
  ctx.conversions.push({ node, from, to });
  if (isIntegerKind(a) && !isIntegerKind(b) && node.kind !== 'Literal' && !ctx.expressions.get(node.id)?.constant) {
    ctx.report('GLSL6005', `Implicit conversion from '${typeName(from)}' to '${typeName(to)}'`, node, { data: { to: typeName(to) } });
  }
}

/** Whether a name is unknown only because an extension outside the catalog might provide it. */
function unknownSeverity(ctx: CheckContext): 'error' | 'warning' {
  if (ctx.lenient) {
    return 'warning';
  }
  for (const [name, behavior] of ctx.target.extensions) {
    if (behavior !== 'disable' && /^GL_(AMD|NV|NVX|INTEL|QCOM|ARM|HUAWEI|ANDROID)_/.test(name)) {
      return 'warning';
    }
  }
  return 'error';
}

function identifier(ctx: CheckContext, node: Identifier): ExprInfo {
  if (node.missing) {
    return ERRORED();
  }
  const reference = ctx.bind.referenceOfNode.get(node.id);
  const symbol = reference?.symbol ?? null;
  if (symbol) {
    if (symbol.kind === 'function' || symbol.kind === 'struct' || symbol.kind === 'macro') {
      return ERRORED();
    }
    const type = ctx.symbolTypes.get(symbol.id) ?? ERROR;
    const qualifiers = ctx.symbolQualifiers.get(symbol.id) ?? new Set(symbol.qualifiers);
    let readonlyReason: string | null = null;
    if (qualifiers.has('const')) {
      readonlyReason = 'a constant';
    } else if (symbol.kind !== 'parameter') {
      if (qualifiers.has('uniform')) {
        readonlyReason = 'a uniform';
      } else if (qualifiers.has('in') || qualifiers.has('attribute') || (qualifiers.has('varying') && ctx.target.stage === 'fragment')) {
        readonlyReason = 'a shader input';
      }
    }
    if (qualifiers.has('readonly') && type.kind !== 'opaque' && !(type.kind === 'array' && type.of.kind === 'opaque')) {
      readonlyReason = 'declared readonly';
    }
    const value = ctx.constValues.get(symbol.id);
    return info(type, { lvalue: readonlyReason === null, readonlyReason, constant: qualifiers.has('const') && symbol.kind !== 'parameter', value });
  }
  const variants = builtinVariables().get(node.name);
  if (variants) {
    const variable = variants.find((v) => availabilityStatus(v.availability, ctx.target) === 'ok') ?? variants[0];
    reportAvailability(ctx, node.name, variable.availability, node);
    let type = variable.type;
    // Inputs and outputs change direction between stages (gl_PrimitiveID, gl_Layer, gl_ClipDistance, ...).
    const readonly = variable.qualifier === 'const' || variable.qualifier === 'uniform' || (variable.qualifier === 'in' && node.name !== 'gl_SampleMask');
    let value: ConstValue | undefined = variable.value;
    if (node.name === 'gl_WorkGroupSize') {
      value = ctx.localSize ?? undefined;
    }
    if (type.kind === 'array' && type.size === null && node.name === 'gl_in') {
      type = arrayOf(type.of, null);
    }
    return info(type, { lvalue: !readonly, readonlyReason: readonly ? 'a built-in input' : null, constant: variable.qualifier === 'const', value, builtin: variable });
  }
  if (reference?.access === 'type') {
    return ERRORED();
  }
  if (builtinFunctions().has(node.name)) {
    ctx.report('GLSL2027', `'${node.name}' is a function and must be called`, node);
    return ERRORED();
  }
  ctx.report('GLSL2020', `Undeclared identifier '${node.name}'`, node, { severity: unknownSeverity(ctx), data: { name: node.name } });
  return ERRORED();
}

function member(ctx: CheckContext, node: MemberExpression): ExprInfo {
  const object = ctx.expr(node.object);
  const name = node.property.name;
  const type = object.type;
  if (isError(type) || node.property.missing) {
    return ERRORED();
  }
  if (type.kind === 'struct') {
    const field = type.fields.find((f) => f.name === name);
    if (!field) {
      ctx.report('GLSL3009', `'${typeName(type)}' has no member '${name}'`, node.property);
      return ERRORED();
    }
    const readonly = field.qualifiers.includes('readonly') ? 'declared readonly' : type.reference ? null : object.readonlyReason;
    const lvalue = readonly === null && (object.lvalue || object.readonlyReason !== null || type.reference === true);
    return info(field.type, { lvalue, readonlyReason: readonly, constant: object.constant });
  }
  const scalarSwizzle = type.kind === 'scalar' && ctx.target.api !== 'opengles' && (ctx.target.version >= 420 || enabledExtension(ctx.target, ['GL_ARB_shading_language_420pack', 'GL_EXT_shader_explicit_arithmetic_types']) !== null);
  if (type.kind === 'vector' || scalarSwizzle) {
    const size = type.kind === 'vector' ? type.size : 1;
    const check = checkSwizzle(name, size, (type as { scalar: Parameters<typeof checkSwizzle>[2] }).scalar);
    if (!check.ok) {
      ctx.report('GLSL3008', check.reason, node.property);
      return ERRORED();
    }
    const source = object.value;
    const value = Array.isArray(source) ? (check.indices.length === 1 ? source[check.indices[0]] : check.indices.map((i) => source[i])) : undefined;
    return info(check.type, {
      lvalue: object.lvalue && !check.duplicates,
      readonlyReason: object.readonlyReason ?? (check.duplicates ? 'a swizzle with repeated components' : null),
      constant: object.constant,
      value,
      swizzle: true,
    });
  }
  ctx.report(type.kind === 'scalar' ? 'GLSL3008' : 'GLSL3009', `'${typeName(type)}' has no member '${name}'`, node.property);
  return ERRORED();
}

function constructorCall(ctx: CheckContext, node: CallExpression, type: GType): ExprInfo {
  const args = node.args.map((arg) => ctx.expr(arg));
  const name = typeName(type);
  const fail = (message: string): void => ctx.report('GLSL3007', `${name} constructor: ${message}`, node);
  const constant = args.every((arg) => arg.constant);
  let result = type;
  ctx.calls.set(node.id, { name, kind: 'constructor', params: args.map((a) => a.type), paramNames: [], returnType: type });
  if (args.some((arg) => isError(arg.type)) || isError(type)) {
    return info(type, { constant });
  }
  if (args.some((arg) => arg.type.kind === 'void')) {
    ctx.report('GLSL3023', 'A void value cannot be used here', node);
    return info(type, { constant });
  }
  let value: ConstValue | undefined;
  if (type.kind === 'array') {
    if (type.size !== null && type.size !== args.length) {
      fail(`expects ${type.size} elements, got ${args.length}`);
    }
    result = arrayOf(type.of, type.size ?? args.length);
    args.forEach((arg, i) => requireConversion(ctx, node.args[i], arg.type, type.of, `Element ${i + 1}`));
  } else if (type.kind === 'struct') {
    if (type.fields.length !== args.length) {
      fail(`expects ${type.fields.length} members, got ${args.length}`);
    } else {
      args.forEach((arg, i) => requireConversion(ctx, node.args[i], arg.type, type.fields[i].type, `Member '${type.fields[i].name}'`));
    }
  } else if (type.kind === 'scalar' || type.kind === 'vector' || type.kind === 'matrix') {
    const needed = componentCount(type);
    const numeric = args.every((arg) => arg.type.kind === 'scalar' || arg.type.kind === 'vector' || arg.type.kind === 'matrix');
    const handleConversion = args.length === 1 && (args[0].type.kind === 'struct' || args[0].type.kind === 'opaque');
    if (args.length === 0) {
      fail('needs at least one argument');
    } else if (!numeric) {
      // uint64_t(reference), sampler handles from bindless extensions.
      if (!handleConversion) {
        fail(`cannot be built from '${args.map((a) => typeName(a.type)).join(', ')}'`);
      }
    } else if (args.length === 1 && (args[0].type.kind === 'scalar' || (type.kind === 'matrix' && args[0].type.kind === 'matrix'))) {
      value = fold.construct(type, args);
    } else if (args.some((arg) => type.kind === 'matrix' && arg.type.kind === 'matrix')) {
      fail('a matrix argument must be the only argument');
    } else {
      let supplied = 0;
      let unused = false;
      for (const arg of args) {
        unused ||= supplied >= needed;
        supplied += componentCount(arg.type);
      }
      if (supplied < needed) {
        fail(`needs ${needed} components, got ${supplied}`);
      } else if (unused) {
        fail(`has unused arguments (needs ${needed} components)`);
      } else {
        value = fold.construct(type, args);
      }
    }
  } else if (type.kind === 'opaque') {
    // Vulkan separate sampling: sampler2D(texture2D, sampler).
    const [texture, state] = args.map((a) => a.type);
    const ok = args.length === 2 && texture.kind === 'opaque' && texture.family === 'texture' && state.kind === 'opaque' && state.family === 'samplerState';
    if (!ok && !(args.length === 1 && (texture.kind === 'vector' || texture.kind === 'scalar'))) {
      fail('expects a texture and a sampler');
    }
  } else {
    fail('this type cannot be constructed');
  }
  return info(result, { constant, value });
}

function lengthCall(ctx: CheckContext, node: CallExpression, callee: MemberExpression): ExprInfo {
  const object = ctx.expr(callee.object);
  const type = object.type;
  ctx.calls.set(node.id, { name: 'length', kind: 'length', params: [], paramNames: [], returnType: INT });
  if (isError(type)) {
    return info(INT);
  }
  const size = type.kind === 'array' ? type.size : type.kind === 'vector' ? type.size : type.kind === 'matrix' ? type.cols : undefined;
  if (size === undefined) {
    ctx.report('GLSL3022', `'${typeName(type)}' has no length()`, node);
    return info(INT);
  }
  return info(INT, { constant: size !== null, value: size ?? undefined });
}

/** Marks the l-value arguments of `out` / `inout` parameters. */
function checkOutArguments(ctx: CheckContext, node: CallExpression, qualifiers: readonly string[], args: readonly ExprInfo[], name: string): void {
  qualifiers.forEach((qualifier, i) => {
    if (!/\b(out|inout)\b/.test(qualifier)) {
      return;
    }
    const argument = node.args[i];
    if (!args[i].lvalue && !isError(args[i].type)) {
      ctx.report(args[i].readonlyReason ? 'GLSL3014' : 'GLSL3013', `Argument ${i + 1} of '${name}' is written by the function and must be a variable`, argument);
    }
    let root: Expression = argument;
    while (root.kind === 'MemberExpression' || root.kind === 'IndexExpression') {
      root = root.object;
    }
    if (root.kind === 'Identifier') {
      ctx.outArguments.add(root.id);
    }
  });
}

/** Built-in overloads usable for a target (used by completion and signature help too). */
export function availableOverloads(ctx: CheckContext, name: string): BuiltinOverload[] {
  return (builtinFunctions().get(name) ?? []).filter((o) => availabilityStatus(o.availability, ctx.target) === 'ok');
}

function callExpression(ctx: CheckContext, node: CallExpression, expected?: GType): ExprInfo {
  const callee = node.callee;
  if (callee.kind === 'MemberExpression') {
    if (callee.property.name === 'length' && node.args.length === 0) {
      return lengthCall(ctx, node, callee);
    }
    ctx.report('GLSL2027', 'Only functions and types can be called', callee);
    node.args.forEach((arg) => ctx.expr(arg));
    return ERRORED();
  }
  if (callee.kind === 'TypeSpecifier') {
    return constructorCall(ctx, node, ctx.typeOfSpecifier(callee as TypeSpecifier));
  }
  if (callee.kind !== 'Identifier') {
    node.args.forEach((arg) => ctx.expr(arg));
    return ERRORED();
  }
  const name = callee.name;
  const symbol = ctx.bind.referenceOfNode.get(callee.id)?.symbol ?? null;
  if (symbol?.kind === 'struct') {
    return constructorCall(ctx, node, ctx.symbolTypes.get(symbol.id) ?? ERROR);
  }
  const named = ctx.namedTypes.get(name);
  if (!symbol && named) {
    // Buffer reference constructor.
    node.args.forEach((arg) => ctx.expr(arg));
    return info(named);
  }
  const args = node.args.map((arg) => ctx.expr(arg));
  const argTypes = args.map((a) => a.type);
  const errored = argTypes.some(isError);
  const variableType = symbol && symbol.kind !== 'function' ? ctx.symbolTypes.get(symbol.id) : undefined;
  const subroutine = variableType && ctx.subroutines.get(typeName(variableType).replace(/\[.*$/, ''));
  if (subroutine) {
    ctx.calls.set(node.id, { name, kind: 'subroutine', signature: subroutine, params: subroutine.params, paramNames: subroutine.paramNames, returnType: subroutine.returnType });
    return info(subroutine.returnType);
  }
  if (symbol && symbol.kind !== 'function') {
    ctx.report('GLSL2027', `'${name}' is not a function`, callee);
    return ERRORED();
  }
  if (argTypes.some((t) => t.kind === 'void')) {
    ctx.report('GLSL3023', 'A void value cannot be passed as an argument', node);
    return ERRORED();
  }

  const user = symbol ? (ctx.functions.get(symbol.id) ?? []) : [];
  const builtins = availableOverloads(ctx, name);
  if (symbol && ctx.currentFunction) {
    ctx.callGraph.get(ctx.currentFunction.id)?.add(symbol.id) ?? ctx.callGraph.set(ctx.currentFunction.id, new Set([symbol.id]));
  }
  if (user.length > 0) {
    const choice = resolveOverload(
      user.map((s) => s.params),
      argTypes,
      ctx.target,
    );
    if (choice.index >= 0) {
      const signature = user[choice.index];
      if (choice.ambiguous) {
        ctx.report('GLSL3006', `Call to '${name}' is ambiguous`, node);
      }
      signature.params.forEach((param, i) => noteConversion(ctx, node.args[i], argTypes[i], param));
      checkOutArguments(ctx, node, signature.qualifiers, args, name);
      ctx.calls.set(node.id, { name, kind: 'user', signature, params: signature.params, paramNames: signature.paramNames, returnType: signature.returnType });
      return info(signature.returnType);
    }
  }

  const pick = (list: readonly BuiltinOverload[]) => {
    const choice = resolveOverload(
      list.map((o) => o.params.map((p) => p.type)),
      argTypes,
      ctx.target,
    );
    return choice.index < 0 ? null : { overload: list[choice.index], ambiguous: choice.ambiguous };
  };
  let chosen = pick(builtins);
  if (!chosen && !errored) {
    // A signature that exists but not for this version/stage/extension gets the precise reason.
    const all = builtinFunctions().get(name) ?? [];
    const anywhere = pick(all);
    if (anywhere) {
      chosen = anywhere;
      reportAvailability(ctx, name, anywhere.overload.availability, callee);
    }
  } else if (chosen) {
    reportAvailability(ctx, name, chosen.overload.availability, callee);
  }
  if (chosen) {
    const { overload } = chosen;
    const params = overload.params.map((p) => p.type);
    if (chosen.ambiguous) {
      ctx.report('GLSL3006', `Call to '${name}' is ambiguous`, node);
    }
    params.forEach((param, i) => noteConversion(ctx, node.args[i], argTypes[i], param));
    checkOutArguments(ctx, node, overload.params.map((p) => p.qualifier), args, name);
    ctx.calls.set(node.id, { name, kind: 'builtin', builtin: overload, params, paramNames: overload.params.map((p) => p.name), returnType: overload.returnType });
    const constant = args.every((a) => a.constant) && !['texture', 'image-atomic', 'image', 'atomic-memory', 'atomic-counter'].includes(overload.family);
    return info(overload.returnType, { constant, value: constant ? fold.call(name, args) : undefined });
  }
  // Built-ins whose signatures are open ended.
  if (name === 'debugPrintfEXT' || name === 'nonuniformEXT') {
    reportAvailability(ctx, name, name === 'nonuniformEXT' ? '- ext=GL_EXT_nonuniform_qualifier' : '- ext=GL_EXT_debug_printf', callee);
    return name === 'nonuniformEXT' && args.length === 1 ? info(args[0].type) : info(VOID);
  }
  if (errored) {
    return info(user[0]?.returnType ?? builtins[0]?.returnType ?? expected ?? ERROR);
  }
  const candidates = [...user.map((s) => `${typeName(s.returnType)} ${name}(${s.params.map(typeName).join(', ')})`), ...builtins.map(signatureText)];
  if (candidates.length > 0 || builtinFunctions().has(name)) {
    const shown = (candidates.length > 0 ? candidates : (builtinFunctions().get(name) ?? []).map(signatureText)).slice(0, 6);
    ctx.report('GLSL3005', `No overload of '${name}' accepts (${argTypes.map(typeName).join(', ')}). Candidates: ${shown.join('; ')}`, node, { data: { name } });
    return info(ERROR);
  }
  ctx.report('GLSL2021', `Undeclared function '${name}'`, callee, { severity: unknownSeverity(ctx), data: { name } });
  return ERRORED();
}

function compute(ctx: CheckContext, node: Expression, expected?: GType): ExprInfo {
  switch (node.kind) {
    case 'Literal': {
      const types: Record<string, GType> = { int: INT, uint: UINT, float: FLOAT, bool: BOOL, double: scalar('double'), int64: scalar('int64'), uint64: scalar('uint64'), float16: scalar('float16') };
      return info(types[node.literalType], { constant: true, value: typeof node.value === 'bigint' ? Number(node.value) : node.value });
    }
    case 'Identifier':
      return identifier(ctx, node);
    case 'ParenExpression':
      return ctx.expr(node.expression, expected);
    case 'UnaryExpression': {
      const operand = ctx.expr(node.operand);
      const type = unaryResult(node.operator, operand.type);
      if (type === null) {
        ctx.report('GLSL3003', `Operator '${node.operator}' cannot be applied to '${typeName(operand.type)}'`, node);
        return ERRORED();
      }
      if (node.operator === '++' || node.operator === '--') {
        requireWritable(ctx, node.operand, operand);
        return info(type);
      }
      return info(type, { constant: operand.constant, value: foldUnary(node.operator, operand.value) });
    }
    case 'BinaryExpression': {
      const left = ctx.expr(node.left);
      const right = ctx.expr(node.right);
      const type = binaryResult(node.operator, left.type, right.type, ctx.target);
      if (type === null) {
        ctx.report('GLSL3002', `Operator '${node.operator}' cannot be applied to '${typeName(left.type)}' and '${typeName(right.type)}'`, node, { data: { left: typeName(left.type), right: typeName(right.type) } });
        return ERRORED();
      }
      const leftKind = scalarOf(left.type);
      const rightKind = scalarOf(right.type);
      if (leftKind && rightKind && leftKind !== rightKind && !['<<', '>>'].includes(node.operator)) {
        const [narrow, narrowInfo, wide] = canConvert(scalar(leftKind), scalar(rightKind), ctx.target) ? [node.left, left, rightKind] : [node.right, right, leftKind];
        noteConversion(ctx, narrow, narrowInfo.type, narrowInfo.type.kind === 'vector' ? vector(wide, narrowInfo.type.size) : scalar(wide));
      }
      if ((node.operator === '/' || node.operator === '%') && right.value === 0) {
        ctx.report('GLSL6006', 'Division by the constant zero', node.right);
      }
      if ((node.operator === '==' || node.operator === '!=') && leftKind === 'float' && !left.constant) {
        ctx.report('GLSL6007', 'Floating point values are compared exactly', node);
      }
      const constant = left.constant && right.constant;
      return info(type, { constant, value: constant ? foldBinary(node.operator, left.value, right.value, type) : undefined });
    }
    case 'AssignmentExpression': {
      const left = ctx.expr(node.left);
      const right = ctx.expr(node.right, left.type);
      requireWritable(ctx, node.left, left);
      if (node.operator === '=') {
        if (containsOpaque(left.type)) {
          ctx.report('GLSL3019', `Values of type '${typeName(left.type)}' cannot be assigned`, node);
        } else if (right.type.kind === 'void') {
          ctx.report('GLSL3023', 'A void value cannot be assigned', node.right);
        } else {
          requireConversion(ctx, node.right, right.type, left.type, 'Assignment');
        }
      } else {
        const op = node.operator.slice(0, -1);
        const type = binaryResult(op, left.type, right.type, ctx.target);
        if (type === null || !(typesEqual(type, left.type) || isError(type))) {
          ctx.report('GLSL3002', `Operator '${node.operator}' cannot be applied to '${typeName(left.type)}' and '${typeName(right.type)}'`, node);
        }
        if ((op === '/' || op === '%') && right.value === 0) {
          ctx.report('GLSL6006', 'Division by the constant zero', node.right);
        }
      }
      return info(left.type);
    }
    case 'ConditionalExpression': {
      const test = ctx.expr(node.test, BOOL);
      requireBool(ctx, node.test, test.type);
      const a = ctx.expr(node.consequent, expected);
      const b = ctx.expr(node.alternate, expected);
      const constant = test.constant && a.constant && b.constant;
      const value = constant && typeof test.value === 'boolean' ? (test.value ? a.value : b.value) : undefined;
      if (canConvert(a.type, b.type, ctx.target)) {
        return info(b.type, { constant, value });
      }
      if (canConvert(b.type, a.type, ctx.target)) {
        return info(a.type, { constant, value });
      }
      ctx.report('GLSL3018', `The branches have different types: '${typeName(a.type)}' and '${typeName(b.type)}'`, node);
      return ERRORED();
    }
    case 'SequenceExpression': {
      const all = node.expressions.map((e) => ctx.expr(e));
      return info(all[all.length - 1]?.type ?? ERROR);
    }
    case 'CallExpression':
      return callExpression(ctx, node, expected);
    case 'MemberExpression':
      return member(ctx, node);
    case 'IndexExpression': {
      const object = ctx.expr(node.object);
      const index = ctx.expr(node.index, INT);
      const type = object.type;
      const indexKind = scalarOf(index.type);
      if (!isError(index.type) && !(index.type.kind === 'scalar' && indexKind && isIntegerKind(indexKind))) {
        ctx.report('GLSL3011', `Index must be an integer, not '${typeName(index.type)}'`, node.index);
      }
      let element: GType = ERROR;
      let size: number | null = null;
      if (type.kind === 'array') {
        element = type.of;
        size = type.size;
      } else if (type.kind === 'vector') {
        element = scalar(type.scalar);
        size = type.size;
      } else if (type.kind === 'matrix') {
        element = vector(type.scalar, type.rows);
        size = type.cols;
      } else if (type.kind === 'struct' && type.reference) {
        element = type;
      } else if (!isError(type)) {
        ctx.report('GLSL3010', `'${typeName(type)}' cannot be indexed`, node);
      }
      if (typeof index.value === 'number' && index.constant && (index.value < 0 || (size !== null && index.value >= size))) {
        ctx.report('GLSL3012', `Index ${index.value} is out of range${size === null ? '' : ` (size ${size})`}`, node.index);
      }
      const source = object.value;
      const value = Array.isArray(source) && typeof index.value === 'number' && type.kind === 'vector' ? source[index.value] : undefined;
      return info(element, { lvalue: object.lvalue, readonlyReason: object.readonlyReason, constant: object.constant && index.constant, value, builtin: object.builtin });
    }
    case 'InitializerList': {
      const type = expected ?? ERROR;
      let size = node.elements.length;
      let elementType: (i: number) => GType = () => ERROR;
      if (type.kind === 'array') {
        size = type.size ?? size;
        elementType = () => type.of;
      } else if (type.kind === 'vector') {
        size = type.size;
        elementType = () => scalar(type.scalar);
      } else if (type.kind === 'matrix') {
        size = type.cols;
        elementType = () => vector(type.scalar, type.rows);
      } else if (type.kind === 'struct') {
        size = type.fields.length;
        elementType = (i) => type.fields[i]?.type ?? ERROR;
      }
      const elements = node.elements.map((element, i) => {
        const result = ctx.expr(element, elementType(i));
        requireConversion(ctx, element, result.type, elementType(i), `Element ${i + 1}`);
        return result;
      });
      if (!isError(type) && size !== node.elements.length) {
        ctx.report('GLSL3020', `Initializer list for '${typeName(type)}' needs ${size} elements, got ${node.elements.length}`, node);
      }
      const result = type.kind === 'array' && type.size === null ? arrayOf(type.of, node.elements.length) : type;
      return info(result, { constant: elements.every((e) => e.constant) });
    }
    case 'ErrorNode':
      return ERRORED();
  }
}

export function requireWritable(ctx: CheckContext, node: Expression, target: ExprInfo): void {
  if (isError(target.type) || target.lvalue) {
    return;
  }
  if (target.readonlyReason) {
    const code = target.readonlyReason === 'declared readonly' ? 'GLSL3024' : 'GLSL3014';
    ctx.report(code, `Cannot assign to ${target.readonlyReason}`, node);
  } else {
    ctx.report('GLSL3013', 'The left side of an assignment must be a variable', node);
  }
}

export function requireBool(ctx: CheckContext, node: Expression, type: GType): void {
  if (!isError(type) && !typesEqual(type, BOOL)) {
    ctx.report('GLSL3004', `Condition must be 'bool', not '${typeName(type)}'`, node);
  }
}

export function installExpressionChecker(ctx: CheckContext): void {
  ctx.expr = (node, expected) => {
    const cached = ctx.expressions.get(node.id);
    if (cached) {
      return cached;
    }
    // `a + b + c + …` nests to the left: check the spine bottom-up so that long chains cannot overflow the stack.
    if (node.kind === 'BinaryExpression') {
      const spine: (typeof node.left)[] = [];
      for (let left = node.left; left.kind === 'BinaryExpression' && !ctx.expressions.has(left.id); left = left.left) {
        spine.push(left);
      }
      for (let i = spine.length - 1; i >= 0; i--) {
        ctx.expressions.set(spine[i].id, compute(ctx, spine[i], undefined));
      }
    }
    const result = compute(ctx, node, expected);
    ctx.expressions.set(node.id, result);
    return result;
  };
}
