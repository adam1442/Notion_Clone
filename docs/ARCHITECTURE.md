# Architecture

Daftar is a static, local-first SPA. All data lives in IndexedDB; there is no backend.

## Layers (dependencies point downward only)

```
app/        providers, routes, shell layout           (React)
features/   sidebar, page, settings, search           (React)
ui/         Radix-based primitives, CSS Modules       (React, no store imports except i18n)
store/      Zustand (+immer): workspace, ui, settings (calls repositories)
i18n/       catalogues + translate()/useT()
core/       model, db, repo, lib                      (pure TypeScript, ZERO React)
```

- `core/` is enforced framework-free by an ESLint `no-restricted-imports` rule (rule 2).
- The UI never touches Dexie; stores call `core/repo/*`; repositories are deliberately dumb.
- Tree rules (move, duplicate, archive, restore, delete, cycle checks) are **pure planners** in
  `core/lib/pageOps.ts` returning the records that change. The store applies them optimistically and the repository
  persists them in one transaction. This keeps every rule unit-testable without React, Dexie or timers.

## Write path (optimistic with rollback)

`store.commit(upsert, remove, save)`: snapshot affected records → apply to memory (UI updates instantly) → `save()`.
On rejection: restore the snapshot and push a `toast.persistFailed` toast. Title edits use a keyed 300 ms debouncer
(`core/lib/keyedDebounce.ts`); on failure the page is re-read from the DB. `visibilitychange` (hidden) and `pagehide`
flush pending writes. `settled()` exists so tests (and future callers) can await all in-flight persistence.

## Boot and zero layout flash

IndexedDB is async, so the first frame cannot depend on it. A synchronous localStorage mirror
(`daftar.boot`, `core/lib/bootMirror.ts`) holds language, theme, accent, density and sidebar geometry. The inline
script in `index.html` applies `lang`, `dir`, `data-theme`, `data-accent`, `data-density` and `--sidebar-w` before
first paint. After React starts, `settingsStore.hydrate()` and `uiStore.hydrate()` read IndexedDB (the source of
truth), reconcile, and refresh the mirror; then `workspaceStore.load()` runs (language is known before the seed is
created). `data-theme` is always `light|dark`; "system" is resolved in JS and follows OS changes live.

## Routing and shell

HashRouter (`#/p/:id`) works from any static path and `file://` without rewrites. `AppShell` is a CSS grid
(`var(--sidebar-w) 1fr`); grid flow mirrors automatically in RTL, so the sidebar sits on the right with no
direction-specific layout code. Narrow screens turn the sidebar into an overlay drawer.

## Sidebar tree

Nested ARIA `tree` (`treeitem` + `group`, `aria-level/posinset/setsize/expanded`), roving tabindex, one key handler on
the tree root (arrows with RTL swap, Home/End, Enter, F2, Delete, `*`, type-ahead, Alt+Shift+Arrows to move).
Expand/collapse animates `grid-template-rows: 0fr→1fr` (no measured heights). Drag & drop uses `@dnd-kit/core`
(`PointerSensor`, `pointerWithin`); the drop zone (before/after/inside) is derived from pointer position over the row.
Only `listeners` are attached, never dnd-kit `attributes`, so the `treeitem` role is not overwritten. Keyboard moves and
drops announce their result through one polite live region (`uiStore.announce`).

## Modal surfaces

`ui/InertApp` marks `#root` `inert` while a dialog or menu is open. Radix already adds `aria-hidden` and traps focus, but
aria-hidden subtrees containing focusables violate WAI-ARIA (axe `aria-hidden-focus`); `inert` fixes this at the root.

## Radix direction

`DirectionProvider` (in `app/providers.tsx`) feeds the active direction to Radix so menu/arrow-key behaviour mirrors.

## Build

See ADR-0002: default build is a single self-contained `dist/index.html` (+ service worker). `DAFTAR_MULTI_FILE=1`
produces a code-split build. Service worker: Workbox generateSW via vite-plugin-pwa, `autoUpdate`.

## Testing

- Vitest: core algorithms (fractional index, tree, cycles, planners, dates), repositories (fake-indexeddb), stores
  (optimistic + rollback + debounce), every `ui/` primitive with axe (jsdom).
