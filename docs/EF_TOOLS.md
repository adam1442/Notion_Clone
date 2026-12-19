# Entity Framework Core tools (Agent 29, part 13/14)

Code: `src/features/ef/` (window `EfPanel`, runner `service.ts`, tool provisioning `tool.ts`, pure builders/parsers `commands.ts`, error guidance `guidance.ts`, dialogs `dialogs.tsx`). Tool window id `entityFramework` (Tools ▸ Entity Framework, `Ctrl+Alt+Shift+E`). Nothing runs until the window or an action is opened.

## Detection
* EF projects: any `PackageReference` matching `EntityFrameworkCore`. If none, the window lists every project.
* DbContext classes: C# index (`getRuntime().allProjects()[].cs`, transitive bases ending in `DbContext`), else a bounded text scan (≤ 500 files).
* Design package: startup project must reference `Microsoft.EntityFrameworkCore.Design` (or `.Tools`) — otherwise a banner with **Add package** (`dotnet add package`, version = the project's EF Core version).

## Tool provisioning (`ef.toolLocation`, `ef.toolVersion`)
1. Portable: `<data>/tools/dotnet-ef/dotnet-ef(.exe)` → `--version`.
2. `dotnet ef --version` (local manifest or global).
Install: **portable** `dotnet tool install dotnet-ef --tool-path <data>/tools/dotnet-ef [--version v]` (falls back to `update` when already installed) or **local manifest** `dotnet new tool-manifest` (only when no `.config/dotnet-tools.json` exists upwards) + `dotnet tool install dotnet-ef`. Portable is recommended: no global state. `--json` support of `migrations list` is probed with `migrations list --help`.

## Window
Selectors: DbContext project, startup project, context, configuration, framework (only when the startup project multi-targets), `--no-build`, `--verbose`. Actions: Add Migration… (name validation, output dir, namespace; opens the new file), Remove Last (asks; `--force` only after a second warning when the last one is applied), Update Database… (target list incl. `0`, connection override), Script… (from/to, idempotent, no-transactions, output file; “idempotent + from” is blocked), Drop Database… (**two** confirmations, not switchable), DbContext Info, List contexts, Optimize, Bundle, Scaffold wizard (stretch). Migrations list shows Applied / Pending / Unknown (Unknown when no connection or older tool).

Runs reuse `startTask` (ANSI log, bounded ring `ef.logLines`, tree-kill Cancel, low-memory env from `build.lowMemoryMode`: `MSBUILDDISABLENODEREUSE`, `DOTNET_CLI_USE_MSBUILD_SERVER=0`, `UseSharedCompilation=false`). Commands that write files first snapshot the migrations folder (`ef.migrationsDir`, ≤ 80 `.cs`) to Local History.

### Guidance (`guidance.ts`)
Pattern → explanation + fix buttons: tool missing (install), Design package missing (add), multiple/no DbContext (choose), cannot create context (startup project / design-time factory), no provider (add provider package), build failed (turn off `--no-build`), tool older than runtime (update), startup project is a library, NU1202 tool/SDK mismatch (pin version in settings).

### Secrets
Connection strings (Update/Drop override, Scaffold) are passed as process arguments (no shell), **kept in memory only**, never written to settings/history, and replaced by `"***"` in the logged command line. Remember: they are visible to other local processes while the command runs.

## Verified vs assumed
* ✅ Self-checked in Node (*Entity Framework: Run Parser Self-Checks*): text/JSON migration parsing, version parsing, name validation, `script` argument shape, secret masking.
* 🟡 Option names are from the public EF CLI docs, not from a run (`--output-dir`, `--namespace`, `--idempotent`, `--no-transactions`, `--connection`, `--force`, `--no-build`, `--verbose`, `--framework`, `--configuration`, `--context`, `--startup-project`, `--project`, bundle/optimize/scaffold options).
* 🟡 `--json` output wrapper (BEGIN/END markers, `data:` prefix) is parsed tolerantly; confirm on a real tool.
* The web preview has a labelled **demo simulator** (`platform/web/simEf.ts`): install, list, add, remove, update, script, drop. It proves UI flow only.
