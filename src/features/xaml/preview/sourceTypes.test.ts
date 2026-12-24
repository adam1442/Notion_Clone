import { describe, expect, it, vi } from 'vitest';
import { WpfProject } from '../project/core/project';
import { placeholderAction } from './placeholderAction';
import { collectSourceTypes, indexReferenced, referencedLocalTypes } from './sourceTypes';

let current: WpfProject;
const dirty = new Map<string, string>();
vi.mock('@/app/services', () => ({
  platform: () => ({ fs: { stat: async () => null, readDir: async () => [] }, process: { run: async () => ({ code: 1, stdout: '', stderr: '' }) }, system: { capabilities: { nativeFs: false } } }),
  platformReady: new Promise(() => undefined),
}));
vi.mock('./settings', () => ({ pvLoadAssemblies: () => false, pvMaxSize: () => 4096, pvPromotion: () => true, pvThresholdKb: () => 192 }));
vi.mock('./trust', () => ({ isAssemblyTrusted: async () => false, confirmAssemblyTrust: async () => false }));
vi.mock('../project/runtime/service', () => ({ getRuntime: () => ({ projectFor: () => current, readText: async () => undefined }) }));
vi.mock('@/features/editor/service/documents', () => ({
  listDocs: () => [...dirty].map(([path, text]) => ({ path, model: { isDisposed: () => false, getValue: () => text } })),
  getDocState: () => ({ dirty: true }),
}));

const NS = 'xmlns="http://schemas.microsoft.com/winfx/2006/xaml/presentation" xmlns:x="http://schemas.microsoft.com/winfx/2006/xaml"';
const xaml = (root: string, cls: string) => `<!-- <Window x:Class="Old"> -->\n<${root} ${NS} x:Class="${cls}"/>`;
const cs = (ns: string, body: string) => `using System.Windows.Controls;\nnamespace ${ns};\n${body}`;

const project = (): WpfProject => {
  const p = new WpfProject({ path: '/ws/App/App.csproj', root: '/ws/App', assembly: 'App', rootNamespace: 'App', implicitUsings: true, packages: [] }, [{ root: '/ws/Lib', assembly: 'Lib' }]);
  p.ready = true;
  p.setXaml('/ws/App/Views/Card.xaml', xaml('UserControl', 'App.Views.Card'));
  p.setXaml('/ws/App/Main.xaml', xaml('Window', 'App.Main'));
  p.setXaml('/ws/Lib/Themes/Generic.xaml', `<ResourceDictionary ${NS}/>`);
  p.setCs('/ws/App/Views/Card.xaml.cs', cs('App.Views', 'public partial class Card : UserControl { }'), '1');
  p.setCs('/ws/App/Main.xaml.cs', cs('App', 'public partial class Main : Window { }'), '1');
  p.setCs('/ws/Lib/Badge.cs', cs('Lib', 'public class Badge : Button, IThing { }\npublic class Gold : Badge { }\npublic class Fancy : App.Views.Card { }\npublic class Vm : ObservableObject { }\npublic abstract class Base : Control { }'), '1');
  return p;
};
const byType = (p: WpfProject) => Object.fromEntries(collectSourceTypes(p).map((t) => [t.type, t]));

