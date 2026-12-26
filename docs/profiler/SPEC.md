# Kekenik Profiler — product specification

Built-in plugin `kekenik.profiler`: an integrated profiler for .NET and WPF apps inside Kekenik Code.
Principles, in priority order: **honest** (measured or clearly labelled), **light** (4 GB PCs), **beginner-first**,
**integrated**, **beautiful**.

## Personas
* **Sara — junior developer.** Writes a WPF app on a 4 GB Windows 10 laptop. Knows C#, does not know "GC generation" or
  "contention". Presses one button and needs: what is wrong, where in the code, why it matters, how to fix it, and what
  is fine.
* **Reza — intermediate developer.** Reads call trees and heap types. Wants sorting, filtering, time-range selection,
  snapshot diffs and retention paths without leaving the IDE. Uses **Advanced** mode.

## The five beginner goals (the wizard's entry points)
| Goal | Records | Answers with |
|---|---|---|
| My app is slow | thread-time samples, counters, GC events | hot spots, waits, GC share |
| It uses too much memory | counters, allocations, 2 heap snapshots | growing types, retention paths |
| It freezes | samples + UI-thread analysis | freezes > 100 ms with the culprit frame |
| It throws errors | exception events | counts by type and throw site |
| It starts slowly | startup recording (JIT, loader, samples) | time to first window, JIT share, slow constructors |

## Supported targets
| Target | Support |
|---|---|
| .NET 10, .NET 11 | Supported (attach and launch). Fixtures must verify both. |
| .NET newer than 11 | Allowed, shown as untested. |
| .NET 6–9 | Supported (.NET 8 covered by tests). Allocation data comes from the coarser `AllocationTick`. |
| .NET Core 3.1 and 5 | "Not supported" message (v1 = .NET 6+, relay brief). |
| .NET Framework 4.x | "Not supported" message. No attempt to attach. |
| Self-contained apps | Supported if the bundled runtime is .NET 6+ and diagnostics are enabled. |
| Other user / elevated process | `E_ACCESS_DENIED` with a hint. |

## Features by milestone
| # | Agent | Deliverable (done = tested against a fixture or golden data) |
|---|---|---|
| 01 | Foundation | Spec, protocol, plugin and host skeletons, client, CI |
| 02 | Host capture engine | Attach/launch/startup recording, limits, lost-event count, session store, `live.sample` counters, fixtures |
| 03 | CPU analysis | Hot spots, call tree, callers/callees, flame data, method → file:line |
| 04 | Runtime events | GC, exceptions, contention, thread pool, JIT, timeline series, UI-freeze analysis |
| 05 | Heap snapshots | Snapshot (ClrMD), type statistics, diff, partial-result handling |
| 06 | Retention | Retention paths, dominators/retained size, leak heuristics (event handler, timer, static, window) |
| 07 | UI shell | Tool window layout, target picker, Record/Stop, live monitor, Profile button, status-bar indicator |
| 08 | CPU UI | Call tree, hot spots, flame graph, caller/callee |
| 09 | Memory/GC/Events UI | Snapshots, diff, paths, GC/exception/lock/thread views, master timeline |
| 10 | Insights + wizard | Rules of INSIGHTS.md, health score, guided wizard for the five goals |
| 11 | IDE integration | Editor heat markers, CodeLens, Problems entries, navigation both ways |
| 12 | Polish | Visual polish, onboarding, Playground sample |
| 13 | Hardening | Packaging, limits under stress, docs, Windows checklist |
| 14 | Release | Final review, merge to `main`, release 0.2.0 |

## Non-goals
Line-by-line instrumentation / ICorProfiler; native (unmanaged) memory analysis; WPF render/layout timeline (maybe
later); .NET Framework profiling; remote machines; telemetry or uploading anything.

## Weak-PC budgets (testable)
| Budget | Limit | How to measure | Status |
|---|---|---|---|
| Host idle working set | ≤ 60 MB | RSS 5 s after `env.check` + `listProcesses` | Windows CI 30 MB, Linux CI 41 MB. After an analysis it can stay above 60 MB until the idle stop (Agent 03: 81–87 MB) |
| Host during a 30 s recording | ≤ 250 MB | peak working set | Windows CI 58 MB, Linux CI 87 MB |
| Analysis of a 30 s trace | ≤ 400 MB | peak working set | Windows CI 128 MB, Linux CI 188 MB |
| Heap analysis, 2 M objects | ≤ 450 MB; larger → labelled partial result, never OOM | peak working set | Windows CI 330 MB, Linux CI 342 MB (retention and dominators) |
| In-process EventPipe buffer | 64 MB default | session configuration test | Agent 02 |
| Recording | 30 s default, 300 s default cap, hard file-size cap 1 GB | unit tests | Agent 02 |
| Chart series sent to the UI | ≤ 2 000 points | protocol test | Agent 04 |
| Response line | ≤ 1 MB | protocol test | done |
| UI long tasks | none > 50 ms | dev performance trace | **not measured** (needs a real browser/WebView2) |
| Session disk quota | 2 048 MB default, oldest deleted first | unit test | Agent 02 |

Also: the host starts on demand and stops when idle; never records and analyses at the same time; checks free RAM and
disk before expensive work; UI chunks load only when the profiler window opens; no timers while hidden; in Power Save
Mode only what the user asked for.

## Safety and privacy
Profiling executes user code, so it needs a **trusted workspace**. No network calls, no telemetry. Sessions contain
method names, paths and (in heap snapshots) possibly object values: they stay in the local data folder, and string
contents are not shown or stored by default.
