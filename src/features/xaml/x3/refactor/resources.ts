import { namespaceScope } from '../../parser/queries';
import type { XamlElement } from '../../parser/types';
import type { Change, TargetDoc } from './types';
import { indentOf } from './util';

const SYS_URIS = ['clr-namespace:System;assembly=mscorlib', 'clr-namespace:System;assembly=System.Runtime', 'clr-namespace:System;assembly=System.Private.CoreLib', 'clr-namespace:System'];

/** Root element of a target document (dictionary roots hold entries directly). */
export const isDictionaryRoot = (el: XamlElement): boolean => el.name.local === 'ResourceDictionary' && !el.isPropertyElement;

/** Adds `xmlns:prefix="uri"` to the root when no prefix is bound to `uri` yet. Returns the prefix to use. */
export function ensureXmlns(t: TargetDoc, wanted: string, uri: string): { prefix: string; changes: Change[] } {
  const root = t.doc.root;
  if (!root) return { prefix: wanted, changes: [] };
  const scope = namespaceScope(root);
  const alts = uri === SYS_URIS[0] ? SYS_URIS : [uri];
  for (const [p, u] of scope) if (p && alts.includes(u)) return { prefix: p, changes: [] };
  let prefix = wanted;
  for (let i = 2; scope.has(prefix); i++) prefix = `${wanted}${i}`;
  const decls = root.attributes.filter((a) => a.isNamespaceDecl);
  const last = decls[decls.length - 1] ?? root.attributes[root.attributes.length - 1];
  let sep = ' ';
  if (last) {
    const idx = root.attributes.indexOf(last);
    const next = root.attributes[idx + 1];
    const prev = root.attributes[idx - 1];
    if (next) sep = t.text.slice(last.fullRange.end, next.fullRange.start);
    else if (prev) sep = t.text.slice(prev.fullRange.end, last.fullRange.start);
  }
  const at = last ? last.fullRange.end : root.name.range.end;
  return { prefix, changes: [{ path: t.path, start: at, end: at, text: `${sep}xmlns:${prefix}="${uri}"` }] };
}

export const SYS_URI = SYS_URIS[0];

/** All `x:Key` values used anywhere in a document (cheap duplicate guard). */
export function usedKeys(doc: TargetDoc['doc']): Set<string> {
  const keys = new Set<string>();
  for (const el of doc.elements) for (const a of el.attributes) if (a.name.full === 'x:Key') keys.add(a.value);
  return keys;
}

function entryText(lines: string[], indent: string, eol: string): string {
  return lines.map((l) => indent + l).join(eol);
}

/** Appends entries (unindented `lines`) as the last children of `container`, expanding a self-closed container. */
export function appendInto(t: TargetDoc, container: XamlElement, lines: string[], eol: string, unit: string): Change[] {
  const text = t.text;
  const p = t.path;
  const cIndent = indentOf(text, container.range.start);
  const inner = entryText(lines, cIndent + unit, eol);
  if (container.selfClosing) {
    const open = text.slice(container.startTag.start, container.startTag.end).replace(/\s*\/>$/, '>');
    return [{ path: p, start: container.startTag.start, end: container.startTag.end, text: `${open}${eol}${inner}${eol}${cIndent}</${container.name.full}>` }];
  }
  const end = container.endTag?.start ?? container.range.end;
  const ls = text.lastIndexOf('\n', end - 1) + 1;
  if (/^[ \t]*$/.test(text.slice(ls, end))) return [{ path: p, start: ls, end: ls, text: `${inner}${eol}` }];
  return [{ path: p, start: end, end, text: `${eol}${inner}${eol}${cIndent}` }];
}

/**
 * Adds a resource (`lines` = its XAML, unindented) to the Resources of `owner` — an existing `Owner.Resources` (also when it wraps
 * a ResourceDictionary), a dictionary root, or a newly created `Owner.Resources` property element.
 */
export function insertResource(t: TargetDoc, owner: XamlElement, lines: string[], eol: string, unit: string): Change[] {
  const text = t.text;
  const p = t.path;
  const ownerIndent = indentOf(text, owner.range.start);
  let container: XamlElement | null = null;
  if (isDictionaryRoot(owner)) container = owner;
  else {
    const prop = owner.children.find((c) => c.isPropertyElement && c.propName === 'Resources');
    if (prop) container = prop.children.find((c) => isDictionaryRoot(c)) ?? prop;
  }
  if (container) return appendInto(t, container, lines, eol, unit);
  const propName = `${owner.name.full}.Resources`;
  const block = [`${ownerIndent}${unit}<${propName}>`, entryText(lines, ownerIndent + unit + unit, eol), `${ownerIndent}${unit}</${propName}>`].join(eol);
  if (owner.selfClosing) {
    const open = text.slice(owner.startTag.start, owner.startTag.end).replace(/\s*\/>$/, '>');
    return [{ path: p, start: owner.startTag.start, end: owner.startTag.end, text: `${open}${eol}${block}${eol}${ownerIndent}</${owner.name.full}>` }];
  }
  const at = owner.startTag.end;
  return [{ path: p, start: at, end: at, text: `${eol}${block}` }];
}
