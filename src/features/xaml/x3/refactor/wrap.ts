import type { XamlElement } from '../../parser/types';
import type { Change, Plan, RefactorAction, RefCtx } from './types';
import { dedentLines, indentLines, indentOf, isAttachedAttr, lineStartOf, NON_OBJECTS, onlyBlankBefore, removeAttr, selectedSiblings } from './util';

const CONTAINERS = new Set(['Grid', 'StackPanel', 'Border', 'ScrollViewer', 'Viewbox', 'DockPanel', 'WrapPanel', 'Canvas', 'UniformGrid', 'Decorator']);
const WRAPPERS = ['Grid', 'StackPanel', 'Border', 'ScrollViewer', 'Viewbox'] as const;

function wrappable(ctx: RefCtx): XamlElement[] | null {
  const els = selectedSiblings(ctx);
  if (!els.length) return null;
  for (const e of els) if (e.isPropertyElement || NON_OBJECTS.has(e.name.local) || e === ctx.doc.root) return null;
  return els;
}

function wrapPlan(ctx: RefCtx, tag: string): Plan | null {
  const els = wrappable(ctx);
  if (!els) return null;
  const first = els[0];
  const last = els[els.length - 1];
  const warnings: string[] = [];
  const own = onlyBlankBefore(ctx.text, first.range.start);
  const baseIndent = own ? indentOf(ctx.text, first.range.start) : '';
  const from = own ? lineStartOf(ctx.text, first.range.start) : first.range.start;
  let body = ctx.text.slice(first.range.start, last.range.end);
  const changes: Change[] = [];
  let wrapperAttrs = '';
  const attached = els.length === 1 ? first.attributes.filter(isAttachedAttr) : [];
  if (attached.length) {
    // the wrapper takes the element's place in its Grid/DockPanel/Canvas: move Grid.Row etc. onto it
    wrapperAttrs = ' ' + attached.map((a) => a.fullRange && ctx.text.slice(a.fullRange.start, a.fullRange.end)).join(' ');
    const rel = (n: number): number => n - first.range.start;
    const sorted = [...attached].sort((a, b) => b.fullRange.start - a.fullRange.start);
    for (const a of sorted) {
      let s = a.fullRange.start;
      while (s > first.range.start && /[ \t\r\n]/.test(ctx.text[s - 1])) s--;
      body = body.slice(0, rel(s)) + body.slice(rel(a.fullRange.end));
    }
  } else if (els.some((e) => e.attributes.some(isAttachedAttr)) && first.parent && /^(?:Grid|DockPanel|Canvas)$/.test(first.parent.name.local)) {
    warnings.push('Some wrapped elements use attached properties of the old parent (Grid.Row, DockPanel.Dock …); they have no effect inside the new panel.');
  }
  const lead = own ? baseIndent : '';
  const inner = indentLines(`${baseIndent}${body}`.replace(/^[ \t]+/, baseIndent), ctx.unit, ctx.eol);
  const text = `${lead}<${tag}${wrapperAttrs}>${ctx.eol}${inner}${ctx.eol}${baseIndent}</${tag}>`;
  changes.push({ path: ctx.path, start: from, end: last.range.end, text });
  return { changes, warnings, message: `Wrapped with ${tag}` };
}

export const WRAP_ACTIONS: RefactorAction[] = WRAPPERS.map((tag) => ({
  id: `xaml.wrapWith${tag}`,
  title: `Wrap with ${tag}`,
  kind: 'refactor.rewrite',
  available: (ctx) => !!wrappable(ctx),
  plan: (ctx) => wrapPlan(ctx, tag),
}));

function unwrapTarget(ctx: RefCtx): { el: XamlElement; child: XamlElement } | null {
  let el: XamlElement | null = null;
  const n = ctx.doc.elements.filter((e) => e.range.start <= ctx.start && e.range.end >= ctx.end && !e.isPropertyElement && e !== ctx.doc.root);
  // innermost single-child container that contains the caret
  for (const e of n) {
    const kids = e.children.filter((c) => !c.isPropertyElement);
    if (kids.length === 1 && e.text.length === 0 && e.children.every((c) => !c.isPropertyElement) && CONTAINERS.has(e.name.local)) el = e;
  }
  if (!el) return null;
  return { el, child: el.children[0] };
}

export const UNWRAP_ACTION: RefactorAction = {
  id: 'xaml.unwrap',
  title: 'Unwrap (remove single-child container)',
  kind: 'refactor.inline',
  available: (ctx) => !!unwrapTarget(ctx),
  plan(ctx): Plan | null {
    const t = unwrapTarget(ctx);
    if (!t) return null;
    const { el, child } = t;
    const warnings: string[] = [];
    const own = onlyBlankBefore(ctx.text, el.range.start);
    const baseIndent = own ? indentOf(ctx.text, el.range.start) : '';
    let body = ctx.text.slice(child.range.start, child.range.end);
    const attached = el.attributes.filter(isAttachedAttr);
    const extra = el.attributes.filter((a) => !isAttachedAttr(a) && !a.isNamespaceDecl);
    if (extra.length) warnings.push(`Attributes of <${el.name.full}> were dropped: ${extra.map((a) => a.name.full).join(', ')}.`);
    const missing = attached.filter((a) => !child.attributes.some((c) => c.name.full === a.name.full));
    if (missing.length) {
      // keep Grid.Row / DockPanel.Dock … working: hand them to the child
      const insertAt = (child.attributes[child.attributes.length - 1]?.fullRange.end ?? child.name.range.end) - child.range.start;
      const add = missing.map((a) => ` ${ctx.text.slice(a.fullRange.start, a.fullRange.end)}`).join('');
      body = body.slice(0, insertAt) + add + body.slice(insertAt);
    }
    const dropped = attached.length - missing.length;
    if (dropped > 0) warnings.push('Attached properties of the removed container already existed on the child; the container\'s values were dropped.');
    const lines = own ? dedentLines(`${indentOf(ctx.text, child.range.start)}${body}`, ctx.unit, ctx.eol).replace(/^[ \t]*/, baseIndent) : body;
    const from = own ? lineStartOf(ctx.text, el.range.start) : el.range.start;
    return { changes: [{ path: ctx.path, start: from, end: el.range.end, text: lines }], warnings, message: `Unwrapped <${el.name.full}>` };
  },
};

export { removeAttr };
