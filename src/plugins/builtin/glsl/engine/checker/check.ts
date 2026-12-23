// The semantic pass: walks a bound translation unit, types it and collects diagnostics.
import type { AnyQualifier, Node, TranslationUnit } from '../ast';
import type { BindResult } from '../binder';
import { LIMITS } from '../catalog/variables';
import type { Diagnostic } from '../diagnostics';
import type { PreprocessResult } from '../preprocessorTypes';
import { supports } from '../targets';
import type { ShaderTarget } from '../targets';
import { configuredSeverity, diagnosticCatalog } from './catalog';
import type { SeveritySetting } from './catalog';
import { CheckContext } from './context';
import { baseType, checkBlock, checkVariableDeclaration, declareSignature, layoutValue, withDimensions } from './declarations';
import type { InterfaceState } from './declarations';
import { installExpressionChecker } from './expressions';
import { checkFunctionBody } from './statements';

export interface CheckOptions {
  /** Severity per code (`GLSL6007`) or group (`GLSL6xxx`); `off` hides it. */
  severity?: Readonly<Record<string, SeveritySetting>>;
  /** Report a missing `main`. Default: when the file has a `#version` and a known stage. */
  requireMain?: boolean;
}

export interface CheckInput {
  ast: TranslationUnit;
  bind: BindResult;
  pre: PreprocessResult;
}

function hasMain(ast: TranslationUnit): boolean {
  return ast.declarations.some((d) => d.kind === 'FunctionDefinition' && d.prototype.name.name === 'main');
}

function localSize(ctx: CheckContext, qualifiers: readonly AnyQualifier[], node: Node): void {
  const sizes = ['local_size_x', 'local_size_y', 'local_size_z'].map((name) => layoutValue(ctx, qualifiers, name));
  if (sizes.every((v) => v === null)) {
    return;
  }
  const next = sizes.map((v, i) => v ?? ctx.localSize?.[i] ?? 1) as [number, number, number];
  ctx.localSize = next;
  if (next.some((v, i) => v > LIMITS.computeSize[i]) || next[0] * next[1] * next[2] > LIMITS.computeInvocations) {
    ctx.report('GLSL4014', `Work group size ${next.join(' × ')} exceeds the guaranteed limits (${LIMITS.computeSize.join(' × ')}, ${LIMITS.computeInvocations} invocations)`, node);
  }
}

function checkRecursion(ctx: CheckContext): void {
  const state = new Map<number, 'active' | 'done'>();
  const visit = (id: number): void => {
    state.set(id, 'active');
    for (const next of ctx.callGraph.get(id) ?? []) {
      if (state.get(next) === 'active') {
        const symbol = ctx.bind.symbols.find((s) => s.id === next);
        if (symbol) {
          ctx.report('GLSL2026', `'${symbol.name}' is called recursively`, { range: symbol.nameRange, fileId: symbol.fileId });
        }
      } else if (!state.has(next)) {
        visit(next);
      }
    }
    state.set(id, 'done');
  };
  for (const id of ctx.callGraph.keys()) {
    if (!state.has(id)) {
      visit(id);
    }
  }
}

function checkSymbols(ctx: CheckContext): void {
  for (const symbol of ctx.bind.symbols) {
    if (symbol.shadows && symbol.kind !== 'macro' && symbol.kind !== 'structMember') {
      ctx.report('GLSL6008', `'${symbol.name}' hides another declaration`, { range: symbol.nameRange, fileId: symbol.fileId }, {
        related: [{ fileId: symbol.shadows.fileId, range: symbol.shadows.nameRange, message: 'Hidden declaration' }],
      });
    }
  }
  for (const reference of ctx.bind.references) {
    if (reference.forwardReference && reference.access === 'call') {
      ctx.report('GLSL2022', `'${reference.name}' is used before it is declared (add a prototype)`, reference, { data: { name: reference.name } });
    }
  }
}

