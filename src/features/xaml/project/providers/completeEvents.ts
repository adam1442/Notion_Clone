import type { XamlElement } from '../../parser/types';
import type { CompletionContributor } from '../../service/contributors';
import { resolveAttribute, resolveElement } from '../../service/resolve';
import type { CompletionEntry } from '../../service/types';
import type { ProjEnv } from '../core/project';
import type { CsMember } from '../csindex/types';
import { defaultHandlerName } from '../eventHandlers';
import { nameOf } from '../xutil';
import { envFor } from './envRegistry';

export interface CreateHandlerArgs {
  docKey: string | undefined;
  className: string;
  handlerName: string;
  argsType: string;
  async: boolean;
}

const lastSeg = (s: string): string => s.slice(s.lastIndexOf('.') + 1).replace(/<.*$/, '');

export function isCompatible(m: CsMember, argsType: string): boolean {
  if (m.kind !== 'method' || m.params.length !== 2) return false;
  const [a, b] = m.params;
  if (!/^(?:System\.)?object\??$/i.test(a.type.trim()) && a.type.trim() !== 'Object') return false;
  const arg = lastSeg(b.type);
  return arg === lastSeg(argsType) || (arg === 'EventArgs' && argsType.endsWith('EventArgs')) || arg === 'RoutedEventArgs';
}

/** Event attribute of a catalog type (`Click` on Button, `Loaded`, `Mouse.MouseEnter`…) → event name + args type. */
export function eventOfAttribute(env: ProjEnv, el: XamlElement, attrName: string): { name: string; args: string } | undefined {
  const info = resolveElement(env.cat, el);
  const attr = el.attributes.find((a) => a.name.full === attrName);
  if (!attr) return undefined;
  const ai = resolveAttribute(env.cat, info, attr);
  if (ai.kind === 'event' && ai.event) return { name: ai.event.name, args: ai.event.def.args };
  return undefined;
}

const eventContributor: CompletionContributor = {
  id: 'wpf.events',
  match: ({ ctx }) => ctx.kind === 'attributeValue' && !ctx.attribute.isNamespaceDecl,
  provide(input): CompletionEntry[] {
    const env = envFor(input.doc, input.catalog);
    const ctx = input.ctx;
    if (!env || ctx.kind !== 'attributeValue') return [];
    const ev = eventOfAttribute(env, ctx.element, ctx.attribute.name.full);
    const cls = env.p.classOf(env.doc);
    if (!ev || !cls) return [];
    const out: CompletionEntry[] = [];
    const methods = env.p.q.membersOf(cls, { inherited: false, kinds: ['method'] });
    for (const mi of methods) {
      const m = mi.member;
      const ok = isCompatible(m, ev.args);
      if (!ok) continue;
      out.push({ label: m.name, kind: 'function', insertText: m.name, detail: `void ${m.name}(object ${m.params[0].name}, ${m.params[1].type} ${m.params[1].name})`, documentation: m.doc || `Existing handler in ${cls.name}`, sortText: `0${m.name}`, range: ctx.range });
    }
    const owner = nameOf(ctx.element) ?? (ctx.element.isPropertyElement ? ctx.element.ownerName : ctx.element.name.local);
    const name = defaultHandlerName(env.p, cls.fullName, owner, ev.name);
    const args: CreateHandlerArgs = { docKey: undefined, className: cls.fullName, handlerName: name, argsType: ev.args, async: /Async$/.test(name) };
    out.push({
      label: `<New> ${name}`, kind: 'snippet', insertText: name, filterText: name, detail: 'Create event handler in code-behind', documentation: `Adds \`private void ${name}(object sender, ${ev.args} e)\` to ${cls.name}.`,
      sortText: '0a', range: ctx.range, command: { id: 'xaml.createHandler', args }, preselect: out.length === 0,
    });
    return out;
  },
};

export const eventContributors: CompletionContributor[] = [eventContributor];
