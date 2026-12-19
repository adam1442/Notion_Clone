import type { SimIo } from './simDotnet';

/**
 * Browser-demo ONLY: a canned `dotnet watch run` transcript (strings follow the dotnet docs) with two WPF binding traces,
 * so the Hot Reload status widget and the Binding Errors window can be exercised without a native process.
 */
export async function simWatch(args: string[], io: SimIo): Promise<number | null> {
  const line = (s: string): void => io.out(`${s}\r\n`);
  const idle = async (ms: number): Promise<boolean> => {
    await io.sleep(ms);
    return !io.cancelled();
  };
  line('[demo] simulated dotnet watch — no real process is running in the browser preview');
  line('dotnet watch 🔥 Hot reload enabled. For a list of supported edits, see https://aka.ms/dotnet/hot-reload.');
  line('dotnet watch 🔨 Building...');
  if (!(await idle(700))) return null;
  line('dotnet watch 🚀 Started');
  if (!(await idle(900))) return null;
  line("System.Windows.Data Error: 40 : BindingExpression path error: 'UserNam' property not found on 'object' ''MainViewModel' (HashCode=12345678)'. BindingExpression:Path=UserNam; DataItem='MainViewModel' (HashCode=12345678); target element is 'TextBlock' (Name='title'); target property is 'Text' (type 'String')");
  line("System.Windows.Data Error: 4 : Cannot find source for binding with reference 'RelativeSource FindAncestor, AncestorType='System.Windows.Window', AncestorLevel='1''. BindingExpression:Path=DataContext.SaveCommand; DataItem=null;");
  line("target element is 'Button' (Name=''); target property is 'Command' (type 'ICommand')");
  line("System.Windows.Data Error: 40 : BindingExpression path error: 'UserNam' property not found on 'object' ''MainViewModel' (HashCode=12345678)'. BindingExpression:Path=UserNam; DataItem='MainViewModel' (HashCode=12345678); target element is 'TextBlock' (Name='title'); target property is 'Text' (type 'String')");
  if (!(await idle(3000))) return null;
  line('dotnet watch ⌚ File changed: .\\ViewModels\\MainViewModel.cs.');
  line('dotnet watch 🔥 Hot reload of changes succeeded.');
  while (await idle(1000));
  return null;
}
