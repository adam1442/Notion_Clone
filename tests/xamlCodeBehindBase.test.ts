/**
 * A code-behind written as `public partial class X` (the base lives in the generated .g.cs, which is not indexed) takes
 * its base type from the root element of the XAML file whose x:Class matches.
 */
import { describe, expect, it } from 'vitest';
import { buildProject, ROOT, session, withCaret, type Session } from './checks/xaml/project/harness';

const P = 'xmlns="http://schemas.microsoft.com/winfx/2006/xaml/presentation" xmlns:x="http://schemas.microsoft.com/winfx/2006/xaml"';
const CTRL = 'xmlns:c="clr-namespace:WpfDemo.Controls"';
const CLS = 'x:Class="WpfDemo.Controls.AreaHeader"';
const code = (bases = ''): string => `namespace WpfDemo.Controls { public partial class AreaHeader ${bases} { public int Mine { get; set; } } }`;
const CARD = 'namespace WpfDemo.Controls { public class CardBase : System.Windows.Controls.UserControl { public double Elevation { get; set; } } }';

const view = (body: string): { text: string; offset: number } => withCaret(`<UserControl ${P} ${CTRL}>\n  ${body}\n</UserControl>`);
function complete(s: Session, body: string): string[] {
  const { text, offset } = view(body);
  return s.svc.complete(s.doc('Views/V.xaml', text), offset).map((e) => e.label);
}
function diagnose(s: Session, body: string): string[] {
  const { text } = view(`${body}|`);
  return s.svc.diagnose(s.doc('Views/V.xaml', text)).filter((d) => d.code !== 'xaml.unusedPrefix').map((d) => d.message);
}
const make = (xaml: string | undefined, extra: Record<string, string> = {}, bases = ''): Session =>
  session(buildProject({ 'Controls/AreaHeader.xaml.cs': code(bases), ...(xaml ? { 'Controls/AreaHeader.xaml': xaml } : {}), ...extra }));

const expectInherited = (s: Session): void => {
  expect(complete(s, '<c:AreaHeader |/>')).toEqual(expect.arrayContaining(['Mine', 'Width', 'Margin', 'Background']));
};

describe('implicit base from the XAML root', () => {
  it('unprefixed root', () => expectInherited(make(`<UserControl ${P} ${CLS}/>`)));
  it('explicitly prefixed framework root', () => expectInherited(make(`<w:UserControl xmlns:w="http://schemas.microsoft.com/winfx/2006/xaml/presentation" xmlns:x="http://schemas.microsoft.com/winfx/2006/xaml" ${CLS}/>`)));
  it('a comment mentioning x:Class before the root', () => expectInherited(make(`<!-- <Window x:Class="Nope"/> -->\n<UserControl ${P}\n ${CLS}/>`)));
  it('custom base class as the root', () => {
    const s = make(`<c:CardBase ${P} ${CTRL} ${CLS}/>`, { 'Controls/CardBase.cs': CARD });
    expectInherited(s);
    expect(complete(s, '<c:AreaHeader |/>')).toContain('Elevation');
  });
  it('only interfaces declared', () => expectInherited(make(`<UserControl ${P} ${CLS}/>`, {}, ': System.ComponentModel.INotifyPropertyChanged')));
  it('a class deriving from the code-behind class inherits too', () => {
    const s = make(`<UserControl ${P} ${CLS}/>`, { 'Controls/Sub.cs': 'namespace WpfDemo.Controls { public class Sub : AreaHeader { } }' });
    expect(complete(s, '<c:Sub |/>')).toEqual(expect.arrayContaining(['Mine', 'Width']));
  });
  it('unknown XAML (not indexed): no false "unknown member" warnings', () => {
    const s = make(undefined);
    expect(diagnose(s, '<c:AreaHeader Width="1" Margin="2"/>')).toEqual([]);
  });
  it('binding paths see inherited members', () => {
    const s = make(`<UserControl ${P} ${CLS}/>`);
    const info = s.p.q.findType('WpfDemo.Controls.AreaHeader')!;
    expect(s.p.q.inheritsFrom(info, 'UserControl')).toBe(true);
    expect(s.p.q.isOpen(info) || !!s.p.q.findMember(info, 'ActualWidth')).toBe(true);
  });
  it('follows a later change of the root element', () => {
    const s = make(`<UserControl ${P} ${CLS}/>`);
    expect(complete(s, '<c:AreaHeader |/>')).not.toContain('ResizeMode');
    s.p.setXaml(`${ROOT}/Controls/AreaHeader.xaml`, `<Window ${P} ${CLS}/>`);
    expect(complete(s, '<c:AreaHeader |/>')).toContain('ResizeMode');
  });
});
