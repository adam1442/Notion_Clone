import type { XamlAttribute, XamlElement } from '../../parser/types';
import type { XamlSymbol } from '../../service/types';
import { resolveAttribute, resolveElement } from '../../service/resolve';
import type { ProjEnv } from '../core/project';
import { nameOf, xAttr } from '../xutil';

const LABEL_ATTRS = ['Header', 'Title', 'Content', 'Text', 'Source', 'Value', 'Property', 'TargetType', 'DataType'];
const CAP = 1500;

const short = (s: string): string => (s.length > 40 ? `${s.slice(0, 37)}…` : s);

function labelOf(el: XamlElement): string {
  const parts: string[] = [];
  const n = nameOf(el);
  if (n) parts.push(`#${n}`);
  const k = xAttr(el, 'Key')?.value;
  if (k) parts.push(`key ${k}`);
  for (const a of LABEL_ATTRS) {
    const v = el.attributes.find((x) => x.name.full === a)?.value;
    if (v) {
      parts.push(v.startsWith('{') ? `${a}=${short(v)}` : `“${short(v)}”`);
      break;
    }
  }
  return parts.join(' · ');
}

function sym(el: XamlElement, name: string, detail: string, kind: XamlSymbol['kind'], children: XamlSymbol[]): XamlSymbol {
  return { name, detail, kind, range: el.range, selectionRange: el.name.localRange, children };
}

/** Logical tree with `Type #name · “text”` labels, a `Resources` group with keys and a `Handlers` group. */
export function enrichSymbols(env: ProjEnv, base: XamlSymbol[]): XamlSymbol[] {
  const root = env.doc.root;
  if (!root) return base;
  let count = 0;
  const handlers: XamlSymbol[] = [];

  const collectHandlers = (el: XamlElement): void => {
    if (el.isPropertyElement) return;
    const info = resolveElement(env.cat, el);
    for (const a of el.attributes as XamlAttribute[]) {
      if (a.isNamespaceDecl || !a.value || a.value.startsWith('{')) continue;
      const ai = resolveAttribute(env.cat, info, a);
      if (ai.kind === 'event') handlers.push({ name: a.value, detail: `${el.name.local}.${a.name.local}`, kind: 'event', range: a.fullRange, selectionRange: a.valueRange, children: [] });
    }
  };

  const walk = (el: XamlElement): XamlSymbol[] => {
    const out: XamlSymbol[] = [];
    for (const c of el.children) {
      if (++count > CAP) break;
      if (c.isPropertyElement) {
        if (c.propName === 'Resources') {
          const entries = env.p.res.scanLive(env.path, env.doc).dicts.filter((d) => d.ownerStart === el.range.start).flatMap((d) => d.entries);
          if (entries.length) {
            out.push({
              name: 'Resources', detail: `${entries.length}`, kind: 'namespace', range: c.range, selectionRange: c.name.localRange,
              children: entries.map((e) => ({ name: e.implicit ? `{x:Type ${e.key}}` : e.key, detail: `${e.typeName}${e.preview ? ` ${e.preview}` : ''}`, kind: 'key' as const, range: { start: e.elStart, end: e.elEnd }, selectionRange: { start: e.keyStart, end: e.keyEnd }, children: [] })),
            });
          }
        } else out.push(...walk(c));
        continue;
      }
      collectHandlers(c);
      const label = labelOf(c);
      out.push(sym(c, c.name.local, label, resolveElement(env.cat, c).type?.kind === 'control' ? 'class' : 'object', walk(c)));
    }
    return out;
  };

  collectHandlers(root);
  const children = walk(root);
  if (handlers.length) children.push({ name: 'Handlers', detail: `${handlers.length}`, kind: 'function', range: root.range, selectionRange: root.name.localRange, children: handlers });
  const tree = sym(root, root.name.local, labelOf(root) || xAttr(root, 'Class')?.value || '', 'class', children);
  return count > CAP ? [tree, ...base.slice(0, 0)] : [tree];
}
