# Kekenik Profiler — security and privacy review (relay agent 13)

## Threat model
| Asset / risk | Control | Status |
|---|---|---|
| Profiling **runs workspace code** (build, launch) | Trusted workspace required; re-checked on every request; a running host is stopped when trust is lost. The host path is an app-scoped setting, so a workspace cannot choose the executable. | ✅ unit tests |
| The host **reads process memory** (heap may hold secrets) | Only on an explicit snapshot. Text values hidden in the UI by default. There is no report export that contains field values. | ✅ unit test for hiding |
| **Sessions and snapshots on disk** | Local only, under the app data folder, quota-limited. A temporary full memory dump (non-Windows path) is deleted after use and by the janitor. They are *not* encrypted: anyone who can read your profile folder can read them. | ✅ leftover-dump test |
| **Network / telemetry** | None. No symbol server; ClrMD's sign-in libraries are removed from the output. | code review |
| **Path traversal** through session, workspace or snapshot ids | Ids must match `[A-Za-z0-9_-][A-Za-z0-9._-]{0,127}`; only folders containing `session.json` are deleted by the quota. | ✅ `Ids_can_never_leave_the_sessions_folder` |
| **JSON-line injection / hostile input** | Lines ≤ 1 MB, JSON depth ≤ 64, ≤ 16 requests in flight; bad lines give error replies. The IDE kills a host that sends 10 bad lines. | ✅ `Garbage_on_stdin_never_breaks_the_host` |
| **Diagnostic port** used for launch | Random name per recording (64 bits of a GUID) plus the host pid. Created by `Microsoft.Diagnostics.NETCore.Client`, which gives no control over the ACL: on Windows the pipe has the default security descriptor (creator and administrators full control, others may read), on Unix the socket follows the umask. Accepted risk: the window is the few seconds of start-up. | ⏭ ACL not inspected on Windows |
| **Elevation** | The profiler never asks for elevation; an elevated target gives `E_ACCESS_DENIED` with a hint. | ⏭ not tried on Windows |
| **Leftover processes** | Host exits on stdin EOF, when its parent process ends, or after 65 idle minutes. | ✅ Linux tests; ⏭ Windows parent lookup is exercised only by CI |

## Notes
* A DLL search-order or binary-planting attack on `tools\profiler-host` needs write access to the install folder, which
  already allows replacing the IDE itself. The binaries are not signed.
* `session.json` stores the target's command line, which may contain secrets passed as arguments.
* Before sharing a session folder, remember it contains: method and type names, file paths, the command line, exception
  messages, the app's output (`app-output.log`, first 1 MB) and, for snapshots, **string contents**.
