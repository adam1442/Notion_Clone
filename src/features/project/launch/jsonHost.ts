/** Light schema-driven completion + hover for launchSettings.json and global.json (registered once, on first use). */
import type * as Monaco from 'monaco-editor';
import { loadMonaco } from '@/features/editor/monaco/loader';
import { DotnetService } from '@/features/dotnet/service';
import { jsonContextAt, scanJson } from './jsonEdit';
import { resolveSchema, schemaForFile, type JSchema } from './schema';

const fileName = (m: Monaco.editor.ITextModel): string => m.uri.path.slice(m.uri.path.lastIndexOf('/') + 1);

export async function startJsonSchemas(): Promise<void> {
  const monaco = await loadMonaco();
  const K = monaco.languages.CompletionItemKind;
  const SNIP = monaco.languages.CompletionItemInsertTextRule.InsertAsSnippet;

  monaco.languages.registerCompletionItemProvider('json', {
    triggerCharacters: ['"', ':', ' ', '\n'],
    async provideCompletionItems(model, position) {
      const schema = schemaForFile(fileName(model));
      if (!schema) return { suggestions: [] };
      const text = model.getValue();
      const offset = model.getOffsetAt(position);
      const ctx = jsonContextAt(text, offset);
      const range = (s: number, e: number): Monaco.IRange => { const a = model.getPositionAt(s); const b = model.getPositionAt(e); return { startLineNumber: a.lineNumber, startColumn: a.column, endLineNumber: b.lineNumber, endColumn: b.column }; };
      // Replace an already-typed string token (with its quotes) around the cursor.
      let s = offset;
      let e = offset;
      const ls = text.lastIndexOf('\n', offset - 1) + 1;
      const q = text.lastIndexOf('"', offset - 1);
      if (q >= ls && (text.slice(q + 1, offset).indexOf('"') < 0)) {
        s = q;
        const close = text.indexOf('"', offset);
        const nl = text.indexOf('\n', offset);
        e = close >= 0 && (nl < 0 || close < nl) ? close + 1 : offset;
      }
      const out: Monaco.languages.CompletionItem[] = [];
      const parent = resolveSchema(schema, ctx.path);
      if (ctx.position === 'key' && parent) {
        const taken = new Set(ctx.siblings);
        const names = Object.entries(parent.props ?? {}).map(([k, v]) => ({ k, v }));
        for (const k of parent.keySuggestions ?? []) names.push({ k, v: parent.additional ?? { type: 'string' } });
        for (const { k, v } of names) {
          if (taken.has(k)) continue;
          const val = v.type === 'object' ? '{\n\t$0\n}' : v.type === 'boolean' ? '${1|true,false|}' : v.type === 'array' ? '[$0]' : v.type === 'number' ? '${1:0}' : '"${1}"';
          out.push({ label: k, kind: K.Property, insertText: `"${k}": ${val}`, insertTextRules: SNIP, range: range(s, e), documentation: v.description ? { value: v.description } : undefined, detail: v.type });
        }
      } else if (ctx.position === 'value' && ctx.key !== undefined) {
        const target: JSchema | undefined = resolveSchema(schema, [...ctx.path, ctx.key]);
        if (target?.type === 'boolean') for (const v of ['true', 'false']) out.push({ label: v, kind: K.Keyword, insertText: v, range: range(offset, offset) });
        const values: string[] = [...(target?.enum ?? [])];
        if (target?.dynamic === 'sdkVersions') {
          const info = await DotnetService.info().catch(() => null);
          for (const sdk of info?.sdks ?? []) values.push(sdk.version);
        }
        for (const v of values) out.push({ label: v, kind: K.EnumMember, insertText: `"${v}"`, range: range(s, e) });
      }
      return { suggestions: out };
    },
  });

  monaco.languages.registerHoverProvider('json', {
    provideHover(model, position) {
      const schema = schemaForFile(fileName(model));
      if (!schema) return null;
      const text = model.getValue();
      const offset = model.getOffsetAt(position);
      const scan = scanJson(text);
      let obj = scan.root;
      const path: string[] = [];
      for (let depth = 0; obj && obj.kind === 'object' && depth < 16; depth++) {
        const hit = obj.props.find((p) => offset >= p.keyStart && offset <= p.end);
        if (!hit) return null;
        path.push(hit.key);
        if (offset <= hit.keyEnd) {
          const sch = resolveSchema(schema, path);
          if (!sch?.description) return null;
          const a = model.getPositionAt(hit.keyStart);
          const b = model.getPositionAt(hit.keyEnd);
          return { range: { startLineNumber: a.lineNumber, startColumn: a.column, endLineNumber: b.lineNumber, endColumn: b.column }, contents: [{ value: `**${hit.key}**` }, { value: sch.description + (sch.enum ? `\n\nValues: ${sch.enum.map((v) => `\`${v}\``).join(', ')}` : '') }] };
        }
        obj = hit.value;
      }
      return null;
    },
  });
}
