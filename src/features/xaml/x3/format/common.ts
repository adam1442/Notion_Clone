import type { Range, XamlAttribute, XamlDocument, XamlElement } from '../../parser/types';
import type { AttributeOrderProfile } from './options';

/** Elements whose inner whitespace is part of the value (inline flow content, strings). */
const SIGNIFICANT = new Set(['TextBlock', 'Span', 'Bold', 'Italic', 'Underline', 'Hyperlink', 'Paragraph', 'Run', 'Floater', 'Figure', 'AccessText', 'String']);

export type Mode = 'normal' | 'inline';

/**
 * `inline` elements are re-emitted verbatim between their tags (only start tags are touched) because whitespace is significant:
 * direct text/CDATA, `xml:space="preserve"`, and inline-flow types with non-property content.
 */
export function modeOf(el: XamlElement): Mode {
  if (el.selfClosing) return 'normal';
  if (el.preserveSpace || el.text.length > 0) return 'inline';
  if (SIGNIFICANT.has(el.name.local) && !el.isPropertyElement) {
    if (el.children.some((c) => !c.isPropertyElement)) return 'inline';
    if (el.children.length === 0 && el.endTag && el.startTag.end < el.endTag.start) return 'inline';
  }
  return 'normal';
}

export interface Mark {
  start: number;
  end: number;
  kind: 'comment' | 'cdata';
}

export type Item =
  | { kind: 'el'; el: XamlElement }
  | { kind: 'comment' | 'cdata' | 'raw'; text: string }
  | { kind: 'ws'; text: string; nl: number };

export function collectMarks(doc: XamlDocument): Mark[] {
  const m: Mark[] = [
    ...doc.comments.map((r): Mark => ({ ...r, kind: 'comment' })),
    ...doc.cdata.map((r): Mark => ({ ...r, kind: 'cdata' })),
  ];
  return m.sort((a, b) => a.start - b.start);
}

