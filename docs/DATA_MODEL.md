# Data model

Source of truth: `src/core/model/types.ts`. Persistence: Dexie (IndexedDB), database `daftar`.

## Tables (schema v1, `src/core/db/migrations.ts`)

| Table      | Indexes                                                 | Purpose                               |
| ---------- | ------------------------------------------------------- | ------------------------------------- |
| `pages`    | `id, parentId, [parentId+order], archivedAt, updatedAt` | Every page, database and database row |
| `settings` | `key`                                                   | `prefs`, `ui`, `seeded` (key/value)   |

Migrations are an append-only list (`MIGRATIONS`). Released versions are never edited; a change is a new
version with optional `upgrade(tx)`.

**Known IndexedDB behaviour:** records whose index key is `null` are not added to that index. Root pages
(`parentId === null`) are therefore absent from `parentId` and `[parentId+order]`, and non-archived pages are absent
from `archivedAt`. Nothing relies on those indexes for root lookups: the workspace store loads all pages once and
builds the tree in memory (`core/lib/tree.ts`). The indexes serve child lookups and trash queries and are kept to
match the specified schema. If phase 3 needs lazy loading of large databases, root-level queries will need an explicit strategy (record an ADR then).

## Why database rows are Pages

A database is a `Page` with `kind: 'database'`; each row is a `Page` whose `parentId` is the database, with its
property values in `props` (keyed by property id).

1. **One uniform tree.** Move, duplicate, archive, restore, delete, breadcrumbs and permissions are implemented once
   (`pageOps.ts`) and apply to pages, databases and rows alike. No parallel "row" code path to keep in sync.
2. **Rows are real documents.** A row can hold a full block-editor body and nested pages and opens as a full page
   with a URL (`#/p/:id`), exactly like Notion.
3. **Simpler linking and search.** Links, backlinks and full-text indexing target one entity type with one id space.
4. **Cheap evolution.** Phase 3 only adds `Property`/`View` definitions on the database page; no table migration for rows.

Trade-off accepted: rows carry unused page columns (`cover`, `icon` are optional UI). Storage overhead is negligible
next to content.

## Why `order` is a fractional index

`order` is a base-62 fraction string (`core/lib/fractionalIndex.ts`); siblings sort by `(order, id)`.

- **A reorder or move writes exactly one record.** Inserting between neighbours generates a key between theirs;
  integer positions would force rewriting every following sibling (O(n) writes, large transactions, write amplification).
- **Safe for future sync.** Two devices reordering different items never conflict on neighbours' records. Concurrent
  inserts at the same slot may yield equal keys; the `id` tiebreak keeps order deterministic.
- **Invariants:** keys are non-empty, never end in `0`, and `a < b` is required to generate a key between them.
  Keys grow by ~1 character per ~60 consecutive inserts at the same spot; a future "rebalance" can rewrite one
  sibling group if a key exceeds a length threshold (not needed in phase 1; 500 same-spot inserts are tested).

## Tree semantics

- **Archive** (soft delete) stamps the page _and its live descendants_ with one `archivedAt` value.
- **Restore** revives the page and only descendants with the _same_ stamp. Children trashed earlier stay in trash.
  If the parent is gone or still archived the page returns to the root, so nothing becomes unreachable.
- **Trash list** = archived pages whose parent is not archived.
- **Delete permanently** removes the page and all descendants (archived or not).
- **Cycles** are rejected in `planMove` (`CycleError`) and in the drag indicator before dropping.
- **Orphans** (missing parent) are shown at root level instead of disappearing.
- `Page.content` is TipTap JSON (phase 2). Phase 1 seeds valid TipTap-shaped JSON and renders a read-only preview.

## Schema v2 (phase 2, additive)

| Table    | Indexes                                   | Purpose                                                                        |
| -------- | ----------------------------------------- | ------------------------------------------------------------------------------ |
| `assets` | `id, pageId`                              | Image blobs (`Asset`), referenced from page JSON by `image.attrs.assetId`      |
| `links`  | `[sourceId+targetId], sourceId, targetId` | Derived backlinks index: page `sourceId` mentions page `targetId` (`PageLink`) |

