# Profiler UX specification

On top of `docs/UI_GUIDE.md` (tokens, components, motion). Nothing here overrides it. Use `src/ui/*` controls.

## Look
Calm surfaces, generous spacing (`--space-3/4`), rounded islands (`--r-island`) with `--border-subtle`, no blur. The
only accent glow is on the **primary** action (Record): `box-shadow: 0 0 0 4px var(--accent-soft)`. Signature pieces: a
health **score ring**, **sparkline cards**, a warm-to-cool **flame graph**.

## Colour semantics (`views/profiler.css`, dark / light)
Based on the Okabe–Ito colour-blind-safe set. Colour is never the only signal: always pair with a label, icon, shape or
pattern.

| Variable | Meaning | Dark | Light | Non-colour cue |
|---|---|---|---|---|
| `--prof-cpu` | CPU / running code | #56b4e9 | #0072b2 | solid area |
| `--prof-gc` | garbage collection | #e69f00 | #a35c00 | vertical ticks |
| `--prof-alloc` | allocations / memory | #2fbf9b | #00755a | line |
| `--prof-exc` | exceptions | #e8743b | #b34700 | diamond markers |
| `--prof-lock` | locks / waiting on others | #d98cbd | #9c3f78 | diagonal hatch |
| `--prof-idle` | idle / waiting | #7d848f | #6b7280 | hollow / dotted |
| `--prof-ok` | healthy | #2fbf9b | #00755a | circle ✓ |
| `--prof-warn` | worth a look | #e6b800 | #8a6300 | rounded square ! |
| `--prof-bad` | problem | #f8877c | #c02b1d | diamond ✕ |

Text contrast must be ≥ 4.5:1, graphics ≥ 3:1: `node scripts/contrast-audit.mjs` (the values in `views/profiler.css` are authoritative).

## Typography and numbers
UI font sizes from tokens. All numbers `tabular-nums`, right-aligned in tables. Always a unit. ms below 1 s, `s` with
one decimal above; MB with one decimal; percentages without decimals above 10 %. Time columns say **Sample time
(wall-clock)**, never "CPU time". "CPU %" is used only for the measured process counter. Estimates start with "≈".

## Tool window layout
```
┌ Profiler ─────────────────────────────────────────────────────────────────────────────┐
│ [Target: MyApp (PID 1234) ▾]   [● Record] [30 s ▾]      Simple | Advanced   [⋮]       │
├──────────┬────────────────────────────────────────────────────────────┬───────────────┤
│ Overview │ Timeline  0s ─────[████ selection ████]──────────── 30s    │ Explain this  │
│ CPU      │  CPU  ▁▂▅▇▇▅▂▁     GC ╷ ╷╷      Exc ◆        UI ▬▬       │               │
│ Memory   ├────────────────────────────────────────────────────────────┤ What happened │
│ GC       │                                                            │ Why it matters│
│ Events   │                     selected view                          │ How to fix    │
│ Threads  │                                                            │ [Go to code]  │
│ UI Freeze│                                                            │               │
│ Insights │                                                            │               │
└──────────┴────────────────────────────────────────────────────────────┴───────────────┘
```
Left rail 140 px (icons only below 640 px width). Right panel 280 px, collapsible, hidden below 800 px. The master
timeline is always visible once a session is open; dragging selects a `{fromMs,toMs}` range that every view honours,
`Esc` clears it.

## Screens
**Start (no session)**
```
        What is the problem?
 [🐢 Slow]  [🧠 Memory]  [❄ Freezes]  [⚠ Errors]  [🚀 Slow start]
            Target: MyApp ▾        [● Start recording]
        Recent sessions:  Today 14:02 · 30 s · 2 problems
```
**Recording**
```
 ● Recording 00:12 / 00:30     [■ Stop]        Lost events: 0
 Now use your app the way that is slow.
 ┌CPU 42 % ▂▅▇┐ ┌Memory 180 MB ▁▂▃┐ ┌GC 3 ╷╷╷┐ ┌Exceptions 0 ┐
```
**Analyzing**: progress bar with phase name and **Cancel**.

