import { elementNamespace, namespaceScope } from '../parser/queries';
import type { XamlDocument, XamlElement } from '../parser/types';
import { Catalog } from './catalog';
import { compileDsl } from './dsl';
import { COLOR_NAMES, CURSOR_NAMES, ENUMS, STATICS } from './data/enums';
import type { CatalogFile, CatalogType } from './schema';
import { NS_AVALONIA, NS_MAUI, NS_PRESENTATION } from './schema';

export { Catalog } from './catalog';
export * from './schema';
export { COLOR_NAMES, CURSOR_NAMES } from './data/enums';
export { COMMON_FONTS } from './data/enums';

let builtin: Promise<Catalog> | null = null;

/** Loads the built-in WPF catalog (lazy chunk) once. */
export function loadBuiltinCatalog(): Promise<Catalog> {
  builtin ??= (async () => {
    const [core, controls, graphics, styling, motion, ext, extra, modern] = await Promise.all([
      import('./data/core'), import('./data/controls'), import('./data/graphics'), import('./data/styling'), import('./data/motion'), import('./data/ext'), import('./data/extra'), import('./data/modern'),
    ]);
    return buildCatalog([core.CORE, controls.CONTROLS, graphics.GRAPHICS, styling.STYLING, motion.MOTION, extra.EXTRA, modern.MODERN], ext.XAML_TYPES, ext.DIRECTIVES);
  })();
  return builtin;
}

/** Synchronous builder used by the self-checks and the lazy loader. */
export function buildCatalog(dsl: string[], extraTypes: CatalogType[], directives: CatalogFile['directives']): Catalog {
  const enumNames = new Set(Object.keys(ENUMS));
  const types: CatalogType[] = [];
  const known = new Map<string, CatalogType>();
  for (const src of dsl) types.push(...compileDsl(src, 'presentation', enumNames, known));
  const c = new Catalog();
  c.add({ name: 'wpf', types: [...types, ...extraTypes], enums: { ...ENUMS, Colors: COLOR_NAMES, Cursors: CURSOR_NAMES }, statics: STATICS, directives });
  return c;
}

/** Validates a user catalog file; returns the typed file or an error message. */
export function validateCatalogFile(raw: unknown, source: string): CatalogFile | string {
  if (!raw || typeof raw !== 'object') return `${source}: expected a JSON object`;
  const f = raw as CatalogFile;
  if (f.types !== undefined && !Array.isArray(f.types)) return `${source}: "types" must be an array`;
  for (const t of f.types ?? []) {
    if (!t || typeof t.name !== 'string' || typeof t.ns !== 'string') return `${source}: every type needs string "name" and "ns"`;
    if (t.props !== undefined && (typeof t.props !== 'object' || t.props === null)) return `${source}: type ${t.name}: "props" must be an object`;
    t.kind ??= 'control';
  }
  return f;
}

export type DocMode = 'wpf' | 'generic';

export interface ModeInfo {
  mode: DocMode;
  /** Human-readable framework note for the status bar (empty for WPF). */
  note: string;
}

/**
 * Chooses the feature set from the root element: WPF presentation namespace → full features; Avalonia, MAUI and
 * WinUI/UWP (`using:` namespaces) → generic XML mode (no catalog features, no schema diagnostics).
 */
export function catalogFor(root: XamlElement | undefined): ModeInfo {
  if (!root) return { mode: 'wpf', note: '' };
  const scope = namespaceScope(root);
  const def = scope.get('');
  if (def === NS_AVALONIA) return { mode: 'generic', note: 'Avalonia: limited support' };
  if (def === NS_MAUI) return { mode: 'generic', note: '.NET MAUI: generic XML mode' };
  for (const a of root.attributes) if (a.isNamespaceDecl && a.value.startsWith('using:')) return { mode: 'generic', note: 'WinUI/UWP: generic XML mode' };
  const own = elementNamespace(root);
  if (own === NS_AVALONIA) return { mode: 'generic', note: 'Avalonia: limited support' };
  if (def === undefined && root.name.prefix === '' && root.name.local !== '') return { mode: 'wpf', note: '' };
  if (def && def !== NS_PRESENTATION && !def.startsWith('clr-namespace:') && !def.includes('xaml')) return { mode: 'generic', note: 'Unknown XAML dialect: generic XML mode' };
  return { mode: 'wpf', note: '' };
}

export function modeOf(doc: XamlDocument): ModeInfo {
  return catalogFor(doc.root);
}
