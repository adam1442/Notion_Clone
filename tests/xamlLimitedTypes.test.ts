/** The XAML status widget says why a type has limited IntelliSense, once. */
import { describe, expect, it } from 'vitest';
import { limitedNote, limitedTypes } from '@/features/xaml/project/limitedTypes';
import { setXamlNote, useXamlStatus } from '@/features/xaml/status';
import { buildProject, session } from './checks/xaml/project/harness';

const NS = 'xmlns="http://schemas.microsoft.com/winfx/2006/xaml/presentation" xmlns:x="http://schemas.microsoft.com/winfx/2006/xaml" xmlns:c="clr-namespace:WpfDemo.Controls" xmlns:v="clr-namespace:Vendor.Charts;assembly=Vendor" xmlns:u="http://vendor/ui"';
const FILES = {
  'Controls.cs': 'namespace WpfDemo.Controls { public class Good : System.Windows.Controls.Control { } public class Broken : ThirdParty.MagicControl { } }',
};

function run(body: string, ready = true, root = '') {
  const p = buildProject(FILES);
  p.ready = ready;
  const s = session(p);
  return limitedTypes(p, s.cat, s.doc('V.xaml', `<UserControl ${NS} ${root}>${body}</UserControl>`));
}

describe('limited IntelliSense reasons', () => {
  it('nothing for known types, framework types and typos in a known namespace', () => {
    expect(run('<Grid><c:Good/><Button/><c:Goood/></Grid>')).toEqual([]);
    expect(limitedNote([])).toEqual({ note: '', detail: '' });
  });
  it('unresolved base', () => expect(run('<c:Broken/>')).toEqual([{ name: 'Broken', reason: 'unresolved base', base: 'MagicControl' }]));
  it('not built: a library namespace nothing is known about', () => {
    expect(run('<StackPanel><v:Chart/><u:Card/></StackPanel>')).toEqual([{ name: 'Chart', reason: 'not built' }, { name: 'Card', reason: 'not built' }]);
  });
  it('not indexed yet', () => expect(run('<c:Later/>', false)).toEqual([{ name: 'Later', reason: 'not indexed yet' }]));
  it('each type once, in one line', () => {
    const got = run('<StackPanel><c:Broken/><c:Broken/><v:Chart/><v:Chart/></StackPanel>');
    expect(got.map((t) => t.name)).toEqual(['Broken', 'Chart']);
    expect(limitedNote(got).note).toBe('XAML: limited IntelliSense for Broken (unresolved base MagicControl) +1');
    expect(limitedNote(got).detail).toContain('Chart (not built)');
  });
  it('the code-behind class of the document itself', () => {
    expect(run('', false, 'x:Class="WpfDemo.V"')).toEqual([{ name: 'V', reason: 'not indexed yet' }]);
  });
  it('the status store does not change when the note does not', () => {
    setXamlNote('/v.xaml', 'n', 'd');
    const before = useXamlStatus.getState();
    setXamlNote('/v.xaml', 'n', 'd');
    expect(useXamlStatus.getState()).toBe(before);
    setXamlNote('/v.xaml', '');
    expect(Object.keys(useXamlStatus.getState().details)).toEqual([]);
  });
});
