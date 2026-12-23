import { memberBType } from '../../project/core/bindingPath';
import { markupOf, resolveBinding } from '../../project/core/dataContext';
import type { TypeInfo } from '../../project/csindex/types';
import { parseCs } from '../../project/csindex/parser';
import { handlerTarget } from '../../project/eventHandlers';
import type { Change, Plan, RefactorAction, RefCtx } from './types';
import { attrAtCaret, indentOf, lineStartOf } from './util';

const GUESS: Record<string, string> = {
  Text: 'string', Title: 'string', Header: 'string', ToolTip: 'string', Content: 'string', Tag: 'object?',
  IsChecked: 'bool?', IsEnabled: 'bool', IsReadOnly: 'bool', IsSelected: 'bool', IsExpanded: 'bool', IsEditable: 'bool', Visibility: 'bool',
  Value: 'double', Maximum: 'double', Minimum: 'double', Width: 'double', Height: 'double', FontSize: 'double', Opacity: 'double',
  SelectedIndex: 'int', SelectedItem: 'object?', SelectedValue: 'object?', DataContext: 'object?', ItemsSource: 'System.Collections.ObjectModel.ObservableCollection<object>',
  Background: 'System.Windows.Media.Brush', Foreground: 'System.Windows.Media.Brush', Command: 'System.Windows.Input.ICommand', Source: 'object?',
};

interface Missing {
  info: TypeInfo;
  name: string;
  last: boolean;
  prop: string;
}

function missingSegment(ctx: RefCtx): Missing | null {
  const env = ctx.env;
  const a = attrAtCaret(ctx);
  if (!env || !a) return null;
  const ext = markupOf(a);
  if (!ext || ext.name.replace(/^.*:/, '') !== 'Binding') return null;
  const r = resolveBinding(env, a.element, ext);
  if (!r.walk || r.walk.failedAt < 0 || !r.src.bt) return null;
  const k = r.walk.failedAt;
  let bt = r.src.bt;
  for (let i = 0; i < k; i++) {
    const e = r.walk.steps[i].entry;
    const next = e ? memberBType(env, bt, e) : undefined;
    if (!next) return null;
    bt = next;
  }
  if (bt.kind !== 'cs' || !bt.ty.info) return null;
  const seg = r.segs[k];
  if (seg.index || !/^[\p{L}_][\p{L}\p{Nd}_]*$/u.test(seg.name)) return null;
  return { info: bt.ty.info, name: seg.name, last: k === r.segs.length - 1, prop: a.name.local };
}

const hasAttr = (info: TypeInfo, re: RegExp): boolean => info.members.some((m) => m.attrs.some((at) => re.test((at as { name?: string }).name ?? '')));

/** Member text (unindented lines) in the style of the target view-model. */
export function memberLines(ctx: RefCtx, m: Missing, unit: string): { lines: string[]; note?: string } {
  const env = ctx.env!;
  const { info, name } = m;
  const type = m.last ? (GUESS[m.prop] ?? 'object') : 'object';
  const toolkit = hasAttr(info, /^(?:ObservableProperty|RelayCommand)$/) || info.bases.some((b) => /ObservableObject|ObservableRecipient|ObservableValidator/.test(b));
  const fieldStyle = info.members.some((x) => x.kind === 'field' && /^_/.test(x.name)) || !info.members.some((x) => x.kind === 'field') ? '_' : '';
  const field = `${fieldStyle}${name[0].toLowerCase()}${name.slice(1)}`;
  const all = env.p.q.membersOfAll(info).members.map((x) => x.member.name);
  if (m.prop === 'Command' && m.last) {
    if (toolkit && info.isPartial && /Command$/.test(name) && name.length > 7) return { lines: ['[RelayCommand]', `private void ${name.slice(0, -7)}()`, '{', `${unit}// TODO: implement`, '}'] };
    return { lines: [`public System.Windows.Input.ICommand ${name} { get; set; }`] };
  }
  if (type.startsWith('System.Collections.ObjectModel.')) {
    if (toolkit && info.isPartial) return { lines: ['[ObservableProperty]', `private ${type} ${field} = new();`] };
    return { lines: [`public ${type} ${name} { get; } = new();`] };
  }
  if (toolkit && info.isPartial) return { lines: ['[ObservableProperty]', `private ${type} ${field};`] };
  const raise = ['OnPropertyChanged', 'RaisePropertyChanged', 'NotifyPropertyChanged'].find((n) => all.includes(n));
  if (all.includes('SetProperty')) {
    return { lines: [`private ${type} ${field};`, `public ${type} ${name}`, '{', `${unit}get => ${field};`, `${unit}set => SetProperty(ref ${field}, value);`, '}'] };
  }
  if (raise) {
    return { lines: [`private ${type} ${field};`, `public ${type} ${name}`, '{', `${unit}get => ${field};`, `${unit}set`, `${unit}{`, `${unit}${unit}if (Equals(${field}, value)) return;`, `${unit}${unit}${field} = value;`, `${unit}${unit}${raise}(nameof(${name}));`, `${unit}}`, '}'] };
  }
  return { lines: [`public ${type} ${name} { get; set; }`], note: toolkit && !info.isPartial ? 'Make the class partial to use [ObservableProperty].' : undefined };
}

