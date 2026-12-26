# Handoff 14 (final review and release)

Branch `agent/profiler-14-final`, merged into `main`. Review table: [FINAL_REVIEW.md](FINAL_REVIEW.md).

## Changed
* `host/insightsQueries.ts`: `loadInsights` / `newestSnapshotId`, shared by the Insights page and the Overview score.
* Removed `views/PlaceholderView.tsx`. Version 0.2.0. Release notes: `../RELEASE_NOTES_0.2.0.md`.

## Run
```
npx vitest run src/features/profiler tests/profiler tests/registries.golden.test.ts
NODE_OPTIONS=--max-old-space-size=1536 npx tsc --noEmit
dotnet test tools/ProfilerHost.Tests -c Release     # do not run next to tsc/vitest on a 2 GB machine
```

## TODO, in order
1. Run the *Profiler* sections of `../WINDOWS_TEST_CHECKLIST.md` on a real Windows 10 PC, including a 4 GB one.
2. Screenshot review of every page, dark and light, 100/125/150 %; measure long tasks.
3. Persist "Mark moment" bookmarks; switch `memory/codeNav.ts` to `resolveSource`.
4. Decide whether the single-file bundle should be split so profiler code really loads on demand.
5. Idle host memory after an analysis (80–100 MB, target 60).
