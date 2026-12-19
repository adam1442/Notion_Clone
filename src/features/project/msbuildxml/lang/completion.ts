/** Monaco completion provider for MSBuild files. */
import type * as Monaco from 'monaco-editor';
import { platform } from '@/app/services';
import { dirname, join, relative } from '@/platform/path';
import { getSetting } from '@/features/settings/api';
import { DotnetService } from '@/features/dotnet/service';
import { useProjects } from '@/features/project/projectStore';
import { ASSET_VALUES, BOOL_VALUES, CONDITION_SNIPPETS, COMMON_RIDS, COPY_VALUES, FALLBACK_TFMS, ITEM_BY_NAME, ITEM_CATALOG, LANGVERSIONS, METADATA_DOCS, SDK_NAMES } from '../catalog/items';
import { PROPERTY_BY_NAME, PROPERTY_CATALOG, RESERVED_DOCS, type PropDef } from '../catalog/properties';
import { MsbuildXmlEditor } from '../editor';
import { attrOf, scanXml, type XNode } from '../scan';
import { cursorContext, enclosingElement, type CursorContext } from './context';
import { isStable, packageVersions, searchPackageIds } from './packages';

type M = typeof Monaco;
export interface CompletionEnv { monaco: M; powerSave(): boolean }

const IGNORED_DIRS = new Set(['bin', 'obj', '.git', '.vs', '.idea', 'node_modules']);
const FRAMEWORK_REFS = ['Microsoft.NETCore.App', 'Microsoft.AspNetCore.App', 'Microsoft.WindowsDesktop.App', 'Microsoft.WindowsDesktop.App.WPF', 'Microsoft.WindowsDesktop.App.WindowsForms'];
const COMMON_USINGS = ['System', 'System.Collections.Generic', 'System.IO', 'System.Linq', 'System.Net.Http', 'System.Threading', 'System.Threading.Tasks'];
const PROJECT_CHILDREN = ['PropertyGroup', 'ItemGroup', 'Import', 'Target', 'Choose', 'UsingTask', 'ItemDefinitionGroup', 'Sdk'];
const TARGET_CHILDREN = ['PropertyGroup', 'ItemGroup', 'Message', 'Exec', 'Copy', 'Delete', 'MakeDir', 'Error', 'Warning', 'CallTarget', 'RemoveDir', 'WriteLinesToFile', 'ReadLinesFromFile'];
const ASSET_META = new Set(['privateassets', 'includeassets', 'excludeassets']);

let tfmCache: { t: number; list: string[] } | null = null;
async function tfmList(): Promise<string[]> {
  if (tfmCache && Date.now() - tfmCache.t < 60_000) return tfmCache.list;
  const known = await DotnetService.supportedTfms().catch(() => [] as string[]);
  const base = known.length ? known : [...FALLBACK_TFMS];
  const modern = base.filter((t) => /^net\d+\.0$/.test(t) && parseInt(t.slice(3), 10) >= 6);
  const list = [...base, ...modern.map((t) => `${t}-windows`), ...modern.map((t) => `${t}-windows10.0.19041.0`), 'net48', 'net472', 'net462'];
  tfmCache = { t: Date.now(), list: [...new Set(list)] };
  return tfmCache.list;
}

const kindOfDef = (m: M, d: PropDef): Monaco.languages.CompletionItemKind => (d.kind === 'bool' || d.kind === 'enum' ? m.languages.CompletionItemKind.EnumMember : m.languages.CompletionItemKind.Property);

async function pathItems(dir: string, typed: string, dirsOnly = false): Promise<{ label: string; folder: boolean }[]> {
  const norm = typed.replaceAll('\\', '/');
  const slash = norm.lastIndexOf('/');
  const head = slash >= 0 ? norm.slice(0, slash + 1) : '';
  try {
    const entries = await platform().fs.readDir(join(dir, head || '.'));
    return entries
      .filter((e) => !IGNORED_DIRS.has(e.name) && (!dirsOnly || e.kind === 'dir'))
      .slice(0, 300)
      .map((e) => ({ label: `${head}${e.name}${e.kind === 'dir' ? '/' : ''}`.replaceAll('/', '\\'), folder: e.kind === 'dir' }));
  } catch {
    return [];
  }
}

