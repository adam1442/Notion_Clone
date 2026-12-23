import type * as Monaco from 'monaco-editor';

/**
 * Custom C# Monarch grammar (replaces Monaco's stock one). Pre-LSP highlighting approximates what Roslyn semantic
 * tokens will later refine, using lexical heuristics: PascalCase identifiers that are not member accesses are types,
 * `ident(` is a method, `.Pascal` is a property, `T`/`TKey` are type parameters, `I`+Upper are interfaces.
 * NOTE: the lexer uses the `u` regex flag (unicode: true) → no `\"`, `\'`, `\#` style identity escapes below.
 */

export const CSHARP_ID = 'csharp';

/**
 * Monarch only evaluates `$` rules on EMPTY lines (the loop ends at pos === lineLength), so states that must end with the
 * line pop via the `@eos` guard on their last token instead.
 */
const eolPop = (token: string): Monaco.languages.IMonarchLanguageAction => ({ cases: { '@eos': { token, next: '@pop' }, '@default': token } }) as never;
const enter = (token: string, next: string): Monaco.languages.IMonarchLanguageAction => ({ cases: { '@eos': token, '@default': { token, next } } }) as never;

const KEYWORDS = [
  'abstract', 'as', 'base', 'bool', 'break', 'byte', 'case', 'catch', 'char', 'checked', 'class', 'const', 'continue', 'decimal', 'default',
  'delegate', 'do', 'double', 'else', 'enum', 'event', 'explicit', 'extern', 'false', 'finally', 'fixed', 'float', 'for', 'foreach', 'goto',
  'if', 'implicit', 'in', 'int', 'interface', 'internal', 'is', 'lock', 'long', 'namespace', 'new', 'null', 'object', 'operator', 'out',
  'override', 'params', 'private', 'protected', 'public', 'readonly', 'ref', 'return', 'sbyte', 'sealed', 'short', 'sizeof', 'stackalloc',
  'static', 'string', 'struct', 'switch', 'this', 'throw', 'true', 'try', 'typeof', 'uint', 'ulong', 'unchecked', 'unsafe', 'ushort',
  'using', 'virtual', 'void', 'volatile', 'while', 'nint', 'nuint',
];
const CONTROL = ['if', 'else', 'switch', 'case', 'default', 'for', 'foreach', 'while', 'do', 'break', 'continue', 'return', 'goto', 'throw', 'try', 'catch', 'finally', 'yield', 'await'];
const TYPE_KEYWORDS = ['bool', 'byte', 'char', 'decimal', 'double', 'float', 'int', 'long', 'object', 'sbyte', 'short', 'string', 'uint', 'ulong', 'ushort', 'void', 'nint', 'nuint', 'var', 'dynamic'];
// Contextual keywords that are safe to color everywhere.
const CONTEXTUAL = ['var', 'async', 'await', 'partial', 'yield', 'nameof', 'dynamic', 'where', 'unmanaged', 'managed', 'notnull', 'record', 'required', 'scoped', 'file', 'init', 'field', 'global', 'with', 'when', 'and', 'or', 'not', 'get', 'set', 'add', 'remove', 'value', 'alias', 'args', 'select', 'from', 'orderby', 'group', 'into', 'join', 'let', 'on', 'equals', 'by', 'ascending', 'descending'];