- Playwright (production build): tree CRUD, DnD, keyboard, trash, persistence, RTL/LTR, theme, axe incl. colour
  contrast in real Chromium, offline reload.
- `scripts/check-contrast.ts` (tokens, 480 pairs) and `scripts/check-logical-css.ts` run in `npm run lint`/CI.

## Editor (phase 2)

Code: `src/features/editor/` (Editor.tsx, extensions/, components/, commands/, slash/, editor.css, tones.css).
Pure logic lives in `core/editor/` (direction, markdown, mention/asset queries, URL, tones) and `core/lib/fuzzy.ts`,
`core/lib/pageSearch.ts`, so it is unit-tested without a DOM.

**Why TipTap v2 (ProseMirror).** IME composition (Persian/Arabic input methods), selection mapping, undo history,
clipboard serialisation and atomic transactions are the bug-prone core of rich text; ProseMirror has years of browser
quirks fixed. We add blocks, menus and Persian behaviour on top instead of writing a contenteditable engine.

**Content and saving.** `Page.content` is TipTap JSON. The editor owns the live document; an update only _schedules_ a
write (`workspaceStore.setContent(id, read)`), the store calls `editor.getJSON()` once 400 ms after the last edit
(never per keystroke: serialising + immer-freezing a 5,000-block doc per key would blow the frame budget) and flushes on
blur, unmount and `pagehide`. The write also refreshes mention labels, rewrites that page's rows in the `links` table
and updates `saveState`. The "Saved" text is `aria-hidden`; one polite live region speaks only on errors or after blur.

**Blocks.** Each custom block is its own extension: `callout`, `toggle` (`(paragraph|heading) block*`, first child is the
summary), `codeBlock` (lowlight, curated 21 languages, forced LTR), `image` (Dexie `assets`, required alt prompt, caption,
keyboard/pointer resize), `bookmark`, `pageMention` (inline atom, title read live from the store), labelled `taskItem`,
tables (static, toolbar for rows/columns/header), plus marks `highlight` / `textTone` and the `blockTone` attribute that
store _tone names_ (never colour values; tones.css is theme-aware and contrast-tested in `tones.test.ts`).

**Direction.** Text blocks render `dir="auto"` (browser first-strong detection, zero JS per key). Containers (list items,
lists, quotes, callouts, toggles, tables) cannot use `dir=auto` (HTML skips descendants that have their own `dir`), so
`extensions/direction.ts` decorates them with the direction of their first strong character (cached per immutable node;
typing inside a non-empty top-level text block only maps decorations). A user override (`dir` attr) always wins; the block
menu offers Auto/LTR/RTL. Gotcha: never decorate with a `dir` attribute on text blocks: when ProseMirror removes a
decoration it deletes the attribute, including the `dir="auto"` from `toDOM`. Empty lines in an RTL workspace use the class
`dc-empty-rtl` instead.

**Menus.** Slash, `@` and `[[` use `@tiptap/suggestion` + one shared `SuggestionPopup`. DOM focus never leaves the editor:
while a menu is open the editor element switches to `role="combobox"` with `aria-controls`/`aria-activedescendant` and
the popup is a `listbox` (ARIA 1.2). Escape is tracked by `Dismissal` (the plugin has no dismiss concept). On the Persian
layout the physical Slash key types "."; in an _empty_ block it opens the menu (`persianSlash.ts`). The bubble toolbar,
table toolbar and link card are `role="toolbar"`/groups with roving tabindex (`useRoving.ts`), mirrored arrows in RTL.
Shortcuts match `event.code`, so they work on any layout; Ctrl+Alt (AltGr) is never intercepted.

**Block handle and drag.** Hover/Mod+. handle with a Radix menu (turn into, colour, callout style, direction, duplicate,
move, delete). Dragging uses ProseMirror's native DnD (NodeSelection + `view.dragging`) rather than dnd-kit: PM performs the
move as one undoable transaction and draws the drop cursor itself. Keyboard equivalents: Alt+↑/↓, Mod+D, Mod+. (ADR-0004).

**Links index.** `links` rows `(sourceId,targetId)` are derived from content at save time; `linkStore` mirrors them in
memory; "Linked from" is a selector over it. Permanent delete removes edges and unreferenced assets.

