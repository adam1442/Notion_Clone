import { namespaceScope } from '../../parser/queries';
import { dataContextAt } from '../../project/core/dataContext';
import type { TypeInfo } from '../../project/csindex/types';
import { addRootAttributes } from './xmlns';
import type { Change, Plan, RefactorAction, RefCtx } from './types';
import { NS_X } from './util';

const NS_D = 'http://schemas.microsoft.com/expression/blend/2008';
const NS_MC = 'http://schemas.openxmlformats.org/markup-compatibility/2006';

/** The ViewModel type inferred from the code-behind of a document without `d:DataContext`. */
function inferredVm(ctx: RefCtx): TypeInfo | null {
  const root = ctx.doc.root;
  if (!root || !ctx.env || root.attributes.some((a) => a.name.full === 'd:DataContext')) return null;
  const dc = dataContextAt(ctx.env, root);
  if (dc.kind !== 'codebehind' || !dc.bt || dc.bt.kind !== 'cs' || !dc.bt.ty.info) return null;
  return dc.bt.ty.info;
}

export const ADD_DESIGN_DATACONTEXT: RefactorAction = {
  id: 'xaml.addDesignDataContext',
  title: 'Add d:DataContext (design-time ViewModel)',
  kind: 'quickfix',
  available: (ctx) => !!inferredVm(ctx),
  plan(ctx): Plan | null {
    const vm = inferredVm(ctx);
    const root = ctx.doc.root;
    if (!vm || !root) return null;
    const scope = namespaceScope(root);
    const find = (uri: string): string | undefined => [...scope].find(([p, u]) => p && (u === uri || u.startsWith(`${uri};`)))?.[0];
    const items: { name: string; value: string }[] = [];
    let mc = find(NS_MC);
    if (!mc) {
      mc = 'mc';
      items.push({ name: 'xmlns:mc', value: NS_MC });
    }
    let d = find(NS_D);
    if (!d) {
      d = 'd';
      items.push({ name: 'xmlns:d', value: NS_D });
    }
    let vmPrefix = find(`clr-namespace:${vm.ns}`);
    if (!vmPrefix) {
      const cls = root.attributes.find((a) => a.name.full === 'x:Class')?.value ?? '';
      vmPrefix = !scope.has('local') && cls.startsWith(`${vm.ns}.`) ? 'local' : 'vm';
      items.push({ name: `xmlns:${vmPrefix}`, value: `clr-namespace:${vm.ns}` });
    }
    const changes: Change[] = [];
    const ign = root.attributes.find((a) => a.name.full === `${mc}:Ignorable`);
    if (!ign) items.push({ name: `${mc}:Ignorable`, value: d });
    else if (!ign.value.split(/\s+/).includes(d)) changes.push({ path: ctx.path, start: ign.valueRange.start, end: ign.valueRange.end, text: `${ign.value.trim()} ${d}`.trim() });
    items.push({ name: `${d}:DataContext`, value: `{${d}:DesignInstance Type=${vmPrefix}:${vm.name}, IsDesignTimeCreatable=False}` });
    const add = addRootAttributes(ctx, items);
    if (add) changes.push(add);
    void NS_X;
    return { changes, message: `Added d:DataContext for ${vm.name}` };
  },
};
