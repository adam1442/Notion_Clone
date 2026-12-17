import type * as Monaco from 'monaco-editor';
import defaultSnippets from './snippets.json';

/**
 * Live templates (Rider terminology). Stored as plain JSON so the Settings dialog (agent 8) can edit them:
 * the defaults ship in `snippets.json`; user overrides/additions are kept in the KeyValueStore under
 * `editor.liveTemplates` and merged by `prefix` (a user entry with the same prefix wins).
 */
export interface LiveTemplate {
  prefix: string;
  name: string;
  description: string;
  /** Lines of Monaco snippet syntax (`${1:name}`, `$0`, `${TM_FILENAME_BASE}`). */
  body: string[];
}

export const LIVE_TEMPLATES_STORE_KEY = 'editor.liveTemplates';

let user: LiveTemplate[] = [];

export function getDefaultLiveTemplates(): LiveTemplate[] {
  return defaultSnippets as LiveTemplate[];
}

export function setUserLiveTemplates(list: LiveTemplate[]): void {
  user = list.filter((t) => t && typeof t.prefix === 'string' && Array.isArray(t.body));
}

export function getLiveTemplates(): LiveTemplate[] {
  const map = new Map(getDefaultLiveTemplates().map((t) => [t.prefix, t]));
  for (const t of user) map.set(t.prefix, t);
  return Array.from(map.values());
}

/** Registers the snippet completion provider for the given languages. Returns a disposer. */
export function registerSnippetProvider(monaco: typeof Monaco, languageIds: string[]): Monaco.IDisposable {
  const disposables = languageIds.map((id) =>
    monaco.languages.registerCompletionItemProvider(id, {
      provideCompletionItems(model, position) {
        const word = model.getWordUntilPosition(position);
        const range = new monaco.Range(position.lineNumber, word.startColumn, position.lineNumber, word.endColumn);
        return {
          suggestions: getLiveTemplates().map((t) => ({
            label: { label: t.prefix, description: t.name },
            kind: monaco.languages.CompletionItemKind.Snippet,
            insertText: t.body.join('\n'),
            insertTextRules: monaco.languages.CompletionItemInsertTextRule.InsertAsSnippet,
            documentation: t.description,
            detail: t.name,
            sortText: `~${t.prefix}`,
            range,
          })),
        };
      },
    }),
  );
  return { dispose: () => disposables.forEach((d) => d.dispose()) };
}