**Performance.** Editor + lowlight are a lazy chunk (≈195 KB gz; initial JS 202 KB gz in `DAFTAR_MULTI_FILE=1`). Documents
over 300 top-level blocks get `.dc-large` (`content-visibility:auto`). Measured: 5,000 blocks, typing p95 < 16 ms in jsdom
(transaction + decorations) and in Chromium (`e2e/editor.spec.ts`, includes forced layout).

**Paste.** `smartPaste.ts`: image files → assets; URL over selection → link; plain Markdown → blocks
(`core/editor/markdown.ts`); structured HTML → blocks via the schema after `cleanPastedHtml`. Code blocks paste literally.

## Databases (phase 3)

Code: `core/query` (filter/sort/group/search/calc/validate, pure), `core/database` (defaults, planners `ops`, `coerce`,
`tsv`, `paste`), `core/history` (command stack), `core/lib/calendar` (Jalali↔Gregorian grid), `core/repo/databaseRepo`,
`store/databaseStore`, `features/database/` (UI). `core/` stays React-free.

**One mutation path.** Every edit is a pure planner returning a `Change { upsert: Page[], remove: ID[], meta? }`.
`databaseStore.apply(dbId, label, change)` (1) derives the inverse change from the current records (`invertChange`),
(2) applies the change to memory (`workspaceStore.applyLocal` + `metas`), (3) persists rows and meta in **one Dexie
transaction**, (4) pushes `{undo, redo}` onto that database's own history, (5) on persistence failure restores memory,
clears the (now untrustworthy) history and toasts. Undo/redo replay whole-record snapshots but keep each row's body
(`content`), icon, cover and favourite flag from the _current_ record, so undoing a cell edit can never revert text typed
into the row page afterwards.

**Table view.** `useDatabase(id)` binds a database to the stores and memoises `queryRows` (filter → search → sort, search
deferred). `TableView` is a WAI-ARIA grid: TanStack Table (v8, headless) owns column definitions and drag-resize state,
TanStack Virtual renders only the visible rows above 200 rows, dnd-kit handles column and row drag. A single position
`(r, c)` (header = -1, rows, "New" row, footer) drives roving tabindex; one key handler on the grid root implements the
keyboard model; memoised `BodyRow`/`TableCell` receive a stable `GridApi` so keystrokes re-render only what changed.
Popover editors (select/status/multi-select, date) are Radix popovers anchored to the cell and return focus to it.
The same `DatabaseView` renders the full page and the inline TipTap `databaseBlock` (`embedded`).

**Performance.** Engine: filter + two-level sort of 10,000 rows ≈ 25 ms (unit test asserts < 50 ms; decorate-sort-undecorate,
compiled predicates, one `Intl.Collator('fa')`). UI: 1,000 rows render a ~30-row DOM window; sorting through the column menu
takes ≈ 0.4 s end to end in Chromium including the menu interaction. Initial JS 214 KB gzip (the database UI is a lazy
40 KB chunk, `useDatabase` 18 KB).

**Known trade-off.** All pages (including rows) live in one in-memory map and the tree index is rebuilt per change; at 10k
rows an edit rebuilds a 10k-entry index (a few ms). Splitting rows out of the page map would be the next step if databases
of 50k+ rows matter.

## Board and list views (phase 4)

- `core/database/board.ts` (pure): grouping into columns, per-view order, move/add/option planners, and the _logical_ keyboard
  model (`stepCard`, `stepAcross`, `neighbourCard`). The React layer only reports where a card landed.
- `features/database/board/`, `list/`: lazy chunks (`React.lazy` in `DatabaseView`). They reuse `useDatabase` (every mutation is
  a `Change` through `databaseStore.apply`, hence undo/redo), `Toolbar`, filter/sort popovers, `CellDisplay`/`OptionTag`, `RowPeek`.
- **Drag model.** While a card is dragged the board holds a live copy of ids per column and moves the card in it; the store is
  written once on drop. Pointer = dnd-kit geometry with a collision strategy limited to the column under the pointer
  (`board/boardDnd.ts`). Keyboard = dnd-kit `KeyboardSensor` for activation/cancel/drop with a **custom coordinate getter that
  applies logical steps to the model** instead of hit-testing, so it is deterministic and testable without layout; it only
  returns coordinates so the overlay/scroll follow. dnd-kit's own live region is silenced; the board announces (localised) itself.
