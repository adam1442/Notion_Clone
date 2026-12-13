# Daftar (دفتر)

A local-first, offline-capable, Notion-style workspace: nested pages, a block editor (TipTap), databases with Table / Board / List views, Persian-first RTL with Jalali dates and Vazirmatn, installable as a PWA. All data stays in IndexedDB; there is no backend.

![Screenshot: workspace (placeholder)](docs/screenshots/workspace.png)
![Screenshot: command palette (placeholder)](docs/screenshots/palette.png)
![Screenshot: board view (placeholder)](docs/screenshots/board.png)

## Features

Pages and sub-pages, drag & drop, favourites, trash | rich-text editor with slash menu, callouts, toggles, code, tables, images, mentions | databases (11 property types, filters, sorts, grouping, Table/Board/List) | **search & command palette** | **import/export (JSON, Markdown, CSV, Notion)** | **daily backups + restore** | **templates** | covers, icons, page options, focus mode, print/PDF | fa/en UI, Persian digits, Jalali calendar, light/dark/system, accents.

## Shortcuts

| Action                           | Keys                  |
| -------------------------------- | --------------------- |
| Command palette / search         | Ctrl/Cmd+K            |
| Toggle sidebar                   | Ctrl/Cmd+\            |
| Shortcuts (searchable)           | Ctrl/Cmd+/ or ?       |
| Focus mode                       | Ctrl/Cmd+Shift+F      |
| Editor formatting, blocks, menus | see the in-app dialog |

## Desktop (Phase 7 foundation)

The repository includes a Tauri v2 desktop shell and portable-mode bootstrap. Run `npm run tauri:dev`, `npm run tauri:build`, or `npm run tauri:build:portable`. For portable mode, place an empty `portable.flag` beside the executable; the app selects an adjacent `data/` directory. `.github/workflows/windows-portable.yml` builds a Windows x64 portable ZIP and uploads it as the `Daftar-portable-win-x64` Actions artifact (manual dispatch, pushes to `main`, and version tags). See [docs/DESKTOP.md](docs/DESKTOP.md), [docs/DESKTOP_QA.md](docs/DESKTOP_QA.md), and [ADR-0010](docs/adr/0010-tauri-desktop-shell.md). The complete native integrations (tray, backups, global shortcut, Mica, file associations, and more) are explicitly not yet implemented; this is a foundation, not a shipping-complete desktop app.

## Develop

`npm ci` / `npm run dev` / `npm run ci` / `npm run test:coverage` / `npm run perf:seed` / `npm run test:e2e` (needs `npx playwright install chromium`).
Build: `npm run build` -> single self-contained `dist/index.html` (ADR-0002); `DAFTAR_MULTI_FILE=1` emits code-split chunks and is what `npm run check:size` measures.

## Architecture overview

`core/` (pure TS: model, repos, algorithms: search, io, templates, query, board) <- `store/` (Zustand + immer, optimistic writes) <- `features/` + `ui/` (React, Radix, CSS Modules) <- `app/`. See `docs/ARCHITECTURE.md`, `docs/DATA_MODEL.md`, `docs/DESIGN.md`, `docs/SECURITY.md`, `docs/PERFORMANCE.md`, `docs/adr/`.

## How to extend

**Add a block**: create `features/editor/extensions/<name>.tsx` (TipTap node + NodeView), register it in `extensions/index.ts`, add a slash entry in `slash/catalog.ts`, teach `core/search/extract.ts` (searchable attrs) and `core/io/mdExport.ts` (`block()` switch) about it, add i18n keys in both catalogues.
**Add a property type**: add it to `PROP_TYPES` in `core/model/database.ts`, handle it in `core/query/{values,filter,sort,calc}.ts`, `core/database/coerce.ts`, `core/search/extract.ts#valueText`, `core/io/mdExport.ts#cellText`, `features/database/CellDisplay.tsx` + `editors/`, and `core/io/csv.ts` if it should be inferable.
**Add a view type**: extend `ViewType`, add a `new<Type>View` factory in `core/database/defaults.ts`, create `features/database/<type>/`, lazy-load it from `DatabaseView.tsx`, add it to the "+" menu and to `isDatabaseMeta` in `core/io/bundle.ts` (view type allow-list).
**Add a template**: add an id to `TEMPLATE_IDS`, a builder case and its keys in `core/templates/templates.ts`, and the `tpl.<id>.*` strings in `i18n/en.p5.ts` + `fa.p5.ts` (a unit test checks both catalogues).

## Status

```
typecheck: pass   lint + logical-CSS gate: pass   PWA build: pass
unit + component + axe: 38 files, 492 tests pass
Tauri-hook Vite build: pass (PWA output omitted; native adapter included)
Rust fmt + locked Cargo metadata: pass
```

Not yet verified: Rust compilation/tests (Linux environment lacks WebKitGTK development libraries), Windows no-bundle build, portable isolation on Windows, and native desktop QA. The inherited multi-file initial JS measurement was 265.2 KB gzip, over the 250 KB budget. See HANDOFF.md and docs/DESKTOP.md for the exact Phase 7 implementation boundary and remaining tasks.

License: MIT.
