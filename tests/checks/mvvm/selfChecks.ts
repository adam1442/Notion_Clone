import { compute, listOffers } from '@/features/mvvm/engine';
import { applyEdits, type RefactorCtx } from '@/features/mvvm/text';

const base = (over: Partial<RefactorCtx> = {}): RefactorCtx => ({ text: '', path: 'C:/p/MainViewModel.cs', nullable: true, implicitUsings: false, toolkit: false, eol: '\n', indent: '    ', ...over });

/** `¦` = caret, `«…»` = selection. Returns text without markers and offsets. */
function mark(src: string): { text: string; s: number; e: number } {
  const sel = /«([\s\S]*?)»/.exec(src);
  if (sel) { const text = src.replace('«', '').replace('»', ''); const s = src.indexOf('«'); return { text, s, e: s + sel[1].length }; }
  const i = src.indexOf('¦');
  return { text: src.replace('¦', ''), s: i, e: i };
}

function run(src: string, id: string, over: Partial<RefactorCtx> = {}): { out: string; offers: string[] } {
  const m = mark(src);
  const ctx = base({ ...over, text: m.text });
  const offers = listOffers(ctx, m.s, m.e).map((o) => o.id);
  const r = compute(ctx, id, m.s, m.e);
  if ('error' in r) return { out: `ERROR: ${r.error}`, offers };
  return { out: applyEdits(m.text, r.edits), offers };
}

const VM = `using System;

namespace App.ViewModels
{
    public class Main¦ViewModel
    {
        public string Name { get; set; }
    }
}
`;
const PROP = `namespace App;

public class Main
{
    public string Na¦me { get; set; } = "x";
}
`;