- Columns over 100 cards are windowed with TanStack Virtual (`rangeExtractor` always keeps the dragged card mounted).

## Phase 5 additions

- **Search** (`core/search/*`, `features/command/*`): normaliser -> MiniSearch engine -> message protocol; the worker is a shell around `createSearchHandler`; `SearchClient` diffs page stamps and posts only changes; snapshots are persisted to `searchIndex`. See ADR-0007.
- **IO** (`core/io/*`, `features/io/*`): `Bundle` is the interchange type of every importer/exporter; `bundleRepo` commits it in one transaction; `applyBundle.persistBundle` mirrors it into the stores (flushing pending edits first).
- **Backups** (`core/repo/backupRepo.ts`, `features/system/background.ts`): daily rotating snapshots, started when idle; File System Access auto-save is optional and feature-detected.
- **Templates** are pure bundle builders (`core/templates`) localised through i18n keys.
- **Resilience**: `features/system/ErrorBoundary` per area (sidebar, page, database, palette, data); load validates every page record and enters _safe mode_ (`status: 'safe' | 'error'`) with raw export (`core/repo/rawExport.ts`).
- **Chrome markers**: `data-print-hide` / `data-chrome` / `data-app-shell` attributes (not hashed class names) drive `styles/print.css` and focus mode.
- **Lazy chunks**: palette, data dialog (zod, fflate, DOMPurify), background tasks, editor, database views.

## Phase 8 additions

- `core/lib/{glass,spring,color}.ts`: pure tier resolver, perf-guard maths, refraction-map geometry, spring solver, OKLCH/contrast/dominant-colour (zero React).
- `ui/glass/`: `GlassSurface`, `glassClass`, filter registry, DOM controller (lens + pointer light + origin), env probes, perf sampler, `glassStore` (localStorage, not `Prefs`), `useGlassMode`.
- `ui/ambient/`: ambient canvas + page-hue sampling. `ui/brand/`, `ui/empty/`. Dev-only `features/gallery/`.
- Styles: `glass.tokens.css`, `glass.css`, `motion.css`, generated `motion.generated.css`. See ADR-0008.

## Phase 7 desktop foundation

- `src/platform/` owns a platform boundary. `platform` is selected once using the Tauri runtime marker and Vite's `TAURI_ENV_PLATFORM` build-hook variable; native calls are in dynamic imports in `tauriPlatform.ts`. A regular Vite/PWA build compiles the desktop flag to false and tree-shakes native modules. PWA service-worker registration remains browser-only.
- `src-tauri/` is a Tauri v2 Rust application. It creates the hidden frameless main webview during `setup`, sets its background color before first paint, and lets the React chrome reveal it after first paint. The window is intentionally created in Rust so portable WebView2 `data_directory` is configured before initialization.
- `portable.flag` beside the executable selects `<exeDir>/data` for app-owned data and `<exeDir>/data/webview` for WebView2. A writability probe happens before choosing the portable root. Failure falls back to Tauri's per-user app-data location and displays a native warning. Portable folders `backups`, `logs`, and `state` are reserved; log rotation, backup mirror, and saved window state are not implemented yet.
- The first custom caption bar is a React-only adapter component. Controls are keyboard focusable; physical caption controls remain top-right even in RTL. The platform adapter is an architectural seam, not a claim that all planned desktop services are implemented.
- IndexedDB remains the primary store; see ADR-0010. The intended backup mirror is supplemental recovery, not a second source of truth.

## Phase 6B additions (editor and workflow power)

All of it is feature-flagged in Settings > Features (`tabs`, `history`, `agenda`, `writing`, `math`, `diagrams`; columns, table of contents, date mentions and manual bookmarks are core editor blocks). Turning a feature off hides entry points only; data is kept and still rendered.

**Pure cores (`core/`, unit-tested, zero React).** `tabs/` (immutable tab + per-tab history + split model), `versions/` (codec, retention policy, block diff, snapshot service), `reminders/` (derive reminders from content, scheduler, `NotificationService` interface), `tasks/agenda` (My Day buckets and the guarded check-off), `capture/`, `dates/mention`, `editor/toc` and `editor/wordCount`.

