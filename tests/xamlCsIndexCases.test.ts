/** What the C# index must understand: source generators, generic bases, nested namespaces, global using, XmlnsDefinition. */
import { beforeAll, describe, expect, it } from 'vitest';
import { buildProject, session, withCaret, type Session } from './checks/xaml/project/harness';

const NS = 'xmlns="http://schemas.microsoft.com/winfx/2006/xaml/presentation" xmlns:x="http://schemas.microsoft.com/winfx/2006/xaml" xmlns:d="http://schemas.microsoft.com/expression/blend/2008" xmlns:c="clr-namespace:App.Ui" xmlns:n="clr-namespace:A.B.C" xmlns:l="http://demo/lib"';

const FILES = {
  'Models.cs': 'namespace App.Models { public class Customer { public string Name { get; set; } } }',
  'Toolkit.cs': `using CommunityToolkit.Mvvm.ComponentModel; using CommunityToolkit.Mvvm.Input;
namespace App.Ui {
  public partial class Vm : ObservableObject {
    [ObservableProperty] private string _title;
    [NotifyPropertyChangedFor(nameof(Title))] [ObservableProperty] private bool isBusy;
    [ObservableProperty] public partial int Count { get; set; }
    [RelayCommand(CanExecute = nameof(CanSave))] private async Task SaveAsync(CancellationToken token) {}
    private bool CanSave() => true;
  }
  public partial class Captioned : System.Windows.Controls.Control { [GeneratedDependencyProperty] public partial string Caption { get; set; } }
}`,
  'Generated.cs': `using DependencyPropertyGenerator;
namespace App.Ui {
  public enum Mode { On, Off }
  [DependencyProperty<bool>("Flag", DefaultValue = true)]
  [DependencyProperty("Kind", typeof(Mode))]
  [DependencyProperty<int>(nameof(Total), IsReadOnly = true), AttachedDependencyProperty<int, System.Windows.UIElement>("Rank")]
  [RoutedEvent("Poked", RoutedEventStrategy.Bubble)]
  public partial class Gen : System.Windows.Controls.Control { }
}`,
  'Generic.cs': `using System.Collections.ObjectModel; using App.Models;
namespace App.Ui {
  public partial class VmBase<T> : ObservableObject { [ObservableProperty] private T _selected; public T Item { get; set; } public ObservableCollection<T> Items { get; } }
  public class CustomerVm : VmBase<Customer> { }
  public class Middle<TModel> : VmBase<TModel> { }
  public class FarVm : Middle<Customer> { }
  public class ViewBase<T> : System.Windows.Controls.UserControl { public bool FromGeneric { get; set; } }
  public class Concrete : ViewBase<CustomerVm> { }
}`,
  'Nested.cs': 'namespace A { namespace B { namespace C { public class Nest : System.Windows.Controls.Control { public int Depth { get; set; } } } } }',
  'GlobalUsings.cs': 'global using Lib.Base;\nglobal using Alias = Lib.Base.Card;',
  'Card.cs': 'namespace Lib.Base { public class Card : System.Windows.Controls.ContentControl { public double Lift { get; set; } } }',
  'Other.cs': 'namespace Elsewhere { public class Card { } }',
  'Views.cs': 'namespace App.Ui { public class ViaGlobal : Card { } public class ViaAlias : Alias { } }',
  'AssemblyInfo.cs': 'using System.Windows.Markup;\n[assembly: XmlnsDefinition("http://demo/lib", "Lib.One")]\n[assembly: System.Windows.Markup.XmlnsDefinitionAttribute("http://demo/lib", "Lib.Two")]',
  'Lib.cs': 'namespace Lib.One { public class Widget : System.Windows.Controls.Control { public int Level { get; set; } } } namespace Lib.Two { public class Gadget : System.Windows.Controls.Control { } }',
};

let s: Session;
beforeAll(() => {
  s = session(buildProject(FILES));
});

function complete(body: string, root = ''): string[] {
  const { text, offset } = withCaret(`<UserControl ${NS} ${root}>${body}</UserControl>`);
  return s.svc.complete(s.doc('V.xaml', text), offset).map((e) => e.label);
}
const bind = (vm: string, path: string): string[] => complete(`<TextBlock Text="{Binding ${path}|}"/>`, `d:DataContext="{d:DesignInstance c:${vm}}"`);
const diagnose = (body: string): string[] =>
  s.svc.diagnose(s.doc('V.xaml', `<UserControl ${NS}>${body}</UserControl>`)).filter((d) => d.code !== 'xaml.unusedPrefix').map((d) => d.message);

describe('source-generated members', () => {
  it('[ObservableProperty] fields and partial properties, [RelayCommand]', () => {
    expect(bind('Vm', '')).toEqual(expect.arrayContaining(['Title', 'IsBusy', 'Count', 'SaveCommand']));
  });
  it('[GeneratedDependencyProperty] partial property', () => expect(complete('<c:Captioned |/>')).toContain('Caption'));
  it('class-level [DependencyProperty], [AttachedDependencyProperty], [RoutedEvent]', () => {
    expect(complete('<c:Gen |/>')).toEqual(expect.arrayContaining(['Flag', 'Kind', 'Poked', 'Width']));
    expect(complete('<c:Gen |/>')).not.toContain('Total');
    expect(complete('<c:Gen Flag="|"/>')).toContain('True');
    expect(complete('<c:Gen Kind="|"/>')).toContain('On');
    expect(complete('<Button |/>')).toContain('c:Gen.Rank');
    expect(diagnose('<c:Gen Flag="True" Kind="Off" Poked="OnPoked"/>').filter((m) => !m.includes('handler'))).toEqual([]);
  });
});

describe('generic base classes', () => {
  it('members are inherited', () => expect(complete('<c:Concrete |/>')).toEqual(expect.arrayContaining(['FromGeneric', 'Width'])));
  for (const vm of ['CustomerVm', 'FarVm']) {
    it(`type arguments are substituted in binding paths (${vm})`, () => {
      expect(bind(vm, 'Item.')).toContain('Name');
      expect(bind(vm, 'Selected.')).toContain('Name');
    });
  }
  it('and in the item type of a collection', () => {
    const got = complete('<ListBox ItemsSource="{Binding Items}"><ListBox.ItemTemplate><DataTemplate><TextBlock Text="{Binding |}"/></DataTemplate></ListBox.ItemTemplate></ListBox>', 'd:DataContext="{d:DesignInstance c:CustomerVm}"');
    expect(got).toContain('Name');
  });
});

describe('namespaces', () => {
  it('nested namespace blocks', () => expect(complete('<n:Nest |/>')).toEqual(expect.arrayContaining(['Depth', 'Width'])));
  it('global using', () => expect(complete('<c:ViaGlobal |/>')).toEqual(expect.arrayContaining(['Lift', 'Width'])));
  it('global using alias', () => expect(complete('<c:ViaAlias |/>')).toEqual(expect.arrayContaining(['Lift', 'Width'])));
  it('[XmlnsDefinition] mapping several CLR namespaces', () => {
    expect(complete('<l:|')).toEqual(expect.arrayContaining(['l:Widget', 'l:Gadget']));
    expect(complete('<l:Widget |/>')).toEqual(expect.arrayContaining(['Level', 'Width']));
  });
});
