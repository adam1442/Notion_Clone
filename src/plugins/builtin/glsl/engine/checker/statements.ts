// Statements and flow: conditions, returns, jumps, unreachable code and use-before-assignment.
import { childrenOf, walk } from '../ast';
import type { Expression, FunctionDefinition, Node, VariableDeclaration } from '../ast';
import { ERROR, BOOL, isError, typeName, typesEqual } from '../types/model';
import type { GType } from '../types/model';
import type { CheckContext } from './context';
import { checkVariableDeclaration } from './declarations';
import type { InterfaceState } from './declarations';
import { requireBool, requireConversion } from './expressions';

interface Flow {
  returnType: GType;
  loops: number;
  switches: number;
  returns: number;
}

/** Whether control can reach the end of `node`. */
export function completes(node: Node): boolean {
  switch (node.kind) {
    case 'JumpStatement':
      return false;
    case 'CompoundStatement':
      return node.statements.every(completes);
    case 'IfStatement':
      return !node.alternate || completes(node.consequent) || completes(node.alternate);
    case 'SwitchStatement': {
      const statements = node.body.statements;
      const hasDefault = statements.some((s) => s.kind === 'CaseLabel' && s.test === null);
      let canBreak = false;
      walk(node.body, (child) => {
        canBreak ||= child.kind === 'JumpStatement' && child.keyword === 'break';
      });
      const last = statements[statements.length - 1];
      return !hasDefault || canBreak || !last || completes(last);
    }
    case 'ForStatement':
    case 'WhileStatement':
    case 'DoWhileStatement': {
      const condition = node.condition;
      const endless = !condition || (condition.kind === 'Literal' && condition.value === true);
      let breaks = false;
      walk(node.body, (child) => {
        breaks ||= child.kind === 'JumpStatement' && child.keyword === 'break';
      });
      return !endless || breaks;
    }
    default:
      return true;
  }
}

function condition(ctx: CheckContext, state: InterfaceState, node: Expression | VariableDeclaration, precision: boolean): void {
  if (node.kind === 'VariableDeclaration') {
    checkVariableDeclaration(ctx, state, node, true, precision);
    return;
  }
  requireBool(ctx, node, ctx.expr(node, BOOL).type);
}

function statement(ctx: CheckContext, state: InterfaceState, node: Node, flow: Flow, precision: boolean): void {
  const visit = (child: Node): void => statement(ctx, state, child, flow, precision);
  switch (node.kind) {
    case 'CompoundStatement': {
      let dead = false;
      for (const child of node.statements) {
        if (child.kind === 'CaseLabel') {
          dead = false;
        } else if (dead) {
          ctx.report('GLSL6002', 'Unreachable code', child, { tags: ['unnecessary'] });
          dead = false;
          visit(child);
          continue;
        }
        visit(child);
        if (child.kind === 'JumpStatement') {
          dead = true;
        }
      }
      break;
    }
    case 'ExpressionStatement':
      ctx.expr(node.expression);
      break;
    case 'DeclarationStatement':
      if (node.declaration.kind === 'VariableDeclaration') {
        checkVariableDeclaration(ctx, state, node.declaration, true, precision);
      }
      break;
    case 'IfStatement':
      condition(ctx, state, node.condition, precision);
      visit(node.consequent);
      if (node.alternate) {
        visit(node.alternate);
      }
      break;
    case 'ForStatement':
    case 'WhileStatement':
    case 'DoWhileStatement':
      if (node.kind === 'ForStatement' && node.init) {
        visit(node.init);
      }
      if (node.condition) {
        condition(ctx, state, node.condition, precision);
      }
      if (node.kind === 'ForStatement' && node.update) {
        ctx.expr(node.update);
      }
      flow.loops++;
      visit(node.body);
      flow.loops--;
      break;
    case 'SwitchStatement': {
      const selector = ctx.expr(node.selector).type;
      const integer = selector.kind === 'scalar' && (selector.scalar === 'int' || selector.scalar === 'uint');
      if (!integer && !isError(selector)) {
        ctx.report('GLSL3025', `switch needs an int or uint, not '${typeName(selector)}'`, node.selector);
      }
      const seen = new Set<unknown>();
      for (const child of node.body.statements) {
        if (child.kind !== 'CaseLabel') {
          continue;
        }
        let key: unknown = 'default';
        if (child.test) {
          const label = ctx.expr(child.test);
          if (!isError(label.type) && (!label.constant || (integer && !typesEqual(label.type, selector) && label.type.kind !== 'scalar'))) {
            ctx.report('GLSL3025', 'Case labels must be constant integers', child.test);
          }
          key = label.value ?? child.test;
        }
        if (seen.has(key)) {
          ctx.report('GLSL3026', key === 'default' ? 'Duplicate default label' : `Duplicate case value ${String(key)}`, child);
        }
        seen.add(key);
      }
      flow.switches++;
      visit(node.body);
      flow.switches--;
      break;
    }
    case 'JumpStatement':
      if (node.keyword === 'return') {
        flow.returns++;
        const type = node.value ? ctx.expr(node.value, flow.returnType).type : null;
        if (type === null && flow.returnType.kind !== 'void') {
          ctx.report('GLSL3015', `Function must return '${typeName(flow.returnType)}'`, node);
        } else if (type !== null && node.value) {
          if (flow.returnType.kind === 'void') {
            ctx.report('GLSL3015', 'A void function cannot return a value', node.value);
          } else {
            requireConversion(ctx, node.value, type, flow.returnType, 'Return value');
          }
        }
      } else if (node.keyword === 'break' && flow.loops === 0 && flow.switches === 0) {
        ctx.report('GLSL3028', `'break' outside a loop or switch`, node);
      } else if (node.keyword === 'continue' && flow.loops === 0) {
        ctx.report('GLSL3028', `'continue' outside a loop`, node);
      } else if (node.keyword === 'discard' && ctx.target.stage !== 'fragment' && ctx.target.stage !== 'unknown') {
        ctx.report('GLSL4017', `'discard' is only allowed in fragment shaders`, node);
      }
      if (node.value && node.keyword !== 'return') {
        ctx.expr(node.value);
      }
      break;
    case 'CaseLabel':
      if (node.test) {
        ctx.expr(node.test);
      }
      break;
    default:
      break;
  }
}

