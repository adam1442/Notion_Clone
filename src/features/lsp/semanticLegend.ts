import type { SemanticTokensLegend } from 'vscode-languageserver-types';
import { SEMANTIC_TOKEN_MODIFIERS, SEMANTIC_TOKEN_TYPES, type SemanticTokenModifier, type SemanticTokenType } from '@/features/editor/monaco/semanticLegend';

/**
 * Server legend → normalized legend (agent 2's `SEMANTIC_TOKEN_TYPES`). This file is THE place to correct the
 * mapping after testing against a real Roslyn LS / csharp-ls. Unknown names fall back to the nearest standard type
 * (suffix " name" stripped, then the standard table); `null` drops the token (the theme's Monarch colors remain).
 */
type Alias = SemanticTokenType | null;

const STANDARD: Record<string, Alias> = {
  namespace: 'namespace', type: 'class', class: 'class', enum: 'enum', interface: 'interface', struct: 'struct',
  typeParameter: 'typeParameter', parameter: 'parameter', variable: 'variable', property: 'property', enumMember: 'enumMember',
  event: 'event', function: 'function', method: 'method', macro: 'preprocessor', keyword: 'keyword', modifier: 'keyword',
  comment: 'comment', string: 'string', number: 'number', regexp: 'regexText', operator: 'operator', decorator: 'class',
  label: 'label', delegate: 'delegate', record: 'record', constant: 'constant', local: 'local',
};

const ROSLYN: Record<string, Alias> = {
  'namespace name': 'namespace', 'class name': 'class', 'record class name': 'record', 'struct name': 'struct',
  'record struct name': 'record', 'interface name': 'interface', 'enum name': 'enum', 'delegate name': 'delegate',
  'module name': 'class', 'type parameter name': 'typeParameter', 'method name': 'method', 'extension method name': 'extensionMethod',
  'property name': 'property', 'field name': 'field', 'enum member name': 'enumMember', 'constant name': 'constant',
  'local name': 'local', 'parameter name': 'parameter', 'label name': 'label', 'event name': 'event',
  'keyword - control': 'controlKeyword', 'operator - overloaded': 'overloadedOperator', 'string - escape character': 'stringEscape',
  'string - verbatim': 'string', 'preprocessor keyword': 'preprocessor', 'preprocessor text': 'preprocessor', 'excluded code': 'excludedCode',
  'xml doc comment - attribute name': 'xmlDocAttribute', 'xml doc comment - attribute quotes': 'xmlDocString',
  'xml doc comment - attribute value': 'xmlDocString', 'xml doc comment - cdata section': 'xmlDocTag',
  'xml doc comment - comment': 'xmlDocComment', 'xml doc comment - delimiter': 'xmlDocTag', 'xml doc comment - entity reference': 'xmlDocTag',
  'xml doc comment - name': 'xmlDocTag', 'xml doc comment - processing instruction': 'xmlDocTag', 'xml doc comment - text': 'xmlDocComment',
  'regex - comment': 'regexComment', 'regex - character class': 'regexCharacterClass', 'regex - anchor': 'regexAnchor',
  'regex - quantifier': 'regexQuantifier', 'regex - grouping': 'regexGrouping', 'regex - alternation': 'regexAlternation',
  'regex - text': 'regexText', 'regex - self escaped character': 'regexEscape', 'regex - other escape': 'regexEscape',
  identifier: null, text: null, punctuation: null, 'whitespace': null,
};

/** Names a Roslyn-style client advertises so the server answers with its rich (custom) legend. */
export const ROSLYN_TOKEN_TYPES: readonly string[] = Object.keys(ROSLYN).filter((k) => ROSLYN[k] !== null);

const MODIFIERS: Record<string, SemanticTokenModifier | null> = {
  deprecated: 'deprecated', static: 'static', abstract: 'abstract', async: 'async', readonly: 'readonly',
  'static symbol': 'static', 'deprecated symbol': 'deprecated',
};

export interface SemanticLegendMap {
  /** server type index → normalized type index (−1 = drop token). */
  types: number[];
  /** server modifier bit position → normalized bit mask (0 = ignore). */
  modifiers: number[];
  /** Server type names that could not be mapped (shown in the dev panel). */
  unmapped: string[];
}

function mapType(name: string, extra?: Record<string, Alias>): Alias | undefined {
  if (extra && name in extra) return extra[name];
  if (name in ROSLYN) return ROSLYN[name];
  if (name in STANDARD) return STANDARD[name];
  if (name.endsWith(' name')) return mapType(name.slice(0, -5), extra);
  if (name.startsWith('xml doc comment')) return 'xmlDocComment';
  if (name.startsWith('regex')) return 'regexText';
  const head = name.split(/[ -]/)[0];
  if (head !== name && head in STANDARD) return STANDARD[head];
  return undefined;
}

export function buildLegendMap(legend: SemanticTokensLegend, extra?: Record<string, Alias>): SemanticLegendMap {
  const unmapped: string[] = [];
  const types = legend.tokenTypes.map((t) => {
    const m = mapType(t, extra);
    if (m === undefined) unmapped.push(t);
    return m ? SEMANTIC_TOKEN_TYPES.indexOf(m) : -1;
  });
  const modifiers = legend.tokenModifiers.map((m) => {
    const t = MODIFIERS[m];
    return t ? 1 << SEMANTIC_TOKEN_MODIFIERS.indexOf(t) : 0;
  });
  return { types, modifiers, unmapped };
}

/** Rewrites relative-encoded LSP tokens into the normalized legend, dropping unmapped types (re-delta-encoding). */
export function remapSemanticTokens(data: ArrayLike<number>, map: SemanticLegendMap): Uint32Array {
  const out = new Uint32Array(data.length);
  let n = 0;
  let line = 0;
  let char = 0;
  let lastLine = 0;
  let lastChar = 0;
  for (let i = 0; i + 4 < data.length; i += 5) {
    const dl = data[i];
    line += dl;
    char = dl === 0 ? char + data[i + 1] : data[i + 1];
    const t = map.types[data[i + 3]] ?? -1;
    if (t < 0) continue;
    let mods = 0;
    const raw = data[i + 4];
    for (let b = 0; raw >>> b !== 0 && b < 31; b++) if (raw & (1 << b)) mods |= map.modifiers[b] ?? 0;
    const dLine = line - lastLine;
    out[n++] = dLine;
    out[n++] = dLine === 0 ? char - lastChar : char;
    out[n++] = data[i + 2];
    out[n++] = t;
    out[n++] = mods;
    lastLine = line;
    lastChar = char;
  }
  return out.slice(0, n);
}
