# ACCEPTANCE — Windows 10 22H2 script for the human (no dev tools needed)

Every step: **Action → Expected → If it fails send me**. Tick the box in `docs/WINDOWS_TEST_CHECKLIST.md` ("WPF roadmap W5") or reply with the step numbers. "Diagnostics bundle" = the 4 items of the table in section 7.
Prerequisites: Kekenik Code installed, .NET **8 and 11** Desktop Runtimes installed (11 may be a preview), one font installed **per user** (e.g. right-click a .ttf → "Install for current user"), Power Save switchable from the status bar / settings.

## 1. Typing (W1)
1.1 Open `#/dev/xaml-typing` (dev route) → press **Run all** → Expected: all rows green (4 999+ assertions). Fail → screenshot + Diagnostics bundle.
1.2 Open any `.xaml`, type `<Button` then `/` → Expected: `<Button />` (self-close) with the caret before `/>`. Type `<Grid>` then `</` → Expected: `</Grid>` completed. Type `/` inside an attribute value (`Source="a/b"`) → Expected: plain `/`, nothing auto-inserted. Type `/` in a comment and in `{Binding Path=A/B}` → plain `/`. Fail → the exact line you typed + what appeared.
1.3 Rename a tag: click inside `<Border>` name, change to `Grid` → Expected: `</Border>` changes too; do the same editing the **end** tag → the start tag follows.

## 2. Completion (W2)
2.1 In `<StackPanel><Button |` press Ctrl+Space → Expected: **no** `Grid.Row`/`DockPanel.Dock`; inside `<Grid><Button |` → `Grid.Row`, `Grid.Column` present.
2.2 `<Grid ColumnDefinitions="|"` → Expected: `Auto`, `*`, `2*`… and counts; `Grid.Column="5"` with `ColumnDefinitions="*,*"` → warning "outside the declared columns".
2.3 `<Window.|` → Expected: ~40 property elements (Resources, TaskbarItemInfo…), no control types.
2.4 `<Trigger Property="|` inside a `Style TargetType="Button"` → `IsMouseOver`, `IsPressed` offered.
2.5 `d:` attributes (`d:DataContext`, `d:Background`) offered when the `d` prefix is declared.
2.6 On a project targeting `net8.0-windows`, type `ThemeMode="System"` on `Window` → warning "needs .NET 9"; on `net11.0-windows` → no warning. Fail → the .csproj `<TargetFramework>` line + screenshot.

## 3. Preview (W3 + W4)
3.1 Open **3** different `.xaml` files in 3 tabs; for each choose **Split**; set zoom 50 % / 100 % / 200 % → Expected: switching tabs keeps each tab's own zoom and picture (no flicker between files). Fail → which tab shows another file's picture.
3.2 Preview a `TextBlock FontFamily="<your per-user font>"` and one with `Segoe UI` → Expected: both render in the right face. Run **Preview Diagnostics** (command palette) → Expected: "fonts: … per-user …" lists your font; the system font is listed too. Send the report text if either renders in the fallback face.
3.3 With .NET 8 **and** 11 Desktop Runtimes installed, open a `net11.0-windows` project's XAML → Expected: banner says the preview uses the newest runtime (11) or names the TFM; no "runtime missing" banner. Remove the 11 runtime (or use a project TFM you have no runtime for) → banner tells which runtime to install.
3.4 `ColumnDefinitions="Auto,*"` on a Grid renders as two columns; `ThemeMode="System"` renders (Fluent look on 11); switch the preview to RTL and to another culture → Expected: layout mirrors / numbers & dates change.

