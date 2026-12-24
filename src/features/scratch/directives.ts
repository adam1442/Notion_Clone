import type * as M from 'monaco-editor';
import { fromFileUri } from '@/platform/path';
import { loadMonaco } from '@/features/editor/monaco/loader';
import { isScratchPath } from './store';

/** Completion for `#:package` / `#:property` / `#:sdk` (and the `//#:` comment form) in scratch C# files. Registered lazily on the first scratch open. */
let installed = false;
const PROPS = ['LangVersion=latest', 'TargetFramework=net10.0', 'Nullable=enable', 'ImplicitUsings=enable', 'OutputType=Exe', 'PublishAot=false', 'AllowUnsafeBlocks=true', 'EnableWindowsTargeting=true', 'UseWPF=true', 'InvariantGlobalization=true'];
const SDKS = ['Microsoft.NET.Sdk', 'Microsoft.NET.Sdk.Web'];

let directiveProvider: M.IDisposable | null = null;

/** Removes the completion provider again (the scratch plugin was disabled). */
export function disposeDirectiveCompletion(): void {
  directiveProvider?.dispose();
  directiveProvider = null;
  installed = false;
}

export async function installDirectiveCompletion(): Promise<void> {
  if (installed) return;
  installed = true;
  const monaco = await loadMonaco();
  directiveProvider = monaco.languages.registerCompletionItemProvider('csharp', {
    triggerCharacters: ['#', ':', ' '],
    provideCompletionItems(model: M.editor.ITextModel, pos: M.Position): M.languages.CompletionList {
      const none = { suggestions: [] };
      if (model.uri.scheme !== 'file' || !isScratchPath(fromFileUri(model.uri.toString()))) return none;
      const before = model.getLineContent(pos.lineNumber).slice(0, pos.column - 1);
      const K = monaco.languages.CompletionItemKind;
      const head = /^(\s*(?:\/\/\s*)?)#:?(\w*)$/.exec(before);
      if (head) {
        const startColumn = head[1].length + 1;
        const range = { startLineNumber: pos.lineNumber, endLineNumber: pos.lineNumber, startColumn, endColumn: pos.column };
        return { suggestions: [
          { label: '#:package', kind: K.Keyword, insertText: '#:package ${1:Newtonsoft.Json}@${2:13.0.3}', insertTextRules: 4, range, detail: 'NuGet package (file-based apps / generated project)' },
          { label: '#:property', kind: K.Keyword, insertText: '#:property ${1:LangVersion}=${2:latest}', insertTextRules: 4, range, detail: 'MSBuild property' },
          { label: '#:sdk', kind: K.Keyword, insertText: '#:sdk ${1:Microsoft.NET.Sdk.Web}', insertTextRules: 4, range, detail: 'Project SDK' },
        ] };
      }
      const arg = /^\s*(?:\/\/\s*)?#:(property|sdk)\s+([\w.=-]*)$/.exec(before);
      if (arg) {
        const range = { startLineNumber: pos.lineNumber, endLineNumber: pos.lineNumber, startColumn: pos.column - arg[2].length, endColumn: pos.column };
        return { suggestions: (arg[1] === 'property' ? PROPS : SDKS).map((p) => ({ label: p, kind: K.Value, insertText: p, range })) };
      }
      return none;
    },
  });
}
