# CPU views (Agent 08)

Rail entries **CPU** (`views/cpu/CpuView.tsx`, tabs Hot spots / Call tree / Flame graph / Callers & callees) and **Threads**
(`views/cpu/ThreadsView.tsx`, Advanced mode). Both are lazy chunks (`React.lazy` in `ProfilerPanel.tsx`); nothing loads before the profiler
window opens (`tests/profiler/lazyImports.test.ts` guards the static import graph; text lives in `strings.cpu.ts`, which is imported **only**
by lazy code, never re-exported from `strings.ts`).

## Component map
| File | Role |
|---|---|
| `views/cpu/CpuProvider.tsx` | Creates one `CpuQueries` per open recording. Applies the shared filter during render (so children never fetch with a stale one): master-timeline brush (debounced 150 ms), thread, Running/All samples, hide idle, collapse framework frames. Bumps `rev` -> every view refetches; in-flight requests are cancelled (`AbortSignal`). Provides `CpuContext { queries, session, rev, myCode }`. |
| `views/cpu/CpuView.tsx` | Tab strip, toolbar (My code only [default ON in Simple mode], Hide idle, Running/All + `ExplainPopover`, thread selector), quality banner (lost events / partial), one-sentence takeaway, coach mark, lazy tab body. `scopeOf()` maps thread ids to UI/pool/one/all. |
| `views/cpu/HotSpotsView.tsx` | `VirtualList` + `PagedRows` (pages of 100, at most 6 kept). Host-side sort (`exclusive`/`inclusive`/`name`), host-side search (debounced 250 ms), compare mode (`cpu.diff`), action strip, context menu. |
| `views/cpu/CallTreeView.tsx` | `VirtualTree` over `CallTreeModel` (lazy children, page 500 + "...and N more" row), Expand hot path, bottom-up, collapse framework frames, heat basis total/parent, breadcrumbs, `*` expand-below (<= 200 nodes). |
| `views/cpu/FlameGraphView.tsx` | Canvas renderer. State: zoom window (`FlameView`), zoom stack, selection, hover, search. Pure maths in `cpu/flameLayout.ts`. |
| `views/cpu/CallersView.tsx` | Called by / Calls lists with shares, self-vs-children bar, back/forward history (`NavHistory`). |
| `views/cpu/ThreadsView.tsx` | `ThreadsPanel` (+ provider wrapper `default`): kind badge, running/waiting/native bar, lifespan; click sets the thread filter. |
| `views/cpu/parts.tsx` | `MethodLabel`, `CodeBadge`, `HeatBar`, `SortHead`, `CoachMark`, `ActionStrip`, `openMethodMenu`. |
| `views/cpu/cpu.css` | All styles (`kp-` classes, IDE tokens, `--prof-*`; container-query column dropping below 980 px). |
| `ui/kit/illustrations.tsx` | Three tiny inline SVG sketches for the Explain drawer (`ExplainTopic.illustration`). |
| `cpu/*.ts` | Pure logic: `flameLayout`, `flameExport`, `takeaway`, `heat`, `names`, `treeModel`, `asyncUtil` (`Latest`, `PagedRows`, `NavHistory`), `cpuStore` (zustand), `useCpu` (`useFetch`, `useDebounced`), `sourceNav` (`goToSource` via `EditorService.openFile`, copy, download). |

## Data flow and budgets
* Every table/tree/flame request goes through `CpuQueries` (one instance per recording). `useFetch` keeps the previous data while the next
  answer loads (no flicker, scroll kept) and publishes only the newest answer (`Latest` sequence numbers). A cancelled request is silent.
* Hot spots hold <= 6 pages x 100 rows; the call tree holds only expanded nodes; the flame graph holds one response (<= 5 000 boxes).
  Sorting, filtering and searching never run in JS.
* First paint: rows are mounted through `VirtualList` (50 000 rows -> ~35 mounted, asserted in `tests/profiler/cpuViews.test.ts`).
  Flame drawing is `O(visible boxes)`; hit-testing is `O(log n)` (100 000 boxes x 2 000 lookups < 500 ms asserted).
* No timers run while hidden (the only timers are debounces and a 180 ms zoom animation, skipped under `prefers-reduced-motion`).

## Honest labels
Times are **Sample time (wall-clock)**; "All samples" includes waiting (explained in the popover); "Running only" is a CPU-like estimate.
Lost events / incomplete recordings show a banner. The "mostly waiting" remark in the takeaway is worded **Suspected**.

## Keyboard map
| Where | Keys |
|---|---|
| Rail | `3` CPU, `7` Threads (Advanced) - existing shell keys |
| Hot spots | Up/Down/PgUp/PgDn/Home/End move, **Enter** = Go to source, double-click = Go to source, right-click = menu |
| Call tree | Up/Down, **Left/Right** collapse/expand (VirtualTree), **Enter** = Go to source, **`*`** expand all below (<= 200), right-click menu |
| Flame graph (canvas focused) | Up/Down = parent/child (swapped in Flame layout), Left/Right = neighbour box, **Enter** = zoom, **Esc** = zoom out, **Home** = reset zoom, click = zoom, double-click = source, right-click menu |
| Callers & callees | double-click a row = look at that method, Back/Forward buttons |
| Anywhere in the profiler | `Esc` clears the time range (shell) |

## Deviations from the task text / UX spec (honest list)
* **Thread-kind badge per Hot-spot row**: the host gives no thread per method row; the thread scope is shown in the toolbar and the takeaway instead.
* **Threads sparkline**: the host keeps no per-thread timeline; the Threads page shows a running/waiting/native share bar and the lifespan.
* **"Show in Call tree"** selects the method among the **bottom-up roots** (methods with self time). A method without self time cannot be found that way (a friendly note says so).
* **Coach marks** are remembered in `localStorage` (`kekenik.profiler.coach`), not in IDE settings.
* **PNG/SVG export** uses a download link (`<a download>`): not verified in the real WebView; "Copy as text" works through the clipboard service.
* Compare: baseline = another recording of any project in the list; the join key is `namespace|type|name|module`.

## Tests
```bash
NODE_OPTIONS=--max-old-space-size=1536 npx tsc --noEmit
npx vitest run src/features/profiler tests/profiler tests/registries.golden.test.ts
cd tools/ProfilerHost.Tests && dotnet test -m:1 --filter "FullyQualifiedName~CpuDiffTests|FullyQualifiedName~GoldenTests|FullyQualifiedName~CpuUnitTests"
```
