// Maps the engine's semantic-token legend onto the application's shared legend (pure).
import { TOKEN_MODIFIERS, TOKEN_TYPES } from '../engine/service/semanticTokens';
import type { TokenModifier, TokenType } from '../engine/service/semanticTokens';
import { remapSemanticTokens } from '@/plugins/semantic';

/** Engine token type → shared legend type. */
export const TYPE_MAP: Record<TokenType, string> = {
  type: 'class',
  struct: 'struct',
  function: 'function',
  builtinFunction: 'glslBuiltinFunction',
  parameter: 'parameter',
  variable: 'variable',
  uniform: 'glslUniform',
  inputVar: 'glslInput',
  outputVar: 'glslOutput',
  sharedVar: 'field',
  constant: 'constant',
  field: 'field',
  macro: 'macro',
  keyword: 'keyword',
  controlKeyword: 'controlKeyword',
  storageQualifier: 'glslStorageQualifier',
  layoutQualifier: 'glslLayoutQualifier',
  layoutId: 'glslLayoutQualifier',
  precisionQualifier: 'glslStorageQualifier',
  interpolationQualifier: 'glslStorageQualifier',
  swizzle: 'glslSwizzle',
  number: 'number',
  string: 'string',
  comment: 'comment',
  docComment: 'xmlDocComment',
  directive: 'preprocessor',
  extensionName: 'glslExtension',
  label: 'label',
  operator: 'operator',
  builtinVariable: 'glslBuiltinVariable',
};

/** Only modifiers that themes style are kept; the others have no rule in any theme. */
const MODIFIER_MAP: Partial<Record<TokenModifier, string>> = { deprecated: 'deprecated', static: 'static', readonly: 'readonly' };

export function remapTokens(data: Uint32Array, target: { tokenTypes: readonly string[]; tokenModifiers: readonly string[] }): Uint32Array {
  const source = {
    tokenTypes: TOKEN_TYPES.map((t) => TYPE_MAP[t]),
    tokenModifiers: TOKEN_MODIFIERS.map((m) => MODIFIER_MAP[m] ?? ''),
  };
  return Uint32Array.from(remapSemanticTokens(Array.from(data), source, { types: target.tokenTypes, modifiers: target.tokenModifiers }, 'glsl'));
}