function firstMark(marks: Mark[], pos: number): number {
  let lo = 0;
  let hi = marks.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (marks[mid].start < pos) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

/** Splits `[from, to)` into whitespace, comments, CDATA, stray text and the given (ordered) child elements. */
export function contentItems(text: string, marks: Mark[], from: number, to: number, children: XamlElement[]): Item[] {
  const out: Item[] = [];
  const raw = (a: number, b: number): void => {
    if (b <= a) return;
    const s = text.slice(a, b);
    if (/^\s*$/.test(s)) out.push({ kind: 'ws', text: s, nl: (s.match(/\n/g) ?? []).length });
    else out.push({ kind: 'raw', text: s });
  };
  const gap = (a: number, b: number): void => {
    let p = a;
    for (let i = firstMark(marks, a); i < marks.length && marks[i].start < b; i++) {
      const m = marks[i];
      if (m.end > b) break;
      raw(p, m.start);
      out.push({ kind: m.kind, text: text.slice(m.start, m.end) });
      p = m.end;
    }
    raw(p, b);
  };
  let pos = from;
  for (const c of children) {
    gap(pos, c.range.start);
    out.push({ kind: 'el', el: c });
    pos = c.range.end;
  }
  gap(pos, to);
  return out;
}

export const contentEnd = (el: XamlElement): number => (el.endTag ? el.endTag.start : el.range.end);

/** `{Binding Path=A,Mode=TwoWay}` → `{Binding Path=A, Mode=TwoWay}`; quoted strings, `{}` escapes and backslashes are untouched. */
export function normalizeMarkup(raw: string): string {
  if (!raw.startsWith('{') || raw.startsWith('{}')) return raw;
  let out = '';
  let pending = false;
  let quote = false;
  for (let i = 0; i < raw.length; i++) {
    const ch = raw[i];
    if (quote) {
      out += ch;
      if (ch === "'") quote = false;
      continue;
    }
    if (ch === ' ' || ch === '\t' || ch === '\n' || ch === '\r') {
      pending = true;
      continue;
    }
    const closing = ch === '}' || ch === ',' || ch === '=';
    if (pending && out && !/[{= ]$/.test(out) && !closing) out += ' ';
    pending = false;
    if (ch === '\\' && i + 1 < raw.length) {
      out += ch + raw[++i];
    } else if (ch === "'" && (out === '' || /[{=, ]$/.test(out))) {
      quote = true;
      out += ch;
    } else if (ch === ',') {
      out = out.trimEnd() + ', ';
    } else if (ch === '=') {
      out = out.trimEnd() + '=';
    } else if (ch === '}') {
      out = out.trimEnd() + '}';
    } else out += ch;
  }
  return out.trimEnd();
}

const LAYOUT = ['Width', 'Height', 'MinWidth', 'MaxWidth', 'MinHeight', 'MaxHeight', 'Margin', 'Padding', 'HorizontalAlignment', 'VerticalAlignment', 'HorizontalContentAlignment', 'VerticalContentAlignment'];
const APPEARANCE = ['Background', 'Foreground', 'BorderBrush', 'BorderThickness', 'CornerRadius', 'Fill', 'Stroke', 'StrokeThickness', 'Opacity', 'Visibility'];
const FONT = ['FontFamily', 'FontSize', 'FontWeight', 'FontStyle', 'FontStretch', 'TextAlignment', 'TextWrapping', 'TextTrimming'];
const CONTENT = ['Content', 'Text', 'Header', 'Title', 'ItemsSource', 'DisplayMemberPath', 'ItemTemplate'];
const BEHAVIOR = ['IsEnabled', 'IsChecked', 'IsSelected', 'IsReadOnly', 'Command', 'CommandParameter', 'SelectedItem', 'SelectedIndex', 'SelectedValue', 'DataContext', 'Style', 'Tag', 'ToolTip'];
const GRID = ['Grid.Row', 'Grid.Column', 'Grid.RowSpan', 'Grid.ColumnSpan'];
const EVENT = /^(?:Click|Loaded|Unloaded|Initialized|Closed|Closing|Activated|Deactivated|Checked|Unchecked|Indeterminate|Drop|DragOver|DragEnter|DragLeave|GotFocus|LostFocus|Executed|CanExecute|Opened|Mouse\w+|Preview\w+|Key\w+|Touch\w+|Stylus\w+|ContextMenu\w+|ToolTip(?:Opening|Closing)|\w+Changed|\w+Completed|Manipulation\w+)$/;

const idx = (list: string[], n: string): number => list.indexOf(n);

function rank(a: XamlAttribute): [number, number] {
  const n = a.name.full;
  const local = a.name.local;
  if (a.isNamespaceDecl) return n === 'xmlns' ? [10, 0] : a.nsPrefix === 'x' ? [11, 0] : [12, 0];
  if (n === 'x:Class') return [0, 0];
  if (n === 'mc:Ignorable') return [13, 0];
  if (n === 'x:Key') return [20, 0];
  if (n === 'x:Name' || n === 'Name') return [21, 0];
  if (!a.name.prefix && /^(?:Grid|DockPanel|Canvas|Panel)\./.test(local)) return [30, Math.max(idx(GRID, local), 0)];
  const lists: [number, string[]][] = [[40, LAYOUT], [50, APPEARANCE], [60, FONT], [70, CONTENT], [80, BEHAVIOR]];
  if (!a.name.prefix) {
    for (const [base, l] of lists) {
      const i = idx(l, local);
      if (i >= 0) return [base, i];
    }
    if (EVENT.test(local) && !local.includes('.')) return [100, 0];
  }
  return [90, 0];
}

/** Stable attribute ordering (`default` = X3 profile, `alphabetical` = xmlns first then A–Z, `off` = source order). */
export function sortAttributes(attrs: XamlAttribute[], profile: AttributeOrderProfile): XamlAttribute[] {
  if (profile === 'off') return attrs;
  const dec = attrs.map((a, i) => ({ a, i, r: rank(a) }));
  const alpha = (x: string, y: string): number => (x.toLowerCase() < y.toLowerCase() ? -1 : x.toLowerCase() > y.toLowerCase() ? 1 : 0);
  dec.sort((p, q) => {
    if (profile === 'alphabetical') {
      const pg = p.a.isNamespaceDecl ? (p.a.name.full === 'xmlns' ? 0 : 1) : 2;
      const qg = q.a.isNamespaceDecl ? (q.a.name.full === 'xmlns' ? 0 : 1) : 2;
      return pg - qg || alpha(p.a.name.full, q.a.name.full) || p.i - q.i;
    }
    if (p.r[0] !== q.r[0]) return p.r[0] - q.r[0];
    if (p.r[0] === 12 || p.r[0] === 90 || p.r[0] === 100) return alpha(p.a.name.full, q.a.name.full) || p.i - q.i;
    return p.r[1] - q.r[1] || p.i - q.i;
  });
  return dec.map((d) => d.a);
}

export const rangeText = (text: string, r: Range): string => text.slice(r.start, r.end);
