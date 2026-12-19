# UI audit (Agent 32 — “before” state, plus what was done)

Method: code and CSS read-through plus two scripts (`scripts/menu-lint-scan.ts` for every menu label literal; `scripts/contrast-audit.mjs` for theme colors). **No browser rendering was possible in this run** (a headless Chromium downloaded but its system libraries `libnspr4/libnss3/…` are missing and cannot be installed without root), so look-and-feel problems below come from reading CSS/TSX, not from screenshots. Priorities: **P1** = affects every screen, **P2** = common, **P3** = rare. Status: ✅ fixed and checked by tsc/build/script · 🟡 fixed in code, not seen rendered · ⏭ needs a Windows eye.

## Inventory

| Primitive | Where | Count |
|---|---|---|
| Context/dropdown menus (`showContextMenu`, `showMenuBelow`, `useContextMenu`) | 83 files build menus (see table below) | ≈ 150 call sites, 500 label literals |
| Native `<select>` | 19 feature files + `ui/Select.tsx` | 26 elements |
| Popups (anchored) | `ui/Popup.tsx`: Branches, Find popup, Memory, Recent-style lists; Search Everywhere has its own surface | ≈ 8 |
| Dialogs | `ui/Dialog.tsx` + feature dialogs (Settings, New Project, Edit Configurations, History, Publish, Cleanup, Decompile, Evaluate, Breakpoints, …) | ≈ 25 |
| Tabs | `ui/Tabs.tsx` (tool windows, generic) and `.kk-tab` (editor, own CSS) | 2 implementations |
| Trees/lists | `ui/VirtualTree.tsx`, `ui/VirtualList.tsx`, hand-rolled rows in Settings/Git | 3 |
| Tooltips | `ui/Tooltip.tsx` (single shared host, `data-tooltip`) | 1 |
| Notifications | `ui/Toast.tsx` + notification center | 2 |
| Scrollbars | global `::-webkit-scrollbar`, Monaco sliders | 2 |

### Menu sites (sites = call sites in the file; labels = literal `label:` strings)

Editor & tabs: `editor/monaco/editorMenu.ts` (45 labels), `editor/ui/TabStrip.tsx` (4 sites/24), `editor/ui/GroupView.tsx`, `editor/ui/MonacoHost.tsx`, `editor/ui/statusWidgets.tsx`, `debug/editor.ts`, `debug/bpGutter.ts` (gutter), `git/editor/gutter.ts` (gutter), `diagnostics/highlightMenu.ts`.
Explorer: `explorer/menus.ts` (71 labels: solution/project/folder/file/package), `explorer/ExplorerPanel.tsx`, `explorer/PackagesView.tsx`, `assets/AssetsPanel.tsx`, `bookmarks/BookmarksPanel.tsx`, `generated/menu.ts`.
Shell: `shell/mainMenu.ts` (hamburger + menu bar), `shell/MenuBar.tsx`, `shell/MainToolbar.tsx` (5), `shell/ToolWindowHost.tsx` (5, tool-window headers), `shell/ToolStripe.tsx` + `shell/sidebar/stripeMenu.ts` (stripe), `shell/StatusBar.tsx`, `shell/toolbarWidgets.tsx`.
Bottom panels: `terminal/TerminalPanel.tsx` (5), `run/ConsoleView.tsx`, `run/RunWidget.tsx`, `run/EditConfigsDialog.tsx`, `build/IssueRow.tsx` (Problems/Build), `tests/TestsPanel.tsx`, `search/find/FindParts.tsx` + `search/resultMenu.ts` (Find results), `debug/*` (6 files), `ef/EfPanel.tsx`, `bindingErrors/BindingErrorsPanel.tsx`, `scratch/ScratchPanel.tsx`, `hotreload/widget.tsx`.
Git: `git/log/LogView.tsx`, `git/log/RefsTree.tsx` (4), `git/commit/CommitPanel.tsx`, `git/commit/ChangesTree.tsx`, `git/ui/BranchesPopup.tsx`, `git/ui/VcsWidget.tsx`.
Others: `welcome/WelcomeScreen.tsx`, `search/SearchEverywhere.tsx`, `resx/ResxEditor.tsx` (18 labels), `editorconfig/EditorConfigEditor.tsx`, `xaml/preview/Toolbar.tsx`, `xaml/*/StatusWidget.tsx`, `lsp/ui/LspStatusWidget.tsx`, `settings/SettingsDialog.tsx`, `codelens/builtinCommands.ts`.

