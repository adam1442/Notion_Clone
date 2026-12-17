import type { CatalogType, } from '../catalog/schema';
import type { Range } from '../parser/types';

export type FieldModifier = 'public' | 'internal' | 'private' | 'protected' | 'protected internal' | 'private protected';

/** How the CLR type of a named element was resolved. `unknown` types never get member features. */
export type TypeKind = 'catalog' | 'local' | 'unknown';

export interface ResolvedElementType {
  /** Simple name as written in XAML (`Button`, `local:Gauge` → `Gauge`). */
  typeName: string;
  /** Full CLR name (`System.Windows.Controls.Button`) when known. */
  clr?: string;
  kind: TypeKind;
  catalogType?: CatalogType;
  /** Full name of a project type (CsIndex). */
  localFullName?: string;
}

/** A field the WPF markup compiler generates for a named root-scope element. */
export interface XamlNameInfo extends ResolvedElementType {
  name: string;
  source: 'x:Name' | 'Name';
  modifier: FieldModifier;
  xamlPath: string;
  /** 1-based line of the element's opening tag. */
  line: number;
  nameRange: Range;
  elementRange: Range;
  /** The opening tag, whitespace-collapsed and truncated. */
  tagPreview: string;
}

export interface NameExtraction {
  /** `x:Class` of the root (full name); undefined → nothing is generated. */
  className?: string;
  names: XamlNameInfo[];
  /** `Handler` attribute values on events (they land in the generated `Connect`). */
  handlers: string[];
  truncated: boolean;
}

export const MAX_NAMES = 500;
