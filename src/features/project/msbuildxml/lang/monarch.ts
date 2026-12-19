import type * as Monaco from 'monaco-editor';

/** MSBuild highlighting: XML plus $(Property) / @(Item) / %(Metadata) references. Token names follow Monaco's XML grammar so themes apply. */
export const msbuildMonarch: Monaco.languages.IMonarchLanguage = {
  defaultToken: '',
  tokenPostfix: '.xml',
  ignoreCase: false,
  tokenizer: {
    root: [
      [/<!--/, 'comment', '@comment'],
      [/<!\[CDATA\[/, 'string', '@cdata'],
      [/<\?/, 'metatag', '@pi'],
      [/(<\/?)([\w.:-]+)/, ['delimiter', { token: 'tag', next: '@tag' }]],
      [/<\/?/, 'delimiter'],
      [/\$\([^)\s]*\)/, 'variable'],
      [/[@%]\([^)\s]*\)/, 'variable.predefined'],
      [/&\w+;|&#\w+;/, 'string.escape'],
      [/[^<$@%&]+/, ''],
      [/[$@%&]/, ''],
    ],
    comment: [[/-->/, 'comment', '@pop'], [/[^-]+/, 'comment'], [/-/, 'comment']],
    cdata: [[/\]\]>/, 'string', '@pop'], [/[^\]]+/, 'string'], [/\]/, 'string']],
    pi: [[/\?>/, 'metatag', '@pop'], [/[^?]+/, 'metatag'], [/\?/, 'metatag']],
    tag: [
      [/[ \t\r\n]+/, ''],
      [/([\w.:-]+)(\s*=\s*)(")/, ['attribute.name', 'delimiter', { token: 'attribute.value', next: '@valueDq' }]],
      [/([\w.:-]+)(\s*=\s*)(')/, ['attribute.name', 'delimiter', { token: 'attribute.value', next: '@valueSq' }]],
      [/[\w.:-]+/, 'attribute.name'],
      [/\/?>/, { token: 'delimiter', next: '@pop' }],
    ],
    valueDq: [
      [/\$\([^)\s"]*\)/, 'variable'],
      [/[@%]\([^)\s"]*\)/, 'variable.predefined'],
      [/[^"$@%]+/, 'attribute.value'],
      [/"/, 'attribute.value', '@pop'],
      [/[$@%]/, 'attribute.value'],
    ],
    valueSq: [
      [/\$\([^)\s']*\)/, 'variable'],
      [/[@%]\([^)\s']*\)/, 'variable.predefined'],
      [/[^'$@%]+/, 'attribute.value'],
      [/'/, 'attribute.value', '@pop'],
      [/[$@%]/, 'attribute.value'],
    ],
  },
};

export const msbuildConfiguration: Monaco.languages.LanguageConfiguration = {
  comments: { blockComment: ['<!--', '-->'] },
  brackets: [['<!--', '-->'], ['<', '>'], ['{', '}'], ['(', ')']],
  autoClosingPairs: [
    { open: '"', close: '"', notIn: ['string'] },
    { open: "'", close: "'", notIn: ['string'] },
    { open: '<!--', close: '-->', notIn: ['comment', 'string'] },
    { open: '$(', close: ')' },
  ],
  surroundingPairs: [{ open: '"', close: '"' }, { open: "'", close: "'" }, { open: '<', close: '>' }],
  onEnterRules: [
    { beforeText: /<([\w.:-]+)(?:\s[^<>]*)?(?<!\/)>[^<]*$/, afterText: /^<\/([\w.:-]+)\s*>/, action: { indentAction: 2 } },
    { beforeText: /<([\w.:-]+)(?:\s[^<>]*)?(?<!\/)>[^<]*$/, action: { indentAction: 1 } },
  ],
};
