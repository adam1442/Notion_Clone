# Retention paths, retained size and leak detection (Agent 06)

Code: `tools/ProfilerHost.Core/Heap/{Paths,Retention,Leaks,Wpf}`. Protocol: `PROTOCOL.md`. No UI yet.

## For beginners

### What is a GC root?
.NET frees an object when nothing can reach it any more. "Reach" starts at the **GC roots**: static fields, local
variables of running methods, GC handles and objects waiting for their finalizer. If there is a chain of references from
a root to your object, it stays in memory. That chain is the **retention path**: the answer to "why is this still alive?".

### Shallow vs retained size
* **Shallow size**: the object's own bytes. A `List<Order>` is about 32 bytes, however many orders it has.
* **Retained size**: everything that would be freed if this object were released: the list, its array, the orders that
  *only* this list holds. An order that something else also references is not counted.

### Why does an event handler keep my window alive?
`ThemeService.Changed += OnThemeChanged` stores a delegate inside `ThemeService`. The delegate points at your window.
The static event lives as long as the app, so the window does too, even after `Close()`.

Before (leaks):
```csharp
public EditorWindow()
{
    InitializeComponent();
    ThemeService.Changed += OnThemeChanged;
}
```
After:
```csharp
public EditorWindow()
{
    InitializeComponent();
    ThemeService.Changed += OnThemeChanged;
    Closed += (_, _) => ThemeService.Changed -= OnThemeChanged;
}
```
The profiler reports the first version as: *Held by the static event `ThemeService.Changed` → which calls a method on
`EditorWindow`*.

## Retention paths
* One breadth-first search from all roots; the parent chain of an object is a **shortest** path. Other paths may exist,
  and the result says so. `heap.paths` for one object lists up to `maxPaths` ways through different direct holders.
* **Lasting roots first** (static, thread static, handles), then stack roots, then the finalizer queue. A temporary local
  variable therefore never hides a static cause. Stack paths carry `mayBeConservative`.
* Weak handles and `WeakReference` targets are not references and never appear. **Dependent handles**
  (`ConditionalWeakTable`) are followed as key → value; such a hop has no field name.
* Field names are recovered from value records. They are unknown (`null`) for references inside structs (for example
  dictionary entries), array elements past the first 16, and when previews were truncated.
* Runs of the same link collapse into one hop with `repeat`. For objects deeper than 8 448 hops only the start and the
  end of the chain are kept (`truncated`), so looking at many instances stays cheap.
* For a type, up to 500 evenly spaced instances are sampled and grouped by (root, chain of types).
* `friendlySteps` hides delegate, list, dictionary and array plumbing; `hops` keeps everything for an advanced view.

## Dominators and retained size
D **dominates** X when every path from any root to X goes through D. A virtual super-root points at all roots, so an
object held by two roots belongs to neither. Lengauer–Tarjan with path compression, iterative (checked against a brute
force definition on 300 random graphs and on a 2 000 000-node chain).
* `retainedByType` adds the retained size of the **topmost** instances of a type only: a `Node` inside another `Node`'s
  subtree is not counted twice. Rows of different types overlap (the list's size includes its items), so **do not add
  rows together**.
* In `heap.dominators`, a type group sums siblings; siblings never overlap, so that sum is exact.
* `percent` is of the reachable bytes of the snapshot.
* Budget: if `objects × 70 + edges × 8` bytes exceeds 400 MB the tree is not built; views say `partial` with the reason
  and show own sizes. Paths still work.

## Leak candidates (trend)
A type is a candidate when it grows in **every** step and, in total, by ≥ 10 objects **and** ≥ 4 KB, or by ≥ 1 MB.
Confidence: `high` = 3+ snapshots, your code, smallest step ≥ half of the largest; `medium` = your code otherwise
(including any 2-snapshot result); `low` = framework types and strings. Matching is by type name + module.
**False positives:** a cache still filling up, an action that is not undone by design (history, log), lazy
initialisation, work still in progress when the snapshot was taken.

## Rules (`heap.findings`)
Each uses only snapshot facts, is **Suspected**, and samples at most 200 instances per type. "UI type" means a
`Window`, `UserControl`, `Page` or a class named `*ViewModel`.

| Rule | Fires when | Known false positives | Known misses |
|---|---|---|---|
| `wpf.event-handler` | a delegate (not below a view) targets a UI type, or ≥ 10 of your objects, directly or through one lambda | subscribers meant to live for the whole app | an open window counted once is skipped; longer chains behind the target |
| `wpf.timer` | a timer type is on the path to a UI type (or ≥ 10 of your objects) | the owner is still in use | timers that do not reference their owner |
| `wpf.static-reference` | static field, directly or through collections, to a view, view model or `DbContext` | intentional singletons (one view model = `low`) | a singleton *object* in between |
| `wpf.windows-not-released` | ≥ 2 windows with `_disposed` set (1 if held from a static), or ≥ 2 more views than the baseline | hidden or cached views, snapshot right after closing | `UserControl`/`Page` have no closed flag (baseline only) |
| `wpf.add-value-changed` | a `PropertyDescriptor` / `PropertyChangeTracker` is on the path | removed later on unload | |
| `wpf.collection-view` | ≥ 10 of your objects behind a `CollectionView` reachable from a static | the list is meant to live forever | |
| `wpf.large-collection` | ≥ 1 000 items, static → collection or static → holder → collection | fixed-size catalogues | deeper owners |
| `wpf.large-images` | ≥ 20 bitmap objects (pixels are native and **not measured**) | many small icons | few very large images |
| `dotnet.duplicate-strings` | extra copies ≥ 100 KB | short-lived copies; equal first 65 536 chars and length | |
| `dotnet.finalizer-backlog` | ≥ 100 objects in the finalizer queue | a burst being processed | |
| `dotnet.disposables` | ≥ 5 `HttpClient`, ≥ 20 SQL connections, ≥ 100 `FileStream`, ≥ 50 `Bitmap` alive | pools, busy servers | other disposable types |

## Verified on real WPF (Windows CI runner, .NET 10)
`StaticEventLeakWpf`, 20 windows shown and closed: `wpf.event-handler` high ×20 and `wpf.windows-not-released` high ×20.
Control run (`--unsubscribe`): **no findings at all**. One small fixture only; not a real application.

## Measured (sandbox, Linux x64, 2 CPUs, .NET 10, Release)
| What | Result |
|---|---|
| synthetic 1 000 000 objects, ~3 M references | paths 60 ms, dominators 100 ms (target < 2 s) |
| 2 000 000-node chain, dominators only | 163 ms |
| shipped host, live heap of 2 026 212 objects (2 M-node linked list) | retainedByType (builds the tree) 265 ms, findings 208 ms, leakCandidates 289 ms, **host peak 339 MB** (budget 450) |

A first version took 34 s and 523 MB on the last case (hundreds of million-hop paths); the depth cap fixed it.
The 2 M case is a chain (few references per object). A dense 2 M heap has not been measured.
