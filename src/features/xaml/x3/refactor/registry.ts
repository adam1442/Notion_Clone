import { CREATE_VM_COMMAND, CREATE_VM_PROPERTY } from './bindingFix';
import { INSPECTION_ACTIONS } from './inspectionFixes';
import { ATTR_TO_ELEMENT, ELEMENT_TO_ATTR, GENERATE_NAME } from './convert';
import { ADD_DESIGN_DATACONTEXT } from './designData';
import { EXTRACT_RESOURCE, EXTRACT_STYLE } from './extract';
import { ADD_MISSING_GRID_DEFS, EXPAND_GRID_SHORTHAND, GRID_TO_SHORTHAND, INSERT_GRID_DEFS, NORMALIZE_GRID_LENGTHS } from './grid';
import type { RefactorAction, RefCtx } from './types';
import { UNWRAP_ACTION, WRAP_ACTIONS } from './wrap';
import { ADD_MISSING_XMLNS, REMOVE_UNUSED_XMLNS, SORT_XMLNS } from './xmlns';

/** Every XAML refactoring / quick fix of X3, in menu order. */
export const REFACTOR_ACTIONS: RefactorAction[] = [
  ...WRAP_ACTIONS,
  UNWRAP_ACTION,
  ATTR_TO_ELEMENT,
  ELEMENT_TO_ATTR,
  EXTRACT_RESOURCE,
  EXTRACT_STYLE,
  GENERATE_NAME,
  ADD_MISSING_XMLNS,
  REMOVE_UNUSED_XMLNS,
  SORT_XMLNS,
  ADD_MISSING_GRID_DEFS,
  INSERT_GRID_DEFS,
  NORMALIZE_GRID_LENGTHS,
  GRID_TO_SHORTHAND,
  EXPAND_GRID_SHORTHAND,
  ADD_DESIGN_DATACONTEXT,
  CREATE_VM_PROPERTY,
  CREATE_VM_COMMAND,
  ...INSPECTION_ACTIONS,
];

export const actionById = (id: string): RefactorAction | undefined => REFACTOR_ACTIONS.find((a) => a.id === id);

export function availableActions(ctx: RefCtx): RefactorAction[] {
  const out: RefactorAction[] = [];
  for (const a of REFACTOR_ACTIONS) {
    try {
      if (a.available(ctx)) out.push(a);
    } catch {
      // an action that cannot analyse this document is simply not offered
    }
  }
  return out;
}
