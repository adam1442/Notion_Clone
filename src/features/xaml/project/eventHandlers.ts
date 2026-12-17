import { parseCs } from './csindex/parser';
import type { CsFileInfo, CsType } from './csindex/types';
import type { WpfProject } from './core/project';

export interface HandlerRequest {
  /** Full name of the `x:Class` type. */
  className: string;
  handlerName: string;
  /** Event-args type as the catalog writes it (`RoutedEventArgs`, `MouseButtonEventArgs`, …). */
  argsType: string;
  async?: boolean;
}

export interface OffsetEdit {
  start: number;
  end: number;
  text: string;
}

const ARG_NS: Record<string, string> = {
  RoutedEventArgs: 'System.Windows', SizeChangedEventArgs: 'System.Windows', DragEventArgs: 'System.Windows', DependencyPropertyChangedEventArgs: 'System.Windows', RoutedPropertyChangedEventArgs: 'System.Windows',
  MouseEventArgs: 'System.Windows.Input', MouseButtonEventArgs: 'System.Windows.Input', MouseWheelEventArgs: 'System.Windows.Input', KeyEventArgs: 'System.Windows.Input', KeyboardFocusChangedEventArgs: 'System.Windows.Input',
  TextCompositionEventArgs: 'System.Windows.Input', ExecutedRoutedEventArgs: 'System.Windows.Input', CanExecuteRoutedEventArgs: 'System.Windows.Input', TouchEventArgs: 'System.Windows.Input', ManipulationDeltaEventArgs: 'System.Windows.Input',
  TextChangedEventArgs: 'System.Windows.Controls', SelectionChangedEventArgs: 'System.Windows.Controls', DataTransferEventArgs: 'System.Windows.Controls', ScrollChangedEventArgs: 'System.Windows.Controls', DataGridCellEditEndingEventArgs: 'System.Windows.Controls',
  DataGridRowEventArgs: 'System.Windows.Controls', DataGridSortingEventArgs: 'System.Windows.Controls', CancelEventArgs: 'System.ComponentModel', EventArgs: 'System', NavigationEventArgs: 'System.Windows.Navigation',
  DragStartedEventArgs: 'System.Windows.Controls.Primitives', DragDeltaEventArgs: 'System.Windows.Controls.Primitives', DragCompletedEventArgs: 'System.Windows.Controls.Primitives',
};
const IMPLICIT = ['System', 'System.Collections.Generic', 'System.IO', 'System.Linq', 'System.Net.Http', 'System.Threading', 'System.Threading.Tasks'];

export const namespaceForArgs = (argsType: string): string | undefined => ARG_NS[argsType.replace(/<.*$/, '')];

const usingKey = (ns: string): string => `${ns === 'System' || ns.startsWith('System.') ? '0' : '1'}${ns}`;

function lineStartOf(text: string, offset: number): number {
  return text.lastIndexOf('\n', offset - 1) + 1;
}

/** Offset of the first line that is neither blank nor a `//` comment (where a first `using` belongs). */
function skipTrivia(text: string): number {
  let i = text.charCodeAt(0) === 0xfeff ? 1 : 0;
  for (;;) {
    const m = /^[ \t]*(?:\/\/[^\n]*)?\r?\n/.exec(text.slice(i));
    if (!m || i + m[0].length >= text.length) return i;
    i += m[0].length;
  }
}

function indentUnit(text: string, t: CsType, declIndent: string): string {
  const body = text.slice(t.bodyStart + 1, t.bodyEnd);
  const m = /\n([ \t]+)\S/.exec(body);
  if (m && m[1].startsWith(declIndent) && m[1].length > declIndent.length) return m[1].slice(declIndent.length);
  if (text.includes('\n\t')) return '\t';
  return '    ';
}

/** Where (file + class part) a generated handler should go: the hand-written part that has a body, preferring `*.xaml.cs`. */
export function handlerTarget(p: WpfProject, className: string): CsType | undefined {
  const info = p.cs.getType(className);
  if (!info) return undefined;
  const parts = info.parts.filter((x) => x.bodyStart >= 0 && !/\.g(?:\.i)?\.cs$/i.test(x.file));
  return parts.find((x) => /\.xaml\.cs$/i.test(x.file)) ?? parts[0];
}

function usingsFor(p: WpfProject, fi: CsFileInfo, ns: string, current: string): boolean {
  if (ns === current || current.startsWith(`${ns}.`)) return true;
  if (fi.usings.some((u) => u.ns === ns && !u.alias && !u.isStatic)) return true;
  if (p.cs.globalUsings().includes(ns)) return true;
  return p.info.implicitUsings && IMPLICIT.includes(ns);
}

