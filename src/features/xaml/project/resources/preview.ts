import type { XamlDocument, XamlElement } from '../../parser/types';

const NAMED: Record<string, string> = {
  red: 'FF0000', green: '008000', blue: '0000FF', white: 'FFFFFF', black: '000000', yellow: 'FFFF00', orange: 'FFA500', purple: '800080', gray: '808080', grey: '808080',
  pink: 'FFC0CB', brown: 'A52A2A', cyan: '00FFFF', magenta: 'FF00FF', lime: '00FF00', navy: '000080', teal: '008080', silver: 'C0C0C0', gold: 'FFD700', crimson: 'DC143C',
  transparent: '00FFFFFF', darkgray: 'A9A9A9', lightgray: 'D3D3D3', dodgerblue: '1E90FF', steelblue: '4682B4', tomato: 'FF6347', whitesmoke: 'F5F5F5', darkred: '8B0000',
  darkblue: '00008B', darkgreen: '006400', lightblue: 'ADD8E6', lightgreen: '90EE90', royalblue: '4169E1', firebrick: 'B22222', coral: 'FF7F50', salmon: 'FA8072',
};

export interface Rgba {
  r: number;
  g: number;
  b: number;
  a: number;
}

export function parseColor(s: string): Rgba | undefined {
  let v = s.trim();
  if (!v) return undefined;
  if (!v.startsWith('#')) {
    const n = NAMED[v.toLowerCase()];
    if (!n) return undefined;
    v = `#${n}`;
  }
  const h = v.slice(1);
  if (!/^[0-9a-fA-F]+$/.test(h)) return undefined;
  const x = (i: number, len = 2): number => parseInt(h.slice(i, i + len), 16);
  switch (h.length) {
    case 3: return { r: x(0, 1) * 17, g: x(1, 1) * 17, b: x(2, 1) * 17, a: 255 };
    case 4: return { a: x(0, 1) * 17, r: x(1, 1) * 17, g: x(2, 1) * 17, b: x(3, 1) * 17 };
    case 6: return { r: x(0), g: x(2), b: x(4), a: 255 };
    case 8: return { a: x(0), r: x(2), g: x(4), b: x(6) };
    default: return undefined;
  }
}

/** A coloured square emoji approximating the colour (Monaco's suggest widget cannot draw arbitrary swatches in `detail`). */
export function swatch(preview: string): string {
  const c = parseColor(preview);
  if (!c) return '';
  if (c.a < 40) return '▫️';
  const max = Math.max(c.r, c.g, c.b);
  const min = Math.min(c.r, c.g, c.b);
  if (max < 50) return '⬛';
  if (min > 215) return '⬜';
  if (max - min < 28) return max > 128 ? '⬜' : '⬛';
  let h: number;
  const d = max - min;
  if (max === c.r) h = ((c.g - c.b) / d + 6) % 6;
  else if (max === c.g) h = (c.b - c.r) / d + 2;
  else h = (c.r - c.g) / d + 4;
  h *= 60;
  if (h < 15 || h >= 345) return '🟥';
  if (h < 40) return max < 150 ? '🟫' : '🟧';
  if (h < 70) return '🟨';
  if (h < 170) return '🟩';
  if (h < 260) return '🟦';
  return '🟪';
}

const SCALARS = new Set(['Double', 'Int32', 'Int64', 'String', 'Boolean', 'Single', 'Decimal', 'Thickness', 'CornerRadius', 'FontFamily', 'Color', 'GridLength', 'Duration', 'TimeSpan', 'Uri', 'Char', 'Byte']);

/** Short value preview for a resource element (colour text, number, TargetType, …). */
export function previewOf(doc: XamlDocument, el: XamlElement): string {
  const local = el.name.local;
  const attr = (n: string): string => el.attributes.find((a) => a.name.full === n)?.value ?? '';
  const text = (): string => el.text.map((r) => doc.text.slice(r.start, r.end)).join(' ').replace(/\s+/g, ' ').trim();
  if (local === 'SolidColorBrush') return attr('Color') || text() || childColor(doc, el);
  if (local === 'LinearGradientBrush' || local === 'RadialGradientBrush') {
    const stops = el.children.flatMap((c) => (c.isPropertyElement ? c.children : [c])).filter((c) => c.name.local === 'GradientStop');
    const first = stops[0]?.attributes.find((a) => a.name.full === 'Color')?.value;
    return first ? `${first} …` : 'gradient';
  }
  if (local === 'Style') return attr('TargetType') ? `TargetType=${attr('TargetType')}` : '';
  if (local === 'DataTemplate' || local === 'HierarchicalDataTemplate') return attr('DataType') ? `DataType=${attr('DataType')}` : '';
  if (local === 'ControlTemplate') return attr('TargetType') ? `TargetType=${attr('TargetType')}` : '';
  if (SCALARS.has(local)) return text() || attr('Value');
  if (local === 'ImageBrush') return attr('ImageSource');
  const t = text();
  return t.length > 40 ? `${t.slice(0, 37)}…` : t;
}

function childColor(doc: XamlDocument, el: XamlElement): string {
  const c = el.children.find((x) => x.isPropertyElement && x.propName === 'Color');
  return c ? c.text.map((r) => doc.text.slice(r.start, r.end)).join('').trim() : '';
}
