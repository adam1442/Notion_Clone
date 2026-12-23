/**
 * XAML catalog schema. The same shapes are used by the built-in data (authored in a compact DSL, see `dsl.ts`) and by
 * user catalogs in `<workspace>/.kekenik/xaml-catalog/*.json` (see docs/XAML_CATALOG.md).
 */
export type TypeKind = 'element' | 'panel' | 'control' | 'shape' | 'brush' | 'transform' | 'animation' | 'template' | 'resource' | 'ext' | 'enum' | 'other';

export interface PropDef {
  /** Simple type name (`double`, `Brush`, `Thickness`, `UIElement[]` for collections). */
  type: string;
  attached?: boolean;
  /** Name of an enum from the catalog (members complete and validate). */
  enum?: string;
  /** Literal suggestions / the full set for string-like props. */
  values?: string[];
  doc?: string;
  kind?: 'brush' | 'thickness' | 'gridlength' | 'gridLengthList' | 'cornerRadius' | 'point' | 'size' | 'rect' | 'duration' | 'geometry' | 'double' | 'bool' | 'color' | 'font' | 'uri' | 'string' | 'int';
  /** First WPF major (`net9.0`…) that has this member. Items are never hidden; they are flagged (W2 WP-D). */
  since?: WpfVersion;
  /** For `kind: 'gridLengthList'`: first version whose XAML accepts the string form (`ColumnDefinitions="*,Auto"`; .NET 10). */
  shorthandSince?: WpfVersion;
  /** Attached properties: where the getter is browsable (mirrors `AttachedPropertyBrowsable*` attributes). */
  attachedFor?: AttachedFor;
  /** Attached properties: type of the getter's first parameter (`UIElement`, `DependencyObject`, `TextBoxBase`…). */
  target?: string;
  /** Backed by a dependency property (settable or not). */
  isDP?: boolean;
  /** Read-only dependency property (`IsMouseOver`): offered in Trigger/Condition `Property`, never as an attribute. */
  readOnlyDP?: boolean;
  /** `[Obsolete]` / completion shows a strike-through. */
  obsolete?: boolean;
  /** `[EditorBrowsable(Never)]` — excluded from completion. */
  hidden?: boolean;
}

export type WpfVersion = 'net8.0' | 'net9.0' | 'net10.0' | 'net11.0';
export const wpfMajorOf = (v: WpfVersion): number => Number(/^net(\d+)/.exec(v)?.[1] ?? 0);

/** Applicability of an attached property (see service/attached.ts `isAttachedApplicable`). */
export interface AttachedFor {
  /** `[AttachedPropertyBrowsableForChildren]`: only on direct children of these owner types (`descendants`: any depth). */
  children?: string[];
  descendants?: boolean;
  /** `[AttachedPropertyBrowsableForType]`: element must derive from one of these. */
  types?: string[];
  /** `[AttachedPropertyBrowsableWhenAttributePresent]`: attribute type name (informational, never filters). */
  whenAttribute?: string;
  /** Heuristic (NOT enforced by WPF): the property is only worth suggesting on these types (`VirtualizingPanel.*` → ItemsControl). */
  relevant?: string[];
}

export interface EventDef {
  /** Handler argument type, e.g. `RoutedEventArgs`. */
  args: string;
  doc?: string;
}

export interface CatalogType {
  name: string;
  /** `presentation` | `xaml` | `blend` | `system` for built-ins; for extra catalogs the xmlns URI (or `clr-namespace:` string). */
  ns: string;
  base?: string;
  kind: TypeKind;
  contentProperty?: string;
  contentKind?: 'single' | 'multiple' | 'text';
  isMarkupExtension?: boolean;
  isAbstract?: boolean;
  /** When true, unknown members of this type are reported more loudly and element suggestions are filtered. */
  strict?: boolean;
  /** Names of positional markup-extension arguments (`Binding` → `['Path']`). */
  positional?: string[];
  props?: Record<string, PropDef>;
  events?: Record<string, EventDef>;
  doc?: string;
  since?: WpfVersion;
  /** Attribute names offered first (in this order) for elements of this type (searched along the base chain). */
  common?: string[];
  obsolete?: boolean;
  hidden?: boolean;
}

