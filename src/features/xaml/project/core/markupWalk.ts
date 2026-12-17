import type { MarkupExtension } from '../../parser/markup';
import type { XamlAttribute, XamlDocument, XamlElement } from '../../parser/types';
import { markupOf } from './dataContext';

export interface MarkupRef {
  el: XamlElement;
  attr: XamlAttribute;
  ext: MarkupExtension;
  /** The extension that holds `ext` as a value (undefined for the attribute root). */
  parent?: MarkupExtension;
  /** Name of the parameter of `parent` whose value is `ext`. */
  param?: string;
}

function visit(el: XamlElement, attr: XamlAttribute, ext: MarkupExtension, parent: MarkupExtension | undefined, param: string | undefined, cb: (r: MarkupRef) => void): void {
  cb({ el, attr, ext, parent, param });
  for (const p of ext.named) if (p.value?.nested) visit(el, attr, p.value.nested, ext, p.name, cb);
  for (const a of ext.positional) if (a.nested) visit(el, attr, a.nested, ext, undefined, cb);
}

/** Calls `cb` for every markup extension (nested ones included) in every attribute of the document. */
export function forEachMarkup(doc: XamlDocument, cb: (r: MarkupRef) => void): void {
  for (const el of doc.elements) {
    for (const attr of el.attributes) {
      if (attr.isNamespaceDecl || !attr.raw.startsWith('{')) continue;
      const ext = markupOf(attr);
      if (ext) visit(el, attr, ext, undefined, undefined, cb);
    }
  }
}
