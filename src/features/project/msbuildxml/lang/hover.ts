/** Hover documentation for MSBuild files: properties, items, metadata, $(Prop) values and package info. */
import type * as Monaco from 'monaco-editor';
import { getSetting } from '@/features/settings/api';
import { modelFor } from '@/features/project/projectStore';
import { ITEM_BY_NAME, METADATA_DOCS } from '../catalog/items';
import { PROPERTY_BY_NAME, RESERVED_DOCS } from '../catalog/properties';
import { MsbuildXmlEditor } from '../editor';
import { attrOf, elementAt, scanXml } from '../scan';
import { referenceAt } from './context';
import { packageInfo } from './packages';

function evaluated(filePath: string, text: string, name: string): string | undefined {
  const w = name.toLowerCase();
  const model = modelFor(filePath);
  if (model) {
    const hit = Object.entries(model.properties).find(([k]) => k.toLowerCase() === w);
    if (hit) return hit[1];
  }
  return new MsbuildXmlEditor(text).getProperty(name);
}

export function createHoverProvider(m: typeof Monaco): Monaco.languages.HoverProvider {
  const rng = (model: Monaco.editor.ITextModel, s: number, e: number): Monaco.IRange => {
    const a = model.getPositionAt(s);
    const b = model.getPositionAt(e);
    return { startLineNumber: a.lineNumber, startColumn: a.column, endLineNumber: b.lineNumber, endColumn: b.column };
  };
  void m;
  return {
    async provideHover(model, position) {
      if (!getSetting<boolean>('msbuild.intellisense')) return null;
      const text = model.getValue();
      const offset = model.getOffsetAt(position);
      const filePath = model.uri.fsPath.replace(/^\/([A-Za-z]:)/, '$1');
      const ref = referenceAt(text, offset);
      if (ref) {
        const lname = ref.name.toLowerCase();
        const lines: string[] = [];
        if (ref.kind === '$') {
          const def = PROPERTY_BY_NAME.get(lname);
          lines.push(`**$(${ref.name})**`);
          const doc = def?.doc ?? RESERVED_DOCS[lname];
          if (doc) lines.push(doc);
          const v = evaluated(filePath, text, ref.name);
          lines.push(v !== undefined ? `Value: \`${v}\`` : def?.default ? `Default: \`${def.default}\`` : 'Value: not known statically');
        } else {
          const it = ITEM_BY_NAME.get(lname);
          lines.push(`**@(${ref.name})**`, it?.doc ?? 'Item list');
        }
        return { range: rng(model, ref.start, ref.end), contents: lines.map((value) => ({ value })) };
      }
      const el = elementAt(scanXml(text), offset);
      if (!el) return null;
      const inName = offset >= el.start && offset <= el.nameEnd;
      if (inName) {
        const parent = el.parent?.lname;
        if (parent === 'propertygroup') {
          const def = PROPERTY_BY_NAME.get(el.lname);
          if (!def) return null;
          const v = evaluated(filePath, text, el.name);
          const parts = [`**${def.name}** · ${def.group}`, def.doc];
          if (def.values) parts.push(`Values: ${def.values.map((x) => `\`${x}\``).join(', ')}`);
          if (def.default) parts.push(`Default: \`${def.default}\``);
          if (v !== undefined) parts.push(`Current: \`${v}\``);
          return { range: rng(model, el.start + 1, el.nameEnd), contents: parts.map((value) => ({ value })) };
        }
        const item = ITEM_BY_NAME.get(el.lname);
        if (item && parent === 'itemgroup') return { range: rng(model, el.start + 1, el.nameEnd), contents: [{ value: `**${item.name}** (item)` }, { value: item.doc }, { value: `Metadata: ${item.meta.join(', ')}` }] };
        const meta = METADATA_DOCS[el.lname];
        if (meta) return { range: rng(model, el.start + 1, el.nameEnd), contents: [{ value: `**${el.name}** (metadata)` }, { value: meta }] };
        return null;
      }
      for (const a of el.attrs) {
        if (offset >= a.start && offset < a.start + a.name.length) {
          const d = METADATA_DOCS[a.name.toLowerCase()] ?? (a.name === 'Sdk' ? 'SDK imported implicitly at the top and bottom of the project.' : undefined);
          if (d) return { range: rng(model, a.start, a.start + a.name.length), contents: [{ value: `**${a.name}**` }, { value: d }] };
        }
        const isPackageId = a.name.toLowerCase() === 'include' && ['packagereference', 'packageversion', 'globalpackagereference'].includes(el.lname);
        if (isPackageId && offset >= a.valueStart && offset <= a.valueEnd && getSetting<boolean>('msbuild.nugetCompletion')) {
          const info = await packageInfo(a.value).catch(() => null);
          const cur = attrOf(el, 'Version')?.value;
          if (!info) return { range: rng(model, a.valueStart, a.valueEnd), contents: [{ value: `**${a.value}**` }, { value: 'Package details are unavailable (offline or unknown package).' }] };
          return {
            range: rng(model, a.valueStart, a.valueEnd),
            contents: [{ value: `**${info.id}** — latest ${info.latest}${cur && cur !== info.latest ? ` (current ${cur})` : ''}` }, { value: info.description.slice(0, 400) || '_No description._' }, { value: info.authors ? `Authors: ${info.authors}` : '' }],
          };
        }
      }
      return null;
    },
  };
}
