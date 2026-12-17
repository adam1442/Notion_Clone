export type AttributeOrderProfile = 'default' | 'alphabetical' | 'off';

export interface FormatOptions {
  indentSize: number;
  useTabs: boolean;
  /** `auto` keeps the dominant line ending of the input. */
  eol: 'auto' | '\n' | '\r\n';
  /** Tags with more attributes than this are broken into one attribute per line. */
  attributesPerLineThreshold: number;
  maxLineLength: number;
  keepFirstAttributeOnSameLine: boolean;
  attributeOrder: AttributeOrderProfile;
  normalizeMarkupExtensions: boolean;
  selfCloseEmptyElements: boolean;
  spaceBeforeSelfClose: boolean;
  /** Longest run of blank lines that is kept (0 removes all). */
  maxBlankLines: number;
}

export const DEFAULT_FORMAT_OPTIONS: FormatOptions = {
  indentSize: 4,
  useTabs: false,
  eol: 'auto',
  attributesPerLineThreshold: 2,
  maxLineLength: 120,
  keepFirstAttributeOnSameLine: true,
  attributeOrder: 'default',
  normalizeMarkupExtensions: true,
  selfCloseEmptyElements: true,
  spaceBeforeSelfClose: true,
  maxBlankLines: 1,
};

export type FormatResult = { ok: true; text: string; changed: boolean } | { ok: false; reason: string };
export interface RangeEdit {
  start: number;
  end: number;
  text: string;
}
export type RangeFormatResult = { ok: true; edits: RangeEdit[] } | { ok: false; reason: string };
