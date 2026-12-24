// Instant highlighting and editing behaviour. Registered synchronously at activation, before the worker answers;
// semantic tokens refine it afterwards. Data only, so it is testable without Monaco.
import type * as Monaco from 'monaco-editor';

const controlKeywords = ['if', 'else', 'for', 'while', 'do', 'switch', 'case', 'default', 'break', 'continue', 'return', 'discard', 'demote', 'terminateInvocation', 'ignoreIntersectionEXT', 'terminateRayEXT'];

const keywords = [
  'const', 'uniform', 'buffer', 'shared', 'attribute', 'varying', 'in', 'out', 'inout', 'layout', 'centroid', 'flat', 'smooth', 'noperspective',
  'patch', 'sample', 'coherent', 'volatile', 'restrict', 'readonly', 'writeonly', 'invariant', 'precise', 'struct', 'precision', 'highp', 'mediump',
  'lowp', 'subroutine', 'true', 'false', 'rayPayloadEXT', 'rayPayloadInEXT', 'hitAttributeEXT', 'callableDataEXT', 'callableDataInEXT',
  'shaderRecordEXT', 'taskPayloadSharedEXT', 'perprimitiveEXT', 'nonuniformEXT',
];

/** Scalar, vector, matrix and opaque types as patterns, so that no list of 150 sampler names is needed. */
const TYPE_PATTERN = /(?:void|bool|int|uint|float|double|[biud]?vec[234]|d?mat[234](?:x[234])?|(?:u?int|float)(?:8|16|32|64)_t|[fiu](?:8|16|32|64)(?:vec[234]|mat[234](?:x[234])?)|[iu]?(?:sampler|image|texture|subpassInput)(?:1D|2D|3D|Cube|2DRect|Buffer|2DMS|External)?(?:MS)?(?:Array)?(?:Shadow)?|sampler(?:Shadow)?|atomic_uint|accelerationStructureEXT|rayQueryEXT)(?![A-Za-z0-9_])/;

