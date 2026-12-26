# UI freeze detector

`ui.freezes`, `Analysis/Events/FreezeDetector.cs`. Everything here is **Suspected**: it is derived from samples.

## What is a UI freeze?
**Short version:** A window has one thread that draws it and handles clicks. While that thread is busy or waiting inside
your code, the window cannot react.

**Why it matters:** below 50 ms nobody notices; from 100 ms the app feels slow; from 250 ms it feels stuck.

| Severity | Length |
|---|---|
| `janky` | 50–99 ms (only when `thresholdMs` is lowered to 50) |
| `freeze` | 100–249 ms (default threshold 100) |
| `hang` | 250 ms or more |

## Method
1. Watched threads: the UI thread(s) found by the CPU analysis, or the `threads` of the query (works for any thread).
2. A sample is **pump idle** (the UI is responsive) when one of its top 3 non-user frames ends in `GetMessage`,
   `GetMessageW` or `WaitMessage`, or the leaf is `Dispatcher.PushFrameImpl` (inlined native wait) or a waiting
   `RunMessageLoop`. For other threads: the CPU analysis' idle flag.
3. A freeze is a run of consecutive non-idle samples at least `thresholdMs` long. Start/end are sample times
   ± half the median interval: the resolution is `resolutionMs`.
4. Not reported: the stretch before the message loop was first entered (`info.startupBusyMs`), and dispatcher shutdown.
5. `ongoing: true` = still busy when the recording ended.

A hole in the samples (the sampler cannot run during a GC pause, or events were lost) does not split a freeze. When the
samples cover less than half of it, confidence is `low`.

## Classification
Each sample votes with its duration. Within a stack the **outermost** matching frame wins (`Task.Wait` is built on
`Monitor.Wait`; the Task is the reason). User frames are never matched against the patterns.

| `kind` | Frame name starts with | Plain words |
|---|---|---|
| `sleep` | `System.Threading.Thread.Sleep` | `Thread.Sleep` on the UI thread |
| `syncOverAsync` | `Task.Wait`, `Task.InternalWait`, `Task.SpinThenBlockingWait`, `Task<…>` / ``Task`1.get_Result``, `TaskAwaiter` | waiting for a task (`.Result`, `.Wait()`, `GetResult()`) |
| `lock` | `Monitor.Enter/ReliableEnter/TryEnter`, `Lock.Enter/TryEnter`, `SemaphoreSlim.Wait`, `ReaderWriterLockSlim.`, `Mutex.` | waiting for a lock |
| `syncIo` | `System.IO.File.*`, `FileStream`, `RandomAccess`, `StreamReader.Read`, `StreamWriter`, `Directory`, `Socket.Receive/Send/Connect`, `NetworkStream.Read`, `HttpClient.Send`, `Dns.GetHost`, `SqlClient` | disk or network on the UI thread |
| `busy` | none of the above, running managed code | the UI thread is computing |
| `unknown` | none of the above, outside managed code | native work or an unrecognised wait |

Events are exact, frame names are a guess, so they override: GC pauses covering ≥ half of the freeze → `gc`
(`gcPauseMs`); else contention events of this thread covering ≥ half → `lock` (`lockWaitMs`; on .NET 8 a contended
`lock` has no framework frame at all).

**Confidence:** `high` ≥ 80 % of the time agrees on one kind, `medium` ≥ 50 %, else `low`; also `low` with fewer than 5
samples, sparse samples, or `unknown`.

**Culprit** = the user method nearest the top of the stack that covers most of the freeze. `leaf` = the method that was
actually on top. `stack` = the most frequent stack (leaf first, ≤ 20).

## Limits
* Dispatcher queue delay (how long input waited) is not in EventPipe. It is **not** estimated. An app could later report
  it through an optional hook: add a source next to `gcPauses` / `lockWaits` in `FreezeDetector.Detect`.
* Many short operations with a return to the loop between them are not a freeze, even if the app feels sluggish.
* A modal dialog opened inside a handler pumps messages, so it is correctly not a freeze.
* Render-thread and layout cost outside managed code on the UI thread shows as `unknown`.

## Modal loops, sample gaps and waits without events

- Message boxes, file dialogs, drag-and-drop and `Window.DragMove` run their own message loop and are not reported.
- A gap of more than 1 s between samples that a GC pause does not explain ends the stretch: missing data is not a freeze.
- Waits that raise no contention event appear in **Lock waits** as *Estimated* rows.
- Limit: dragging a window by its title bar stays in native code and can still be reported as `unknown`.
