import { namespaceScope } from '../../parser/queries';
import type { XamlDocument } from '../../parser/types';
import { xAttr } from '../xutil';

/** Root element of a XAML file that declares `x:Class`: WPF's generated `.g.cs` derives the class from it. */
export interface ClassRoot {
  /** Local element name (`UserControl`, `CardBase`). */
  name: string;
  /** xmlns URI of the element's prefix. */
  uri: string;
}

export function classRootOf(doc: XamlDocument): { cls: string; root: ClassRoot } | undefined {
  const el = doc.root;
  const cls = el ? xAttr(el, 'Class')?.value.trim() : undefined;
  if (!el || !cls) return undefined;
  const uri = namespaceScope(el).get(el.name.prefix);
  return uri && el.name.local ? { cls, root: { name: el.name.local, uri } } : undefined;
}