/**
 * Deliberately conservative: a local declared without initializer is reported only when its first use in source
 * order is a read and nothing writes it inside a loop that contains that read.
 */
function uninitialisedLocals(ctx: CheckContext, definition: FunctionDefinition): void {
  const loops: Node[] = [];
  const locals: Array<{ symbolId: number; name: string }> = [];
  walk(definition.body, (node) => {
    if (node.kind === 'ForStatement' || node.kind === 'WhileStatement' || node.kind === 'DoWhileStatement') {
      loops.push(node);
    }
    if (node.kind === 'DeclarationStatement' && node.declaration.kind === 'VariableDeclaration') {
      for (const declarator of node.declaration.declarators) {
        const symbol = ctx.bind.symbolOfDeclaration.get(declarator.name.id);
        const type = symbol ? (ctx.symbolTypes.get(symbol.id) ?? ERROR) : ERROR;
        if (symbol && !declarator.initializer && (type.kind === 'scalar' || type.kind === 'vector' || type.kind === 'matrix')) {
          locals.push({ symbolId: symbol.id, name: symbol.name });
        }
      }
    }
  });
  for (const local of locals) {
    const symbol = ctx.bind.symbols.find((s) => s.id === local.symbolId);
    const references = symbol ? [...symbol.references].sort((a, b) => a.range.start - b.range.start) : [];
    const first = references[0];
    if (!first?.node || first.viaMacro || first.access !== 'read' || ctx.outArguments.has(first.node.id) || isWriteTarget(first.node)) {
      continue;
    }
    const writtenInLoop = loops.some(
      (loop) =>
        loop.range.start <= first.range.start &&
        first.range.end <= loop.range.end &&
        references.some((r) => r.range.start >= loop.range.start && r.range.end <= loop.range.end && (r.access !== 'read' || (r.node !== null && (ctx.outArguments.has(r.node.id) || isWriteTarget(r.node))))),
    );
    if (!writtenInLoop) {
      ctx.report('GLSL6001', `'${local.name}' is used before it is assigned`, first.node, { data: { name: local.name } });
    }
  }
}

/** `v.x = …`, `m[1] = …`: the identifier is (part of) an assignment target. */
function isWriteTarget(node: Node): boolean {
  let current: Node = node;
  while (current.parent && (current.parent.kind === 'MemberExpression' || current.parent.kind === 'IndexExpression') && childrenOf(current.parent)[0] === current) {
    current = current.parent;
  }
  return current.parent?.kind === 'AssignmentExpression' && current.parent.left === current;
}

export function checkFunctionBody(ctx: CheckContext, state: InterfaceState, definition: FunctionDefinition, returnType: GType, precision: boolean): void {
  const flow: Flow = { returnType, loops: 0, switches: 0, returns: 0 };
  statement(ctx, state, definition.body, flow, precision);
  if (returnType.kind !== 'void' && !isError(returnType)) {
    const name = definition.prototype.name;
    if (flow.returns === 0) {
      ctx.report('GLSL3029', `'${name.name}' must return '${typeName(returnType)}' but has no return statement`, name);
    } else if (completes(definition.body)) {
      ctx.report('GLSL6003', `Not every path of '${name.name}' returns a value`, name);
    }
  }
  uninitialisedLocals(ctx, definition);
}
