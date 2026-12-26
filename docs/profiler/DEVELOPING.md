# Kekenik Profiler — developing

## Commands
```bash
npm ci --ignore-scripts --no-audit --no-fund
NODE_OPTIONS=--max-old-space-size=1536 npx tsc --noEmit
npx vitest run src/features/profiler tests/profiler tests/registries.golden.test.ts
dotnet test tools/ProfilerHost.Tests -c Release          # builds host + fixtures; .NET 8 runtime and .NET 10 SDK
KK_PERF_OUT=$PWD/perf.jsonl dotnet test tools/ProfilerHost.Tests -c Release --filter Category=Perf
node scripts/profiler-budgets.mjs perf.jsonl             # compare with docs/profiler/budgets.json
npm run lint:workflows
pwsh scripts/publish-profiler-host.ps1                   # what the portable ZIP contains
```
Do not run the .NET tests while vitest or a build is using the memory of a 2 GB machine: recordings refuse to start
under 300 MB free.

## Add an insight rule
1. A class deriving from `Rule` in `tools/ProfilerHost.Core/Insights/Rules/` (`AppRules.cs` or `RuntimeRules.cs`): id,
   category, needed data (`Need`), thresholds in `Thresholds.cs`, texts in `InsightTexts.cs`.
2. Heuristic? Confidence **Suspected**.
3. `InsightRuleTests.cs` needs a positive and a negative input for every rule id.
4. A Learn article in `docs/profiler/LEARN/` (bundled into the app) if it introduces a new idea.

## Add a view
1. Component under `src/features/profiler/views/`, lazy-loaded from `ProfilerPanel.tsx`; add the id to `ViewId`/`RAIL` in
   `store/uiStore.ts`.
2. Data through `host/*Queries.ts` and `useQuery`; page everything; respect the time range.
3. Pure logic next to it in a `.ts` file with vitest tests; strings in `strings*.ts`.
4. Nothing new may be statically reachable from `register.ts` (`tests/profiler/lazyImports.test.ts`), and
   `panel.leak.test.ts` must stay green.

## Add a host message
`Protocol/Messages.cs` ↔ `host/protocol.ts`, a golden file in `tools/ProfilerHost.Tests/golden/` (read by xUnit **and**
`protocolGolden.test.ts`), an entry in `PROTOCOL.md`.

## Add a fixture
A console project under `tools/ProfilerFixtures/<Name>/` using `Shared/` (`--selfcheck`, `--gate`, `--hold`, `--out`)
with a **known answer**, then an accuracy test. Tests start the host from `Fixtures.HostDll` (its own output folder).

## Budgets
A test records a number with `Perf.Record("metric", value)`; add the metric to `budgets.json`. CI fails above baseline
+ 25 % or when a budgeted metric disappears.
