/** Shared parser types. Offsets are UTF-16 code-unit offsets into the parsed text; ranges are half-open [start, end). */
export interface Range {
  start: number;
  end: number;
}

export interface XamlName {
  /** Full name as written, e.g. `x:Name`, `Grid.Row`, `Button`. */
  full: string;
  prefix: string;
  /** Local part (after the prefix); may contain a dot (`Grid.RowDefinitions`). */
  local: string;
  range: Range;
  prefixRange: Range | null;
  localRange: Range;
}

export type QuoteStyle = '"' | "'" | '';

export interface XamlAttribute {
  name: XamlName;
  hasEquals: boolean;
  equalsOffset: number;
  /** Entity-decoded value. */
  value: string;
  /** Raw text between the quotes. */
  raw: string;
  /** Range of the raw value, excluding the quotes. */
  valueRange: Range;
  /** Whole attribute from name start to the closing quote. */
  fullRange: Range;
  quote: QuoteStyle;
  terminated: boolean;
  isNamespaceDecl: boolean;
  /** For `xmlns:foo` → `foo`; for `xmlns` → `''`; otherwise null. */
  nsPrefix: string | null;
  element: XamlElement;
}

export interface XamlElement {
  id: number;
  name: XamlName;
  /** `<` … `>` (or to the last consumed character when the tag is not terminated). */
  startTag: Range;
  endTag?: Range;
  endTagName?: XamlName;
  /** The whole element, from `<` to the end of the end tag (or to where recovery closed it). */
  range: Range;
  attributes: XamlAttribute[];
  children: XamlElement[];
  parent: XamlElement | null;
  selfClosing: boolean;
  /** `Owner.Property` form. */
  isPropertyElement: boolean;
  ownerName: string;
  propName: string;
  /** Non-blank text segments (and CDATA) that are direct children. */
  text: Range[];
  /** The element never received its end tag (EOF, mismatch recovery or an unterminated start tag). */
  unclosed: boolean;
  /** The start tag was never terminated with `>` / `/>`. */
  startTagUnterminated: boolean;
  preserveSpace: boolean;
  depth: number;
}

export type DiagSeverity = 'error' | 'warning';

export interface ParseDiagnostic {
  range: Range;
  message: string;
  code: string;
  severity: DiagSeverity;
}

export interface LineIndexLike {
  readonly lineCount: number;
  positionAt(offset: number): { line: number; col: number };
  offsetAt(line: number, col: number): number;
}

export interface XamlDocument {
  text: string;
  version: number;
  root: XamlElement | undefined;
  /** All top-level elements (more than one is an error but kept for recovery). */
  roots: XamlElement[];
  /** Every element in document order. */
  elements: XamlElement[];
  diagnostics: ParseDiagnostic[];
  comments: Range[];
  cdata: Range[];
  lineIndex: LineIndexLike;
  /** Milliseconds spent parsing (for the dev route). */
  parseMs: number;
}
