# Changelog

## Phase 6B
- Editor blocks: columns, table of contents, math (KaTeX), Mermaid diagrams, manual bookmarks, date mentions.
- Tabs, split view, per-tab history, recent-pages switcher, mention hover preview.
- Version history with block diff and safe restore (Dexie v6 `snapshots`).
- Reminders, notification centre, My Day, Quick Capture; typewriter/dim/word-goal writing modes.

## 1.0.0 - phase 5 (release candidate)
### Added
- Command palette (Ctrl/Cmd+K): actions, templates, recents, full-text results with highlighted snippets; Persian-aware search (yeh/kaf, harakat, ZWNJ, tatweel, digits) over titles, body text and database row properties, indexed in a Web Worker and persisted.
- Export: whole workspace `.daftar.json` (zod-validated, versioned), Markdown (+assets) zip, database CSV. Import: `.daftar.json`, Markdown files/folders, CSV (column-type preview), Notion export zip with a conversion report; transactional, merge/duplicate choice.
- Automatic daily backups (last 5) with restore UI; optional File System Access folder auto-save.
- Templates: Meeting notes, Weekly plan, Project tracker (Board), Reading list, Journal (fa/en).
- Covers (theme-aware gradients + upload), icon search and recents, page options (full width, small text, lock, word count, copy link, duplicate, export), focus mode, print stylesheet, 4-step welcome tour, searchable shortcuts dialog.
- Error boundaries per feature with local diagnostics export; safe mode for unreadable/corrupt data with raw export.
- CSP, DOMPurify on paste/import, URL allow-list for imported content; CI workflow, bundle budget and perf seed scripts.
### Fixed
- `generateNKeysBetween` produced linearly growing keys and overflowed the stack for large imports.
