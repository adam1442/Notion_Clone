/** Power Save Mode: the types a document references are indexed on demand, within a budget, once. */
import { describe, expect, it } from 'vitest';
import { createOnDemandIndexer, MAX_FILES_PER_REQUEST } from '@/features/xaml/project/runtime/onDemand';
import { buildProject, ROOT, session, withCaret } from './checks/xaml/project/harness';

const P = 'xmlns="http://schemas.microsoft.com/winfx/2006/xaml/presentation" xmlns:x="http://schemas.microsoft.com/winfx/2006/xaml"';
const NS = `${P} xmlns:c="clr-namespace:WpfDemo.Controls" xmlns:lib="http://schemas.demo/lib"`;

const FILES: Record<string, string> = {
  'Controls/AreaHeader.xaml': `<c:CardBase ${P} xmlns:c="clr-namespace:WpfDemo.Controls" x:Class="WpfDemo.Controls.AreaHeader"/>`,
  'Controls/AreaHeader.xaml.cs': 'namespace WpfDemo.Controls { public partial class AreaHeader { public HeaderMode Mode { get; set; } } }',
  'Controls/CardBase.cs': 'namespace WpfDemo.Controls { public class CardBase : RootCard { public double Elevation { get; set; } } }',
  'Controls/RootCard.cs': 'namespace WpfDemo.Controls { public class RootCard : System.Windows.Controls.UserControl { public bool Glow { get; set; } } }',
  'Controls/HeaderMode.cs': 'namespace WpfDemo.Controls { public enum HeaderMode { Compact, Wide } }',
  'Controls/Unused.cs': 'namespace WpfDemo.Controls { public class Unused { } }',
  'Widgets/Meter.cs': 'namespace WpfDemo.Widgets { public class Meter : System.Windows.Controls.Control { public int Level { get; set; } } }',
  'Properties/AssemblyInfo.cs': 'using System.Windows.Markup;\n[assembly: XmlnsDefinition("http://schemas.demo/lib", "WpfDemo.Widgets")]',
};

function setup(files = FILES) {
  const p = buildProject({});
  p.ready = false;
  const reads: string[] = [];
  const indexer = createOnDemandIndexer(p, {
    files: () => Object.keys(files).map((f) => `${ROOT}/${f}`),
    read: async (path) => (reads.push(path.slice(ROOT.length + 1)), files[path.slice(ROOT.length + 1)]),
    store: (path, text) => void (path.endsWith('.xaml') ? p.setXaml(path, text) : p.setCs(path, text, String(text.length))),
  });
  const s = session(p);
  const view = (body: string) => s.doc('Views/V.xaml', `<UserControl ${NS}>${body}</UserControl>`);
  return { p, s, reads, indexer, view };
}

describe('on-demand indexing', () => {
  it('reads the referenced control, its bases, XAML and property types — and nothing else', async () => {
    const t = setup();
    await t.indexer.index(t.view('<c:AreaHeader/>'));
    expect(t.reads.sort()).toEqual(['Controls/AreaHeader.xaml', 'Controls/AreaHeader.xaml.cs', 'Controls/CardBase.cs', 'Controls/HeaderMode.cs', 'Controls/RootCard.cs']);
    const { text, offset } = withCaret(`<UserControl ${NS}><c:AreaHeader |/></UserControl>`);
    const got = t.s.svc.complete(t.s.doc('Views/V.xaml', text), offset).map((e) => e.label);
    expect(got).toEqual(expect.arrayContaining(['Mode', 'Elevation', 'Glow', 'Width']));
  });

  it('reads nothing again while the references do not change', async () => {
    const t = setup();
    await t.indexer.index(t.view('<c:AreaHeader/>'));
    const n = t.reads.length;
    expect(await t.indexer.index(t.view('<c:AreaHeader Width="12"/><TextBlock Text="typing"/>'))).toBe(0);
    expect(t.reads).toHaveLength(n);
  });

  it('follows prefixes used in values and in XmlnsDefinition namespaces', async () => {
    const t = setup();
    await t.indexer.index(t.view('<Style TargetType="{x:Type lib:Meter}"/>'));
    expect(t.reads).toEqual(expect.arrayContaining(['Properties/AssemblyInfo.cs', 'Widgets/Meter.cs']));
    expect(t.reads).toHaveLength(2);
  });

  it('a document without project references reads nothing', async () => {
    const t = setup();
    expect(await t.indexer.index(t.view('<Grid><Button Content="{Binding Name}"/></Grid>'))).toBe(0);
  });

  it('stays within the budget', async () => {
    const many = Object.fromEntries(Array.from({ length: 80 }, (_, i) => [`T${i}.cs`, `namespace WpfDemo.Controls { public class T${i} { } }`]));
    const t = setup(many);
    const read = await t.indexer.index(t.view(Array.from({ length: 80 }, (_, i) => `<c:T${i}/>`).join('')));
    expect(read).toBe(MAX_FILES_PER_REQUEST);
  });
});