/** Computes the C# edits (offsets into `text`) that add the handler method (and the `using` it needs) to the class. */
export function planHandlerInsertion(p: WpfProject, file: string, text: string, req: HandlerRequest): { edits: OffsetEdit[] } | { error: string } {
  const fi = parseCs(file, text, 'plan');
  const t = fi.types.find((x) => x.fullName === req.className && x.bodyStart >= 0);
  if (!t) return { error: `Class ${req.className} was not found in ${file}.` };
  if (t.members.some((m) => m.kind === 'method' && m.name === req.handlerName)) return { error: `${req.handlerName} already exists in ${t.name}.` };
  const eol = text.includes('\r\n') ? '\r\n' : '\n';
  const declLine = lineStartOf(text, t.nameStart);
  const declIndent = /^[ \t]*/.exec(text.slice(declLine))?.[0] ?? '';
  const unit = indentUnit(text, t, declIndent);
  const mi = declIndent + unit;
  const isAsync = req.async ?? /Async$/.test(req.handlerName);
  const lines = [
    `${mi}private ${isAsync ? 'async ' : ''}void ${req.handlerName}(object sender, ${req.argsType} e)`,
    `${mi}{`,
    ...(isAsync ? [`${mi}${unit}await Task.CompletedTask;`] : []),
    `${mi}}`,
  ];
  const edits: OffsetEdit[] = [];
  const closeLine = lineStartOf(text, t.bodyEnd);
  const before = text.slice(closeLine, t.bodyEnd);
  if (/^[ \t]*$/.test(before)) {
    const empty = text.slice(0, closeLine).trimEnd().endsWith('{');
    edits.push({ start: closeLine, end: closeLine, text: `${empty ? '' : eol}${lines.join(eol)}${eol}` });
  } else {
    edits.push({ start: t.bodyEnd, end: t.bodyEnd, text: `${eol}${lines.join(eol)}${eol}${declIndent}` });
  }
  const needed = [namespaceForArgs(req.argsType), isAsync ? 'System.Threading.Tasks' : undefined].filter((x): x is string => !!x);
  const missing = needed.filter((ns) => !usingsFor(p, fi, ns, t.ns));
  if (missing.length) edits.push(...usingEdits(text, fi, missing, eol));
  return { edits: edits.sort((a, b) => a.start - b.start) };
}

function usingEdits(text: string, fi: CsFileInfo, nss: string[], eol: string): OffsetEdit[] {
  const plain = fi.usings.filter((u) => !u.alias && !u.isStatic && !u.isGlobal);
  const out: OffsetEdit[] = [];
  if (!plain.length) {
    const at = skipTrivia(text);
    out.push({ start: at, end: at, text: `${nss.map((n) => `using ${n};`).join(eol)}${eol}${eol}` });
    return out;
  }
  const sorted = [...nss].sort((a, b) => (usingKey(a) < usingKey(b) ? -1 : 1));
  // later insertions after the same anchor are chained in order by adding them to one edit
  const groups = new Map<number, string[]>();
  for (const ns of sorted) {
    const next = plain.find((u) => usingKey(ns) < usingKey(u.ns));
    const anchor = next ? lineStartOf(text, next.start) : plain[plain.length - 1].end;
    groups.set(anchor, [...(groups.get(anchor) ?? []), ns]);
  }
  for (const [anchor, list] of groups) {
    const isEnd = anchor === plain[plain.length - 1].end && !plain.some((u) => lineStartOf(text, u.start) === anchor);
    out.push({ start: anchor, end: anchor, text: isEnd ? list.map((n) => `${eol}using ${n};`).join('') : list.map((n) => `using ${n};${eol}`).join('') });
  }
  return out;
}

export function applyOffsetEdits(text: string, edits: OffsetEdit[]): string {
  let out = text;
  for (const e of [...edits].sort((a, b) => b.start - a.start)) out = out.slice(0, e.start) + e.text + out.slice(e.end);
  return out;
}

/** `{x:Name or Type}_{Event}` made unique against the members of the class. */
export function defaultHandlerName(p: WpfProject, className: string, owner: string, eventName: string): string {
  const base = `${owner}_${eventName.slice(eventName.lastIndexOf('.') + 1)}`;
  const info = p.cs.getType(className);
  const taken = new Set(info ? info.members.map((m) => m.name) : []);
  let name = base;
  for (let i = 2; taken.has(name); i++) name = `${base}${i}`;
  return name;
}