`links` is _derived_: it is rewritten for one page every time that page's content is saved, so it can always be rebuilt from
page content (an importer must call `linkStore.setOutgoing` per page). Assets are shared by duplicated pages; permanent
deletion drops an asset only when no surviving page references it. Block JSON shapes (stable contract): `callout{variant,icon}`,
`toggle{open}`, `image{assetId|src,alt|null,caption,width}`, `bookmark{url,title}`, `pageMention{pageId,label}`,
marks `highlight{tone}` / `textTone{tone}`, attrs `dir: 'ltr'|'rtl'|null`, `blockTone`.

## Databases (phase 3)

Source of truth: `src/core/model/database.ts` (types), `src/core/query/` (engine), `src/core/database/` (planners).

### Schema v3 (additive)

| Table       | Key      | Purpose                                                                     |
| ----------- | -------- | --------------------------------------------------------------------------- |
| `databases` | `pageId` | `DatabaseMeta`: `properties[]` (columns) and `views[]` of one database page |

No index changes on `pages`, no data upgrade. A database is a `Page` with `kind: 'database'`; its **rows are ordinary
`Page` records** with `parentId = databaseId` and cell values in `Page.props` (`propertyId → PropValue`).

### Why rows stay `Page`s (decision recorded in ADR-0005)

- Every tree rule (duplicate, archive/restore, permanent delete, breadcrumbs, search, backlinks) already works for them;
  a parallel "row" entity would need all of it re-implemented and kept in sync.
- A row is a full document: its body is the TipTap editor, it has a URL (`#/p/:id`) and can hold sub-pages.
- Schema changes touch only the small `DatabaseMeta` record; rows are rewritten only when values must change
  (type conversion, property/option deletion), in one transaction with the meta.
- Cost: rows carry unused page columns (`cover`, `icon`) and all pages live in the in-memory page map. The sidebar hides
  rows (`selectSidebarIndex`); the other indexes keep them, so archive/duplicate/delete cascade correctly.

### Values by type (`PropValue`)

| Type                        | Stored in                  | Value                                                                                   |
| --------------------------- | -------------------------- | --------------------------------------------------------------------------------------- |
| `title`                     | `Page.title`               | string (renaming the page and editing the cell are the same)                            |
| `text`, `url`               | `props[id]`                | string (url must pass `normalizeUrl`: http/https/mailto/tel)                            |
| `number`                    | `props[id]`                | finite number (display format is a property setting)                                    |
| `select`, `status`          | `props[id]`                | option id                                                                               |
| `multiSelect`               | `props[id]`                | option ids (unique)                                                                     |
| `date`                      | `props[id]`                | `YYYY-MM-DD[THH:mm]` or `{start, end?}` (local wall-clock, Gregorian; Jalali is a view) |
| `checkbox`                  | `props[id]`                | boolean                                                                                 |
| `createdTime`/`updatedTime` | `Page.createdAt/updatedAt` | derived, read-only                                                                      |

`null`/missing = empty. `validatePropValue` is the single gate used by cell editors, paste and coercion.

### Row order

Manual order is the fractional `order` index (as for pages): add/move/duplicate write one record. A view with any sort
ignores manual order (and row drag is disabled with an announcement).

### Type coercion (`core/database/coerce.ts`)

Conversion is planned without side effects: new property definition + new value per row + the number of rows that lose
information. The UI asks for confirmation when that number is > 0; the whole conversion is one undo step. Rules:
anything → text is lossless (option names, ISO dates, `true`); text → number parses Persian/Arabic digits and separators;
text → select/multiSelect creates options from the distinct values (cap 200; multi splits on `, ، ; ؛`); select ↔
multiSelect ↔ status keep the option list (multi → single keeps the first tag, lossy if several); text → date accepts ISO and
`YYYY/M/D`; checkbox ↔ number/text use yes/no/true/false/۱/۰ words; → createdTime/updatedTime drops values; the title
property is never converted. Filters on a converted column are removed; sorts and visibility survive.

### Views, filters, footers

`View.filter` is a nested `FilterGroup` (max two levels in the UI; the engine evaluates any depth). Operators per type are
`filterOpsFor`. Filters or sorts pointing at a deleted property are inert and cleaned on deletion. `View.calcs` (footer
calculation per property) is an additive field beyond the brief. `groupBy`/`boardConfig` are modelled and covered by
`groupRows` but have no UI until phase 4.

