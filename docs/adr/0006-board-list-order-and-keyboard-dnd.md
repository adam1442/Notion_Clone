# ADR-0006: Board and list: per-view order on the row, logical keyboard drag

Status: accepted (phase 4)

## Context

Board and list views need (a) a manual order of cards inside a column that is independent of the table's order, (b) drag and drop that
is fully operable and announced without a pointer, (c) columns that can hold hundreds of cards.

## Decisions

1. **Per-view order = `Page.viewOrder[viewId]`** (optional fractional key on the row, falls back to `Page.order`). Rejected: reusing
   `Page.order` (one shared arrangement for table/board/list); `View.cardOrder` map in the meta record (every drag rewrites and grows
   the hot meta record, hard to prune); integer positions (O(n) writes). Details in docs/DATA_MODEL.md.
2. **Reordering columns reorders the property's options** (the option array is already the source of truth for column order, filters
   and the select editor), instead of a second column-order list that could disagree with it.
3. **Keyboard drag applies logical steps to the model.** dnd-kit's `KeyboardSensor` is used (activation, cancel, drop, scroll,
   overlay) but the custom coordinate getter calls `stepCard` on the live id-per-column model rather than searching droppable
   rects. Reasons: deterministic in every layout (including RTL and virtualised columns), no dependency on measured rects that go
   stale after the DOM re-parents the card, and testable in jsdom. Rejected: the geometry-based getter from dnd-kit's examples
   (untestable without layout, brittle with transforms).
4. **dnd-kit's built-in announcements are silenced** and the board announces through the app live region with localised, position-aware
   sentences; the library's defaults are English-only and positionless.
5. **Space/Enter pick up a card; Shift/Ctrl/Cmd+Enter opens it** (brief requires Space/Enter for pick-up). Menu: Shift+F10 / Menu key.
6. **Virtualise a column only above 100 cards**; the dragged card's index is always kept in the rendered window.
7. **Grouping property types**: select, status, checkbox, date (not multi-select).

## Consequences

- One row write per move, one undo step; `invertChange` already covers `viewOrder` because it snapshots whole rows.
- The overlay position during a keyboard drag is approximate (size-based deltas); the faded placeholder shows the true slot.
- Date columns only exist for buckets that contain cards; there is no "add column" for date/checkbox boards.
