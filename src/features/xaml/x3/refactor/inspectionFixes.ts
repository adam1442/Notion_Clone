/** W5: Alt+Enter fixes and intentions that go with the inspections (inspections/inspections.ts) plus a few Rider-style binding/command intentions. */
import { dataContextAt } from '../../project/core/dataContext';
import type { XamlAttribute, XamlElement } from '../../parser/types';
import { findInspections, type Finding, type InspectionId } from '../../inspections/inspections';
import { unusedResourcesIn, type UnusedResource } from '../../inspections/unusedResources';
import { commandLines, vmInsertChange } from './bindingFix';
import type { Change, Plan, RefactorAction, RefCtx } from './types';
import { attrAtCaret, lineStartOf, removeAttr } from './util';
import { UNWRAP_ACTION } from './wrap';

function finding(ctx: RefCtx, id: InspectionId, kind?: string): Finding | undefined {
  const sel = new Set<InspectionId>([id]);
  if (id === 'redundantAttribute') sel.add('redundantAttribute');
  return findInspections({ cat: ctx.env?.cat }, ctx.doc, sel).find((f) => f.id === id && (!kind || f.kind === kind) && ctx.start >= f.hit.start && ctx.end <= f.hit.end);
}

/** Removes a whole element; takes its line(s) along when nothing else is on them. */
export function deleteElement(ctx: RefCtx, el: XamlElement): Change {
  const { text } = ctx;
  let s = el.range.start;
  let e = el.range.end;
  const ls = lineStartOf(text, s);
  const nl = text.indexOf('\n', e);
  const lineEnd = nl < 0 ? text.length : nl + 1;
  if (/^[ \t]*$/.test(text.slice(ls, s)) && /^[ \t]*\r?\n?$/.test(text.slice(e, lineEnd))) {
    s = ls;
    e = lineEnd;
  }
  return { path: ctx.path, start: s, end: e, text: '' };
}

const act = (id: string, title: string, kind: RefactorAction['kind'], available: RefactorAction['available'], plan: RefactorAction['plan']): RefactorAction => ({ id, title, kind, available, plan });

export const FIX_REDUNDANT_ATTR = act('xaml.fix.removeRedundantAttribute', 'Remove redundant attribute', 'quickfix', (c) => !!finding(c, 'redundantAttribute'), (c): Plan | null => {
  const f = finding(c, 'redundantAttribute');
  return f?.attr ? { changes: [removeAttr(c.text, f.attr, c.path)], message: `Removed ${f.attr.name.full}` } : null;
});

export const FIX_THICKNESS = act('xaml.fix.simplifyThickness', 'Simplify Thickness', 'quickfix', (c) => !!finding(c, 'simplifyThickness'), (c): Plan | null => {
  const f = finding(c, 'simplifyThickness');
  return f?.attr ? { changes: [{ path: c.path, start: f.attr.valueRange.start, end: f.attr.valueRange.end, text: f.kind! }] } : null;
});

export const FIX_REDUNDANT_CONTAINER = act('xaml.fix.removeRedundantContainer', 'Remove redundant container', 'quickfix', (c) => !!finding(c, 'redundantContainer'), (c, io) => {
  const f = finding(c, 'redundantContainer');
  if (!f) return null;
  const at = f.el.name.range.start;
  return UNWRAP_ACTION.plan({ ...c, start: at, end: at }, io);
});

export const FIX_VIRT_ATTR = act('xaml.fix.restoreVirtualization', 'Remove attribute (re-enable virtualization)', 'quickfix', (c) => !!finding(c, 'virtualization', 'attribute'), (c): Plan | null => {
  const f = finding(c, 'virtualization', 'attribute');
  return f?.attr ? { changes: [removeAttr(c.text, f.attr, c.path)], message: `Removed ${f.attr.name.full}` } : null;
});

export const FIX_VIRT_UNWRAP = act('xaml.fix.removeWrappingScrollViewer', 'Remove wrapping ScrollViewer', 'quickfix',
  (c) => { const f = finding(c, 'virtualization', 'scrollviewer'); return !!f && f.other!.children.length === 1; },
  (c, io) => {
    const f = finding(c, 'virtualization', 'scrollviewer');
    if (!f?.other || f.other.children.length !== 1) return null;
    const at = f.other.name.range.start;
    return UNWRAP_ACTION.plan({ ...c, start: at, end: at }, io);
  });

export const FIX_VIRT_PANEL = act('xaml.fix.useVirtualizingStackPanel', 'Use VirtualizingStackPanel', 'quickfix', (c) => { const f = finding(c, 'virtualization', 'itemspanel'); return !!f && f.el.name.local === 'StackPanel'; }, (c): Plan | null => {
  const f = finding(c, 'virtualization', 'itemspanel');
  if (!f) return null;
  const ch: Change[] = [{ path: c.path, start: f.el.name.localRange.start, end: f.el.name.localRange.end, text: 'VirtualizingStackPanel' }];
  if (f.el.endTagName) ch.push({ path: c.path, start: f.el.endTagName.localRange.start, end: f.el.endTagName.localRange.end, text: 'VirtualizingStackPanel' });
  return { changes: ch };
});

