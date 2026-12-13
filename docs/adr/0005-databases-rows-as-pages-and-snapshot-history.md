# ADR-0005: Databases: rows stay pages, history is snapshot-based, Phase 1 stubs replaced

Status: accepted (phase 3)

## Context

Phase 3 adds databases. Three decisions needed a record: how rows are stored, how undo works, and what to do with the
`Property`/`View` placeholder types declared in phase 1 (`core/model/types.ts`).

## Decisions

1. **Rows are `Page` records** (`parentId = database id`, values in `props`), definitions live in a separate
   `DatabaseMeta` record (Dexie table `databases`, schema v3). See docs/DATA_MODEL.md for the full argument. Rejected: a
   dedicated `rows` table (duplicates the tree, search, backlinks and delete logic; rows could not hold documents).
2. **Undo/redo is snapshot-based.** Planners produce a `Change` of whole records; the inverse is derived mechanically
   from the records' previous versions (`invertChange`), the history stack (`core/history`) stores `{undo, redo}`
   closures per database. Rejected: hand-written inverse operations per command (one more place for bugs per feature).
   Mitigation for stale snapshots: replay keeps `content/icon/cover/isFavorite` from the current record.
3. **Replaced phase-1 stubs.** `PropertyType`, `SelectOption{label}`, `Property`, `ViewKind`, `View` in `types.ts` were
   never used; they are removed in favour of `core/model/database.ts` as specified in the phase-3 brief (`View.type`,
   `SelectOption.name`, filters, sorts). `Prefs` gains `rowOpen: 'peek' | 'page'` (user setting for opening rows).
4. **Libraries.** `@tanstack/react-table@8` (headless column/sizing state; v9 is alpha and API-incompatible),
   `@tanstack/react-virtual@3`, `@dnd-kit/sortable` (already on dnd-kit), `fast-check` (dev, property tests). No UI kit.
   `cmdk` is not needed yet: the command palette is not part of phase 3.
5. **Select colours** reuse the editor's tonal palette (`TonalColor = Tone`), whose AA contrast is already unit-tested.

## Consequences

- Undo is uniform and cheap to extend; large schema changes (convert 10k rows) are one entry but one big snapshot.
- Rows appear in the page map; the sidebar filters them out (`selectSidebarIndex`).
- A removed inline database block does not delete its database page (data is never lost by editing text).
