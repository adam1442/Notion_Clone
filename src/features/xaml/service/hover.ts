import { evaluateFontFamily } from './fontIndex';
import type { Catalog, MemberRef } from '../catalog/catalog';
import type { CatalogType, EventDef, PropDef } from '../catalog/schema';
import { markupHitAt, parseMarkup, isMarkupValue } from '../parser/markup';
import { nodeAt, resolveNamespace } from '../parser/queries';
import type { Range, XamlDocument, XamlElement } from '../parser/types';
import { resolveAttribute, resolveElement } from './resolve';
import type { HoverResult } from './types';
import { expandedXml, parseGridLengthList } from './gridLength';
import { sinceLabel } from './wpfVersion';

const inR = (r: Range | null, o: number): boolean => !!r && o >= r.start && o <= r.end;
const code = (s: string): string => `\`${s}\``;

function typeMd(cat: Catalog, t: CatalogType): string {
  const chain = cat.chain(t).types.slice(1, 6).map((x) => x.name);
  const cp = cat.contentOf(t);
  const lines = [`**${t.name}** ${code(t.kind)}${t.isAbstract ? ' _abstract_' : ''}${t.doc ? ` — ${t.doc}` : ''}`];
  if (chain.length) lines.push(`Base: ${chain.join(' → ')}`);
  if (cp) lines.push(`Content property: ${code(cp.name)}${cp.kind ? ` (${cp.kind})` : ''}`);
  if (t.isMarkupExtension) lines.push(`Usage: ${code(usage(t))}`);
  return lines.join('\n\n');
}

function usage(t: CatalogType): string {
  const props = Object.keys(t.props ?? {});
  const first = t.positional?.[0];
  const rest = props.filter((p) => p !== first).slice(0, 2).map((p) => `${p}=…`);
  const parts = [first ? `${first}` : '', ...rest].filter(Boolean);
  return `{${t.name}${parts.length ? ` ${parts.join(', ')}` : ''}}`;
}

function propMd(cat: Catalog, ref: MemberRef<PropDef>, attached: boolean): string {
  const d = ref.def;
  const lines = [`**${attached ? `${ref.owner.name}.` : ''}${ref.name}** ${code(d.type)}${attached ? ' _attached property_' : ''}${d.doc ? ` — ${d.doc}` : ''}`];
  lines.push(attached ? `Owner: ${ref.owner.name}. Set on child elements of a compatible parent.` : `Declared on: ${ref.owner.name}`);
  const members = d.enum ? cat.enumMembers(d.enum) : d.values;
  if (members) lines.push(`Values: ${members.slice(0, 12).map(code).join(' | ')}${members.length > 12 ? ' …' : ''}`);
  else if (d.kind === 'thickness') lines.push('Format: `all` · `horizontal,vertical` · `left,top,right,bottom`');
  else if (d.kind === 'gridlength') lines.push('Format: `Auto` · `*` · `2*` · pixels');
  else if (d.kind === 'gridLengthList') {
    const axis = ref.name === 'RowDefinitions' ? 'Row' : 'Column';
    lines.push(`**String shorthand** (${d.shorthandSince ? `${sinceLabel(d.shorthandSince)}+` : 'newer WPF'}): \`${ref.name}="Auto, *, 2*, 100"\` — entries separated by comma or space; each is \`Auto\`, \`*\`, \`N*\` or a number (optional \`px\`/\`in\`/\`cm\`/\`pt\`). Sets only ${axis === 'Row' ? 'Height' : 'Width'}: use <${'Grid.' + ref.name}> for MinWidth, MaxWidth, SharedSizeGroup or names.`);
    lines.push('```xml\n' + expandedXml(axis, ['Auto', '*', '2*']) + '\n```');
  }
  if (d.since) lines.push(`Requires WPF of ${sinceLabel(d.since)} or newer.`);
  const af = d.attachedFor;
  if (attached && af?.children?.length) lines.push(`Applies to ${af.descendants ? 'descendants' : 'direct children'} of **${af.children.join(' / ')}** only${d.target ? ` (target: ${code(d.target)})` : ''}.`);
  else if (attached && d.target) lines.push(`Target: ${code(d.target)}.`);
  return lines.join('\n\n');
}

function eventMd(ref: MemberRef<EventDef>): string {
  return [`**${ref.name}** ⚡ event${ref.def.doc ? ` — ${ref.def.doc}` : ''}`, `Handler: ${code(`void Handler(object sender, ${ref.def.args} e)`)}`, `Declared on: ${ref.owner.name}`].join('\n\n');
}

function nsMd(cat: Catalog, prefix: string, uri: string | undefined): string {
  if (!uri) return `Namespace prefix ${code(prefix)} is not declared.`;
  const id = cat.nsIdForUri(uri);
  const label = id === 'presentation' ? 'WPF presentation' : id === 'xaml' ? 'XAML language' : id === 'blend' ? 'Blend/VS design-time' : id === 'mc' ? 'Markup compatibility' : id === 'system' ? 'System (mscorlib)' : id?.startsWith('cs:') ? 'Project namespace' : id ? 'Extra catalog' : 'Unknown to the catalog';
  return `**${prefix || '(default)'}** → ${code(uri)}\n\n${label}`;
}

function elementHover(cat: Catalog, el: XamlElement, offset: number, end: boolean): HoverResult | null {
  const name = end && el.endTagName ? el.endTagName : el.name;
  if (inR(name.prefixRange, offset)) return { range: name.prefixRange as Range, markdown: nsMd(cat, name.prefix, resolveNamespace(el, name.prefix)) };
  const info = resolveElement(cat, el);
  if (el.isPropertyElement) {
    const dot = name.localRange.start + el.ownerName.length;
    if (offset > dot && info.prop) return { range: { start: dot + 1, end: name.localRange.end }, markdown: propMd(cat, info.prop, !!info.attached) };
    if (info.type) return { range: { start: name.localRange.start, end: dot }, markdown: typeMd(cat, info.type) };
    return null;
  }
  return info.type ? { range: name.localRange, markdown: typeMd(cat, info.type) } : null;
}

