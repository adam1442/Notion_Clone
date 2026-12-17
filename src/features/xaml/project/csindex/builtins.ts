/**
 * A very small table of framework types. The index cannot load assemblies, so only what XAML bindings commonly touch is
 * described. `closed` = the member list below is complete (a missing member is a real error); everything else is "open".
 */
export interface BuiltinType {
  name: string;
  /** Bindable members (name → type text). */
  members: [string, string][];
  closed: boolean;
  /** Generic arity-1 sequence whose element type is the argument. */
  sequence?: boolean;
  /** Names of base types/interfaces (simple names) for `inheritsFrom` checks. */
  bases?: string[];
}

const ALIASES: Record<string, string> = {
  String: 'string', Int32: 'int', Int64: 'long', Int16: 'short', UInt32: 'uint', UInt64: 'ulong', UInt16: 'ushort', Byte: 'byte', SByte: 'sbyte', Double: 'double', Single: 'float',
  Decimal: 'decimal', Boolean: 'bool', Char: 'char', Object: 'object',
};

const list = (name: string, extra: [string, string][] = [], bases: string[] = []): BuiltinType => ({ name, members: [['Count', 'int'], ...extra], closed: true, sequence: true, bases: ['IEnumerable', ...bases] });
const prim = (name: string, bases: string[] = []): BuiltinType => ({ name, members: [], closed: true, bases });

const TABLE: BuiltinType[] = [
  { name: 'object', members: [], closed: false },
  { name: 'string', members: [['Length', 'int']], closed: true, bases: ['IEnumerable'] },
  ...['int', 'long', 'short', 'byte', 'uint', 'ulong', 'ushort', 'sbyte', 'double', 'float', 'decimal', 'bool', 'char', 'Guid'].map((n) => prim(n)),
  { name: 'DateTime', members: ['Year', 'Month', 'Day', 'Hour', 'Minute', 'Second', 'Millisecond', 'DayOfYear', 'Ticks'].map((n): [string, string] => [n, 'int']).concat([['Date', 'DateTime'], ['TimeOfDay', 'TimeSpan'], ['DayOfWeek', 'DayOfWeek']]), closed: true },
  { name: 'TimeSpan', members: ['Days', 'Hours', 'Minutes', 'Seconds', 'Milliseconds'].map((n): [string, string] => [n, 'int']).concat(['TotalDays', 'TotalHours', 'TotalMinutes', 'TotalSeconds', 'TotalMilliseconds'].map((n): [string, string] => [n, 'double'])), closed: true },
  { name: 'KeyValuePair', members: [['Key', 'object'], ['Value', 'object']], closed: true },
  { name: 'Nullable', members: [['HasValue', 'bool'], ['Value', 'object']], closed: true },
  { name: 'Array', members: [['Length', 'int'], ['Count', 'int']], closed: true, sequence: true, bases: ['IEnumerable'] },
  list('List', [['Capacity', 'int']], ['IList', 'ICollection']),
  list('ObservableCollection', [], ['IList', 'ICollection', 'INotifyCollectionChanged']),
  list('ReadOnlyObservableCollection', [], ['IList', 'ICollection']),
  list('BindingList', [], ['IList']),
  list('Collection', [], ['IList']),
  list('HashSet', [], ['ICollection']),
  list('IEnumerable'),
  list('IEnumerable', []),
  list('IList', [], ['ICollection']),
  list('ICollection'),
  list('IReadOnlyList', [], ['IReadOnlyCollection']),
  list('IReadOnlyCollection'),
  list('ImmutableArray'),
  list('Queue'),
  list('Stack'),
  { name: 'Dictionary', members: [['Count', 'int'], ['Keys', 'object'], ['Values', 'object']], closed: true, bases: ['IDictionary', 'IEnumerable'] },
  { name: 'IDictionary', members: [['Count', 'int'], ['Keys', 'object'], ['Values', 'object']], closed: true, bases: ['IEnumerable'] },
  { name: 'ICollectionView', members: [['Count', 'int'], ['CurrentItem', 'object'], ['CurrentPosition', 'int'], ['IsEmpty', 'bool'], ['Filter', 'object'], ['SortDescriptions', 'object'], ['GroupDescriptions', 'object'], ['Groups', 'object'], ['SourceCollection', 'object']], closed: false, bases: ['IEnumerable'] },
  { name: 'ICommand', members: [], closed: true },
  { name: 'ObservableObject', members: [], closed: true, bases: ['INotifyPropertyChanged'] },
  { name: 'ObservableRecipient', members: [['IsActive', 'bool'], ['Messenger', 'object']], closed: true, bases: ['ObservableObject'] },
  { name: 'ObservableValidator', members: [['HasErrors', 'bool']], closed: true, bases: ['ObservableObject'] },
  { name: 'BindableBase', members: [], closed: true, bases: ['INotifyPropertyChanged'] },
  { name: 'ReactiveObject', members: [], closed: true, bases: ['INotifyPropertyChanged'] },
  { name: 'INotifyPropertyChanged', members: [], closed: true },
  { name: 'IRelayCommand', members: [], closed: true, bases: ['ICommand'] },
  { name: 'IAsyncRelayCommand', members: [['IsRunning', 'bool'], ['CanBeCanceled', 'bool'], ['IsCancellationRequested', 'bool'], ['ExecutionTask', 'Task']], closed: true, bases: ['IRelayCommand', 'ICommand'] },
  { name: 'RelayCommand', members: [], closed: true, bases: ['ICommand', 'IRelayCommand'] },
  { name: 'AsyncRelayCommand', members: [['IsRunning', 'bool']], closed: true, bases: ['ICommand', 'IAsyncRelayCommand'] },
  { name: 'DelegateCommand', members: [], closed: false, bases: ['ICommand'] },
  { name: 'Task', members: [['IsCompleted', 'bool'], ['IsFaulted', 'bool'], ['IsCanceled', 'bool'], ['Result', 'object'], ['Status', 'object'], ['Exception', 'object']], closed: false },
];

const MAP = new Map<string, BuiltinType>();
for (const t of TABLE) if (!MAP.has(t.name)) MAP.set(t.name, t);
/** Names that are known framework bases but whose member list we do not model (the type stays "open"). */
const KNOWN_OPEN = new Set(['Window', 'UserControl', 'Page', 'Control', 'FrameworkElement', 'DependencyObject', 'ViewModelBase', 'NavigationWindow', 'Application', 'ContentControl', 'Panel', 'Grid', 'Exception', 'IDisposable', 'ValueType', 'Enum', 'Attribute', 'MarkupExtension', 'IValueConverter', 'IMultiValueConverter', 'INotifyDataErrorInfo', 'IDataErrorInfo', 'ValidationRule', 'DataTemplateSelector', 'Freezable', 'TypeConverter', 'IEquatable', 'IComparable', 'IComparer', 'IEqualityComparer', 'EventArgs', 'Stream', 'Thread']);

export const normalizeBuiltinName = (n: string): string => ALIASES[n] ?? n;
export const builtinFor = (simple: string): BuiltinType | undefined => MAP.get(normalizeBuiltinName(simple));
export const isKnownFrameworkName = (simple: string): boolean => MAP.has(normalizeBuiltinName(simple)) || KNOWN_OPEN.has(simple);
export const isSequenceName = (simple: string): boolean => !!MAP.get(normalizeBuiltinName(simple))?.sequence;
export const isDictionaryName = (simple: string): boolean => simple === 'Dictionary' || simple === 'IDictionary' || simple === 'IReadOnlyDictionary' || simple === 'SortedDictionary';
