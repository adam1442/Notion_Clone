import type { FormulaDiagnostic, FType } from '../formula/types';
import type { EvalContext } from '../formula/functions';
import type { DatabaseMeta } from '../model/database';
import type { ID, Page, PropValue } from '../model/types';
import { Computer, type ComputeWorld } from './materialize';

export interface FormulaPreview {
  error: FormulaDiagnostic | null;
  type: FType;
  value: PropValue;
}

/**
 * Live result of a DRAFT expression for the formula editor: evaluates the draft against one row
 * with a throw-away cache, so typing never pollutes the real memoised results.
 */
export function previewFormula(
  draft: string,
  propId: ID,
  meta: DatabaseMeta,
  row: Page | undefined,
  world: ComputeWorld,
  ctx: EvalContext,
): FormulaPreview {
  const draftMeta: DatabaseMeta = {
    ...meta,
    properties: meta.properties.map((p) =>
      p.id === propId ? { ...p, formula: { expression: draft } } : p,
    ),
  };
  const scoped: ComputeWorld = { ...world, metas: { ...world.metas, [meta.pageId]: draftMeta } };
  const result = new Computer().materialize(meta.pageId, row ? [row] : [], scoped, ctx);
  const entry = result.plan?.entries.get(propId);
  return {
    error: entry?.error ?? null,
    type: entry?.type ?? 'any',
    value: result.rows[0]?.props[propId] ?? null,
  };
}
