# Profiler fixes, stage 01: data safety

Branch `agent/pfix-01-data-safety`, based on `main` at `ea19897`.

| Item | Status |
|---|---|
| P-01 launched app inherits the IDE's / host's variables | fixed |
| P-03 Live-page snapshot ignores the disk quota | fixed |
| N-01 Memory-page / leak-assistant snapshot ignores the disk quota | fixed |
| P-18 janitor deletes unrelated files under `--out` | fixed |
| P-10 stopping the host kills the launched app | fixed (Windows behaviour not verified) |

## P-01
* `LaunchedTarget.ApplyEnvironment`: removes the variables the IDE and host inject, then applies the user's `Env`, then the
  recording's own variables. `DOTNET_DiagnosticPorts` and `DOTNET_EnableEventPipe` still cannot be overridden by the user.
* `host/transport.ts`: `SPAWN_ENV` no longer has `DOTNET_ROLL_FORWARD` (`ProfilerHost.csproj` has `RollForward`).
* Tests: `tools/ProfilerHost.Tests/LaunchEnvironmentTests.cs`, `tests/profiler/dataSafety.test.ts`.
* **Trade-off:** the host cannot tell an injected variable from one the user set system-wide, so a system-wide
  `DOTNET_ROLL_FORWARD`, `DOTNET_NOLOGO` etc. is removed too. Passing it in `Env` keeps it. A new variable added to
  `SPAWN_ENV` or to `DOTNET_DEFAULTS` (`process.rs`) must also be added to `LaunchedTarget.Injected`.

## P-03 and N-01
* `model/snapshotMode.ts`: `snapshotParams()` adds `quotaMB` from `profiler.sessionQuotaMB`. Used by both callers
  (`session/snapshot.ts`, `host/heapQueries.ts`). New callers of `snapshot.take` must use it.
* `SnapshotService.ApplyQuota`: no `quotaMB`, no deletion. `PROTOCOL.md` says so; the field was already optional.
* Tests: `dataSafety.test.ts` (both paths), `HeapFormatTests.A_snapshot_without_a_quota_deletes_no_old_session`.

## P-18
* `SessionStore.RemoveTempFiles`: no recursive scan any more. Fixed names only, in session folders (`session.json` or
  `session.json.tmp`), their `cache/`, and snapshot folders.
* `SnapshotStore.RemoveLeftovers` had a related risk (it deleted any folder under `snapshots/` without `snapshot.json`,
  with all its content). It now needs a `snap-` name and only files the store writes.
* **A new temporary file must be added** to `SessionStore.CacheLeftovers` / `SessionLeftovers` or `SnapshotStore.TempFiles`,
  otherwise it is never cleaned up.
* Test: `HardeningTests.The_janitor_leaves_the_users_files_in_the_output_folder`.

## P-10
* `HostTransport.kill(graceMs?)` ends the host process only (`tree: false`). `client.stop()` waits up to 10 s for the host
  to exit after it accepted `shutdown`, so it can also finish saving a recording. `process.rs` is unchanged.
* The host status becomes `stopped` before that wait, so a request made meanwhile can start a new host.
* Tests: `dataSafety.test.ts` (transport), `client.test.ts` (idle stop passes a grace time),
  `CaptureTests.Shutting_the_host_down_leaves_the_launched_app_running`.

**Not covered, because it is closing the IDE and not stopping the host:**
* The launched app is in the IDE's kill-on-close Job Object (`job.rs`): closing Kekenik Code still closes it.
* `process_dispose_all` (webview reload / page hide, `platform/tauri/shell.ts`) and `kill_all_blocking` still kill the
  host's whole tree.

## Still unverified (needs Windows and the real UI)
* That `taskkill` without `/T` leaves the launched app running after idle stop and **Restart profiler**.
* That the app keeps working after the host, which read its output, is gone.
* The snapshot buttons with a non-default quota.

## Seen but not changed
* The CLI `collect` uses the default quota (2048 MB) and has no option for it. With `--data-dir` pointing at the IDE's data
  folder it can delete the IDE's older sessions.
