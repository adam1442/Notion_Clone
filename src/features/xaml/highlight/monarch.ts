import type * as Monaco from 'monaco-editor';

type Rule = Monaco.languages.IMonarchLanguageRule;

/**
 * XAML Monarch grammar. Attribute values are tokenized with markup-extension awareness:
 * `{Binding Path=Foo, Mode=TwoWay}` → braces, extension name (`type.markup`), parameter names (`key`), `=`/`,` delimiters,
 * nested `{}` (states push/pop; a closing quote pops every open markup level via a zero-width rule).
 * Token names are prefix-matched by the theme: tag.prefix, type.markup, attribute.name.{attached,directive,xmlns,property}.
 */
const NAME = String.raw`[A-Za-z_\u00C0-\uFFFF][\w\-\u00C0-\uFFFF]*`;
const ENTITY: Rule = [/&(?:#x[0-9a-fA-F]+|#\d+|[A-Za-z]\w*);/, 'string.escape'];

function valueRules(q: '"' | "'"): Record<string, Rule[]> {
  const dq = q === '"';
  const [state, mk, head] = dq ? ['dq', 'mkd', 'mkdH'] : ['sq', 'mks', 'mksH'];
  const quote = dq ? /"/ : /'/;
  const ahead = dq ? /(?=")/ : /(?=')/;
  const inner = dq ? /'[^']*'/ : /"[^"]*"/;
  const plain = dq ? /[^\s"{}&=,'\w#+\-.]+/ : /[^\s'{}&=,"\w#+\-.]+/;
  const lone = dq ? /[#+\-.=,}']/ : /[#+\-.=,}"]/;
  const words: Rule[] = [
    ENTITY,
    [/#[0-9a-fA-F]{3,8}\b/, 'number.hex'],
    [/[A-Za-z_\u0080-\uFFFF][\w.\u0080-\uFFFF-]*/, 'attribute.value'],
    [/[+-]?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?/, 'number'],
    [/&/, 'string.escape.invalid'],
  ];
  return {
    [state]: [
      [quote, 'attribute.value', '@pop'],
      [/\{\}/, 'string.escape'],
      [/\{/, 'delimiter.markup', `@${head}`],
      ...words,
      [/\s+/, 'attribute.value'],
      [plain, 'attribute.value'],
      [lone, 'attribute.value'],
    ],
    [head]: [
      [ahead, '', '@pop'],
      [/\s+/, ''],
      [/([A-Za-z_][\w\-]*)(:)(?=[A-Za-z_])/, ['tag.prefix', 'delimiter.xml']],
      [/[A-Za-z_][\w.\-]*/, { token: 'type.markup', switchTo: `@${mk}` }],
      [/\}/, 'delimiter.markup', '@pop'],
      [/(?=.)/, { token: '', switchTo: `@${mk}` }],
    ],
    [mk]: [
      [ahead, '', '@pop'],
      [/\{\}/, 'string.escape'],
      [/\{/, 'delimiter.markup', `@${head}`],
      [/\}/, 'delimiter.markup', '@pop'],
      [/([A-Za-z_][\w.]*)(\s*)(=)/, ['key', '', 'delimiter.markup']],
      [/[,=]/, 'delimiter.markup'],
      [inner, 'string'],
      ...words,
      [/\s+/, ''],
      [/[^\s{}"'=,\w#+\-.]+/, 'attribute.value'],
      [/[#+\-.:]/, 'attribute.value'],
      [/["']/, 'string'],
    ],
  };
}

export const xamlMonarch: Monaco.languages.IMonarchLanguage = {
  defaultToken: '',
  tokenPostfix: '.xaml',
  tokenizer: {
    root: [
      [/<!--/, 'comment', '@comment'],
      [/<!\[CDATA\[/, 'string', '@cdata'],
      [/<\?/, 'metatag', '@pi'],
      [/<!/, 'metatag', '@doctype'],
      [/<\//, 'delimiter.xml', '@endTag'],
      [/<(?=[A-Za-z_\u00C0-\uFFFF])/, 'delimiter.xml', '@tagName'],
      [/</, 'delimiter.xml'],
      ENTITY,
      [/&/, 'string.escape.invalid'],
      [/[^<&]+/, ''],
    ],
    comment: [[/-->/, 'comment', '@pop'], [/[^-]+/, 'comment'], [/-/, 'comment']],
    cdata: [[/\]\]>/, 'string', '@pop'], [/[^\]]+/, 'string'], [/\]/, 'string']],
    pi: [[/\?>/, 'metatag', '@pop'], [/[^?]+/, 'metatag.content'], [/\?/, 'metatag.content']],
    doctype: [[/>/, 'metatag', '@pop'], [/[^>]+/, 'metatag.content']],
    endTag: [
      [/([A-Za-z_][\w\-]*)(:)(?=[A-Za-z_])/, ['tag.prefix', 'delimiter.xml']],
      [/([A-Za-z_][\w\-]*)(\.)([\w\-]*)/, ['tag', 'delimiter.xml', 'attribute.name.property']],
      [/[A-Za-z_\u00C0-\uFFFF][\w\-\u00C0-\uFFFF]*/, 'tag'],
      [/\s+/, ''],
      [/>/, 'delimiter.xml', '@pop'],
      [/(?=<)/, '', '@pop'],
      [/[^\s>]/, ''],
    ],
    tagName: [
      [/([A-Za-z_][\w\-]*)(:)(?=[A-Za-z_])/, ['tag.prefix', 'delimiter.xml']],
      [/([A-Za-z_][\w\-]*)(\.)([\w\-]*)/, ['tag', 'delimiter.xml', { token: 'attribute.name.property', switchTo: '@tagAttrs' }]],
      [new RegExp(NAME), { token: 'tag', switchTo: '@tagAttrs' }],
      [/(?=.|\n)/, { token: '', switchTo: '@tagAttrs' }],
    ],
    tagAttrs: [
      [/\s+/, ''],
      [/\/?>/, 'delimiter.xml', '@pop'],
      [/(?=<)/, '', '@pop'],
      [/(xmlns)(:)([\w.\-]+)/, ['attribute.name.xmlns', 'delimiter.xml', 'tag.prefix']],
      [/xmlns(?![\w:.\-])/, 'attribute.name.xmlns'],
      [/(x|d|mc|xml)(:)([A-Za-z_][\w.\-]*)/, ['tag.prefix', 'delimiter.xml', 'attribute.name.directive']],
      [/([A-Za-z_][\w\-]*)(:)(?=[A-Za-z_])/, ['tag.prefix', 'delimiter.xml']],
      [/([A-Za-z_][\w\-]*)(\.)([A-Za-z_][\w\-]*)/, ['attribute.name.attached', 'delimiter.xml', 'attribute.name.attached']],
      [/[A-Za-z_\u00C0-\uFFFF][\w\-\u00C0-\uFFFF]*/, 'attribute.name'],
      [/=/, 'delimiter.xml'],
      [/"/, 'attribute.value', '@dq'],
      [/'/, 'attribute.value', '@sq'],
      [/[^\s>/"'=<]+/, 'attribute.value'],
      [/\//, 'delimiter.xml'],
    ],
    ...valueRules('"'),
    ...valueRules("'"),
  },
};

export const XAML_WORD_PATTERN = /[\w.:\-\u00C0-\uFFFF]+/g;

export const xamlConfiguration: Monaco.languages.LanguageConfiguration = {
  comments: { blockComment: ['<!--', '-->'] },
  brackets: [['<!--', '-->'], ['<', '>'], ['{', '}'], ['(', ')'], ['[', ']']],
  /** Also pair `{` / `'` / `[` right before a closing quote (typing `{` inside `""` must give `"{}"`). */
  autoCloseBefore: ';:.,=}])>\'" \n\t',
  autoClosingPairs: [
    { open: '{', close: '}' },
    { open: '[', close: ']' },
    { open: '(', close: ')' },
    { open: '"', close: '"', notIn: ['comment'] },
    { open: "'", close: "'", notIn: ['comment', 'string'] },
    { open: '<!--', close: '-->', notIn: ['comment', 'string'] },
  ],
  surroundingPairs: [{ open: '"', close: '"' }, { open: "'", close: "'" }, { open: '{', close: '}' }, { open: '<', close: '>' }],
  colorizedBracketPairs: [],
  /** Same grammar as the XAML name token (`[\w.:\-]+` + non-ASCII letters): double-click, linked editing and the tag-pair sync agree. */
  wordPattern: XAML_WORD_PATTERN,
  onEnterRules: [
    {
      beforeText: new RegExp('<([_:\\w][_:\\w-.\\d]*)([^/>]*(?!/)>)[^<]*$', 'i'),
      afterText: /^<\/([_:\w][_:\w-.\d]*)\s*>$/i,
      action: { indentAction: 2 },
    },
    { beforeText: new RegExp('<(\\w[\\w\\d.:-]*)([^/>]*(?!/)>)[^<]*$', 'i'), action: { indentAction: 1 } },
  ],
  folding: { markers: { start: /^\s*<!--\s*#?region\b.*-->/, end: /^\s*<!--\s*#?endregion\b.*-->/ } },
};
