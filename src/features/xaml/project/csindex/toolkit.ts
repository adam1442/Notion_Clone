import { intern } from './tokenizer';
import type { CsMember, CsType } from './types';

/** `_name` / `m_name` / `name` → `Name` (what the CommunityToolkit.Mvvm generator does). */
export function propertyNameFromField(field: string): string {
  let n = field;
  if (n.startsWith('m_')) n = n.slice(2);
  n = n.replace(/^_+/, '');
  if (!n) return '';
  return n[0].toUpperCase() + n.slice(1);
}

export function commandNameFromMethod(method: string): string {
  const base = method.endsWith('Async') && method.length > 5 ? method.slice(0, -5) : method;
  return `${base}Command`;
}

const hasAttr = (m: CsMember, name: string): boolean => m.attrs.some((a) => a.name === name);
const isTaskType = (t: string): boolean => /^(?:System\.Threading\.Tasks\.)?(?:Task|ValueTask)\b/.test(t);

/** Source-generator emulation: adds `generated` members to the types in one file (idempotent per parse). */
export function applyToolkit(types: CsType[]): void {
  for (const t of types) {
    // a DependencyProperty registration and its CLR wrapper describe one property: keep the declared one
    const declared = new Set(t.members.filter((m) => m.source === 'declared' && m.kind === 'property').map((m) => m.name));
    if (t.members.some((m) => m.source === 'dependency' && declared.has(m.name) && m.kind === 'property')) {
      t.members = t.members.filter((m) => !(m.source === 'dependency' && m.kind === 'property' && declared.has(m.name) && !m.attached));
    }
    const gen: CsMember[] = [];
    const taken = new Set(t.members.map((m) => m.name));
    for (const m of t.members) {
      if (m.source !== 'declared') continue;
      if (m.kind === 'field' && hasAttr(m, 'ObservableProperty')) {
        const name = propertyNameFromField(m.name);
        if (!name || taken.has(name)) continue;
        taken.add(name);
        gen.push(synth(t, m, 'property', name, m.type, true, true));
        // partial hooks: OnNameChanging / OnNameChanged
        for (const hook of [`On${name}Changing`, `On${name}Changed`]) {
          if (!taken.has(hook)) {
            taken.add(hook);
            const h = synth(t, m, 'method', hook, 'void', false, false);
            h.params = [{ type: m.type, name: 'value' }];
            h.access = 'private';
            gen.push(h);
          }
        }
      } else if (m.kind === 'method' && (hasAttr(m, 'RelayCommand') || hasAttr(m, 'AsyncRelayCommand'))) {
        const name = commandNameFromMethod(m.name);
        if (taken.has(name)) continue;
        taken.add(name);
        const ps = m.params.filter((p) => !/CancellationToken$/.test(p.type));
        const isAsync = isTaskType(m.type) || m.isAsync;
        const base = isAsync ? 'IAsyncRelayCommand' : 'IRelayCommand';
        const type = ps.length === 1 ? `${base}<${ps[0].type}>` : base;
        gen.push(synth(t, m, 'property', name, type, true, false));
      }
    }
    for (const g of gen) t.members.push(g);
  }
}

function synth(owner: CsType, from: CsMember, kind: CsMember['kind'], name: string, type: string, canRead: boolean, canWrite: boolean): CsMember {
  return {
    kind, name: intern(name), type: intern(type), access: 'public', isStatic: false, isAbstract: false, isPartial: false, required: false, canRead, canWrite, initOnly: false,
    isAsync: false, attached: false, params: [], attrs: [], doc: from.doc, nameStart: from.nameStart, nameEnd: from.nameEnd, source: 'generated', owner,
  };
}

export const isObservableObjectType = (t: { attrs: { name: string }[] }): boolean => t.attrs.some((a) => a.name === 'ObservableObject' || a.name === 'INotifyPropertyChanged');