function nameClash(c: RefCtx): XamlAttribute | null {
  const el = attrAtCaret(c)?.element;
  if (!el) return null;
  const plain = el.attributes.find((a) => !a.name.prefix && a.name.local === 'Name');
  const x = el.attributes.find((a) => a.name.prefix === 'x' && a.name.local === 'Name');
  const hit = attrAtCaret(c);
  return plain && x && hit === plain ? plain : null;
}
export const FIX_NAME_DUP = act('xaml.fix.removeDuplicateName', "Remove 'Name' (keep x:Name)", 'quickfix', (c) => !!nameClash(c), (c): Plan | null => {
  const a = nameClash(c);
  return a ? { changes: [removeAttr(c.text, a, c.path)] } : null;
});

export const FIX_DUP_SETTER = act('xaml.fix.removeDuplicateSetter', 'Remove overridden Setter', 'quickfix', (c) => !!finding(c, 'duplicateSetter'), (c): Plan | null => {
  const f = finding(c, 'duplicateSetter');
  return f ? { changes: [deleteElement(c, f.el)] } : null;
});

export const FIX_EMPTY_TEXT = act('xaml.fix.removeEmptyText', 'Remove empty element', 'quickfix', (c) => !!finding(c, 'emptyText'), (c): Plan | null => {
  const f = finding(c, 'emptyText');
  return f ? { changes: [deleteElement(c, f.el)] } : null;
});

function emptyPair(c: RefCtx): XamlElement | null {
  const f = findInspections({ cat: c.env?.cat }, c.doc, new Set<InspectionId>(['expandedEmpty'])).find((x) => c.start >= x.el.startTag.start && c.end <= x.el.startTag.end);
  return f?.el ?? null;
}
export const COLLAPSE_EMPTY = act('xaml.collapseEmptyElement', 'Convert to self-closing element', 'refactor.rewrite', (c) => !!emptyPair(c), (c): Plan | null => {
  const el = emptyPair(c);
  if (!el) return null;
  const open = c.text.slice(el.startTag.start, el.startTag.end - 1).replace(/\s+$/, '');
  return { changes: [{ path: c.path, start: el.range.start, end: el.range.end, text: `${open} />` }] };
});

function selfClosing(c: RefCtx): XamlElement | null {
  const n = c.doc.elements.find((e) => e.selfClosing && !e.unclosed && c.start >= e.startTag.start && c.end < e.startTag.end && !e.startTagUnterminated);
  return n ?? null;
}
export const EXPAND_SELF_CLOSING = act('xaml.expandSelfClosingElement', 'Convert to start and end tags', 'refactor.rewrite', (c) => !!selfClosing(c), (c): Plan | null => {
  const el = selfClosing(c);
  if (!el) return null;
  const open = c.text.slice(el.startTag.start, el.startTag.end).replace(/\s*\/>$/, '>');
  return { changes: [{ path: c.path, start: el.startTag.start, end: el.startTag.end, text: `${open}</${el.name.full}>` }] };
});

