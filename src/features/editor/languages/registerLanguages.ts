import type * as Monaco from 'monaco-editor';
import { csharpConfiguration, csharpMonarch } from './csharp';
import {
  editorconfigMonarch, gitignoreMonarch, hashCommentConfiguration, jsonConfiguration, jsoncMonarch, razorConfiguration, razorMonarch, slnMonarch,
} from './lightLanguages';
import { registerSnippetProvider } from './snippets';
import { xamlConfiguration, xamlMonarch } from '../../xaml/highlight/monarch';
import { msbuildConfiguration, msbuildMonarch } from '../../project/msbuildxml/lang/monarch';

// Stock Monarch definitions (lazy per-language loaders, tokenization only — no language workers).
import '../../../../node_modules/monaco-editor/esm/vs/languages/definitions/xml/register.js';
import '../../../../node_modules/monaco-editor/esm/vs/languages/definitions/markdown/register.js';
import '../../../../node_modules/monaco-editor/esm/vs/languages/definitions/yaml/register.js';
import '../../../../node_modules/monaco-editor/esm/vs/languages/definitions/ini/register.js';
import '../../../../node_modules/monaco-editor/esm/vs/languages/definitions/powershell/register.js';
import '../../../../node_modules/monaco-editor/esm/vs/languages/definitions/bat/register.js';
import '../../../../node_modules/monaco-editor/esm/vs/languages/definitions/shell/register.js';
import '../../../../node_modules/monaco-editor/esm/vs/languages/definitions/sql/register.js';
import '../../../../node_modules/monaco-editor/esm/vs/languages/definitions/html/register.js';
import '../../../../node_modules/monaco-editor/esm/vs/languages/definitions/css/register.js';
import '../../../../node_modules/monaco-editor/esm/vs/languages/definitions/javascript/register.js';
import '../../../../node_modules/monaco-editor/esm/vs/languages/definitions/typescript/register.js';
import '../../../../node_modules/monaco-editor/esm/vs/languages/definitions/dockerfile/register.js';

let done = false;

/** Registers our custom languages + snippet provider. Idempotent. */
export function registerLanguages(monaco: typeof Monaco): void {
  if (done) return;
  done = true;
  const L = monaco.languages;
  L.register({ id: 'csharp', extensions: ['.cs', '.csx', '.cake'], aliases: ['C#'] });
  L.setMonarchTokensProvider('csharp', csharpMonarch);
  L.setLanguageConfiguration('csharp', csharpConfiguration(monaco));

  L.register({ id: 'razor', extensions: ['.razor', '.cshtml'], aliases: ['Razor'] });
  L.setMonarchTokensProvider('razor', razorMonarch);
  L.setLanguageConfiguration('razor', razorConfiguration());

  L.register({ id: 'json', extensions: ['.json', '.jsonc'], aliases: ['JSON'] });
  L.setMonarchTokensProvider('json', jsoncMonarch);
  L.setLanguageConfiguration('json', jsonConfiguration);

  L.register({ id: 'sln', extensions: ['.sln'], aliases: ['Solution'] });
  L.setMonarchTokensProvider('sln', slnMonarch);
  L.setLanguageConfiguration('sln', hashCommentConfiguration);

  L.register({ id: 'editorconfig', filenames: ['.editorconfig'], aliases: ['EditorConfig'] });
  L.setMonarchTokensProvider('editorconfig', editorconfigMonarch);
  L.setLanguageConfiguration('editorconfig', hashCommentConfiguration);

  L.register({ id: 'gitignore', filenames: ['.gitignore', '.dockerignore'], aliases: ['Ignore'] });
  L.setMonarchTokensProvider('gitignore', gitignoreMonarch);
  L.setLanguageConfiguration('gitignore', hashCommentConfiguration);

  L.register({ id: 'xaml', extensions: ['.xaml'], aliases: ['XAML'] });
  L.setMonarchTokensProvider('xaml', xamlMonarch);
  L.setLanguageConfiguration('xaml', xamlConfiguration);

  L.register({ id: 'msbuild', extensions: ['.csproj', '.vbproj', '.fsproj', '.props', '.targets', '.projitems'], aliases: ['MSBuild'] });
  try {
    L.setMonarchTokensProvider('msbuild', msbuildMonarch);
    L.setLanguageConfiguration('msbuild', msbuildConfiguration);
  } catch (e) {
    console.error('msbuild grammar failed to compile; falling back to plain text', e);
  }

  registerSnippetProvider(monaco, ['csharp', 'razor']);
  // Plugin activation is deferred until Monaco is available.
  void import('@/plugins/runtime').then(({ activatePlugins }) => activatePlugins(monaco)).catch((error) => console.error('[plugins] activation failed', error));
}