## 4. .NET 11 / C# 15 (W5)
4.1 File ▸ New project/item: create a WPF app targeting `net11.0-windows` (use `dotnet new wpf -f net11.0` from the terminal if the wizard only offers older TFMs — the project wizard TFM wiring is **not** done in W5, see HANDOFF-W5). Build (Ctrl+Shift+B) → Expected: Build succeeded. Run → window opens. Hot Reload: change a `Text=` while running → updates. Debug: breakpoint in a button handler → hits. Bindings errors panel: add `{Binding Nope}` → listed.
4.2 Add to a view model (needs `<LangVersion>preview</LangVersion>` until .NET 11 GA): `public union Pet(Cat, Dog);`, `public closed class Shape {}`, `static class E { extension(MainViewModel m) { public string Caption => "x"; } }`, `public string Name { get => field; set => SetProperty(ref field, value); }`. Bind `{Binding Name}` and `{Binding Caption}` in XAML → Expected: **no** yellow/blue "binding path not found" for them; `{Binding Nmae}` still reports. Hover keywords in the C# editor: `union`, `closed`, `extension`, `field` are coloured as keywords but a variable named `union` is not.
4.3 Project properties ▸ Build ▸ Language version → list contains `15.0`, `14.0`, `preview`.
4.4 Inspections (open a XAML file, Alt+Enter on the marker): `<ScrollViewer><ListBox ItemsSource="{Binding Items}"/></ScrollViewer>` → warning "UI virtualization is off" + fix "Remove wrapping ScrollViewer"; `Margin="0"` → faded + "Remove redundant attribute"; `Name="a" x:Name="a"` → fix "Remove 'Name'"; `Click="OnSave_Click"` caret on it → "Convert Click handler to Command binding" (adds `[RelayCommand] Save()` when the DataContext is detected); `{Binding Foo}` missing in VM → "Create property"/"Create command" for `Command=`; unused `x:Key` in a dictionary → hint + "Safe delete". Settings ▸ Editor ▸ XAML ▸ Diagnostics lists `xaml.inspections.*`; set one to *off* → marker disappears. Fail → screenshot + the XAML snippet.

## 5. Low resources
5.1 Turn **Power Save** on. Open 3 XAML previews (Split). Open Task Manager ▸ Details, note **Kekenik Code (WebView2 total)** and **XamlPreviewHost.exe**. Expected ceilings (headless *proxies*, not measured on Windows): IDE+WebView2 < 700 MB, each preview host < 250 MB, markers for emptyText/gridOverlap disappear in Power Save, preview refresh happens on save. Send the three numbers.
5.2 Timing proxies measured headless on Linux (2 CPUs): parse+diagnostics 2 000-line XAML ≈ 42 ms, completion ≈ 1.6 ms (cached parse) / ≈ 25–31 ms (cold parse; budget 30), C# index of 1 000 files ≈ 0.26 s. Typing in a 2 000-line XAML should feel instant; if completion takes > 0.3 s send a Preview Diagnostics report + file size.

## 6. Not covered by W5 (known gaps, do not report as bugs)
WPF project templates for `net11.0-windows` with `ThemeMode`/DI host, status-bar Desktop-Runtime warning for the **project** TFM (logic + tests exist: `features/dotnet/sdkRuntime.ts`), Go-to-ViewModel/Structure grid cells, nested/generic binding-path completion beyond what existed, extract-colour-to-resource polish, preview inspector/overlays/design edits (W4).

## 7. What to send me if something fails
| Symptom | Send |
|---|---|
| Any crash / blank window | IDE log folder (see `docs/TAURI_HANDOFF.md` ▸ Logs; zip the newest 2 files) |
| Preview wrong / blank / font wrong | **Preview Diagnostics** report text (command palette) + `XamlPreviewHost` stderr log (bounded 256 KB, written by `Log.cs`, path shown in the report) |
| No C# IntelliSense / false C# errors | Output ▸ **Language Server** (whole text) + `dotnet --list-sdks` and `dotnet --list-runtimes` output |
| Build/run/debug problem | Output ▸ Build text + the `.csproj` |
| XAML marker / fix wrong | screenshot, the XAML (≤ 30 lines), the code in the marker tooltip (e.g. `xaml.virtualizationKiller`) |