function checkOutputs(ctx: CheckContext, ast: TranslationUnit): void {
  const userOutput = ast.declarations.some((d) => d.kind === 'VariableDeclaration' && d.typeSpec !== null && d.qualifiers.some((q) => q.kind === 'Qualifier' && q.name === 'out'));
  const depthWrites = [];
  for (const reference of ctx.bind.unresolved) {
    if (userOutput && ctx.target.stage === 'fragment' && (reference.name === 'gl_FragColor' || reference.name === 'gl_FragData')) {
      ctx.report('GLSL5007', `'${reference.name}' cannot be used together with user-defined outputs`, reference);
    }
    if (reference.name === 'gl_FragDepth' && reference.access !== 'read') {
      depthWrites.push(reference);
    }
  }
  depthWrites.slice(1).forEach((reference) => ctx.report('GLSL6009', 'gl_FragDepth is written more than once', reference));
}

/** Runs every semantic rule. The returned context keeps types, calls and constant values for the language service. */
export function check(input: CheckInput, target: ShaderTarget, options: CheckOptions = {}): CheckContext {
  const { ast, bind, pre } = input;
  const main = hasMain(ast);
  const ctx = new CheckContext(bind, target, pre.version.declared === false && !main);
  installExpressionChecker(ctx);
  ctx.typeOfSpecifier = (spec) => withDimensions(ctx, baseType(ctx, spec), spec, []);
  const state: InterfaceState = { locations: [] };
  let floatPrecision = !(target.api === 'opengles' && target.stage === 'fragment');

  for (const declaration of ast.declarations) {
    switch (declaration.kind) {
      case 'VariableDeclaration':
        if (!declaration.typeSpec) {
          localSize(ctx, declaration.qualifiers, declaration);
        }
        checkVariableDeclaration(ctx, state, declaration, false, floatPrecision);
        break;
      case 'InterfaceBlock':
        checkBlock(ctx, state, declaration);
        break;
      case 'PrecisionDeclaration':
        if (declaration.typeSpec?.name === 'float') {
          floatPrecision = true;
        }
        if (declaration.typeSpec) {
          baseType(ctx, declaration.typeSpec);
        }
        break;
      case 'FunctionPrototype':
        declareSignature(ctx, declaration);
        break;
      case 'FunctionDefinition': {
        const signature = declareSignature(ctx, declaration.prototype);
        const name = declaration.prototype.name;
        if (name.name === 'main' && (signature.params.length > 0 || signature.returnType.kind !== 'void')) {
          ctx.report('GLSL2025', `main must be declared as 'void main()'`, name);
        }
        ctx.currentFunction = bind.symbolOfDeclaration.get(name.id) ?? bind.globalScope.symbols.get(name.name) ?? null;
        checkFunctionBody(ctx, state, declaration, signature.returnType, floatPrecision);
        ctx.currentFunction = null;
        break;
      }
      default:
        break;
    }
  }
  checkRecursion(ctx);
  checkSymbols(ctx);
  checkOutputs(ctx, ast);

  if (target.stage === 'compute' && !supports(target, 'compute-stage')) {
    ctx.report('GLSL5001', 'Compute shaders require GLSL 4.30, GLSL ES 3.10 or GL_ARB_compute_shader', { range: pre.version.range ?? { start: 0, end: 0 }, fileId: 0 });
  }
  const requireMain = options.requireMain ?? (pre.version.declared && target.stage !== 'unknown');
  if (requireMain && !main) {
    ctx.report('GLSL2024', `A ${target.stage === 'unknown' ? '' : `${target.stage} `}shader needs a 'void main()' function`, { range: pre.version.range ?? { start: 0, end: 0 }, fileId: 0 });
  }
  return ctx;
}

/** Applies the user's severity configuration (and drops `off` diagnostics). */
export function applySeverity(diagnostics: readonly Diagnostic[], settings: CheckOptions['severity']): Diagnostic[] {
  const out: Diagnostic[] = [];
  for (const diagnostic of diagnostics) {
    const fallback = diagnostic.severity ?? diagnosticCatalog().get(diagnostic.code)?.severity ?? 'error';
    const severity = configuredSeverity(diagnostic.code, fallback, settings);
    if (severity !== 'off') {
      out.push(severity === diagnostic.severity ? diagnostic : { ...diagnostic, severity });
    }
  }
  return out;
}
