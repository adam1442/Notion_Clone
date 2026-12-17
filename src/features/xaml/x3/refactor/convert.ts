import { elementAt, namespaceScope } from '../../parser/queries';
import type { XamlAttribute, XamlElement } from '../../parser/types';
import type { Plan, RefactorAction, RefCtx } from './types';
import { addAttr, attrAtCaret, elementAtCaret, indentOf, lineStartOf, NON_OBJECTS, NS_X, onlyBlankBefore, removeAttr } from './util';

const EVENTISH = /^(?:Click|Loaded|Unloaded|Initialized|Closed|Closing|Checked|Unchecked|Drop|GotFocus|LostFocus|Executed|CanExecute|Mouse\w+|Preview\w+|Key\w+|Touch\w+|\w+Changed)$/;

function convertibleAttr(ctx: RefCtx): XamlAttribute | null {
  const a = attrAtCaret(ctx);
  if (!a || a.isNamespaceDecl || a.name.prefix || a.name.local.includes('.') || !a.terminated || !a.hasEquals) return null;
  const el = a.element;
  if (el.isPropertyElement || EVENTISH.test(a.name.local) || a.name.local === 'Name' || a.raw.includes('<')) return null;
  return a;
}

export const ATTR_TO_ELEMENT: RefactorAction = {
  id: 'xaml.convertAttributeToElement',
  title: 'Convert attribute to property element',
  kind: 'refactor.rewrite',
  available: (ctx) => !!convertibleAttr(ctx),
  plan(ctx): Plan | null {
    const a = convertibleAttr(ctx);
    if (!a) return null;
    const el = a.element;
    const ind = indentOf(ctx.text, el.range.start);
    const rm = removeAttr(ctx.text, a, ctx.path);
    const open = ctx.text.slice(el.startTag.start, el.startTag.end);
    let open2 = open.slice(0, rm.start - el.startTag.start) + open.slice(rm.end - el.startTag.start);
    const prop = `<${el.name.full}.${a.name.local}>${a.raw}</${el.name.full}.${a.name.local}>`;
    if (el.selfClosing) {
      open2 = open2.replace(/\s*\/>$/, '>');
      return { changes: [{ path: ctx.path, start: el.startTag.start, end: el.startTag.end, text: `${open2}${ctx.eol}${ind}${ctx.unit}${prop}${ctx.eol}${ind}</${el.name.full}>` }], message: `Converted ${a.name.local} to a property element` };
    }
    const next = ctx.text[el.startTag.end];
    const tail = next === undefined || /\s/.test(next) ? '' : `${ctx.eol}${ind}`;
    return { changes: [{ path: ctx.path, start: el.startTag.start, end: el.startTag.end, text: `${open2}${ctx.eol}${ind}${ctx.unit}${prop}${tail}` }], message: `Converted ${a.name.local} to a property element` };
  },
};

function simpleProperty(ctx: RefCtx): { prop: XamlElement; owner: XamlElement; value: string } | null {
  let prop: XamlElement | null = elementAt(ctx.doc, ctx.start);
  while (prop && !prop.isPropertyElement) prop = prop.parent;
  if (!prop || !prop.parent || prop.children.length || prop.attributes.length || prop.selfClosing || !prop.endTag) return null;
  if (prop.ownerName !== prop.parent.name.local || prop.propName.includes('.')) return null;
  const owner = prop.parent;
  if (owner.attributes.some((a) => a.name.full === prop.propName)) return null;
  const inner = ctx.text.slice(prop.startTag.end, prop.endTag.start);
  const value = inner.trim();
  if (!value || /[<\r\n]/.test(inner)) return null;
  return { prop, owner, value };
}

export const ELEMENT_TO_ATTR: RefactorAction = {
  id: 'xaml.convertElementToAttribute',
  title: 'Convert property element to attribute',
  kind: 'refactor.rewrite',
  available: (ctx) => !!simpleProperty(ctx),
  plan(ctx): Plan | null {
    const s = simpleProperty(ctx);
    if (!s) return null;
    const { prop, owner, value } = s;
    const esc = value.replace(/"/g, '&quot;');
    let a = prop.range.start;
    let b = prop.range.end;
    if (onlyBlankBefore(ctx.text, a) && /^[ \t]*\r?\n/.test(ctx.text.slice(b))) {
      a = lineStartOf(ctx.text, a);
      b += /^[ \t]*\r?\n/.exec(ctx.text.slice(b))![0].length;
    }
    return { changes: [addAttr(owner, `${prop.propName}="${esc}"`, ctx.path), { path: ctx.path, start: a, end: b, text: '' }], message: `Converted ${prop.propName} to an attribute` };
  },
};

const pascal = (w: string): string => (/^[A-Za-z]/.test(w) ? w[0].toUpperCase() + w.slice(1) : w);

export function suggestName(ctx: RefCtx, el: XamlElement): string {
  const used = new Set<string>();
  for (const e of ctx.doc.elements) for (const a of e.attributes) if (a.name.full === 'x:Name' || a.name.full === 'Name') used.add(a.value);
  const type = el.name.local;
  let base = '';
  for (const key of ['Content', 'Text', 'Header', 'Title']) {
    const a = el.attributes.find((x) => x.name.full === key && !x.value.startsWith('{'));
    if (a) {
      base = (a.value.match(/[\p{L}\p{Nd}]+/gu) ?? []).slice(0, 3).map(pascal).join('').slice(0, 24);
      if (base) break;
    }
  }
  if (/^\p{Nd}/u.test(base)) base = '';
  let name = base ? `${base}${type}` : type;
  for (let i = 1; used.has(name) || (!base && i === 1 && false); i++) name = `${base ? base + type : type}${i + 1}`;
  if (!base && !used.has(name)) name = `${type}1`;
  for (let i = 2; used.has(name); i++) name = `${base ? base + type : type}${i}`;
  return name;
}

export const GENERATE_NAME: RefactorAction = {
  id: 'xaml.generateName',
  title: 'Generate x:Name',
  kind: 'refactor.rewrite',
  available(ctx) {
    const el = elementAtCaret(ctx);
    return !!el && !el.isPropertyElement && !NON_OBJECTS.has(el.name.local) && !el.attributes.some((a) => a.name.full === 'x:Name' || a.name.full === 'Name');
  },
  async plan(ctx, io): Promise<Plan | null> {
    const el = elementAtCaret(ctx);
    if (!el) return null;
    const used = new Set<string>();
    for (const e of ctx.doc.elements) for (const a of e.attributes) if (a.name.full === 'x:Name' || a.name.full === 'Name') used.add(a.value);
    const name = await io.ask({
      title: 'Generate x:Name', label: 'Name', initial: suggestName(ctx, el),
      validate: (v) => (!/^[\p{L}_][\p{L}\p{Nd}_]*$/u.test(v) ? 'Not a valid identifier' : used.has(v) ? 'Name already used in this file' : null),
    });
    if (!name) return null;
    const hasX = [...namespaceScope(el)].some(([p, u]) => p === 'x' && u === NS_X);
    const at = el.name.range.end;
    return { changes: [{ path: ctx.path, start: at, end: at, text: ` ${hasX ? 'x:Name' : 'Name'}="${name}"` }], message: `Named element ${name}` };
  },
};
