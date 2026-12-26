# Handoff 13 -> Agent 14 (release)

Branch `agent/profiler-13-hardening-packaging`. CI green on `3a4ba01` (ci-check 51964854279, portable build 51964877262);
later commits change documentation only. Status per criterion: [STATE.md](STATE.md), section Agent 13. The original task
text of Agent 13 was not available to the finishing session; the criteria there are derived from SPEC.md.

## File map
* Host: `tools/ProfilerHost.Core/Lifetime.cs` (watchdog, lock, janitor), `tools/ProfilerHost.Tests/{HardeningTests,Perf}.cs`.
* IDE: `src/features/profiler/{model/lowMemory.ts, host/classify.ts, host/version.ts, memory/redact.ts}`.
* CI / packaging: `scripts/{publish-profiler-host.ps1, assert-portable-zip.ps1, profiler-budgets.mjs}`,
  `docs/profiler/budgets.json`, `.github/workflows/`.
* Docs: `USER_GUIDE`, `TROUBLESHOOTING`, `SECURITY`, `KNOWN_LIMITATIONS`, `DEVELOPING`, `ARCHITECTURE`,
  `../WINDOWS_TEST_CHECKLIST.md`.

## Run
```
dotnet test tools/ProfilerHost.Tests -c Release          # .NET 8 runtime + .NET 10 SDK
# as the .NET 11 CI leg does (11 runtime installed):
DOTNET_ROLL_FORWARD=LatestMajor DOTNET_ROLL_FORWARD_TO_PRERELEASE=1 dotnet test tools/ProfilerHost.Tests -c Release
node scripts/gh-ci.mjs runs agent/profiler-13-hardening-packaging
```

## Watch out
* The `.NET 11` job has `continue-on-error`: the run shows green even when it fails. Check `jobs <runId>`.
* Timing-based fixture tests can be affected by safepoint bias (see KNOWN_LIMITATIONS).
* Caches analyzed before `3a4ba01` still list `Thread.PollGC`; delete the session's `cache/` to rebuild.

## TODO for Agent 14, in order
1. Run `../WINDOWS_TEST_CHECKLIST.md` (release candidate section) on a real Windows desktop. Nothing there is verified.
2. Decide on the open HANDOFF-12 items (two different health scores is the user-visible one).
3. Final review, merge to `main`, bump to 0.2.0 (`package.json` is at 0.0.20), run the release workflow (never run with the new profiler steps).
