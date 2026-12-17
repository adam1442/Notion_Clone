import type * as Monaco from 'monaco-editor';

/** Small custom Monarch grammars: Razor, solution files, .editorconfig, ignore files and JSON-with-comments. */

type Lang = Monaco.languages.IMonarchLanguage;

export const razorMonarch: Lang = {
  defaultToken: '',
  tokenPostfix: '.razor',
  unicode: true,
  tokenizer: {
    root: [
      [/@\*/, { token: 'comment', next: '@razorComment' }],
      [/@@/, 'string.escape'],
      [/@(?:code|functions)\b/, { token: 'keyword.razor', next: '@codeHeader' }],
      [/@\{[^}\n]*\}/, 'keyword.razor'],
      [/@\{/, { token: 'keyword.razor', next: '@razorBlock', nextEmbedded: 'csharp' }],
      [/@\(/, { token: 'keyword.razor', next: '@razorParen' }],
      [/@(?:if|else|foreach|for|while|switch|using|lock|try|model|inject|page|inherits|namespace|section|layout|typeparam|attribute|implements|rendermode|preservewhitespace|await)\b/, 'keyword.razor'],
      [/@[\p{L}_][\p{L}\p{N}_.]*/u, 'variable.razor'],
      [/<!--/, { token: 'comment', next: '@htmlComment' }],
      [/(<\/?)([\w:.-]+)/, ['delimiter.html', 'tag']],
      [/\/?>/, 'delimiter.html'],
      [/[\w:@.-]+(?==)/, 'attribute.name'],
      [/"[^"]*"|'[^']*'/, 'attribute.value'],
      [/[^<>@"'=]+|[=@"']/, ''],
    ],
    razorComment: [
      [/\*@/, { token: 'comment', next: '@pop' }],
      [/[^*]+|\*/, 'comment'],
    ],
    htmlComment: [
      [/-->/, { token: 'comment', next: '@pop' }],
      [/[^-]+|-/, 'comment'],
    ],
    codeHeader: [
      [/\s+/, 'white'],
      [/\{/, { token: 'delimiter.curly', switchTo: '@codeBlock', nextEmbedded: 'csharp' }],
      [/(?=.|$)/, { token: '', next: '@pop' }],
    ],
    // C# is embedded until a closing brace in column 0 (the conventional end of @code / @functions).
    codeBlock: [
      [/^\}/, { token: '@rematch', next: '@pop', nextEmbedded: '@pop' }],
      [/.+/, ''],
    ],
    razorBlock: [
      [/^\s*\}\s*$/, { token: '@rematch', next: '@pop', nextEmbedded: '@pop' }],
      [/.+/, ''],
    ],
    razorParen: [
      [/\(/, { token: 'delimiter', next: '@push' }],
      [/\)/, { token: 'keyword.razor', next: '@pop' }],
      [/"[^"]*"/, 'string'],
      [/[^()"]+/, 'variable.razor'],
    ],
  },
};

export const slnMonarch: Lang = {
  defaultToken: '',
  tokenPostfix: '.sln',
  tokenizer: {
    root: [
      [/^\s*#.*$/, 'comment'],
      [/^Microsoft Visual Studio Solution File.*$/, 'keyword.control'],
      [/\b(?:Project|EndProject|Global|EndGlobal|GlobalSection|EndGlobalSection|ProjectSection|EndProjectSection)\b/, 'keyword'],
      [/\b(?:preSolution|postSolution|preProject|postProject)\b/, 'keyword.control'],
      [/\{[0-9A-Fa-f]{8}(?:-[0-9A-Fa-f]{4}){3}-[0-9A-Fa-f]{12}\}/, 'number.guid'],
      [/"[^"]*"/, 'string'],
      [/[=(),|]/, 'delimiter'],
      [/\d[\d.]*/, 'number'],
    ],
  },
};

export const editorconfigMonarch: Lang = {
  defaultToken: '',
  tokenPostfix: '.editorconfig',
  tokenizer: {
    root: [
      [/^\s*[#;].*$/, 'comment'],
      [/^\s*\[[^\]]*\]/, 'type.identifier'],
      [/^[\w.-]+(?=\s*[=:])/, 'variable.property'],
      [/[=:]/, { cases: { '@eos': 'delimiter', '@default': { token: 'delimiter', next: '@value' } } }],
    ],
    // `$` rules only run on empty lines in Monarch, so every value token pops itself at end of line (`@eos`).
    value: [
      [/\b(?:true|false|unset|tab|space|lf|crlf|cr)\b/, { cases: { '@eos': { token: 'keyword', next: '@pop' }, '@default': 'keyword' } }],
      [/\d+/, { cases: { '@eos': { token: 'number', next: '@pop' }, '@default': 'number' } }],
      [/\s+[#;].*$/, { token: 'comment', next: '@pop' }],
      [/[^#;\s]+/, { cases: { '@eos': { token: 'string', next: '@pop' }, '@default': 'string' } }],
      [/\s+/, { cases: { '@eos': { token: 'white', next: '@pop' }, '@default': 'white' } }],
      [/$/, { token: '', next: '@pop' }],
    ],
  },
};

export const gitignoreMonarch: Lang = {
  defaultToken: '',
  tokenPostfix: '.gitignore',
  tokenizer: {
    root: [
      [/^\s*#.*$/, 'comment'],
      [/^!/, 'keyword'],
      [/\*\*|[*?]|\[[^\]]*\]/, 'operator'],
      [/\//, 'delimiter'],
      [/[^*?[\]/!#\s][^*?[\]/\s]*/, ''],
    ],
  },
};

export const jsoncMonarch: Lang = {
  defaultToken: '',
  tokenPostfix: '.json',
  tokenizer: {
    root: [
      [/\s+/, 'white'],
      [/\/\/.*$/, 'comment'],
      [/\/\*/, { token: 'comment', next: '@comment' }],
      [/"(?:[^"\\]|\\.)*"(?=\s*:)/, 'string.key'],
      [/"(?:[^"\\]|\\.)*"/, 'string'],
      [/-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?/, 'number'],
      [/\b(?:true|false|null)\b/, 'keyword'],
      [/[{}[\]]/, '@brackets'],
      [/[,:]/, 'delimiter'],
    ],
    comment: [
      [/[^/*]+/, 'comment'],
      [/\*\//, { token: 'comment', next: '@pop' }],
      [/[/*]/, 'comment'],
    ],
  },
};

export function razorConfiguration(): Monaco.languages.LanguageConfiguration {
  return {
    comments: { blockComment: ['<!--', '-->'] },
    brackets: [['<!--', '-->'], ['{', '}'], ['(', ')'], ['[', ']']],
    autoClosingPairs: [
      { open: '{', close: '}' }, { open: '(', close: ')' }, { open: '[', close: ']' },
      { open: '"', close: '"' }, { open: "'", close: "'" }, { open: '<!--', close: '-->' },
    ],
    surroundingPairs: [{ open: '"', close: '"' }, { open: "'", close: "'" }, { open: '<', close: '>' }, { open: '{', close: '}' }],
  };
}

export const jsonConfiguration: Monaco.languages.LanguageConfiguration = {
  comments: { lineComment: '//', blockComment: ['/*', '*/'] },
  brackets: [['{', '}'], ['[', ']']],
  autoClosingPairs: [{ open: '{', close: '}', notIn: ['string'] }, { open: '[', close: ']', notIn: ['string'] }, { open: '"', close: '"', notIn: ['string'] }],
  surroundingPairs: [{ open: '{', close: '}' }, { open: '[', close: ']' }, { open: '"', close: '"' }],
};

export const hashCommentConfiguration: Monaco.languages.LanguageConfiguration = {
  comments: { lineComment: '#' },
  autoClosingPairs: [{ open: '[', close: ']' }, { open: '"', close: '"' }],
};