## Findings and fixes

| # | Pri | Problem (before) | Status |
|---|---|---|---|
| 1 | P1 | Hover/pressed/selection tokens were opaque grays: `--hover` `#2e3035` on a `#2b2d30` island is almost invisible; on other surfaces (menu, input, tab) it differs. | ✅ translucent `--hover/--pressed/--selection/--selection-inactive` work on every surface (themes/*.css). 🟡 not seen rendered |
| 2 | P1 | No spacing/type/density tokens; paddings and radii hard-coded per feature (6/8/12 px mix). Menu 8 px, dialog 12 px radius. | ✅ tokens.css: `--space-1…8`, type scale, `--r-control/menu/island/tab/chip`, `--row-h/--ctl-h/--menu-item-h/--tab-h/--ibtn`; density + corner style through tokens only |
| 3 | P1 | Accent `#3574f0` with white text = 4.28:1 (fails AA); links in dark theme 3.4:1; dark `--error` 3.98:1 on popups; light `--ok` 4.34:1. | ✅ accent `#3370e6` (4.56:1), `--accent-text` role (5.6–5.9:1 both themes), `--error` dark `#ff6b78`, light `--ok` `#268040`. `scripts/contrast-audit.mjs` ALL PASS; derived roles computed by hand |
| 4 | P1 | Global `scrollbar-width/scrollbar-color` made Chromium **ignore** the `::-webkit-scrollbar` rules (thumb styling dead). Monaco sliders unstyled. | ✅ standard properties removed; 10 px thumb, hover growth; `scrollbar-gutter: stable` on tool-window bodies, settings, dialogs; Monaco sliders restyled (monaco-skin.css). 🟡 |
| 5 | P1 | `transition: background` (no `-color`), `animation` on menus with comment “transform re-parents fixed submenus”, so menus only faded. | ✅ submenus are now *siblings* of the parent panel (React fragment) so `contain: layout paint` + a ≤ 80 ms opacity/translate animation are safe; all transitions are `background-color`/`opacity`/`transform` |
| 6 | P1 | Focus ring: `outline-offset` inconsistent (−2 / 1), plain `--accent`. | ✅ one `--focus-ring` role (accent mixed with white in dark) |
| 7 | P1 | Context menu: 26 px rows, 16 px icon slot + separate 16 px check slot (wasted width), 150 ms submenu delay, no hover bridge (diagonal moves close submenus), no radio items, no mnemonic by single key, Title Case/ellipsis not enforced, no auto-clean, no `showDisabled` option, hover re-rendered every row. | ✅ rebuilt (see UI_GUIDE.md ▸ Menus) |
| 8 | P1 | 53 of 500 menu labels violated Title Case / ellipsis / trailing punctuation (e.g. “Copy pack URI”, “Not in build”, “Open Diagnostics settings…”, “Find unused resources (best-effort)…”). | ✅ rules in `ui/menuLintRules.ts`; `scripts/menu-lint-scan.ts` fixed 53 literals; scan now reports 0 issues; dev-time lint on every open (console.warn once per problem) |
| 9 | P1 | Editor context menu had 14 top-level entries and the Persian helpers were scattered (one inside Refactor, one at the bottom). | ✅ 12 top-level; “Persian Text ▸” groups both; Format Code / Optimize Usings moved under Refactor |
| 10 | P1 | Many menu rows without icons (only ≈ 150 of 500 labels have `icon`/`symbol`) → ragged label column. | ✅ `menuIcons.ts` verb→icon fallback (Copy, Delete, Rename, Open, New, Refresh, Run, Stop, Build, Find, Settings, Show, Locate, Undo, Debug, Commit, Branch …) applied by `cleanMenu`; slot always 20 px so text stays aligned. 🟡 explicit icons still preferred |
| 11 | P2 | 26 native `<select>` (OS-styled popup, wrong colors in dark theme, different height from inputs). | ✅ all replaced by `Dropdown`/`Select` (menu based, radio check, filter field > 12 options, keyboard open with Up/Down/Enter/Space) |
| 12 | P2 | Buttons: only default/primary/ghost; no loading, no danger, no sizes; `.btn:disabled` same border. | ✅ `Button` variants `default/primary/secondary/ghost/danger/danger-solid`, sizes `sm/md/lg`, `loading` |
| 13 | P2 | Settings: booleans were checkboxes; title above control, description under; numbers without stepper; reset was a text glyph. | ✅ `Switch`, two-column rows (wide controls stack), stepper buttons, reset icon, modified dot kept |
| 14 | P2 | Dialog: padding 20 px on the whole box (long content pushes footer off-screen), no header close button, backdrop `rgba(0,0,0,.45)` fixed in both themes. | ✅ header / scrolling body / footer, `max-height: 100vh − 48`, close button, `--scrim` per theme, 120 ms entry |
| 15 | P2 | Tooltip: text + shortcut on one line, no description layout, delay always 500 ms, fractional positions. | ✅ title row + shortcut chip + description, whole pixels, 60 ms when moving between neighbouring buttons |
| 16 | P2 | Tabs: no active indicator, line-height clipped Persian descenders (`.kk-tab-name`). | ✅ 2 px accent indicator, `unicode-bidi: plaintext; line-height: 1.6` for names, density-aware height |
| 17 | P2 | Toast: 3 px left stripe, no entry motion. | ✅ card with colored icon, popup surface, shared elevation, 120 ms entry |
| 18 | P2 | Status bar items: no ellipsis, no pressed state, radius 4 fixed. | ✅ `max-width` + ellipsis, tabular numbers, pressed state, token radius |
| 19 | P2 | Monaco suggest/hover/parameter hints/find/rename widgets used Monaco's own radius, border and font. | 🟡 monaco-skin.css forces radius/border/elevation/font from tokens (colors stay theme-driven) |
| 20 | P3 | Tree row height fixed 24 regardless of density. | ✅ `VirtualTree` default from `data-density` (22/24/28); callers that pass `rowHeight` explicitly keep it |
| 21 | P3 | Fractional popup/tooltip coordinates at 125/150 % DPI. | ✅ rounded in menu, popup and tooltip |
| 22 | P3 | Icons: lucide default 2 px stroke scaled (1.33 px at 16 px). | ✅ `absoluteStrokeWidth` + 1.5 px; `shape-rendering: geometricPrecision`. The hand-drawn file-type sprite was **not** re-audited ❌ |
| 23 | P3 | Hairlines at fractional DPI. | ✅ kept real 1 px **borders** (Chromium snaps borders to whole device pixels; a `box-shadow` spread would be anti-aliased at 125 %). Separators are `border-top`, not a 1 px-high background. See DECISIONS D32-4 |

### Not done / still open
* Explorer/Git/Terminal… menu models were **not** re-ordered one by one: only the editor menu was restructured. The new dev-time lint flags >12 top-level entries and duplicate ids the first time each menu opens.
* Shortcut hints only where a model already carried `shortcut`/`actionItem`; no automatic shortcut lookup by label (would show wrong keys in context-dependent menus).
* “Find Action” field in the hamburger menu (optional) — not added; the filter field appears automatically above 12 top-level items.
* Tab drag feedback, overflow chevron/menu and pinned style were left as they are (already present in `.kk-tab`).
* Menus do not know about multi-monitor edges (the web view only knows its own window).