**Overview**
```
   ╭──╮   Health 62 / 100        ┌ CPU ▂▅▇ ┐ ┌ Memory ▁▃▅ ┐ ┌ GC pauses ╷╷ ┐
  │ 62 │  2 problems · 1 warning · 4 healthy
   ╰──╯
 ✕ The window froze for 1.2 s            MainViewModel.Load  → 
 ! Many short-lived objects (≈ 90 MB/s)  Parser.Split        →
 ✓ No exceptions storm
```
**CPU** — tabs *Hot spots | Call tree | Flame graph*; columns Method · Total % · Self % · Sample time.
**Memory** — `[Take snapshot] [Compare ▾]`; table Type · Count · Size · Retained · Δ; lower split: *Why is it alive?*
(retention path as a vertical chain from root to object).
**GC** — pause-time strip + table (start, generation, pause, reason, heap after).
**Events** — exceptions and lock contention lists with counts and top method.
**Threads** — one lane per thread (running / waiting / blocked patterns), UI thread pinned on top, marked "Suspected"
when inferred.
**UI Freezes** — list ordered by duration; selecting one selects its time range and shows the stack.
**Insights** — cards grouped Problems → Warnings → Healthy, each What / Why / Fix + [Show evidence] [Go to code].

## States
* **Empty:** one sentence + one primary action.
* **Loading:** skeleton rows after 150 ms; spinner only inside buttons.
* **Error:** card with `message`, then `hint`, then the fixing action. Never a raw stack trace.
* **Partial / lossy:** persistent banner "Some data is missing (N events lost)".
* **Debug build:** banner "This is a Debug build. Numbers are slower than in Release."
* **Restricted / host missing:** explained in place (built in the placeholder panel).

## Microcopy
Friendly, short, present tense, no blame, no unexplained jargon (tooltip for "GC", "LOH", "allocation"). Findings use
**What happened / Why it matters / How to fix**. Inferred results start with **Suspected**. Vocabulary: Session,
Recording, Snapshot, Finding, Hot spot, Call tree, Flame graph, Timeline, Suspected. Strings live in `strings.ts`.

## Simple vs Advanced (`profiler.mode`)
| | Simple (default) | Advanced |
|---|---|---|
| Rail | Overview, CPU, Memory, UI Freezes, Insights | all |
| CPU | Hot spots, "my code" only | all tabs, framework frames, caller/callee |
| Columns | method, %, where | + samples, self/total ms, module |
| Settings at Record | length | buffer, goals |

## Flame graph palette
Own code: warm hues (amber → orange) by name hash; framework: desaturated blue-grey; waiting frames: hatched
`--prof-idle`; selected: 2 px `--focus-ring`. Canvas, ≤ 2 000 boxes, label only when the box is ≥ 40 px.

## Keyboard
| Key | Action |
|---|---|
| `Ctrl+Alt+Shift+O` | Open the Profiler (`Ctrl+Alt+Shift+P` was already *Create Patch*) |
| `R` (window focused) | Record / Stop |
| `1`–`8` | Switch view |
| `↑ ↓ ← →` | Move in trees and tables (expand/collapse) |
| `Enter` / `F4` | Go to source |
| `Ctrl+F` | Filter current view |
| `+` `-` `0`, `← →` on the timeline | Zoom, reset, move selection |
| `Esc` | Clear selection / cancel |

## Accessibility and motion
Full keyboard use; visible focus; `role="tree"`/`grid` on lists; canvas charts have a text summary and a table
alternative; state changes announced with `role="status"`. Animations only via `--motion-*`, none for
`data-animations="reduced|none"`, Power Save or `prefers-reduced-motion`. No animation on live charts.

## Implementation notes (Agent 07)
Where the first UI differs from this spec, and why, is listed in [UI_SHELL.md](UI_SHELL.md) ▸ Deviations (start screen shows presets,
Advanced options on the start screen, rail keys `1`–`9`/`0`, no separate timeline inside the Overview, Explain drawer is text only).
The `--prof-*` tokens are now defined for dark and light in `views/profiler.css` (slightly lighter ok/warn/bad in dark); the contrast
audit of these colours as text is still open.