**Editor blocks.** Each is an extension under `features/editor/extensions/`. _Columns_: `columns > column{2,4}` rendered as a grid driven by a `--cols` variable (relative `width` weights on each column), resize handles positioned with `inset-inline-start` so RTL mirrors for free, only the pointer/keyboard arithmetic reads the direction; stacks below 640 px of the **editor** width through a container query, so a split pane stacks correctly even on a wide window. _TOC_: atom node that re-reads headings 250 ms after the last change; `nav` with an `aria-label`. _Math_: KaTeX, lazy chunk, `output: 'mathml'` (no fonts/CSS to ship offline, native layout, readable by assistive technology), `role="math"` + `aria-label` with the TeX, forced LTR + `unicode-bidi: isolate`, `trust: false`; `$..$` input rule ignores prices ("$5 and $6"). _Diagram_: Mermaid, theme-aware (re-renders on `data-theme`), `securityLevel: 'strict'`, source/preview toggle, error shown in a `role=alert`, SVG download; **Mermaid ships as `public/vendor/mermaid.min.js`, not in the bundle (ADR-0009)**. _Bookmark_: title/description typed by the user; there is deliberately **no network fetch** (it would leak which links you keep, cannot work offline, and needs a proxy we will not run). _Date mention_: inline atom `{id,date,time,remind}`; the stored date is always Gregorian ISO, display follows the Jalali/Gregorian and digit preferences; `@today/@tomorrow/@date/@+3d/@فردا` are entries of the existing `@` picker.

**Tabs, split, history.** Tab state lives in `tabsStore` (localStorage: a per-device view, needed synchronously, not exported). The router location is the source of truth for the active tab; `TabsController` mirrors navigation into the tab's history and `useTabActions` navigates the router when the model changes the active entry, so URL and tab can never disagree. Browsers reserve Ctrl+T/W/Tab/N, so each has an Alt twin and Mod+Shift+O opens the recent-pages switcher (release the modifier to open). Split view is a property of the tab (`split.path`); each pane is its own scroll container; drag a tab to the inline-end edge or use Mod+Shift+\ / the tab menu; F6 switches panes. The tab strip is a lazy chunk because of dnd-kit sortable.

**Version history.** Dexie v6 adds `snapshots` (`id, pageId, [pageId+createdAt], createdAt`), content gzip-compressed with CompressionStream (uncompressed JSON fallback; fflate would have cost initial bytes). Policy (core/versions/policy.ts): auto snapshot after 45 s idle, at most one per 2 min; keep every snapshot < 1 h, newest per hour < 24 h, per day < 30 d, per week beyond; at most 40 automatic; manual/restore snapshots are never thinned by age (cap 100). The first edit of a page also stores the pre-edit content, so even the first change is recoverable. Diff is block-level (LCS over top-level blocks, then pairing of removed/added into "changed"); the UI never relies on colour alone (icon + text label + colour). Restore first stores a `restore` snapshot, then writes through the mounted editor (`features/editor/liveEditors.ts`), so it is also a normal undoable editor transaction. Snapshots are part of `.daftar.json` (decoded, portable), of local backups (raw compressed records), of "import as copy" (ids remapped) and of merges; permanent page deletion garbage-collects them in the same commit.

**Reminders, My Day, capture.** Reminders are _derived_ from content (date mentions with `remind`, date columns with `reminderMinutes`), never stored, so they cannot drift from the document; only the ids that already fired are persisted (`settings: reminders.fired`). `createReminderScheduler` takes sinks; the app registers the in-app centre and `notificationService` (`features/reminders/services.ts`, the single swap point for phase 7's native service). A date without a time is due at 09:00. A web page cannot fire timers while closed, so reminders that came due meanwhile are delivered on next open and marked "late". My Day is derived (`collectAgenda`); checking off a to-do goes through the mounted editor or the store and refuses a stale click (text must still match); rows are completed with the existing database planners (undoable). `CaptureForm` has no router/shell dependency and takes persistence through a prop so phase 7 can host it in its own window.

**Writing modes.** Typewriter scrolling adjusts the pane's `scrollTop` instantly (never animated, so reduced-motion safe), dimming is a ProseMirror node decoration (class only) plus CSS, the word goal is a `progressbar` that is _not_ a live region (one polite announcement when reached). Word counting treats ZWNJ as intra-word.

For the desktop wrapper's data path, capability boundary, and intentionally deferred integrations, see `docs/DESKTOP.md` and ADR-0010.
