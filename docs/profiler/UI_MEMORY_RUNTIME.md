# Memory, GC, Events, UI Freezes pages and the master timeline (Agent 09)

Code: `src/features/profiler/`. Text: `strings.mem.ts` (`MEM`, `GCS`, `EVT`, `FRZ`, `TL`; lazy-only, never re-export from `strings.ts`). Styles: `views/pages.css`
(`kp-` classes, `--prof-*` tokens, dark + light). All pages are `lazy()` chunks of `ProfilerPanel`; nothing loads before the window opens.

## Component map
```
timeline/timelineMath.ts     pure: lane layout, bucketIndex, zoneAt/applyDrag (new/move/left/right), wheelZoom, hitMarker, stepMarker, nearestTime, MARKER_VIEW
views/MasterTimeline.tsx     ONE canvas, 4 lanes, brush, wheel zoom + debounced re-query, hover read-out, marker click, keyboard, collapsible
store/timelineStore.ts       all timeline.series by id + markers + collapsed flag;  store/focusStore.ts  "show this event" (marker click -> page)
useQuery.ts                  generic one-in-flight fetch hook (same rules as the CPU useFetch)

memory/memLogic.ts           formatting (binary units, spaced thousands), type/diff row models, diff headline, quick filters, GC thresholds + chips,
                             histogram bins, percentile, stacked series, slice bar
memory/pathModel.ts          retention path -> chain nodes (collection internals folded in Simple mode), tabs, copy text, code targets
memory/leakAssistant.ts      pure reducer of the 4-step flow          memory/memStore.ts   zustand: snapshots, A/B, filters, side panel, progress
memory/snapshotService.ts    take (progress + cancel), list, delete, rename   memory/HeapProvider.tsx  HeapQueries + LeakQueries context
memory/codeNav.ts            type/field -> declaration by regex search over *.cs (platform().search), then EditorService.openFile
runtime/RuntimeProvider.tsx  RuntimeQueries context, brush (debounced 150 ms) -> filter -> rev     runtime/freezeLogic.ts  how-to-fix texts, sorting, GC overlap

views/memory/   MemoryView (tabs + side panel) SnapshotBar TypesTable DiffView InstancesDrawer RetentionViewer DominatorsView LeakAssistant memParts
views/gc/GcView.tsx        status chips, stacked heap, counts, pause bars, histogram, gauge, LOH/POH, events table, explainer, Allocations tab
views/events/EventsView.tsx  Exceptions, Lock waits, Thread pool, Startup, Event log
views/freezes/FreezesView.tsx  strip, list, details (+ how to fix with before/after), GC cross-link, healthy card
```

## Behaviour
* **Master timeline** (shown on every page once a recording is open; the Memory page also works without one). Lanes: *Busy threads (sampled)*
  (UI vs other; falls back to `cpu`), *Memory* (working set + GC heap, one scale), *Allocation rate (estimated)*, *Events* (GC pauses, exceptions, lock waits;
  UI freezes as red bands through all lanes; snapshot flags and bookmarks as dashed lines). Drag = select, edges/body = resize/move, double-click or `0` =
  reset, wheel = zoom the visible window (data re-queried 250 ms after the last change, ≤ 1 000 points), click a marker = open it (`useFocus` + page),
  hover = read-out across lanes. One `requestAnimationFrame` is scheduled only when something changed; no timers otherwise, no animation.
* **Memory**: snapshot bar (Collect-garbage-first explained, progress + cancel, list with A/B, rename, delete), Types (host-paged, 100 rows/page, ≤ 6 pages kept),
  Compare (headline sentence, ▲/▼ chips with signs), Instances drawer (identity = type + `#n`; address only in Details mode), Retention viewer (root card → hops,
  Simple = host `friendlySteps`, Details = fields/addresses/sizes, tabs per path signature, copy, go to code), Retained size (on demand, progress + cancel, blocked
  while recording, lazy tree, slice bar), Leak assistant (4 steps, optional 3rd snapshot; findings and candidates are always "Suspected").
* **GC**: chips use `GC_THRESHOLDS` (starting values from INSIGHTS.md): time in GC ≤ 3 % ok / ≤ 10 % watch / more = problem; longest pause ≤ 50 / ≤ 100 ms;
  Gen 2 per 10 s ≤ 0.3 / ≤ 1; forced `GC.Collect` 0 / ≤ 2; fragmentation ≤ 20 % / ≤ 40 % (the last is ours). Overall = the worst chip. Allocation numbers carry **Estimated**.
* **Events / Freezes**: see UI_FREEZE.md for the meaning. Everything on the Freezes page carries **Suspected**; the unmeasured queue delay is stated, not guessed.

## Keyboard
Timeline (focused): `←` `→` move selection, `+` `-` resize, `Z` zoom to the selection, `0` reset, `,` `.` previous/next marker, `Enter` open it, `Esc` clear.
Retention chain: `↑` `↓` `Home` `End` move, `Enter` opens the code. Lists: VirtualList keys. Tabs/filters: normal Tab order; `1`–`0` still switch pages.

## Performance notes
* Mounted DOM is bounded by the list windows (tests: 50 000 types, 3 000 GC events, 2 000 log rows → < 80 rows mounted).
* GC events / exception groups / event log are fetched once (≤ 2 000 / 300 / 2 000 rows, "Showing X of Y" when more) and filtered in the page: these are not host-paged.
  Types, diff, instances and dominator children are host-paged.
* Charts: `TimeChart` (new optional `readout` so the stacked area shows layer values, not sums; `colorOf/prepare/useCanvasBox` exported), canvases for pause bars,
  slice bar, freeze strip and the master timeline. ≤ 1 000 points per series.
* One request in flight per view (`useQuery`/`usePagedRows` drop older answers and abort), views free their data on unmount, no `backdrop-filter`.

## Tests
`npx vitest run tests/profiler` (timelineMath 10, memLogic 23, leakAssistant 6, memoryViews 26 jsdom). E2E (Windows CI, real host): `tests/e2e/profilerMemory.e2e.ts`
(needs `KK_PROFILER_HOST`, `KK_FIXTURE_ALLOCCOUNT`, `KK_FIXTURE_STATICEVENTLEAK`).

## Deviations
* "Has finalizer" quick filter is shown disabled: the snapshot index has no per-type finalizer flag.
* Instance rows have no per-object "Why alive?" for a diff row until the type id is resolved by name (the viewer does that with one `heap.types` call).
* Type → file uses a text search over `*.cs` (declaration regex), not the language server.
* The Memory page needs no recording; the timeline strip is hidden without one.
