import { makeService } from '../tests/checks/xaml/selfChecksService';
const c = makeService().catalog;
let bad = 0;
for (const t of c.allTypes()) if (c.hasUnknownBase(t)) { console.log('incomplete chain:', t.name, '<-', t.base); bad++; }
console.log('types', c.typeCount, 'incomplete', bad);
const g = c.findType('Grid')!; console.log(JSON.stringify(g.props!.RowDefinitions), JSON.stringify(g.props!.Row));
console.log('Window.ThemeMode', JSON.stringify(c.findType('Window')!.props!.ThemeMode), !!c.findType('Window')!.props!.TaskbarItemInfo);
console.log('Button rodp', c.props(c.findType('Button')!).has('IsPressed'), c.props(c.findType('Button')!).has('IsMouseOver'));
