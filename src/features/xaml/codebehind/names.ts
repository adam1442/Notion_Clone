import type { Range, XamlDocument, XamlElement } from '../parser/types';
import { findAttribute } from '../parser/queries';
import { nameAttr, xAttr } from '../project/xutil';
import { MAX_NAMES, type FieldModifier, type NameExtraction, type ResolvedElementType, type XamlNameInfo } from './types';

/**
 * Elements that open their own name scope (or are instantiated later, per item): names inside them are NOT fields of the
 * code-behind class. `Style`/templates/`ItemsPanelTemplate` etc.; a property element such as `Button.ContentTemplate` is not
 * a scope itself, its `DataTemplate` child is.
 */
export const TEMPLATE_SCOPES: ReadonlySet<string> = new Set([
  'DataTemplate', 'ControlTemplate', 'HierarchicalDataTemplate', 'ItemsPanelTemplate', 'FrameworkTemplate', 'Style', 'ItemContainerTemplate',
  'DataTemplateSelector', 'TableTemplate', 'FlowDocumentTemplate',
]);

const IDENT = /^[\p{L}_][\p{L}\p{Nd}_\u200c]*$/u;
export const isIdentifier = (s: string): boolean => IDENT.test(s);

export const isTemplateScope = (el: XamlElement): boolean => !el.isPropertyElement && (TEMPLATE_SCOPES.has(el.name.local) || /Template$/.test(el.name.local));

const MODIFIERS: Record<string, FieldModifier> = {
  public: 'public', internal: 'internal', private: 'private', protected: 'protected', 'protected internal': 'protected internal', protectedinternal: 'protected internal', 'private protected': 'private protected', privateprotected: 'private protected',
};

export function modifierOf(el: XamlElement): FieldModifier {
  const v = xAttr(el, 'FieldModifier')?.value.trim().toLowerCase();
  return (v && MODIFIERS[v]) || 'internal';
}

function lineStarts(text: string): number[] {
  const starts = [0];
  for (let i = text.indexOf('\n'); i >= 0; i = text.indexOf('\n', i + 1)) starts.push(i + 1);
  return starts;
}

function lineAt(starts: number[], offset: number): number {
  let lo = 0;
  let hi = starts.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (starts[mid] <= offset) lo = mid;
    else hi = mid - 1;
  }
  return lo + 1;
}

const preview = (text: string, r: Range): string => {
  const t = text.slice(r.start, r.end).replace(/\s+/g, ' ').trim();
  return t.length > 240 ? `${t.slice(0, 237)}…` : t;
};

export interface ExtractOptions {
  /** Resolves the element's CLR type (catalog / project / unknown). */
  resolve(el: XamlElement): ResolvedElementType;
  /** Event attribute names of an element (to fingerprint handlers); optional. */
  eventNames?(el: XamlElement): ReadonlySet<string> | undefined;
  max?: number;
}

/**
 * Root-scope names of a XAML document — exactly the fields `MarkupCompilePass1` emits into `*.g.i.cs`. Walks the tree once,
 * never descends into templates/styles, honours `x:Name` and `Name`, ignores markup-extension values and invalid identifiers.
 */
export function extractNames(doc: XamlDocument, xamlPath: string, o: ExtractOptions): NameExtraction {
  const root = doc.root;
  const className = root ? xAttr(root, 'Class')?.value.trim() || undefined : undefined;
  const out: NameExtraction = { className, names: [], handlers: [], truncated: false };
  if (!root) return out;
  const max = o.max ?? MAX_NAMES;
  const starts = lineStarts(doc.text);
  const seen = new Set<string>();
  const visit = (el: XamlElement, inScope: boolean): void => {
    if (o.eventNames) {
      const ev = o.eventNames(el);
      if (ev) for (const a of el.attributes) if (!a.isNamespaceDecl && ev.has(a.name.local) && a.value) out.handlers.push(`${el.name.local}.${a.name.local}=${a.value}`);
    }
    const scope = inScope && !isTemplateScope(el);
    if (scope && !el.isPropertyElement) {
      const attr = nameAttr(el);
      const value = attr?.value.trim();
      if (attr && value && !value.startsWith('{') && isIdentifier(value) && !seen.has(value)) {
        if (out.names.length >= max) out.truncated = true;
        else {
          seen.add(value);
          const t = o.resolve(el);
          const info: XamlNameInfo = {
            ...t, name: value, source: xAttr(el, 'Name') === attr ? 'x:Name' : 'Name', modifier: modifierOf(el), xamlPath, line: lineAt(starts, el.startTag.start),
            nameRange: attr.valueRange, elementRange: el.range, tagPreview: preview(doc.text, el.startTag),
          };
          out.names.push(info);
        }
      }
    }
    for (const c of el.children) visit(c, scope);
  };
  visit(root, true);
  return out;
}

/** Stable fingerprint of everything that changes the generated code: class, names (name+type+modifier) and event handlers. */
export function signatureOf(ex: NameExtraction): string {
  const names = ex.names.map((n) => `${n.name}:${n.typeName}:${n.modifier}`).sort();
  const text = `${ex.className ?? ''}|${names.join(',')}|${[...ex.handlers].sort().join(',')}`;
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return `${text.length}:${(h >>> 0).toString(36)}`;
}

export { findAttribute };
