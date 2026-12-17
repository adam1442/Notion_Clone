import type * as M from 'monaco-editor';
import { loadMonaco } from '@/features/editor/monaco/loader';
import { modelPath } from '@/features/lsp/adapters/convert';
import { monacoUriOf } from '@/features/lsp/adapters/convert';
import { ensureModels } from '@/features/lsp/adapters/navigation';
import { useLanguageServerStatus } from '@/features/lsp/stores/statusStore';
import { basename, toFileUri } from '@/platform/path';
import { isServerAware } from './generated/status';
import { MEMBERS_NOTE, membersOfName } from './members';
import { nameMaps, positionOf, type XamlNameMap } from './nameMap';
import { getRuntime } from '../project/runtime/service';
import { getCodeBehindSettings } from './settings';

const MEMBER_CTX = /(?<![\p{L}\p{Nd}_.@])(?:this\s*\.\s*)?([\p{L}_][\p{L}\p{Nd}_]*)\s*\.\s*([\p{L}\p{Nd}_]*)$/u;
const NAME_CTX = /(?:(?<![\p{L}\p{Nd}_.@])|\bthis\s*\.\s*)[\p{L}\p{Nd}_]*$/u;

const serverReady = (): boolean => useLanguageServerStatus.getState().state === 'ready';
const aware = (m: XamlNameMap): boolean => isServerAware(m.csPath, m.project.info.path, serverReady());

async function mapFor(model: M.editor.ITextModel): Promise<XamlNameMap | null> {
  if (!getCodeBehindSettings().fallback) return null;
  const path = modelPath(model);
  return nameMaps.get(path) ?? (/\.xaml\.cs$/i.test(path) ? await nameMaps.ensure(path) : null);
}

/** The identifier under `position` when it is a XAML name used as a bare name or `this.<name>`. */
function nameAt(model: M.editor.ITextModel, position: M.Position, m: XamlNameMap): { range: M.IRange; name: string } | null {
  const w = model.getWordAtPosition(position);
  if (!w || !m.names.has(w.word)) return null;
  const before = model.getValueInRange({ startLineNumber: position.lineNumber, startColumn: 1, endLineNumber: position.lineNumber, endColumn: w.startColumn });
  if (/\.\s*$/.test(before) && !/\bthis\s*\.\s*$/.test(before)) return null;
  return { name: w.word, range: { startLineNumber: position.lineNumber, endLineNumber: position.lineNumber, startColumn: w.startColumn, endColumn: w.endColumn } };
}

/** Registers completion, hover and definition for C# (lazy: only called once a code-behind file with a paired XAML exists). */
export async function installCodeBehindProviders(): Promise<M.IDisposable[]> {
  const monaco = await loadMonaco();
  const K = monaco.languages.CompletionItemKind;

  const completion = monaco.languages.registerCompletionItemProvider('csharp', {
    triggerCharacters: ['.'],
    async provideCompletionItems(model, position) {
      const m = await mapFor(model);
      const rt = getRuntime();
      if (!m || !rt || aware(m)) return { suggestions: [] };
      const line = model.getValueInRange({ startLineNumber: position.lineNumber, startColumn: 1, endLineNumber: position.lineNumber, endColumn: position.column });
      const w = model.getWordUntilPosition(position);
      const range = { startLineNumber: position.lineNumber, endLineNumber: position.lineNumber, startColumn: w.startColumn, endColumn: w.endColumn };
      const member = MEMBER_CTX.exec(line);
      if (member) {
        const n = m.names.get(member[1]);
        if (!n || n.kind === 'unknown') return { suggestions: [] };
        const type = n.clr ?? n.typeName;
        return {
          suggestions: membersOfName(rt.catalog, m.project, n).map((e): M.languages.CompletionItem => ({
            label: e.name, kind: e.kind === 'event' ? K.Event : e.kind === 'field' ? K.Field : K.Property, insertText: e.name, range, sortText: `zzz_${e.name}`,
            detail: `${e.kind === 'event' ? 'event' : e.type} — ${e.owner}`,
            documentation: { value: `${e.doc ? `${e.doc}\n\n` : ''}\`${n.name}\`: \`${type}\`\n\n_${MEMBERS_NOTE}_` },
          })),
        };
      }
      if (!NAME_CTX.test(line)) return { suggestions: [] };
      return {
        suggestions: [...m.names.values()].map((n): M.languages.CompletionItem => ({
          label: n.name, kind: K.Field, insertText: n.name, range, sortText: `zzz_${n.name}`, detail: `${n.clr ?? n.typeName} (x:Name)`,
          documentation: { value: `Defined in ${basename(n.xamlPath)}:${n.line}\n\n_generated at build from XAML_` },
        })),
      };
    },
  });

  const hover = monaco.languages.registerHoverProvider('csharp', {
    async provideHover(model, position) {
      const m = await mapFor(model);
      if (!m || aware(m)) return null;
      const hit = nameAt(model, position, m);
      const n = hit ? m.names.get(hit.name) : undefined;
      if (!hit || !n) return null;
      return {
        range: hit.range,
        contents: [
          { value: `\`\`\`csharp\n(field) ${n.modifier} ${n.clr ?? n.typeName} ${n.name}\n\`\`\`` },
          { value: `Defined in **${basename(n.xamlPath)}:${n.line}** (${n.source}) — generated at build from XAML.` },
          { value: `\`\`\`xml\n${n.tagPreview}\n\`\`\`` },
        ],
      };
    },
  });

  const definition = monaco.languages.registerDefinitionProvider('csharp', {
    async provideDefinition(model, position) {
      const m = await mapFor(model);
      if (!m) return null;
      const hit = nameAt(model, position, m);
      const n = hit ? m.names.get(hit.name) : undefined;
      const text = n ? m.project.xamlText(n.xamlPath) : undefined;
      if (!hit || !n || text === undefined) return null;
      const uri = toFileUri(n.xamlPath);
      await ensureModels(monaco, [uri]);
      const s = positionOf(text, n.nameRange.start);
      const e = positionOf(text, n.nameRange.end);
      return [{ uri: monacoUriOf(monaco, uri), range: { startLineNumber: s.line, startColumn: s.column, endLineNumber: e.line, endColumn: e.column } }];
    },
  });
  return [completion, hover, definition];
}
