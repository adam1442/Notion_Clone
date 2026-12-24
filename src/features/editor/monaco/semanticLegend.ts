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
  // GLSL-specific (appended, same rule)
  'glslBuiltinFunction', 'glslBuiltinVariable', 'glslLayoutQualifier', 'glslStorageQualifier', 'glslSwizzle', 'glslExtension', 'macro',
  'glslUniform', 'glslInput', 'glslOutput',
] as const;

/**
 * `lang-*` pseudo modifiers come FIRST: every provider tags its tokens with the language of the model (`tagLanguage`), so a theme can
 * style the same semantic type differently per file type (`class.lang-xaml`). Themes always emit rules for these languages
 * (see themes/tokenRules.ts), so untouched types keep their global look.
 */
export const SEMANTIC_LANGUAGE_MODIFIERS = ['lang-csharp', 'lang-razor', 'lang-xaml'] as const;
/**
 * Language modifiers added later go LAST, so that the bit positions of everything above never change. Monaco matches
 * `type.mod1.mod2` in legend order, so theme rules for these languages put the language after the style modifiers
 * (`variable.deprecated.lang-glsl`, see themes/tokenRules.ts).
 */
export const SEMANTIC_TRAILING_LANGUAGE_MODIFIERS = ['lang-glsl'] as const;
export const SEMANTIC_TOKEN_MODIFIERS = [
  ...SEMANTIC_LANGUAGE_MODIFIERS, 'deprecated', 'static', 'abstract', 'async', 'readonly', ...SEMANTIC_TRAILING_LANGUAGE_MODIFIERS,
] as const;

/** ORs the language modifier bit of `languageId` into every token of a relative-encoded semantic-token array (in place). */
export function tagLanguage(data: Uint32Array, languageId: string): Uint32Array {
  const i = (SEMANTIC_TOKEN_MODIFIERS as readonly string[]).indexOf(`lang-${languageId}`);
  if (i < 0) return data;
  const bit = 1 << i;
  for (let k = 4; k < data.length; k += 5) data[k] |= bit;
  return data;
}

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
