/**
 * Normalized semantic token contract shared with agent 3 (LSP). The agent-3 adapter maps Roslyn's custom names
 * ("class name", "method name", …) onto `SEMANTIC_TOKEN_TYPES` and its modifiers onto `SEMANTIC_TOKEN_MODIFIERS`.
 *
 * RECIPE (verified, see DECISIONS D16): Monaco resolves a semantic token by matching the string
 * `type.mod1.mod2…` — modifiers in LEGEND ORDER — against the theme `rules` with ordinary prefix matching
 * (`TokenTheme._match`). There are no wildcards, so a modifier can only be styled when it comes early in the legend.
 * Hence the modifier order below: the styled ones (`deprecated`, `static`) come first.
 */
export const SEMANTIC_TOKEN_TYPES = [
  'namespace', 'class', 'struct', 'enum', 'interface', 'typeParameter', 'delegate', 'record',
  'method', 'extensionMethod', 'function', 'property', 'field', 'event', 'enumMember', 'constant',
  'parameter', 'variable', 'local', 'label', 'keyword', 'controlKeyword', 'operator', 'overloadedOperator',
  'string', 'stringEscape', 'number', 'comment',
  'xmlDocComment', 'xmlDocTag', 'xmlDocAttribute', 'xmlDocString',
  'regexComment', 'regexCharacterClass', 'regexAnchor', 'regexQuantifier', 'regexGrouping', 'regexAlternation', 'regexText', 'regexEscape',
  'preprocessor', 'excludedCode',
  // XAML-specific (appended: indices of the existing types must not change)
  'xamlPrefix', 'xamlMarkupExtension', 'xamlAttachedProperty',
] as const;

export const SEMANTIC_TOKEN_MODIFIERS = ['deprecated', 'static', 'abstract', 'async', 'readonly'] as const;

export type SemanticTokenType = (typeof SEMANTIC_TOKEN_TYPES)[number];
export type SemanticTokenModifier = (typeof SEMANTIC_TOKEN_MODIFIERS)[number];

export const SEMANTIC_LEGEND = {
  tokenTypes: [...SEMANTIC_TOKEN_TYPES],
  tokenModifiers: [...SEMANTIC_TOKEN_MODIFIERS],
};

export function semanticTypeIndex(type: SemanticTokenType): number {
  return SEMANTIC_TOKEN_TYPES.indexOf(type);
}

export function semanticModifierBits(mods: readonly SemanticTokenModifier[]): number {
  let bits = 0;
  for (const m of mods) bits |= 1 << SEMANTIC_TOKEN_MODIFIERS.indexOf(m);
  return bits;
}