## Board and list views (phase 4)

All additive: no Dexie schema change, no data migration (`Page.viewOrder` is an optional, unindexed field; `View.listConfig` and
the new `boardConfig`/`GroupConfig` fields are optional). Types: `core/model/database.ts` (`BoardConfig`, `ListConfig`,
`GroupConfig`, `CardSize`, `DateBucket`, `canGroupBy`), engine: `core/database/board.ts`.

### Grouping

`View.groupBy` names the grouping property; it must satisfy `canGroupBy`: `select`, `status`, `checkbox`, `date`. Multi-select is
excluded on purpose (one card would live in several columns, which makes "the card" and a drop ambiguous). A view whose
`groupBy` points at a deleted or converted property behaves as ungrouped (board: asks the user to choose; list: flat), it
never crashes. Columns: select/status = one per option in option order (so **reordering columns = reordering the property's
options**, one meta write, no row writes), checkbox = unchecked/checked, date = one column per _existing_ bucket (`day`, `week`,
`month`, month boundaries follow the user's calendar, Jalali included; week starts Saturday for Jalali, Monday otherwise). The
"No value" column is first and hidden while empty unless `hideNoValue === false`.

Dropping a card into a column writes the column's value (`valueForColumn`): option id, `null` (no value), `true/false`, or for dates
the bucket start (time of day and range length preserved).

### Manual order inside a column: `Page.viewOrder[viewId]`

Decision (ADR-0006): the position of a card/row in a board or list is a fractional-index key stored **on the row** under its view id;
the key falls back to `Page.order` when absent. Effective key = `orderKeyOf(row, viewId)`; display order = `(key, id)`.

- A move writes **one** record (the card): value + key in the same upsert, one undo step. A shared `Page.order` would make boards,
  lists and the table fight over one arrangement; a `View.cardOrder` map would rewrite the (small but hot) meta record on every
  drag and grow unboundedly.
- Keys are generated between the two displayed neighbours, so keys from the two sequences (`order` fallback and `viewOrder`)
  coexist in one column. If neighbours leave no room (equal or inverted keys), the column is re-keyed once (`placeInViewOrder`).
- A view with any sort ignores manual order: drops still change the group value, no key is written.
- Deleting a view prunes its keys (`planPruneViewOrder`), duplicating one copies them (`planCopyViewOrder`), both in the same undo step as the
  meta change. Page duplication keeps `viewOrder` (view ids are preserved with the cloned meta).
- Trade-off: rows carry up to _one key per board/list view that ever moved them_; negligible next to row content.

## Phase 5

- `Page.fullWidth?`, `Page.smallText?`, `Page.locked?` (additive, optional). `Page.cover` is `gradient:<name>` or `asset:<assetId>`.
- Schema v4: `searchIndex` (`key`) holds one `SearchIndexRecord`; `backups` (`id, createdAt`) holds `BackupRecord`s (`YYYY-MM-DD`, `manual`, `pre-restore`).
- `.daftar.json`: `{ format: 'daftar', version: 1, exportedAt, app, prefs?, pages[], databases[], assets[{ ..., data: base64 }] }`; invalid records reject the whole file.

## Phase 6B additions

- **`snapshots` table (Dexie v6)**: `SnapshotRecord { id, pageId, createdAt, kind: 'auto'|'manual'|'restore', label, title, enc: 'gzip'|'json', data, hash, size }`, indexes `id, pageId, [pageId+createdAt], createdAt`. Additive migration (no data upgrade). Exported in `.daftar.json` as decoded `snapshots[]` (`SnapshotFile`), included raw in local backups, garbage-collected with their page.
- **`Property.reminderMinutes?`** on date columns (minutes before; `0` = at the time; absent = none).
- **New TipTap nodes** (stored in `Page.content`): `columns`/`column{width}`, `tableOfContents`, `mathInline`/`mathBlock{latex}`, `mermaid{source}`, `dateMention{id,date,time,remind}`; `bookmark` gains `description`.
- **settings records**: `reminders.fired` (ids), `notifications` (in-app inbox, capped at 100), `capture.inboxId`. **localStorage**: `daftar.tabs`, `daftar.writing`, plus the feature flags (new keys).
