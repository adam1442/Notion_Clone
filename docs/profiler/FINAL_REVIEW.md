# Kekenik Profiler — final review (relay agent 14)

| Area | Check | Result | Fix commit |
|---|---|---|---|
| Build | `npm ci`, `tsc --noEmit` | ✅ 0 errors (sandbox) | — |
| Build | Production build + bundle check | ✅ CI linux job. Out of memory in the 2 GB sandbox | — |
| Repo checks | case collisions, plugins, workflow lint | ✅ sandbox | — |
| Repo checks | `npm run unreferenced` | Cannot follow glob-loaded plugins. Manual check: removed `PlaceholderView`; `views/model.ts` is used by tests only (kept) | `fix(profiler): one health score…` |
| C# | `ProfilerHost.Tests` | ✅ sandbox 327 passed, 21 skipped (8 failed once while `tsc`/`vitest` used the RAM; all pass when idle) | — |
| C# | WPF UI-thread test on Windows | Flaky: overall waiting share 36.9 % < 40 %. Now asserts the message pump itself | `test(profiler): assert the message pump…` |
| Contracts | TS request names ⊂ C#, all covered by tests; error codes documented | ✅ scripted comparison; goldens | — |
| Contracts | `PROTOCOL.md` said `insights.list` was still planned | Fixed | `chore(release): version 0.2.0…` |
| Accuracy | Known-answer tests present (CPU 75/25, 10 000 `LeakItem`, leak path, waits, recursion, GC, exceptions, contention, UI freeze) | ✅ CI | — |
| Accuracy | A healthy finding was titled "CPU time is spread out" (data is wall-clock) | Fixed | `fix(profiler): one health score…` |
| UX | Overview computed its own score and counts, unlike the Insights engine | Fixed: both use `loadInsights`; local estimate only if the query fails | same, `tests/profiler/overviewHealth.test.ts` |
| UX | Hard-coded colour in the status widget | Theme token. Monaco heat colours and the SVG export stay literal (they need hex) | same |
| UX | Leftover `console.log` / TODO / `backdrop-filter` | ✅ none found | — |
| UX | Five beginner goals | Present as goal cards on Overview (not a multi-step wizard); the leak assistant is a stepped flow | — |
| Weak PC | Budgets (Linux CI, `dc65202`) | ✅ idle 41 MB, recording 86 MB, analysis 192 MB, 2 M-object heap ≤ 343 MB | — |
| Weak PC | Lazy loading | ⚠ Host and work are on demand, but the app ships as **one inlined HTML file** (`vite-plugin-singlefile`), so profiler JavaScript (about 0.7 MB of source) is parsed at start-up. Documented | — |
| Weak PC | No `setInterval`; live feed detaches when hidden; idle stop and watchdog tested | ✅ code review, tests | — |
| Weak PC | UI long tasks ≤ 50 ms | ❌ not measured | — |
| IDE | Shortcuts, registry goldens, plugin disable | ✅ tests | — |
| Security | Token scan of branch history | ✅ no token found | — |
| Security | `.gitignore` lacked profiler artifacts; large files | Fixed; no large binaries added | `fix(profiler): one health score…` |
| Docs | Release notes, limitations, portable README, one outdated checklist line | Added / fixed | `docs(profiler): release notes…` |
| Versions | `package.json`, lock, plugin, host = 0.2.0; `version.ts`, `tauri.conf.json`, `Cargo.toml` are stamped by the release workflow | ✅ read the workflow | `chore(release)…` |

**Nothing has been used by a person on a real Windows desktop.**