export const csharpMonarch: Monaco.languages.IMonarchLanguage = {
  defaultToken: '',
  tokenPostfix: '.cs',
  unicode: true,
  keywords: KEYWORDS,
  controlKeywords: CONTROL,
  typeKeywords: TYPE_KEYWORDS,
  contextual: CONTEXTUAL,
  ident: /[\p{L}_][\p{L}\p{N}_\u200c\u200d]*/u,
  escapes: /\\(?:[abfnrtv\\"'0]|x[0-9a-fA-F]{1,4}|u[0-9a-fA-F]{4}|U[0-9a-fA-F]{8})/,

  tokenizer: {
    root: [
      // preprocessor directives
      [/^(\s*)(#\s*(?:region|endregion))(.*$)/, ['white', 'preprocessor', 'preprocessor.region']],
      [/^(\s*)(#\s*[a-z]+)(.*$)/, ['white', 'preprocessor', 'preprocessor.text']],
      // attributes at line start / after another attribute / in parameter lists
      [/^(\s*)(\[)(?=\s*(?:[a-z]+\s*:\s*)?[\p{Lu}@])/u, ['white', { token: 'attribute.bracket', next: '@attribute' }]],
      [/([(,]\s*)(\[)(?=\s*(?:[a-z]+\s*:\s*)?[\p{Lu}@])/u, ['', { token: 'attribute.bracket', next: '@attribute' }]],
      { include: '@expression' },
    ],

    expression: [
      { include: '@whitespace' },
      // strings: raw → interpolated verbatim → interpolated → verbatim → regular
      [/(\$+)("{3,})/, { token: 'string.raw', next: '@irawstring.$2' }],
      [/()("{3,})/, { token: 'string.raw', next: '@rawstring.$2' }],
      [/\$@"|@\$"/, { token: 'string.interpolated', next: '@istringVerbatim' }],
      [/\$"/, enter('string.interpolated', '@istring')],
      [/@"/, { token: 'string.verbatim', next: '@verbatim' }],
      [/"/, enter('string', '@string')],
      [/'(?:[^'\\\n]|\\.|\\u[0-9a-fA-F]{4}|\\x[0-9a-fA-F]{1,4})'/, 'string.char'],
      // numbers
      [/0[xX][0-9a-fA-F_]+(?:[uU]?[lL]?|[lL][uU])?/, 'number.hex'],
      [/0[bB][01_]+(?:[uU]?[lL]?|[lL][uU])?/, 'number.binary'],
      [/\d[\d_]*\.\d[\d_]*(?:[eE][+-]?\d+)?[fFdDmM]?/, 'number.float'],
      [/\.\d[\d_]*(?:[eE][+-]?\d+)?[fFdDmM]?/, 'number.float'],
      [/\d[\d_]*[eE][+-]?\d+[fFdDmM]?/, 'number.float'],
      [/\d[\d_]*(?:[uU][lL]?|[lL][uU]?|[fFdDmM])?/, 'number'],
      // declarations
      [/\b(using)(\s+)(static)(\s+)((?:@ident\.)*@ident)(\s*;)/, ['keyword.declaration', '', 'keyword.declaration', '', 'namespace', 'delimiter']],
      [/\b(using)(\s+)((?:@ident\.)*@ident)(\s*;)/, ['keyword.declaration', '', 'namespace', 'delimiter']],
      [/\b(namespace)(\s+)((?:@ident\.)*@ident)/, ['keyword.declaration', '', 'namespace']],
      [/\b(record)(\s+)(struct|class)(\s+)(@ident)/, ['keyword.declaration', '', 'keyword.declaration', '', 'type.identifier']],
      [/\b(record|class|struct|enum)(\s+)(@ident)/, ['keyword.declaration', '', 'type.identifier']],
      [/\b(interface)(\s+)(@ident)/, ['keyword.declaration', '', 'type.interface']],
      [/\b(delegate)(\s+)(@ident(?:<[^>()]*>)?)(\s+)(@ident)(?=\s*[(<])/, ['keyword.declaration', '', 'type.identifier', '', 'method']],
      [/\bnew\b/, { token: 'keyword', next: '@afterNew' }],
      // type parameter constraints and generic angle brackets
      [/<(?=[\p{L}_][\p{L}\p{N}_\s,.?[\]<>]*>)/u, 'delimiter.angle'],
      // member access
      [/\.\./, 'operator'],
      [/\.(?=\s*@ident)/, { token: 'delimiter', next: '@member' }],
      // ambiguous contextual keywords only when they look like keywords
      [/\b(?:get|set|init|add|remove)\b(?=\s*(?:[{;]|=>))/, 'keyword'],
      [/\b(?:file|scoped|required|record|field|managed|unmanaged|notnull|when|with|and|or|not|alias)\b(?=\s+[\p{L}_@([{"])/u, 'keyword'],
      [/\bfield\b(?=\s*[;).,\]]|\s*=>?)/, 'keyword'],
      [/\bglobal(?=::)/, 'keyword'],
      // C# 14/15 contextual keywords, only where they unambiguously start a declaration (identifiers named union/closed/extension stay identifiers)
      [/\bunion\b(?=\s+@ident\s*[(<{])/, 'keyword'],
      [/\bclosed\b(?=\s+(?:abstract|partial|sealed|static|record|class|struct)\b)/, 'keyword'],
      [/\bextension\b(?=\s*(?:<[^<>()]*>)?\s*\([^()]*\)\s*(?:where\b[^{;]*)?(?:\{|$))/, 'keyword'],
      [/(\[)(\s*)(with)(?=\s*\()/, ['delimiter.square', '', 'keyword']],
      [/\b(?:select|from|orderby|group|into|join|let|on|equals|by|ascending|descending)\b(?=\s+[\p{L}_@([])/u, 'keyword.query'],
      // identifiers
      [/@ident(?=\s*(?:<[^<>()]*>)?\s*\()/, { cases: { '@controlKeywords': 'keyword.control', '@keywords': 'keyword', 'nameof|typeof|sizeof': 'keyword', '@default': 'method' } }],
      [/@?@ident/, {
        cases: {
          // Keyword families: themes can color each one; themes without a rule fall back to `keyword`.
          'async|await': 'keyword.async',
          'this|base': 'keyword.this',
          'true|false|null': 'keyword.literal',
          'public|private|protected|internal|static|readonly|const|sealed|abstract|virtual|override|partial|extern|unsafe|volatile|required': 'keyword.modifier',
          'class|struct|interface|enum|record|delegate|namespace|using|event|operator': 'keyword.declaration',
          'yield': 'keyword.control',
          '@controlKeywords': 'keyword.control',
          '@typeKeywords': 'keyword.type',
          '@keywords': 'keyword',
          'async|partial|nameof|dynamic|where': 'keyword',
          'T(?:[A-Z]\\w*)?': 'type.parameter',
          'I[A-Z]\\w*': 'type.interface',
          '[A-Z]\\w*': 'type.identifier',
          '@default': 'identifier',
        },
      }],
      // operators
      [/=>|\?\?=?|\?\.|&&|\|\||\+\+|--|<<=?|>>>?=?|[-+*/%&|^!=<>]=?|[~?:]/, 'operator'],
      [/[{}()[\]]/, '@brackets'],
      [/[;,]/, 'delimiter'],
    ],

    afterNew: [
      { include: '@whitespace' },
      [/(@ident)(?=\s*\.)/, 'namespace'],
      [/\./, 'delimiter'],
      [/@ident/, { cases: { '@typeKeywords': { token: 'keyword.type', next: '@pop' }, '@default': { token: 'type.identifier', next: '@pop' } } }],
      [/(?=.|$)/, { token: '', next: '@pop' }],
    ],

    member: [
      [/@ident(?=\s*(?:<[^<>()]*>)?\s*\()/, { token: 'method', next: '@pop' }],
      [/\p{Lu}[\p{L}\p{N}_\u200c]*/u, { token: 'variable.property', next: '@pop' }],
      [/@ident/, { token: 'identifier.member', next: '@pop' }],
      [/(?=.|$)/, { token: '', next: '@pop' }],
    ],

    attribute: [
      [/\]/, { token: 'attribute.bracket', next: '@pop' }],
      [/\[/, { token: 'attribute.bracket', next: '@push' }],
      [/(@ident)(?=\s*:)/, 'keyword'],
      [/@ident(?:\.@ident)*/, 'attribute'],
      { include: '@expression' },
    ],

    whitespace: [
      [/[ \t\r\n]+/, 'white'],
      [/\/\/\/(?!\/)/, enter('comment.doc', '@xmldoc')],
      [/\/\/.*$/, 'comment'],
      [/\/\*\*(?!\/)/, { token: 'comment.doc', next: '@blockdoc' }],
      [/\/\*/, { token: 'comment', next: '@comment' }],
    ],

    comment: [
      [/[^/*]+/, 'comment'],
      [/\*\//, { token: 'comment', next: '@pop' }],
      [/[/*]/, 'comment'],
    ],

    blockdoc: [
      [/\*\//, { token: 'comment.doc', next: '@pop' }],
      [/<\/?[\w:.-]+/, 'comment.doc.tag'],
      [/\/?>/, 'comment.doc.tag'],
      [/[^*<>/]+|[*/]/, 'comment.doc'],
    ],

    xmldoc: [
      [/<\/?[\w:.-]+/, eolPop('comment.doc.tag')],
      [/[\w:.-]+(?==)/, eolPop('comment.doc.attribute')],
      [/"[^"]*"|'[^']*'/, eolPop('comment.doc.string')],
      [/\/?>/, eolPop('comment.doc.tag')],
      [/[^<>"'/\w]+|[\w.:-]+|./, eolPop('comment.doc')],
      [/$/, { token: '', next: '@pop' }], // empty doc line
    ],

    string: [
      [/[^\\"\n]+/, eolPop('string')],
      [/@escapes/, eolPop('string.escape')],
      [/\\./, eolPop('string.escape.invalid')],
      [/"(?:u8|U8)?/, { token: 'string', next: '@pop' }],
      [/$/, { token: '', next: '@pop' }],
    ],

    verbatim: [
      [/[^"]+/, 'string.verbatim'],
      [/""/, 'string.escape'],
      [/"(?:u8|U8)?/, { token: 'string.verbatim', next: '@pop' }],
    ],

    rawstring: [
      [/[^"]+/, 'string.raw'],
      [/"+/, { cases: { '$#==$S2': { token: 'string.raw', next: '@pop' }, '@default': 'string.raw' } }],
    ],

    irawstring: [
      [/\{+[^{}\n]*\}+/, 'string.interpolation'],
      [/[^"{]+|\{/, 'string.raw'],
      [/"+/, { cases: { '$#==$S2': { token: 'string.raw', next: '@pop' }, '@default': 'string.raw' } }],
    ],

    istring: [
      [/\{\{|\}\}/, 'string.escape'],
      [/\{/, { token: 'delimiter.interpolation', next: '@interpolation' }],
      [/[^\\"{}\n]+/, eolPop('string.interpolated')],
      [/@escapes/, eolPop('string.escape')],
      [/\\./, eolPop('string.escape.invalid')],
      [/"/, { token: 'string.interpolated', next: '@pop' }],
      [/$/, { token: '', next: '@pop' }],
    ],

    istringVerbatim: [
      [/\{\{|\}\}|""/, 'string.escape'],
      [/\{/, { token: 'delimiter.interpolation', next: '@interpolation' }],
      [/[^"{}]+/, 'string.interpolated'],
      [/"/, { token: 'string.interpolated', next: '@pop' }],
    ],

    interpolation: [
      [/\}/, { token: 'delimiter.interpolation', next: '@pop' }],
      [/\{/, { token: 'delimiter.curly', next: '@push' }],
      [/:[^{}"]*(?=\})/, 'string.format'],
      { include: '@expression' },
    ],
  },
};

export function csharpConfiguration(monaco: typeof Monaco): Monaco.languages.LanguageConfiguration {
  const { IndentAction } = monaco.languages;
  return {
    comments: { lineComment: '//', blockComment: ['/*', '*/'] },
    brackets: [['{', '}'], ['[', ']'], ['(', ')']],
    autoClosingPairs: [
      { open: '{', close: '}' },
      { open: '[', close: ']' },
      { open: '(', close: ')' },
      { open: '"', close: '"', notIn: ['string', 'comment'] },
      { open: "'", close: "'", notIn: ['string', 'comment'] },
      { open: '$"', close: '"', notIn: ['string', 'comment'] },
      { open: '@"', close: '"', notIn: ['string', 'comment'] },
      { open: '$@"', close: '"', notIn: ['string', 'comment'] },
      { open: '@$"', close: '"', notIn: ['string', 'comment'] },
      { open: '/*', close: ' */', notIn: ['string'] },
    ],
    surroundingPairs: [
      { open: '{', close: '}' }, { open: '[', close: ']' }, { open: '(', close: ')' },
      { open: '"', close: '"' }, { open: "'", close: "'" }, { open: '<', close: '>' },
    ],
    folding: { markers: { start: /^\s*#\s*region\b/, end: /^\s*#\s*endregion\b/ } },
    // Unicode letters are word characters (Persian identifiers are legal C#); Persian punctuation separates words.
    wordPattern: /(-?\d*\.\d\w*)|([^`~!@#%^&*()\-=+[{\]}\\|;:'",.<>/?\s\u060C\u061B\u061F\u00AB\u00BB\u066A\u066C\u066B]+)/g,
    indentationRules: {
      increaseIndentPattern: /^((?!\/\/).)*(\{[^}"'`]*|\([^)"'`]*|\[[^\]"'`]*)$/,
      decreaseIndentPattern: /^((?!.*?\/\*).*\*\/)?\s*[}\])].*$/,
    },
    onEnterRules: [
      { beforeText: /^\s*\/\/\/(?!\/)/, action: { indentAction: IndentAction.None, appendText: '/// ' } },
      { beforeText: /^\s*\/\*\*(?!\/)([^*]|\*(?!\/))*$/, afterText: /^\s*\*\/$/, action: { indentAction: IndentAction.IndentOutdent, appendText: ' * ' } },
      { beforeText: /^\s*\/\*\*(?!\/)([^*]|\*(?!\/))*$/, action: { indentAction: IndentAction.None, appendText: ' * ' } },
      { beforeText: /^(\t|( {2}))* \*( ([^*]|\*(?!\/))*)?$/, action: { indentAction: IndentAction.None, appendText: '* ' } },
      // Enter between `{` and `}` (initializers, lambdas, anything Smart Enter leaves alone): block form with the closer on its own line.
      { beforeText: /\{\s*$/, afterText: /^\s*\}/, action: { indentAction: IndentAction.IndentOutdent } },
      { beforeText: /\{\s*$/, action: { indentAction: IndentAction.Indent } },
    ],
  };
}
