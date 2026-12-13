# Editor accessibility checklist

Automated: `e2e/editor.spec.ts` runs axe (WCAG 2.1 A/AA + best-practice) on a Persian page with every block in light and dark;
`tones.test.ts` enforces AA contrast for every tone/code colour in both themes.

## Manual keyboard-only run-through (do before each release)

1. Tab to the page title, type a title, press **Enter** → focus lands in the editor (`textbox`, named "Content of <title>").
2. Type `/`, then `h1`. Arrow keys move the highlighted option (screen reader announces it via `aria-activedescendant`);
   **Enter** inserts, **Esc** closes and keeps focus in the text. Repeat with `/عنوان`.
3. Type `- a`, **Enter**, `b`, **Tab** (indent), **Shift+Tab** (outdent), **Enter** twice (leave list).
4. Type `[] task`, **Enter**: the checkbox is a real checkbox named by its text; toggle it with the mouse or Tab to it.
5. **Alt+↑ / Alt+↓** move the current block; **Ctrl/⌘+D** duplicates; **Ctrl/⌘+Z / Shift+Z** undo/redo.
6. **Ctrl/⌘+.** opens the block menu (arrow keys, **→** opens submenus, **Esc** returns to the text).
7. Select text with **Shift+Arrows**, press **Ctrl/⌘+Shift+/** → focus enters the formatting toolbar (single tab stop,
   ←/→ move, Enter activates, Esc returns). **Ctrl/⌘+Shift+L** edits the link.
8. Type `@` or `[[`, choose a page, then **Tab** away and back; the mention is a link; **Enter** on it navigates.
9. Insert an image (`/image`): the alt-text field takes focus and must be answered (or marked decorative).
10. Toggle: focus the chevron button (`aria-expanded`), or **Ctrl/⌘+Enter** inside the toggle.
11. **?** (outside the text) or **Ctrl/⌘+/** opens the shortcuts dialog; **Esc** closes it and focus returns.
12. With a screen reader (NVDA/VoiceOver): confirm "Saved" is announced after leaving the editor, not while typing.

Intentional decision: the editor has no focus _ring_; the caret is the focus indicator of a text field. Every other control
(toolbar buttons, handle, checkboxes, resize slider, menus) uses the global 2px `:focus-visible` ring.

## Databases / table view (phase 3)

Automated: axe in jsdom (grid, select panel, calendar) and in Chromium (light + dark, incl. colour contrast, row peek).
Still to do by a human with NVDA / VoiceOver (not performed):

- [ ] Grid announces as "table/grid, N rows, M columns"; row/column counts stay correct while scrolling 1,000+ rows.
- [ ] Arrow keys, Home/End, Ctrl+Home/End, PageUp/PageDown move between cells; each cell reads its column header.
- [ ] Enter/F2 edit, Esc cancel, Tab/Enter commit; type-to-edit; Space toggles checkbox cells and row selection.
- [ ] Alt+↑/↓ moves a row (announced), Alt+←/→ moves a column (announced), Alt+Shift+←/→ resizes (announced).
- [ ] Sort, filter, paste, delete (with Undo), undo/redo are announced through the polite live region.
- [ ] Select/multi-select/status popover: combobox + listbox semantics, Create option, focus returns to the cell on close.
- [ ] Date popover: calendar grid with arrow/PageUp/PageDown navigation in Gregorian and Jalali; focus returns on close.
- [ ] Row peek panel traps focus, Esc closes it and focus returns to the cell that opened it.
- [ ] RTL: arrow keys mirror, sticky first column and resize handles sit on the correct side.

## Board and list views (phase 4): manual screen-reader pass **NOT performed yet**

Automated: axe (vitest-axe) on board and list, keyboard end-to-end in `BoardView.test.tsx` / `ListView.test.tsx`, announcement
texts asserted verbatim. Structure: board = `list` (labelled "Board grouped by …") of columns = `listitem` (labelled
"Column “X”, cards: n") each containing a `list` of cards = `listitem` (labelled "Title. Column “X”, position i of n.");
roving tabindex (one tab stop per board/list).

Keys (board): arrows move focus (Left/Right are _visual_, mirrored in RTL), Home/End, **Space/Enter pick up**, arrows move, **Space/Enter drop**,
Esc cancels, Shift+Enter opens the card, Shift+F10 / Menu key opens the card menu (Open, **Move to column…**, Duplicate, Delete).
Column reorder/rename/recolour/collapse: column "⋯" menu (reordering has no drag-only path). List: arrows, Home/End, Enter opens, F2 renames,
Alt+↑/↓ reorders (crosses group borders), Shift+F10 menu.

To verify with NVDA+Firefox/Chrome, JAWS, VoiceOver (macOS + iOS), TalkBack, in English **and** Persian:

1. Tabbing into the board lands on one card; its name is read as title + column + position.
2. Pick up with Space: "Picked up card …, column …, position i of n. Arrow keys move it …" is spoken once (not twice: dnd-kit's own region is silent).
3. Each arrow gives exactly one "Card … moved to column …, position i of n"; at an edge nothing is spoken (known: no explicit "edge" message).
4. Drop and Esc messages; focus is back on the card (in its new column).
5. The card instructions (`aria-describedby`) are read after the name and are localised.
6. Collapsed column button reads "Expand column …, cards: n" and `aria-expanded=false`.
7. List: group toggles announce expanded/collapsed; Alt+arrow messages; rename field name "New title for …".
8. RTL: ArrowRight/Left behave as the visual direction; confirm with the actual reading order.
9. Touch screen readers: the "⋯" button on each card (always visible on touch) is the only path to the menu; confirm it is reachable by swipe.
10. High-contrast / forced-colors: the placeholder of a lifted card and the focus ring remain visible.

## Phase 5 checklist (NOT performed - to do with assistive technology)

- [ ] Palette: NVDA + Firefox/Chrome, VoiceOver + Safari, TalkBack: label, result-count announcement, option reading (title, snippet, context), focus return after Escape and after choosing an action.
- [ ] Tour: focus moves into the card each step, Escape skips, focus restored; works at 200 % zoom and with the sidebar as an overlay (narrow).
- [ ] Data dialog: import review (radio group, column-type selects), backup restore confirmation, live status messages.
- [ ] Page options menu, cover picker, icon search; locked-page notice.
- [ ] 200 % zoom and 400 % reflow for palette, data dialog and print preview.
- [ ] Windows High Contrast / forced-colors for palette selection, tour spotlight, covers.
- [ ] `prefers-reduced-motion`: palette, tour spotlight, cover controls.
- [ ] Persian wording review by a native speaker (`i18n/fa.p5.ts`).
