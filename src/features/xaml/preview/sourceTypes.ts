/**
 * The `sourceTypes` map of a render request: which project UserControls / custom controls the host may expand from source
 * when it cannot load their assembly (docs/XAML_PREVIEW_PROTOCOL.md §4a). Pure: works on the project index only.
 */
import { isUnder } from '@/platform/path';
import type { TypeInfo } from '../project/csindex/types';
import type { WpfProject } from '../project/core/project';
import { fkey } from '../project/resources/resourceIndex';
import type { SourceTypeInfo } from './protocol';

export const MAX_SOURCE_TYPES = 2000;

/** Framework base classes a source-only custom control can be shown as. */
const CONTROL_BASES = new Set([
  'Control', 'ContentControl', 'HeaderedContentControl', 'ItemsControl', 'HeaderedItemsControl', 'Selector', 'ListBox', 'ListView', 'ComboBox', 'TabControl', 'TreeView',
  'Button', 'ButtonBase', 'RepeatButton', 'ToggleButton', 'CheckBox', 'RadioButton', 'TextBox', 'TextBoxBase', 'RichTextBox', 'Label', 'Expander', 'GroupBox',
  'ProgressBar', 'Slider', 'RangeBase', 'ScrollViewer', 'Menu', 'MenuItem', 'ToolBar', 'StatusBar', 'DataGrid', 'Calendar', 'DatePicker', 'Thumb', 'UserControl',
  'Panel', 'Grid', 'StackPanel', 'WrapPanel', 'DockPanel', 'Canvas', 'UniformGrid', 'Border', 'Decorator', 'Viewbox', 'FrameworkElement', 'TextBlock', 'Image',
]);
/** XAML roots that are not controls one can place inside another document. */
const NOT_EMBEDDABLE = new Set(['Window', 'Application', 'ResourceDictionary', 'Page', 'NavigationWindow', 'PageFunction']);

const X_CLASS = /\bx:Class\s*=\s*"([^"]+)"/;
const ROOT_TAG = /<(?![?!])(?:[\w.]+:)?([\w.]+)/;

/** Owning project directory + assembly of a file (the innermost root wins). */
function ownerOf(p: WpfProject, file: string): { root: string; assembly: string } | undefined {
  let best: { root: string; assembly: string } | undefined;
  for (const r of p.roots) if (isUnder(r.root, file, true) && (!best || r.root.length > best.root.length)) best = r;
  return best;
}

const cache = new WeakMap<WpfProject, { version: number; types: SourceTypeInfo[] }>();

/** Cached until a file of the project changes (every render asks). */
export function collectSourceTypes(p: WpfProject): SourceTypeInfo[] {
  let hit = cache.get(p);
  if (hit?.version !== p.version) cache.set(p, (hit = { version: p.version, types: scan(p) }));
  return hit.types;
}

function scan(p: WpfProject): SourceTypeInfo[] {
  const out: SourceTypeInfo[] = [];
  const views = new Map<string, SourceTypeInfo>();
  const windows = new Set<string>();
  const themes = new Map<string, string>();
  for (const path of p.xamlPaths()) {
    const owner = ownerOf(p, path);
    if (!owner) continue;
    if (fkey(path) === fkey(`${owner.root}/Themes/Generic.xaml`)) themes.set(owner.root, path);
    const text = (p.xamlText(path) ?? '').replace(/<!--[\s\S]*?-->/g, '');
    const type = X_CLASS.exec(text)?.[1]?.trim();
    if (!type) continue;
    const root = ROOT_TAG.exec(text)?.[1];
    if (!root || NOT_EMBEDDABLE.has(root)) { windows.add(type); continue; }
    views.set(type, { type, assembly: owner.assembly, kind: 'userControl', file: path, root: owner.root });
  }
  out.push(...views.values());

  for (const info of p.cs.allTypes()) {
    if (out.length >= MAX_SOURCE_TYPES) break;
    if (info.kind !== 'class' || info.isAbstract || info.isStatic || info.generics.length || views.has(info.fullName) || windows.has(info.fullName)) continue;
    const owner = ownerOf(p, info.primary.file);
    const base = owner && frameworkBase(p, info, views);
    if (!owner || !base) continue;
    if (typeof base !== 'string') out.push({ ...base, type: info.fullName, assembly: owner.assembly });
    else out.push({ type: info.fullName, assembly: owner.assembly, kind: 'control', base, file: info.primary.file, root: owner.root, theme: themes.get(owner.root) });
  }
  return out.slice(0, MAX_SOURCE_TYPES);
}

