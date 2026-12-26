# Handoff 06 → Agent 07

Branch from `agent/profiler-06-leak-analysis`. Read `RETENTION.md` first.

## Summary
The host answers "why is this alive?" (shortest root paths with beginner sentences), "what would be freed?"
(dominator tree, retained sizes), "what keeps growing?" (leak candidates) and runs 11 **Suspected** heuristics.
Still **no UI**.

## File map (added)
```
tools/ProfilerHost.Core/Heap/  AnalysisMessages, TypeKinds
  Paths/      RootSearch, FriendlySteps, HeapViewPaths
  Retention/  DominatorTree, DominatorCache, HeapViewRetention
  Leaks/      LeakDetector, HeapViewLeaks (rule list, findings)
  Wpf/        RuleContext, HeldUiRules, BindingAndDataRules, RuleText
tools/ProfilerHost.Tests/      FakeHeap, RetentionTests, LeakRuleTests, LeakAnalysisTests, LeakGoldenTests,
                               golden/heap-leak.*.json
src/features/profiler/         host/leakQueries.ts, insights/retentionFormat.ts
tests/profiler/leakQueries.test.ts
```
Changed: `SnapshotService` (routes, gate, `LeakCandidates`), `HostService`, `HeapView` (partial), `KHeap`,
`SnapshotBuilder`, `ClrMdSource` (base names), `HeapSource`, `protocol.ts`, `strings.ts`, fixtures `AllocCount`
(`--steps`) and `StaticEventLeakWpf` (`--unsubscribe`).

## Contracts others rely on
* `new LeakQueries(client, ref)`: `paths, dominators, retainedByType, topRetained, candidates, findings`, each with
  `{ signal, onProgress }`.
* `pathDisplay`, `findingDisplay`, `candidateDisplay` (pure) for the views; backticks in texts mark code names.
* `sourceHint` is a full type name: use it for "go to source".
* The UI must show the "Suspected" badge, `falsePositives`, `notes`, `partial` / `partialReason`,
  `mayBeConservative`, and must not add up `retainedByType` rows.
* Goldens: `KK_WRITE_GOLDEN=1 dotnet test tools/ProfilerHost.Tests --filter LeakGoldenTests`.

## CI
Code commit `fc823bc`: run 51921788710 green (Linux, Windows with real WPF, desktop build, workflow lint). The Linux job
needed one rerun because of an intermittent CPU test. Later commits on this branch change docs only.

## Run tests
```bash
export DOTNET_ROOT=$HOME/.dotnet PATH=$HOME/.dotnet:$PATH
dotnet test tools/ProfilerHost.Tests -c Release -m:1 -p:UseSharedCompilation=false --filter 'FullyQualifiedName~Leak|FullyQualifiedName~Retention|FullyQualifiedName~Heap'
NODE_OPTIONS=--max-old-space-size=1536 npx tsc --noEmit
npx vitest run src/features/profiler tests/profiler tests/registries.golden.test.ts
```

## Known bugs and limits
`RETENTION.md` (rule table: false positives and misses), `STATE.md` ▸ Agent 06. Not tried on a real Windows desktop.
Linux CI was already intermittently red in older CPU tests (see handoff 05).

## TODO for the next agent, in order
1. Harden the intermittent `CpuAccuracyTests` (table in `STATE.md`); they make CI red at random.
2. Views: snapshot list → "Why is it alive?" (path steps), dominator tree with `VirtualTree`, leak candidates,
   findings with the A/B wizard from `LEAK_WORKFLOW.md` (candidates work with 2 snapshots, better with 3).
3. Feed `heap.findings` into the Insights engine (`INSIGHTS.md`) and map `sourceHint` to source files.
4. Run the rules on a real WPF app and tune thresholds; watch for noise from WPF's own event wiring.
