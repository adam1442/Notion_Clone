import type * as Monaco from 'monaco-editor';
import type { IdePlugin } from '../api';
import type { KPluginPackage, PluginLanguageContribution } from './schema';

const registeredLanguageIds = new Set<string>();

function internalLanguageId(pkg: KPluginPackage, language: PluginLanguageContribution): string {
  return `ext_${pkg.manifest.id.replace(/\./g, '_d').replace(/-/g, '_h')}_${language.id}`;
}

function grammarFor(language: PluginLanguageContribution): Monaco.languages.IMonarchLanguage {
  return {
    defaultToken: '',
    keywords: language.keywords,
    types: language.types,
    constants: language.constants,
    tokenizer: {
      root: [
        [/\/\/.*$/, 'comment'],
        [/\/\*/, 'comment', '@comment'],
        [/[a-zA-Z_][a-zA-Z0-9_]*/, {
          cases: {
            '@keywords': 'keyword',
            '@types': 'type',
            '@constants': 'constant',
            '@default': 'identifier',
          },
        }],
        [/[{}()[\]]/, '@brackets'],
        [/[=><!~?:&|+\-*\/%^]+/, 'operator'],
        [/\d+(?:\.\d+)?(?:[eE][+-]?\d+)?/, 'number'],
        [/"/, 'string', '@string'],
        [/'[^']*'/, 'string'],
        [/[;,.]/, 'delimiter'],
        [/\s+/, 'white'],
      ],
      comment: [
        [/[^/*]+/, 'comment'],
        [/\*\//, 'comment', '@pop'],
        [/[/*]/, 'comment'],
      ],
      string: [
        [/[^"\\]+/, 'string'],
        [/\\./, 'string.escape'],
        [/"/, 'string', '@pop'],
      ],
    },
  };
}

function languageConfiguration(monaco: typeof Monaco): Monaco.languages.LanguageConfiguration {
  return {
    comments: { lineComment: '//', blockComment: ['/*', '*/'] },
    brackets: [['{', '}'], ['[', ']'], ['(', ')']],
    autoClosingPairs: [
      { open: '{', close: '}' },
      { open: '[', close: ']' },
      { open: '(', close: ')' },
      { open: '"', close: '"' },
      { open: "'", close: "'", notIn: ['string', 'comment'] },
    ],
    surroundingPairs: [
      { open: '{', close: '}' },
      { open: '[', close: ']' },
      { open: '(', close: ')' },
      { open: '"', close: '"' },
      { open: "'", close: "'" },
    ],
  };
}

function activateLanguage(monaco: typeof Monaco, pkg: KPluginPackage, language: PluginLanguageContribution, add: (resource: { dispose(): void }) => void): void {
  const id = internalLanguageId(pkg, language);
  if (!registeredLanguageIds.has(id)) {
    monaco.languages.register({ id, extensions: language.extensions, aliases: [language.name, ...language.aliases] });
    registeredLanguageIds.add(id);
  }

  add(monaco.languages.setMonarchTokensProvider(id, grammarFor(language)));
  add(monaco.languages.setLanguageConfiguration(id, languageConfiguration(monaco)));
  if (language.keywords.length || language.types.length || language.constants.length || language.snippets.length) {
    add(monaco.languages.registerCompletionItemProvider(id, {
      provideCompletionItems(model, position) {
        const word = model.getWordUntilPosition(position);
        const range = {
          startLineNumber: position.lineNumber,
          endLineNumber: position.lineNumber,
          startColumn: word.startColumn,
          endColumn: word.endColumn,
        };
        const suggestions: Monaco.languages.CompletionItem[] = [];
        const addWord = (label: string, kind: Monaco.languages.CompletionItemKind, detail: string) => {
          suggestions.push({ label, kind, detail, insertText: label, range });
        };
        for (const value of language.keywords) addWord(value, monaco.languages.CompletionItemKind.Keyword, 'Keyword');
        for (const value of language.types) addWord(value, monaco.languages.CompletionItemKind.Class, 'Type');
        for (const value of language.constants) addWord(value, monaco.languages.CompletionItemKind.Constant, 'Constant');
        for (const snippet of language.snippets) {
          suggestions.push({
            label: snippet.prefix,
            kind: monaco.languages.CompletionItemKind.Snippet,
            detail: snippet.description || 'Plugin snippet',
            insertText: snippet.body,
            insertTextRules: monaco.languages.CompletionItemInsertTextRule.InsertAsSnippet,
            range,
          });
        }
        return { suggestions };
      },
    }));
  }
}

export function createPackagePlugin(pkg: KPluginPackage): IdePlugin {
  return {
    manifest: {
      id: pkg.manifest.id,
      name: pkg.manifest.name,
      version: pkg.manifest.version,
      publisher: pkg.manifest.publisher,
      description: pkg.manifest.description,
      icon: pkg.manifest.icon ?? 'puzzle',
      readme: pkg.manifest.readme || 'No README was included in this package.',
      apiVersion: 1,
      kind: 'extension',
      permissions: ['editor.languageProviders'],
    },
    activate({ monaco, subscriptions }) {
      for (const language of pkg.contributes.languages) {
        activateLanguage(monaco, pkg, language, resource => subscriptions.add(resource));
      }
    },
  };
}