/** Walks the base classes: a XAML view of the project, a framework control name, or undefined (not a control). */
function frameworkBase(p: WpfProject, info: TypeInfo, views: Map<string, SourceTypeInfo>): string | SourceTypeInfo | undefined {
  const seen = new Set<string>();
  for (let cur: TypeInfo = info; !seen.has(cur.fullName) && seen.size < 12;) {
    seen.add(cur.fullName);
    const base = cur.bases[0];
    if (!base) return undefined;
    const next = p.q.resolveTypeName(base, p.q.ctxOf(cur));
    if (!next) {
      const simple = base.replace(/<.*$/s, '').split('.').pop()!.trim();
      return CONTROL_BASES.has(simple) ? simple : undefined;
    }
    const view = views.get(next.fullName);
    if (view) return view;
    cur = next;
  }
  return undefined;
}

/** Simple names of the elements that use a `clr-namespace:` prefix (the candidates for on-demand indexing). */
export function referencedLocalTypes(text: string): string[] {
  const prefixes = new Set<string>();
  for (const m of text.matchAll(/xmlns:([\w.]+)\s*=\s*["']clr-namespace:/g)) prefixes.add(m[1]!);
  const names = new Set<string>();
  for (const m of text.matchAll(/(?:<|TargetType\s*=\s*"(?:\{x:Type\s+)?)([\w.]+):(\w+)/g)) if (prefixes.has(m[1]!)) names.add(m[2]!);
  return [...names];
}

/**
 * The project is not indexed yet (still indexing, or Power Save): reads just the files that the document refers to
 * (`Name.xaml`, `Name.cs`, transitively) plus Themes/Generic.xaml, by file-name convention. Bounded.
 */
export async function indexReferenced(p: WpfProject, text: string, files: readonly string[], read: (path: string) => Promise<string | undefined>): Promise<void> {
  const own = files.filter((f) => ownerOf(p, f));
  const byName = new Map<string, string[]>();
  for (const f of own) {
    const m = /([^/\\]+?)(\.xaml\.cs|\.xaml|\.cs)$/i.exec(f);
    if (!m) continue;
    const key = m[1]!.toLowerCase();
    byName.set(key, [...(byName.get(key) ?? []), f]);
  }
  let budget = 96;
  const load = async (f: string): Promise<string | undefined> => {
    if (budget <= 0) return undefined;
    if (/\.xaml$/i.test(f) && p.xamlText(f) !== undefined) return p.xamlText(f);
    budget--;
    const t = await read(f);
    if (t === undefined) return undefined;
    if (/\.xaml$/i.test(f)) p.setXaml(f, t);
    else p.setCs(f, t, 'on-demand');
    return t;
  };
  const queue = referencedLocalTypes(text);
  for (const f of own) {
    if (!/[/\\]Themes[/\\]Generic\.xaml$/i.test(f)) continue;
    queue.push(...referencedLocalTypes((await load(f)) ?? ''));
  }
  const seen = new Set<string>();
  while (queue.length && budget > 0) {
    const name = queue.shift()!.toLowerCase();
    if (seen.has(name)) continue;
    seen.add(name);
    for (const f of byName.get(name) ?? []) {
      const t = await load(f);
      if (t !== undefined && /\.xaml$/i.test(f)) queue.push(...referencedLocalTypes(t));
    }
  }
}
