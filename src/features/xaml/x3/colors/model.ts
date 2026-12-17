import type { Range, XamlAttribute, XamlDocument } from '../../parser/types';
import { nameForRgba, namedColor, type Rgba } from './named';

export type { Rgba } from './named';
export type ColorForm = 'named' | 'hex3' | 'hex4' | 'hex6' | 'hex8';

export interface ParsedColor {
  rgba: Rgba;
  form: ColorForm;
  /** Canonical spelling of the name when `form === 'named'`. */
  name?: string;
}

const h2 = (n: number): string => n.toString(16).toUpperCase().padStart(2, '0');

/**
 * Parses a WPF color literal: `#RGB`, `#ARGB`, `#RRGGBB`, `#AARRGGBB` (alpha FIRST, unlike CSS) or one of the 141 named colors.
 */
export function parseWpfColor(input: string): ParsedColor | null {
  const s = input.trim();
  if (!s) return null;
  if (s[0] === '#') {
    if (!/^#[0-9a-fA-F]+$/.test(s)) return null;
    const x = s.slice(1);
    const d = (i: number): number => parseInt(x[i] + x[i], 16);
    const p = (i: number): number => parseInt(x.slice(i, i + 2), 16);
    switch (x.length) {
      case 3: return { form: 'hex3', rgba: { a: 255, r: d(0), g: d(1), b: d(2) } };
      case 4: return { form: 'hex4', rgba: { a: d(0), r: d(1), g: d(2), b: d(3) } };
      case 6: return { form: 'hex6', rgba: { a: 255, r: p(0), g: p(2), b: p(4) } };
      case 8: return { form: 'hex8', rgba: { a: p(0), r: p(2), g: p(4), b: p(6) } };
      default: return null;
    }
  }
  const n = namedColor(s);
  return n ? { form: 'named', name: n.name, rgba: { r: n.r, g: n.g, b: n.b, a: n.a } } : null;
}

export const toHex6 = (c: Rgba): string => `#${h2(c.r)}${h2(c.g)}${h2(c.b)}`;
export const toHex8 = (c: Rgba): string => `#${h2(c.a)}${h2(c.r)}${h2(c.g)}${h2(c.b)}`;

/**
 * Serializes a picked color. Named originals stay named when the new value has a name (otherwise hex); hex originals without alpha
 * stay `#RRGGBB` while the alpha is FF; originals that carried alpha stay `#AARRGGBB`.
 */
export function formatWpfColor(c: Rgba, prev: ParsedColor | null): string {
  if (prev?.form === 'named') {
    const n = nameForRgba(c);
    if (n) return n;
    return c.a === 255 ? toHex6(c) : toHex8(c);
  }
  const hadAlpha = prev ? prev.form === 'hex4' || prev.form === 'hex8' : false;
  if (c.a === 255 && !hadAlpha) return toHex6(c);
  return toHex8(c);
}

/** Every spelling offered in the picker (first = the one that is applied by default). */
export function colorPresentations(c: Rgba, prev: ParsedColor | null): string[] {
  const out = [formatWpfColor(c, prev)];
  const extra = [toHex8(c), ...(c.a === 255 ? [toHex6(c)] : []), nameForRgba(c)];
  for (const e of extra) if (e && !out.includes(e)) out.push(e);
  return out;
}

export interface MonacoColorLike {
  red: number;
  green: number;
  blue: number;
  alpha: number;
}

export const toMonacoColor = (c: Rgba): MonacoColorLike => ({ red: c.r / 255, green: c.g / 255, blue: c.b / 255, alpha: c.a / 255 });
const q = (v: number): number => Math.max(0, Math.min(255, Math.round(v * 255)));
export const fromMonacoColor = (m: MonacoColorLike): Rgba => ({ r: q(m.red), g: q(m.green), b: q(m.blue), a: q(m.alpha) });

export interface ColorHit {
  /** Range of the literal itself (without quotes and surrounding blanks). */
  range: Range;
  parsed: ParsedColor;
  attr: XamlAttribute;
}

const BRUSH_PROPS = new Set(['Color', 'Background', 'Foreground', 'Fill', 'Stroke', 'BorderBrush', 'OpacityMask', 'CaretBrush', 'SelectionBrush', 'SelectionTextBrush', 'ShadowColor', 'GlowColor']);
export const isBrushProp = (name: string): boolean => BRUSH_PROPS.has(name) || /Brush$/.test(name);

const lastPart = (n: string): string => n.slice(n.lastIndexOf('.') + 1);

/** Color literals of brush/color-typed attributes (`Color`, `Background`, `Fill`, `BorderBrush`, `GradientStop.Color`, brush `Setter.Value` …). */
export function findXamlColors(doc: XamlDocument): ColorHit[] {
  const out: ColorHit[] = [];
  for (const el of doc.elements) {
    const isSetter = el.name.local === 'Setter';
    const isAnim = /ColorAnimation/.test(el.name.local);
    for (const a of el.attributes) {
      if (a.isNamespaceDecl || a.name.prefix) continue;
      const n = lastPart(a.name.local);
      let hit = isBrushProp(n);
      if (isSetter && a.name.local === 'Value') {
        const prop = el.attributes.find((x) => x.name.local === 'Property');
        hit = !!prop && isBrushProp(lastPart(prop.value.trim()));
      }
      if (!hit && isAnim && (n === 'From' || n === 'To' || n === 'By')) hit = true;
      if (!hit || !a.terminated || a.value.startsWith('{')) continue;
      const parsed = parseWpfColor(a.value);
      if (!parsed) continue;
      const lead = a.raw.length - a.raw.trimStart().length;
      const trail = a.raw.length - a.raw.trimEnd().length;
      out.push({ range: { start: a.valueRange.start + lead, end: a.valueRange.end - trail }, parsed, attr: a });
    }
  }
  return out;
}
