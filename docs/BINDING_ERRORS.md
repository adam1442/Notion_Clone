# WPF BINDING ERRORS — Agent 24

## Pipeline
`Run console line / DAP output event → tap.ts (substring test "System.Windows.Data") → store.ts (BindingErrorParser → grouped map + raw ring) → panel / status badge`.
Nothing is loaded or copied for non-WPF output: the tap costs one `indexOf` per line; parsing starts at the first matching line.

## Files (`src/features/bindingErrors/`)
`parser.ts` (tolerant parser + `BindingErrorParser` with continuation, `groupKey`, `simpleTypeName`) · `explanations.ts` · `selfChecks.ts` (32 checks) · `tap.ts` · `store.ts` (groups ≤2000, raw ring `bindingErrors.bufferLines` default 2000, sessions ≤20, ignore patterns in `bindingErrors.ignored`) · `linker.ts` (XAML ranking, ViewModel/converter location) · `actions.ts` · `BindingErrorsPanel.tsx` (lazy tool window) · `widget.tsx` (status badge) · `enableOutput.ts` (+10 checks) · `applyEnable.tsx` · `provider.ts` (lightbulb on App.xaml.cs) · `register.ts` · `settings.ts`.

## Parser
Handles: any prefix before `System.Windows.Data`, levels Critical/Error/Warning/Information/Verbose, numbers (40, 39, 4, 5, 6, 7, 8, 16/17, 23, …), localized message text (fields are found by their fixed `BindingExpression:` / `DataItem=` / `target element is` / `target property is` labels; kind falls back to the number), Persian/Unicode names, generic type names (``Vm`1[[System.String, …]]``), `DataItem=null`, trailing exception text, and lines split over several output lines (pending header + continuation, flushed on the next unrelated line or 300 ms later). Verbose chatter (Information/Verbose, or Warning ≥ 50) is flagged `noise` and dropped unless `bindingErrors.includeVerbose`.

## Getting the lines to us
1. **Helper** `wpf.enableBindingErrorOutput` / lightbulb “Enable WPF binding error output” on `App.xaml.cs`: previews, takes a Local History snapshot (`before`), inserts into `OnStartup` (existing override reused, otherwise one is added) before `base.OnStartup`:
```csharp
#if DEBUG
PresentationTraceSources.Refresh();
PresentationTraceSources.DataBindingSource.Listeners.Add(new ConsoleTraceListener());
PresentationTraceSources.DataBindingSource.Switch.Level = SourceLevels.Warning | SourceLevels.Error;
#endif
```
plus `using System.Diagnostics;` (and `System.Windows` if a new override is needed). Idempotent (detects `DataBindingSource`). API names/namespace confirmed by documentation snippets (System.Diagnostics, WindowsBase).
2. **Debug console**: `debug/session.ts` forwards every DAP `output` event (except telemetry) to `tapDebugOutput`; `debugForwarded` is set when a binding line arrives that way (feature detection, shown in the panel hint). ⏭ whether netcoredbg forwards `OutputDebugString`/trace output is unverified; the ConsoleTraceListener route does not depend on it.
3. **Run console**: `runService.ts` calls `tapRunLine` for each line.

## Panel
Grouped by (kind, path, target element.property, data item type): count, first/last time, severity, session filter, text filter, severity filter, “show ignored”, raw lines view. Detail pane: explanation per number/kind, message, actions *Go to XAML binding*, *Go to ViewModel type*, **Create property in ViewModel** (runs the XAML quick-fix `xaml.createViewModelProperty` at the chosen binding), *Open converter*, *Copy*, *Ignore this pattern*. Status badge “⚠ N binding errors” (hidden at 0); optional toast on the first error per session (`toastOnFirst`) or auto-open (`autoOpen`); `clearOnRun`.

### Linking (best effort)
Scans already-parsed XAML of the WPF project service (cap `maxXamlFiles`, ≤2.5 s, yields every 25 files). Score: same path +4 (path contains the failed member +2, same head +1), target property +2, target element +2, `x:Name`/`Name` +3, inferred DataContext (agent X2 `dataContextAt`) equals the data item type +3. **High ≥ 9, Medium ≥ 6, Low otherwise**; top 8 shown with file:line and the attribute line.

## Verified vs assumed
* ✅ 32 parser checks + 10 helper-planner checks (node bundle), `tsc`, build.
* 🟡 Error-number meanings are WPF-internal (the docs say so); classification prefers the message text. 39 vs 40 and 4–8, 16/17, 23 follow common traces.
* ⏭ On device: ConsoleTraceListener output reaching stdout of a WinExe under `dotnet run`/`dotnet watch`; linking quality on real projects; DAP forwarding.
