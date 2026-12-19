# Debugger UI — data tips, breakpoint visuals, Debug Protocol Log (Agent 19)

Files: `src/features/debug/` — `dataTip.ts` (controller), `DataTipHost.tsx` (popup), `TipTree.tsx`, `tipGeometry.ts` (pure), `bpVisual.ts` (state model, pure), `bpGutter.ts` (Monaco decorations), `dapLog.ts` (capture ring), `DapLogPanel.tsx` / `DapLogDetail.tsx` / `dapLogExport.ts`.

## 1. Data tips

**Opening.** Only while the session is *paused* with a selected frame and `debug.hoverEvaluate` on. The pointer must rest on an expression token for `debug.dataTipDelayMs` (default 200 ms). Expression extraction is the 15b one (`expression.ts`: member chains, indexers, no calls/keywords/literals; a selection containing the pointer wins). The expression is evaluated **first**; the popup appears only if the evaluation succeeded (keywords, type names and out-of-scope locals show nothing and Monaco's normal hover is given back). Results are cached per `epoch|frame|expression` until the next stop/step/resume, failures are cached too (no re-evaluation storms). Moving to another token cancels the pending evaluation.

**Staying open (hover bridge).** While a tip is open a window-level `mousemove` watcher (installed only while open, removed on close — no timers, no polling) keeps it alive as long as the pointer is inside the *safe zone*: the convex hull of the token rectangle and the popup rectangle (each padded 4 px), or inside the popup itself. The gap, diagonal travel and other tokens inside the hull neither close nor switch the tip. Outside the zone a single close timer (`debug.dataTipCloseDelayMs`, default 350 ms) runs and is cancelled when the pointer re-enters the zone or the popup.

**Closing.** Pointer outside zone for the delay · Esc · editor scroll / edit / model change / resize · session resume, step or frame change · another tip replacing it · setting turned off. (Esc while the pointer still rests on the token does not re-open it until the pointer moves to another token.)

**Rendering.** A React portal into `document.body`, `position: fixed`, `pointer-events: auto`, z-index 990. Placement (`placeTip`): below the token unless there is clearly more room above (then anchored by `bottom`, so growth goes upwards); `maxHeight` = room (≤ 440 px), body scrolls. The component has a constant React key (`hover`), store updates change its contents in place. Header `name = value (type)`; values over 300 chars are cut with “show more”. Buttons: pin, copy value, copy expression, Add to Watches, close. Body: lazy variable tree (`TipTree` → shared `VarRow`), paged by 100; keyboard: ↑/↓ move between rows, → expands (or enter), ← collapses, Enter/Space toggles.

**Pin.** 📌 turns the tip into a floating tip at its current screen position (draggable by its bar), max 5 (oldest dropped), re-evaluated at each stop (dimmed while stale), closed on session end or ×. Nothing is persisted.

**Monaco's hover.** While a tip is pending/open the editor's `hover.enabled` is set to `off` (previous value restored on close; the `editor.action.hideHover` command is triggered), so only one popup appears. This is global to the editor for that time, not per provider.

**Settings** (Settings ▸ Build, Execution, Deployment ▸ Debugger ▸ Data tips): `debug.hoverEvaluate`, `debug.dataTipDelayMs`, `debug.dataTipCloseDelayMs`, `debug.dataTipRequireCtrl`. Power Save Mode always requires Ctrl.

## 2. Breakpoint visuals

Glyph margin = breakpoints (Monaco *left* lane, so diagnostic glyphs sit beside them); line numbers; lines-decorations area = Git change bars / blame. Order left → right: **breakpoint · line number · git**.

| State | Glyph | Line | When |
|---|---|---|---|
| valid | filled red circle | light red tint | enabled, no session |
| verified | filled red circle | tint | session running, adapter bound it |
| unverified | hollow gray circle (tooltip gives the reason) | none | session running, not bound (module not loaded / no code) |
| disabled | hollow red outline, dimmed | none | user disabled |
| conditional | filled circle with “?” | tint | condition or hit count |
| log point | filled amber diamond | none | log message |
| muted | filled gray circle | none | “Mute Breakpoints” |
| execution point | yellow arrow (drawn over the circle if both) | yellow full-line highlight (tint suppressed on that line) | paused |

Priority when several apply: muted › disabled › unverified (session) › log › conditional › verified/valid. Glyphs are CSS shapes centred with `top/left: 50 %`, size from `--kk-bp-size`; they stay on the exact line at any line height or DPI. Breakpoints inside a folded region are drawn on the fold header; the real lines are tracked by invisible decorations, so edits move the right breakpoint. Bold red line number for active breakpoints (`lineNumberClassName`).

Tooltip: `Breakpoint at Program.cs:42 (Ctrl+F8 to toggle)` (key from the active keymap scheme), plus reason / condition / “Moved by the debugger from line 40 to 42”.

Interaction: click toggles; faint “ghost” circle on hover over an empty gutter line (`debug.bpGhost`); right-click: Edit…, Disable/Enable, Remove, **Run to Here**, View All (on an empty line: Add Line / Conditional / Log point, Run to Here). Dragging a breakpoint to another line is **not implemented**.

Settings (Debugger ▸ Breakpoints): `debug.bpLineTint`, `debug.bpTintColor`, `debug.bpTintOpacity`, `debug.bpGlyphSize`, `debug.bpGhost`.

### Verification flow (why breakpoints used to look “unverified forever”)
1. `setBreakpoints` answer → `applyResults` stores `adapterId`, `verified`, `message` (and `requestedLine` if the adapter moved the line).
2. Later `breakpoint` events → `applyBreakpointEvent`: matched by adapter id, otherwise by **normalised source path + line** (sent or moved line).
3. `stopped.hitBreakpointIds` mark those breakpoints verified.
4. Session end resets `verified/adapterId/requestedLine` → back to the “valid” look.

## 3. Debug Protocol Log

Enable `debug.logDapTraffic` (Settings ▸ Debugger ▸ Advanced; **off by default**: no capture, no tab, buffer freed when turned off). Then Debug window ▸ **Protocol Log**, or View ▸ Tool Windows ▸ Debug Protocol Log (with the setting off the action offers “Enable and open”).

Captured: every request / response / event / reverse request in both directions (`→` client to adapter, `←` adapter to client) with time, seq, command/event, success flag, request→response latency, size, plus adapter stderr and client errors. Ring of `debug.dapLogLimit` messages (default 2000) with a 12 M-character memory ceiling; bodies over 64 KB are cut with a marker (header fields are still parsed from the whole message). Each launch/attach starts a new session group.

UI: virtualized list (fixed 20 px rows), colour by kind (requests blue, responses green, events amber, stderr orange, errors red); chips Requests / Responses / Events / Stderr / Errors only; text search (name + whole message, highlighted in the row); command/event dropdown; session dropdown; follow tail (turns off when you scroll up); pause/resume capture; clear; **Next error**; detail pane with collapsible pretty JSON (paged), Copy message, Copy request + response, Go to request / response (also double-click an error row); Copy all and Export `.jsonl` (the filtered list, one JSON record per line with ISO time, direction, kind, latency, message).

### Diagnosing netcoredbg problems
* *Breakpoint stays gray*: find the `setBreakpoints` request for the file; look at the response — `verified:false` and a `message`? Then look for `breakpoint` events afterwards (filter “breakpoint”). No event after the module loads ⇒ adapter problem (wrong path spelling in `source.path`, Debug build missing PDB, optimised code).
* *Launch fails / hangs*: filter Errors only; the failed `launch`/`initialize` response `message` is shown in red; check the stderr rows right before it (missing runtime, wrong `program`, `--interpreter=vscode` missing from the adapter arguments).
* *Data tips show nothing*: filter command `evaluate`; the response `message` tells why (e.g. “The name 'x' does not exist in the current context”). `supportsEvaluateForHovers` is not advertised by netcoredbg, so hover evaluations are sent with context `watch` (see capabilities in the `initialize` response).
* *Slow stepping*: sort by latency column visually — the `next/stepIn` → `stopped` gap and `stackTrace` / `variables` latencies show whether the adapter or the UI is slow.
* Share a failing session: Export `.jsonl` (review it first — it contains file paths and variable values).