export function createCompletionProvider(env: CompletionEnv): Monaco.languages.CompletionItemProvider {
  const { monaco: m } = env;
  const K = m.languages.CompletionItemKind;
  const SNIP = m.languages.CompletionItemInsertTextRule.InsertAsSnippet;

  return {
    triggerCharacters: ['<', '"', '$', '(', ';', '\\', '/', ' ', '.'],
    async provideCompletionItems(model, position, _c, token) {
      if (!getSetting<boolean>('msbuild.intellisense')) return { suggestions: [] };
      const text = model.getValue();
      const offset = model.getOffsetAt(position);
      const scan = scanXml(text);
      const ctx = cursorContext(text, offset, scan);
      const rangeOf = (s: number, e: number): Monaco.IRange => {
        const a = model.getPositionAt(s);
        const b = model.getPositionAt(e);
        return { startLineNumber: a.lineNumber, startColumn: a.column, endLineNumber: b.lineNumber, endColumn: b.column };
      };
      const path = model.uri.fsPath.replaceAll('\\', '/');
      const dir = dirname(path.startsWith('/') && /^\/[A-Za-z]:/.test(path) ? path.slice(1) : path);
      const out: Monaco.languages.CompletionItem[] = [];
      const add = (label: string, kind: Monaco.languages.CompletionItemKind, insertText: string, range: Monaco.IRange, extra: Partial<Monaco.languages.CompletionItem> = {}): void => {
        out.push({ label, kind, insertText, range, ...extra });
      };
      const propNames = (): string[] => {
        const own = new MsbuildXmlEditor(text).properties().map((p) => p.name);
        return [...new Set([...own, ...PROPERTY_CATALOG.map((p) => p.name), ...Object.keys(RESERVED_DOCS).map((r) => r)])];
      };

      if (ctx.kind === 'tagName') return { suggestions: tagNames(ctx, rangeOf(ctx.start, offset)) };
      if (ctx.kind === 'attrName') return { suggestions: attrNames(ctx, rangeOf(ctx.start, offset)) };
      if (ctx.kind === 'attrValue') {
        await attrValues(ctx);
        return { suggestions: out, incomplete: out.some((o) => o.detail === 'NuGet') };
      }
      if (ctx.kind === 'text') {
        await textValues(ctx);
        return { suggestions: out };
      }
      return { suggestions: [] };

      // ───────── tag names
      function tagNames(c: Extract<CursorContext, { kind: 'tagName' }>, range: Monaco.IRange): Monaco.languages.CompletionItem[] {
        const res: Monaco.languages.CompletionItem[] = [];
        const push = (label: string, kind: Monaco.languages.CompletionItemKind, snippet: string, doc?: string, detail?: string): void => {
          res.push({ label, kind, insertText: snippet, insertTextRules: SNIP, range, documentation: doc ? { value: doc } : undefined, detail });
        };
        const parent = c.parent;
        const pn = parent?.lname ?? '';
        if (!parent) push('Project', K.Class, 'Project Sdk="${1:Microsoft.NET.Sdk}">\n\t$0\n</Project>');
        else if (pn === 'project') {
          for (const n of PROJECT_CHILDREN) push(n, K.Class, n === 'Import' ? 'Import Project="$1" />' : n === 'Sdk' ? 'Sdk Name="$1" />' : `${n}>\n\t$0\n</${n}>`);
        } else if (pn === 'propertygroup') {
          for (const d of PROPERTY_CATALOG) push(d.name, kindOfDef(m, d), `${d.name}>$0</${d.name}>`, d.doc, d.group);
        } else if (pn === 'itemgroup') {
          for (const it of ITEM_CATALOG) {
            const body = it.name === 'PackageReference' ? 'Include="$1" Version="$2" />' : `${it.spec}="$1" />`;
            push(it.name, K.Struct, `${it.name} ${body}`, it.doc, 'Item');
          }
        } else if (pn === 'target') {
          for (const n of TARGET_CHILDREN) push(n, K.Function, n === 'PropertyGroup' || n === 'ItemGroup' ? `${n}>\n\t$0\n</${n}>` : `${n} $0 />`);
        } else if (pn === 'choose') {
          push('When', K.Class, 'When Condition="$1">\n\t$0\n</When>');
          push('Otherwise', K.Class, 'Otherwise>\n\t$0\n</Otherwise>');
        } else if (pn === 'when' || pn === 'otherwise') {
          push('PropertyGroup', K.Class, 'PropertyGroup>\n\t$0\n</PropertyGroup>');
          push('ItemGroup', K.Class, 'ItemGroup>\n\t$0\n</ItemGroup>');
        } else if (parent?.parent?.lname === 'itemgroup') {
          const def = ITEM_BY_NAME.get(pn);
          for (const meta of def?.meta ?? ['CopyToOutputDirectory', 'Link', 'DependentUpon']) {
            if (meta === 'Condition') continue;
            push(meta, K.Property, `${meta}>$0</${meta}>`, METADATA_DOCS[meta.toLowerCase()], 'Metadata');
          }
        }
        return res;
      }

      // ───────── attribute names
      function attrNames(c: Extract<CursorContext, { kind: 'attrName' }>, range: Monaco.IRange): Monaco.languages.CompletionItem[] {
        const res: Monaco.languages.CompletionItem[] = [];
        const lname = c.element.toLowerCase();
        const have = new Set((c.el?.attrs ?? []).map((a) => a.name.toLowerCase()));
        const names: { n: string; doc?: string }[] = [];
        if (lname === 'project') names.push({ n: 'Sdk', doc: 'SDK imported at the top and bottom of the project.' }, { n: 'ToolsVersion' }, { n: 'DefaultTargets' });
        else if (lname === 'import') names.push({ n: 'Project' }, { n: 'Sdk' }, { n: 'Condition' });
        else if (lname === 'propertygroup' || lname === 'itemgroup') names.push({ n: 'Condition' }, { n: 'Label' });
        else if (lname === 'target') names.push({ n: 'Name' }, { n: 'BeforeTargets' }, { n: 'AfterTargets' }, { n: 'DependsOnTargets' }, { n: 'Condition' }, { n: 'Inputs' }, { n: 'Outputs' });
        else {
          const def = ITEM_BY_NAME.get(lname);
          const parentIsGroup = c.el?.parent?.lname === 'itemgroup';
          if (def || parentIsGroup) {
            for (const n of ['Include', 'Update', 'Remove', 'Exclude']) names.push({ n, doc: METADATA_DOCS[n.toLowerCase()] });
            for (const n of def?.meta ?? []) names.push({ n, doc: METADATA_DOCS[n.toLowerCase()] });
          }
          names.push({ n: 'Condition', doc: METADATA_DOCS.condition });
        }
        for (const { n, doc } of names) {
          if (have.has(n.toLowerCase())) continue;
          res.push({ label: n, kind: K.Property, insertText: `${n}="$1"`, insertTextRules: SNIP, range, documentation: doc ? { value: doc } : undefined });
        }
        return res;
      }

      // ───────── attribute values
      async function attrValues(c: Extract<CursorContext, { kind: 'attrValue' }>): Promise<void> {
        const range = rangeOf(c.start, c.end);
        const attr = c.attr.toLowerCase();
        const el = c.el;
        const elName = c.element.toLowerCase();
        const refName = /\$\(([\w.-]*)$/.exec(c.prefix);
        if (refName) {
          const r = rangeOf(offset - refName[1].length, offset);
          for (const n of propNames()) add(n, K.Variable, n, r, { detail: '$(Property)', documentation: PROPERTY_BY_NAME.get(n.toLowerCase())?.doc ?? RESERVED_DOCS[n.toLowerCase()] });
          return;
        }
        if (attr === 'sdk') { for (const s of SDK_NAMES) add(s, K.Module, s, range); return; }
        if (attr === 'condition') {
          for (const s of CONDITION_SNIPPETS) add(s.label, K.Snippet, s.insert, range, { detail: 'condition' });
          return;
        }
        if (['privateassets', 'includeassets', 'excludeassets'].includes(attr)) { const r = segmentRange(c); for (const v of ASSET_VALUES) add(v, K.EnumMember, v, r); return; }
        if (attr === 'copytooutputdirectory' || attr === 'copytopublishdirectory') { for (const v of COPY_VALUES) add(v, K.EnumMember, v, range); return; }
        if (['pack', 'private', 'referenceoutputassembly', 'visible', 'static', 'generatepathproperty'].includes(attr)) { for (const v of BOOL_VALUES) add(v, K.EnumMember, v, range); return; }
        const isPackage = ['packagereference', 'packageversion', 'globalpackagereference', 'packagedownload'].includes(elName);
        if (isPackage && attr === 'include') { await packageIds(c, range); return; }
        if (isPackage && (attr === 'version' || attr === 'versionoverride')) { await versions(attrOf(el as XNode, 'Include')?.value ?? attrOf(el as XNode, 'Update')?.value, range, c.prefix); return; }
        if (elName === 'frameworkreference' && attr === 'include') { for (const f of FRAMEWORK_REFS) add(f, K.Module, f, range); return; }
        if (elName === 'using' && attr === 'include') { for (const f of COMMON_USINGS) add(f, K.Module, f, range); return; }
        if (elName === 'projectreference' && attr === 'include') {
          const here = dir;
          for (const r of useProjects.getState().refs) add(relative(here, r.path).replaceAll('/', '\\'), K.Reference, relative(here, r.path).replaceAll('/', '\\'), range, { detail: 'solution project', sortText: '0' });
        }
        if (['include', 'update', 'remove', 'project', 'hintpath', 'link', 'dependentupon'].includes(attr)) {
          for (const p of await pathItems(dir, c.prefix)) add(p.label, p.folder ? K.Folder : K.File, p.label, range, { sortText: p.folder ? '1' : '2' });
        }
      }

      function segmentRange(c: Extract<CursorContext, { kind: 'attrValue' }>): Monaco.IRange {
        const semi = c.prefix.lastIndexOf(';');
        return rangeOf(c.start + semi + 1, offset);
      }

      async function packageIds(c: Extract<CursorContext, { kind: 'attrValue' }>, range: Monaco.IRange): Promise<void> {
        if (!getSetting<boolean>('msbuild.nugetCompletion') || env.powerSave()) return;
        const res = await searchPackageIds(c.prefix, getSetting<boolean>('msbuild.nugetPrerelease'), token);
        if (!res) return;
        if (res.offline) {
          add('NuGet is not reachable — package ids are unavailable', K.Text, c.prefix, range, { filterText: c.prefix, sortText: 'z', detail: 'offline' });
          return;
        }
        const hasVersion = !!c.el && (attrOf(c.el, 'Version') !== undefined);
        const closeQuote = c.end;
        res.hits.forEach((h, i) => {
          const extra: Partial<Monaco.languages.CompletionItem> = { detail: 'NuGet', documentation: { value: `**${h.id}** ${h.version}\n\n${h.description.slice(0, 300)}` }, sortText: String(i).padStart(3, '0'), filterText: h.id };
          if (!hasVersion && c.el && elNameOf(c) === 'packagereference') extra.additionalTextEdits = [{ range: rangeOf(closeQuote + 1, closeQuote + 1), text: ` Version="${h.version}"` }];
          add(h.id, K.Module, h.id, range, extra);
        });
      }

      const elNameOf = (c: { element: string }): string => c.element.toLowerCase();

      async function versions(id: string | undefined, range: Monaco.IRange, _prefix: string): Promise<void> {
        if (!id || id.includes('$(') || !getSetting<boolean>('msbuild.nugetCompletion') || env.powerSave()) return;
        const list = await packageVersions(id, token, getSetting<boolean>('msbuild.nugetPrerelease'));
        if (!list.length) { add('Versions unavailable (offline or unknown package)', K.Text, _prefix, range, { filterText: _prefix, sortText: 'z' }); return; }
        const latest = list.find(isStable);
        list.slice(0, 80).forEach((v, i) => add(v, K.Value, v, range, { detail: v === latest ? 'latest stable' : undefined, sortText: `${v === latest ? '0' : '1'}${String(i).padStart(3, '0')}`, preselect: v === latest }));
      }

      // ───────── element text
      async function textValues(c: Extract<CursorContext, { kind: 'text' }>): Promise<void> {
        const el = c.element;
        if (!el) return;
        const refP = /\$\(([\w.-]*)$/.exec(c.prefix);
        if (refP) {
          const r = rangeOf(offset - refP[1].length, offset);
          for (const n of propNames()) add(n, K.Variable, n, r, { detail: '$(Property)', documentation: PROPERTY_BY_NAME.get(n.toLowerCase())?.doc ?? RESERVED_DOCS[n.toLowerCase()] });
          return;
        }
        const refI = /@\(([\w.-]*)$/.exec(c.prefix);
        if (refI) {
          const r = rangeOf(offset - refI[1].length, offset);
          for (const it of ITEM_CATALOG) add(it.name, K.Struct, it.name, r, { detail: '@(Item)', documentation: it.doc });
          return;
        }
        const seg = c.prefix.lastIndexOf(';');
        const trimmed = c.prefix.slice(seg + 1);
        const lead = trimmed.length - trimmed.trimStart().length;
        const range = rangeOf(c.start + seg + 1 + lead, offset);
        if (el.parent?.lname === 'propertygroup') {
          const def = PROPERTY_BY_NAME.get(el.lname);
          if (!def) return;
          if (def.kind === 'tfm' || def.kind === 'tfms') { for (const t of await tfmList()) add(t, K.Value, t, range); return; }
          if (def.kind === 'rid' || def.kind === 'rids') { for (const r of COMMON_RIDS) add(r, K.Value, r, range); return; }
          if (el.lname === 'langversion') { for (const v of LANGVERSIONS) add(v, K.Value, v, range); return; }
          if (el.lname === 'implicitusings') { for (const v of ['enable', 'disable', 'true', 'false']) add(v, K.EnumMember, v, range); return; }
          for (const v of def.values ?? []) add(v, K.EnumMember, v, range, { detail: v === def.default ? 'default' : undefined, sortText: v === def.default ? '0' : '1' });
          return;
        }
        if (el.parent?.parent?.lname === 'itemgroup') {
          const meta = el.lname;
          if (meta === 'copytooutputdirectory' || meta === 'copytopublishdirectory') for (const v of COPY_VALUES) add(v, K.EnumMember, v, range);
          else if (ASSET_META.has(meta)) for (const v of ASSET_VALUES) add(v, K.EnumMember, v, range);
          else if (meta === 'version' && el.parent.lname === 'packagereference') await versions(attrOf(el.parent, 'Include')?.value, range, c.prefix);
          else if (['pack', 'private', 'visible', 'referenceoutputassembly'].includes(meta)) for (const v of BOOL_VALUES) add(v, K.EnumMember, v, range);
        }
      }
    },
  };
}

export { enclosingElement };
