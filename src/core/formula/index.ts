import { checkFormula, type Schema } from './check';
import { evaluate, type EvalResult } from './evaluate';
import type { EvalContext } from './functions';
import { parse } from './parser';
import type { FType, FValue, FormulaDiagnostic, Node } from './types';

export { parse, print, strip } from './parser';
export { tokenize, type Token } from './tokenizer';
export { checkFormula, collectPropNames, type Schema } from './check';
export { evaluate, type EvalEnv, type EvalResult } from './evaluate';
export { planFormulas, dependentsOf, evaluateRow, type FormulaPlan, type FormulaEntry } from './analyze';
export { FUNCTION_DOCS, ALL_FUNCTION_NAMES, toText, type EvalContext, type FnCategory } from './functions';
export { parseIsoDate, dateToIso, wallClock, formatFormulaDate, type DateLocale } from './dates';
export * from './types';

export type CompileResult =
  { ok: true; ast: Node; type: FType; deps: string[] } | { ok: false; error: FormulaDiagnostic };

/** Parse + type-check in one step (used by the editor's live validation). */
export function compile(source: string, schema: Schema): CompileResult {
  if (source.trim() === '') return { ok: false, error: { code: 'empty', params: {}, start: 0, end: 0 } };
  const parsed = parse(source);
  if (!parsed.ok) return parsed;
  const checked = checkFormula(parsed.ast, schema);
  return checked.ok ? { ok: true, ast: parsed.ast, type: checked.type, deps: checked.deps } : checked;
}

/** Parse, check and evaluate with values by property name: handy for tests and the live preview. */
export function run(
  source: string,
  schema: Schema,
  values: ReadonlyMap<string, FValue>,
  ctx: EvalContext,
): EvalResult {
  const compiled = compile(source, schema);
  if (!compiled.ok) return compiled;
  return evaluate(compiled.ast, { ctx, prop: (name) => values.get(name) ?? null });
}