// ---- binding intentions (never errors, only offers)
function bindingAttr(c: RefCtx): { a: XamlAttribute; inner: string } | null {
  const a = attrAtCaret(c);
  if (!a || a.isNamespaceDecl || a.name.local.includes('.') && !/^(?:ToolTipService|Validation)\./.test(a.name.full)) return null;
  const v = a.raw.trim();
  const m = /^\{\s*Binding\b([\s\S]*)\}$/.exec(v);
  if (!m || /^\s*\w+\s*=\s*\{/.test(m[1]) && false) return null;
  return { a, inner: m[1].trim() };
}
function addParam(c: RefCtx, name: string, value: string): Plan | null {
  const b = bindingAttr(c);
  if (!b || new RegExp(`(?:^|[,\\s])${name}\\s*=`).test(b.inner)) return null;
  const text = b.inner ? `{Binding ${b.inner}, ${name}=${value}}` : `{Binding ${name}=${value}}`;
  return { changes: [{ path: c.path, start: b.a.valueRange.start, end: b.a.valueRange.end, text }] };
}
const hasParam = (c: RefCtx, name: string): boolean => { const b = bindingAttr(c); return !!b && !new RegExp(`(?:^|[,\\s])${name}\\s*=`).test(b.inner); };
export const BINDING_TWOWAY = act('xaml.binding.setTwoWay', 'Set Mode=TwoWay', 'refactor.rewrite', (c) => hasParam(c, 'Mode'), (c) => addParam(c, 'Mode', 'TwoWay'));
export const BINDING_STRINGFORMAT = act('xaml.binding.addStringFormat', 'Add StringFormat', 'refactor.rewrite', (c) => hasParam(c, 'StringFormat'), (c) => addParam(c, 'StringFormat', '{}{0}'));
export const BINDING_FALLBACK = act('xaml.binding.addFallbackValue', 'Add FallbackValue', 'refactor.rewrite', (c) => hasParam(c, 'FallbackValue'), (c) => addParam(c, 'FallbackValue', "''"));
export const BINDING_TARGETNULL = act('xaml.binding.addTargetNullValue', 'Add TargetNullValue', 'refactor.rewrite', (c) => hasParam(c, 'TargetNullValue'), (c) => addParam(c, 'TargetNullValue', "''"));

// ---- Click handler → Command binding
const CLICKABLE = /^(?:Button|ToggleButton|RepeatButton|CheckBox|RadioButton|MenuItem|Hyperlink|GridViewColumnHeader)$/;
export function commandNameFor(handler: string): string {
  const core = handler.replace(/^On(?=[A-Z])/, '').replace(/_?(?:Click|Clicked|Handler|Executed)$/, '').replace(/^[a-z]/, (m) => m.toUpperCase()).replace(/_+(.)/g, (_, ch: string) => ch.toUpperCase());
  return `${core || 'Execute'}Command`;
}
function clickAttr(c: RefCtx): XamlAttribute | null {
  const a = attrAtCaret(c);
  if (!a || a.name.local !== 'Click' || a.name.prefix || !a.terminated || !/^[\p{L}_][\p{L}\p{Nd}_]*$/u.test(a.value.trim())) return null;
  const el = a.element;
  if (!CLICKABLE.test(el.name.local) || el.attributes.some((x) => x.name.local === 'Command' && !x.name.prefix)) return null;
  return a;
}
export const CLICK_TO_COMMAND = act('xaml.convertClickToCommand', 'Convert Click handler to Command binding', 'refactor.rewrite', (c) => !!clickAttr(c), async (c): Promise<Plan | null> => {
  const a = clickAttr(c);
  if (!a) return null;
  const name = commandNameFor(a.value.trim());
  const changes: Change[] = [{ path: c.path, start: a.fullRange.start, end: a.fullRange.end, text: `Command="{Binding ${name}}"` }];
  const warnings = [`The handler '${a.value.trim()}' in code-behind is no longer referenced; remove it when done.`];
  const env = c.env;
  const dc = env ? dataContextAt(env, a.element) : undefined;
  const info = dc?.bt?.kind === 'cs' ? dc.bt.ty.info : undefined;
  if (info && env && !env.p.q.findMember(info, name)) {
    const gen = commandLines(info, name, c.unit.includes('\t') ? '\t' : '    ');
    const ch = await vmInsertChange(c, info, gen.lines);
    if (ch) changes.push(ch);
    else warnings.push(`Could not locate the ViewModel source; create '${name}' manually.`);
    if (gen.note) warnings.push(gen.note);
  } else if (!info) warnings.push(`No ViewModel was detected for this element (set d:DataContext); create '${name}' manually.`);
  return { changes, warnings, message: `Click → ${name}` };
});

// ---- unused resource (project-wide)
function unusedAt(c: RefCtx): UnusedResource | undefined {
  const env = c.env;
  if (!env || !c.project?.ready) return undefined;
  const probe = { ...env, settings: { ...env.settings, unusedResources: 'hint' as const } };
  return unusedResourcesIn(probe).find((u) => c.start >= u.entry.elStart && c.end <= u.entry.elEnd && (c.doc.elements.find((e) => e.range.start === u.entry.elStart && c.start <= e.startTag.end) !== undefined));
}
export const SAFE_DELETE_RESOURCE = act('xaml.fix.deleteUnusedResource', 'Safe delete unused resource', 'quickfix', (c) => !!unusedAt(c), (c): Plan | null => {
  const u = unusedAt(c);
  const el = u && c.doc.elements.find((e) => e.range.start === u.entry.elStart);
  return el ? { changes: [deleteElement(c, el)], message: `Deleted resource '${u!.key}'` } : null;
});

export const INSPECTION_ACTIONS: RefactorAction[] = [
  FIX_REDUNDANT_ATTR, FIX_THICKNESS, FIX_REDUNDANT_CONTAINER, FIX_VIRT_ATTR, FIX_VIRT_UNWRAP, FIX_VIRT_PANEL, FIX_NAME_DUP, FIX_DUP_SETTER, FIX_EMPTY_TEXT,
  SAFE_DELETE_RESOURCE, COLLAPSE_EMPTY, EXPAND_SELF_CLOSING, BINDING_TWOWAY, BINDING_STRINGFORMAT, BINDING_FALLBACK, BINDING_TARGETNULL, CLICK_TO_COMMAND,
];
