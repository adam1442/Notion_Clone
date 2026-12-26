# XAML preview fixes — handoff 01 (stability and startup)

Branch `agent/xpv-01-stability`. Last code commit `fb24c24`.
CI run [52022459333](https://github.com/adam1442/Kekenik-Code/actions/runs/52022459333): **success** (all jobs, including Windows with the real host, `--selftest` and 15 tests in `tests/e2e/previewHost.e2e.ts`).

## Done (all 7 findings confirmed in the code, fixed, tested)

| Task | What changed | Test |
|---|---|---|
| XP-01 | First render of a host process 60 s, later `xaml.preview.timeoutSeconds` (default 20, 5–120); hello 40 s; after 2 timeouts in a row a preview session stops re-rendering until Retry / Refresh / Restart host | `timeout.test.ts` |
| NF-03 | `listFonts` waits for the first render of the process (or 3 s idle) and is sent with `priority: "background"`. Done in `hostClient`, so `fontProvider.ts` is unchanged | `fontQueue.test.ts` |
| NF-04 | `Util/ConsoleGuard.cs`: `Console.Out` → stderr (first 64 K chars), `Console.In` → empty. Only in stdio mode | `ConsoleGuardTests.cs`, e2e |
| XP-03 | `Util/MemoryGuard.cs`: baseline after first render; restart above `max(limit, baseline + 200 MB)`; the 150-render restart needs ≥ 50 MB growth | `MemoryGuardTests.cs` |
| XP-13 | `armIdleTimer()` after start and after each request while hidden; cleared during requests and on kill/exit | `idleStop.test.ts` |
| XP-10 | `Rendering/UncPath.cs`; UNC / `file://server` references are dropped before file access (resolver, attributes, property element text, `xml:base`, dictionaries, App.xaml, fonts) | `UncPathTests.cs`, e2e |
| XP-26 | `Util/TempPngs.cs`: deleted on shutdown/Dispose; `tempCleanup.ts` removes leftovers older than 5 min | `TempPngsTests.cs`, `tempCleanup.test.ts`, e2e |

## Skipped
Nothing.

## Decisions worth knowing
- XP-10: the share that the previewed file / project itself lives on **is** allowed, otherwise projects on a network share would lose all relative resources. Every other server is refused.
- XP-26: a response with `restart:true` now carries `pngBase64` instead of `pngPath`, because the editor stops the host at once and that deletes the temp files.
- XP-26: only files older than 5 minutes are removed at editor start-up, so a second running IDE window is not disturbed.
- `ResourceLoader` / `PathResolver`: a rooted path after `;component/` is now treated as project-relative.

## Changed files
- `src/features/xaml/preview/`: `hostClient.ts`, `manager.ts`, `sessions.ts`, `settings.ts`, `PreviewView.tsx`, `requestBuilder.ts`, `tempCleanup.ts` + 5 new test files
- `tools/XamlPreviewHost/`: `Program.cs`, `Host/HostServer.cs`, `Rendering/{PathResolver,UncPath,XamlPreprocessor,XamlPreprocessor.Attrs,FontFamilyRewriter,ResourceLoader,Renderer}.cs`, `Util/{ConsoleGuard,MemoryGuard,TempPngs}.cs`
- `tools/XamlPreviewHost.Tests/`: 4 new test files, linked sources in the csproj
- `tests/e2e/previewHost.e2e.ts`, `tests/fixtures/WpfPreviewFixture/App/Controls/Badge.cs` (writes to / reads from the Console on purpose)
- `tests/golden/registries.main.json` (only the new setting), `docs/XAML_PREVIEW.md`, `docs/XAML_PREVIEW_PROTOCOL.md`

## Still needs a manual test on real Windows (ideally a weak PC)
1. Cold start: first preview after boot renders within 60 s; font completion still works afterwards.
2. A XAML that hangs the render: after two timeouts the message and **Retry** button appear and saving no longer re-renders.
3. A big project above 450 MB: no restart loop.
4. A project opened from a real network share: relative images, dictionaries and fonts still load.
5. No new SMB traffic when XAML references another server (CI only checks the warnings, with a `.invalid` host name; it does not observe the network).
6. No `xaml-preview-*.png` left in `<app data>/xaml-preview-tmp` after closing the IDE.

## Notes for the next agent
- Loaded project code can still write to the raw stdout through `Console.OpenStandardOutput()` or native code. Redirecting the Win32 std handle (`SetStdHandle`) after opening the streams would cover the former.
- With project assemblies loaded, custom `Uri` properties of project controls are not checked for UNC (project code runs anyway). Junctions/symlinks inside a project that point to a share are not checked either.
- `ApplyTheme` in `Renderer.cs` and `ResourceLoader` still use `File.Exists` directly, guarded by `PathResolver.IsBlocked`; new file access from XAML-controlled strings must do the same.
- The timeout pause is per preview session, not global.
