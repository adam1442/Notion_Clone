# Handoff 09 -> Agent 10

Branch `agent/profiler-09-ui-memory-runtime` (from `agent/profiler-08-ui-cpu`). Read [UI_MEMORY_RUNTIME.md](UI_MEMORY_RUNTIME.md) first.

## Summary
Memory, GC, Events and UI Freezes are real pages now, and the master timeline has lanes, brush edit, zoom, marker navigation. The Insights page is still a placeholder.

## Contracts others rely on
* `useFocus.getState().focus({ kind, startMs, durationMs, label })` + `setView(...)`: "show this event". GC, Events (exceptions tab), Freezes and Memory (snapshot by `atMs`) read it. Insights can use it for every finding that has a time.
* `useMem.getState().set({ tab, viewId, a, b, why: { snapshotId, typeId, type, address? } })` opens a page state: e.g. a finding "Why alive?" -> `setView('memory'); set({ why })` (the HeapProvider must be mounted, i.e. the page open).
* `useTimeline` holds every `timeline.series` by id (`series['gcHeap']` ...), `useTimeRange` is unchanged.
* `useQuery(queries, rev, fn, deps, enabled?)` (`useQuery.ts`) and `usePagedRows` (`views/memory/memParts.tsx`) are generic; `RuntimeProvider` / `HeapProvider` are the contexts.
* `gcChips`, `GC_THRESHOLDS`, `toneOf` (`memory/memLogic.ts`): INSIGHTS.md rules should reuse these numbers (or replace them in one place). `FIX` (`runtime/freezeLogic.ts`) holds the freeze advice and before/after code.
* `goToDeclaration(type, field)` (`memory/codeNav.ts`), `buildChain/pathToText` (`memory/pathModel.ts`).
* `TimeChart` has an optional `readout(index)`; `colorOf`, `prepare`, `useCanvasBox` are exported from `ui/kit/charts.tsx`.

## Tests
`npx vitest run tests/profiler` (240 tests). Typecheck: `NODE_OPTIONS=--max-old-space-size=1536 npx tsc --noEmit`.
Windows e2e: `KK_PROFILER_HOST=... KK_FIXTURE_ALLOCCOUNT=... KK_FIXTURE_STATICEVENTLEAK=... npx vitest run -c vitest.e2e.config.ts tests/e2e/profilerMemory.e2e.ts` (CI step added to the Windows job).

## Known bugs / limits
* Nothing was seen on a real screen. Lane label overlap on very narrow panels, colour contrast of lines on the light theme, wheel zoom sensitivity and the DPR sharpness are unverified.
* "Has finalizer" is disabled (no per-type finalizer data). Type → file is a text search, not LSP.
* GC events / exceptions / event log are capped client lists (2 000 / 300 / 2 000), not host-paged.
* The diff "Why alive?" resolves the type id by name with `heap.types` (first exact match); a type with the same name in two modules gets the first.
* Exceptions show the throw site (top frame), not a stack (the host does not send one).
* Master timeline zoom re-queries with `RuntimeQueries` `range`; marker lists are capped at 500.
* Bookmarks are still not stored in the session (carried over from Agent 07).
* The leak assistant's third snapshot re-uses the same analysis; the snapshots it takes are named "Leak check: A/B/C" and stay in the list.

## TODO for Agent 10 (Insights), in order
1. Insights page on `heap.findings` + runtime facts; reuse `gcChips` numbers and `useFocus`/`useMem` deep links above.
2. Look at the four new pages on a real screen (dark + light, 100/125/150 %), contrast audit of `--prof-*` text uses.
3. Make Overview "top things" cards deep-link (method / snapshot / freeze) through the stores above.
4. Persist bookmarks in the session (protocol request) and show them in the Events log.
5. If the Event log should be a real raw log, add a paged `events.log` view to the host (kind, provider, level, text filter) instead of markers.