describe('collectSourceTypes', () => {
  it('maps UserControls to their XAML and custom controls to base class + theme', () => {
    const m = byType(project());
    expect(Object.keys(m).sort()).toEqual(['App.Views.Card', 'Lib.Badge', 'Lib.Fancy', 'Lib.Gold']);
    expect(m['App.Views.Card']).toMatchObject({ kind: 'userControl', assembly: 'App', file: '/ws/App/Views/Card.xaml', root: '/ws/App' });
    expect(m['Lib.Badge']).toMatchObject({ kind: 'control', base: 'Button', assembly: 'Lib', file: '/ws/Lib/Badge.cs', theme: '/ws/Lib/Themes/Generic.xaml' });
    expect(m['Lib.Gold']).toMatchObject({ kind: 'control', base: 'Button' });
    expect(m['Lib.Fancy']).toMatchObject({ kind: 'userControl', file: '/ws/App/Views/Card.xaml', assembly: 'Lib' });
  });

  it('rescans only after a project file changed', () => {
    const p = project();
    const first = collectSourceTypes(p);
    expect(collectSourceTypes(p)).toBe(first);
    p.setXaml('/ws/App/Views/Two.xaml', xaml('UserControl', 'App.Views.Two'));
    expect(collectSourceTypes(p).map((t) => t.type)).toContain('App.Views.Two');
  });

  it('indexes only what the document refers to while the project is not indexed', async () => {
    const full = project();
    const disk: Record<string, string> = {
      '/ws/App/Views/Card.xaml': '<UserControl xmlns:l="clr-namespace:Lib" x:Class="App.Views.Card"><l:Badge/></UserControl>',
      '/ws/Lib/Badge.cs': cs('Lib', 'public class Badge : Control { }'),
      '/ws/App/Unrelated.cs': cs('App', 'public class Unrelated : Control { }'),
    };
    const p = new WpfProject(full.info, [{ root: '/ws/Lib', assembly: 'Lib' }]);
    const read = vi.fn(async (f: string) => disk[f]);
    await indexReferenced(p, '<Window xmlns:v="clr-namespace:App.Views"><v:Card/></Window>', Object.keys(disk), read);
    expect(collectSourceTypes(p).map((t) => t.type).sort()).toEqual(['App.Views.Card', 'Lib.Badge']);
    expect(read.mock.calls.map((c) => c[0])).not.toContain('/ws/App/Unrelated.cs');
    expect(referencedLocalTypes('<a xmlns:c="clr-namespace:X"><c:One/><Style TargetType="{x:Type c:Two}"/><d:No/></a>').sort()).toEqual(['One', 'Two']);
  });
});

describe('render request', () => {
  it('sends the source map, project directories and unsaved control buffers with assembly loading off', async () => {
    const { buildRequest } = await import('./requestBuilder');
    current = project();
    dirty.set('/ws/App/Views/Card.xaml', '<unsaved/>');
    dirty.set('/ws/App/Main.xaml', '<current/>');
    dirty.set('/elsewhere/X.xaml', '<outside/>');
    const { req } = await buildRequest('/ws/App/Main.xaml', '<Window/>', { dpi: 100, background: 'transparent' }, { askTrust: false });
    expect(req.loadAssemblies).toBe(false);
    expect(req.sourceTypes?.map((t) => t.type)).toContain('App.Views.Card');
    expect(req.projectDirs).toEqual(['/ws/App', '/ws/Lib']);
    expect(req.sourceBuffers).toEqual([{ path: '/ws/App/Views/Card.xaml', text: '<unsaved/>' }]);
  });
});

describe('placeholderAction', () => {
  const act = (reason: 'unresolved' | 'cycle' | 'undeclaredPrefix', assemblyState?: 'off' | 'untrusted' | 'notBuilt', csproj: string | undefined = '/p.csproj') =>
    placeholderAction([{ name: 'Card', reason }], { req: { assemblyState }, csproj })?.kind;

  it('offers what can help, or says that nothing will', () => {
    expect(placeholderAction([], { req: {} })).toBeNull();
    expect(act('unresolved', 'off')).toBe('enable');
    expect(act('unresolved', 'untrusted')).toBe('trust');
    expect(act('unresolved', 'notBuilt')).toBe('build');
    expect(act('unresolved')).toBe('build');
    expect(act('cycle', 'off')).toBe('none');
    expect(act('undeclaredPrefix', 'off')).toBe('none');
    expect(placeholderAction([{ name: 'Card', reason: 'unresolved' }], { req: { assemblyState: 'off' } })?.kind).toBe('none');
  });
});
