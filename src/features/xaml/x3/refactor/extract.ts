import { namespaceScope } from '../../parser/queries';
import type { XamlAttribute, XamlElement } from '../../parser/types';
import { isBrushProp, parseWpfColor } from '../colors/model';
import { ensureXmlns, insertResource, SYS_URI, usedKeys } from './resources';
import type { Change, Plan, PickItem, RefactorAction, RefCtx, RefIO, TargetDoc } from './types';
import { attrAtCaret, elementAtCaret, NON_OBJECTS, removeAttr } from './util';

interface Kind {
  suffix: string;
  sys?: boolean;
  xml(key: string, value: string, sysPrefix: string): string[];
}

const NUM = /^-?\d+(?:\.\d+)?$/;
const THICK = /^-?\d+(?:\.\d+)?(?:[ ,]\s*-?\d+(?:\.\d+)?){0,3}$/;
const DOUBLE_PROPS = new Set(['Width', 'Height', 'MinWidth', 'MaxWidth', 'MinHeight', 'MaxHeight', 'FontSize', 'Opacity', 'StrokeThickness']);
const STRING_PROPS = new Set(['Content', 'Text', 'Header', 'Title', 'ToolTip']);

const lastPart = (n: string): string => n.slice(n.lastIndexOf('.') + 1);

/** Property that an attribute sets (for `Setter Value` it is the `Property` of the setter). */
export function propertyOf(a: XamlAttribute): string | null {
  if (a.element.name.local === 'Setter' && a.name.local === 'Value') {
    const p = a.element.attributes.find((x) => x.name.local === 'Property');
    return p ? lastPart(p.value.trim()) : null;
  }
  if (a.name.prefix || a.isNamespaceDecl) return null;
  return lastPart(a.name.local);
}

export function classify(prop: string, raw: string): Kind | null {
  const v = raw.trim();
  if (!v || v.startsWith('{')) return null;
  if (prop === 'Color' && parseWpfColor(v)) return { suffix: 'Color', xml: (k, val) => [`<Color x:Key="${k}">${val}</Color>`] };
  if (isBrushProp(prop) && !/Color$/.test(prop) && parseWpfColor(v)) return { suffix: 'Brush', xml: (k, val) => [`<SolidColorBrush x:Key="${k}" Color="${val}" />`] };
  if (/^(?:Margin|Padding|BorderThickness)$/.test(prop) && THICK.test(v)) return { suffix: 'Thickness', xml: (k, val) => [`<Thickness x:Key="${k}">${val}</Thickness>`] };
  if (prop === 'CornerRadius' && THICK.test(v)) return { suffix: 'CornerRadius', xml: (k, val) => [`<CornerRadius x:Key="${k}">${val}</CornerRadius>`] };
  if (DOUBLE_PROPS.has(prop) && NUM.test(v)) return { suffix: '', sys: true, xml: (k, val, p) => [`<${p}:Double x:Key="${k}">${val}</${p}:Double>`] };
  if (prop === 'FontFamily') return { suffix: 'FontFamily', xml: (k, val) => [`<FontFamily x:Key="${k}">${val}</FontFamily>`] };
  if (STRING_PROPS.has(prop)) return { suffix: 'Text', sys: true, xml: (k, val, p) => [`<${p}:String x:Key="${k}">${val}</${p}:String>`] };
  return null;
}

function target(ctx: RefCtx): { a: XamlAttribute; prop: string; kind: Kind } | null {
  const a = attrAtCaret(ctx);
  if (!a || !a.terminated) return null;
  const prop = propertyOf(a);
  if (!prop) return null;
  const kind = classify(prop, a.value);
  return kind ? { a, prop, kind } : null;
}

const cap = (s: string): string => s.replace(/[^\p{L}\p{Nd}]+/gu, '').replace(/^./u, (c) => c.toUpperCase());