/** Appends member `lines` to the (hand-written part of the) class `info` and returns the C# change, or null when its file cannot be located. */
export async function vmInsertChange(ctx: RefCtx, info: TypeInfo, lines: string[]): Promise<Change | null> {
  const project = ctx.project;
  if (!project || !ctx.readText) return null;
  const part = handlerTarget(project, info.fullName);
  if (!part) return null;
  const text = await ctx.readText(part.file);
  if (text === undefined) return null;
  const fi = parseCs(part.file, text, 'plan');
  const t = fi.types.find((x) => x.fullName === info.fullName && x.bodyStart >= 0);
  if (!t) return null;
  const eol = text.includes('\r\n') ? '\r\n' : '\n';
  const declIndent = indentOf(text, t.nameStart);
  const unit = text.includes('\n\t') && !text.includes('\n  ') ? '\t' : ctx.unit.includes('\t') ? '\t' : '    ';
  const mi = declIndent + unit;
  const body = lines.map((l) => (l ? mi + l : l)).join(eol);
  const closeLine = lineStartOf(text, t.bodyEnd);
  const blank = t.members.length ? eol : '';
  return /^[ \t]*$/.test(text.slice(closeLine, t.bodyEnd))
    ? { path: part.file, start: closeLine, end: closeLine, text: `${blank}${body}${eol}` }
    : { path: part.file, start: t.bodyEnd, end: t.bodyEnd, text: `${eol}${body}${eol}${declIndent}` };
}

/** Does the view-model use CommunityToolkit.Mvvm generators (so `[RelayCommand]`/`[ObservableProperty]` are the house style)? */
export const usesToolkit = (info: TypeInfo): boolean => hasAttr(info, /^(?:ObservableProperty|RelayCommand)$/) || info.bases.some((b) => /ObservableObject|ObservableRecipient|ObservableValidator/.test(b));

/** C# lines of a command named `name` (`SaveCommand`) in the style of the view-model. */
export function commandLines(info: TypeInfo, name: string, unit: string): { lines: string[]; note?: string } {
  const base = name.replace(/Command$/, '') || name;
  if (usesToolkit(info) && info.isPartial) return { lines: ['[RelayCommand]', `private void ${base}()`, '{', `${unit}// TODO: implement`, '}'] };
  return { lines: [`public System.Windows.Input.ICommand ${name} { get; set; }`], note: usesToolkit(info) && !info.isPartial ? 'Make the class partial to use [RelayCommand].' : undefined };
}

export const CREATE_VM_PROPERTY: RefactorAction = {
  id: 'xaml.createViewModelProperty',
  title: 'Create property in ViewModel',
  kind: 'quickfix',
  available: (ctx) => {
    const m = missingSegment(ctx);
    return !!m && !(m.prop === 'Command' && m.last);
  },
  async plan(ctx): Promise<Plan | null> {
    const m = missingSegment(ctx);
    if (!m) return null;
    const gen = memberLines(ctx, m, ctx.unit.includes('\t') ? '\t' : '    ');
    const change = await vmInsertChange(ctx, m.info, gen.lines);
    if (!change) return null;
    return { changes: [change], message: `Created ${m.name} in ${m.info.name}`, warnings: gen.note ? [gen.note] : undefined };
  },
};

export const CREATE_VM_COMMAND: RefactorAction = {
  id: 'xaml.createViewModelCommand',
  title: 'Create command in ViewModel',
  kind: 'quickfix',
  available: (ctx) => {
    const m = missingSegment(ctx);
    return !!m && m.prop === 'Command' && m.last;
  },
  async plan(ctx): Promise<Plan | null> {
    const m = missingSegment(ctx);
    if (!m) return null;
    const gen = commandLines(m.info, m.name, ctx.unit.includes('\t') ? '\t' : '    ');
    const change = await vmInsertChange(ctx, m.info, gen.lines);
    if (!change) return null;
    return { changes: [change], message: `Created command ${m.name} in ${m.info.name}`, warnings: gen.note ? [gen.note] : undefined };
  },
};
