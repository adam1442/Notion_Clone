# XAML preview fixes — handoff 02 (performance on weak machines)

Branch `agent/xpv-02-performance` (from `agent/xpv-01-stability`). Last code commit `6f074d1`.
CI run [52026542468](https://github.com/adam1442/Kekenik-Code/actions/runs/52026542468): **success** (all jobs, including Windows with the real host and `tests/e2e/previewHost.e2e.ts`).

## Done (all 7 findings confirmed in the code; none was reproduced in a running IDE on Windows)

| Task | What changed | Test |
|---|---|---|
| NF-05 | A `type` **or `save`** request no longer cancels the running render: it is shown (marked out of date) and one follow-up is queued. `spanRemap.ts` translates the old source map to the current buffer; ambiguous or rewritten elements are dropped. Error markers of older text are not published | sessions checks |
| XP-02 | `Util/GcPolicy.cs`: only background collections (every 10 releases or +150 MB). `ConcurrentGarbageCollection` is now `true`, otherwise `blocking: false` does nothing. A full collect runs before `MemoryGuard` judges a growth of 150 MB or more | `GcPolicyTests.cs` |
| XP-02 (files) | `Util/ImageShadow.cs`: WPF loads a copy of each picture. The first CI run proved (`EBUSY`) that a picture was locked while its preview was alive, which the old forced GC did not prevent. Copies replace the suggested `BitmapCacheOption.OnLoad`, which cannot be set for converter-created images | `GcPolicyTests.cs`, e2e |
| XP-14 | An identical request (request JSON + mtimes of csproj, App.xaml, dictionaries, assemblies, control files) is not sent. Manual refresh, host restart and build always render. Timeouts, crashes, i/o and OOM are always retried | sessions checks |
| XP-15 | In Manual mode dependency saves, builds and host restarts only mark the session stale; showing a tab again does not render if there is a picture or error | sessions checks |
| XP-21 | `dotnet msbuild` answers (also "not found") are cached per csproj; cleared when any build finishes or the csproj changes | `requestBuilder.test.ts` |
| NF-07 | At most one hidden session keeps its host tree; older ones are closed. Clicks after resume use the local hit test | sessions checks |
| XP-28 | Hover: one lookup per animation frame, single pass without sorting (`smallestAt`, `frameThrottle.ts`) | `hover.test.ts` |

## Skipped
Nothing.

## Changed files
- `src/features/xaml/preview/`: `manager.ts`, `scheduler.ts`, `requestBuilder.ts`, `runtime.ts`, `store.ts`, `Canvas.tsx`, new `spanRemap.ts`, `frameThrottle.ts`, `hover.test.ts`; fakes in `restartFlow.test.ts`, `timeout.test.ts`, `requestBuilder.test.ts`
- `tools/XamlPreviewHost/`: `Host/HostServer.cs`, `Rendering/{Renderer,XamlPreprocessor.Attrs}.cs`, `Util/{GcPolicy,ImageShadow,MemoryGuard}.cs`, `XamlPreviewHost.csproj`
- `tools/XamlPreviewHost.Tests/`: `GcPolicyTests.cs`, csproj
- `tests/e2e/previewHost.e2e.ts`, `scripts/xaml-preview-sessions-checks.ts`, `docs/XAML_PREVIEW.md`, `docs/XAML_PREVIEW_PROTOCOL.md`

## Known limits
- XP-14 does not watch the mtime of pictures or fonts, or files that were missing. If only such a file changes, saving an unchanged XAML keeps the old picture; Refresh renders it.
- Pictures written as property-element text (`<Image.Source>a.png</Image.Source>`) or as `Setter Value="a.png"` are not rewritten, so they are not copied and can still be locked. Pictures loaded by project code are not covered either.
- Picture copies live in `%TEMP%/kk-xaml-images/<pid>`; folders of killed hosts are removed after one day.
- The XP-28 frame throttle is unit-tested, but the Canvas wiring has no UI test (no browser here).

## Still needs a manual test on real Windows (ideally a weak PC)
1. While typing with a slow (> 1 s) XAML: the picture keeps updating; clicking an outdated picture jumps to the right element or does nothing.
2. Overwrite / delete a picture used by an open preview in Explorer: no "file in use"; Refresh shows the new one.
3. Memory over a long session with several XAML tabs (fewer collections; watch for more frequent host restarts).
4. Switching between 3+ XAML tabs: instant picture, click still selects.
5. Manual mode: save App.xaml / build / restart host show "out of date" and do not render.
6. Hover and crosshair on a large document feel smooth.

## Notes for the next agent
- `ManagerEnv.mtime` is required; fakes must return a new value for a "saved" file or the render is skipped.
- Use `sessionManager.liveIndex(path)` for anything that turns a uid into a text position; `session.index` is in the coordinates of the rendered text.
- `RefreshReason` has a new value `built`.
