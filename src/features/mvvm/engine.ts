import { enclosingType, parseCtx, spansOf, type Parsed, type Span } from './model';
import { planConvertProperty, planImplement, planToAuto, type Computed, type Env, type Plan } from './inpc';
import { planCollection, planCommand, planCommandPlain, planFromObservable, planPartial, planRelayClass, planToObservable } from './toolkit';
import type { RefactorCtx } from './text';

export interface Offer { id: string; title: string; multi: boolean; needsPackage: boolean }
export interface Options { canExecute?: boolean }

interface Def { id: string; title: string; plan(env: Env): Plan }
const PKG = ' (adds CommunityToolkit.Mvvm package)';
const DEFS: Def[] = [
  { id: 'inpc.implement', title: 'Implement INotifyPropertyChanged', plan: planImplement },
  { id: 'inpc.convertProperty', title: 'Convert to INPC property (backing field + SetProperty)', plan: planConvertProperty },
  { id: 'inpc.toAuto', title: 'Convert to auto-property', plan: planToAuto },
  { id: 'toolkit.toObservable', title: 'Convert to [ObservableProperty]', plan: planToObservable },
  { id: 'toolkit.fromObservable', title: 'Convert [ObservableProperty] to property', plan: planFromObservable },
  { id: 'command.create', title: 'Create [RelayCommand] from method', plan: planCommand },
  { id: 'command.createPlain', title: 'Create ICommand property from method', plan: planCommandPlain },
  { id: 'command.relayClass', title: 'Create RelayCommand class (RelayCommand.cs)', plan: planRelayClass },
  { id: 'collection.create', title: 'Generate ObservableCollection property', plan: planCollection },
  { id: 'partial.add', title: 'Add partial modifier to class', plan: planPartial },
];

/** Member whose declaration contains `off` (methods and ctors: header only, so lightbulbs do not follow every body line). */
function memberAt(p: Parsed, spans: Span[], off: number): Span | undefined {
  return spans.find((s) => {
    if (off < s.start || off > s.end) return false;
    if (s.member.kind !== 'method' && s.member.kind !== 'ctor') return true;
    const brace = p.masked.indexOf('{', s.member.nameEnd);
    const arrow = p.masked.indexOf('=>', s.member.nameEnd);
    const limit = Math.min(brace < 0 ? s.end : brace, arrow < 0 ? s.end : arrow, s.end);
    return off <= limit;
  });
}

export function makeEnv(ctx: RefactorCtx, selStart: number, selEnd: number, o: Options = {}): Env | null {
  const p = parseCtx(ctx);
  if (!p) return null;
  const type = enclosingType(p, selStart);
  if (!type) return null;
  const spans = spansOf(p, type);
  return { p, type, spans, at: memberAt(p, spans, selStart), sel: { start: selStart, end: selEnd }, canExecute: o.canExecute !== false };
}

const isComputed = (x: Plan): x is Computed => !!x && !('error' in x);

export function listOffers(ctx: RefactorCtx, selStart: number, selEnd: number, o: Options = {}): Offer[] {
  const env = makeEnv(ctx, selStart, selEnd, o);
  if (!env) return [];
  const out: Offer[] = [];
  for (const d of DEFS) {
    let r: Plan;
    try { r = d.plan(env); } catch { r = null; }
    if (!isComputed(r)) continue;
    out.push({ id: d.id, title: d.title + (r.needsPackage ? PKG : ''), multi: r.edits.length > 1 || r.summary.length > 1 || !!r.newFile, needsPackage: !!r.needsPackage });
  }
  return out;
}

export function compute(ctx: RefactorCtx, id: string, selStart: number, selEnd: number, o: Options = {}): Computed | { error: string } {
  const env = makeEnv(ctx, selStart, selEnd, o);
  const def = DEFS.find((d) => d.id === id);
  if (!env || !def) return { error: 'The code at the caret could not be analyzed.' };
  const r = def.plan(env);
  return r ?? { error: 'This refactoring no longer applies at the caret (already applied?).' };
}
