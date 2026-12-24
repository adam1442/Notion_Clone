/**
 * IntelliSense for project UserControls and custom controls: C# index types must behave like built-in catalog types.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import type { Catalog } from '@/features/xaml/catalog/catalog';
import type { CatalogType } from '@/features/xaml/catalog/schema';
import { definitions, symbolAt } from '@/features/xaml/project/providers/navigation';
import { buildProject, ROOT, session, withCaret, type Session } from './checks/xaml/project/harness';

const NS = 'xmlns="http://schemas.microsoft.com/winfx/2006/xaml/presentation" xmlns:x="http://schemas.microsoft.com/winfx/2006/xaml" xmlns:ctrl="clr-namespace:WpfDemo.Controls" xmlns:lib="clr-namespace:Lib.Widgets;assembly=Lib"';

const HEADER = `using System;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Markup;
using System.Windows.Media;
namespace WpfDemo.Controls
{
    public enum HeaderMode { Compact, Wide }
    /// <summary>A clashing name.</summary>
    public enum Visibility { Shown, Gone }

    /// <summary>Header of an area.</summary>
    [ContentProperty("Body")]
    public partial class AreaHeader : UserControl
    {
        /// <summary>Layout mode.</summary>
        public HeaderMode Mode { get; set; }
        public bool IsPinned { get; set; }
        public Brush Accent { get; set; }
        public object Body { get; set; }
        public Visibility Extra { get; set; }
        [Obsolete] public string OldTitle { get; set; }
        public int ReadOnlyCount { get; }
        private string Secret { get; set; }
        /// <summary>Raised on close.</summary>
        public event EventHandler<EventArgs> Closed;

        public static readonly RoutedEvent PinnedEvent = EventManager.RegisterRoutedEvent("Pinned", RoutingStrategy.Bubble, typeof(RoutedEventHandler), typeof(AreaHeader));

        /// <summary>Weight of any element.</summary>
        public static readonly DependencyProperty WeightProperty =
            DependencyProperty.RegisterAttached("Weight", typeof(HeaderMode), typeof(AreaHeader), new PropertyMetadata(HeaderMode.Wide));
        public static HeaderMode GetWeight(DependencyObject d) => (HeaderMode)d.GetValue(WeightProperty);
        public static void SetWeight(DependencyObject d, HeaderMode v) => d.SetValue(WeightProperty, v);

        private static readonly DependencyPropertyKey HasBodyKey = DependencyProperty.RegisterReadOnly("HasBody", typeof(bool), typeof(AreaHeader), new PropertyMetadata(false));
    }

    public class Chip : Control
    {
        public static readonly DependencyProperty GapProperty = DependencyProperty.Register(nameof(Gap), typeof(Thickness), typeof(Chip));
        public Thickness Gap { get => (Thickness)GetValue(GapProperty); set => SetValue(GapProperty, value); }
    }
    public class BaseCard : ContentControl { public double Elevation { get; set; } }
    public class FancyCard : BaseCard { public bool Glow { get; set; } }
    public class Mystery : ThirdParty.MagicControl { public bool Known { get; set; } }
    public class Lookalike : Vendor.Ui.Window { }
}
`;

const LIB = `namespace Lib.Widgets
{
    public enum Tone { Soft, Loud }
    public class Meter : System.Windows.Controls.Control { public Tone Tone { get; set; } }
}
`;

const FILES = { 'Controls/AreaHeader.cs': HEADER, '../Lib/Meter.cs': LIB };
const make = (): Session => session(buildProject(FILES, { refs: [{ root: 'C:/Demo/src/Lib', assembly: 'Lib' }] }));

let s: Session;
beforeAll(() => {
  s = make();
});

const view = (body: string): { text: string; offset: number } => withCaret(`<UserControl ${NS}>\n  ${body}\n</UserControl>`);
function complete(body: string, on: Session = s): string[] {
  const { text, offset } = view(body);
  return on.svc.complete(on.doc('Views/V.xaml', text), offset).map((e) => e.label);
}
function diagnose(body: string, on: Session = s): string[] {
  const { text } = view(body.includes('|') ? body : `${body}|`);
  return on.svc.diagnose(on.doc('Views/V.xaml', text)).filter((d) => d.code !== 'xaml.unusedPrefix').map((d) => d.message);
}
function hover(body: string): string {
  const { text, offset } = view(body);
  return s.svc.hover(s.doc('Views/V.xaml', text), offset)?.markdown ?? '';
}

describe('values', () => {
  it('own enum, bool, Brush', () => {
    expect(complete('<ctrl:AreaHeader Mode="|"/>')).toEqual(expect.arrayContaining(['Compact', 'Wide']));
    expect(complete('<ctrl:AreaHeader IsPinned="|"/>')).toEqual(expect.arrayContaining(['True', 'False']));
    expect(complete('<ctrl:AreaHeader Accent="|"/>')).toContain('Red');
  });
  it('inherited enum properties', () => {
    expect(complete('<ctrl:AreaHeader HorizontalAlignment="|"/>')).toContain('Stretch');
    expect(complete('<ctrl:AreaHeader Visibility="|"/>')).toContain('Collapsed');
  });
  it('a project enum named like a WPF enum overwrites nothing', () => {
    expect(complete('<ctrl:AreaHeader Extra="|"/>')).toEqual(expect.arrayContaining(['Shown', 'Gone']));
    expect(complete('<Button Visibility="|"/>')).toContain('Collapsed');
    expect(complete('<Button Visibility="|"/>')).not.toContain('Gone');
  });
});

describe('setters and triggers', () => {
  for (const tt of ['ctrl:AreaHeader', '{x:Type ctrl:AreaHeader}']) {
    it(`Setter Property with TargetType="${tt}"`, () => {
      const got = complete(`<Style TargetType="${tt}"><Setter Property="|"/></Style>`);
      expect(got).toEqual(expect.arrayContaining(['Mode', 'Accent', 'Width', 'ctrl:AreaHeader.Weight']));
    });
  }
  it('Setter Value and Trigger', () => {
    expect(complete('<Style TargetType="ctrl:AreaHeader"><Setter Property="Mode" Value="|"/></Style>')).toContain('Compact');
    expect(complete('<Style TargetType="ctrl:AreaHeader"><Setter Property="ctrl:AreaHeader.Weight" Value="|"/></Style>')).toContain('Wide');
    expect(complete('<Style TargetType="ctrl:AreaHeader"><Style.Triggers><Trigger Property="|"/></Style.Triggers></Style>')).toEqual(expect.arrayContaining(['IsPinned', 'HasBody']));
  });
});

describe('attributes and property elements', () => {
  it('own and inherited attributes, once each', () => {
    const got = complete('<ctrl:AreaHeader |/>');
    for (const n of ['Mode', 'IsPinned', 'Accent', 'Width', 'Margin', 'Closed', 'Pinned', 'Loaded']) expect(got.filter((l) => l === n), n).toHaveLength(1);
    for (const n of ['Secret', 'ReadOnlyCount', 'HasBody', 'Weight']) expect(got).not.toContain(n);
  });
  it('property elements', () => {
    expect(complete('<ctrl:AreaHeader><ctrl:AreaHeader.|</ctrl:AreaHeader>')).toEqual(expect.arrayContaining(['ctrl:AreaHeader.Accent', 'ctrl:AreaHeader.Body', 'ctrl:AreaHeader.Resources']));
  });
  it('own attached property on another element', () => {
    expect(complete('<Button |/>')).toContain('ctrl:AreaHeader.Weight');
    expect(complete('<Button ctrl:AreaHeader.Weight="|"/>')).toEqual(expect.arrayContaining(['Compact', 'Wide']));
    expect(diagnose('<Button ctrl:AreaHeader.Weight="Zzz"/>').join()).toContain("'Zzz'");
    expect(diagnose('<Button ctrl:AreaHeader.Weight="Wide"/>')).toEqual([]);
  });
});

describe('diagnostics', () => {
  it('reports bad values and unknown members', () => {
    expect(diagnose('<ctrl:AreaHeader Mode="Zzz"/>').join()).toContain("'Zzz'");
    expect(diagnose('<ctrl:AreaHeader Nope="1"/>').join()).toContain("'Nope'");
    expect(diagnose('<ctrl:AreaHeader Width="abc"/>').join()).toContain("'abc'");
  });
  it('accepts valid markup', () => {
    expect(diagnose('<ctrl:AreaHeader Mode="wide" IsPinned="True" Accent="Red" Width="10" Closed="OnClosed" Pinned="OnPinned"/>').filter((m) => !m.includes('handler'))).toEqual([]);
    expect(diagnose('<ctrl:AreaHeader Mode="1"/>')).toEqual([]);
  });
  it('stays quiet about members when a base is unresolved', () => {
    expect(diagnose('<ctrl:Mystery Nope="1" Known="True"/>')).toEqual([]);
    expect(diagnose('<ctrl:Lookalike Nope="1"/>')).toEqual([]);
  });
});

describe('hover', () => {
  it('describes own members with XML docs', () => {
    expect(hover('<ctrl:AreaHeader Mo|de="Wide"/>')).toContain('Layout mode.');
    expect(hover('<ctrl:AreaHeader Clo|sed="X"/>')).toContain('Raised on close.');
  });
  it('flags [Obsolete]', () => {
    const { text, offset } = view('<ctrl:AreaHeader |/>');
    expect(s.svc.complete(s.doc('Views/V.xaml', text), offset).find((e) => e.label === 'OldTitle')?.deprecated).toBe(true);
  });
  it('highlights own members like built-in ones', () => {
    const { text } = view('<ctrl:AreaHeader Mode="Wide" Nope="1"|/>');
    const doc = s.doc('Views/V.xaml', text);
    const at = doc.lineIndex.positionAt(text.indexOf('Mode'));
    const tokens = s.svc.semanticTokens(doc);
    expect(tokens.find((t) => t.line === at.line && t.start === at.col)?.type).toBe('property');
  });
});

describe('navigation and handlers', () => {
  it('goes to the definition of a referenced library type', () => {
    const { text, offset } = view('<lib:Me|ter/>');
    const env = s.env('Views/V.xaml', text);
    const sym = symbolAt(env, offset);
    expect(sym ? definitions(env, sym)[0].path : '').toMatch(/Lib\/Meter\.cs$/);
  });
  it('project events are events for the handler diagnostics', () => {
    const e = make();
    e.p.setCs(`${ROOT}/Views/V.xaml.cs`, 'namespace WpfDemo { public partial class V : System.Windows.Controls.UserControl { } }', '1');
    const { text } = view('<ctrl:AreaHeader x:Name="h" Closed="Missing"|/>');
    const doc = e.svc.parse(text.replace('<UserControl ', '<UserControl x:Class="WpfDemo.V" '), 7, `${ROOT}/Views/V.xaml`);
    expect(e.svc.diagnose(doc).some((d) => d.code === 'wpf.handlerMissing')).toBe(true);
  });
});

describe('kinds of project types', () => {
  it('Control-derived custom control', () => {
    expect(complete('<ctrl:Chip |/>')).toEqual(expect.arrayContaining(['Gap', 'Background', 'Template']));
    expect(diagnose('<ctrl:Chip Gap="x"/>').join()).toContain('Thickness');
  });
  it('two-level custom inheritance', () => {
    expect(complete('<ctrl:FancyCard |/>')).toEqual(expect.arrayContaining(['Glow', 'Elevation', 'Content', 'Width']));
    expect(diagnose('<ctrl:FancyCard Elevation="abc"/>').join()).toContain("'abc'");
  });
  it('type in a referenced class library', () => {
    expect(complete('<lib:Meter |/>')).toEqual(expect.arrayContaining(['Tone', 'Width']));
    expect(complete('<lib:Meter Tone="|"/>')).toEqual(expect.arrayContaining(['Soft', 'Loud']));
  });
  it('a partial code-behind class without a base takes it from the XAML root', () => {
    const p = make();
    p.p.setXaml(`${ROOT}/Controls/Bare.xaml`, `<UserControl ${NS} x:Class="WpfDemo.Controls.Bare"/>`);
    p.p.setCs(`${ROOT}/Controls/Bare.xaml.cs`, 'namespace WpfDemo.Controls { public partial class Bare { public bool On { get; set; } } }', '1');
    expect(complete('<ctrl:Bare |/>', p)).toEqual(expect.arrayContaining(['On', 'Width', 'Content']));
  });
  it('live edit of the .cs file updates completion', () => {
    const e = make();
    expect(complete('<ctrl:Chip |/>', e)).not.toContain('Fresh');
    e.p.setCs(`${ROOT}/Controls/AreaHeader.cs`, HEADER.replace('public Thickness Gap', 'public bool Fresh { get; set; }\n        public Thickness Gap'), 'v2');
    expect(complete('<ctrl:Chip |/>', e)).toContain('Fresh');
  });
});

describe('isolation and reflected data', () => {
  it('never mutates the shared catalog and does not leak between projects', () => {
    const before = [...s.cat.allTypes()].length;
    complete('<ctrl:AreaHeader |/>');
    complete('<ctrl:AreaHeader Extra="|"/>');
    expect([...s.cat.allTypes()].length).toBe(before);
    expect(s.cat.findType('AreaHeader')).toBeUndefined();
    expect(s.cat.enumMembers('Visibility')).toContain('Collapsed');
    const other = session(buildProject({ 'A.cs': 'namespace WpfDemo.Controls { public class Other {} }' }));
    expect(complete('<ctrl:AreaHeader |/>', other)).not.toContain('Mode');
    s = make();
  });

  it('falls back to the C# index when reflected data lacks the type; source wins, reflected fills gaps', () => {
    const e = make();
    const ns = 'clr-namespace:WpfDemo.Controls';
    const stale: CatalogType[] = [
      { name: 'Old', ns, kind: 'control', base: 'Control', props: { Legacy: { type: 'bool', kind: 'bool' } } },
      { name: 'Chip', ns, kind: 'control', base: 'Control', props: { Gap: { type: 'string', kind: 'string' }, Extra: { type: 'bool', kind: 'bool' } } },
    ];
    (e.cat as Catalog).merge({ types: stale });
    expect(complete('<ctrl:AreaHeader |/>', e)).toContain('Mode');
    expect(complete('<ctrl:Chip |/>', e)).toEqual(expect.arrayContaining(['Gap', 'Extra']));
    expect(diagnose('<ctrl:Chip Gap="x"/>', e).join()).toContain('Thickness');
    expect(complete('<ctrl:Old |/>', e)).toContain('Legacy');
  });
});

describe('XmlnsDefinition namespaces', () => {
  it('uses reflected data keyed by the XML URI to fill gaps', () => {
    const uri = 'http://demo/ui';
    const p = session(buildProject({ 'Ui.cs': `using System.Windows.Markup;\n[assembly: XmlnsDefinition("${uri}", "Demo.Ui")]\nnamespace Demo.Ui { public class Pill : System.Windows.Controls.Control { public bool On { get; set; } } }` }));
    p.cat.merge({ types: [{ name: 'Pill', ns: uri, kind: 'control', base: 'Control', props: { Baked: { type: 'bool', kind: 'bool' } } }, { name: 'Generated', ns: uri, kind: 'control', base: 'Control' }] });
    const at = (body: string): string[] => {
      const { text, offset } = withCaret(`<UserControl ${NS} xmlns:ui="${uri}">${body}</UserControl>`);
      return p.svc.complete(p.doc('V.xaml', text), offset).map((e) => e.label);
    };
    expect(at('<ui:Pill |/>')).toEqual(expect.arrayContaining(['On', 'Baked', 'Width']));
    expect(at('<ui:Generated |/>')).toContain('Width');
  });
});

describe('performance', () => {
  it('stays responsive with 500 project types', () => {
    const files: Record<string, string> = {};
    for (let i = 0; i < 500; i++) {
      const base = i % 10 === 0 ? 'UserControl' : `C${i - 1}`;
      files[`Gen/C${i}.cs`] = `namespace WpfDemo.Controls { public class C${i} : ${base} { public bool Flag${i} { get; set; } public static readonly DependencyProperty A${i}Property = DependencyProperty.RegisterAttached("A${i}", typeof(int), typeof(C${i})); } }`;
    }
    const big = session(buildProject(files));
    const t0 = performance.now();
    expect(complete('<ctrl:C499 |/>', big)).toEqual(expect.arrayContaining(['Flag499', 'Flag490', 'Width', 'ctrl:C3.A3']));
    complete('<ctrl:|', big);
    complete('<Style TargetType="ctrl:C499"><Setter Property="|"/></Style>', big);
    diagnose('<ctrl:C499 Flag499="x"/>', big);
    // cold run including indexing-independent adaptation; generous margin for slow CI runners
    expect(performance.now() - t0).toBeLessThan(5000);
    const t1 = performance.now();
    complete('<ctrl:C499 |/>', big);
    expect(performance.now() - t1).toBeLessThan(1500);
  });
});
