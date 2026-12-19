import { commandNameFromMethod, propertyNameFromField } from '@/features/xaml/project/csindex/toolkit';
import { addBase, addUsings, appendToBody, declaredMembers, hasAttr, memberIndent, partialEdits, splitLead } from './model';
import { analyzeProperty, hasSetProperty, isClass, providesInpc, type Computed, type Env, type Plan } from './inpc';
import { fmt, indentOfLine, lowerFirst, pluralize, wholeLines, type Edit } from './text';

const GENERATOR_ATTRS = ['ObservableProperty', 'RelayCommand', 'NotifyPropertyChangedFor', 'NotifyCanExecuteChangedFor', 'NotifyDataErrorInfo', 'NotifyPropertyChangedRecipients'];
const NS_MODEL = 'CommunityToolkit.Mvvm.ComponentModel';
const NS_INPUT = 'CommunityToolkit.Mvvm.Input';
const retarget = (g: string): string => (/^\[\s*\w+\s*:/.test(g) ? g : `[property: ${g.slice(1)}`);
const untarget = (g: string): string => g.replace(/^\[\s*property\s*:\s*/, '[');

/** Class-level prerequisites of the toolkit generators: partial, using, base class. */
function toolkitClassEdits(env: Env, ns: string[], summary: string[]): Edit[] {
  const { p, type } = env;
  const edits = partialEdits(p, type);
  if (edits.length) summary.push('Make the class partial');
  if (ns.includes(NS_MODEL) && !providesInpc(type) && !type.bases.length && isClass(type)) { edits.push(addBase(p, type, 'ObservableObject')); summary.push('Derive from ObservableObject'); }
  const u = addUsings(p, ns);
  if (u.length) summary.push(`Add using ${ns.filter((n) => !p.info.usings.some((x) => x.ns === n)).join(', ')}`);
  return [...edits, ...u];
}
const pkg = (env: Env): boolean => !env.p.ctx.toolkit;

export function planToObservable(env: Env): Plan {
  const sh = analyzeProperty(env);
  if (!sh || !sh.hasSetter || sh.initOnly || !isClass(env.type) || (sh.kind === 'full' && !sh.trivial)) return null;
  const { p, type } = env;
  const t = p.ctx.text;
  const eol = p.ctx.eol;
  const field = `_${lowerFirst(sh.name)}`;
  if (field !== sh.field && declaredMembers(type).some((m) => m.name === field)) return null;
  const indent = indentOfLine(t, sh.span.start);
  const { docs, attrs } = splitLead(p, sh.span);
  const lines = [...docs, '[ObservableProperty]', ...sh.extras.map((x) => `[NotifyPropertyChangedFor(nameof(${x}))]`), ...attrs.map(retarget), `private ${sh.type} ${field}${sh.initializer ? ` = ${sh.initializer}` : ''};`];
  const summary = [`Convert ${sh.name} to [ObservableProperty] field ${field}`];
  const edits: Edit[] = [{ start: sh.span.start, end: sh.span.end, text: joinLines(lines, eol, indent) }];
  if (sh.kind === 'full' && sh.fieldSpan) {
    const fr = wholeLines(t, sh.fieldSpan.start, sh.fieldSpan.end);
    edits.push({ start: fr.start, end: fr.end, text: '' });
    if (sh.field !== field) {
      const re = new RegExp(`(?<![\\w@])${sh.field}(?![\\w])`, 'g');
      for (const m of p.masked.slice(type.bodyStart, type.bodyEnd).matchAll(re)) {
        const o = type.bodyStart + (m.index ?? 0);
        if (!(o >= sh.span.start && o < sh.span.end) && !(o >= fr.start && o < fr.end)) edits.push({ start: o, end: o + sh.field!.length, text: field });
      }
      summary.push(`Rename field ${sh.field} → ${field}`);
    }
  }
  edits.push(...toolkitClassEdits(env, [NS_MODEL], summary));
  if (sh.extras.length) summary.push(`Keep notifications: ${sh.extras.join(', ')} → [NotifyPropertyChangedFor]`);
  return { edits, summary, needsPackage: pkg(env) };
}

const joinLines = (lines: string[], eol: string, indent: string): string => lines.map((l, i) => (i === 0 ? l : indent + l)).join(eol);

export function planFromObservable(env: Env): Plan {
  const sp = env.at;
  const m = sp?.member;
  if (!sp || !m || m.kind !== 'field' || !hasAttr(m.attrs, 'ObservableProperty') || !isClass(env.type)) return null;
  if (m.attrs.some((a) => a.name !== 'ObservableProperty' && a.name !== 'NotifyPropertyChangedFor' && /^Notify|^NotifyDataErrorInfo/.test(a.name))) return null;
  const { p, type } = env;
  const t = p.ctx.text;
  const name = propertyNameFromField(m.name);
  if (!name || name === m.name || declaredMembers(type).some((x) => x.name === name)) return null;
  const extras = m.attrs.filter((a) => a.name === 'NotifyPropertyChangedFor').flatMap((a) => [...a.args.matchAll(/(?:nameof\(\s*(\w+)\s*\)|"(\w+)")/g)].map((x) => x[1] ?? x[2]));
  const { docs, attrs } = splitLead(p, sp);
  const keep = attrs.map(untarget).filter((g) => !/^\[\s*(?:ObservableProperty|NotifyPropertyChangedFor)\b/.test(g) || /,/.test(g));
  const init = /^\s*=\s*([\s\S]*?)\s*;$/.exec(t.slice(m.nameEnd, sp.end))?.[1];
  const indent = indentOfLine(t, sp.start);
  const useSet = hasSetProperty(type);
  const body = extras.length
    ? `{\n\tget => ${m.name};\n\tset\n\t{\n\t\tif (SetProperty(ref ${m.name}, value))\n\t\t{\n${extras.map((x) => `\t\t\tOnPropertyChanged(nameof(${x}));`).join('\n')}\n\t\t}\n\t}\n}`
    : useSet ? `{\n\tget => ${m.name};\n\tset => SetProperty(ref ${m.name}, value);\n}`
      : `{\n\tget => ${m.name};\n\tset\n\t{\n\t\tif (!EqualityComparer<${m.type}>.Default.Equals(${m.name}, value))\n\t\t{\n\t\t\t${m.name} = value;\n\t\t\tOnPropertyChanged();\n\t\t}\n\t}\n}`;
  const text = `private ${m.type} ${m.name}${init ? ` = ${init}` : ''};${p.ctx.eol}${p.ctx.eol}${joinLines([...docs, ...keep], p.ctx.eol, indent)}${docs.length + keep.length ? p.ctx.eol + indent : ''}public ${m.type} ${name}${p.ctx.eol}${fmt(body, p.ctx, indent)}`;
  const edits: Edit[] = [{ start: sp.start, end: sp.end, text }, ...(useSet ? [] : addUsings(p, ['System.Collections.Generic']))];
  return { edits, summary: [`Convert [ObservableProperty] ${m.name} to property ${name}${extras.length ? ` (notifies ${extras.join(', ')})` : ''}`] };
}

export function planCommand(env: Env): Plan {
  const sp = env.at;
  const m = sp?.member;
  const { p, type } = env;
  if (!p.ctx.toolkit || !sp || !m || m.kind !== 'method' || m.isStatic || m.isAbstract || m.params.length > 1 || !isClass(type) || hasAttr(m.attrs, 'RelayCommand')) return null;
  if (!/^\s*(?:<[^>]*>)?\s*\(/.test(p.masked.slice(m.nameEnd, m.nameEnd + 60))) return null;
  const cmd = commandNameFromMethod(m.name);
  if (!cmd || declaredMembers(type).some((x) => x.name === cmd)) return null;
  const canName = `Can${m.name.replace(/Async$/, '')}`;
  const can = env.canExecute ? declaredMembers(type).find((x) => (x.kind === 'method' || x.kind === 'property') && x.name === canName && (x.kind === 'property' || x.params.length === m.params.length)) : undefined;
  const summary: string[] = [];
  const attr = `[RelayCommand${can ? `(CanExecute = nameof(${can.name}))` : ''}]`;
  const edits: Edit[] = [{ start: sp.leadEnd, end: sp.leadEnd, text: `${attr}${p.ctx.eol}${indentOfLine(p.ctx.text, sp.leadEnd)}` }, ...toolkitClassEdits(env, [NS_INPUT], summary)];
  return { edits, summary: [`Add ${attr} to ${m.name} (generates ${cmd})`, ...summary] };
}

/** Same method without the toolkit: ICommand property backed by a `RelayCommand` (see planRelayClass). */
export function planCommandPlain(env: Env): Plan {
  const sp = env.at;
  const m = sp?.member;
  if (env.p.ctx.toolkit || !sp || !m || m.kind !== 'method' || m.isStatic || m.isAbstract || m.params.length > 1 || !isClass(env.type)) return null;
  if (!/^\s*(?:<[^>]*>)?\s*\(/.test(env.p.masked.slice(m.nameEnd, m.nameEnd + 60))) return null;
  const { p, type } = env;
  const cmd = commandNameFromMethod(m.name);
  const field = `_${lowerFirst(cmd)}`;
  if (!cmd || declaredMembers(type).some((x) => x.name === cmd || x.name === field)) return null;
  const isAsync = m.isAsync || /^(?:System\.Threading\.Tasks\.)?Task\b/.test(m.type);
  const canName = `Can${m.name.replace(/Async$/, '')}`;
  const can = env.canExecute ? declaredMembers(type).find((x) => (x.kind === 'method' || x.kind === 'property') && x.name === canName) : undefined;
  const arg = m.params.length ? `(${m.params[0].type})p!` : '';
  const call = `${m.name}(${arg})`;
  const exec = `${m.params.length ? 'p' : '_'} => ${isAsync ? `_ = ${call}` : call}`;
  const canText = can ? `, ${m.params.length ? 'p' : '_'} => ${can.kind === 'property' ? can.name : `${can.name}(${can.params.length ? arg : ''})`}` : '';
  const q = p.ctx.nullable ? '?' : '';
  const block = `private ICommand${q} ${field};\npublic ICommand ${cmd} => ${field} ??= new RelayCommand(${exec}${canText});`;
  const edits = [appendToBody(p, type, fmt(block, p.ctx, memberIndent(p, type))), ...addUsings(p, ['System.Windows.Input'])];
  return { edits, summary: [`Add ICommand property ${cmd} calling ${m.name}${can ? ` with CanExecute ${can.name}` : ''}`, 'Requires a RelayCommand class (use “Create RelayCommand class” if the project has none)'] };
}

export function planRelayClass(env: Env): Plan {
  const m = env.at?.member;
  const { p, type } = env;
  if (p.ctx.toolkit || !m || m.kind !== 'method') return null;
  const dir = p.ctx.path.replace(/[\\/][^\\/]*$/, '');
  const q = p.ctx.nullable ? '?' : '';
  const cls = [
    'public class RelayCommand : ICommand', '{',
    `\tprivate readonly Action<object${q}> _execute;`, `\tprivate readonly Predicate<object${q}>${q} _canExecute;`, '',
    `\tpublic RelayCommand(Action<object${q}> execute, Predicate<object${q}>${q} canExecute = null)`, '\t{', '\t\t_execute = execute ?? throw new ArgumentNullException(nameof(execute));', '\t\t_canExecute = canExecute;', '\t}', '',
    `\tpublic event EventHandler${q} CanExecuteChanged`, '\t{', '\t\tadd => CommandManager.RequerySuggested += value;', '\t\tremove => CommandManager.RequerySuggested -= value;', '\t}', '',
    `\tpublic bool CanExecute(object${q} parameter) => _canExecute?.Invoke(parameter) ?? true;`, `\tpublic void Execute(object${q} parameter) => _execute(parameter);`,
    '\tpublic void RaiseCanExecuteChanged() => CommandManager.InvalidateRequerySuggested();', '}',
  ];
  const lines = ['using System;', 'using System.Windows.Input;', '', ...(type.ns ? [`namespace ${type.ns}`, '{', ...cls.map((l) => (l ? `\t${l}` : l)), '}'] : cls), ''];
  const text = lines.map((l) => l.replace(/^\t+/, (t) => p.ctx.indent.repeat(t.length))).join(p.ctx.eol);
  return { edits: [], summary: [`Create ${dir}/RelayCommand.cs (class RelayCommand : ICommand in ${type.ns || 'the global namespace'})`], newFile: { path: `${dir}/RelayCommand.cs`, text } };
}

export function planCollection(env: Env): Plan {
  const { p, type, sel } = env;
  if (sel.end <= sel.start || !isClass(type)) return null;
  const raw = p.ctx.text.slice(sel.start, sel.end).trim();
  if (!/^[A-Za-z_][\w.]*(?:<[^<>]*(?:<[^<>]*>[^<>]*)*>)?\??$/.test(raw) || /^(?:var|void|new|return|public|private|class)$/.test(raw)) return null;
  const simple = raw.replace(/<.*$/, '').replace(/\?$/, '').split('.').pop() ?? raw;
  const name = pluralize(simple.replace(/^I(?=[A-Z])/, ''));
  if (declaredMembers(type).some((m) => m.name === name)) return null;
  const block = `public ObservableCollection<${raw}> ${name} { get; } = new ObservableCollection<${raw}>();`;
  return { edits: [appendToBody(p, type, fmt(block, p.ctx, memberIndent(p, type))), ...addUsings(p, ['System.Collections.ObjectModel'])], summary: [`Add ObservableCollection<${raw}> property ${name}`] };
}

export function planPartial(env: Env): Plan {
  const { p, type } = env;
  const uses = hasAttr(type.attrs, 'ObservableObject', 'INotifyPropertyChanged', 'ObservableRecipient') || declaredMembers(type).some((m) => hasAttr(m.attrs, ...GENERATOR_ATTRS));
  if (!uses || type.isPartial) return null;
  const edits = partialEdits(p, type);
  return edits.length ? { edits, summary: ['Add the partial modifier (source generators need it)'] } : null;
}
