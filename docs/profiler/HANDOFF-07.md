# Handoff 07 → Agent 08

Branch from `agent/profiler-07-ui-shell-live`. Read [UI_SHELL.md](UI_SHELL.md) first (file map, flow, formula, deviations).

## Summary
The profiler now has a real UI: Profile button / actions → build (Release) → run in the Run window → attach → record → stop → analyze →
Overview. Live monitor and Sessions page work against the host. **CPU, Memory, GC, Events, Threads, UI Freezes, Insights are
placeholders** (`views/PlaceholderView.tsx`); the data for them is already available through `CpuQueries` / `RuntimeQueries` /
`HeapQueries` / `LeakQueries`.

## Contracts others rely on
* `useProfilerUi` (`view`, `mode`, `preset`, `setView`, `showExplain(topic)`), `useTimeRange` (`range: {fromMs,toMs} | null`) — every view reads
  the range and passes it to `queries.setFilter({ range })`.
* `useSessions.selected` is the open `Session`; session reference for queries = `{ sessionId, ...(await getPaths()) }`
  (`session/paths.ts`: `sessionsDir`, `workspaceKey`).
* `useRecording.getState().context` = `{ name, configuration, framework, userModules, outputDirs }` of the last profiled project (use it for
  "my code" filtering: `userModules`, `outputDirs`); `null` for attached processes or sessions opened from disk (then ask the host).
* To add a view: replace its branch in `ProfilerPanel.tsx` (lazy `import()`), keep `kp-` classes and the kit; the rail already lists it.
* Kit: `ui/kit/kit.tsx`, `ui/kit/charts.tsx` (`TimeChart` takes any `ChartSource`; `ArraySource` for `Series`), `ui/kit/chartMath.ts`
  (formatters: `formatMs`, `formatMB`, `formatPercent`, `formatByUnit`).
* `model/health.ts`: `healthSummarizer.current = yourInsightsEngine` (Agent 10). `HealthInput` / `HealthSummary` are the interface.
* `model/errors.ts`: `describeError(e)` → `{ message, hint, actions }`; `views/fixActions.ts: runFix(action)`.
* Actions: `profiler.profileProject|profileCpu|profileMemory|profileStartup|attach|stop|snapshot|markMoment|open`.
* Golden registry update switch: `KK_WRITE_GOLDEN=1 npx vitest run tests/registries.golden.test.ts`.

## Run tests
```bash
NODE_OPTIONS=--max-old-space-size=1536 npx tsc --noEmit
npx vitest run src/features/profiler tests/profiler tests/registries.golden.test.ts
node scripts/check-case-collisions.mjs && node scripts/check-plugins.mjs && npm run lint:workflows
# real host (Windows CI does this): KK_PROFILER_HOST=<ProfilerHost.exe|.dll> KK_FIXTURE_CPURATIO=<CpuRatio.dll>
npx vitest run -c vitest.e2e.config.ts tests/e2e/profilerPanel.e2e.ts
```

## CI
Run 51928914628 on `6e70d63`: all four jobs green, including the Windows end-to-end (5.9 s).

## Known bugs / limits
See UI_SHELL.md ▸ Known limits and STATE.md ▸ Agent 07 ▸ Open problems. Nothing was seen on a real display.

## TODO for Agent 08, in order
1. CPU view: Hot spots / Call tree / Flame graph on `VirtualTree` + canvas flame, honouring `useTimeRange` and `useRecording.context`;
   label time as "Sample time (wall-clock)"; "Go to code" from `Method.file/line` (use the editor's open-at-line API) and the `sourceHint` types.
2. Wire the Overview "top things" buttons and card clicks to the new views (they already call `setView`).
3. Memory view on `HeapQueries` / `LeakQueries` (the Live page already takes snapshots: `useSnapshot.last`).
4. Persist "Mark moment" in the session (small protocol addition) and show bookmarks from `timeline.markers`.
5. Forward run-configuration args/env into `launchInRunWindow`; resolve custom output paths (`dotnet msbuild -getProperty:TargetPath`).
6. Look at the UI on a real screen (dark + light, 100/125/150 %), run `scripts/contrast-audit.mjs` rules over `--prof-*` text uses.
