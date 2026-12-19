# SCRATCH FILES (Agent 27)

Code: `src/features/scratch/`. Files live in `<data>/scratches/` (outside every repository).

## Creating / managing
File ▸ New ▸ **Scratch File…** (`Ctrl+Alt+Shift+Insert`, no conflict found in the three keymap schemes) → kind picker: C# Program (runnable), C# Class, JSON, XML, XAML, Markdown, Text. Explorer view **Scratches** (view switcher next to Solution / File System / Packages): open, run, rename, delete, reveal, **Promote to Project File…** (picks a folder; C# files get the owning project’s namespace through `project/namespace.ts`, same algorithm as New Item). Search Everywhere finds “Scratch: name”. Last-run metadata is stored in the KeyValueStore (`scratch.meta`).

## Running a C# scratch (`Ctrl+Shift+F10`, Run ▸ Run Scratch, editor bar “▶ Run Scratch”)
Setting `scratch.strategy` = auto / A / B.
- **A — generated project** (always works): `<data>/cache/scratch/<fnv(path)>/Scratch.csproj` (`OutputType=Exe`, TFM `net<major>.0` of the highest SDK or `scratch.targetFramework`, `ImplicitUsings`, `Nullable`, `PackageReference`s from `#:package Id@Version` / `//#:package …`, `#:property`, `#:sdk`), the scratch copied as `Program.cs` (real `#:` directives are commented out because a normal build rejects them), plus `ScratchInit.cs` (module initializer: UTF-8 console, for Persian output). Command: `dotnet run --project … --no-launch-profile [--disable-build-servers -p:UseSharedCompilation=false]`.
- **B — file-based apps**: `dotnet run <file>.cs` in the scratch folder; honours real `#:package/#:property/#:sdk` directives. **Detected at runtime**: `dotnet --version` ≥ 10 *and* a probe program (`probe.cs` printing a marker) must succeed; result cached per SDK version (`scratch.fileBased:<ver>`); “Check dotnet run file.cs Support” re-probes. `auto` uses B only when verified.
- Output goes to the **Run window** (session “Scratch name”) and to the **Scratch Console** tool window (last run, ≤1500 lines, ANSI stripped). Compiler / restore messages (`file(line,col): error CS…`, `error NU…`) are parsed into a clickable list (errors in the scratch jump to the line; they are **not** pushed to the Problems window).
- **Cancel** (Stop button / *Stop Scratch*) kills the process tree. One scratch runs at a time.
- **Cleanup**: after each run, generated project folders beyond `scratch.cacheMaxProjects` or `scratch.cacheMaxMb` are deleted (least recently used first); *Clean Up Scratch Build Cache* removes all.

## Editor support / limits
Scratch `.cs` files are ordinary models; the language server treats them as misc files (limited IntelliSense, no project references, no `#:package` types). `#:` directives get completion (`#:package`, `#:property` + common names, `#:sdk`) via a Monaco provider registered lazily on the first scratch open; no special syntax colouring. **Insert header** adds `#:package` / `#:property` examples.