export function runMvvmSelfChecks(): { passed: number; failed: string[] } {
  let passed = 0;
  const failed: string[] = [];
  const ok = (name: string, cond: boolean, detail = ''): void => { if (cond) passed++; else failed.push(`${name}${detail ? ` — ${detail.slice(0, 400)}` : ''}`); };
  const has = (name: string, out: string, ...parts: string[]): void => parts.forEach((p) => ok(`${name}: contains ${JSON.stringify(p)}`, out.includes(p), out));

  const a = run(VM, 'inpc.implement');
  has('implement INPC', a.out, ': INotifyPropertyChanged', 'public event PropertyChangedEventHandler? PropertyChanged;', 'protected virtual void OnPropertyChanged([CallerMemberName] string? propertyName = null)', 'protected bool SetProperty<T>(ref T field', 'using System.Collections.Generic;', 'using System.ComponentModel;', 'using System.Runtime.CompilerServices;');
  ok('implement INPC: using order (System.* sorted)', a.out.indexOf('using System;') < a.out.indexOf('using System.Collections.Generic;') && a.out.indexOf('using System.Collections.Generic;') < a.out.indexOf('using System.ComponentModel;'), a.out);
  const again = listOffers(base({ text: a.out }), a.out.indexOf('MainViewModel'), a.out.indexOf('MainViewModel'));
  ok('implement INPC is idempotent', !again.some((o) => o.id === 'inpc.implement'), JSON.stringify(again));

  const c = run(PROP, 'inpc.convertProperty');
  has('convert to INPC property', c.out, 'private string _name = "x";', 'public string Name', 'get => _name;', 'set => SetProperty(ref _name, value);', ': INotifyPropertyChanged', 'using System.ComponentModel;');
  ok('convert: auto-property syntax is gone', !c.out.includes('Name { get; set; }'), c.out);
  const back = run(c.out.replace('public string Name', 'public string Na¦me'), 'inpc.toAuto');
  has('convert back to auto', back.out, 'public string Name { get; set; } = "x";');
  ok('convert back removes the field', !back.out.includes('_name'), back.out);

  const o = run(PROP, 'toolkit.toObservable', { toolkit: true });
  has('to [ObservableProperty]', o.out, '[ObservableProperty]', 'private string _name = "x";', 'public partial class Main : ObservableObject', 'using CommunityToolkit.Mvvm.ComponentModel;');
  ok('to [ObservableProperty]: no package prompt when referenced', !listOffers(base({ text: mark(PROP).text, toolkit: true }), mark(PROP).s, mark(PROP).e).some((x) => /adds CommunityToolkit/.test(x.title)));
  const needs = compute(base({ text: mark(PROP).text }), 'toolkit.toObservable', mark(PROP).s, mark(PROP).e);
  ok('to [ObservableProperty]: package prompt when missing', !('error' in needs) && needs.needsPackage === true);
  const rev = run(o.out.replace('private string _name', 'private string _na¦me'), 'toolkit.fromObservable', { toolkit: true });
  has('[ObservableProperty] back to property', rev.out, 'public string Name', 'set => SetProperty(ref _name, value);');
  ok('[ObservableProperty] back: attribute removed', !rev.out.includes('[ObservableProperty]'), rev.out);

  const full = `public partial class P : ObservableObject
{
    private string _first;
    public string Fi¦rst
    {
        get { return _first; }
        set
        {
            if (_first != value)
            {
                _first = value;
                OnPropertyChanged();
                OnPropertyChanged(nameof(FullName));
            }
        }
    }
    public string FullName => _first;
}
`;
  const f = run(full, 'toolkit.toObservable', { toolkit: true });
  has('full property with extra notification', f.out, '[ObservableProperty]', '[NotifyPropertyChangedFor(nameof(FullName))]', 'private string _first;');
  ok('full property: old field removed (single declaration)', f.out.split('private string _first;').length === 2, f.out);

  const cmdSrc = `public class V
{
    public bool CanSave() => true;
    private void Sa¦ve()
    {
    }
}
`;
  const tk = run(cmdSrc, 'command.create', { toolkit: true });
  has('[RelayCommand]', tk.out, '[RelayCommand(CanExecute = nameof(CanSave))]', 'partial class V', 'using CommunityToolkit.Mvvm.Input;');
  const plain = run(cmdSrc, 'command.createPlain');
  has('ICommand property', plain.out, 'private ICommand? _saveCommand;', 'public ICommand SaveCommand => _saveCommand ??= new RelayCommand(_ => Save(), _ => CanSave());', 'using System.Windows.Input;');
  const rc = compute(base({ text: mark(cmdSrc).text }), 'command.relayClass', mark(cmdSrc).s, mark(cmdSrc).e);
  ok('RelayCommand class file', !('error' in rc) && !!rc.newFile && rc.newFile.text.includes('public class RelayCommand : ICommand') && rc.newFile.path.endsWith('/RelayCommand.cs'), JSON.stringify(rc));

  const col = run(`public class V\n{\n    private Item «Item»;\n}\n`.replace('private Item Item;', 'private int x;'), 'collection.create');
  ok('collection needs a selection', col.out.startsWith('ERROR') || col.out.includes('ObservableCollection'));
  const col2 = run(`namespace N;\r\npublic class V\r\n{\r\n    // add «Item» here\r\n}\r\n`, 'collection.create', { eol: '\r\n' });
  has('collection property', col2.out, 'public ObservableCollection<Item> Items { get; } = new ObservableCollection<Item>();', 'using System.Collections.ObjectModel;');
  ok('CRLF preserved (no bare LF)', !/(?<!\r)\n/.test(col2.out), JSON.stringify(col2.out));

  const part = run(`using CommunityToolkit.Mvvm.ComponentModel;\n\npublic class V : ObservableObject\n{\n    [ObservableProperty]\n    private int ¦_count;\n}\n`, 'partial.add', { toolkit: true });
  has('add partial', part.out, 'public partial class V');
  ok('add partial is idempotent', !listOffers(base({ text: part.out, toolkit: true }), part.out.indexOf('_count'), part.out.indexOf('_count')).some((x) => x.id === 'partial.add'));

  const nested = run(`namespace N\n{\n    public class Outer\n    {\n        public class In¦ner\n        {\n            [ObservableProperty] private int _x;\n        }\n    }\n}\n`, 'partial.add', { toolkit: true });
  has('partial for nested + parent', nested.out, 'public partial class Outer', 'public partial class Inner');

  const implicit = run(VM, 'inpc.implement', { implicitUsings: true });
  ok('implicit usings: System.Collections.Generic not added', !implicit.out.includes('using System.Collections.Generic;'), implicit.out);
  const noNull = run(VM, 'inpc.implement', { nullable: false });
  ok('nullable disabled: no annotations', noNull.out.includes('PropertyChangedEventHandler PropertyChanged;') && !noNull.out.includes('string?'), noNull.out);
  return { passed, failed };
}
