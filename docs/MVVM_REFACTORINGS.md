# MVVM refactorings (agent 26)

Monaco code-action provider for C# (`src/features/mvvm/`): lightbulb / Ctrl+. and **Refactor This…**, plus actions under **Refactor ▸ MVVM**.

| id | Offered when | Result |
|---|---|---|
| `inpc.implement` | caret in a class that lacks pieces | adds `INotifyPropertyChanged`, `PropertyChanged`, `OnPropertyChanged([CallerMemberName])`, `SetProperty<T>(ref T, T, …)` — only the missing ones; usings (implicit usings respected), `?` annotations only when nullable is on |
| `inpc.convertProperty` | auto-property `{ get; set; }` | `_name` field (initializer moved) + `get => _name; set => SetProperty(ref _name, value);`; also adds missing INPC pieces |
| `inpc.toAuto` | trivial INPC property (SetProperty or `if (_x != value) { _x = value; OnPropertyChanged(); }` forms) | auto-property, backing field removed (only if not used elsewhere) |
| `toolkit.toObservable` | auto or trivial full property | `[ObservableProperty] private T _name;` (docs kept, other attributes → `[property: …]`, extra `OnPropertyChanged(nameof(X))` → `[NotifyPropertyChangedFor(nameof(X))]`), class made `partial` (enclosing types too), `using CommunityToolkit.Mvvm.ComponentModel;`, `: ObservableObject` when the class has no base. Title shows “(adds CommunityToolkit.Mvvm package)” when the project does not reference it → confirm → `NuGetService.install` (CPM aware) → edit |
| `toolkit.fromObservable` | field with `[ObservableProperty]` | full property (SetProperty when available, manual otherwise); `[NotifyPropertyChangedFor]` → `OnPropertyChanged(nameof(X))` |
| `command.create` | method, toolkit referenced | `[RelayCommand]` (+ `CanExecute = nameof(CanXxx)` when `CanXxx` exists), partial, `using …Mvvm.Input;` |
| `command.createPlain` | method, toolkit **not** referenced | `private ICommand? _xCommand; public ICommand XCommand => _xCommand ??= new RelayCommand(_ => X(), _ => CanX());` |
| `command.relayClass` | same | creates `RelayCommand.cs` (WPF `CommandManager`) next to the file, in the type's namespace |
| `collection.create` | a type name is selected inside a class | `public ObservableCollection<T> Ts { get; } = new ObservableCollection<T>();` + using |
| `partial.add` | class uses generator attributes but is not partial | adds `partial` (and to enclosing types) |

Every offer is produced by the same planner that applies it (offered ⇒ edit exists) and the plan is **recomputed on the current text when applied**, so actions are idempotent (after applying, the offer disappears). Multi-edit actions show a confirmation listing the changes (setting `refactor.mvvm.preview`). One undo step per action. EOL / indentation of the file are preserved; file-scoped and block namespaces both work (edits are offset based).

Settings: `refactor.mvvm.enabled`, `refactor.mvvm.preview`, `refactor.mvvm.commandCanExecute`. Auto lightbulb requests are skipped in Power Save Mode and for files > 400 KB.
Parsing uses a private `CsIndex` instance (declaration-level) plus a lexer-masked scanner for member spans (`model.ts`). Self-checks: action **MVVM Refactorings: Run Self-Checks** (48 checks, also run under node).
Known limits: single-file knowledge only (a base class from another file is recognised by name pattern: `ObservableObject`, `ViewModelBase`, `BindableBase`, …); property → observable conversion is offered only for trivial setters; attributes with several arguments on one line are moved as a block.
