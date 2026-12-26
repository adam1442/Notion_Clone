# Handoff 08 -> Agent 09

Branch `agent/profiler-08-ui-cpu` (from `agent/profiler-07-ui-shell-live`). Read [UI_CPU.md](UI_CPU.md) first.

## Summary
The **CPU** page (Hot spots, Call tree, Flame graph, Callers & callees) and the **Threads** page are real now, with source navigation,
the shared time range, host-side sort/search/paging, a one-sentence takeaway, beginner help (tooltips, Explain drawer with sketches,
coach marks) and a lightweight **Compare** (`cpu.diff`, new in C# with xUnit tests). Memory / GC / Events / UI Freezes / Insights are still placeholders.

## Contracts others rely on
* `useCpuStore` (`cpu/cpuStore.ts`): `selected` (a `SelectedMethod`), `threads`, `samples`, `myCode`, `tab`; `findInFlame(name)`, `showInTree(methodId)`.
  Other views (Insights, Freezes) can deep-link: `useProfilerUi.getState().setView('cpu'); useCpuStore.getState().set({ tab: 'hotspots', threads: [id] })`.
* `CpuProvider` + `useFetch(fn, deps)` (`cpu/useCpu.ts` / `views/cpu/CpuProvider.tsx`) are reusable for any view that needs `CpuQueries` with the shared filter.
* `cpu.diff` (`CpuQueries.diff(baselineId, page)`), `FlameRow.category/selfMs`, `QueryParams.compareSessionId` - see PROTOCOL.md "Changes by Agent 08".
* `goToSource(method)` / `copyName` / `downloadBlob` in `cpu/sourceNav.ts` (lazy-imports `EditorService`).
* `ExplainTopic.illustration` + `ui/kit/illustrations.tsx` for drawer sketches.
* `strings.cpu.ts` is imported only from lazy code. **Do not re-export it from `strings.ts`** (the lazy-import test fails).

## Tests
See UI_CPU.md ▸ Tests. New: `tests/profiler/cpuLogic.test.ts` (29: flame layout/culling/zoom/hit-test/search/neighbours/text fit, takeaway, heat+contrast,
names, tree model, Latest/PagedRows/NavHistory), `cpuViews.test.ts` (15 jsdom smoke tests: empty/loading/error/50 000 rows/compare/tree/flame/callers/threads, no console errors),
`cpuDiffQuery.test.ts` (3), C# `CpuDiffTests` (5: sign and size of the change, different lengths, identical recordings, My-code filter, flame categories).

## Known bugs / limits
* Nothing was seen on a real screen (no browser): layout, light/dark colours, DPR crispness, the context menu and the PNG/SVG download in the WebView are unverified.
* `cpu.diff` loads the baseline cache, reduces it to a per-method table, then loads the open recording: switching between two recordings costs two cache loads per compare query (cached results per page are not kept on the host).
* A method key joins by `namespace|type|name|module`; overloads / generic instantiations with the same key are summed (self) / max-ed (total).
* Flame graph: zoom is client-side (no re-query), so a 5 000-box cap applies to the whole recording, not per zoom.
* "Find in Flame graph" matches by the displayed name; the Hot-spots name and the flame name use the same host text.
* Overview "top things" still use `setView` only (they do not pre-select a method).
* Per-row thread badge and per-thread sparkline are missing (host has no such data) - see UI_CPU.md ▸ Deviations.

## TODO for Agent 09 (Memory view), in order
1. Memory view on `HeapQueries` / `LeakQueries`; reuse `CpuProvider`'s pattern (provider + `useFetch`) for `HeapQueries`.
2. Look at the CPU views on a real screen (dark + light, 100/125/150 %); run the contrast audit over `--prof-*` text uses.
3. Wire Overview cards / findings to `useCpuStore.getState().set({ selected, tab })` so they land on the right method.
4. Persist "Mark moment" bookmarks (carried over from Agent 07).
5. If the flame graph feels slow on a 5 000-box response on a weak PC, move `layout()` to the animation frame budget (it is already O(visible)).