export function hoverAt(cat: Catalog, doc: XamlDocument, offset: number): HoverResult | null {
  const n = nodeAt(doc, offset);
  const el = n.element;
  if (!el) return null;
  if (n.location === 'startTagName') return elementHover(cat, el, offset, false);
  if (n.location === 'endTagName') return elementHover(cat, el, offset, true);
  const a = n.attribute;
  if (!a) return null;
  const info = resolveElement(cat, el);
  const ai = resolveAttribute(cat, info, a);
  if (n.location === 'attributeName') {
    if (inR(a.name.prefixRange, offset) && !a.isNamespaceDecl) return { range: a.name.prefixRange as Range, markdown: nsMd(cat, a.name.prefix, resolveNamespace(el, a.name.prefix)) };
    switch (ai.kind) {
      case 'xmlns': return { range: a.name.range, markdown: nsMd(cat, a.nsPrefix ?? '', a.value) };
      case 'directive': case 'xml': return ai.directive ? { range: a.name.range, markdown: `**${a.name.full}** _directive_${ai.directive.doc ? ` — ${ai.directive.doc}` : ''}` } : null;
      case 'property': return ai.prop ? { range: a.name.range, markdown: propMd(cat, ai.prop, false) } : null;
      case 'attached': return ai.prop ? { range: a.name.range, markdown: propMd(cat, ai.prop, true) } : null;
      case 'event': return ai.event ? { range: a.name.range, markdown: eventMd(ai.event) } : null;
      default: return null;
    }
  }
  if (n.location === 'attributeValue' && !a.isNamespaceDecl) {
    if (isMarkupValue(a.raw)) {
      const root = parseMarkup(a.raw, a.valueRange.start);
      const hit = root ? markupHitAt(root, offset) : null;
      if (!hit) return null;
      const t = extType(cat, el, hit.ext.name);
      if (hit.part === 'name' && t) return { range: hit.ext.nameRange, markdown: typeMd(cat, t) };
      if (hit.part === 'paramName' && hit.param && t?.props?.[hit.param.name]) {
        const def = t.props[hit.param.name];
        return { range: hit.param.nameRange, markdown: propMd(cat, { name: hit.param.name, def, owner: t }, false) };
      }
      if (hit.part === 'paramValue' && hit.param && hit.arg && t?.props?.[hit.param.name]?.enum) {
        const members = cat.enumMembers(t.props[hit.param.name].enum as string);
        const m = members?.find((x) => x.toLowerCase() === hit.arg?.text.toLowerCase());
        if (m) return { range: hit.arg.range, markdown: `**${m}** — member of ${code(t.props[hit.param.name].enum as string)}` };
      }
      return null;
    }
    const def = ai.prop?.def;
    if (def?.kind === 'gridLengthList' && ai.prop) {
      const r = parseGridLengthList(a.raw);
      const axis = ai.prop.name === 'RowDefinitions' ? 'Row' : 'Column';
      if (r.ok && r.tokens.length) return { range: a.valueRange, markdown: `**${r.tokens.length} ${axis.toLowerCase()}${r.tokens.length === 1 ? '' : 's'}** — equivalent to:\n\n\`\`\`xml\n${expandedXml(axis, r.tokens.map((t) => (t.kind === 'auto' ? 'Auto' : t.kind === 'star' && t.value === 1 ? '*' : t.text)))}\n\`\`\`` };
      if (!r.ok) return { range: a.valueRange, markdown: `⚠ ${r.error}` };
    }
    if (def?.kind === 'font') {
      const ev = evaluateFontFamily(a.value);
      const rel = offset - a.valueRange.start;
      const hit = ev?.parts.find((p) => rel >= p.part.start && rel <= p.part.end);
      if (ev && hit && hit.status.state !== 'unknown') {
        const r = { start: a.valueRange.start + hit.part.start, end: a.valueRange.start + hit.part.end } as Range;
        if (hit.status.state === 'installed') {
          const f = hit.status.font;
          const kind = f.isMonospace ? ' · monospace' : f.isSymbol ? ' · symbols' : '';
          return { range: r, markdown: `✔ **${f.name}** — installed (${f.source}${kind})${f.name.toLowerCase() !== hit.part.text.toLowerCase() ? `\n\nmatched by its localized name '${hit.part.text}'` : ''}` };
        }
        return { range: r, markdown: `⚠ **${hit.part.text}** — not installed. ${ev.effective ? `WPF will use '${ev.effective}' (next installed font of the list).` : 'WPF will fall back to its default font (Segoe UI / Global User Interface).'}` };
      }
    }
    const enumName = def?.enum;
    if (enumName) {
      const m = cat.enumMembers(enumName)?.find((x) => x.toLowerCase() === a.value.trim().toLowerCase());
      if (m) return { range: a.valueRange, markdown: `**${enumName}.${m}** — value of ${code(ai.prop?.name ?? '')}` };
    }
  }
  return null;
}

function extType(cat: Catalog, el: XamlElement, name: string): CatalogType | undefined {
  const c = name.indexOf(':');
  const prefix = c < 0 ? '' : name.slice(0, c);
  const local = c < 0 ? name : name.slice(c + 1);
  const id = cat.nsIdForUri(resolveNamespace(el, prefix));
  if (!id) return undefined;
  return cat.getType(id, local) ?? cat.getType(id, `${local}Extension`);
}