/** One catalog file / bundle. */
export interface CatalogFile {
  name?: string;
  /** Suggested `prefix → xmlns URI` pairs offered by xmlns completion (extra catalogs). */
  xmlns?: Record<string, string>;
  types?: CatalogType[];
  /** Enum name → member names. */
  enums?: Record<string, string[]>;
  /** Static member lists for `{x:Static Type.Member}`. */
  statics?: Record<string, string[]>;
  /** Attribute-level directives per namespace id/URI (`x:Name`, `d:DesignWidth`, …). */
  directives?: Record<string, Record<string, PropDef>>;
}

export const NS_PRESENTATION = 'http://schemas.microsoft.com/winfx/2006/xaml/presentation';
export const NS_XAML = 'http://schemas.microsoft.com/winfx/2006/xaml';
export const NS_XAML_2009 = 'http://schemas.microsoft.com/winfx/2009/xaml';
export const NS_BLEND = 'http://schemas.microsoft.com/expression/blend/2008';
export const NS_MC = 'http://schemas.openxmlformats.org/markup-compatibility/2006';
export const NS_XML = 'http://www.w3.org/XML/1998/namespace';
export const NS_AVALONIA = 'https://github.com/avaloniaui';
export const NS_MAUI = 'http://schemas.microsoft.com/dotnet/2021/maui';

/** Well-known namespace URIs offered by xmlns completion. */
export const KNOWN_XMLNS: readonly { prefix: string; uri: string; doc: string }[] = [
  { prefix: '', uri: NS_PRESENTATION, doc: 'WPF presentation (default namespace).' },
  { prefix: 'x', uri: NS_XAML, doc: 'XAML language namespace (directives such as x:Name, x:Key, x:Class).' },
  { prefix: 'd', uri: NS_BLEND, doc: 'Blend/Visual Studio design-time namespace.' },
  { prefix: 'mc', uri: NS_MC, doc: 'Markup compatibility (mc:Ignorable).' },
];

export const COMMON_CLR_NAMESPACES: readonly { prefix: string; value: string }[] = [
  { prefix: 'sys', value: 'clr-namespace:System;assembly=mscorlib' },
  { prefix: 'sys', value: 'clr-namespace:System;assembly=System.Runtime' },
  { prefix: 'col', value: 'clr-namespace:System.Collections;assembly=mscorlib' },
  { prefix: 'gen', value: 'clr-namespace:System.Collections.Generic;assembly=mscorlib' },
  { prefix: 'om', value: 'clr-namespace:System.Collections.ObjectModel;assembly=System' },
  { prefix: 'cm', value: 'clr-namespace:System.ComponentModel;assembly=System' },
  { prefix: 'glob', value: 'clr-namespace:System.Globalization;assembly=mscorlib' },
  { prefix: 'io', value: 'clr-namespace:System.IO;assembly=mscorlib' },
  { prefix: 'ctrl', value: 'clr-namespace:System.Windows.Controls;assembly=PresentationFramework' },
  { prefix: 'data', value: 'clr-namespace:System.Windows.Data;assembly=PresentationFramework' },
  { prefix: 'docs', value: 'clr-namespace:System.Windows.Documents;assembly=PresentationFramework' },
  { prefix: 'input', value: 'clr-namespace:System.Windows.Input;assembly=PresentationCore' },
  { prefix: 'media', value: 'clr-namespace:System.Windows.Media;assembly=PresentationCore' },
  { prefix: 'anim', value: 'clr-namespace:System.Windows.Media.Animation;assembly=PresentationCore' },
  { prefix: 'shapes', value: 'clr-namespace:System.Windows.Shapes;assembly=PresentationFramework' },
  { prefix: 'win', value: 'clr-namespace:System.Windows;assembly=PresentationFramework' },
  { prefix: 'local', value: 'clr-namespace:' },
];
