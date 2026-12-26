# Profiler polish report (Agent 12)

"Seen" = looked at in a screenshot from `tests/visual/` (real components, fixture data, **headless Chromium on Linux**, not WebView2
on Windows). Screenshots are in [screenshots/](screenshots/).

## Screens and states
| Screen / state | Seen | Notes (before → after) |
|---|---|---|
| Start, dark / light / 320 px | ✅ | preset list → goal cards (Find problems + 5), Playground link, tip bar |
| Start with Debug configuration | ✅ | no warning → "Release build recommended" + Use Release |
| Untrusted, host missing | ✅ | unchanged; the tour now waits until the controls exist |
| Recording | ✅ | unchanged (no live data in the harness) |
| Analyzing, failed | partly | `failed-light.png` captured, not reviewed; analyzing not captured |
| Overview, all queries failed | ✅ | stray dot on the empty score ring removed; copy of the score note shortened; button to Insights |
| Overview with data | ❌ | needs fixtures for every query |
| Insights (cards, healthy) | ✅ | **was a placeholder** → page built on `insights.list` |
| Timeline legend | ✅ | **bug fixed**: rendered as a bulleted list until another page had loaded `pages.css` |
| Learn drawer, tour, shortcuts | ✅ | new |
| CPU, Memory, GC, Events, Threads, UI Freezes, Live, Sessions, Settings | ❌ | only the shared CSS changes apply; layout not reviewed |
| Welcome card, editor overlay | ❌ | not rendered by the harness |

## Cross-cutting
* Contrast: `node scripts/contrast-audit.mjs` now audits the nine `--prof-*` roles on four surfaces of the built-in themes
  (status roles 4.5:1, series roles 3:1). One failure found (`--prof-bad`, dark, 4.46:1) and fixed; a vitest keeps it passing.
* Motion: score ring fill and count-up (400 ms), check mark, selected-row highlight. All off with reduced motion.
* Hit areas ≥ 28 px for buttons and segmented controls (CSS; not measured on screen).
* Keyboard: the page rail is one tab stop with ↑/↓/Home/End; `?` opens the shortcut list; Learn and tour close with Esc.
  Trees, timeline and flame graph keep their existing handling (not re-tested by hand). No screen reader was used.
* Frame math (median, Node on the 2-CPU sandbox, `tests/profiler/chartPerf.test.ts`): flame layout of 2 000 boxes ≈ 0.1 ms,
  down-sampling 4 × 2 000 points ≈ 0.4 ms. Canvas drawing itself is **not** measured.
* Copy: a few hints over two sentences were shortened. Some CPU / GC / timeline help texts are still three or more sentences.

## Not verified
Density modes, accent changes, `sharp` corners, Windows high contrast, floated window, minimized height, 125/150 % scaling,
right-to-left, anything on a real Windows screen.

## Not done
Persian string table and `profiler.language`; per-screen roving tabindex in tables beyond what existed.

## Screenshots
```
npx vite -c tests/visual/vite.config.ts
PW=/path/outside/the/repo/node_modules/playwright node tests/visual/shoot.mjs
```
Playwright is deliberately not a dependency of the repo.

## Numbers from CI (run 51953573389)
Bundle gzip 3 072 963 B (base branch) → 3 087 226 B: **+14 263 B**. Playground: 14/14 tests passed on Windows.
