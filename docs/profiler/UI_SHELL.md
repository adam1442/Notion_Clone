# Profiler UI shell, live monitor and Overview (Agent 07)

Code: `src/features/profiler/`. Strings: `strings.ts` (+ `strings.ui.ts`, re-exported as `STRINGS.ui` / `UI`). Styles: `views/profiler.css` (all
classes `kp-`, tokens `--prof-*`, dark + light). Rules of [UX_SPEC.md](UX_SPEC.md) and `docs/UI_GUIDE.md` apply.

## File map
```
ui/kit/chartMath.ts   pure: niceCeil, linearScale, downsampleMinMax, nearestIndex, brush maths, number/unit formatting
ui/kit/kit.tsx        KpIcon, StatusDot, Badge, Kbd, Stat, SectionCard, InlineAlert, EmptyState, Skeleton/Delayed, Segmented,
                      ScoreRing, ExplainPopover, MetricCard
ui/kit/charts.tsx     Sparkline, TimeChart (canvas, DPR-aware, brush, crosshair, marks, text alternative)
model/                pure logic: recordingMachine, presets, errors (E_* → text + fix buttons), health (HealthSummary interface),
                      overview (loader + model), quota, targets, targetList, topics
store/                uiStore (view/mode/preset per workspace, useTimeRange), recordingStore (useRecording), sessionsStore,
                      liveStore (ring + LiveFeed + useLive), timelineStore
session/              recorder (orchestrator, injectable deps), service (real deps: build, Run window, paths), paths, snapshot
views/                ProfilerPanel (shell), TargetPicker, RecordingView, OverviewView (+ start screen), LiveView, SessionsView,
                      MasterTimeline, PlaceholderView, fixActions, useLiveFeed, useMode
ide/                  actions (profiler.* actions), StatusWidget + statusStore (the only profiler state in the main bundle)
```

## Recording flow (`session/recorder.ts`)
`idle → preparing (checking → building → starting) → recording → stopping → analyzing → ready | failed`, a pure reducer in
`model/recordingMachine.ts` (every transition is unit-tested, including failure at each step, cancel during preparation / analysis and
"the app exits while recording").

1. `ensureStarted` + `env.check { dataDir, pid }` (low RAM / disk notes are shown, refusals come back as `E_*`).
2. Project target: build with **Release** (`BuildService`, configuration chosen in Advanced; default Release because Debug numbers mislead).
   The output dll is `bin/<cfg>/<tfm>/<AssemblyName>.dll`; the newest `net6.0+` TFM wins (`pickFramework`).
3. Launch. **Deviation from the task text:** the built app is started with `startCustomRun` as `dotnet <dll>` (not `dotnet run`), so its
   output is in the Run window, and the host **attaches** to that pid. Only the **Startup** preset uses host `launch` (suspended, method
   `port`, as designed in CAPTURE.md); its output goes to `app-output.log` of the session, not to the Run window. We do not set
   `DOTNET_DiagnosticPorts` from the IDE: the host does it for `launch`.
4. `session.start` → `session.progress` / `session.state` events → machine. `session.stop` / auto-stop → `session.open` → `analyze.start`
   (progress phases from `analyze.progress`, cancellable through `AbortSignal`).
5. `ready`: the session is selected, view = Overview, notification with "Open results".
`projectOutputDirs` / user assemblies (`userModules` = project + referenced projects) are stored in `useRecording.context` and passed to
the Overview queries (`userModules`, `outputDirs`).

## Live monitor
`LiveFeed` (store/liveStore.ts) owns the single `live.subscribe`. Samples are queued and written to the typed-array ring
(`SeriesRing`, 360 points ≥ 5 min at 1 s) once per animation frame, followed by one store update (`version`). `useLiveFeed` subscribes only
while the Live page (or a recording) is mounted **and** `document.visibilityState === 'visible'`; leaving sends `live.unsubscribe`.
Power Save Mode ⇒ 3 s interval. Cards select single fields of `useLive` (tested: no re-render when another field changes). "Take a heap
snapshot" = `snapshot.take` with `collectFirst: true` (the app pauses; the UI says so). "Mark moment" = client-side bookmark (live chart +
recording timeline); **it is not stored in the session** (no protocol request for it yet).

