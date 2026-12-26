# Profiler fixes, stage 02: capture

Branch `agent/pfix-02-capture`, based on `agent/pfix-01-data-safety` at `67c8b9f`.

| Item | Status |
|---|---|
| P-02 heap snapshot of the recorded process during a recording | fixed |
| P-11 app that never connects reported as "Cancelled" | fixed (was real: the test fails without the fix) |
| P-12 events of a launched app drained late | fixed |
| P-13 attach right after launch without a retry | fixed |
| P-14 launched app hangs on `ReadLine` | fixed (stdin is closed; no interactive input) |
| P-22 two-bool `DebuggableAttribute` | fixed |
| P-23 snapshot marker counts from session creation | fixed |
| P-24 ended live subscription keeps the host busy | fixed |

No item was "not a bug". All new C# tests are in `tools/ProfilerHost.Tests/CaptureFixTests.cs`.

## P-02
* `Capture/CaptureEngine.cs`: `HeavyWorkGate.Enter` returns a `Slot`; `EnterSnapshot(pid)` may run next to a recording that
  allowed exactly that pid. One snapshot at a time. Analyses are still exclusive.
* `Capture/Recording.cs`: the recording writes `session.json`, then **waits for a running snapshot** before it releases the
  session lock and the gate and announces `saved`. So the automatic `analyze.start` cannot overlap the snapshot.
* `Store/SessionStore.cs`: `Update(dir, change)` re-reads and writes under one lock. `Recording`, `SnapshotService` (take and
  delete) and `CpuService` use it. **New code that changes an existing `session.json` must use `Update`, not `Write`.**
  The lock is per process; a second host or the CLI is not covered.
* `host/recording.ts`: the `session.stop` timeout went from 2 to 7 minutes, because Stop now waits for a snapshot.
* Tests: gate rules; a recording stopped while a real dump snapshot is held open.

## P-11
* `exited` counts only when it completed successfully. `Recording.ConnectTimeout` is a new test seam.
* Test uses a shell script, so it is skipped on Windows.

## P-12
* `Recording.BeginRecording` starts the clock and the reader as soon as the pipe exists, before `ResumeRuntime`. `CopyAsync`
  opens the file on the caller and then yields.
* "Kill the launched app when the start fails" used to test `_clock == 0`; it now tests `_running`.
* The requested duration counts from the start of the clock.
* Test: the trace file is opened before anything after `starting` is announced. That events are no longer lost on a slow PC
  is not measured.

## P-13
* New optional `SessionStartParams.waitForRuntime` (attach). Only the recorder's Run-window launch sets it. The host retries
  `E_NOT_DOTNET` / `E_TARGET_NOT_FOUND` every 100 ms for 5 s while the process lives (one slow IPC call may add up to 3 s).
* Changed: `Recording.cs`, `host/protocol.ts`, `session/recorder.ts`, `PROTOCOL.md`, golden `session.start.request.json`.
* Tests: `CaptureFixTests` (late-starting app: Linux only; exited app), `tests/profiler/recorder.test.ts`.

## P-14
* `Capture/LaunchedTarget.cs` closes stdin right after the start.
* **Behaviour change:** `Console.ReadLine()` now returns `null` at once. An app that waits for Enter before it exits now
  exits. The fixtures' `--hold` had to ignore end-of-file (`ProfilerFixtures/Shared/Fixture.cs`).

## P-22 and P-23
* `TargetInspector.cs`: only the second bool decides. Test builds assemblies with `PersistedAssemblyBuilder`.
* New optional `recordingStartedUtc` in `session.json` (left out when null). `SnapshotService.AtMs` falls back to
  `createdUtc` for old sessions. Changed: `protocol.ts`, `DATA_MODEL.md`, golden `session.stop.response.json`.

## P-24
* `LiveMonitor` reports its end to `CaptureEngine`, which disposes it. No protocol change.

## Verification
* Local, Linux (.NET 10 SDK, 8 runtime): `dotnet test` without `Category=Perf`: 338 passed, 21 skipped. `tsc --noEmit`
  clean. Profiler vitest files: 372 passed. The untouched base had 326 passed, 21 skipped.
* CI: see the last `ci-check` run of the branch.

## Still unverified (needs Windows and the real UI)
* Snapshot button during a recording, with the PSS source, and the marker's position on the timeline.
* Stop pressed during a long snapshot: the UI stays in "stopping" until the snapshot is done. It shows no extra text for that.
* Recording an app launched through the Run window on a slow PC.
* A console app that reads input, and a WPF app, launched with the Startup preset.

## Seen but not changed
* If `StartEventPipeSessionAsync` hits its own 30 s limit, `ToError` still says `E_CANCELLED`.
* An attach very early in an app's life may get an empty entry assembly name from the runtime (title `dotnet`,
  configuration unknown). Not reproduced; P-13's retry only covers a port that is missing or silent.
* The snapshot button on the Live page needs a live subscription; during a recording the command (`ide/actions.ts`) also works.