function suggestKey(prop: string, value: string, kind: Kind): string {
  const v = value.trim();
  if (kind.suffix === 'Brush' || kind.suffix === 'Color') {
    const p = parseWpfColor(v);
    if (p?.form === 'named') return `${p.name}${kind.suffix}`;
    return `${prop === 'Color' ? 'Accent' : cap(prop)}${kind.suffix}`;
  }
  if (kind.suffix === '') return `Default${cap(prop)}`;
  return `${cap(prop)}${kind.suffix === 'Text' ? 'Text' : ''}${kind.suffix === 'Text' ? '' : kind.suffix === cap(prop) ? '' : kind.suffix}` || `${cap(prop)}Resource`;
}

export interface Dest {
  path: string;
  /** Owner element offset (root or element) inside that file; -1 = the document root. */
  owner: 'root' | number;
}

/** The nearest element that can sensibly own Resources. */
function ownerElement(el: XamlElement): XamlElement | null {
  for (let e: XamlElement | null = el; e; e = e.parent) if (!e.isPropertyElement && !NON_OBJECTS.has(e.name.local)) return e;
  return null;
}

async function destinations(ctx: RefCtx, el: XamlElement): Promise<PickItem<Dest>[]> {
  const items: PickItem<Dest>[] = [];
  const own = ownerElement(el);
  const root = ctx.doc.root;
  if (own && own !== root) items.push({ label: `This element — <${own.name.full}>.Resources`, value: { path: ctx.path, owner: own.range.start } });
  if (root) items.push({ label: `This file — <${root.name.full}>${root.name.local === 'ResourceDictionary' ? '' : '.Resources'}`, detail: ctx.path.split(/[\\/]/).pop(), value: { path: ctx.path, owner: 'root' } });
  const app = ctx.project?.res.appFile();
  if (app && app.path !== ctx.path) items.push({ label: 'Application — App.xaml', detail: app.path.split(/[\\/]/).pop(), value: { path: app.path, owner: 'root' } });
  if (ctx.project) {
    for (const f of ctx.project.res.allFiles()) {
      if (f.isDictionary && f.path !== ctx.path) items.push({ label: `Dictionary — ${f.path.split(/[\\/]/).pop()}`, detail: f.path, value: { path: f.path, owner: 'root' } });
    }
  }
  return items;
}

async function loadDest(ctx: RefCtx, d: Dest): Promise<{ t: TargetDoc; owner: XamlElement } | null> {
  const t: TargetDoc | undefined = d.path === ctx.path ? { path: ctx.path, text: ctx.text, doc: ctx.doc } : await ctx.loadTarget?.(d.path);
  if (!t) return null;
  const owner = d.owner === 'root' ? t.doc.root : t.doc.elements.find((e) => e.range.start === d.owner);
  return owner ? { t, owner } : null;
}

async function chooseDest(ctx: RefCtx, io: RefIO, el: XamlElement): Promise<Dest | null> {
  const items = await destinations(ctx, el);
  const pref = ctx.settings.extractDestination;
  if (pref !== 'ask') {
    const hit = items.find((i) => (pref === 'element' ? typeof i.value.owner === 'number' : pref === 'app' ? i.label.startsWith('Application') : i.label.startsWith('This file')));
    if (hit) return hit.value;
  }
  return io.pick('Move resource to…', items);
}