## Overview and the placeholder health formula
`placeholder-v1` behind `HealthSummarizer` (`model/health.ts`); Agent 10 replaces `healthSummarizer.current`. Score = 100 − penalties:

| Input (source) | Warning | Problem |
|---|---|---|
| Time in GC (runtime-measured) | ≥ 10 % → −12 | ≥ 20 % → −25 |
| Longest GC pause | ≥ 200 ms → −8 | ≥ 500 ms → −15 |
| UI freezes (**Suspected**) | only short stutters: −3 each, max −10 | any freeze (−15 each) / hang (−25 each), max −40 |
| Exceptions per second | ≥ 10/s → −10 | ≥ 100/s → −20 |

Inputs the host did not provide (`null`) are left out. No inputs ⇒ no score ("–"), never a made-up 100. Labels: healthy / needs attention
/ problems found. Data quality: *Good* (0 lost events), *Some events were lost*, *Truncated* (limit hit), *Not known* (`lostEvents: null`).
Headline cards show "—" for a missing part; healthy values carry a green sentence ("GC is healthy: 0.8 % of the time").
"Top things to look at" (≤ 3): worst freeze, hottest "my code" method (≥ 5 % of **wall-clock sample time**), top allocating type
(**estimated**), GC / exception problems. Texts say "sample time", never "CPU time".

## Master timeline
`MasterTimeline` (CPU usage line + marks for exceptions, freezes, lock waits, snapshots, bookmarks) is shown for every view once a session is
open. Dragging sets `useTimeRange` (`{fromMs,toMs}`); `Esc` (focus anywhere in the window) clears; with the chart focused: ← → move,
`+` `-` zoom, `0` reset. Views honour it by reading `useTimeRange` (the placeholder views do not use it yet).

## Weak-PC measures
Nothing of the profiler loads before it is used: `register.ts` imports only settings, strings, `ide/*` (a 25-line status store and widget).
`tests/profiler/lazyImports.test.ts` proves this with the static import graph (the build is a single file, so chunks cannot be inspected).
No timers while hidden (live feed unsubscribes; recording progress comes from host events, not from a UI timer), no animation on live
charts, canvases are redrawn only when `version` / size / hover changes, min/max down-sampling to the pixel width (≤ 4 096 points), no
`backdrop-filter`.

## Keyboard
`1`…`9`,`0` switch views (rail order), `R` stops a running recording, `Esc` clears the selection; Segmented controls use arrow keys;
`Alt+F5` = Profile Project (free in all three keymaps), `Ctrl+Alt+Shift+O` opens the window. Not implemented: `R` as *start*, `Ctrl+F`.

## Deviations from UX_SPEC
* Start screen shows presets (Simple: only "Find problems"; Advanced: all five) instead of the five "what is the problem" chips.
* Recording options (length, buffer, freezes, Debug/Release) live on the start screen in Advanced mode, not in the header.
* Rail keys are `1`–`9`, `0` (ten views incl. Live and Sessions), not `1`–`8`.
* The Overview has no embedded timeline: the master timeline above every view is the same strip.
* The "Explain" drawer is a plain text panel (what / why / fix) fed by cards' "Learn more"; findings arrive with Agent 10.

## Known limits (honest list)
* ⏭ Nothing was looked at on a real display (no browser in the sandbox): layout, spacing, colour and canvas crispness at 100/125/150 % are
  untested; the DPR logic (backing store = CSS size × `devicePixelRatio`, re-measured on resize and on `resolution` media-query change)
  is by construction only.
* ⏭ Contrast of `--prof-*` as *text* colour is not audited (`scripts/contrast-audit.mjs` was not run on them); they are mostly fills,
  borders and icons that carry a text label and a distinct shape.
* ⏭ Build → Run window → attach on a real Windows machine is untested outside the CI end-to-end (which replaces the build and the Run
  window by fakes). Run-window arguments / environment of the run configuration are not forwarded yet.
* Views other than Overview, Live and Sessions are placeholders (Agents 08/09/10). "Go to code" buttons do not exist yet (file:line is shown as text).
* "Rebuild in Release" is automatic for projects (always built in the chosen configuration, default Release); for an attached Debug app
  only the warning is shown.
