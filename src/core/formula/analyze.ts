import type { Property } from '../model/database';
import type { ID } from '../model/types';
import { checkFormula, collectPropNames, type Schema } from './check';
import { evaluate } from './evaluate';
import type { EvalContext } from './functions';
import { parse } from './parser';
import { T_ANY, type FType, type FValue, type FormulaDiagnostic, type Node } from './types';

export interface FormulaEntry {
  propId: ID;
  name: string;
  source: string;
  ast: Node | null;
  /** Static result type (`any` while the formula has an error, so dependants keep working). */
  type: FType;
  /** Property ids read via prop("…"), excluding unresolved names. */
  deps: ID[];
  error: FormulaDiagnostic | null;
}

export interface FormulaPlan {
  entries: ReadonlyMap<ID, FormulaEntry>;
  /** Evaluation order of valid formulas: every formula after the formulas it reads. */
  order: readonly ID[];
  /** Reverse edges: property id -> formulas that read it directly. */
  readers: ReadonlyMap<ID, readonly ID[]>;
  byName: ReadonlyMap<string, ID>;
}

/**
 * Builds the dependency graph of all formula properties of a database, detects cycles and infers
 * types in topological order. `baseTypes` gives the static type of every NON-formula property
 * (rollups are typed by core/computed).
 *
 * Why a graph (instead of re-evaluating everything per edit): editing one cell must recompute only
 * the formulas that (transitively) read that cell; `dependentsOf` walks `readers` for that.
 */
export function planFormulas(
  properties: readonly Property[],
  baseTypes: ReadonlyMap<ID, FType>,
): FormulaPlan {
  const formulas = properties.filter((p) => p.type === 'formula');
  const byName = new Map<string, ID>();
  for (const p of properties) if (!byName.has(p.name)) byName.set(p.name, p.id);

  const entries = new Map<ID, FormulaEntry>();
  const parsed = new Map<ID, Node>();
  for (const p of formulas) {
    const source = p.formula?.expression ?? '';
    const entry: FormulaEntry = { propId: p.id, name: p.name, source, ast: null, type: T_ANY, deps: [], error: null };
    entries.set(p.id, entry);
    if (source.trim() === '') {
      entry.error = { code: 'empty', params: {}, start: 0, end: 0 };
      continue;
    }
    const result = parse(source);
    if (!result.ok) {
      entry.error = result.error;
      continue;
    }
    entry.ast = result.ast;
    parsed.set(p.id, result.ast);
    const refs = collectPropNames(result.ast);
    entry.deps = [...new Set(refs.flatMap((r) => (byName.has(r.name) ? [byName.get(r.name) as ID] : [])))];
  }

  // ---- cycle detection (DFS with colours) over formula -> formula edges
  const colour = new Map<ID, 0 | 1 | 2>();
  const stack: ID[] = [];
  const inCycle = new Map<ID, FormulaDiagnostic>();
  const visit = (id: ID): void => {
    colour.set(id, 1);
    stack.push(id);
    const entry = entries.get(id);
    for (const dep of entry?.deps ?? []) {
      if (!entries.has(dep)) continue;
      const state = colour.get(dep) ?? 0;
      if (state === 1) {
        const from = stack.indexOf(dep);
        const members = stack.slice(from);
        const names = [...members, dep].map((m) => entries.get(m)?.name ?? m);
        for (const m of members) {
          const me = entries.get(m);
          const nextName = entries.get(members[(members.indexOf(m) + 1) % members.length] as ID)?.name ?? '';
          const ref = me?.ast ? collectPropNames(me.ast).find((r) => r.name === nextName) : undefined;
          inCycle.set(m, {
            code: members.length === 1 ? 'selfReference' : 'cycle',
            params: { path: names.join(' → ') },
            start: ref?.start ?? 0,
            end: ref?.end ?? 0,
          });
        }
      } else if (state === 0) visit(dep);
    }
    stack.pop();
    colour.set(id, 2);
  };
  for (const id of entries.keys()) if ((colour.get(id) ?? 0) === 0) visit(id);

  // ---- type inference in dependency order (post-order DFS over acyclic part)
  const types = new Map<ID, FType>(baseTypes);
  const order: ID[] = [];
  const done = new Set<ID>();
  const typeOf = (id: ID): void => {
    if (done.has(id)) return;
    done.add(id);
    const entry = entries.get(id);
    if (!entry) return;
    const cyc = inCycle.get(id);
    if (cyc) {
      entry.error = cyc;
      types.set(id, T_ANY);
      return;
    }
    for (const dep of entry.deps) if (entries.has(dep)) typeOf(dep);
    if (!entry.ast) {
      types.set(id, T_ANY);
      return;
    }
    const schema: Schema = new Map(
      properties.map((p) => [p.name, { id: p.id, type: types.get(p.id) ?? T_ANY }] as const),
    );
    const checked = checkFormula(entry.ast, schema);
    if (!checked.ok) {
      entry.error = checked.error;
      types.set(id, T_ANY);
      return;
    }
    entry.type = checked.type;
    types.set(id, checked.type);
    order.push(id);
  };
  for (const id of entries.keys()) typeOf(id);
  // Formulas reading a failed formula are still valid (typed `any`) but must evaluate after it.

  const readers = new Map<ID, ID[]>();
  for (const entry of entries.values()) {
    for (const dep of entry.deps) {
      const list = readers.get(dep) ?? [];
      list.push(entry.propId);
      readers.set(dep, list);
    }
  }
  return { entries, order, readers, byName };
}

/** Formulas that must be recomputed when any of `changed` properties changes (transitive, in order). */
export function dependentsOf(plan: FormulaPlan, changed: Iterable<ID>): Set<ID> {
  const out = new Set<ID>();
  const queue: ID[] = [...changed];
  while (queue.length > 0) {
    const id = queue.pop() as ID;
    for (const reader of plan.readers.get(id) ?? []) {
      if (!out.has(reader)) {
        out.add(reader);
        queue.push(reader);
      }
    }
  }
  return out;
}

export interface RowEvalOptions {
  /** Only these formulas are recomputed; the rest are taken from `previous`. */
  only?: ReadonlySet<ID>;
  previous?: ReadonlyMap<ID, FValue>;
}

/**
 * Evaluates the formulas of ONE row. `read` supplies non-formula property values (already
 * converted to FValue). Errors evaluate to null (the editor shows the diagnostic).
 */
export function evaluateRow(
  plan: FormulaPlan,
  read: (propId: ID) => FValue,
  ctx: EvalContext,
  options: RowEvalOptions = {},
): Map<ID, FValue> {
  const values = new Map<ID, FValue>();
  for (const id of plan.order) {
    if (options.only && !options.only.has(id)) {
      values.set(id, options.previous?.get(id) ?? null);
      continue;
    }
    const entry = plan.entries.get(id);
    if (!entry?.ast) {
      values.set(id, null);
      continue;
    }
    const result = evaluate(entry.ast, {
      ctx,
      prop: (name) => {
        const target = plan.byName.get(name);
        if (target === undefined) return null;
        return plan.entries.has(target) ? (values.get(target) ?? null) : read(target);
      },
    });
    values.set(id, result.ok ? result.value : null);
  }
  return values;
}