const keyCheck = (used: Set<string>) => (v: string): string | null => (!/^[^\s"'{}<>&]+$/.test(v) ? 'Invalid key' : used.has(v) ? 'Key already exists in that dictionary' : null);

function uniqueKey(base: string, used: Set<string>): string {
  let k = base;
  for (let i = 2; used.has(k); i++) k = `${base}${i}`;
  return k;
}

async function refKind(ctx: RefCtx, io: RefIO): Promise<'StaticResource' | 'DynamicResource' | null> {
  if (ctx.settings.resourceReference === 'static') return 'StaticResource';
  if (ctx.settings.resourceReference === 'dynamic') return 'DynamicResource';
  return io.pick<'StaticResource' | 'DynamicResource'>('Reference the resource with…', [{ label: 'StaticResource', value: 'StaticResource' }, { label: 'DynamicResource', value: 'DynamicResource' }]);
}

export const EXTRACT_RESOURCE: RefactorAction = {
  id: 'xaml.extractResource',
  title: 'Extract to resource…',
  kind: 'refactor.extract',
  available: (ctx) => !!target(ctx),
  async plan(ctx, io): Promise<Plan | null> {
    const t = target(ctx);
    if (!t) return null;
    const dest = await chooseDest(ctx, io, t.a.element);
    if (!dest) return null;
    const loaded = await loadDest(ctx, dest);
    if (!loaded) return null;
    const used = usedKeys(loaded.t.doc);
    const key = await io.ask({ title: 'Extract to resource', label: 'Resource key', initial: uniqueKey(suggestKey(t.prop, t.a.value, t.kind), used), validate: keyCheck(used) });
    if (!key) return null;
    const ref = await refKind(ctx, io);
    if (!ref) return null;
    const changes: Change[] = [];
    let sys = 'sys';
    if (t.kind.sys) {
      const x = ensureXmlns(loaded.t, 'sys', SYS_URI);
      sys = x.prefix;
      changes.push(...x.changes);
    }
    changes.push(...insertResource(loaded.t, loaded.owner, t.kind.xml(key, t.a.raw.trim(), sys), ctx.eol, ctx.unit));
    changes.push({ path: ctx.path, start: t.a.valueRange.start, end: t.a.valueRange.end, text: `{${ref} ${key}}` });
    return { changes, message: `Extracted resource ${key}` };
  },
};

function styleTarget(ctx: RefCtx): { el: XamlElement; attrs: XamlAttribute[] } | null {
  const el = elementAtCaret(ctx);
  if (!el || el.isPropertyElement || NON_OBJECTS.has(el.name.local)) return null;
  if (el.attributes.some((a) => a.name.full === 'Style')) return null;
  const allowed = new Set(ctx.settings.styleProperties);
  const attrs = el.attributes.filter((a) => !a.name.prefix && !a.isNamespaceDecl && allowed.has(a.name.local) && a.terminated && !/^\{(?:Binding|RelativeSource|TemplateBinding)\b/.test(a.value.trim()));
  return attrs.length ? { el, attrs } : null;
}

export const EXTRACT_STYLE: RefactorAction = {
  id: 'xaml.extractStyle',
  title: 'Extract style from element…',
  kind: 'refactor.extract',
  available: (ctx) => !!styleTarget(ctx),
  async plan(ctx, io): Promise<Plan | null> {
    const t = styleTarget(ctx);
    if (!t) return null;
    const dest = await chooseDest(ctx, io, t.el);
    if (!dest) return null;
    const loaded = await loadDest(ctx, dest);
    if (!loaded) return null;
    const used = usedKeys(loaded.t.doc);
    const key = await io.ask({ title: 'Extract style', label: 'Style key', initial: uniqueKey(`${t.el.name.local}Style`, used), validate: keyCheck(used) });
    if (!key) return null;
    const u = ctx.unit;
    const lines = [
      `<Style x:Key="${key}" TargetType="${t.el.name.full}">`,
      ...t.attrs.map((a) => `${u}<Setter Property="${a.name.local}" Value="${a.raw}" />`),
      '</Style>',
    ];
    const changes: Change[] = [...insertResource(loaded.t, loaded.owner, lines, ctx.eol, ctx.unit)];
    t.attrs.forEach((a, i) => {
      if (i === 0) changes.push({ path: ctx.path, start: a.fullRange.start, end: a.fullRange.end, text: `Style="{StaticResource ${key}}"` });
      else changes.push(removeAttr(ctx.text, a, ctx.path));
    });
    return { changes, message: `Extracted style ${key}` };
  },
};

export { namespaceScope };