export const glslMonarch: Monaco.languages.IMonarchLanguage = {
  defaultToken: '',
  keywords,
  controlKeywords,
  operators: ['=', '+', '-', '*', '/', '%', '++', '--', '==', '!=', '<', '>', '<=', '>=', '&&', '||', '^^', '!', '&', '|', '^', '~', '<<', '>>', '+=', '-=', '*=', '/=', '%=', '&=', '|=', '^=', '<<=', '>>=', '?', ':'],
  tokenizer: {
    root: [
      [/^[ \t]*#[ \t]*include\b/, { token: 'preprocessor', next: '@include' }],
      [/^[ \t]*#[ \t]*[A-Za-z_]*/, { token: 'preprocessor', next: '@directive' }],
      { include: '@code' },
    ],
    code: [
      [TYPE_PATTERN, 'keyword.type'],
      [/gl_[A-Za-z0-9_]*/, 'predefined'],
      [/[A-Z_][A-Z0-9_]{2,}(?![A-Za-z0-9_])/, 'constant'],
      [/[A-Za-z_][A-Za-z0-9_]*(?=[ \t]*\()/, { cases: { '@controlKeywords': 'keyword.control', '@keywords': 'keyword', '@default': 'method' } }],
      [/[A-Za-z_][A-Za-z0-9_]*/, { cases: { '@controlKeywords': 'keyword.control', '@keywords': 'keyword', '@default': 'identifier' } }],
      { include: '@whitespace' },
      [/0[xX][0-9a-fA-F]+[uU]?/, 'number.hex'],
      [/(?:\d+\.\d*|\.\d+)(?:[eE][+-]?\d+)?(?:lf|LF|hf|HF|f|F)?/, 'number'],
      [/\d+[eE][+-]?\d+(?:lf|LF|f|F)?/, 'number'],
      [/\d+(?:[uU]?[lLsS]?|[fF])?/, 'number'],
      [/"[^"]*"?/, 'string'],
      [/\.[xyzwrgbastpq]{1,4}(?![A-Za-z0-9_])/, 'variable.property'],
      [/[{}()[\]]/, '@brackets'],
      [/[;,.]/, 'delimiter'],
      [/[=+\-*/%<>!&|^~?:]+/, 'operator'],
    ],
    whitespace: [
      [/[ \t\r\n]+/, ''],
      [/\/\*\*(?!\/)/, { token: 'comment.doc', next: '@docComment' }],
      [/\/\*/, { token: 'comment', next: '@comment' }],
      [/\/\/\/.*$/, 'comment.doc'],
      [/\/\/.*\\$/, { token: 'comment', next: '@lineComment' }],
      [/\/\/.*$/, 'comment'],
    ],
    comment: [[/[^*]+/, 'comment'], [/\*\//, { token: 'comment', next: '@pop' }], [/\*/, 'comment']],
    docComment: [[/@[A-Za-z]+/, 'comment.doc.tag'], [/[^*@]+/, 'comment.doc'], [/\*\//, { token: 'comment.doc', next: '@pop' }], [/[*@]/, 'comment.doc']],
    lineComment: [[/.*\\$/, 'comment'], [/.*$/, { token: 'comment', next: '@pop' }]],
    include: [[/[ \t]+/, ''], [/"[^"]*"|<[^>]*>/, { token: 'string', next: '@pop' }], [/.*$/, { token: '', next: '@pop' }]],
    // A directive runs to the end of the line, or further while lines end with a backslash.
    directive: [
      [/\\$/, 'preprocessor'],
      [/$/, { token: '', next: '@pop' }],
      [/\bdefined\b/, 'preprocessor'],
      [/[A-Za-z_][A-Za-z0-9_]*(?=.*\\$)/, { cases: { '@keywords': 'keyword', '@default': 'identifier' } }],
      [/[A-Za-z_][A-Za-z0-9_]*$/, { cases: { '@keywords': { token: 'keyword', next: '@pop' }, '@default': { token: 'identifier', next: '@pop' } } }],
      [/\/\/.*$/, { token: 'comment', next: '@pop' }],
      [/[0-9]+[uUfF]?$/, { token: 'number', next: '@pop' }],
      [/[)\]}]$/, { token: '@brackets', next: '@pop' }],
      { include: '@code' },
    ],
  },
};

export const spirvMonarch: Monaco.languages.IMonarchLanguage = {
  defaultToken: '',
  tokenizer: {
    root: [
      [/;.*$/, 'comment'],
      [/\bOp[A-Za-z0-9]+\b/, 'keyword'],
      [/%[A-Za-z0-9_]+/, 'variable'],
      [/"(?:[^"\\]|\\.)*"/, 'string'],
      [/-?\b\d+(?:\.\d+)?\b/, 'number'],
      [/\b[A-Z][A-Za-z0-9]+\b/, 'type.identifier'],
      [/=/, 'operator'],
    ],
  },
};

const IndentNone = 0;
const Indent = 1;
const IndentOutdent = 2;

export const glslConfiguration: Monaco.languages.LanguageConfiguration = {
  comments: { lineComment: '//', blockComment: ['/*', '*/'] },
  brackets: [['{', '}'], ['[', ']'], ['(', ')']],
  autoClosingPairs: [
    { open: '{', close: '}' }, { open: '[', close: ']' }, { open: '(', close: ')' },
    { open: '"', close: '"', notIn: ['string', 'comment'] }, { open: '/**', close: ' */', notIn: ['string'] },
  ],
  surroundingPairs: [{ open: '{', close: '}' }, { open: '[', close: ']' }, { open: '(', close: ')' }, { open: '"', close: '"' }, { open: '<', close: '>' }],
  // Identifiers, or numbers including decimals and suffixes.
  wordPattern: /-?\d+(?:\.\d*)?(?:[eE][+-]?\d+)?[uUfF]?|[A-Za-z_][A-Za-z0-9_]*/g,
  folding: { markers: { start: /^\s*(?:\/\/\s*#?region\b|#\s*pragma\s+region\b)/, end: /^\s*(?:\/\/\s*#?endregion\b|#\s*pragma\s+endregion\b)/ } },
  indentationRules: {
    increaseIndentPattern: /^(?:(?!\/\/).)*(?:\{[^}"]*|\([^)"]*)$/,
    decreaseIndentPattern: /^\s*[})]/,
  },
  onEnterRules: [
    { beforeText: /^\s*\/\/\/.*$/, action: { indentAction: IndentNone, appendText: '/// ' } },
    { beforeText: /^\s*\/\*\*(?!\/)(?:[^*]|\*(?!\/))*$/, afterText: /^\s*\*\/$/, action: { indentAction: IndentOutdent, appendText: ' * ' } },
    { beforeText: /^\s*\/\*\*(?!\/)(?:[^*]|\*(?!\/))*$/, action: { indentAction: IndentNone, appendText: ' * ' } },
    { beforeText: /^(?:\t| {2})* \*(?: (?:[^*]|\*(?!\/))*)?$/, action: { indentAction: IndentNone, appendText: '* ' } },
    { beforeText: /\{\s*$/, action: { indentAction: Indent } },
  ],
};
