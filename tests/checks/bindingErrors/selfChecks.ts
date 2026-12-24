import { BindingErrorParser, groupKey, parseBindingLine, simpleTypeName } from '@/features/bindingErrors/parser';

export interface CheckResult {
  passed: number;
  failed: string[];
}

const S40 = "System.Windows.Data Error: 40 : BindingExpression path error: 'Foo' property not found on 'object' ''MainViewModel' (HashCode=123)'. BindingExpression:Path=Foo; DataItem='MainViewModel' (HashCode=123); target element is 'TextBlock' (Name='title'); target property is 'Text' (type 'String')";

/** Self-checks on sample lines (run from the command palette; no test framework in this project). */
export function runBindingParserSelfChecks(): CheckResult {
  const failed: string[] = [];
  let passed = 0;
  const eq = (name: string, got: unknown, want: unknown): void => {
    if (JSON.stringify(got) === JSON.stringify(want)) passed++;
    else failed.push(`${name}: got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
  };

  const a = parseBindingLine(S40);
  eq('40 kind', a?.kind, 'path-not-found');
  eq('40 number', a?.number, 40);
  eq('40 path', a?.path, 'Foo');
  eq('40 dataItem', a?.dataItemType, 'MainViewModel');
  eq('40 target', [a?.targetElement, a?.targetName, a?.targetProperty, a?.targetPropertyType], ['TextBlock', 'title', 'Text', 'String']);
  eq('40 failed member', [a?.failedMember, a?.onType], ['Foo', 'MainViewModel']);
  eq('40 not noise', a?.noise, false);

  const nested = parseBindingLine("System.Windows.Data Error: 40 : BindingExpression path error: 'Street' property not found on 'object' ''Address' (HashCode=7)'. BindingExpression:Path=Customer.Address.Street; DataItem='OrderVm' (HashCode=9); target element is 'TextBox' (Name=''); target property is 'Text' (type 'String')");
  eq('nested path', nested?.path, 'Customer.Address.Street');
  eq('nested empty name', nested?.targetName, undefined);
  eq('nested on type', nested?.onType, 'Address');

  const fa = parseBindingLine("System.Windows.Data Error: 40 : BindingExpression path error: 'نام' property not found on 'object' ''مدل_کاربر' (HashCode=5)'. BindingExpression:Path=نام; DataItem='مدل_کاربر' (HashCode=5); target element is 'TextBlock' (Name='عنوان'); target property is 'Text' (type 'String')");
  eq('persian path', fa?.path, 'نام');
  eq('persian name', fa?.targetName, 'عنوان');
  eq('persian dataitem', fa?.dataItemType, 'مدل_کاربر');

  const gen = parseBindingLine("System.Windows.Data Error: 40 : BindingExpression path error: 'X' property not found on 'object' ''Vm`1' (HashCode=1)'. BindingExpression:Path=X; DataItem='MyApp.Vm`1[[System.String, System.Private.CoreLib, Version=8.0.0.0, Culture=neutral, PublicKeyToken=7cec85d7bea7798e]]' (HashCode=1); target element is 'Label' (Name=''); target property is 'Content' (type 'Object')");
  eq('generic dataItem simple', simpleTypeName(gen?.dataItemType), 'Vm');
  eq('generic target', gen?.targetProperty, 'Content');

  const rel = parseBindingLine("System.Windows.Data Error: 4 : Cannot find source for binding with reference 'RelativeSource FindAncestor, AncestorType='System.Windows.Window', AncestorLevel='1''. BindingExpression:Path=DataContext.Save; DataItem=null; target element is 'Button' (Name=''); target property is 'Command' (type 'ICommand')");
  eq('4 kind', rel?.kind, 'source-not-found');
  eq('4 dataItem null', rel?.dataItemType, undefined);
  eq('4 target property', rel?.targetProperty, 'Command');

  const inv = parseBindingLine("System.Windows.Data Error: 5 : Value produced by BindingExpression is not valid for target property.; Value='x' BindingExpression:Path=Count; DataItem='Vm' (HashCode=1); target element is 'TextBox' (Name=''); target property is 'Width' (type 'Double')");
  eq('5 kind', inv?.kind, 'invalid-value');

  const cb = parseBindingLine("System.Windows.Data Error: 7 : ConvertBack cannot convert value 'abc' (type 'String'). BindingExpression:Path=Age; DataItem='Vm' (HashCode=1); target element is 'TextBox' (Name='age'); target property is 'Text' (type 'String') FormatException:'System.FormatException: Input string was not in a correct format.'");
  eq('7 kind', cb?.kind, 'convert-back');
  eq('7 inner', (cb?.inner ?? '').startsWith("FormatException:"), true);

  const cv = parseBindingLine("System.Windows.Data Error: 6 : 'BoolToVisibilityConverter' converter failed to convert value 'x' (type 'String'); fallback value will be used, if available. BindingExpression:Path=Flag; DataItem='Vm' (HashCode=1); target element is 'Border' (Name=''); target property is 'Visibility' (type 'Visibility')");
  eq('6 converter', [cv?.kind, cv?.converter], ['convert', 'BoolToVisibilityConverter']);

  const pref = parseBindingLine(`[12:03:04.123] ${S40}`);
  eq('prefix tolerated', pref?.path, 'Foo');

  const loc = parseBindingLine("System.Windows.Data Error: 40 : خطای مسیر اتصال BindingExpression:Path=Foo; DataItem='Vm' (HashCode=1); target element is 'TextBlock' (Name=''); target property is 'Text' (type 'String')");
  eq('localized message kind by number', loc?.kind, 'path-not-found');

  const noise = parseBindingLine('System.Windows.Data Warning: 56 : Created BindingExpression (hash=1) for Binding (hash=2)');
  eq('verbose chatter is noise', noise?.noise, true);
  eq('non-binding line', parseBindingLine('dotnet watch Started'), null);

  const p = new BindingErrorParser();
  const r1 = p.push("System.Windows.Data Error: 40 : BindingExpression path error: 'Foo' property not found on 'object' ''Vm' (HashCode=1)'. BindingExpression:Path=Foo; DataItem='Vm' (HashCode=1);");
  eq('multi-line pending', [r1.length, p.open], [0, true]);
  const r2 = p.push("target element is 'TextBlock' (Name='t'); target property is 'Text' (type 'String')");
  eq('multi-line completes', [r2.length, r2[0]?.targetName, p.open], [1, 't', false]);
  const r3 = p.push(`${S40}`);
  eq('single line immediate', r3.length, 1);
  const p2 = new BindingErrorParser();
  p2.push("System.Windows.Data Error: 40 : x BindingExpression:Path=Foo; DataItem='Vm';");
  const r4 = p2.push('some unrelated output');
  eq('flush on unrelated line', [r4.length, r4[0]?.path], [1, 'Foo']);

  eq('groupKey stable', groupKey(a!), groupKey(pref!));
  eq('simpleTypeName qualified', simpleTypeName('A.B.C+Inner'), 'Inner');
  return { passed, failed };
}
